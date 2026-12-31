/** Times of a load on the clock, and whether a truck is already taken. Pure. */
import type { LoadFields, LoadStage } from '@/types/loadRecord';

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

/** Taken from the moment it is booked until it is delivered. */
const BUSY: LoadStage[] = ['broker_setup', 'rc_check', 'booked', 'driver_sheet_sent', 'going_to_pickup', 'loaded', 'in_transit'];
const isTruckBusy = (load: Pick<LoadFields, 'stage' | 'stageBeforeException'>) => BUSY.includes((load.stage === 'problem' && load.stageBeforeException) || load.stage);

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
