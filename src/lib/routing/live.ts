/** Live Traffic & Pickup ETA. Everything comes from HERE at the moment of asking. Server only. */
import { planTrip } from '@/lib/hos';
import { cached } from '@/lib/weather/budget';
import type { LiveIncident, LiveRequest, LiveResponse, LiveRoute, LiveTruck } from '@/types/live';
import type { LatLon, TripPlace } from '@/types/trip';
import { encodeFlex, lineMiles, milesToLine, thin } from './geo';
import { RouteError, findAddress, findRoutes, getJson, nameHills, type RawRoute, type RoadIncident } from './here';
import { INCIDENT_NAMES, usefulRoutes } from './plan';
import type { RouteTruck } from './trucks';

const NAMES: Record<keyof LiveTruck, string> = {
  heightIn: 'height', widthIn: 'width', lengthFt: 'length', grossLbs: 'gross weight', currentLbs: 'current weight', axleLbs: 'axle weight', axles: 'number of axles',
};
export const missingFacts = (t: LiveTruck): string[] => (Object.keys(NAMES) as (keyof LiveTruck)[]).filter((k) => t[k] === null).map((k) => NAMES[k]);

/** Only what is really known goes to HERE. */
export const routeTruck = (t: LiveTruck, equipment: LiveRequest['equipment']): RouteTruck => ({
  mode: 'truck', ...t, topMph: null,
  trailers: equipment && ['dry_van', 'reefer', 'flatbed', 'step_deck'].includes(equipment) ? 1 : null,
});

// ---------------------------------------------------------------------------
// Closed roads and big trouble beside the route (HERE Traffic v7)
// ---------------------------------------------------------------------------

/** HERE plans around closed roads and does not mention them, so they are asked for separately. */
export interface HereTraffic {
  results?: {
    location?: { shape?: { links?: { points?: { lat: number; lng: number }[] }[] } };
    incidentDetails?: { id?: string; hrn?: string; type?: string; roadClosed?: boolean; criticality?: string; startTime?: string; endTime?: string; description?: { value?: string }; summary?: { value?: string } };
  }[];
}
interface Found { incident: LiveIncident; shape: LatLon[] }

const time = (t: string | undefined) => (t && Number.isFinite(Date.parse(t)) ? Date.parse(t) : null);
const titleOf = (type: string, closed: boolean) => (closed ? INCIDENT_NAMES.roadClosure : (INCIDENT_NAMES[type] ?? 'Trouble on the road'));

export function readTraffic(body: HereTraffic, now: number): Found[] {
  return (body.results ?? []).flatMap((r) => {
    const d = r.incidentDetails;
    const shape = (r.location?.shape?.links ?? []).flatMap((l) => (l.points ?? []).map((p): LatLon => [p.lat, p.lng]));
    if (!d || !shape.length) return [];
    const closed = d.roadClosed === true || d.type === 'roadClosure';
    const major = d.criticality === 'critical' || d.criticality === 'major';
    const until = time(d.endTime);
    if ((!closed && !major) || (until !== null && until < now) || (time(d.startTime) ?? 0) > now) return [];
    return [{ shape, incident: { id: d.hrn ?? d.id ?? '', title: titleOf(d.type ?? '', closed), text: d.description?.value ?? d.summary?.value ?? '', where: '', closed, major, at: shape[Math.floor(shape.length / 2)], milesAhead: 0, until } }];
  });
}

/** Cuts a line into parts of at most `miles`: HERE looks at no more than about 300 miles at once. */
export function cutLine(line: LatLon[], miles: number): LatLon[][] {
  const out: LatLon[][] = [[line[0]]];
  let length = 0;
  for (let i = 1; i < line.length; i++) {
    length += lineMiles(line[i - 1], line[i]);
    out[out.length - 1].push(line[i]);
    if (length > miles && i < line.length - 1) {
      out.push([line[i]]);
      length = 0;
    }
  }
  return out;
}

const ONE_PART = 250;

async function trafficAlong(line: LatLon[], now: number): Promise<Found[]> {
  const parts = await Promise.all(cutLine(line, ONE_PART).map((part) => {
    const url = new URL('https://data.traffic.hereapi.com/v7/incidents');
    url.searchParams.set('in', `corridor:${encodeFlex(thin(part, 250))};r=500`);
    url.searchParams.set('locationReferencing', 'shape');
    url.searchParams.set('lang', 'en-US');
    return cached(`here:traffic:${url.search}`, 0.25, () => getJson<HereTraffic>(url, 'The traffic service'));
  }));
  return parts.flatMap((b) => readTraffic(b, now));
}

/** What touches the route line, and how far ahead it is. */
export function besideRoute(found: Found[], route: Pick<RawRoute, 'points' | 'minutes' | 'miles' | 'incidents'>): LiveIncident[] {
  const onRoute = new Set(route.incidents.map((x) => x.id));
  const seen = new Map<string, LiveIncident>();
  for (const { incident, shape } of found) {
    if (onRoute.has(incident.id)) continue;
    const near = thin(shape, 5).map((p) => ({ p, ...milesToLine(p, route.points) })).sort((a, b) => a.miles - b.miles)[0];
    if (near.miles > 0.03) continue; // about 50 meters
    const milesAhead = aheadOf(route, near.index, near.p);
    // The same closure is often reported for several lanes or ramps.
    seen.set(`${incident.title}|${incident.text}|${milesAhead}`, { ...incident, at: near.p, milesAhead });
  }
  return [...seen.values()].sort((a, b) => a.milesAhead - b.milesAhead);
}

// ---------------------------------------------------------------------------
// Routes
// ---------------------------------------------------------------------------

/** Miles from the start to a place next to part `index` of the line. */
function aheadOf(route: Pick<RawRoute, 'points' | 'miles'>, index: number, at: LatLon = route.points[index]): number {
  let [total, part] = [0, 0];
  for (let i = 1; i < route.points.length; i++) {
    total += lineMiles(route.points[i - 1], route.points[i]);
    if (i === index) part = total;
  }
  part += lineMiles(route.points[index], at);
  return total ? Math.round(Math.min(1, part / total) * route.miles) : 0;
}

const onRoute = (x: RoadIncident, r: RawRoute, now: number): LiveIncident[] => {
  if (!x.at || (x.until !== null && x.until < now)) return [];
  const closed = x.type === 'roadClosure';
  return [{ id: x.id ?? `${x.type}-${x.minute}`, title: titleOf(x.type, closed), text: x.text, where: x.where, closed, major: x.major, at: x.at, milesAhead: aheadOf(r, r.points.indexOf(x.at)), until: x.until }];
};

const MAP_POINTS = 2500;

/** Neighbours with the same traffic become one line. */
export function trafficPieces(r: Pick<RawRoute, 'points' | 'speeds'>): LiveRoute['pieces'] {
  const joined: { from: number; to: number; level: LiveRoute['pieces'][number]['level'] }[] = [];
  let at = 0;
  const add = (from: number, to: number, level: (typeof joined)[number]['level']) => {
    const last = joined.at(-1);
    if (last && last.level === level) last.to = to;
    else joined.push({ from, to, level });
  };
  for (const s of r.speeds) {
    if (s.from > at) add(at, s.from, 'free'); // no speed known for this bit
    add(s.from, s.to, s.level);
    at = s.to;
  }
  if (at < r.points.length - 1) add(at, r.points.length - 1, 'free');
  const share = Math.min(1, MAP_POINTS / r.points.length);
  return joined.map(({ from, to, level }) => {
    const line = r.points.slice(from, to + 1);
    return { level, line: thin(line, Math.max(2, Math.ceil(line.length * share))).map(([a, b]): LatLon => [Math.round(a * 1e5) / 1e5, Math.round(b * 1e5) / 1e5]) };
  });
}

export function viewRoute(r: RawRoute, now: number): LiveRoute {
  const milesAt = (level: string) => r.speeds.filter((s) => s.level === level).reduce((n, s) => n + s.miles, 0);
  const slower = r.delayMinutes / Math.max(1, r.driveMinutes - r.delayMinutes);
  const plan = planTrip(r.driveMinutes, now, { drive: null, duty: null, cycle: null });
  return {
    id: r.id, name: r.name, miles: r.miles, driveMinutes: r.driveMinutes, delayMinutes: r.delayMinutes,
    traffic: r.delayMinutes >= 5 && slower >= 0.25 ? 'heavy' : r.delayMinutes >= 5 && slower >= 0.08 ? 'moderate' : 'light',
    slowMiles: Math.round(milesAt('slow') * 10) / 10, jamMiles: Math.round(milesAt('jam') * 10) / 10,
    arriveAt: plan.arriveAt, restMinutes: Math.round((plan.arriveAt - now) / 60_000 - r.driveMinutes),
    tollLow: r.tollLow, tollHigh: r.tollHigh, limits: r.limits,
    incidents: r.incidents.flatMap((x) => onRoute(x, r, now)), near: null, hills: r.hills, states: r.states, pieces: trafficPieces(r),
  };
}

async function place(text: string, what: string): Promise<TripPlace> {
  const found = await findAddress(text);
  if (!found) throw new RouteError(`${what} was not found on the map: “${text}”. Check the address, or type only the city and the state.`);
  return found;
}

export async function liveRoute(input: LiveRequest, now = Date.now()): Promise<LiveResponse> {
  const [from, to] = await Promise.all([place(input.from, 'The truck’s location'), place(input.to, 'The pickup')]);
  if (lineMiles([from.lat, from.lon], [to.lat, to.lon]) < 0.05) throw new RouteError('The truck is already at the pickup.');
  const found = await findRoutes([[from.lat, from.lon], [to.lat, to.lon]], routeTruck(input.truck, input.equipment), { departAt: now, alternatives: 3, tolls: true, live: true });
  const raw = usefulRoutes(found).sort((a, b) => Number(a.limits.length > 0) - Number(b.limits.length > 0) || a.driveMinutes - b.driveMinutes);
  const notes: string[] = [];

  // A long way needs several requests, so there only the best route is looked at.
  const checked = raw.filter((r, i) => i === 0 || r.miles <= ONE_PART);
  const naming = nameHills(raw);
  const beside = await Promise.all(checked.map((r) => trafficAlong(r.points, now))).then((all) => all.flat(), (error: unknown) => {
    notes.push(`Closed roads beside the route could not be checked: ${error instanceof RouteError ? error.message : 'the traffic service did not answer.'}`);
    return null;
  });
  await naming;
  const missing = missingFacts(input.truck);
  for (const [typed, p] of [[input.from, from], [input.to, to]] as const) if (p.unsure) notes.push(`“${typed}” was read as “${p.label}”. Check that this is the right place.`);
  if (!from.exact) notes.push('The truck’s exact address is not known, so the time can be off. Type a street address or a map point.');
  if (!to.exact) notes.push('The pickup’s exact address is not known, so the time can be off. Type the street address.');
  return {
    at: now, from, to, missing, notes,
    routes: raw.map((r) => ({ ...viewRoute(r, now), near: beside && checked.includes(r) ? besideRoute(beside, r) : null })),
  };
}
