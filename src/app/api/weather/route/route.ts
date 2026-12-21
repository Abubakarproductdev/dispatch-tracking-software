import { errorResponse } from '@/lib/http';
import { MAX_WAYPOINTS, routeWeather } from '@/lib/weather/providers';
import type { WaypointInput } from '@/types/weather';

/**
 * POST /api/weather/route  body: {waypoints: [{label, query, lat?, lon?}]}
 * → weather from Xweather and Tomorrow.io for each place on the route. Keys stay on the server.
 */
export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { waypoints?: unknown } | null;
  const list = body?.waypoints;
  if (!Array.isArray(list) || list.length < 1 || list.length > MAX_WAYPOINTS) {
    return errorResponse(400, `Send between 1 and ${MAX_WAYPOINTS} places on the route.`);
  }
  const text = (v: unknown, max = 120) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
  const coord = (v: unknown, limit: number) => (typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= limit ? v : null);
  const waypoints: WaypointInput[] = list.map((w, i) => {
    const raw = (w ?? {}) as Record<string, unknown>;
    return { label: text(raw.label, 60) || `Place ${i + 1}`, query: text(raw.query), lat: coord(raw.lat, 90), lon: coord(raw.lon, 180) };
  });
  if (waypoints.some((w) => !w.query && (w.lat === null || w.lon === null))) {
    return errorResponse(400, 'Every place needs a city and state, a ZIP code, or coordinates.');
  }
  try {
    return Response.json(await routeWeather(waypoints));
  } catch (error) {
    console.error('Route weather failed:', error instanceof Error ? error.message : 'unknown error');
    return errorResponse(502, 'The weather could not be read. Try again in a minute.');
  }
}
