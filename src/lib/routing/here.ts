/**
 * HERE: exact addresses (Geocoding v7) and truck routes with tolls and traffic (Routing v8). Server only.
 * The key comes from HERE_API_KEY in the .env file. It never reaches the browser, a log or an error text.
 */
import { cached } from '@/lib/weather/budget';
import type { LatLon, RouteHills, TripPlace } from '@/types/trip';
import { decodeFlex3 } from './geo';
import { readHills } from './hills';
import type { RouteTruck } from './trucks';

export const hereKey = (): string | null => (process.env.HERE_API_KEY ?? process.env.Here_api ?? '').trim() || null;

/** An error with a message the dispatcher can read. */
export class RouteError extends Error {}

const METERS_PER_MILE = 1609.344;

export async function getJson<T>(url: URL, what: string): Promise<T> {
  const key = hereKey();
  if (!key) throw new RouteError('Truck routes are not connected yet: add HERE_API_KEY to the .env file.');
  url.searchParams.set('apiKey', key);
  const response = await fetch(url, { signal: AbortSignal.timeout(30_000), cache: 'no-store' }).catch(() => {
    throw new RouteError(`${what} did not answer. Check the internet connection and try again.`);
  });
  if (response.status === 401 || response.status === 403) throw new RouteError('HERE did not accept the key. Check HERE_API_KEY in the .env file, then restart the app.');
  if (response.status === 429) throw new RouteError('The HERE limit is used up for now. Try again later.');
  const body = (await response.json().catch(() => null)) as T | null;
  if (!response.ok || !body) throw new RouteError(`${what} answered with an error (${response.status}). Check the addresses.`);
  return body;
}

// ---------------------------------------------------------------------------
// Addresses
// ---------------------------------------------------------------------------

interface HereItem {
  title?: string;
  resultType?: string;
  address?: { label?: string };
  position?: { lat: number; lng: number };
  /** Where a vehicle gets in: better for a route than the middle of the building. */
  access?: { lat: number; lng: number }[];
  timeZone?: { name?: string };
  scoring?: { queryScore?: number };
}

const EXACT = new Set(['houseNumber', 'place', 'intersection']);

/** The first answer of an address search. null = not found, or too different from what was asked. */
export function readPlace(body: { items?: HereItem[] }): TripPlace | null {
  const item = body.items?.[0];
  const spot = item?.access?.[0] ?? item?.position;
  // "CA" alone is found as the middle of Canada: a state or a country is not a place to drive to.
  if (!item || !spot || (item.scoring?.queryScore ?? 1) < 0.5 || item.resultType === 'administrativeArea') return null;
  return {
    label: (item.address?.label ?? item.title ?? '').replace(/, United States$/, ''),
    exact: EXACT.has(item.resultType ?? '') && (item.scoring?.queryScore ?? 1) >= 0.8,
    ...((item.scoring?.queryScore ?? 1) < 0.9 && { unsure: true as const }),
    lat: spot.lat, lon: spot.lng, timeZone: item.timeZone?.name ?? '',
  };
}

const COORDS = /^\s*(-?\d{1,2}(?:\.\d+)?)\s*[, ]\s*(-?\d{1,3}(?:\.\d+)?)\s*$/;

export async function findAddress(text: string): Promise<TripPlace | null> {
  const point = text.match(COORDS);
  return cached(`here:place:${text.trim().toLowerCase()}`, 60 * 24, async () => {
    const url = new URL(point ? 'https://revgeocode.search.hereapi.com/v1/revgeocode' : 'https://geocode.search.hereapi.com/v1/geocode');
    if (point) url.searchParams.set('at', `${point[1]},${point[2]}`);
    else {
      url.searchParams.set('q', text.trim());
      url.searchParams.set('in', 'countryCode:USA,CAN,MEX');
    }
    url.searchParams.set('limit', '1');
    url.searchParams.set('show', 'tz');
    url.searchParams.set('lang', 'en-US');
    const found = readPlace(await getJson<{ items?: HereItem[] }>(url, 'The address search'));
    return found && point ? { ...found, exact: true, lat: Number(point[1]), lon: Number(point[2]) } : found;
  });
}

// ---------------------------------------------------------------------------
// Routes
// ---------------------------------------------------------------------------

interface HerePrice { type?: string; currency?: string; value?: number; minimum?: number; maximum?: number }
interface HereSpan {
  offset: number;
  duration?: number;
  length?: number;
  stateCode?: string;
  countryCode?: string;
  notices?: number[];
  incidents?: number[];
  routeNumbers?: { value: string }[];
  names?: { value: string }[];
  dynamicSpeedInfo?: { trafficSpeed: number; baseSpeed: number };
}
interface HereSection {
  polyline: string;
  summary: { duration: number; length: number; baseDuration?: number };
  spans?: HereSpan[];
  notices?: { title?: string; code?: string; severity?: string; details?: Record<string, unknown>[] }[];
  incidents?: { id?: string; type?: string; criticality?: string; description?: string; validFrom?: string; validUntil?: string }[];
  tolls?: { fares?: { id?: string; price?: HerePrice; convertedPrice?: HerePrice; pass?: unknown }[] }[];
}
export interface HereRoutes {
  routes?: { id: string; routeLabels?: { name?: { value?: string } }[]; sections: HereSection[] }[];
  notices?: { title?: string; code?: string }[];
}

export type TrafficLevel = 'free' | 'slow' | 'jam';

export interface RoadIncident {
  id?: string;
  /** Where on the map. */
  at?: LatLon;
  type: string;
  major: boolean;
  text: string;
  where: string;
  minute: number;
  from: number | null;
  until: number | null;
}

/** A route as the map service gave it, before the weather and the clock are added. */
export interface RawRoute {
  id: string;
  name: string;
  points: LatLon[];
  /** Driving minutes from the start at each point. */
  minutes: number[];
  miles: number;
  driveMinutes: number;
  delayMinutes: number;
  /** Driving minutes of each leg (more than one when there are stops on the way). */
  legMinutes: number[];
  tollLow: number | null;
  tollHigh: number | null;
  limits: string[];
  incidents: RoadIncident[];
  /** Speed now against the speed on an empty road, for the points from..to. Only when it was asked for. */
  speeds: { from: number; to: number; miles: number; level: TrafficLevel }[];
  /** null = no road heights in the answer. */
  hills: RouteHills | null;
  /** US states on the way, in order. */
  states: string[];
  /** Miles in each of them. */
  stateMiles: Record<string, number>;
}

interface RouteOptions {
  departAt: number;
  alternatives: number;
  tolls: boolean;
  /** For right now: also the speed on every piece of road, and never an old answer. */
  live?: boolean;
}

/** The truck's size goes into every request, so a truck never gets a car route. */
export function routeUrl(places: LatLon[], size: RouteTruck, opts: RouteOptions): URL {
  const url = new URL('https://router.hereapi.com/v8/routes');
  const q = url.searchParams;
  const point = (p: LatLon) => `${p[0].toFixed(6)},${p[1].toFixed(6)}`;
  q.set('transportMode', size.mode);
  q.set('origin', point(places[0]));
  q.set('destination', point(places[places.length - 1]));
  for (const via of places.slice(1, -1)) q.append('via', point(via));
  q.set('departureTime', new Date(opts.departAt).toISOString().replace(/\.\d+Z$/, 'Z'));
  q.set('return', ['polyline', 'elevation', 'summary', 'incidents', 'routeLabels', ...(opts.tolls ? ['tolls'] : [])].join(','));
  q.set('spans', `notices,incidents,stateCode,countryCode,duration,length,routeNumbers,names${opts.live ? ',dynamicSpeedInfo' : ''}`);
  q.set('lang', 'en-US');
  if (opts.tolls) q.set('currency', 'USD');
  // Other ways can only be asked for between two places.
  if (places.length === 2 && opts.alternatives) q.set('alternatives', String(opts.alternatives));
  if (size.topMph) q.set('vehicle[speedCap]', (size.topMph * 0.44704).toFixed(2));
  if (size.mode === 'truck') {
    const set = (name: string, value: number | null | undefined, unit: number) => {
      if (value !== null && value !== undefined) q.set(`vehicle[${name}]`, String(Math.ceil(value * unit)));
    };
    set('height', size.heightIn, 2.54);
    set('width', size.widthIn, 2.54);
    set('length', size.lengthFt, 30.48);
    set('grossWeight', size.grossLbs, 0.45359237);
    set('currentWeight', size.currentLbs, 0.45359237);
    set('weightPerAxle', size.axleLbs, 0.45359237);
    set('axleCount', size.axles, 1);
    set('trailerCount', size.trailers, 1);
  }
  return url;
}

/** Where two numbered roads share the lanes, drivers and signs use the interstate. */
const numberOf = (s: HereSpan) => (s.routeNumbers?.find((r) => /^I-\d/.test(r.value)) ?? s.routeNumbers?.[0])?.value;
const roadOf = (s: HereSpan) => [numberOf(s) ?? s.names?.[0]?.value ?? '', s.stateCode ?? ''].filter(Boolean).join(', ');

/** "Height limit 12 ft 6 in on Main St, GA" */
function limitText(n: NonNullable<HereSection['notices']>[number], where: string): string {
  const feet = (v: unknown) => {
    const inches = Math.round(Number(v) / 2.54);
    return `${Math.floor(inches / 12)} ft ${inches % 12} in`;
  };
  const parts = (n.details ?? []).flatMap((d) => {
    const kg = (d.maxWeight as { value?: number } | undefined)?.value ?? (d.maxGrossWeight as number | undefined);
    return [
      d.maxHeight && `height limit ${feet(d.maxHeight)}`,
      d.maxWidth && `width limit ${feet(d.maxWidth)}`,
      d.maxLength && `length limit ${feet(d.maxLength)}`,
      kg && `weight limit ${Math.round(kg / 0.45359237).toLocaleString('en-US')} lbs`,
    ].filter((x): x is string => Boolean(x));
  });
  const what = parts.length ? [...new Set(parts)].join(', ') : (n.title ?? 'Road not allowed for this truck').replace(/\.$/, '');
  return `${what.charAt(0).toUpperCase()}${what.slice(1)}${where ? ` on ${where}` : ''}`;
}

const hasSize = (n: NonNullable<HereSection['notices']>[number]) => (n.details ?? []).some((d) => d.maxHeight || d.maxWidth || d.maxLength || d.maxWeight || d.maxGrossWeight);

/** Roads that are closed to trucks: "No trucks on Terminal Dr, TN, in the first 0.5 miles". `from`, `to` and `all` in meters. */
function closedText(roads: string[], state: string, from: number, to: number, all: number): string {
  const spot = to < 2 * METERS_PER_MILE ? `, in the first ${Math.max(0.1, to / METERS_PER_MILE).toFixed(1)} miles` : all - from < 2 * METERS_PER_MILE ? `, in the last ${Math.max(0.1, (all - from) / METERS_PER_MILE).toFixed(1)} miles` : '';
  return `No trucks on ${[roads.slice(0, 2).join(' and ') || 'a small road', state].filter(Boolean).join(', ')}${spot}`;
}

/** All tolls of a section. null = at least one toll has no price. */
function tollsOf(section: HereSection, seen: Set<string>): { low: number; high: number } | null {
  // HERE can say that there is a toll booth without knowing its price.
  if ((section.notices ?? []).some((n) => /^tollsData/.test(n.code ?? '') || (n.code === 'tollTransponder' && !section.tolls?.length))) return null;
  let low = 0;
  let high = 0;
  for (const toll of section.tolls ?? []) {
    const all = toll.fares ?? [];
    // One fare can cover several toll points: count it once.
    if (all.length && all.every((f) => f.id && seen.has(f.id))) continue;
    for (const f of all) if (f.id) seen.add(f.id);
    // A pass for many trips is not the price of this trip.
    const single = all.filter((f) => !f.pass);
    const prices = (single.length ? single : all)
      .map((f) => f.convertedPrice ?? f.price)
      .filter((p): p is HerePrice => p?.currency === 'USD')
      .flatMap((p) => [p.value, p.minimum, p.maximum].filter((n): n is number => typeof n === 'number'));
    if (!prices.length) return null;
    low += Math.min(...prices);
    high += Math.max(...prices);
  }
  return { low, high };
}

const time = (t: string | undefined) => (t && Number.isFinite(Date.parse(t)) ? Date.parse(t) : null);
const round = (n: number, digits = 0) => Math.round(n * 10 ** digits) / 10 ** digits;

/** HERE's answer in one simple shape. What HERE does not say stays unknown. */
export function readRoutes(body: HereRoutes, withTolls = true): RawRoute[] {
  return (body.routes ?? []).map((route) => {
    const points: LatLon[] = [];
    let roadHeights: number[] | null = [];
    const roadsAt: { from: number; where: string }[] = [];
    const states: string[] = [];
    const stateMeters: Record<string, number> = {};
    const minutes: number[] = [];
    const limits = new Set<string>();
    const incidents: RoadIncident[] = [];
    const speeds: RawRoute['speeds'] = [];
    const roads = new Map<string, number>();
    const fares = new Set<string>();
    const legMinutes: number[] = [];
    let low: number | null = withTolls ? 0 : null;
    let high: number | null = low;
    let before = 0; // seconds driven before this section
    let base = 0;
    let meters = 0;

    for (const section of route.sections) {
      const { line, meters: heights } = decodeFlex3(section.polyline);
      roadHeights = roadHeights && heights ? [...roadHeights, ...heights] : null;
      const spans = section.spans ?? [];
      const total = section.summary.duration;
      const spanTotal = spans.reduce((sum, s) => sum + (s.duration ?? 0), 0);
      const scale = spanTotal > 0 ? total / spanTotal : 0;
      const times = line.map((_, i) => (line.length > 1 ? (i / (line.length - 1)) * total : 0));
      const seenIncidents = new Set<number>();
      const closed = new Map<number, { roads: Set<string>; state: string; from: number; to: number }>();
      let driven = 0;
      const first = points.length;
      let at = 0;
      spans.forEach((span, i) => {
        const end = spans[i + 1]?.offset ?? line.length - 1;
        const length = (span.duration ?? 0) * scale;
        if (scale) for (let p = span.offset; p <= end && p < line.length; p++) times[p] = at + (end > span.offset ? (length * (p - span.offset)) / (end - span.offset) : 0);
        const where = roadOf(span);
        roadsAt.push({ from: first + span.offset, where });
        if (span.stateCode && (span.countryCode ?? 'USA') === 'USA') {
          if (!states.includes(span.stateCode)) states.push(span.stateCode);
          stateMeters[span.stateCode] = (stateMeters[span.stateCode] ?? 0) + (span.length ?? 0);
        }
        if (span.dynamicSpeedInfo && end > span.offset) {
          const { trafficSpeed, baseSpeed } = span.dynamicSpeedInfo;
          const part = baseSpeed > 0 ? trafficSpeed / baseSpeed : 1;
          speeds.push({ from: first + span.offset, to: first + end, miles: (span.length ?? 0) / METERS_PER_MILE, level: part >= 0.8 ? 'free' : part >= 0.5 ? 'slow' : 'jam' });
        }
        const road = numberOf(span);
        if (road) roads.set(road, (roads.get(road) ?? 0) + (span.length ?? 0));
        for (const index of span.notices ?? []) {
          const n = section.notices?.[index];
          if (n?.severity !== 'critical') continue;
          if (hasSize(n)) {
            limits.add(limitText(n, where));
            continue;
          }
          const c = closed.get(index) ?? { roads: new Set<string>(), state: span.stateCode ?? '', from: driven, to: driven };
          const name = numberOf(span) ?? span.names?.[0]?.value;
          if (name) c.roads.add(name);
          closed.set(index, { ...c, to: driven + (span.length ?? 0) });
        }
        driven += span.length ?? 0;
        for (const index of span.incidents ?? []) {
          const x = section.incidents?.[index];
          if (!x || seenIncidents.has(index)) continue;
          seenIncidents.add(index);
          incidents.push({
            id: x.id, at: line[span.offset],
            type: x.type ?? 'other', major: x.criticality === 'critical' || x.criticality === 'major', text: x.description ?? '', where,
            minute: (before + at) / 60, from: time(x.validFrom), until: time(x.validUntil),
          });
        }
        at += length;
      });
      for (const c of closed.values()) limits.add(closedText([...c.roads], c.state, c.from, c.to, driven));
      const placed = new Set(spans.flatMap((s) => s.notices ?? []));
      (section.notices ?? []).forEach((n, i) => {
        if (n.severity === 'critical' && !placed.has(i)) limits.add(limitText(n, ''));
      });
      if (withTolls) {
        const toll = tollsOf(section, fares);
        low = toll && low !== null ? low + toll.low : null;
        high = toll && high !== null ? high + toll.high : null;
      }
      line.forEach((p, i) => {
        points.push(p);
        minutes.push((before + times[i]) / 60);
      });
      before += total;
      base += section.summary.baseDuration ?? total;
      meters += section.summary.length;
      legMinutes.push(total / 60);
    }
    const labels = [...new Set((route.routeLabels ?? []).map((l) => l.name?.value).filter((v): v is string => Boolean(v)))];
    const longest = [...roads.entries()].sort((a, b) => b[1] - a[1]).slice(0, 2).map(([name]) => name);
    const miles = round(meters / METERS_PER_MILE, 1);
    return {
      id: route.id,
      name: (labels.length ? labels : longest).join(' and ') || 'Local roads',
      points, minutes,
      miles,
      driveMinutes: Math.round(before / 60),
      delayMinutes: Math.max(0, Math.round((before - base) / 60)),
      legMinutes,
      tollLow: low === null ? null : round(low, 2),
      tollHigh: high === null ? null : round(high, 2),
      limits: [...limits],
      incidents, speeds, states, stateMiles: Object.fromEntries(Object.entries(stateMeters).map(([k, m]) => [k, Math.round(m / METERS_PER_MILE)])),
      hills: readHills(points, roadHeights, miles, (i) => roadsAt.findLast((r) => r.from <= i)?.where ?? ''),
    };
  });
}

export async function findRoutes(places: LatLon[], size: RouteTruck, opts: RouteOptions): Promise<RawRoute[]> {
  const url = routeUrl(places, size, opts);
  // Traffic changes, so the answer is only kept for a few minutes. A live one only stops a double press.
  const key = `here:route:${url.search.replace(/departureTime=[^&]+/, `t=${Math.round(opts.departAt / 600_000)}`)}`;
  const body = await cached(key, opts.live ? 0.25 : 10, () => getJson<HereRoutes>(url, 'The truck-route service'));
  const routes = readRoutes(body, opts.tolls);
  if (!routes.length) throw new RouteError('No road was found between these places for this truck. Check the addresses.');
  return routes;
}

/** The nearest town, to say where a hill is. Empty when it is not known: the route is still right without it. */
async function townNear([lat, lon]: LatLon): Promise<string> {
  const spot = `${lat.toFixed(2)},${lon.toFixed(2)}`;
  return cached(`here:town:${spot}`, 60 * 24 * 7, async () => {
    const url = new URL('https://revgeocode.search.hereapi.com/v1/revgeocode');
    url.searchParams.set('in', `circle:${spot};r=40000`);
    url.searchParams.set('types', 'city');
    url.searchParams.set('limit', '1');
    url.searchParams.set('lang', 'en-US');
    const { items } = await getJson<{ items?: { address?: { city?: string; stateCode?: string } }[] }>(url, 'The address search');
    const a = items?.[0]?.address;
    return a?.city ? [a.city, a.stateCode].filter(Boolean).join(', ') : '';
  }).catch(() => '');
}

const MAX_TOWNS = 24;

/** Adds the nearest town to the highest place and the hills. The first routes, and the hard downhills, go first. */
export async function nameHills(routes: Pick<RawRoute, 'hills'>[]): Promise<void> {
  const all = routes.flatMap(({ hills }) => (hills ? [
    ...(hills.steep.length ? [{ at: hills.highestAt, set: (t: string) => { hills.highestNear = t; } }] : []),
    ...[...hills.steep].sort((a, b) => Number(b.hard) - Number(a.hard) || Number(b.down) - Number(a.down)).map((h) => ({ at: h.at, set: (t: string) => { h.near = t; } })),
  ] : []));
  const spots = [...new Map(all.map((x) => [x.at.map((n) => n.toFixed(2)).join(), x.at])).entries()].slice(0, MAX_TOWNS);
  const towns = new Map<string, string>();
  // A few at a time, to stay under HERE's limit per second.
  for (let i = 0; i < spots.length; i += 6) await Promise.all(spots.slice(i, i + 6).map(async ([key, at]) => towns.set(key, await townNear(at))));
  for (const x of all) x.set(towns.get(x.at.map((n) => n.toFixed(2)).join()) ?? '');
}
