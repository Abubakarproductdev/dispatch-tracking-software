/**
 * The clock of a trip, and which way is best and why. Pure: no network.
 * Driving minutes come from the route service; breaks and sleep come from the legal hours in `hos`.
 */
import { zonedToUtc } from '@/lib/booking';
import { DEFAULT_TRUCK_PROFILES } from '@/lib/defaults';
import { clockAt, planTrip, type HoursLeft } from '@/lib/hos';
import type { CallDetails } from '@/types/loadRecord';
import type { LoadStop } from '@/types/load';
import type { FoundRoute, TripPartView, TripStopInput, TruckKind } from '@/types/trip';

/** Planning time at a pickup or a stop on the way. */
export const LOADING_MINUTES = 120;
/** What it costs to run a truck one mile, when the carrier's own number is not known. ATRI 2026 report, US average for 2025. */
export const USUAL_COST_PER_MILE = 2.34;

const MIN = 60_000;
const FULL_REST = 600;

// ---------------------------------------------------------------------------
// What goes in
// ---------------------------------------------------------------------------

const stopTime = (s: LoadStop, time: string) => {
  if (!s.date || !time) return null;
  const t = zonedToUtc(s.date, time, s.timeZone);
  return Number.isFinite(t) ? t : null;
};

/** New loads start with the example truck's home town. That is not where the real truck is. */
const EXAMPLE_TOWNS = new Set(DEFAULT_TRUCK_PROFILES.map((t) => t.baseLocation));
export const typedLocation = (text: string): string => (EXAMPLE_TOWNS.has(text) ? '' : text);

/** One line for the address search. */
export const addressOf = (s: Pick<TripStopInput, 'address' | 'city' | 'state' | 'zip'>) =>
  [s.address.trim(), s.city.trim(), [s.state.trim(), s.zip.trim()].filter(Boolean).join(' ')].filter(Boolean).join(', ');

export function tripStops(stops: LoadStop[]): TripStopInput[] {
  return stops.map((s) => ({
    address: s.streetAddress, city: s.city, state: s.state, zip: s.zip,
    openAt: stopTime(s, s.startTime || s.endTime), dueAt: stopTime(s, s.endTime || s.startTime),
  }));
}

/** Changes when anything changes that the answer depends on. */
export const tripKey = (call: Pick<CallDetails, 'stops'>, from: string, kind: TruckKind, driveHoursLeft: number | null): string =>
  JSON.stringify([from.trim().toLowerCase(), kind, driveHoursLeft, tripStops(call.stops)]);

// ---------------------------------------------------------------------------
// The clock
// ---------------------------------------------------------------------------

export interface TripClock {
  pickupArriveAt: number;
  /** Loaded and ready to roll. */
  loadedAt: number;
  arriveAt: number;
  parts: TripPartView[];
  /** Clock time when the truck has driven this many minutes after the pickup. */
  at: (loadedMinute: number) => number;
}

/** From where the truck is now, over the pickup, to the delivery, inside the legal hours. */
export function tripClock(input: { leaveAt: number; emptyMinutes: number; openAt: number | null; left: HoursLeft; legMinutes: number[] }): TripClock {
  const { leaveAt, emptyMinutes, openAt, left } = input;
  const legMinutes = input.legMinutes.map(Math.round);
  const empty = Math.round(emptyMinutes);
  const loaded = legMinutes.reduce((a, b) => a + b, 0);
  const toPickup = planTrip(empty, leaveAt, left);
  const pickupArriveAt = toPickup.arriveAt;
  const wait = Math.max(0, Math.round(((openAt ?? pickupArriveAt) - pickupArriveAt) / MIN));
  // Time at every stop between the pickup and the last delivery.
  const stops = (start: number) => {
    let done = start;
    return legMinutes.slice(0, -1).map((m) => ({ atDrive: (done += m), minutes: LOADING_MINUTES }));
  };
  if (wait >= FULL_REST) {
    // Ten hours of waiting is a full rest: the driver starts fresh after it.
    const open = pickupArriveAt + wait * MIN;
    const plan = planTrip(loaded, open, { drive: null, duty: null, cycle: left.cycle === null ? null : Math.max(0, left.cycle - empty / 60) }, [{ atDrive: 0, minutes: LOADING_MINUTES }, ...stops(0)]);
    return {
      pickupArriveAt, loadedAt: open + LOADING_MINUTES * MIN, arriveAt: plan.arriveAt,
      parts: [...toPickup.parts, { kind: 'wait' as const, start: pickupArriveAt, end: open }, ...plan.parts].map(({ kind, start, end }) => ({ kind, start, end })),
      at: (m) => (m <= 0 ? open + LOADING_MINUTES * MIN : clockAt(plan, m)),
    };
  }
  const plan = planTrip(empty + loaded, leaveAt, left, [{ atDrive: empty, minutes: wait + LOADING_MINUTES }, ...stops(empty)]);
  const loadedAt = pickupArriveAt + (wait + LOADING_MINUTES) * MIN;
  const parts = plan.parts.flatMap<TripPartView>(({ kind, start, end }) =>
    kind === 'work' && start === pickupArriveAt && wait > 0
      ? [{ kind: 'wait', start, end: start + wait * MIN }, { kind, start: start + wait * MIN, end }]
      : [{ kind, start, end }]
  );
  return { pickupArriveAt, loadedAt, arriveAt: plan.arriveAt, parts, at: (m) => (m <= 0 ? loadedAt : clockAt(plan, empty + m)) };
}

// ---------------------------------------------------------------------------
// Which way
// ---------------------------------------------------------------------------

const money = (n: number) => n.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
export const spell = (minutes: number) => {
  const m = Math.round(Math.abs(minutes));
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`;
};

/** Snow and ice make every mile slower and more dangerous, so such a mile counts one and a half times. */
const weight = (r: FoundRoute, costPerMile: number) => r.facts.cost + (r.facts.icyMiles ?? 0) * costPerMile * 0.5;

/**
 * Best first: allowed for this truck, then no dangerous weather, then on time, then the lowest cost.
 * Safety is before the clock: an appointment can be moved, dangerous weather cannot.
 */
export function rankRoutes(routes: FoundRoute[], costPerMile: number): FoundRoute[] {
  const bad = (r: FoundRoute) => (r.facts.limits.length ? 4 : 0) + (r.weather?.level === 'red' ? 2 : 0) + ((r.facts.spare ?? 0) < 0 ? 1 : 0);
  const sorted = [...routes].sort((a, b) => bad(a) - bad(b) || weight(a, costPerMile) - weight(b, costPerMile) || a.facts.driveMinutes - b.facts.driveMinutes);
  return sorted.map((r) => ({ ...r, facts: { ...r.facts, tags: tagsOf(r, sorted) } }));
}

/** A way this truck may not drive is no real choice, so nothing is compared with it (unless there is no other). */
const allowed = (all: FoundRoute[]) => (all.some((r) => !r.facts.limits.length) ? all.filter((r) => !r.facts.limits.length) : all);

function tagsOf(r: FoundRoute, found: FoundRoute[]): string[] {
  const all = allowed(found);
  if (all.length < 2 || !all.includes(r)) return [];
  const wins = (value: (x: FoundRoute) => number | null, gap: number) => {
    const mine = value(r);
    const others = all.filter((x) => x !== r).map(value);
    return mine !== null && others.every((v) => v !== null && v - mine >= gap);
  };
  return [
    wins((x) => x.facts.driveMinutes, 1) && 'Fastest',
    wins((x) => x.miles, 1) && 'Shortest',
    wins((x) => x.facts.tollHigh, 1) && (r.facts.tollHigh === 0 ? 'No tolls' : 'Lowest tolls'),
    wins((x) => x.facts.delayMinutes, 5) && 'Least traffic',
    wins((x) => x.facts.icyMiles, 10) && 'Least ice and snow',
  ].filter((x): x is string => Boolean(x));
}

/** The reasons for the first route, against the others. Only true comparisons, most important first. */
export function whyBest(ranked: FoundRoute[]): string[] {
  const best = ranked[0];
  if (!best) return [];
  const others = allowed(ranked).filter((r) => r !== best);
  const banned = ranked.length - allowed(ranked).length;
  if (!others.length) return [banned ? 'The only way that was found that this truck may drive' : 'The only sensible way that was found for this truck'];
  const f = best.facts;
  const out: string[] = [];
  if (banned) out.push(`Allowed for this truck. ${banned} other way${banned === 1 ? ' is' : 's are'} not`);
  if (best.weather && best.weather.level !== 'red' && others.some((r) => r.weather?.level === 'red')) out.push('No dangerous weather expected, unlike another way');
  const ice = others.filter((r) => r.facts.icyMiles !== null);
  const most = ice.length ? ice.reduce((a, b) => (b.facts.icyMiles! > a.facts.icyMiles! ? b : a)) : null;
  if (f.icyMiles !== null && most && most.facts.icyMiles! - f.icyMiles >= 10) {
    out.push(`${f.icyMiles ? `About ${f.icyMiles} miles of ice or snow` : 'No ice or snow expected'}. ${most.name} has about ${most.facts.icyMiles} miles`);
  }
  const quickest = others.reduce((a, b) => (b.facts.driveMinutes < a.facts.driveMinutes ? b : a));
  const ahead = quickest.facts.driveMinutes - f.driveMinutes;
  if (ahead > 0) out.push(`Fastest, by ${spell(ahead)}`);
  else if (ahead < 0) out.push(`${spell(ahead)} slower than the fastest way`);
  if (f.tollHigh !== null) {
    const priced = others.filter((r) => r.facts.tollHigh !== null);
    const top = Math.max(0, ...priced.map((r) => r.facts.tollHigh!));
    const least = Math.min(...priced.map((r) => r.facts.tollHigh!));
    if (priced.length && f.tollHigh <= least && top - f.tollHigh >= 1) out.push(f.tollHigh === 0 ? `No tolls. Another way costs up to ${money(top)}` : `Lowest tolls. Another way costs up to ${money(top)}`);
    else if (priced.length && f.tollHigh - least >= 1) out.push(`${money(f.tollHigh - least)} more in tolls than the cheapest, but better overall`);
  }
  const jam = Math.max(...others.map((r) => r.facts.delayMinutes));
  if (jam - f.delayMinutes >= 5 && others.every((r) => r.facts.delayMinutes >= f.delayMinutes)) out.push(`Less traffic: ${spell(f.delayMinutes)} of delay, not ${spell(jam)}`);
  if (others.every((r) => r.facts.cost - f.cost >= 1)) out.push(`Costs the least in all, about ${money(f.cost)} with tolls`);
  return out.slice(0, 5);
}
