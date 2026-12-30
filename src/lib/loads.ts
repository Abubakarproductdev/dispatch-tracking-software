/**
 * Load rules: stages, and turning a Call Desk call into a load.
 * No file or network access here, so it can be tested and used in the browser.
 */
import type { LoadDraft } from '@/types/load';
import type { CallDetails, LoadFields, LoadStage } from '@/types/loadRecord';
import type { BrokerFields } from '@/types/broker';
import { emptyBrokerFields } from '@/lib/brokers';

export const LOAD_STAGES: { id: LoadStage; label: string }[] = [
  { id: 'found', label: 'Found' },
  { id: 'waiting_carrier_ok', label: 'Ready to call' },
  { id: 'broker_setup', label: 'Booked: carrier packet' },
  { id: 'rc_check', label: 'Booked: rate confirmation' },
  { id: 'booked', label: 'RC signed' },
  { id: 'driver_sheet_sent', label: 'Driver sheet sent' },
  { id: 'going_to_pickup', label: 'Going to pickup' },
  { id: 'loaded', label: 'Loaded (BOL check)' },
  { id: 'in_transit', label: 'In transit' },
  { id: 'delivered', label: 'Delivered (POD)' },
  { id: 'invoiced', label: 'Invoiced' },
  { id: 'paid', label: 'Paid / Closed' },
];

export const EXCEPTION_STAGES: { id: LoadStage; label: string }[] = [
  { id: 'cancelled', label: 'Cancelled' },
  { id: 'carrier_rejected', label: 'Carrier rejected' },
  { id: 'tonu', label: 'TONU (truck ordered, not used)' },
  { id: 'problem', label: 'Problem open' },
];

export function stageLabel(stage: LoadStage): string {
  return [...LOAD_STAGES, ...EXCEPTION_STAGES].find((s) => s.id === stage)?.label ?? stage;
}

/** "MC-123456", "mc 123456" and "123456" are all the same MC number. */
export function normalizeMc(mc: string): string {
  return mc.replace(/\D/g, '').replace(/^0+/, '');
}

/** "XYZ Logistics, LLC" and "xyz logistics llc" are the same name. */
export function normalizeName(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]/g, '');
}

/**
 * Finds the saved broker for this call. MC number wins; the name is only used when
 * neither side has an MC number, so two different brokers with similar names are never merged.
 */
export function findMatchingBroker<B extends { id: string; companyName: string; mcNumber: string }>(
  brokers: B[],
  call: { companyName: string; mcNumber: string }
): B | null {
  const mc = normalizeMc(call.mcNumber);
  if (mc) {
    const byMc = brokers.find((b) => normalizeMc(b.mcNumber) === mc);
    if (byMc) return byMc;
  }
  const name = normalizeName(call.companyName);
  if (!name) return null;
  return (
    brokers.find((b) => normalizeName(b.companyName) === name && (!mc || !normalizeMc(b.mcNumber))) ?? null
  );
}

/** A new broker record made from what was typed on the call. Unknown details stay empty. */
export function brokerFromCall(broker: LoadDraft['broker']): BrokerFields {
  const contactTyped = broker.contactName.trim() || broker.phone.trim() || broker.email.trim();
  return {
    ...emptyBrokerFields(),
    companyName: broker.companyName.trim(),
    mcNumber: broker.mcNumber.trim(),
    contacts: contactTyped
      ? [
          {
            id: crypto.randomUUID(),
            name: broker.contactName.trim(),
            role: 'Load contact (from Call Desk)',
            phone: broker.phone.trim(),
            email: broker.email.trim(),
          },
        ]
      : [],
  };
}

export function callDetailsFromDraft(draft: LoadDraft): CallDetails {
  // Copy everything except the draft's own id/dates and the screen-only carrier filter.
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { id, createdAt, updatedAt, selectedCarrierFilter, ...call } = draft;
  return structuredClone(call);
}

/** The load record for a Call Desk call. */
export function loadFromCall(
  draft: LoadDraft,
  links: {
    brokerId: string | null;
    carrierId: string | null;
    carrierName: string;
    truckId: string | null;
    truckLabel: string;
    stage?: LoadStage;
  }
): LoadFields {
  return {
    stage: links.stage ?? 'found',
    brokerLoadNumber: draft.broker.loadId.trim(),
    brokerId: links.brokerId,
    brokerName: draft.broker.companyName.trim(),
    carrierId: links.carrierId,
    carrierName: links.carrierName,
    truckId: links.truckId,
    truckLabel: links.truckLabel,
    driverId: null,
    dispatcherName: draft.dispatcherName.trim(),
    callDeskDraftId: draft.id,
    call: callDetailsFromDraft(draft),
    checks: {},
    timeline: [],
    stageBeforeException: null,
    carrierApproval: null,
    rcCheck: null,
    driverSheet: null,
    routeCheck: null,
    tracking: null,
    tasks: {},
    hos: null,
    routePlan: null,
    bookingOverrides: {},
    closing: null,
    plan: null,
  };
}

/** Fills in fields that older saved loads may not have. */
export function withLoadDefaults<L extends Partial<LoadFields>>(
  load: L
): L & Pick<LoadFields, 'checks' | 'timeline' | 'stageBeforeException' | 'driverId' | 'carrierApproval' | 'rcCheck' | 'driverSheet' | 'routeCheck' | 'tracking' | 'tasks' | 'hos' | 'routePlan' | 'bookingOverrides' | 'closing' | 'plan'> {
  return {
    ...load,
    driverSheet: load.driverSheet ?? null,
    routeCheck: load.routeCheck ?? null,
    tracking: load.tracking ?? null,
    tasks: load.tasks ?? {},
    hos: load.hos ?? null,
    routePlan: load.routePlan ?? null,
    bookingOverrides: load.bookingOverrides ?? {},
    closing: load.closing ?? null,
    plan: load.plan ?? null,
    carrierApproval: load.carrierApproval ?? null,
    rcCheck: load.rcCheck ?? null,
    checks: load.checks ?? {},
    timeline: load.timeline ?? [],
    stageBeforeException: load.stageBeforeException ?? null,
    driverId: load.driverId ?? null,
  };
}

/** Short route text like "Chicago, IL → Dallas, TX". */
export function routeSummary(call: Pick<CallDetails, 'stops'>): string {
  const place = (s: CallDetails['stops'][number] | undefined) =>
    s ? [s.city.trim(), s.state.trim()].filter(Boolean).join(', ') || 'Unknown' : 'Unknown';
  const pickups = call.stops.filter((s) => s.type === 'pickup');
  const deliveries = call.stops.filter((s) => s.type === 'delivery');
  return `${place(pickups[0])} → ${place(deliveries[deliveries.length - 1])}`;
}
