/** Puts the whole answer together: addresses, routes, legal hours, and the weather at the hour the truck is there. Server only. */
import { viewRoute, recommendations, type WaypointView } from '@/lib/weather/analyze';
import { pathWeather, type PathPoint, type PathWeather } from '@/lib/weather/providers';
import { summarizeRoute } from '@/lib/weather/routeInputs';
import type { FoundRoute, TripPlace, TripRequest, TripResponse } from '@/types/trip';
import type { WxSurface } from '@/types/weather';
import { lineMiles, sampleByTime, thin } from './geo';
import { RouteError, findAddress, findRoutes, nameHills, type RawRoute, type RoadIncident } from './here';
import { USUAL_COST_PER_MILE, addressOf, rankRoutes, tripClock, whyBest, type TripClock } from './trip';
import { sizeOf } from './trucks';

/** All weather places of one check together, to stay inside the Xweather limit. */
const MAX_WEATHER_POINTS = 24;
const MAX_ROUTES = 6;

/** Ways that take far longer are no real choice. Near-copies of a better way are left out too. */
export function usefulRoutes(routes: RawRoute[]): RawRoute[] {
  const quickest = Math.min(...routes.map((r) => r.driveMinutes));
  const out: RawRoute[] = [];
  for (const r of routes) {
    if (r.driveMinutes > quickest * 1.4 + 15) continue;
    if (out.some((x) => x.name === r.name && Math.abs(x.miles - r.miles) < 5 && x.tollHigh === r.tollHigh)) continue;
    out.push(r);
  }
  return out.slice(0, MAX_ROUTES);
}

export interface RoutePoint {
  /** Index in the shared list of weather places. */
  point: number;
  minute: number;
}

/** Weather places for every route. Places close together are shared between the routes. */
export function weatherPlaces(routes: Pick<RawRoute, 'points' | 'minutes' | 'driveMinutes'>[], timeAt: (route: number, minute: number) => number, max = MAX_WEATHER_POINTS): { path: PathPoint[]; perRoute: RoutePoint[][] } {
  for (let every = 60; ; every *= 1.25) {
    const path: PathPoint[] = [];
    const perRoute = routes.map((r, k) =>
      sampleByTime(r.points, r.minutes, Math.round(r.driveMinutes / every) + 1).map(({ at, minute }) => {
        const ms = timeAt(k, minute);
        let point = path.findIndex((p) => lineMiles([p.lat, p.lon], at) < 12);
        if (point < 0) point = path.push({ lat: at[0], lon: at[1], times: [] }) - 1;
        path[point].times.push(ms);
        return { point, minute };
      })
    );
    if (path.length <= max || every > 5000) return { path, perRoute };
  }
}

const SLIPPERY: Partial<Record<WxSurface, { level: 'red' | 'amber'; label: string }>> = {
  ICE: { level: 'red', label: 'Ice on the road' },
  SNOW: { level: 'amber', label: 'Snow on the road' },
  SLUSH: { level: 'amber', label: 'Slush on the road' },
};

/** The road-surface forecast is better than guessing ice from the air temperature, so it replaces the guess. */
export function withSurface(view: WaypointView, surface: WxSurface | null): WaypointView {
  if (!surface) return view;
  const slip = SLIPPERY[surface];
  const risks = view.risks.filter((r) => r.kind !== 'black_ice');
  if (slip) risks.unshift({ level: slip.level, kind: surface === 'ICE' ? 'ice' : 'snow', label: slip.label, why: 'Road-surface forecast for that hour', source: 'Xweather' });
  return { ...view, risks, level: risks.some((r) => r.level === 'red') ? 'red' : risks.length ? 'amber' : 'green' };
}

const icy = (v: WaypointView) => v.risks.some((r) => r.kind === 'ice' || r.kind === 'snow' || r.kind === 'black_ice');

/** Each weather place stands for half the way to its neighbours. */
export function icyMilesOf(views: WaypointView[], minutes: number[], miles: number): number | null {
  if (!views.some((v) => v.at.xweather)) return null;
  const total = minutes[minutes.length - 1] || 1;
  let share = 0;
  views.forEach((v, i) => {
    if (icy(v)) share += ((minutes[i + 1] ?? minutes[i]) - (minutes[i - 1] ?? minutes[i])) / 2;
  });
  return Math.round((share / total) * miles);
}

export const INCIDENT_NAMES: Record<string, string> = { accident: 'Crash', roadClosure: 'Road closed', construction: 'Road work', congestion: 'Heavy traffic', disabledVehicle: 'Broken-down vehicle', roadHazard: 'Hazard on the road', weather: 'Bad weather', laneRestriction: 'Lane closed', plannedEvent: 'Event' };

/** Only what still counts when the truck gets there. */
export function incidentText(x: RoadIncident, when: number): { level: 'red' | 'amber'; text: string } | null {
  if (!x.major || (x.from !== null && x.from > when) || (x.until !== null && x.until < when)) return null;
  const what = INCIDENT_NAMES[x.type] ?? 'Trouble on the road';
  const more = x.text && x.text.toLowerCase() !== what.toLowerCase() ? `: ${x.text.slice(0, 120)}` : '';
  return { level: x.type === 'roadClosure' ? 'red' : 'amber', text: `${what}${x.where ? ` on ${x.where}` : ''}${more}` };
}

function weatherText(views: WaypointView[]): { level: 'red' | 'amber'; text: string }[] {
  // One line for each kind of weather, with the places.
  const byLabel = new Map<string, { level: 'red' | 'amber'; places: string[] }>();
  for (const v of views) for (const r of v.risks) {
    const seen = byLabel.get(r.label);
    if (seen) seen.places.push(v.point.waypoint.name);
    else byLabel.set(r.label, { level: r.level, places: [v.point.waypoint.name] });
  }
  return [...byLabel].map(([label, { level, places }]) => {
    const names = [...new Set(places)];
    return { level, text: `${label}: ${names.slice(0, 3).join('; ')}${names.length > 3 ? ` and ${names.length - 3} more` : ''}` };
  });
}

async function place(text: string, what: string): Promise<TripPlace> {
  if (!text) throw new RouteError(`${what} has no address yet.`);
  const found = await findAddress(text);
  if (!found) throw new RouteError(`${what} was not found on the map: “${text}”. Check the city and the state.`);
  return found;
}

export async function planLoad(input: TripRequest, now = Date.now()): Promise<TripResponse> {
  const size = sizeOf(input.kind, input.size);
  const costPerMile = input.costPerMile || USUAL_COST_PER_MILE;
  const last = input.stops.length - 1;
  const [truck, ...stops] = await Promise.all([
    place(input.from.trim(), 'The truck’s location'),
    ...input.stops.map((s, i) => place(addressOf(s), i === 0 ? 'The pickup' : i === last ? 'The delivery' : `Stop ${i + 1}`)),
  ]);
  // A whole minute, so the clock times and the minutes left always agree.
  const leaveAt = Math.ceil(Math.max(now, input.leaveAt ?? now) / 60_000) * 60_000;
  const left = { drive: input.driveHoursLeft, duty: null, cycle: null };
  const spot = (p: TripPlace): [number, number] => [p.lat, p.lon];

  // 1. Empty, to the pickup.
  const near = lineMiles(spot(truck), spot(stops[0])) < 0.3;
  const empty = near ? null : (await findRoutes([spot(truck), spot(stops[0])], size, { departAt: leaveAt, alternatives: 0, tolls: false }))[0];
  const emptyMinutes = empty?.driveMinutes ?? 0;
  const openAt = input.stops[0].openAt;
  const start = tripClock({ leaveAt, emptyMinutes, openAt, left, legMinutes: [] });

  // 2. Loaded: every way there is, at the hour the truck leaves the pickup.
  const raw = usefulRoutes(await findRoutes(stops.map(spot), size, { departAt: start.loadedAt, alternatives: 6, tolls: true }));
  const clocks: TripClock[] = raw.map((r) => tripClock({ leaveAt, emptyMinutes, openAt, left, legMinutes: r.legMinutes }));

  // 3. The weather, at the hour the truck is there.
  const { path, perRoute } = weatherPlaces(raw, (k, minute) => clocks[k].at(minute));
  const [weather] = await Promise.all([pathWeather(path, now) as Promise<PathWeather>, nameHills(raw)]);
  const dueAt = input.stops[last].dueAt;

  const routes = raw.map((r, k): FoundRoute => {
    const clock = clocks[k];
    const times = perRoute[k].map((p) => clock.at(p.minute));
    const views = viewRoute(perRoute[k].map((p) => weather.points[p.point]), times, now).map((v, i) => withSurface(v, weather.surfaceAt(perRoute[k][i].point, times[i])));
    const known = views.some((v) => v.at.xweather);
    const incidents = r.incidents.map((x) => incidentText(x, clock.at(x.minute))).filter((x): x is NonNullable<typeof x> => x !== null);
    const trouble = [...new Map([...incidents.map((t) => ({ ...t, kind: 'road' as const })), ...weatherText(views).map((t) => ({ ...t, kind: 'weather' as const }))].map((t) => [t.text, t])).values()].sort((a, b) => Number(b.level === 'red') - Number(a.level === 'red'));
    return {
      id: r.id, name: r.name, miles: Math.round(r.miles),
      facts: {
        driveMinutes: r.driveMinutes, delayMinutes: r.delayMinutes, tollLow: r.tollLow, tollHigh: r.tollHigh,
        arriveAt: clock.arriveAt, spare: dueAt === null ? null : Math.floor((dueAt - clock.arriveAt) / 60_000),
        icyMiles: icyMilesOf(views, perRoute[k].map((p) => p.minute), r.miles),
        limits: r.limits.slice(0, 5), trouble: trouble.slice(0, 8), tags: [], hills: r.hills, states: r.states, stateMiles: r.stateMiles,
        cost: Math.round(r.miles * costPerMile + (r.tollHigh ?? 0)),
        parts: clock.parts, line: thin(r.points, 70).map(([a, b]) => [Math.round(a * 1e3) / 1e3, Math.round(b * 1e3) / 1e3]),
      },
      weather: known ? summarizeRoute(views, views.map((_, i) => (i === 0 ? 'Pickup' : i === views.length - 1 ? 'Delivery' : 'On the way')), recommendations(views, now), r.miles, false, input.by, now) : null,
    };
  });
  const ranked = rankRoutes(routes, costPerMile);
  const best = ranked[0];

  const notes: string[] = [];
  if (best.facts.limits.length) notes.push('Every way that was found breaks a limit for this truck. Check the truck type, and do not send the truck this way.');
  if (!stops[0].exact) notes.push('The pickup has no street address, so the time can be off. Add the full address.');
  if (!stops[last].exact) notes.push('The delivery has no street address, so the time can be off. Add the full address.');
  if (!truck.exact) notes.push('Only the truck’s city is known. Type its street address or map point for an exact time.');
  if (ranked.some((r) => r.facts.tollHigh === null)) notes.push('The toll price is not known on at least one way.');
  if (!best.weather) notes.push(weather.notes[0] ?? 'There is no weather forecast for these hours yet.');
  else if (weather.notes.length) notes.push(`Weather not complete: ${weather.notes[0]}`);
  else if (best.facts.arriveAt > now + 24 * 3_600_000) notes.push('Ice on the road is only known 24 hours ahead. Later than that it is worked out from the weather. Check again on the day.');
  if (input.hazmat) notes.push('Hazmat load: these ways do not follow hazmat road rules. Check them with the carrier.');
  if (input.stops.length > 2) notes.push('With stops on the way, only one way is shown.');

  const due = input.stops[0].dueAt;
  return {
    trip: {
      key: input.key, at: new Date(now).toISOString(), kind: input.kind, from: input.from.trim(), driveHoursLeft: input.driveHoursLeft,
      truck, pickup: stops[0], delivery: stops[last], leaveAt,
      emptyMiles: Math.round(empty?.miles ?? 0), emptyMinutes,
      pickupArriveAt: start.pickupArriveAt, pickupDueAt: due, pickupSpare: due === null ? null : Math.floor((due - start.pickupArriveAt) / 60_000),
      deliveryDueAt: dueAt, why: whyBest(ranked), notes,
    },
    routes: ranked,
  };
}
