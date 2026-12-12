/**
 * Driving-hours planner for property-carrying drivers (49 CFR 395.3):
 * 11 h driving, 14 h window, 30-min break after 8 h of driving, 60/70 h cycle, 10 h off, 34 h restart.
 *
 * It only helps plan times. It is not an ELD, it does not know what the driver really did,
 * and a GPS location never proves legal hours. The driver and the ELD always decide.
 */

export const HOS = { drive: 11 * 60, window: 14 * 60, breakAfter: 8 * 60, breakLength: 30, offDuty: 10 * 60, restart: 34 * 60, cycle: 70 * 60 };

export interface HoursLeft {
  /** Hours, as read by the driver from the ELD. null = unknown. */
  drive: number | null;
  duty: number | null;
  cycle: number | null;
}

export interface TripPart {
  kind: 'drive' | 'break' | 'rest' | 'restart' | 'work';
  /** UTC milliseconds. */
  start: number;
  end: number;
  /** Driving minutes since the start of the trip, before and after this part. */
  fromDrive: number;
  toDrive: number;
}

export interface TripPlan {
  parts: TripPart[];
  arriveAt: number;
  /** Full hours were assumed because the driver's real hours are unknown. */
  assumedFull: boolean;
  rests: number;
  breaks: number;
}

/** Work at a stop (loading, unloading): on duty, not driving. */
export interface StopWork {
  atDrive: number;
  minutes: number;
}

/** Lays the trip out on the clock without ever going over the limits. */
export function planTrip(driveMinutes: number, departAt: number, left: HoursLeft, work: StopWork[] = []): TripPlan {
  const parts: TripPart[] = [];
  const minutes = (h: number | null, full: number) => (h === null ? full : Math.max(0, Math.min(full, Math.round(h * 60))));
  let drive = minutes(left.drive, HOS.drive);
  let window = minutes(left.duty, HOS.window);
  let cycle = minutes(left.cycle, HOS.cycle);
  // Driving already done today counts towards the 8 hours before a break (the careful way).
  let sinceBreak = Math.min(HOS.breakAfter, HOS.drive - drive);
  let clock = departAt;
  let done = 0;
  const total = Math.max(0, Math.round(driveMinutes));
  const todo = [...work].filter((w) => w.minutes > 0).sort((a, b) => a.atDrive - b.atDrive);

  const add = (kind: TripPart['kind'], length: number, driven = 0) => {
    parts.push({ kind, start: clock, end: clock + length * 60_000, fromDrive: done, toDrive: done + driven });
    clock += length * 60_000;
    done += driven;
  };
  const rest = () => {
    if (cycle <= 0) {
      add('restart', HOS.restart);
      cycle = HOS.cycle;
    } else {
      add('rest', HOS.offDuty);
    }
    drive = HOS.drive;
    window = HOS.window;
    sinceBreak = 0;
  };

  for (let guard = 0; guard < 500; guard++) {
    const next = todo[0];
    if (next && next.atDrive <= done) {
      add('work', next.minutes);
      window = Math.max(0, window - next.minutes);
      cycle = Math.max(0, cycle - next.minutes);
      if (next.minutes >= HOS.breakLength) sinceBreak = 0; // 30 minutes not driving counts as the break
      todo.shift();
      continue;
    }
    if (done >= total) break;
    if (drive <= 0 || window <= 0 || cycle <= 0) {
      rest();
      continue;
    }
    if (sinceBreak >= HOS.breakAfter) {
      add('break', HOS.breakLength);
      window = Math.max(0, window - HOS.breakLength);
      sinceBreak = 0;
      continue;
    }
    const step = Math.min(total - done, drive, window, cycle, HOS.breakAfter - sinceBreak, next ? Math.max(1, next.atDrive - done) : Infinity);
    add('drive', step, step);
    drive -= step;
    window -= step;
    cycle -= step;
    sinceBreak += step;
  }

  return {
    parts,
    arriveAt: clock,
    assumedFull: left.drive === null || left.duty === null,
    rests: parts.filter((p) => p.kind === 'rest' || p.kind === 'restart').length,
    breaks: parts.filter((p) => p.kind === 'break').length,
  };
}

/** Clock time (UTC ms) when the truck has driven this many minutes. */
export function clockAt(plan: TripPlan, driveMinute: number): number {
  const part = plan.parts.find((p) => p.kind === 'drive' && driveMinute <= p.toDrive && driveMinute >= p.fromDrive);
  if (!part) return driveMinute <= 0 ? (plan.parts[0]?.start ?? plan.arriveAt) : plan.arriveAt;
  return part.start + (driveMinute - part.fromDrive) * 60_000;
}

/** What to tell the dispatcher when the plan does not reach the appointment. Never "drive longer". */
export function lateMessage(arriveAt: number, dueAt: number): string | null {
  const late = Math.ceil((arriveAt - dueAt) / 60_000);
  if (late <= 0) return null;
  const h = Math.floor(late / 60);
  return `About ${h ? `${h} h ` : ''}${late % 60} min late within legal hours. Ask the broker to move the appointment. Do not ask the driver to drive longer.`;
}
