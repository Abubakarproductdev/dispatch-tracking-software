/** Puts a truck route (or, without one, a rough plan from the typed miles) on the clock. Pure: no network. */
import { clockAt, planTrip, type HoursLeft, type TripPlan } from '@/lib/hos';
import type { FoundPlace, LatLon, PointWeather, RoadEvent, TruckRoute } from '@/types/route';
import { milesBetween, sampleByTime } from './geo';
import { alertCovers, estimateRisks } from './risk';

export interface TripStop {
  label: string;
  /** true = only a town on the way, where the truck does not stop. */
  passing: boolean;
  place: FoundPlace;
  /** Driving minutes from the pickup. The drive TO the pickup is negative. */
  minute: number;
}

/** A point where we look at the weather. */
export interface Spot {
  at: LatLon;
  minute: number;
  clock: number;
  /** Set when this point is one of the stops. */
  stop: string | null;
}

export interface Trip {
  /** false = no truck route: times come from typed miles and a typed speed. */
  isRoute: boolean;
  stops: TripStop[];
  spots: Spot[];
  plan: TripPlan;
  /** When to leave for the pickup (UTC ms), or null when the truck's place is unknown. */
  leaveBy: number | null;
  arriveAt: number;
  loadedMiles: number;
  deadheadMiles: number | null;
  loadedMinutes: number;
  deadheadMinutes: number;
  pickupAt: number;
}

/** Planning time at each extra stop between pickup and final delivery. */
export const EXTRA_STOP_MINUTES = 120;
/** Extra time to reach the pickup early. */
export const PICKUP_BUFFER_MINUTES = 30;

/** Clock time for a driving minute. Before the pickup we count back from the appointment. */
export const clockFor = (trip: Pick<Trip, 'plan' | 'pickupAt'>, minute: number) =>
  minute < 0 ? trip.pickupAt + (minute - PICKUP_BUFFER_MINUTES) * 60_000 : clockAt(trip.plan, minute);

interface BuildInput {
  labels: string[];
  places: FoundPlace[];
  /** The first place is where the truck is now, not the pickup. */
  hasDeadhead: boolean;
  /** Labels of towns the truck only drives through. */
  passing?: string[];
  route: TruckRoute | null;
  /** Used only without a route. */
  typedMiles: number | null;
  mph: number;
  /** Pickup appointment and the time the truck leaves the pickup (UTC ms). */
  pickupAt: number;
  departAt: number;
  hours: HoursLeft;
}

/** Returns null when there is neither a route nor typed miles. */
export function buildTrip(input: BuildInput): Trip | null {
  const { labels, places, hasDeadhead, route, typedMiles, mph, pickupAt, departAt, hours } = input;
  const first = hasDeadhead ? 1 : 0;

  let legMinutes: number[];
  let loadedMiles: number;
  let deadheadMiles: number | null = null;
  if (route) {
    legMinutes = route.legs.map((l) => l.driveMinutes);
    loadedMiles = route.legs.slice(first).reduce((sum, l) => sum + l.miles, 0);
    deadheadMiles = hasDeadhead ? route.legs[0].miles : null;
  } else {
    if (!typedMiles || mph <= 0) return null;
    loadedMiles = typedMiles;
    // Share the typed miles between the stops by straight-line distance.
    const straight = places.slice(1).map((p, i) => milesBetween([places[i].lat, places[i].lon], [p.lat, p.lon]));
    const loadedStraight = straight.slice(first).reduce((a, b) => a + b, 0) || 1;
    legMinutes = straight.map((s, i) => (i < first ? 0 : ((s / loadedStraight) * typedMiles * 60) / mph));
  }
  const deadheadMinutes = hasDeadhead && route ? legMinutes[0] : 0;
  const loadedMinutes = legMinutes.slice(first).reduce((a, b) => a + b, 0);

  const stops: TripStop[] = [];
  let minute = -deadheadMinutes;
  places.forEach((place, i) => {
    if (i > 0) minute += legMinutes[i - 1];
    // Without a route the drive to the pickup is unknown, so that place gets no time.
    if (!(i === 0 && hasDeadhead && !route)) stops.push({ label: labels[i], passing: input.passing?.includes(labels[i]) ?? false, place, minute: Math.round(minute) });
  });

  const work = stops.slice(route ? first + 1 : 1, -1)
    .filter((s) => !s.passing)
    .map((s) => ({ atDrive: s.minute, minutes: EXTRA_STOP_MINUTES }));
  const plan = planTrip(loadedMinutes, departAt, hours, work);
  const base = { plan, pickupAt };

  const spots: Spot[] = stops.map((s) => ({ at: [s.place.lat, s.place.lon], minute: s.minute, clock: clockFor(base, s.minute), stop: s.passing ? null : s.label }));
  const pickup = spots.find((s) => s.minute === 0);
  if (pickup) pickup.clock = pickupAt;
  if (route) {
    for (const s of sampleByTime(route.points, route.minutes, 60, 22)) {
      const m = s.driveMinute - deadheadMinutes;
      if (spots.every((x) => Math.abs(x.minute - m) > 25)) spots.push({ at: s.at, minute: m, clock: clockFor(base, m), stop: null });
    }
  }
  spots.sort((a, b) => a.minute - b.minute);

  return {
    isRoute: Boolean(route),
    stops,
    spots,
    plan,
    leaveBy: hasDeadhead && route ? pickupAt - (deadheadMinutes + PICKUP_BUFFER_MINUTES) * 60_000 : null,
    arriveAt: plan.arriveAt,
    loadedMiles: Math.round(loadedMiles * 10) / 10,
    deadheadMiles,
    loadedMinutes: Math.round(loadedMinutes),
    deadheadMinutes: Math.round(deadheadMinutes),
    pickupAt,
  };
}

export type RowKind = 'stop' | 'area' | 'toll' | 'restriction' | 'rest' | 'road';

export interface TripRow {
  id: string;
  kind: RowKind;
  clock: number;
  timeZone: string | null;
  title: string;
  lines: string[];
  /** Short labelled hints: official alerts first, then this app's estimates. */
  flags: { tone: 'red' | 'amber'; text: string; source: 'Official alert' | 'Estimated' | 'Route data' | 'Road report' }[];
  at: LatLon | null;
}

const money = (n: number) => n.toLocaleString('en-US', { style: 'currency', currency: 'USD' });
export const priceText = (low: number | null, high: number | null) =>
  low === null || high === null ? 'Price not given' : low === high ? money(low) : `${money(low)} to ${money(high)}, depending on how it is paid`;

/** Everything along the way in one list, in the order the driver meets it. */
export function tripRows(trip: Trip, route: TruckRoute | null, weather: (PointWeather | null)[], roads: RoadEvent[]): TripRow[] {
  const zoneNear = (minute: number) => {
    let best: string | null = null;
    let gap = Infinity;
    trip.spots.forEach((s, i) => {
      const w = weather[i];
      if (w && Math.abs(s.minute - minute) < gap) {
        gap = Math.abs(s.minute - minute);
        best = w.timeZone;
      }
    });
    return best;
  };
  const rows: (TripRow & { order: number })[] = [];

  trip.spots.forEach((s, i) => {
    const w = weather[i] ?? null;
    const town = w ? `${w.place}, ${w.state}` : `${s.at[0].toFixed(2)}, ${s.at[1].toFixed(2)}`;
    const lines: string[] = [];
    if (w?.forecast) {
      const f = w.forecast;
      lines.push(`Forecast for that hour: ${[f.text, `${f.tempF} °F`, f.windMph !== null && `wind ${f.windMph} mph`, f.rainChance !== null && `${f.rainChance}% chance of rain or snow`].filter(Boolean).join(', ')}`);
    } else if (w) lines.push('No forecast for that time yet. The weather service only looks about 6 days ahead.');
    else lines.push('Weather not available here.');
    if (w?.now) lines.push(`Now at ${w.now.station}: ${[w.now.text, w.now.tempF !== null && `${w.now.tempF} °F`].filter(Boolean).join(', ')}`);
    rows.push({
      id: `spot-${i}`,
      order: s.minute,
      kind: s.stop ? 'stop' : 'area',
      clock: s.clock,
      timeZone: w?.timeZone ?? null,
      title: s.stop ? `${s.stop}${w ? `: ${town}` : ''}` : `Near ${town}`,
      lines,
      flags: [
        ...(w?.alerts ?? [])
          .filter((a) => alertCovers(a, s.clock))
          .map((a) => ({ tone: /severe|extreme/i.test(a.severity) ? ('red' as const) : ('amber' as const), text: a.event, source: 'Official alert' as const })),
        ...estimateRisks(w?.forecast ?? null).map((r) => ({ tone: r.level === 'high' ? ('red' as const) : ('amber' as const), text: `${r.label}: ${r.why}`, source: 'Estimated' as const })),
      ],
      at: s.at,
    });
  });

  trip.plan.parts.forEach((p, i) => {
    if (p.kind === 'drive' || p.kind === 'work') return;
    const at = route ? (sampleAt(route, p.fromDrive + trip.deadheadMinutes) ?? null) : null;
    rows.push({
      id: `rest-${i}`,
      order: p.fromDrive + 0.2,
      kind: 'rest',
      clock: p.start,
      timeZone: zoneNear(p.fromDrive),
      title: p.kind === 'break' ? '30-minute break by here' : p.kind === 'rest' ? '10-hour rest by here' : '34-hour restart by here',
      lines: ['Planned from the hours-of-service limits. The driver and the ELD decide.'],
      flags: [],
      at,
    });
  });

  if (route) {
    route.tolls.forEach((t, i) => {
      const minute = t.driveMinute === null ? 0 : t.driveMinute - trip.deadheadMinutes;
      rows.push({ id: `toll-${i}`, order: minute, kind: 'toll', clock: clockFor(trip, minute), timeZone: zoneNear(minute), title: `Toll: ${t.name}`, lines: [[t.system !== t.name && t.system, priceText(t.low, t.high)].filter(Boolean).join(' · ')], flags: [], at: t.at });
    });
    route.notices.forEach((n, i) => {
      const minute = n.driveMinute === null ? -Infinity : n.driveMinute - trip.deadheadMinutes;
      rows.push({
        id: `notice-${i}`,
        order: minute,
        kind: 'restriction',
        clock: clockFor(trip, Number.isFinite(minute) ? minute : 0),
        timeZone: zoneNear(Number.isFinite(minute) ? minute : 0),
        title: n.critical ? 'This truck is not allowed here' : 'Restriction to check',
        lines: [],
        flags: [{ tone: n.critical ? 'red' : 'amber', text: n.text, source: 'Route data' }],
        at: n.at,
      });
    });
  }

  roads.forEach((e) => {
    const minute = nearestMinute(trip, route, e.at);
    rows.push({
      id: `road-${e.id}`,
      order: minute + 0.1,
      kind: 'road',
      clock: clockFor(trip, minute),
      timeZone: zoneNear(minute),
      title: e.fullClosure ? `Road closed${e.road ? `: ${e.road}` : ''}` : `${{ closure: 'Closure', incident: 'Incident', roadwork: 'Roadwork', winter: 'Winter road report' }[e.kind]}${e.road ? `: ${e.road}` : ''}`,
      lines: [`${e.source}${e.updatedAt ? `, updated ${new Date(e.updatedAt).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' })}` : ''}`],
      flags: [{ tone: e.fullClosure ? 'red' : 'amber', text: e.text, source: 'Road report' }],
      at: e.at,
    });
  });

  return rows.sort((a, b) => a.order - b.order).map(({ id, kind, clock, timeZone, title, lines, flags, at }) => ({ id, kind, clock, timeZone, title, lines, flags, at }));
}

function sampleAt(route: TruckRoute, minute: number): LatLon | undefined {
  const i = route.minutes.findIndex((m) => m >= minute);
  return route.points[i < 0 ? route.points.length - 1 : i];
}

function nearestMinute(trip: Trip, route: TruckRoute | null, at: LatLon | null): number {
  if (!at) return 0;
  let best = 0;
  let gap = Infinity;
  const look = (p: LatLon, minute: number) => {
    const d = (p[0] - at[0]) ** 2 + (p[1] - at[1]) ** 2;
    if (d < gap) {
      gap = d;
      best = minute;
    }
  };
  if (route) route.points.forEach((p, i) => look(p, route.minutes[i] - trip.deadheadMinutes));
  else trip.spots.forEach((s) => look(s.at, s.minute));
  return best;
}

/** "Fort Worth, TX" → city and state, or null. */
export function cityState(text: string): { city: string; state: string } | null {
  const match = text.trim().match(/^(.+?),?\s+([A-Za-z]{2})(?:\s+\d{5})?$/);
  return match ? { city: match[1].replace(/,$/, '').trim(), state: match[2].toUpperCase() } : null;
}
