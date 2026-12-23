/** The places the dispatcher enters for a route weather check. Pure: no network. */
import { zonedToUtc } from '@/lib/booking';
import type { LoadStop } from '@/types/load';
import type { SavedRoutePlan, WeatherProvider } from '@/types/weather';
import { ROAD_FACTOR, milesBetween, type WaypointView } from './analyze';

export type WaypointKind = 'truck' | 'pickup' | 'stop' | 'delivery' | 'via';

export interface RouteWaypoint {
  id: string;
  kind: WaypointKind;
  label: string;
  /** "Denver, CO", a ZIP code, or "39.74, -104.99". */
  query: string;
  /** Minutes at this place before leaving (loading, unloading). */
  stopMinutes: number;
  /** Miles from this place to the next one, as typed. null = estimate. */
  milesToNext: number | null;
  /** A time typed by hand (UTC ms), e.g. the pickup appointment. null = estimate. */
  fixedAt: number | null;
  /** Appointment from the load (UTC ms), to compare with the estimate. */
  appointmentAt: number | null;
}

export const KIND_LABELS: Record<WaypointKind, string> = { truck: 'Truck now', pickup: 'Pickup', stop: 'Stop', delivery: 'Delivery', via: 'Through' };

/** Planning time at a pickup or delivery. */
export const STOP_MINUTES = 120;

let seq = 0;
/** For places added by hand. Starting places get fixed ids, so the server and the browser draw the same page. */
export const newWaypointId = () => `wp-added-${(seq++).toString(36)}`;

/** What to look up for a stop: its ZIP, or "city, ST". Street addresses are not needed for weather. */
export function stopQuery(s: Pick<LoadStop, 'city' | 'state' | 'zip'>): string {
  if (s.zip.trim()) return s.zip.trim();
  return [s.city.trim(), s.state.trim().toUpperCase()].filter(Boolean).join(', ');
}

export function appointmentOf(s: Pick<LoadStop, 'date' | 'startTime' | 'endTime' | 'timeZone'>): number | null {
  if (!s.date) return null;
  const t = zonedToUtc(s.date, s.startTime || s.endTime || '08:00', s.timeZone);
  return Number.isFinite(t) ? t : null;
}

/**
 * Waypoints from the load: where the truck is now, then every stop.
 * The first pickup's appointment becomes a fixed time; later stops are estimated and compared with their appointments.
 */
export function waypointsFromStops(stops: LoadStop[], truckLocation: string, deadheadMiles: number | null): RouteWaypoint[] {
  const out: RouteWaypoint[] = [];
  if (truckLocation.trim()) {
    out.push({ id: 'wp-truck', kind: 'truck', label: KIND_LABELS.truck, query: truckLocation.trim(), stopMinutes: 0, milesToNext: deadheadMiles, fixedAt: null, appointmentAt: null });
  }
  let firstPickup = true;
  stops.forEach((s, i) => {
    const appointment = appointmentOf(s);
    const kind: WaypointKind = s.type === 'pickup' ? 'pickup' : i === stops.length - 1 ? 'delivery' : s.type === 'delivery' ? 'delivery' : 'stop';
    const pickupFixed = kind === 'pickup' && firstPickup ? appointment : null;
    if (kind === 'pickup') firstPickup = false;
    out.push({
      id: `wp-${s.id}`,
      kind,
      label: `${KIND_LABELS[kind]}${s.facilityName ? `: ${s.facilityName}` : ''}`,
      query: stopQuery(s),
      stopMinutes: i === stops.length - 1 ? 0 : STOP_MINUTES,
      milesToNext: null,
      fixedAt: pickupFixed,
      appointmentAt: appointment,
    });
  });
  return out;
}

/**
 * Miles of each leg. Typed miles win. When the dispatcher typed only the total loaded miles, they are shared out
 * over the loaded legs by straight-line distance. Everything else is the straight line times ROAD_FACTOR.
 */
export function legMiles(
  waypoints: Pick<RouteWaypoint, 'kind' | 'milesToNext'>[],
  coords: { lat: number; lon: number }[],
  typedLoadedMiles: number | null
): (number | null)[] {
  const legs: (number | null)[] = waypoints.slice(0, -1).map((w) => (w.milesToNext && w.milesToNext > 0 ? w.milesToNext : null));
  if (!typedLoadedMiles || coords.length !== waypoints.length) return legs;
  const firstLoaded = waypoints.findIndex((w) => w.kind === 'pickup');
  if (firstLoaded < 0) return legs;
  const loaded = legs.map((_, i) => i).filter((i) => i >= firstLoaded);
  if (loaded.some((i) => legs[i] !== null)) return legs;
  const straight = loaded.map((i) => milesBetween(coords[i], coords[i + 1]));
  const sum = straight.reduce((a, b) => a + b, 0);
  if (sum <= 0) return legs;
  loaded.forEach((i, k) => (legs[i] = Math.round((straight[k] / sum) * typedLoadedMiles)));
  return legs;
}

export const straightLegMiles = (a: { lat: number; lon: number }, b: { lat: number; lon: number }) => Math.round(milesBetween(a, b) * ROAD_FACTOR);

/** The short version kept on the load. */
export function summarizeRoute(
  views: WaypointView[],
  labels: string[],
  recommendations: string[],
  totalMiles: number,
  milesEstimated: boolean,
  checkedBy: string,
  now = Date.now()
): SavedRoutePlan {
  const providers = (['xweather', 'tomorrow'] as WeatherProvider[]).filter((p) => views.some((v) => v.point[p].ok));
  return {
    checkedAt: new Date(now).toISOString(),
    checkedBy,
    level: views.some((v) => v.level === 'red') ? 'red' : views.some((v) => v.level === 'amber') ? 'amber' : 'green',
    waypoints: views.map((v, i) => ({
      label: labels[i] ?? v.point.waypoint.label,
      name: v.point.waypoint.name,
      eta: v.eta === null ? null : new Date(v.eta).toISOString(),
      level: v.level,
      warnings: v.risks.map((r) => `${r.label}: ${r.why}`),
    })),
    recommendations,
    totalMiles: Math.round(totalMiles),
    milesEstimated,
    providers,
  };
}
