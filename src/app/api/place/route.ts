import { errorResponse } from '@/lib/http';
import { RouteError, findAddress } from '@/lib/routing/here';

/** GET /api/place?q=Dallas, TX → where it is and its time zone. The HERE key stays on the server. */
export async function GET(request: Request) {
  const q = (new URL(request.url).searchParams.get('q') ?? '').trim().slice(0, 200);
  if (!q) return errorResponse(400, 'Type a place.');
  try {
    return Response.json({ place: await findAddress(q) });
  } catch (error) {
    if (error instanceof RouteError) return errorResponse(422, error.message);
    console.error('Place search failed:', error instanceof Error ? error.message : 'unknown error');
    return errorResponse(502, 'The place could not be looked up. Try again in a minute.');
  }
}
