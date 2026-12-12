import { errorResponse } from '@/lib/http';
import { weatherAt } from '@/lib/routing/publicData';
import type { PointWeather } from '@/types/route';

/** POST /api/route/weather  body: {points: [{lat, lon, at}]} → weather for each point at the time the truck is there (null = not available) */
export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { points?: { lat: number; lon: number; at: number }[] } | null;
  const points = body?.points;
  if (!Array.isArray(points) || points.length > 30 || points.some((p) => !(Math.abs(p?.lat) <= 90) || !(Math.abs(p?.lon) <= 180) || !Number.isFinite(p?.at))) {
    return errorResponse(400, 'Send up to 30 points with lat, lon and at.');
  }
  const out: (PointWeather | null)[] = new Array(points.length).fill(null);
  let next = 0;
  // Five at a time, to be polite to the free service.
  await Promise.all(
    Array.from({ length: 5 }, async () => {
      while (next < points.length) {
        const i = next++;
        out[i] = await weatherAt(points[i].lat, points[i].lon, points[i].at).catch(() => null);
      }
    })
  );
  return Response.json({ weather: out });
}
