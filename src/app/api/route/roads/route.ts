import { errorResponse } from '@/lib/http';
import { fetchIncidents, hereKey } from '@/lib/routing/here';
import { cached } from '@/lib/routing/publicData';
import { fetchStateRoads } from '@/lib/routing/stateRoads';
import type { LatLon, RoadEvent, RoadsResponse } from '@/types/route';

/** POST /api/route/roads  body: {line, states, isRoute} → closures, incidents, roadwork and winter roads near the line */
export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { line?: LatLon[]; states?: string[]; isRoute?: boolean } | null;
  const line = body?.line;
  if (!Array.isArray(line) || line.length < 1 || line.length > 5000 || line.some((p) => !Array.isArray(p) || !Number.isFinite(p[0]) || !Number.isFinite(p[1]))) {
    return errorResponse(400, 'Send the route line.');
  }
  const states = [...new Set((body?.states ?? []).filter((s) => typeof s === 'string').map((s) => s.toUpperCase()))].slice(0, 20);
  const events: RoadEvent[] = [];
  const checked = new Set<string>();
  const failed: string[] = [];
  const mark = `${line.length}:${line[0]}:${line[line.length - 1]}:${body?.isRoute}`;

  const jobs = states.map(async (state) => {
    try {
      const found = await cached(`roads:${state}:${mark}`, 5, async () => {
        // Without a real route there is no line to follow: look around each stop instead.
        if (body?.isRoute) return fetchStateRoads(state, line, 1);
        const each = await Promise.all(line.map((p) => fetchStateRoads(state, [p], 25)));
        return each[0] && { name: each[0].name, events: each.flatMap((e) => e?.events ?? []) };
      });
      if (!found) return;
      checked.add(found.name);
      events.push(...found.events);
    } catch {
      failed.push(`${state} official road data`);
    }
  });
  if (hereKey() && body?.isRoute) {
    jobs.push(
      fetchIncidents(line).then(
        (found) => {
          checked.add('HERE Traffic');
          events.push(...found);
        },
        () => void failed.push('HERE Traffic')
      )
    );
  }
  await Promise.all(jobs);
  const unique = [...new Map(events.map((e) => [e.id, e])).values()];
  return Response.json({ events: unique, checked: [...checked], failed } satisfies RoadsResponse);
}
