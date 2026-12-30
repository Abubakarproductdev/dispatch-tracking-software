/** Did the driver check the chosen route on their own truck GPS? The driver says it, the dispatcher writes it down. Pure. */
import type { LoadFields, RouteCheck, RouteOption } from '@/types/loadRecord';

type Load = Pick<LoadFields, 'call'> & Partial<Pick<LoadFields, 'plan'>> & { routeCheck?: RouteCheck | null };

export const chosenRoute = (load: Partial<Pick<LoadFields, 'plan'>>): RouteOption | null =>
  load.plan?.routes.find((r) => r.id === load.plan?.chosenRouteId) ?? null;

/** The same roads between the same places. HERE gives a route a new id every time, so the id is not used. */
export function routeCheckKey(load: Omit<Load, 'routeCheck'>): string {
  const route = chosenRoute(load);
  if (!route) return '';
  const stops = load.call.stops.map((s) => [s.streetAddress, s.city, s.state, s.zip].map((x) => x.trim().toLowerCase()).join(' '));
  return JSON.stringify([route.name, route.miles, load.plan?.trip?.kind ?? null, stops]);
}

export type RouteCheckState = 'no_route' | 'open' | 'ok' | 'different' | 'changed';

export function routeCheckState(load: Load): RouteCheckState {
  if (!chosenRoute(load)) return 'no_route';
  const check = load.routeCheck;
  if (!check) return 'open';
  return check.key === routeCheckKey(load) ? check.result : 'changed';
}
