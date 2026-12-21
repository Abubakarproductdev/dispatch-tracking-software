/**
 * The 15-stage progress tracker, from booking to closing. Built from what is already on the load
 * (tracking updates, documents, ticks), plus three stages the dispatcher marks by hand.
 * Tracking is manual: the app has no live GPS. Pure: no network.
 */
import { stageIndex } from '@/lib/booking';
import { docState, isUsable } from '@/lib/documents';
import { checkCallStatus } from '@/lib/tracking';
import type { DocType } from '@/types/document';
import type { LoadFields, TrackingStatus } from '@/types/loadRecord';

export type ProgressId =
  | 'booked' | 'rc_signed' | 'driver_assigned' | 'heading_to_pickup' | 'approaching_pickup'
  | 'checked_in' | 'loaded' | 'bol_received' | 'in_transit' | 'approaching_delivery'
  | 'arrived' | 'unloading' | 'delivered' | 'pod_received' | 'closed';

export type Who = 'Dispatcher' | 'Driver' | 'Carrier' | 'Broker' | 'Shipper' | 'Receiver';

export interface ProgressDef {
  id: ProgressId;
  label: string;
  who: Who[];
  /** What to do to finish this stage. */
  action: string;
  /** What comes after. */
  next: string;
  docs: DocType[];
  /** How the stage gets done: a tracking update, a hand mark (saved in load.checks), or worked out from the load. */
  via: { kind: 'tracking'; status: Exclude<TrackingStatus, 'check_call'> } | { kind: 'mark' } | { kind: 'derived' };
}

export const MARK_PREFIX = 'progress.';

export const PROGRESS: ProgressDef[] = [
  { id: 'booked', label: 'Booked', who: ['Dispatcher'], action: 'Pass every must-pass booking check, then book the load with the broker.', next: 'Get the rate confirmation signed.', docs: ['rate_confirmation'], via: { kind: 'derived' } },
  { id: 'rc_signed', label: 'RC signed', who: ['Carrier', 'Dispatcher'], action: 'Check the RC line by line, get it signed and send it back to the broker.', next: 'Assign the driver.', docs: ['rate_confirmation_signed'], via: { kind: 'derived' } },
  { id: 'driver_assigned', label: 'Driver assigned', who: ['Dispatcher', 'Carrier'], action: 'Pick the driver, send the dispatch sheet and get the driver to confirm it.', next: 'Driver leaves for pickup.', docs: ['driver_sheet'], via: { kind: 'derived' } },
  { id: 'heading_to_pickup', label: 'Heading to pickup', who: ['Driver'], action: 'Driver confirms they are rolling to the shipper, with an ETA.', next: 'Tell the broker the ETA.', docs: [], via: { kind: 'tracking', status: 'going_to_pickup' } },
  { id: 'approaching_pickup', label: 'Approaching pickup', who: ['Driver', 'Dispatcher'], action: 'About 30 minutes out: driver calls in; you tell the broker.', next: 'Driver checks in at the shipper.', docs: [], via: { kind: 'mark' } },
  { id: 'checked_in', label: 'Checked in at pickup', who: ['Driver', 'Shipper'], action: 'Driver checks in with the pickup number and sends the check-in time.', next: 'Wait for loading. Watch free time for detention.', docs: [], via: { kind: 'tracking', status: 'at_pickup' } },
  { id: 'loaded', label: 'Loaded', who: ['Driver', 'Shipper'], action: 'Driver checks count, condition and seal before signing the BOL.', next: 'Get the BOL photo.', docs: [], via: { kind: 'tracking', status: 'loaded' } },
  { id: 'bol_received', label: 'BOL received', who: ['Driver', 'Dispatcher'], action: 'Get a clear BOL photo and check it against the load: pieces, weight, seal.', next: 'Send the loaded update to the broker.', docs: ['bol'], via: { kind: 'derived' } },
  { id: 'in_transit', label: 'In transit', who: ['Driver', 'Dispatcher'], action: 'Check calls on time; send the broker location and ETA updates.', next: 'Plan the delivery arrival within legal hours.', docs: [], via: { kind: 'tracking', status: 'in_transit' } },
  { id: 'approaching_delivery', label: 'Approaching delivery', who: ['Driver', 'Dispatcher'], action: 'About 30–60 minutes out: tell the broker the ETA.', next: 'Driver checks in at the receiver.', docs: [], via: { kind: 'mark' } },
  { id: 'arrived', label: 'Arrived at delivery', who: ['Driver', 'Receiver'], action: 'Driver checks in and sends the arrival time.', next: 'Unloading.', docs: [], via: { kind: 'tracking', status: 'at_delivery' } },
  { id: 'unloading', label: 'Unloading', who: ['Receiver', 'Driver'], action: 'Watch free time. Lumper only with broker approval and a receipt.', next: 'Driver gets the signed POD.', docs: ['lumper_receipt'], via: { kind: 'mark' } },
  { id: 'delivered', label: 'Delivered', who: ['Driver', 'Receiver'], action: 'Driver gets the POD signed with any shortage or damage written on it.', next: 'Get the POD photo.', docs: [], via: { kind: 'tracking', status: 'delivered' } },
  { id: 'pod_received', label: 'POD received', who: ['Driver', 'Dispatcher'], action: 'Upload a clear POD and send it to the broker.', next: 'Close the load and invoice.', docs: ['pod'], via: { kind: 'derived' } },
  { id: 'closed', label: 'Closed', who: ['Dispatcher'], action: 'Finish the closing checklist: documents, empty location, payment terms.', next: 'Invoice and get paid.', docs: ['invoice'], via: { kind: 'derived' } },
];

export interface ProgressStep extends ProgressDef {
  state: 'done' | 'current' | 'waiting';
  /** When it was done (ISO), when known. */
  at: string | null;
  by: string;
  /** Documents for this stage that are on file. */
  docsOnFile: DocType[];
}

type LoadPart = Pick<LoadFields, 'stage' | 'stageBeforeException' | 'driverId' | 'checks' | 'tracking' | 'driverSheet' | 'closing' | 'rcCheck'>;

export function buildProgress(load: LoadPart, docs: { type: string; status: 'missing' | 'requested' | 'received' | 'checked' | 'needs_replacement' }[]): ProgressStep[] {
  const stage = load.stage === 'problem' && load.stageBeforeException ? load.stageBeforeException : load.stage;
  const updates = load.tracking?.updates ?? [];
  const firstUpdate = (s: TrackingStatus) => updates.find((u) => u.status === s) ?? null;
  const has = (t: DocType) => isUsable(docState(docs as never, t));
  const mark = (id: ProgressId) => load.checks[`${MARK_PREFIX}${id}`] ?? null;

  const doneInfo = (d: ProgressDef): { done: boolean; at: string | null; by: string } => {
    if (d.via.kind === 'tracking') {
      const u = firstUpdate(d.via.status);
      return { done: Boolean(u), at: u?.at ?? null, by: u?.by ?? '' };
    }
    if (d.via.kind === 'mark') {
      const m = mark(d.id);
      return { done: Boolean(m), at: m?.at ?? null, by: m?.by ?? '' };
    }
    switch (d.id) {
      case 'booked':
        return { done: stageIndex(stage) >= stageIndex('booked'), at: null, by: '' };
      case 'rc_signed': {
        const m = load.checks['rc.signed'];
        return { done: Boolean(m) || has('rate_confirmation_signed'), at: m?.at ?? null, by: m?.by ?? '' };
      }
      case 'driver_assigned': {
        const v = load.driverSheet?.versions.at(-1);
        return { done: Boolean(load.driverId) && Boolean(v), at: v?.sentAt ?? null, by: v?.sentBy ?? '' };
      }
      case 'bol_received':
        return { done: Boolean(load.tracking?.bol?.photoReceived) || has('bol'), at: load.tracking?.bol?.checkedAt || null, by: load.tracking?.bol?.checkedBy ?? '' };
      case 'pod_received':
        return { done: has('pod'), at: null, by: '' };
      case 'closed':
        return { done: Boolean(load.closing?.closedAt), at: load.closing?.closedAt ?? null, by: load.closing?.closedBy ?? '' };
      default:
        return { done: false, at: null, by: '' };
    }
  };

  const infos = PROGRESS.map(doneInfo);
  // A later stage being done means the earlier tracking/mark stages were passed (the driver may not have called each one in).
  const lastDone = infos.map((i) => i.done).lastIndexOf(true);
  let currentSet = false;
  return PROGRESS.map((d, i) => {
    const info = infos[i];
    const passed = !info.done && i < lastDone && d.via.kind !== 'derived';
    const done = info.done || passed;
    let state: ProgressStep['state'] = done ? 'done' : 'waiting';
    if (!done && !currentSet) {
      state = 'current';
      currentSet = true;
    }
    return { ...d, state, at: info.at, by: info.by, docsOnFile: d.docs.filter(has) };
  });
}

export interface Reminder {
  id: string;
  tone: 'red' | 'amber';
  text: string;
}

/** Updates that are due now: check calls, broker updates after key events. */
export function progressReminders(load: LoadPart, steps: ProgressStep[], now: Date): Reminder[] {
  const out: Reminder[] = [];
  const cc = checkCallStatus(load, now);
  if (cc.state === 'overdue') out.push({ id: 'checkcall', tone: 'red', text: `Driver check call is ${cc.minutesLate ? `${cc.minutesLate} min late` : 'due now'}: call the driver for location and ETA.` });
  else if (cc.state === 'ok' && cc.minutesLeft <= 30) out.push({ id: 'checkcall', tone: 'amber', text: `Driver check call due in ${cc.minutesLeft} min.` });
  const updates = load.tracking?.updates ?? [];
  const notTold = updates.filter((u) => !u.brokerUpdated && u.status !== 'check_call');
  if (notTold.length) out.push({ id: 'broker', tone: 'amber', text: `Broker not told yet about: ${[...new Set(notTold.map((u) => u.status.replace(/_/g, ' ')))].join(', ')}. Send the update and tick “broker updated”.` });
  const step = (id: ProgressId) => steps.find((s) => s.id === id)!;
  if (step('loaded').state === 'done' && step('bol_received').state !== 'done') out.push({ id: 'bol', tone: 'red', text: 'Loaded but no BOL yet: ask the driver for a clear BOL photo now.' });
  if (step('delivered').state === 'done' && step('pod_received').state !== 'done') out.push({ id: 'pod', tone: 'red', text: 'Delivered but no POD on file: get the POD photo before the driver leaves the area.' });
  return out;
}
