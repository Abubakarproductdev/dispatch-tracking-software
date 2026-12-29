import { errorResponse } from '@/lib/http';
import { hereKey } from '@/lib/routing/here';

/** GET /api/traffic/tile/:z/:x/:y → one map picture from HERE. Goes through the server so the key never reaches the browser. */
export async function GET(request: Request, ctx: RouteContext<'/api/traffic/tile/[z]/[x]/[y]'>) {
  // Only for this app's own pages.
  if (request.headers.get('sec-fetch-site') === 'cross-site') return errorResponse(403, 'Not allowed.');
  const params = await ctx.params;
  const [z, x, y] = [params.z, params.x, params.y].map((v) => (/^\d{1,6}$/.test(v) ? Number(v) : -1));
  if (z < 0 || z > 18 || x < 0 || y < 0 || x >= 2 ** z || y >= 2 ** z) return errorResponse(400, 'No such map picture.');
  const key = hereKey();
  if (!key) return errorResponse(503, 'HERE is not connected.');
  const url = new URL(`https://maps.hereapi.com/v3/base/mc/${z}/${x}/${y}/png8`);
  url.search = new URLSearchParams({ style: 'logistics.day', size: '512', lang: 'en', apiKey: key }).toString();
  const answer = await fetch(url, { signal: AbortSignal.timeout(15_000), cache: 'no-store' }).catch(() => null);
  if (!answer?.ok) return errorResponse(answer?.status === 429 ? 429 : 502, 'The map picture could not be loaded.');
  return new Response(await answer.arrayBuffer(), { headers: { 'Content-Type': answer.headers.get('content-type') ?? 'image/png', 'Cache-Control': 'private, max-age=86400' } });
}
