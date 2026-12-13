import { errorResponse } from '@/lib/http';
import { RouteError, fetchTruckRoutes, fetchTruckStops, hereKey, missingSize } from '@/lib/routing/here';
import { findPlace } from '@/lib/routing/publicData';
import type { PlanRequest, PlanResponse } from '@/types/route';

/** POST /api/route/plan  body: PlanRequest → the places on the map and, when connected, real truck routes */
export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as PlanRequest | null;
  if (!body || !Array.isArray(body.places) || body.places.length < 1 || body.places.length > 12) return errorResponse(400, 'Send between 1 and 12 places.');
  const text = (v: unknown) => (typeof v === 'string' ? v.slice(0, 120) : '');
  const places = await Promise.all(
    body.places.map((p) => findPlace({ label: text(p?.label), street: text(p?.street), city: text(p?.city), state: text(p?.state), zip: text(p?.zip) }))
  );
  const answer = (routes: PlanResponse['routes'], message: string | null) => Response.json({ places, routes, message } satisfies PlanResponse);

  if (places.length < 2) return answer(null, null);
  const lost = body.places.filter((_, i) => !places[i]).map((p) => text(p?.label) || 'a stop');
  if (lost.length) return answer(null, `Could not find ${lost.join(' and ')} on the map. Check the street, city and state.`);
  if (!hereKey()) return answer(null, null);
  const missing = missingSize(body.size);
  if (missing.length) return answer(null, `Enter the truck’s ${missing.join(', ')} first. Without it, low bridges and weight limits cannot be avoided.`);
  try {
    const departAt = body.departAt && Date.parse(body.departAt) > Date.now() ? body.departAt : null;
    return answer(await fetchTruckRoutes(places.map((p) => [p!.lat, p!.lon]), body.size, text(body.hazmat), departAt), null);
  } catch (error) {
    if (!(error instanceof RouteError)) console.error('Route plan failed:', error instanceof Error ? error.message : error);
    return answer(null, error instanceof RouteError ? error.message : 'The route could not be read. Try again.');
  }
}

/** GET /api/route/plan?lat=&lon= → truck stops near a point on the route */
export async function GET(request: Request) {
  const q = new URL(request.url).searchParams;
  const lat = Number(q.get('lat'));
  const lon = Number(q.get('lon'));
  if (!q.get('lat') || !(Math.abs(lat) <= 90) || !(Math.abs(lon) <= 180)) return errorResponse(400, 'Send lat and lon.');
  try {
    return Response.json({ stops: await fetchTruckStops([lat, lon]) });
  } catch (error) {
    return errorResponse(502, error instanceof RouteError ? error.message : 'Truck stops could not be loaded.');
  }
}
