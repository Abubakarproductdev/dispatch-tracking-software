import { errorResponse } from '@/lib/http';
import { RouteError, findAddress, findRoutes } from '@/lib/routing/here';
import { TRUCK_KINDS, sizeOf } from '@/lib/routing/trucks';
import type { TruckKind } from '@/types/trip';

const text = (v: unknown) => (typeof v === 'string' ? v.trim().slice(0, 200) : '');

/** POST /api/miles  body: { from, to, kind } → miles and driving minutes of the truck route between two places. */
export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const [a, b] = [text(body?.from), text(body?.to)];
  if (!a || !b) return errorResponse(400, 'Type both places.');
  const kind = TRUCK_KINDS.find((k) => k === body?.kind) as TruckKind | undefined;
  try {
    const [from, to] = await Promise.all([findAddress(a), findAddress(b)]);
    if (!from || !to) return errorResponse(422, `This place was not found on the map: “${from ? b : a}”. Check the city and the state.`);
    const [route] = await findRoutes([[from.lat, from.lon], [to.lat, to.lon]], sizeOf(kind ?? 'semi'), { departAt: Date.now(), alternatives: 0, tolls: false });
    return Response.json({ miles: Math.round(route.miles), minutes: Math.round(route.driveMinutes), from, to });
  } catch (error) {
    if (error instanceof RouteError) return errorResponse(422, error.message);
    console.error('Miles failed:', error instanceof Error ? error.message : 'unknown error');
    return errorResponse(502, 'The miles could not be worked out. Try again in a minute.');
  }
}
