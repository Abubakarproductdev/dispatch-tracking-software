/**
 * HERE Routing v8 in TRUCK mode, and HERE Traffic v7 incidents. Server only: the key never reaches the browser.
 * https://www.here.com/docs/category/routing-api-v8
 */
import type { LatLon, RoadEvent, RouteNotice, RouteState, RouteToll, TruckRoute, TruckSize } from '@/types/route';
import { decodeFlex, encodeFlex, splitLine, thin } from './geo';

export const hereKey = (): string | null => process.env.HERE_API_KEY?.trim() || null;

export const HAZMAT_CLASSES = ['explosive', 'gas', 'flammable', 'combustible', 'organic', 'poison', 'radioactive', 'corrosive', 'poisonousInhalation', 'harmfulToWater', 'other'];

/** An error with a message the dispatcher can read. */
export class RouteError extends Error {}

const METERS_PER_MILE = 1609.344;

export function missingSize(size: TruckSize): string[] {
  const missing: string[] = [];
  if (!size.heightIn) missing.push('height');
  if (!size.widthIn) missing.push('width');
  if (!size.lengthFt) missing.push('total length');
  if (!size.grossLbs) missing.push('total weight');
  return missing;
}

/** The truck's real size goes into every request, so this can never become a car route. */
export function buildRouteUrl(places: LatLon[], size: TruckSize, hazmat: string, departAt: string | null, key: string): string {
  const missing = missingSize(size);
  if (missing.length) throw new RouteError(`Enter the truck’s ${missing.join(', ')} first. Without it, low bridges and weight limits cannot be avoided.`);
  const url = new URL('https://router.hereapi.com/v8/routes');
  const point = (p: LatLon) => `${p[0].toFixed(6)},${p[1].toFixed(6)}`;
  const q = url.searchParams;
  q.set('transportMode', 'truck');
  q.set('origin', point(places[0]));
  q.set('destination', point(places[places.length - 1]));
  for (const via of places.slice(1, -1)) q.append('via', point(via));
  q.set('return', 'polyline,summary,tolls');
  q.set('spans', 'notices,stateCode,duration,length,routeNumbers,names');
  q.set('tolls[summaries]', 'total');
  q.set('currency', 'USD');
  if (places.length === 2) q.set('alternatives', '2');
  if (departAt) q.set('departureTime', departAt);
  q.set('vehicle[height]', String(Math.ceil(size.heightIn! * 2.54)));
  q.set('vehicle[width]', String(Math.ceil(size.widthIn! * 2.54)));
  q.set('vehicle[length]', String(Math.ceil(size.lengthFt! * 30.48)));
  q.set('vehicle[grossWeight]', String(Math.ceil(size.grossLbs! * 0.45359237)));
  q.set('vehicle[trailerCount]', '1');
  if (size.axles) q.set('vehicle[axleCount]', String(size.axles));
  if (HAZMAT_CLASSES.includes(hazmat)) q.set('vehicle[shippedHazardousGoods]', hazmat);
  q.set('apiKey', key);
  return url.toString();
}

interface HereSpan {
  offset: number;
  notices?: number[];
  stateCode?: string;
  duration?: number;
  length?: number;
  routeNumbers?: { value: string }[];
  names?: { value: string }[];
}
interface HereSection {
  polyline: string;
  summary: { duration: number; length: number };
  spans?: HereSpan[];
  notices?: { title?: string; code?: string; severity?: string; details?: Record<string, unknown>[] }[];
  tolls?: {
    tollSystem?: string;
    tollCollectionLocations?: { name?: string; location?: { lat: number; lng: number } }[];
    fares?: { id?: string; convertedPrice?: HerePrice; price?: HerePrice }[];
  }[];
}
interface HerePrice {
  currency?: string;
  value?: number;
}
export interface HereRoutes {
  routes?: { id: string; sections: HereSection[] }[];
  notices?: { title?: string }[];
}

const round1 = (n: number) => Math.round(n * 10) / 10;

/** "Bridge height limit 12 ft 6 in" from the restriction details. */
function noticeText(n: NonNullable<HereSection['notices']>[number], road: string): string {
  const details = (n.details ?? []).flatMap((d) => {
    const parts: string[] = [];
    const cm = (v: unknown) => {
      const inches = Math.round(Number(v) / 2.54);
      return `${Math.floor(inches / 12)} ft ${inches % 12} in`;
    };
    if (d.maxHeight) parts.push(`height limit ${cm(d.maxHeight)}`);
    if (d.maxWidth) parts.push(`width limit ${cm(d.maxWidth)}`);
    if (d.maxLength) parts.push(`length limit ${cm(d.maxLength)}`);
    if (d.maxGrossWeight) parts.push(`weight limit ${Math.round(Number(d.maxGrossWeight) / 0.45359237).toLocaleString('en-US')} lbs`);
    const weight = d.maxWeight as { value?: number } | undefined;
    if (weight?.value) parts.push(`weight limit ${Math.round(weight.value / 0.45359237).toLocaleString('en-US')} lbs`);
    return parts;
  });
  return [n.title ?? n.code ?? 'Restriction', [...new Set(details)].join(', '), road && `on ${road}`].filter(Boolean).join(': ').replace(': on ', ' on ');
}

/** Turns HERE's answer into one simple shape. Anything HERE does not say stays unknown. */
export function readRoutes(body: HereRoutes): TruckRoute[] {
  return (body.routes ?? []).map((route) => {
    const points: LatLon[] = [];
    const minutes: number[] = [];
    const states: RouteState[] = [];
    const notices: RouteNotice[] = [];
    const tolls: RouteToll[] = [];
    const legs: TruckRoute['legs'] = [];
    const faresSeen = new Set<string>();
    let before = 0; // seconds driven before this section

    for (const section of route.sections) {
      const line = decodeFlex(section.polyline);
      const spans = section.spans ?? [];
      const times = new Array<number>(line.length).fill(0);
      let at = 0;
      spans.forEach((span, i) => {
        const end = spans[i + 1]?.offset ?? line.length - 1;
        const length = span.duration ?? 0;
        for (let p = span.offset; p <= end && p < line.length; p++) times[p] = at + (end > span.offset ? (length * (p - span.offset)) / (end - span.offset) : 0);
        const minute = (before + at) / 60;
        if (span.stateCode) {
          const last = states[states.length - 1];
          const miles = (span.length ?? 0) / METERS_PER_MILE;
          if (last?.state === span.stateCode) last.miles += miles;
          else states.push({ state: span.stateCode, miles, fromMinute: minute });
        }
        for (const index of span.notices ?? []) {
          const n = section.notices?.[index];
          if (!n) continue;
          const road = span.routeNumbers?.[0]?.value ?? span.names?.[0]?.value ?? '';
          const text = noticeText(n, road);
          if (!notices.some((x) => x.text === text)) notices.push({ critical: n.severity === 'critical', text, at: line[span.offset] ?? null, driveMinute: minute });
        }
        at += length;
      });
      // Notices that are not tied to a place on the road
      const placed = new Set(spans.flatMap((s) => s.notices ?? []));
      (section.notices ?? []).forEach((n, i) => {
        if (!placed.has(i)) notices.push({ critical: n.severity === 'critical', text: noticeText(n, ''), at: null, driveMinute: null });
      });
      // Spans can be missing or short: spread the section's total time over the line.
      const measured = times[line.length - 1] || 0;
      const total = section.summary.duration;
      times.forEach((t, i) => {
        times[i] = measured > 0 ? (t / measured) * total : line.length > 1 ? (i / (line.length - 1)) * total : 0;
      });

      for (const toll of section.tolls ?? []) {
        const place = toll.tollCollectionLocations?.[0];
        const spot: LatLon | null = place?.location ? [place.location.lat, place.location.lng] : null;
        const prices = (toll.fares ?? [])
          .filter((f) => !f.id || !faresSeen.has(f.id))
          .map((f) => f.convertedPrice ?? f.price)
          .filter((p): p is HerePrice => p?.currency === 'USD' && typeof p.value === 'number')
          .map((p) => p.value!);
        const repeated = (toll.fares ?? []).length > 0 && (toll.fares ?? []).every((f) => f.id && faresSeen.has(f.id));
        for (const f of toll.fares ?? []) if (f.id) faresSeen.add(f.id);
        if (repeated) continue; // the same fare covers several toll points: count it once
        const nearest = spot ? line.reduce((best, p, i) => (dist(p, spot) < dist(line[best], spot) ? i : best), 0) : null;
        tolls.push({
          name: place?.name || toll.tollSystem || 'Toll',
          system: toll.tollSystem ?? '',
          at: spot,
          driveMinute: nearest === null ? null : (before + times[nearest]) / 60,
          low: prices.length ? Math.min(...prices) : null,
          high: prices.length ? Math.max(...prices) : null,
        });
      }

      line.forEach((p, i) => {
        points.push(p);
        minutes.push((before + times[i]) / 60);
      });
      before += total;
      legs.push({ miles: round1(section.summary.length / METERS_PER_MILE), driveMinutes: Math.round(total / 60) });
    }
    const meters = route.sections.reduce((sum, s) => sum + s.summary.length, 0);
    return {
      id: route.id,
      points,
      minutes,
      miles: round1(meters / METERS_PER_MILE),
      driveMinutes: Math.round(before / 60),
      legs,
      states: states.map((s) => ({ ...s, miles: round1(s.miles) })),
      tolls,
      notices,
    };
  });
}

const dist = (a: LatLon, b: LatLon) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2;

export async function fetchTruckRoutes(places: LatLon[], size: TruckSize, hazmat: string, departAt: string | null): Promise<TruckRoute[]> {
  const key = hereKey();
  if (!key) throw new RouteError('Truck routing is not connected yet.');
  const url = buildRouteUrl(places, size, hazmat, departAt, key);
  const response = await fetch(url, { signal: AbortSignal.timeout(25_000) }).catch(() => {
    throw new RouteError('The truck-routing service did not answer. Try again in a minute.');
  });
  if (response.status === 401 || response.status === 403) throw new RouteError('HERE refused the API key. Check HERE_API_KEY in .env.local and restart the app.');
  if (response.status === 429) throw new RouteError('The HERE request limit is used up for now. Try again later.');
  if (!response.ok) throw new RouteError(`The truck-routing service answered with an error (${response.status}). Check the addresses and the truck size.`);
  const body = (await response.json()) as HereRoutes;
  const routes = readRoutes(body);
  if (routes.length === 0) throw new RouteError(body.notices?.[0]?.title ? `No truck route found: ${body.notices[0].title}.` : 'No truck route was found for this truck size.');
  // A route that breaks a truck limit never comes first.
  const broken = (r: TruckRoute) => Number(r.notices.some((n) => n.critical));
  return routes.sort((a, b) => broken(a) - broken(b));
}

interface HereIncident {
  location?: { shape?: { links?: { points?: { lat: number; lng: number }[] }[] } };
  incidentDetails?: {
    id?: string;
    type?: string;
    roadClosed?: boolean;
    startTime?: string;
    description?: { value?: string };
    summary?: { value?: string };
    typeDescription?: { value?: string };
  };
}

export function readIncidents(body: { results?: HereIncident[] }): RoadEvent[] {
  return (body.results ?? []).flatMap((r) => {
    const d = r.incidentDetails;
    if (!d) return [];
    const p = r.location?.shape?.links?.[0]?.points?.[0];
    const work = d.type === 'construction' || d.type === 'plannedEvent';
    return [
      {
        id: `here-${d.id ?? crypto.randomUUID()}`,
        source: 'HERE Traffic',
        kind: d.roadClosed ? 'closure' : work ? 'roadwork' : 'incident',
        road: '',
        text: d.description?.value || d.summary?.value || d.typeDescription?.value || 'Incident',
        at: p ? [p.lat, p.lng] : null,
        fullClosure: Boolean(d.roadClosed),
        updatedAt: d.startTime ?? null,
      } satisfies RoadEvent,
    ];
  });
}

/** Incidents close to the route. HERE allows 300 points and 500 km per request, so long routes are split. */
export async function fetchIncidents(line: LatLon[]): Promise<RoadEvent[]> {
  const key = hereKey();
  if (!key || line.length < 2) return [];
  const pieces = splitLine(line, 280).map((p) => thin(p, 250));
  const all = await Promise.all(
    pieces.map(async (piece) => {
      const url = new URL('https://data.traffic.hereapi.com/v7/incidents');
      url.searchParams.set('in', `corridor:${encodeFlex(piece)};r=800`);
      url.searchParams.set('locationReferencing', 'shape');
      url.searchParams.set('lang', 'en-US');
      url.searchParams.set('apiKey', key);
      const response = await fetch(url, { signal: AbortSignal.timeout(20_000) });
      if (!response.ok) throw new RouteError(`HERE Traffic answered with an error (${response.status})`);
      return readIncidents((await response.json()) as { results?: HereIncident[] });
    })
  );
  return [...new Map(all.flat().map((e) => [e.id, e])).values()];
}

export interface TruckStop {
  name: string;
  address: string;
  miles: number;
  at: LatLon;
}

/** Truck stops close to a point (HERE Geocoding & Search, "discover"). */
export async function fetchTruckStops(near: LatLon): Promise<TruckStop[]> {
  const key = hereKey();
  if (!key) throw new RouteError('Truck stops need the same HERE key as the truck route.');
  const url = new URL('https://discover.search.hereapi.com/v1/discover');
  url.searchParams.set('at', `${near[0].toFixed(5)},${near[1].toFixed(5)}`);
  url.searchParams.set('q', 'truck stop');
  url.searchParams.set('limit', '6');
  url.searchParams.set('lang', 'en-US');
  url.searchParams.set('apiKey', key);
  const response = await fetch(url, { signal: AbortSignal.timeout(15_000) });
  if (!response.ok) throw new RouteError(`Truck stops could not be loaded (${response.status}).`);
  const body = (await response.json()) as { items?: { title: string; address?: { label?: string }; position: { lat: number; lng: number }; distance?: number }[] };
  return (body.items ?? []).map((i) => ({ name: i.title, address: i.address?.label ?? '', miles: round1((i.distance ?? 0) / METERS_PER_MILE), at: [i.position.lat, i.position.lng] }));
}
