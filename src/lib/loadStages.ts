/**
 * What has to happen at each load stage, and what to do next.
 * No file or network access here, so it is easy to test.
 */
import type { CallDetails, LoadFields, LoadStage } from '@/types/loadRecord';
import type { BrokerFields } from '@/types/broker';
import { getCarrierSetup } from '@/lib/brokers';
import { EXCEPTION_STAGES, LOAD_STAGES, stageLabel } from '@/lib/loads';
import { approvalState, getBookingBlockers, rcState, type BookingContext } from '@/lib/booking';
import { bolComplete, bolProblems, hasStatus } from '@/lib/tracking';
import { docState, isUsable, type DocState } from '@/lib/documents';
import { isBooked } from '@/lib/deal';
import type { DocType } from '@/types/document';

/** Everything the checklist needs to know about the load and its links. */
export interface LoadContext {
  load: Pick<
    LoadFields,
    'stage' | 'brokerId' | 'carrierId' | 'truckId' | 'driverId' | 'checks' | 'call' | 'stageBeforeException' | 'carrierApproval' | 'rcCheck' | 'brokerLoadNumber'
  > & { id: string; tracking?: LoadFields['tracking']; plan?: LoadFields['plan'] };
  /** The linked broker, if it was found. */
  broker: Pick<BrokerFields, 'carrierSetups'> | null;
  /** The carrier's readiness (Carriers page). Needed for the booking check. */
  carrier?: BookingContext['carrier'];
  /** All other loads, to catch the same truck booked twice. */
  otherLoads?: BookingContext['otherLoads'];
  /** Driver dispatch sheet: not sent, sent but out of date, sent (latest), or the driver confirmed the latest. */
  sheet?: 'not_sent' | 'outdated' | 'sent' | 'acknowledged';
  /** A "weight / count differs" problem for this load was looked into and closed. */
  freightProblemResolved?: boolean;
  /** This load's invoice (Step 13). */
  invoice?: { state: 'draft' | 'sent' | 'partly_paid' | 'short_paid' | 'paid'; dueDate: string | null } | null;
  /** This load's uploaded documents (type + status). */
  docs?: { type: string; status: 'missing' | 'requested' | 'received' | 'checked' | 'needs_replacement' }[];
  /** Titles of open problems that stop the load moving on (critical, or e.g. receiver refused). */
  blockingProblems?: string[];
  /** Must-pass booking checks that are not green (Booking check tab). */
  bookingCheck?: { id: string; text: string }[];
}

export interface ChecklistItem {
  id: string;
  label: string;
  /**
   * "auto" items are worked out from the load's data (you fix them by entering the data).
   * "tick" items are ticked by the dispatcher, and the app records who and when.
   */
  kind: 'auto' | 'tick';
  done: boolean;
  /** For auto items that are not done: where to fix it. */
  fixHint?: string;
  /** A problem written as a full sentence (e.g. a booking blocker), not a missing detail. */
  isProblem?: boolean;
}

type ItemRule = { id: string; label: string } & (
  | { kind: 'auto'; isDone: (ctx: LoadContext) => boolean; fixHint: string }
  | { kind: 'tick' }
);

const filled = (v: string | null | undefined) => Boolean(v && v.trim());
const tr = (x: LoadContext) => ({ tracking: x.load.tracking ?? null });
const pickups = (c: CallDetails) => c.stops.filter((s) => s.type === 'pickup');
const deliveries = (c: CallDetails) => c.stops.filter((s) => s.type === 'delivery');

const STAGE_RULES: Partial<Record<LoadStage, ItemRule[]>> = {
  found: [
    { id: 'found.broker', label: 'Broker name entered', kind: 'auto', isDone: (x) => filled(x.load.call.broker.companyName), fixHint: 'Enter it on the Call Desk, then press Save to Loads again.' },
    { id: 'found.stops', label: 'Pickup and delivery city entered', kind: 'auto', isDone: (x) => [...pickups(x.load.call), ...deliveries(x.load.call)].length >= 2 && x.load.call.stops.every((s) => filled(s.city) && filled(s.state)), fixHint: 'Enter every stop’s city and state on the Call Desk.' },
    { id: 'found.dates', label: 'Pickup and delivery dates entered', kind: 'auto', isDone: (x) => x.load.call.stops.length > 0 && x.load.call.stops.every((s) => filled(s.date)), fixHint: 'Enter every stop’s date on the Call Desk.' },
    { id: 'found.weight', label: 'Freight weight entered', kind: 'auto', isDone: (x) => x.load.call.freight.totalWeightLbs !== null, fixHint: 'Enter the weight on the Call Desk.' },
    { id: 'found.rate', label: 'Broker rate entered', kind: 'auto', isDone: (x) => x.load.call.rate.brokerBaseRate !== null, fixHint: 'Enter the rate on the Call Desk.' },
    { id: 'found.truck', label: 'Carrier and truck assigned', kind: 'auto', isDone: (x) => Boolean(x.load.carrierId && x.load.truckId), fixHint: 'Pick a truck in “Carrier, truck & driver” below.' },
    { id: 'found.fit', label: 'Checked the load fits the truck (equipment, weight, size)', kind: 'tick' },
  ],
  waiting_carrier_ok: [
    { id: 'carrier_ok.sent', label: 'Sent the load to the carrier (route, stops, rate, extra fees, unknowns)', kind: 'tick' },
    { id: 'carrier_ok.approved', label: 'Carrier approved this load and this rate', kind: 'auto', isDone: (x) => approvalState(x.load).state === 'approved', fixHint: 'Ask the driver in “Call the broker”.' },
    { id: 'carrier_ok.booked', label: 'Booked with the broker', kind: 'auto', isDone: (x) => isBooked(x.load), fixHint: 'Press Book in “Call the broker”.' },
  ],
  broker_setup: [
    { id: 'setup.broker', label: 'Broker saved on the Brokers page', kind: 'auto', isDone: (x) => Boolean(x.load.brokerId && x.broker), fixHint: 'Enter the broker on the Call Desk and press Save to Loads again.' },
    {
      id: 'setup.approved',
      label: 'Broker approved this carrier’s setup packet',
      kind: 'auto',
      isDone: (x) => x.load.call.terms?.packetRequired === 'no' || Boolean(x.broker && x.load.carrierId && getCarrierSetup(x.broker, x.load.carrierId).status === 'approved'),
      fixHint: 'Send the packet, then set it to Approved on the Brokers page.',
    },
  ],
  rc_check: [
    { id: 'rc.received', label: 'Rate confirmation received from the broker', kind: 'auto', isDone: (x) => rcState(x.load).state !== 'not_received', fixHint: 'Enter the date it came in, in “Rate confirmation check” below.' },
    { id: 'rc.matches', label: 'Every RC item checked and matching', kind: 'auto', isDone: (x) => rcState(x.load).state === 'ok', fixHint: 'Mark each item in “Rate confirmation check” below.' },
    { id: 'rc.available', label: 'Broker confirmed the load is still available', kind: 'tick' },
    { id: 'rc.signed', label: 'RC signed by someone allowed to sign', kind: 'tick' },
    { id: 'rc.sent_back', label: 'Signed RC sent back to the broker', kind: 'tick' },
    {
      id: 'rc.stored',
      label: 'Signed RC saved in Documents',
      kind: 'auto',
      isDone: (x) => isUsable(docState((x.docs ?? []) as { type: DocType; status: DocState }[], 'rate_confirmation_signed')),
      fixHint: 'Upload it under Documents as “Rate confirmation, signed copy”.',
    },
  ],
  booked: [
    { id: 'booked.driver', label: 'Driver assigned', kind: 'auto', isDone: (x) => Boolean(x.load.driverId), fixHint: 'Pick the driver in “Carrier, truck & driver” below.' },
    { id: 'booked.sheet', label: 'Driver dispatch sheet sent to the driver', kind: 'auto', isDone: (x) => x.sheet === 'sent' || x.sheet === 'acknowledged', fixHint: 'Send it to the driver, then press “I sent version … to the driver” in “Driver dispatch sheet” below.' },
  ],
  driver_sheet_sent: [
    { id: 'sheet.ack', label: 'Driver confirmed they got and understood the latest sheet', kind: 'auto', isDone: (x) => x.sheet === 'acknowledged', fixHint: 'Press “Driver received it” in “Driver dispatch sheet” below.' },
    { id: 'sheet.hos', label: 'Carrier confirmed the driver has the hours (HOS) to make the appointment', kind: 'tick' },
    { id: 'sheet.pu_number', label: 'Pickup number / reference received from the broker', kind: 'tick' },
    { id: 'sheet.tracking', label: 'Tracking / check-call method agreed', kind: 'tick' },
  ],
  going_to_pickup: [
    { id: 'pickup.arrived', label: 'Driver arrived at pickup (time noted)', kind: 'auto', isDone: (x) => hasStatus(tr(x), 'at_pickup'), fixHint: 'Press “At pickup” in “Tracking” below.' },
    { id: 'pickup.loaded', label: 'Loading finished', kind: 'auto', isDone: (x) => hasStatus(tr(x), 'loaded'), fixHint: 'Press “Loaded” in “Tracking” below.' },
  ],
  loaded: [
    { id: 'loaded.bol', label: 'BOL received (photo) and its counts and weight entered', kind: 'auto', isDone: (x) => bolComplete(x.load.tracking?.bol ?? null), fixHint: 'Fill in “BOL check” in “Tracking” below.' },
    {
      id: 'loaded.bol_match',
      label: 'BOL pieces / pallets / weight match what was loaded',
      kind: 'auto',
      isDone: (x) => bolComplete(x.load.tracking?.bol ?? null) && (bolProblems(x.load.tracking?.bol ?? null, x.load.call).length === 0 || Boolean(x.freightProblemResolved)),
      fixHint: 'They differ: do not continue on a guess. Open a “Weight / count differs” problem and close it once sorted.',
    },
    { id: 'loaded.seal', label: 'Seal number written down (or no seal used)', kind: 'auto', isDone: (x) => Boolean(x.load.tracking?.bol && (x.load.tracking.bol.noSeal || x.load.tracking.bol.sealNumber.trim())), fixHint: 'Enter it in “BOL check” in “Tracking” below.' },
  ],
  in_transit: [
    { id: 'transit.updates', label: 'Broker kept updated (check calls)', kind: 'tick' },
    { id: 'transit.arrived', label: 'Driver arrived at delivery', kind: 'auto', isDone: (x) => hasStatus(tr(x), 'at_delivery'), fixHint: 'Press “At delivery” in “Tracking” below.' },
  ],
  delivered: [
    { id: 'delivered.unloaded', label: 'Unloading finished', kind: 'auto', isDone: (x) => hasStatus(tr(x), 'delivered'), fixHint: 'Press “Delivered” in “Tracking” below.' },
    {
      id: 'delivered.pod',
      label: 'Signed POD received and readable',
      kind: 'auto',
      isDone: (x) => isUsable(docState((x.docs ?? []) as { type: DocType; status: DocState }[], 'pod')),
      fixHint: 'Upload the POD here or under Documents (POD pending until then). If it is unreadable, set it to “Needs replacement” and ask for a clear copy.',
    },
    { id: 'delivered.exceptions', label: 'Any shortage or damage written on the POD and reported (or none)', kind: 'tick' },
    { id: 'delivered.invoice', label: 'Invoice sent with RC + BOL + POD (+ lumper receipt)', kind: 'auto', isDone: (x) => Boolean(x.invoice && x.invoice.state !== 'draft'), fixHint: 'Make and send it in “Invoice” below.' },
  ],
  invoiced: [
    { id: 'invoiced.due', label: 'Payment due date known (follow up on it)', kind: 'auto', isDone: (x) => Boolean(x.invoice?.dueDate), fixHint: 'Enter the due date in “Invoice” below (or the broker’s payment terms on the Brokers page).' },
    {
      id: 'invoiced.paid',
      label: 'Paid in full (with remittance proof)',
      kind: 'auto',
      isDone: (x) => x.invoice?.state === 'paid',
      fixHint: 'Record each payment with its remittance / check number in “Invoice” below. If it is short, mark it short paid.',
    },
  ],
  paid: [],
};

export function isExceptionStage(stage: LoadStage): boolean {
  return EXCEPTION_STAGES.some((s) => s.id === stage);
}

/** The stage after this one, or null at the end (or for exception stages). */
export function nextStage(stage: LoadStage): LoadStage | null {
  const i = LOAD_STAGES.findIndex((s) => s.id === stage);
  return i >= 0 && i < LOAD_STAGES.length - 1 ? LOAD_STAGES[i + 1].id : null;
}

export function stageIndex(stage: LoadStage): number {
  return LOAD_STAGES.findIndex((s) => s.id === stage);
}

export function getChecklist(ctx: LoadContext, stage: LoadStage = ctx.load.stage): ChecklistItem[] {
  return (STAGE_RULES[stage] ?? []).map((rule) =>
    rule.kind === 'auto'
      ? { id: rule.id, label: rule.label, kind: 'auto', done: rule.isDone(ctx), fixHint: rule.fixHint }
      : { id: rule.id, label: rule.label, kind: 'tick', done: Boolean(ctx.load.checks[rule.id]) }
  );
}

export interface NextAction {
  /** One sentence: what to do now. */
  text: string;
  /** Everything still missing at this stage. */
  missing: ChecklistItem[];
  /** The stage the load can move to now, when the checklist is done. */
  canMoveTo: LoadStage | null;
}

export function getNextAction(ctx: LoadContext): NextAction {
  const stage = ctx.load.stage;
  if (stage === 'problem') {
    return { text: 'Solve the open problem, then return the load to its stage.', missing: [], canMoveTo: null };
  }
  if (isExceptionStage(stage)) {
    return { text: `Closed as “${stageLabel(stage)}”. Nothing more to do unless it is reopened.`, missing: [], canMoveTo: null };
  }
  const missing = getChecklist(ctx).filter((i) => !i.done);
  const next = nextStage(stage);

  // A wrong RC needs a clearer instruction than "not all matching".
  const rcItem = missing.find((m) => m.id === 'rc.matches');
  const rcNow = rcState(ctx.load);
  if (rcItem && rcNow.state === 'wrong') {
    rcItem.label = 'RC has mistakes: ask the broker to correct it';
    rcItem.isProblem = true;
    rcItem.fixHint = 'The message is ready in “Rate confirmation check” below. Don’t sign until it is fixed.';
  }
  if (rcItem && rcNow.state === 'stale') {
    rcItem.label = `Changed since the RC was checked (${rcNow.changes.join(', ')}): get and check a revised RC`;
    rcItem.isProblem = true;
    rcItem.fixHint = 'Use “New RC received” in “Rate confirmation check” below.';
  }

  // Booking: every safety check must pass before "Booked". The RC and "still available"
  // checks are already items in this stage's checklist, so they are not listed twice.
  if (next === 'booked') {
    for (const b of bookingBlockers(ctx)) {
      if (b.id === 'block.rc' || b.id === 'block.available') continue;
      missing.push({ id: b.id, label: b.text, kind: 'auto', done: false, isProblem: true });
    }
    for (const b of ctx.bookingCheck ?? []) {
      missing.push({ id: b.id, label: b.text, kind: 'auto', done: false, isProblem: true, fixHint: 'See the “Booking check” tab.' });
    }
  }

  // After booking: if a key term changed, the carrier (and the RC) must be done again first.
  if (stageIndex(stage) >= stageIndex('booked') && stage !== 'paid' && stage !== 'invoiced') {
    const approval = approvalState(ctx.load);
    if (approval.state !== 'approved') {
      missing.unshift({
        id: 'block.approval',
        label: approval.state === 'stale' ? `Changed since the carrier approved (${approval.changes.join(', ')}): get the carrier’s OK again` : 'Carrier OK is missing',
        kind: 'auto',
        done: false,
        isProblem: true,
        fixHint: 'Record it in “Carrier OK” below.',
      });
    }
    const rc = rcState(ctx.load);
    if (rc.state === 'stale') {
      missing.splice(approval.state === 'approved' ? 0 : 1, 0, {
        id: 'block.rc',
        label: `Changed since the RC was checked (${rc.changes.join(', ')}): get and check a revised RC`,
        kind: 'auto',
        done: false,
        isProblem: true,
        fixHint: 'Use “New RC received” in “Rate confirmation check” below.',
      });
    }
  }

  for (const title of [...(ctx.blockingProblems ?? [])].reverse()) {
    missing.unshift({
      id: `block.problem.${title}`,
      label: `Open problem: ${title}. Sort it out and close it before moving on`,
      kind: 'auto',
      done: false,
      isProblem: true,
      fixHint: 'See “Problems” below.',
    });
  }

  if (ctx.sheet === 'outdated' && stageIndex(stage) >= stageIndex('driver_sheet_sent') && stageIndex(stage) <= stageIndex('in_transit')) {
    missing.unshift({
      id: 'block.sheet',
      label: 'The load changed after the driver got the sheet: send the new version',
      kind: 'auto',
      done: false,
      isProblem: true,
      fixHint: 'Send the new version, press “I sent version … to the driver” in “Driver dispatch sheet” below, then get the driver to confirm it.',
    });
  }

  if (missing.length > 0) {
    const first = missing[0];
    return {
      text:
        first.kind === 'tick'
          ? `Do this, then tick it: ${first.label}.`
          : `${first.label}${first.isProblem ? '.' : ': missing.'} ${first.fixHint ?? ''}`.trim(),
      missing,
      canMoveTo: null,
    };
  }
  if (!next) return { text: 'Load is paid and closed. Nothing more to do.', missing: [], canMoveTo: null };
  return { text: `Everything for “${stageLabel(stage)}” is done. Move the load to “${stageLabel(next)}”.`, missing: [], canMoveTo: next };
}

/** Everything that blocks "Booked" right now (also checked by the server). */
export function bookingBlockers(ctx: LoadContext) {
  return getBookingBlockers({ load: ctx.load, broker: ctx.broker, carrier: ctx.carrier ?? null, otherLoads: ctx.otherLoads ?? [] });
}

// ---------------------------------------------------------------------------
// Documents this load needs
// ---------------------------------------------------------------------------

export type LoadDocumentType = 'rate_confirmation' | 'driver_sheet' | 'bol' | 'pod' | 'lumper_receipt' | 'invoice';

export const LOAD_DOCUMENT_LABELS: Record<LoadDocumentType, string> = {
  rate_confirmation: 'Rate confirmation (RC)',
  driver_sheet: 'Driver dispatch sheet',
  bol: 'Bill of lading (BOL)',
  pod: 'Proof of delivery (POD)',
  lumper_receipt: 'Lumper receipt',
  invoice: 'Invoice',
};

/** Each document and the stage from which it is needed. */
const DOCUMENT_NEEDED_FROM: [LoadDocumentType, LoadStage][] = [
  ['rate_confirmation', 'rc_check'],
  ['driver_sheet', 'booked'],
  ['bol', 'loaded'],
  ['pod', 'delivered'],
  ['lumper_receipt', 'delivered'],
  ['invoice', 'invoiced'],
];

/** Which documents this load needs, and whether each is needed already ("now") or later. */
export function getLoadDocuments(load: Pick<LoadFields, 'stage' | 'stageBeforeException' | 'call'>): { type: LoadDocumentType; label: string; neededNow: boolean }[] {
  const stage = isExceptionStage(load.stage) ? (load.stageBeforeException ?? 'found') : load.stage;
  const reached = stageIndex(stage);
  return DOCUMENT_NEEDED_FROM.filter(([type]) => type !== 'lumper_receipt' || load.call.lumper.expected !== 'no').map(([type, from]) => ({
    type,
    label: type === 'lumper_receipt' && load.call.lumper.expected === 'unknown' ? 'Lumper receipt (if a lumper is used)' : LOAD_DOCUMENT_LABELS[type],
    neededNow: reached >= stageIndex(from),
  }));
}

// ---------------------------------------------------------------------------
// Stop times
// ---------------------------------------------------------------------------

/** Short time-zone name for a stop, e.g. "CST" or "CDT", for that date. */
export function timeZoneAbbreviation(timeZone: string, date: string): string {
  if (!timeZone) return '';
  try {
    const at = date ? new Date(`${date}T12:00:00Z`) : new Date(Date.UTC(2026, 0, 15, 12));
    const part = new Intl.DateTimeFormat('en-US', { timeZone, timeZoneName: 'short' })
      .formatToParts(at)
      .find((p) => p.type === 'timeZoneName');
    return part?.value ?? timeZone;
  } catch {
    return timeZone;
  }
}

/** "Mon, Dec 14 · 08:00–10:00 CST (local time at the stop)". Unknown parts say so. */
export function stopTimeText(stop: Pick<CallDetails['stops'][number], 'date' | 'startTime' | 'endTime' | 'timeZone' | 'fcfs'>): string {
  const day = stop.date
    ? new Date(`${stop.date}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' })
    : 'Date unknown';
  const times =
    stop.startTime && stop.endTime && stop.startTime !== stop.endTime
      ? `${stop.startTime}–${stop.endTime}`
      : stop.startTime || stop.endTime || 'time unknown';
  const zone = stop.timeZone ? ` ${timeZoneAbbreviation(stop.timeZone, stop.date)}` : ' · time zone unknown';
  return `${day} · ${times}${zone}${stop.fcfs === 'yes' ? ' · first come, first served' : ''}`;
}

/** Ticks that are not part of a stage: the ones done on official pages before the call. */
const OTHER_CHECKS: Record<string, string> = {
  'bc.authority_verified': 'Carrier authority checked',
  'bc.broker_authority': 'Broker authority checked',
  'bc.broker_credit': 'Broker credit checked',
  'bc.permits': 'Permits checked',
  'vet.bond': 'Broker bond checked',
};

/** The readable label of a checklist item id, e.g. "rc.matches". */
export function checkLabel(id: string): string {
  if (OTHER_CHECKS[id]) return OTHER_CHECKS[id];
  for (const rules of Object.values(STAGE_RULES)) {
    const rule = rules?.find((r) => r.id === id);
    if (rule) return rule.label;
  }
  return id;
}
