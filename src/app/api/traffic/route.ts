import { errorResponse } from '@/lib/http';
import { RouteError } from '@/lib/routing/here';
import { liveRoute } from '@/lib/routing/live';
import type { LiveRequest } from '@/types/live';

const text = (v: unknown) => (typeof v === 'string' ? v.trim().slice(0, 200) : '');

/** POST /api/traffic  body: LiveRequest → truck routes with the traffic of now. The HERE key stays on the server. */
export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return errorResponse(400, 'Nothing was sent.');
  const [from, to] = [text(body.from), text(body.to)];
  if (!from) return errorResponse(400, 'Type where the truck is now.');
  if (!to) return errorResponse(400, 'Type the pickup location.');
  const t = (body.truck ?? {}) as Record<string, unknown>;
  let wrong = '';
  // Empty = missing. A number that cannot be a truck is refused, not dropped in silence.
  const size = (key: string, name: string, min: number, max: number) => {
    const v = t[key];
    if (v === null || v === undefined) return null;
    if (typeof v === 'number' && v >= min && v <= max) return v;
    wrong ||= `Check the ${name}: it must be between ${min.toLocaleString('en-US')} and ${max.toLocaleString('en-US')}.`;
    return null;
  };
  const truck: LiveRequest['truck'] = {
    heightIn: size('heightIn', 'height in inches', 40, 200), widthIn: size('widthIn', 'width in inches', 40, 200), lengthFt: size('lengthFt', 'length in feet', 8, 150),
    grossLbs: size('grossLbs', 'gross weight', 1000, 200_000), currentLbs: size('currentLbs', 'current weight', 1000, 200_000), axleLbs: size('axleLbs', 'axle weight', 500, 60_000), axles: size('axles', 'number of axles', 2, 12),
  };
  if (truck.currentLbs && truck.grossLbs && truck.currentLbs > truck.grossLbs) wrong ||= 'The current weight cannot be more than the gross weight.';
  if (wrong) return errorResponse(400, wrong);
  try {
    return Response.json(await liveRoute({ from, to, truck, equipment: (text(body.equipment) || null) as LiveRequest['equipment'] }));
  } catch (error) {
    if (error instanceof RouteError) return errorResponse(422, error.message);
    console.error('Live traffic failed:', error instanceof Error ? error.message : 'unknown error');
    return errorResponse(502, 'The route could not be worked out. Try again in a minute.');
  }
}
