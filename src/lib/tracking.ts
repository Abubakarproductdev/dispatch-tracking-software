/**
 * Tracking rules: status updates, stop arrival/departure, BOL check and check-call reminders.
 * No file or network access here.
 */
import type { BolCheck, CallDetails, LoadFields, LoadStage, TrackingLog, TrackingStatus, TrackingUpdate, UpdateSource } from '@/types/loadRecord';

export const TRACKING_STATUSES: { id: Exclude<TrackingStatus, 'check_call'>; label: string; stage: LoadStage | null; stopType: 'pickup' | 'delivery' | null }[] = [
  { id: 'going_to_pickup', label: 'Going to pickup', stage: 'going_to_pickup', stopType: null },
  { id: 'at_pickup', label: 'At pickup', stage: null, stopType: 'pickup' },
  { id: 'loaded', label: 'Loaded', stage: 'loaded', stopType: 'pickup' },
  { id: 'in_transit', label: 'In transit', stage: 'in_transit', stopType: null },
  { id: 'at_delivery', label: 'At delivery', stage: null, stopType: 'delivery' },
  { id: 'delivered', label: 'Delivered', stage: 'delivered', stopType: 'delivery' },
];

export const STATUS_LABELS: Record<TrackingStatus, string> = {
  ...(Object.fromEntries(TRACKING_STATUSES.map((s) => [s.id, s.label])) as Record<Exclude<TrackingStatus, 'check_call'>, string>),
  check_call: 'Check call',
};

export const SOURCE_LABELS: Record<UpdateSource, string> = {
  driver_call: 'Driver call',
  driver_text: 'Driver text',
  eld_app: 'ELD / tracking app',
  broker: 'Broker',
  dispatcher: 'Dispatcher (manual)',
};

/** Stages where the truck is on the road and check calls are expected. */
export const ON_THE_ROAD: LoadStage[] = ['going_to_pickup', 'loaded', 'in_transit'];

/** Tracking can start before the paperwork is finished: then the driver's own status counts. */
const BEFORE_THE_ROAD: LoadStage[] = ['found', 'waiting_carrier_ok', 'broker_setup', 'rc_check', 'booked', 'driver_sheet_sent'];
const isMoving = (load: Pick<LoadFields, 'tracking'>) => {
  const status = load.tracking?.updates.filter((u) => u.status !== 'check_call').at(-1)?.status;
  return status === 'going_to_pickup' || status === 'loaded' || status === 'in_transit';
};

export function emptyTracking(): TrackingLog {
  return { updates: [], stopTimes: {}, bol: null, checkCallHours: 4 };
}

/** Adds an update; "at stop" / "loaded" / "delivered" also fill that stop's arrival or departure time. */
export function addUpdate(log: TrackingLog | null, update: TrackingUpdate): TrackingLog {
  const t = log ?? emptyTracking();
  const stopTimes = { ...t.stopTimes };
  if (update.stopIndex !== null) {
    const key = String(update.stopIndex);
    const cur = stopTimes[key] ?? { arrivedAt: null, departedAt: null };
    if ((update.status === 'at_pickup' || update.status === 'at_delivery') && !cur.arrivedAt) stopTimes[key] = { ...cur, arrivedAt: update.at };
    if ((update.status === 'loaded' || update.status === 'delivered') && !cur.departedAt) stopTimes[key] = { ...cur, arrivedAt: cur.arrivedAt, departedAt: update.at };
  }
  const updates = [...t.updates, update].sort((a, b) => a.at.localeCompare(b.at));
  return { ...t, updates, stopTimes };
}

export function hasStatus(load: Pick<LoadFields, 'tracking'>, status: TrackingStatus): boolean {
  return Boolean(load.tracking?.updates.some((u) => u.status === status));
}

/** The latest update of any kind (status or check call). */
export function lastUpdate(load: Pick<LoadFields, 'tracking'>): TrackingUpdate | null {
  const u = load.tracking?.updates ?? [];
  return u.length ? u[u.length - 1] : null;
}

/** The first stop of a type that has no departure yet (the one the driver is heading to / at). */
export function currentStopIndex(call: CallDetails, log: TrackingLog | null, type: 'pickup' | 'delivery'): number | null {
  let lastOfType: number | null = null;
  for (let i = 0; i < call.stops.length; i++) {
    if (call.stops[i].type !== type) continue;
    lastOfType = i;
    if (!log?.stopTimes[String(i)]?.departedAt) return i;
  }
  return lastOfType;
}

export type CheckCall = { state: 'not_needed' } | { state: 'ok'; dueAt: string; minutesLeft: number } | { state: 'overdue'; dueAt: string; minutesLate: number };

/** When the next check call is due. Counted from the last update, or from booking if there is none. */
export function checkCallStatus(load: Pick<LoadFields, 'tracking' | 'stage' | 'stageBeforeException'>, now: Date, since: string | null = null): CheckCall {
  const stage = load.stage === 'problem' ? load.stageBeforeException : load.stage;
  if (!stage || !(ON_THE_ROAD.includes(stage) || (BEFORE_THE_ROAD.includes(stage) && isMoving(load)))) return { state: 'not_needed' };
  const from = lastUpdate(load)?.at ?? since;
  if (!from) return { state: 'overdue', dueAt: now.toISOString(), minutesLate: 0 };
  const hours = load.tracking?.checkCallHours || 4;
  const due = new Date(new Date(from).getTime() + hours * 3_600_000);
  const diff = Math.round((due.getTime() - now.getTime()) / 60_000);
  return diff >= 0 ? { state: 'ok', dueAt: due.toISOString(), minutesLeft: diff } : { state: 'overdue', dueAt: due.toISOString(), minutesLate: -diff };
}

/** Time at a stop, and how much of it is past the free time (possible detention, needs broker approval). */
export function stopWait(times: { arrivedAt: string | null; departedAt: string | null } | undefined, freeTimeHours: number | null, now: Date) {
  if (!times?.arrivedAt) return null;
  const end = times.departedAt ? new Date(times.departedAt) : now;
  const minutes = Math.max(0, Math.round((end.getTime() - new Date(times.arrivedAt).getTime()) / 60_000));
  const free = freeTimeHours === null ? null : freeTimeHours * 60;
  return { minutes, stillThere: !times.departedAt, overFreeMinutes: free === null ? null : Math.max(0, minutes - free) };
}

export function durationText(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h ? `${h} h ${m.toString().padStart(2, '0')} min` : `${m} min`;
}

/** Differences between the BOL, what was loaded, and the load details. Empty list = everything matches. */
export function bolProblems(bol: BolCheck | null, call: CallDetails): string[] {
  if (!bol) return [];
  const out: string[] = [];
  const diff = (label: string, a: number | null, b: number | null, aName: string, bName: string) => {
    if (a !== null && b !== null && a !== b) out.push(`${label}: ${aName} ${a.toLocaleString('en-US')}, ${bName} ${b.toLocaleString('en-US')}`);
  };
  diff('Pieces', bol.bolPieces, bol.loadedPieces, 'BOL says', 'driver counted');
  diff('Pallets', bol.bolPallets, bol.loadedPallets, 'BOL says', 'driver counted');
  diff('Pieces', bol.bolPieces, bol.loadedPieces === null ? call.freight.pieces : null, 'BOL says', 'load says');
  diff('Pallets', bol.bolPallets, bol.loadedPallets === null ? call.freight.pallets : null, 'BOL says', 'load says');
  diff('Weight (lbs)', bol.bolWeightLbs, call.freight.totalWeightLbs, 'BOL says', 'load says');
  return out;
}

/** BOL check is complete: photo in, counts entered, seal written down (or no seal). */
export function bolComplete(bol: BolCheck | null): boolean {
  return Boolean(bol && bolMissing(bol).length === 0);
}

/** What is still needed before the BOL check is complete, in plain words. */
export function bolMissing(bol: BolCheck): string[] {
  return [
    !bol.photoReceived && 'BOL photo',
    bol.bolPieces === null && bol.bolPallets === null && 'pieces or pallets',
    bol.bolWeightLbs === null && 'weight',
    !bol.noSeal && !bol.sealNumber.trim() && 'seal number',
  ].filter((x) => typeof x === 'string');
}
