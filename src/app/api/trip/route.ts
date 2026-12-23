import { connection } from 'next/server';
import { errorResponse } from '@/lib/http';
import { RouteError, hereKey } from '@/lib/routing/here';
import { planLoad } from '@/lib/routing/plan';
import { TRUCK_KINDS } from '@/lib/routing/trucks';
import type { TripRequest, TripStopInput, TruckKind } from '@/types/trip';

/** GET /api/trip → is truck routing connected? Never sends the key. */
export async function GET() {
  await connection();
  return Response.json({ connected: hereKey() !== null });
}

const text = (v: unknown, max = 160) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const number = (v: unknown, max: number) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= max ? v : null);

/** POST /api/trip  body: TripRequest → times, every way to drive, tolls, traffic, weather and the best way. */
export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const stops = Array.isArray(body?.stops) ? (body.stops as Record<string, unknown>[]) : [];
  if (!body || stops.length < 2 || stops.length > 12) return errorResponse(400, 'The load needs a pickup and a delivery first.');
  if (!text(body.from)) return errorResponse(400, 'Type where the truck is now.');
  const kind = TRUCK_KINDS.find((k) => k === body.kind) as TruckKind | undefined;
  if (!kind) return errorResponse(400, 'Pick the truck type.');
  const size = (body.size ?? {}) as Record<string, unknown>;
  const input: TripRequest = {
    key: text(body.key, 6000), kind, from: text(body.from), by: text(body.by, 80),
    size: { heightIn: number(size.heightIn, 240), widthIn: number(size.widthIn, 240), lengthFt: number(size.lengthFt, 200), grossLbs: number(size.grossLbs, 250_000), axles: number(size.axles, 20) },
    stops: stops.map((s): TripStopInput => ({ address: text(s?.address), city: text(s?.city), state: text(s?.state, 40), zip: text(s?.zip, 12), openAt: number(s?.openAt, 1e14), dueAt: number(s?.dueAt, 1e14) })),
    driveHoursLeft: number(body.driveHoursLeft, 11), leaveAt: number(body.leaveAt, 1e14), costPerMile: number(body.costPerMile, 50), hazmat: body.hazmat === true,
  };
  try {
    return Response.json(await planLoad(input));
  } catch (error) {
    if (error instanceof RouteError) return errorResponse(422, error.message);
    console.error('Trip planning failed:', error instanceof Error ? error.message : 'unknown error');
    return errorResponse(502, 'The route could not be worked out. Try again in a minute.');
  }
}
