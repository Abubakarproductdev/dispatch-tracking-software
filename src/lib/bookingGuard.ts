/**
 * Server-side booking lock. The Load page shows the same checks, but this makes sure no
 * request (from any page or tool) can move a load into "Booked" while something blocks it,
 * or put a booked load on a truck that is already busy.
 */
import { getRecord, listRecords } from '@/lib/db';
import { findTruckConflicts, getBookingBlockers, isTruckBusy, stageIndex } from '@/lib/booking';
import { withBrokerDefaults } from '@/lib/brokers';
import { getCarrierReadiness, readinessSummary, withCarrierDefaults } from '@/lib/carrierReadiness';
import { withLoadDefaults } from '@/lib/loads';
import type { Broker } from '@/types/broker';
import type { Carrier } from '@/types/carrier';
import type { LoadRecord } from '@/types/loadRecord';
import type { Problem } from '@/types/problem';
import { blockingProblems } from '@/lib/problems';
import { bookingCheckBlockers, buildBookingCheck } from '@/lib/bookingCheck';
import { bookGate, bookProblems } from '@/lib/deal';
import type { Driver, Truck } from '@/types/fleet';
import type { DocumentRecord } from '@/types/document';
import { closingBlockers, closingChecklist } from '@/lib/closing';
import { invoiceState } from '@/lib/invoices';
import type { Invoice } from '@/types/invoice';

const BOOKED = stageIndex('booked');

/** Returns why this change is not allowed, or null when it is allowed. */
export async function checkLoadUpdate(
  id: string,
  fields: Record<string, unknown>,
  reason: string | null = null
): Promise<{ title: string; reasons: string[] } | null> {
  const current = withLoadDefaults((await getRecord('loads', id)) as LoadRecord);

  // Task ticks, notes and calls can still be written down after payment (for example billing your
  // own dispatch fee). They change nothing about the load itself.
  const onlyNotes = Object.keys(fields).length > 0 && Object.keys(fields).every((k) => k === 'tasks' || k === 'timeline' || (k === 'closing' && !current.closing?.closedAt));

  // A paid load is closed: no silent edits. The only other allowed change is reopening it, with a reason.
  if (current.stage === 'paid' && !onlyNotes) {
    const reopening = typeof fields.stage === 'string' && fields.stage !== 'paid';
    if (!reopening) return { title: 'This load is paid and closed', reasons: ['Reopen it first (Change stage, with a reason)'] };
    if (!reason?.trim()) return { title: 'Cannot reopen without a reason', reasons: ['Write why the load is being reopened'] };
  }
  const next = withLoadDefaults({ ...current, ...fields } as LoadRecord);

  // Where the load "really" is: an exception stage counts as the stage it came from.
  const realIndex = (l: LoadRecord) =>
    stageIndex(l.stage) >= 0 ? stageIndex(l.stage) : l.stageBeforeException ? stageIndex(l.stageBeforeException) : -1;
  const pressingBook = current.plan?.decision?.result !== 'booked' && next.plan?.decision?.result === 'booked';
  const enteringBooked = realIndex(current) < BOOKED && stageIndex(next.stage) >= BOOKED;
  const truckChanged = 'truckId' in fields && fields.truckId !== current.truckId;

  // An open critical / blocking problem stops normal progress (e.g. receiver refused: no normal closeout).
  const movingForward = realIndex(current) >= 0 && stageIndex(next.stage) > realIndex(current);
  if (movingForward) {
    const open = blockingProblems((await listRecords('problems', { loadId: id })) as Problem[]);
    if (open.length) return { title: 'Sort out the open problem first', reasons: open.map((t) => `Open problem: ${t}`) };
  }

  // Invoiced / Paid must match the real invoice: no skipping billing.
  if (movingForward && (next.stage === 'invoiced' || next.stage === 'paid')) {
    const invoice = ((await listRecords('invoices', { loadId: id })) as Invoice[])[0];
    const state = invoice ? invoiceState(invoice) : null;
    if (next.stage === 'invoiced' && (!state || state === 'draft')) return { title: 'Cannot mark as invoiced', reasons: ['Send the invoice first'] };
    if (next.stage === 'paid' && state !== 'paid') return { title: 'Cannot mark as paid', reasons: ['Record payment in full (with remittance proof) on the invoice first'] };
  }

  // Closing: only with the required papers, or an exception with a reason and who allowed it.
  const closingNow = (fields.closing as LoadRecord['closing'] | undefined)?.closedAt;
  if (closingNow && !current.closing?.closedAt) {
    const docs = (await listRecords('documents', { loadId: id })) as DocumentRecord[];
    const open = blockingProblems((await listRecords('problems', { loadId: id })) as Problem[]);
    const reasons = closingBlockers(closingChecklist(next, docs, next.closing!, open), next.closing!.exception);
    if (reasons.length) return { title: 'Cannot close this load yet', reasons };
  }

  const otherLoads = ((await listRecords('loads')) as LoadRecord[]).map((l) => withLoadDefaults(l));

  if (enteringBooked || pressingBook) {
    const brokerRecord = next.brokerId ? ((await listRecords('brokers', { id: next.brokerId })) as Broker[])[0] : undefined;
    const carrierRecord = next.carrierId ? ((await listRecords('carriers', { id: next.carrierId })) as Carrier[])[0] : undefined;
    const readiness = carrierRecord ? getCarrierReadiness(withCarrierDefaults(carrierRecord)) : null;
    const reasons = !enteringBooked ? [] : getBookingBlockers({
      load: next,
      broker: brokerRecord ? withBrokerDefaults(brokerRecord) : null,
      carrier: readiness ? { status: readiness.status, summary: readinessSummary(readiness) } : null,
      otherLoads,
    }).map((b) => b.text);
    // The green / yellow / red booking checklist: critical checks must pass, or have an allowed exception.
    const one = async <T,>(collection: 'trucks' | 'drivers', recordId: string | null) =>
      recordId ? (((await listRecords(collection, { id: recordId })) as unknown as T[])[0] ?? null) : null;
    const now = new Date();
    const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const items = buildBookingCheck({
      load: next,
      carrier: carrierRecord ? withCarrierDefaults(carrierRecord) : null,
      broker: brokerRecord ? withBrokerDefaults(brokerRecord) : null,
      truck: await one<Truck>('trucks', next.truckId),
      driver: await one<Driver>('drivers', next.driverId),
      today,
      now: now.getTime(),
    });
    if (enteringBooked) reasons.push(...bookingCheckBlockers(items).map((b) => b.text));
    // Pressing Book: the truck is promised, so nothing that already fails may be left.
    if (pressingBook) reasons.push(...bookProblems(next, bookGate(next, items, findTruckConflicts(next, otherLoads))));
    return reasons.length ? { title: enteringBooked ? 'Not ready to send the truck yet' : 'Cannot book this load yet', reasons: [...new Set(reasons)] } : null;
  }

  if (truckChanged && isTruckBusy(next)) {
    const reasons = findTruckConflicts(next, otherLoads).map(
      (other) => `This truck is already booked on load ${other.brokerLoadNumber || '(no #)'} at an overlapping time`
    );
    return reasons.length ? { title: 'Cannot assign this truck', reasons } : null;
  }
  return null;
}
