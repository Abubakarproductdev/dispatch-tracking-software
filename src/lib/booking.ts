/**
 * Booking safety rules: carrier OK, rate confirmation (RC) check, and what blocks "Booked".
 * No file or network access here, so it runs the same in the browser, on the server and in tests.
 */
import type { CarrierStatus } from '@/lib/carrierReadiness';
import type { BrokerFields } from '@/types/broker';
import type { CarrierApproval, LoadFields, LoadStage, MaterialTerms, RcItem } from '@/types/loadRecord';
import { getCarrierSetup, PACKET_STATUS_LABELS } from '@/lib/brokers';
import { LOAD_STAGES } from '@/lib/loads';

type LoadLike = Pick<
  LoadFields,
  'carrierId' | 'truckId' | 'call' | 'carrierApproval' | 'rcCheck' | 'checks' | 'stage' | 'stageBeforeException' | 'brokerId' | 'brokerLoadNumber'
>;

// ---------------------------------------------------------------------------
// Key terms ("material terms") and what changed
// ---------------------------------------------------------------------------

export function materialTerms(load: Pick<LoadFields, 'carrierId' | 'truckId' | 'call'>): MaterialTerms {
  const c = load.call;
  return {
    carrierId: load.carrierId,
    truckId: load.truckId,
    brokerBaseRate: c.rate.brokerBaseRate,
    isAllIn: c.rate.isAllIn,
    linehaul: c.rate.linehaul,
    fuelSurcharge: c.rate.fuelSurcharge,
    confirmedAdditionalCarrierPay: c.rate.confirmedAdditionalCarrierPay,
    stops: c.stops.map((s) => ({
      type: s.type,
      place: [s.facilityName, s.streetAddress, s.city, s.state, s.zip].map((x) => x.trim().toLowerCase()).join('|'),
      date: s.date,
      startTime: s.startTime,
      endTime: s.endTime,
      timeZone: s.timeZone,
    })),
    totalWeightLbs: c.freight.totalWeightLbs,
    commodity: c.freight.commodity.trim().toLowerCase(),
    equipment: c.loadBasics.equipmentRequired,
    hazmat: c.loadBasics.hazmat,
    reeferTempMinF: c.loadBasics.reeferTempMinF,
    reeferTempMaxF: c.loadBasics.reeferTempMaxF,
  };
}

/** Plain-words list of the key terms that differ, e.g. ["rate", "stop 1 date/time"]. Empty = nothing changed. */
export function whatChanged(before: MaterialTerms, after: MaterialTerms): string[] {
  const changes: string[] = [];
  if (before.carrierId !== after.carrierId) changes.push('carrier');
  if (before.truckId !== after.truckId) changes.push('truck');
  if (
    before.brokerBaseRate !== after.brokerBaseRate ||
    before.isAllIn !== after.isAllIn ||
    before.linehaul !== after.linehaul ||
    before.fuelSurcharge !== after.fuelSurcharge ||
    before.confirmedAdditionalCarrierPay !== after.confirmedAdditionalCarrierPay
  ) {
    changes.push('rate');
  }
  if (before.stops.length !== after.stops.length || before.stops.some((s, i) => s.type !== after.stops[i].type)) {
    changes.push('number or order of stops');
  } else {
    before.stops.forEach((s, i) => {
      const a = after.stops[i];
      if (s.place !== a.place) changes.push(`stop ${i + 1} address`);
      if (s.date !== a.date || s.startTime !== a.startTime || s.endTime !== a.endTime || s.timeZone !== a.timeZone) {
        changes.push(`stop ${i + 1} date/time`);
      }
    });
  }
  if (before.totalWeightLbs !== after.totalWeightLbs) changes.push('weight');
  if (before.commodity !== after.commodity) changes.push('commodity');
  if (before.equipment !== after.equipment) changes.push('equipment');
  if (before.hazmat !== after.hazmat) changes.push('hazmat');
  if (before.reeferTempMinF !== after.reeferTempMinF || before.reeferTempMaxF !== after.reeferTempMaxF) changes.push('reefer temperature');
  return changes;
}

// ---------------------------------------------------------------------------
// Carrier OK
// ---------------------------------------------------------------------------

export type ApprovalState =
  | { state: 'none' }
  | { state: 'approved' }
  | { state: 'stale'; changes: string[] }
  | { state: 'rejected' }
  | { state: 'needs_clarification'; question: string };

export function approvalState(load: Pick<LoadFields, 'carrierId' | 'truckId' | 'call' | 'carrierApproval'>): ApprovalState {
  const a = load.carrierApproval;
  if (!a) return { state: 'none' };
  if (a.decision === 'rejected') return { state: 'rejected' };
  if (a.decision === 'needs_clarification') return { state: 'needs_clarification', question: a.conditions };
  const changes = whatChanged(a.terms, materialTerms(load));
  return changes.length ? { state: 'stale', changes } : { state: 'approved' };
}

// ---------------------------------------------------------------------------
// Rate confirmation check
// ---------------------------------------------------------------------------

export const RC_ITEMS: { id: RcItem; label: string; short: string }[] = [
  { id: 'carrier_name', label: 'Carrier legal name and MC are correct', short: 'Carrier name / MC' },
  { id: 'rate', label: 'Rate (and what it includes) matches what the carrier approved', short: 'Rate' },
  { id: 'pickup', label: 'Pickup address, date and time', short: 'Pickup address, date and time' },
  { id: 'delivery', label: 'Delivery address, date and time', short: 'Delivery address, date and time' },
  { id: 'weight', label: 'Weight', short: 'Weight' },
  { id: 'equipment', label: 'Equipment / trailer type and size', short: 'Equipment / trailer' },
  { id: 'commodity', label: 'Commodity (and hazmat / temperature if any)', short: 'Commodity' },
  { id: 'references', label: 'Pickup / PO / reference numbers', short: 'Reference numbers' },
  { id: 'extra_terms', label: 'Detention, lumper, TONU and payment terms', short: 'Detention / lumper / TONU / payment terms' },
];

export type RcState =
  | { state: 'not_received' }
  | { state: 'checking'; left: number }
  | { state: 'wrong'; wrong: RcItem[] }
  | { state: 'stale'; changes: string[] }
  | { state: 'ok' };

export function rcState(load: Pick<LoadFields, 'carrierId' | 'truckId' | 'call' | 'rcCheck'>): RcState {
  const rc = load.rcCheck;
  if (!rc || !rc.receivedOn) return { state: 'not_received' };
  const wrong = RC_ITEMS.filter((i) => rc.items[i.id] === 'wrong').map((i) => i.id);
  if (wrong.length) return { state: 'wrong', wrong };
  const left = RC_ITEMS.filter((i) => rc.items[i.id] !== 'matches').length;
  if (left) return { state: 'checking', left };
  const changes = rc.terms ? whatChanged(rc.terms, materialTerms(load)) : ['load details'];
  return changes.length ? { state: 'stale', changes } : { state: 'ok' };
}

/** A ready-to-send message asking the broker to fix the RC. The dispatcher sends it, not the app. */
export function rcCorrectionMessage(load: Pick<LoadFields, 'brokerLoadNumber' | 'rcCheck'>): string {
  const wrong = RC_ITEMS.filter((i) => load.rcCheck?.items[i.id] === 'wrong').map((i) => `- ${i.short}`);
  const note = load.rcCheck?.note.trim();
  return [
    `Hi, about load ${load.brokerLoadNumber || '(your load #)'}: the rate confirmation does not match what we agreed.`,
    'Please send a corrected RC for:',
    ...wrong,
    ...(note ? [`Details: ${note}`] : []),
    'We will sign once it matches. Thank you.',
  ].join('\n');
}

// ---------------------------------------------------------------------------
// Truck double-booking
// ---------------------------------------------------------------------------

/** Stages where the truck is committed to the load. */
const BUSY_STAGES: LoadStage[] = ['booked', 'driver_sheet_sent', 'going_to_pickup', 'loaded', 'in_transit'];

export function stageIndex(stage: LoadStage): number {
  return LOAD_STAGES.findIndex((s) => s.id === stage);
}

const BEFORE_RC: LoadStage[] = ['found', 'waiting_carrier_ok', 'broker_setup', 'rc_check'];

/** Busy from the moment Book is pressed, not only once the RC is signed. */
export function isTruckBusy(load: Pick<LoadFields, 'stage' | 'stageBeforeException'> & { plan?: LoadFields['plan'] }): boolean {
  const stage = load.stage === 'problem' ? load.stageBeforeException : load.stage;
  if (stage === null) return false;
  return BUSY_STAGES.includes(stage) || (BEFORE_RC.includes(stage) && load.plan?.decision?.result === 'booked');
}

/** UTC milliseconds for a local date + time in a time zone. */
export function zonedToUtc(date: string, time: string, timeZone: string): number {
  const [y, m, d] = date.split('-').map(Number);
  const [hh, mm] = (time || '00:00').split(':').map(Number);
  const asIfUtc = Date.UTC(y, m - 1, d, hh, mm);
  if (!timeZone) return asIfUtc;
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', { timeZone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' })
      .formatToParts(asIfUtc)
      .map((p) => [p.type, Number(p.value)])
  );
  const offset = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute) - asIfUtc;
  return asIfUtc - offset;
}

const HOUR = 3_600_000;

/** When the truck is tied up: first pickup to last delivery. Null when a stop date is missing. */
export function truckWindow(load: Pick<LoadFields, 'call'>): { start: number; end: number } | null {
  const stops = load.call.stops;
  if (stops.length === 0 || stops.some((s) => !s.date)) return null;
  const first = stops[0];
  const last = stops[stops.length - 1];
  // Unknown times count as the whole day; an unknown time zone adds 12 hours either side, to be safe.
  const pad = (s: typeof first) => (s.timeZone ? 0 : 12 * HOUR);
  return {
    start: zonedToUtc(first.date, first.startTime || '00:00', first.timeZone) - pad(first),
    end: zonedToUtc(last.date, last.endTime || last.startTime || '23:59', last.timeZone) + pad(last),
  };
}

/** Other loads that already have this truck at an overlapping time. */
export function findTruckConflicts<L extends Pick<LoadFields, 'truckId' | 'stage' | 'stageBeforeException' | 'call' | 'brokerLoadNumber'> & { id: string }>(
  load: Pick<LoadFields, 'truckId' | 'call'> & { id: string },
  otherLoads: L[]
): L[] {
  if (!load.truckId) return [];
  const mine = truckWindow(load);
  return otherLoads.filter((other) => {
    if (other.id === load.id || other.truckId !== load.truckId || !isTruckBusy(other)) return false;
    const theirs = truckWindow(other);
    if (!mine || !theirs) return true; // can't tell: treat as a clash so a person checks
    return mine.start < theirs.end && theirs.start < mine.end;
  });
}

// ---------------------------------------------------------------------------
// What blocks "Booked"
// ---------------------------------------------------------------------------

export interface Blocker {
  id: string;
  text: string;
}

export interface BookingContext {
  load: LoadLike & { id: string };
  broker: Pick<BrokerFields, 'carrierSetups'> | null;
  /** The carrier's readiness on the Carriers page, with its first reason. */
  carrier: { status: CarrierStatus; summary: string } | null;
  otherLoads: (Pick<LoadFields, 'truckId' | 'stage' | 'stageBeforeException' | 'call' | 'brokerLoadNumber'> & { id: string })[];
}

export function getBookingBlockers(ctx: BookingContext): Blocker[] {
  const { load } = ctx;
  const blockers: Blocker[] = [];

  if (!load.carrierId || !load.truckId) blockers.push({ id: 'block.assigned', text: 'No carrier and truck assigned' });
  else if (!ctx.carrier) blockers.push({ id: 'block.carrier', text: 'Carrier not found on the Carriers page' });
  else if (ctx.carrier.status !== 'Ready') blockers.push({ id: 'block.carrier', text: `Carrier is not ready to dispatch (${ctx.carrier.summary})` });

  const approval = approvalState(load);
  if (approval.state === 'none') blockers.push({ id: 'block.approval', text: 'Carrier has not approved this load yet' });
  if (approval.state === 'rejected') blockers.push({ id: 'block.approval', text: 'Carrier rejected this load' });
  if (approval.state === 'needs_clarification') blockers.push({ id: 'block.approval', text: `Carrier asked a question first: ${approval.question || 'see notes'}` });
  if (approval.state === 'stale') blockers.push({ id: 'block.approval', text: `Changed since the carrier approved (${approval.changes.join(', ')}): get the carrier’s OK again` });

  if (!load.brokerId || !ctx.broker) blockers.push({ id: 'block.packet', text: 'Broker not saved on the Brokers page' });
  else if (load.carrierId && load.call.terms?.packetRequired !== 'no') {
    const status = getCarrierSetup(ctx.broker, load.carrierId).status;
    if (status !== 'approved') blockers.push({ id: 'block.packet', text: `Broker has not approved this carrier’s setup packet (now: ${PACKET_STATUS_LABELS[status]})` });
  }

  const rc = rcState(load);
  if (rc.state === 'not_received') blockers.push({ id: 'block.rc', text: 'Rate confirmation not received yet' });
  if (rc.state === 'checking') blockers.push({ id: 'block.rc', text: `Rate confirmation not fully checked (${rc.left} item${rc.left === 1 ? '' : 's'} left)` });
  if (rc.state === 'wrong') blockers.push({ id: 'block.rc', text: 'Rate confirmation has mistakes: ask the broker to correct it' });
  if (rc.state === 'stale') blockers.push({ id: 'block.rc', text: `Changed since the RC was checked (${rc.changes.join(', ')}): check the revised RC` });

  if (!load.checks['rc.available']) blockers.push({ id: 'block.available', text: 'Broker has not confirmed the load is still available' });

  if (load.truckId) {
    if (!truckWindow(load)) blockers.push({ id: 'block.dates', text: 'Stop dates missing: cannot check the truck is free' });
    for (const other of findTruckConflicts(load, ctx.otherLoads)) {
      blockers.push({ id: `block.conflict.${other.id}`, text: `This truck is already booked on load ${other.brokerLoadNumber || '(no #)'} at an overlapping time` });
    }
  }
  return blockers;
}

/**
 * The fields to save when the carrier answers. A rejection also moves the load to
 * "Carrier rejected", so it can never be booked by mistake.
 */
export function carrierDecisionFields(
  load: Pick<LoadFields, 'stage' | 'stageBeforeException'>,
  approval: CarrierApproval
): Pick<LoadFields, 'carrierApproval'> & Partial<Pick<LoadFields, 'stage' | 'stageBeforeException'>> {
  if (approval.decision !== 'rejected') return { carrierApproval: approval };
  const alreadyException = load.stage === 'carrier_rejected' || load.stage === 'cancelled' || load.stage === 'tonu' || load.stage === 'problem';
  return {
    carrierApproval: approval,
    stage: 'carrier_rejected',
    stageBeforeException: alreadyException ? load.stageBeforeException : load.stage,
  };
}
