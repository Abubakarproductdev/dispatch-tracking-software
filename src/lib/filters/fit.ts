/** Filter 1: does the load fit what the driver wants, and the truck? */
import { hasPreferences } from '@/lib/carrierSummary';
import { zonedToUtc } from '@/lib/booking';
import { planTrip } from '@/lib/hos';
import { cityOf, firstPickup, homeKey, lastDelivery, milesOf, routeOf, stopTime } from '@/lib/loads';
import { areaFacts, areaOf, sourceOf } from '@/lib/knowledge';
import { matchTruck, matchVerdict } from '@/lib/matchTruck';
import { covers, coversAny } from '@/lib/places';
import { spell } from '@/lib/routing/trip';
import { kindOf } from '@/lib/routing/trucks';
import type { LoadRecord } from '@/types/loadRecord';
import { marketFacts } from './market';
import { judge, type Check, type FilterInput, type FilterResult, type LoadFilter } from './types';

/** Without a map route: an average speed for planning, and two hours at each stop. */
export const PLAN_MPH = 50;
const STOP_MIN = 120;
const MIN = 60_000;
const REST = 600 * MIN;
const FRESH = { drive: null, duty: null, cycle: null };

export interface TripTime {
  /** When the truck leaves for the pickup, or stands at the pickup when its place is unknown (UTC ms). */
  startAt: number | null;
  deliveredAt: number | null;
  /** When the truck is empty again: it waits until the delivery opens. */
  doneAt: number | null;
  /** Delivered and unloaded, from the start. Waiting for the pickup to open is not in it. */
  totalMinutes: number | null;
  /** Minutes left at the pickup and at the delivery. Negative = late. */
  pickupSpare: number | null;
  deliverySpare: number | null;
  source: 'map' | 'estimate' | null;
}

/** The time of the whole trip, inside the legal driving hours. The map wins; else the miles at 50 mph. */
export function tripTime(load: LoadRecord): TripTime {
  const none: TripTime = { startAt: null, deliveredAt: null, doneAt: null, totalMinutes: null, pickupSpare: null, deliverySpare: null, source: null };
  const drop = lastDelivery(load);
  const opens = drop?.date && drop.timeZone && drop.startTime ? zonedToUtc(drop.date, drop.startTime, drop.timeZone) : 0;
  const empty = (at: number) => Math.max(at, opens) + STOP_MIN * MIN;
  const found = routeOf(load);
  const trip = load.plan?.trip;
  if (found?.timed && trip) {
    const at = found.route.facts.arriveAt;
    // Without the truck's place the map starts at the pickup, so it says nothing about reaching it in time.
    const known = milesOf(load).empty !== null;
    const wait = found.route.facts.parts.filter((x) => x.kind === 'wait').reduce((a, x) => a + x.end - x.start, 0);
    return { startAt: trip.leaveAt, deliveredAt: at, doneAt: empty(at), totalMinutes: Math.round((empty(at) - trip.leaveAt - wait) / MIN), pickupSpare: known ? trip.pickupSpare : null, deliverySpare: found.route.facts.spare, source: 'map' };
  }
  const miles = milesOf(load);
  if (!miles.loaded) return none;
  const stops = Math.max(0, load.call.stops.length - 2);
  const drive = found?.route.facts.driveMinutes ?? Math.round((miles.loaded / PLAN_MPH) * 60);
  const pickup = firstPickup(load);
  const start = pickup?.date && pickup.timeZone ? zonedToUtc(pickup.date, pickup.startTime || pickup.endTime || '08:00', pickup.timeZone) : null;
  const plan = planTrip(drive, start ?? 0, FRESH, [{ atDrive: 0, minutes: STOP_MIN * (stops + 1) }]);
  const due = drop?.date && drop.timeZone && (drop.endTime || drop.startTime) ? zonedToUtc(drop.date, drop.endTime || drop.startTime, drop.timeZone) : null;
  const done = start === null ? plan.arriveAt + STOP_MIN * MIN : empty(plan.arriveAt);
  return {
    startAt: start, deliveredAt: start === null ? null : plan.arriveAt, doneAt: start === null ? null : done, totalMinutes: Math.round((done - (start ?? 0)) / MIN),
    pickupSpare: null, deliverySpare: start === null || due === null ? null : Math.round((due - plan.arriveAt) / MIN), source: 'estimate',
  };
}

const long = (minutes: number) => (minutes >= 48 * 60 ? `${Math.round((minutes / 1440) * 10) / 10} days` : spell(minutes));
const clock = (ms: number, timeZone: string) => new Date(ms).toLocaleString('en-US', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: timeZone || 'UTC', ...(timeZone ? {} : { timeZoneName: 'short' }) });

export function runFit(input: FilterInput): FilterResult {
  const { load, driver, truck, carrier, now } = input;
  const p = driver?.preferences ?? null;
  const checks: Check[] = [];
  const suggestions: string[] = [];
  const missing: string[] = [];
  const add = (c: Check) => checks.push(c);
  const wishes = p !== null && hasPreferences(p);
  if (!wishes) missing.push('the driver’s wishes');

  const pickup = firstPickup(load);
  const drop = lastDelivery(load);
  const to = { city: drop?.city ?? '', state: drop?.state ?? '' };
  const from = { city: pickup?.city ?? '', state: pickup?.state ?? '' };
  const knowsTo = Boolean(cityOf(drop));
  if (!knowsTo) missing.push('the delivery city');

  // Preferred places and lanes
  const lane = p?.lanes.find((l) => covers(l.from, from) && covers(l.to, to));
  const avoid = p && knowsTo ? coversAny(p.avoid, to) : null;
  const liked = p && knowsTo ? coversAny(p.destinations, to) : null;
  if (!wishes || !knowsTo) add({ id: 'places', key: true, question: 'Does it match the driver’s places and lanes?', verdict: 'unknown', answer: wishes ? 'The delivery city is unknown' : 'No driver wishes are saved' });
  else if (avoid) add({ id: 'places', key: true, question: 'Does it match the driver’s places and lanes?', verdict: 'fail', answer: `The driver does not want to go to ${avoid}` });
  else if (lane) add({ id: 'places', key: true, question: 'Does it match the driver’s places and lanes?', verdict: 'pass', answer: `A favorite lane: ${lane.from} → ${lane.to}` });
  else if (liked) add({ id: 'places', key: true, question: 'Does it match the driver’s places and lanes?', verdict: 'pass', answer: `The driver likes ${liked}` });
  else if (!p!.destinations.length && !p!.lanes.length) add({ id: 'places', question: 'Does it match the driver’s places and lanes?', verdict: 'unknown', answer: 'No favorite places are saved' });
  else {
    add({ id: 'places', key: true, question: 'Does it match the driver’s places and lanes?', verdict: 'caution', answer: `${cityOf(drop)} is not on the driver’s list`, why: `The driver likes: ${[...p!.destinations, ...p!.lanes.map((l) => `${l.from} → ${l.to}`)].join(', ')}` });
    suggestions.push(`Ask the driver if ${cityOf(drop)} is OK.`);
  }

  // Tri-haul or normal
  const tri = marketFacts(input).triangulate;
  const style = p?.tripStyle ?? 'unknown';
  if (style === 'unknown') add({ id: 'style', question: 'Tri-haul or a normal trip?', verdict: 'unknown', answer: 'The driver’s wish is unknown' });
  else if (style === 'normal' && tri === true) {
    add({ id: 'style', question: 'Tri-haul or a normal trip?', verdict: 'caution', answer: 'The driver wants a normal trip, but this load needs a tri-haul to get out' });
    suggestions.push('Ask the driver if a tri-haul is OK this time.');
  } else if (style === 'tri_haul') add({ id: 'style', question: 'Tri-haul or a normal trip?', verdict: 'pass', answer: 'The driver wants a tri-haul', why: `Plan the second load from ${cityOf(drop) || 'the delivery'} before you book this one.` });
  else add({ id: 'style', question: 'Tri-haul or a normal trip?', verdict: 'pass', answer: style === 'either' ? 'Both are OK for the driver' : 'A normal trip, as the driver wants' });

  // Home in time
  const time = tripTime(load);
  const zone = drop?.timeZone ?? '';
  const homeBase = driver?.homeBase.trim() ?? '';
  const home = homeBase && load.flow?.home?.key === homeKey(load, homeBase) ? load.flow.home : null;
  if (p?.homeBy) {
    // The time was typed as a wall clock; the driver's home and the delivery are taken to be in one time zone.
    const due = zonedToUtc(p.homeBy.slice(0, 10), p.homeBy.slice(11, 16), zone);
    const by = clock(due, zone);
    if (time.doneAt === null || !home) {
      add({ id: 'home', key: true, question: 'Must the driver be home by a time?', verdict: 'unknown', answer: `Home by ${by}. ${time.doneAt === null ? 'The delivery time is not worked out yet' : homeBase ? 'The way home is not worked out yet' : 'The driver’s home city is unknown'}` });
      missing.push(homeBase ? 'the route (press “Work out the route”)' : 'the driver’s home city');
    } else {
      // Less than ten hours between arriving and leaving is no full rest, so the driver may have to rest first.
      const rested = time.doneAt - time.deliveredAt! >= REST;
      const there = planTrip(home.minutes, time.doneAt + (rested ? 0 : REST), FRESH, []).arriveAt;
      const spare = Math.round((due - there) / MIN);
      const late = spare < 0 && planTrip(home.minutes, time.doneAt, FRESH, []).arriveAt > due;
      add({ id: 'home', key: true, question: 'Must the driver be home by a time?', verdict: late ? 'fail' : spare < 360 ? 'caution' : 'pass', answer: spare < 0 ? `Home ${long(-spare)} too late${late ? '' : ', if the driver must rest 10 hours first'}` : `Home ${long(spare)} before the limit`, why: `Limit ${by}. Unloaded ${clock(time.doneAt, zone)}, then ${home.miles} miles home${rested ? '' : ' after a 10-hour rest'}: ${clock(there, zone)}.` });
      if (spare < 0) suggestions.push('Look for a load that ends closer to the driver’s home, or ask for an earlier delivery.');
    }
  } else if (p?.maxDaysOut) {
    const days = time.totalMinutes === null ? null : time.totalMinutes / 1440;
    add({ id: 'home', question: 'Must the driver be home by a time?', verdict: days === null ? 'unknown' : days > p.maxDaysOut ? 'caution' : 'pass', answer: days === null ? `At most ${p.maxDaysOut} days away. The trip time is unknown` : `At most ${p.maxDaysOut} days away, this trip takes ${long(time.totalMinutes!)}` });
  } else add({ id: 'home', question: 'Must the driver be home by a time?', verdict: 'unknown', answer: 'No home time is saved' });

  // Where and when
  add({ id: 'where', question: 'Where is it going?', verdict: knowsTo ? 'pass' : 'unknown', answer: knowsTo ? `To ${cityOf(drop)}` : 'Unknown' });
  const at = pickup?.date ? zonedToUtc(pickup.date, pickup.endTime || pickup.startTime || '23:59', pickup.timeZone) : null;
  // Without a time zone the clock can be half a day off.
  const over = at !== null && at + (pickup!.timeZone ? 0 : 12 * 60 * MIN) < now;
  if (at === null) {
    add({ id: 'when', question: 'When does it pick up?', verdict: 'unknown', answer: 'Unknown' });
    missing.push('the pickup day and time');
  } else if (over) add({ id: 'when', question: 'When does it pick up?', verdict: 'fail', answer: `The pickup time is over: ${stopTime(pickup)}` });
  else if (time.pickupSpare !== null && time.pickupSpare < 0) {
    add({ id: 'when', question: 'When does it pick up?', verdict: 'fail', answer: `The truck is ${spell(-time.pickupSpare)} too late for the pickup`, why: stopTime(pickup) });
    suggestions.push('Ask the broker for a later pickup time.');
  } else add({ id: 'when', question: 'When does it pick up?', verdict: time.pickupSpare !== null && time.pickupSpare < 60 ? 'caution' : 'pass', answer: `${stopTime(pickup)}${time.pickupSpare !== null ? `, ${long(time.pickupSpare)} to spare` : ''}` });

  // How long
  const miles = milesOf(load);
  const how = time.source === 'map' ? 'Until unloaded. HERE truck route with traffic, legal rests and 2 hours at each stop.' : 'Until unloaded. Estimate: 50 mph, legal rests and 2 hours at each stop. Work out the route for a better answer.';
  if (time.totalMinutes === null) {
    add({ id: 'long', question: 'How long does the trip take?', verdict: 'unknown', answer: 'Unknown' });
    missing.push('the loaded miles');
  } else if (time.deliverySpare !== null && time.deliverySpare < 0) {
    add({ id: 'long', question: 'How long does the trip take?', verdict: 'fail', answer: `${long(time.totalMinutes)}. That is ${spell(-time.deliverySpare)} too late for the delivery`, why: how });
    suggestions.push('Ask for a later delivery time. The driver must not skip any rest.');
  } else if (p?.maxTripMiles && miles.loaded && miles.loaded > p.maxTripMiles) add({ id: 'long', question: 'How long does the trip take?', verdict: 'caution', answer: `${miles.loaded} miles. The driver wants at most ${p.maxTripMiles}`, why: how });
  else add({ id: 'long', question: 'How long does the trip take?', verdict: 'pass', answer: `${long(time.totalMinutes)}${time.deliverySpare !== null ? `, ${long(time.deliverySpare)} to spare at the delivery` : ''}`, why: how });
  if (p?.maxEmptyMiles && miles.empty !== null && miles.empty > p.maxEmptyMiles) add({ id: 'empty', question: 'How far is the pickup?', verdict: 'caution', answer: `${miles.empty} empty miles. The driver wants at most ${p.maxEmptyMiles}` });

  // The road
  const route = routeOf(load)?.route.facts;
  const closed = route?.limits[0];
  const danger = route?.trouble.find((t) => t.level === 'red');
  if (closed) {
    add({ id: 'road', question: 'Can the truck use this road?', verdict: 'caution', answer: closed, why: 'HERE truck map. Ask the stop for the truck entrance, or type its exact truck gate address.' });
    suggestions.push(load.plan!.routes.some((r) => r.facts && !r.facts.limits.length) ? 'Pick the other way on the route card: it has no truck limit.' : 'Solve the truck limit on the road before you book.');
  } else if (danger) add({ id: 'road', question: 'Can the truck use this road?', verdict: 'caution', answer: danger.text, why: 'Check it again on the day. The driver decides if it is safe.' });

  // Streets with size rules at the stops. A short trailer can be fine there.
  if (truck?.lengthFeet === null || truck?.lengthFeet === undefined || truck.lengthFeet > 40) {
    const equipment = truck?.equipment ?? load.call.loadBasics.equipmentRequired;
    const lane = { equipment, kind: kindOf(equipment), month: 1, now };
    const tight = equipment ? load.call.stops.flatMap((s) => areaFacts(areaOf(load, s) ?? { city: '', state: '', at: null }, 'delivery', lane)).find((f) => f.topic === 'streets' && f.level === 'bad') : undefined;
    if (tight) {
      add({ id: 'streets', question: 'May this truck use the streets there?', verdict: 'caution', answer: tight.text.split('. ')[0], why: `${tight.text.split('. ').slice(1).join('. ')}. ${sourceOf(tight.source).name}, ${sourceOf(tight.source).date}.` });
      suggestions.push('Ask the broker if other trucks of this size deliver to that address, and if a permit is needed.');
    }
  }

  // The truck itself
  const items = matchTruck(load, truck, driver, carrier);
  const match = matchVerdict(items);
  const first = items.find((i) => i.state === (match === 'no' ? 'bad' : 'check'));
  add({
    id: 'truck', question: 'Can this truck carry it?', verdict: match === 'no' ? 'fail' : match === 'check' ? 'caution' : match === 'fits' ? 'pass' : 'unknown',
    answer: match === 'fits' ? 'Truck type, length and weight fit' : first ? `${first.label}: ${first.text}` : truck ? `Not known yet: ${items.filter((i) => i.state === 'unknown').slice(0, 3).map((i) => i.label.toLowerCase()).join(', ')}` : 'No truck is picked',
  });
  return judge('fit', checks, suggestions, missing);
}

export const fitFilter: LoadFilter = { id: 'fit', name: 'Fit', run: runFit };
