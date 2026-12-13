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
  const onlyNotes = Object.keys(fields).length > 0 && Object.keys(fields).every((k) => k === 'tasks' || k === 'timeline');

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
  const enteringBooked = realIndex(current) < BOOKED && stageIndex(next.stage) >= BOOKED;
  const truckChanged = 'truckId' in fields && fields.truckId !== current.truckId;

  // An open critical / blocking problem stops normal progress (e.g. receiver refused: no normal closeout).
  const movingForward = realIndex(current) >= 0 && stageIndex(next.stage) > realIndex(current);
  if (movingForward) {
    const open = blockingProblems(((await listRecords('problems')) as Problem[]).filter((p) => p.loadId === id));
    if (open.length) return { title: 'Sort out the open problem first', reasons: open.map((t) => `Open problem: ${t}`) };
  }

  // Invoiced / Paid must match the real invoice: no skipping billing.
  if (movingForward && (next.stage === 'invoiced' || next.stage === 'paid')) {
    const invoice = ((await listRecords('invoices')) as Invoice[]).find((i) => i.loadId === id);
    const state = invoice ? invoiceState(invoice) : null;
    if (next.stage === 'invoiced' && (!state || state === 'draft')) return { title: 'Cannot mark as invoiced', reasons: ['Send the invoice first'] };
    if (next.stage === 'paid' && state !== 'paid') return { title: 'Cannot mark as paid', reasons: ['Record payment in full (with remittance proof) on the invoice first'] };
  }

  const otherLoads = ((await listRecords('loads')) as LoadRecord[]).map((l) => withLoadDefaults(l));

  if (enteringBooked) {
    const brokerRecord = next.brokerId ? ((await listRecords('brokers')) as Broker[]).find((b) => b.id === next.brokerId) : undefined;
    const carrierRecord = next.carrierId ? ((await listRecords('carriers')) as Carrier[]).find((c) => c.id === next.carrierId) : undefined;
    const readiness = carrierRecord ? getCarrierReadiness(withCarrierDefaults(carrierRecord)) : null;
    const reasons = getBookingBlockers({
      load: next,
      broker: brokerRecord ? withBrokerDefaults(brokerRecord) : null,
      carrier: readiness ? { status: readiness.status, summary: readinessSummary(readiness) } : null,
      otherLoads,
    }).map((b) => b.text);
    return reasons.length ? { title: 'Cannot book this load yet', reasons } : null;
  }

  if (truckChanged && isTruckBusy(next)) {
    const reasons = findTruckConflicts(next, otherLoads).map(
      (other) => `This truck is already booked on load ${other.brokerLoadNumber || '(no #)'} at an overlapping time`
    );
    return reasons.length ? { title: 'Cannot assign this truck', reasons } : null;
  }
  return null;
}
