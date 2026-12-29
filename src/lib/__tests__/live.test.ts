import { afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { POST } from '@/app/api/traffic/route';
import { decodeFlex, encodeFlex, milesToLine } from '../routing/geo';
import { readRoutes, routeUrl, type HereRoutes } from '../routing/here';
import { besideRoute, cutLine, liveRoute, missingFacts, readTraffic, routeTruck, trafficPieces, viewRoute } from '../routing/live';
import { resetBudget } from '../weather/budget';
import type { LiveTruck } from '@/types/live';
import type { LatLon } from '@/types/trip';

const HOUR = 3_600_000;
const NOW = Date.UTC(2026, 11, 29, 13);
const NOTHING: LiveTruck = { heightIn: null, widthIn: null, lengthFt: null, grossLbs: null, currentLbs: null, axleLbs: null, axles: null };
const LINE: LatLon[] = [[37.74, -121.43], [37.74, -121.6], [37.7, -122], [37.78, -122.42]];

const answer = (over: object = {}): HereRoutes => ({
  routes: [{
    id: 'r1', routeLabels: [{ name: { value: 'I-580' } }],
    sections: [{
      polyline: encodeFlex(LINE), summary: { duration: 4800, length: 101_742, baseDuration: 3600 },
      spans: [
        { offset: 0, duration: 1000, length: 15_000, stateCode: 'CA', routeNumbers: [{ value: 'I-205' }], dynamicSpeedInfo: { trafficSpeed: 25, baseSpeed: 25 } },
        { offset: 1, duration: 2000, length: 36_742, stateCode: 'CA', routeNumbers: [{ value: 'I-580' }], incidents: [0], dynamicSpeedInfo: { trafficSpeed: 15, baseSpeed: 25 } },
        { offset: 2, duration: 1800, length: 50_000, stateCode: 'CA', routeNumbers: [{ value: 'I-80' }], dynamicSpeedInfo: { trafficSpeed: 5, baseSpeed: 25 } },
      ],
      incidents: [{ id: 'here:traffic:incident:1', type: 'accident', criticality: 'major', description: 'Two lanes blocked', validUntil: '2026-12-29T16:00:00Z' }], ...over,
    }],
  }],
});

test('only known truck facts are sent, the rest is named as missing', () => {
  const opts = { departAt: NOW, alternatives: 3, tolls: true, live: true };
  const bare = routeUrl([LINE[0], LINE[3]], routeTruck(NOTHING, null), opts).searchParams;
  assert.equal(bare.get('transportMode'), 'truck');
  assert.deepEqual([...bare.keys()].filter((k) => k.startsWith('vehicle')), []);
  assert.match(bare.get('spans')!, /dynamicSpeedInfo/);
  assert.equal(missingFacts(NOTHING).length, 7);
  const truck = { ...NOTHING, heightIn: 162, grossLbs: 80_000, currentLbs: 34_000, axleLbs: 12_000, axles: 5 };
  const q = routeUrl([LINE[0], LINE[3]], routeTruck(truck, 'reefer'), opts).searchParams;
  assert.deepEqual(['height', 'grossWeight', 'currentWeight', 'weightPerAxle', 'axleCount', 'trailerCount'].map((k) => q.get(`vehicle[${k}]`)), ['412', '36288', '15423', '5444', '5', '1']);
  assert.deepEqual(missingFacts(truck), ['width', 'length']);
});

test('traffic: delay, slow miles, and a line cut where the traffic changes', () => {
  const [raw] = readRoutes(answer());
  const r = viewRoute(raw, NOW);
  assert.deepEqual([r.driveMinutes, r.delayMinutes, r.traffic], [80, 20, 'heavy']);
  assert.deepEqual([r.slowMiles, r.jamMiles], [22.8, 31.1]);
  assert.deepEqual(r.pieces.map((p) => p.level), ['free', 'slow', 'jam']);
  // The pieces touch each other, so the map shows no gaps.
  assert.deepEqual(r.pieces[0].line.at(-1), r.pieces[1].line[0]);
  assert.equal(r.arriveAt, NOW + 80 * 60_000);
  assert.deepEqual(r.incidents.map((i) => [i.title, i.where, i.major]), [['Crash', 'I-580, CA', true]]);
  assert.ok(Math.abs(r.incidents[0].milesAhead - 10) <= 2);
  assert.equal(viewRoute(raw, NOW + 4 * HOUR).incidents.length, 0);
  assert.equal(trafficPieces({ points: LINE, speeds: [] }).length, 1);
});

test('a long drive counts the legal break and sleep in the arrival', () => {
  const [raw] = readRoutes(answer());
  const r = viewRoute({ ...raw, driveMinutes: 13 * 60 }, NOW);
  assert.equal(r.restMinutes, 630);
  assert.equal(r.arriveAt, NOW + 23.5 * HOUR);
});

test('a toll booth without a price is unknown, never "no tolls"', () => {
  assert.equal(readRoutes(answer({ notices: [{ code: 'tollTransponder', severity: 'info' }] }))[0].tollHigh, null);
  const fares = [{ fares: [{ id: 'a', price: { currency: 'USD', value: 30.5 } }] }];
  assert.equal(readRoutes(answer({ notices: [{ code: 'tollTransponder', severity: 'info' }], tolls: fares }))[0].tollHigh, 30.5);
});

const reported = (id: string, at: LatLon, over: object = {}) => ({
  location: { shape: { links: [{ points: [{ lat: at[0], lng: at[1] }] }] } },
  incidentDetails: { hrn: id, type: 'roadClosure', roadClosed: true, criticality: 'critical', startTime: '2026-12-01T00:00:00Z', endTime: '2027-01-01T00:00:00Z', description: { value: 'Ramp closed' }, ...over },
});

test('closed roads beside the route: near, open now, and not twice', () => {
  const [raw] = readRoutes(answer());
  const spot: LatLon = [37.74, -121.5];
  const found = readTraffic({ results: [
    reported('a', spot), reported('b', spot),
    reported('far', [37.8, -121.5]),
    reported('over', spot, { endTime: '2026-12-29T12:00:00Z', description: { value: 'Over' } }),
    reported('later', spot, { startTime: '2026-12-30T12:00:00Z', description: { value: 'Later' } }),
    reported('small', spot, { type: 'construction', roadClosed: false, criticality: 'minor', description: { value: 'Small' } }),
    reported('here:traffic:incident:1', spot, { description: { value: 'Already on the route' } }),
  ] }, NOW);
  const near = besideRoute(found, raw);
  assert.deepEqual(near.map((i) => [i.title, i.text, i.closed]), [['Road closed', 'Ramp closed', true]]);
  assert.ok(near[0].milesAhead >= 2 && near[0].milesAhead <= 6);
});

test('map maths: encoding both ways, distance to a line, cutting long lines', () => {
  assert.deepEqual(decodeFlex(encodeFlex(LINE)), LINE);
  const d = milesToLine([37.75, -121.5], LINE);
  assert.ok(Math.abs(d.miles - 0.69) < 0.02 && d.index === 0);
  const long = Array.from({ length: 100 }, (_, i): LatLon => [35, -100 + i / 5]);
  const parts = cutLine(long, 250);
  assert.ok(parts.length >= 4);
  assert.deepEqual(parts[1][0], parts[0].at(-1));
});

// ---------------------------------------------------------------------------
// Made-up service answers
// ---------------------------------------------------------------------------

const realFetch = globalThis.fetch;
const realKey = process.env.HERE_API_KEY;
afterEach(() => {
  globalThis.fetch = realFetch;
  if (realKey === undefined) delete process.env.HERE_API_KEY;
  else process.env.HERE_API_KEY = realKey;
  resetBudget();
});
const fake = (reply: (url: URL) => Response) => {
  process.env.HERE_API_KEY = 'test-key';
  globalThis.fetch = (async (input: string | URL | Request) => reply(new URL(String(input instanceof Request ? input.url : input)))) as typeof fetch;
};
const spot = (q: string) => (/tracy/i.test(q) ? LINE[0] : LINE[3]);
const works = (traffic: () => Response) => (url: URL) =>
  url.hostname.startsWith('geocode') ? Response.json({ items: [{ resultType: 'locality', address: { label: url.searchParams.get('q') }, position: { lat: spot(url.searchParams.get('q')!)[0], lng: spot(url.searchParams.get('q')!)[1] }, timeZone: { name: 'America/Los_Angeles' }, scoring: { queryScore: 1 } }] })
    : url.hostname.startsWith('router') ? Response.json(answer()) : traffic();
const ask = (body: unknown) => POST(new Request('http://localhost/api/traffic', { method: 'POST', body: JSON.stringify(body) }));

test('a whole check, and one where only the closed-road service is down', async () => {
  fake(works(() => Response.json({ results: [reported('a', [37.74, -121.5])] })));
  const input = { from: 'Tracy, CA', to: 'San Francisco, CA', truck: NOTHING, equipment: null };
  const good = await liveRoute(input, NOW);
  assert.equal(good.routes[0].near?.length, 1);
  assert.doesNotMatch(JSON.stringify(good), /test-key/);
  resetBudget();
  fake(works(() => new Response('down', { status: 500 })));
  const partly = await liveRoute(input, NOW);
  assert.equal(partly.routes[0].near, null);
  assert.match(partly.notes.join(), /could not be checked/);
});

test('clear answers for missing places, wrong sizes, unknown places and limits', async () => {
  const message = async (body: unknown) => {
    const r = await ask(body);
    return [r.status, ((await r.json()) as { error: string }).error] as const;
  };
  fake(works(() => Response.json({ results: [] })));
  assert.match((await message({ to: 'x' }))[1], /where the truck is/);
  assert.match((await message({ from: 'x' }))[1], /pickup/);
  assert.match((await message({ from: 'Tracy', to: 'SF', truck: { heightIn: 900 } }))[1], /height in inches/);
  assert.match((await message({ from: 'Tracy', to: 'SF', truck: { grossLbs: 30_000, currentLbs: 40_000 } }))[1], /current weight/);
  assert.deepEqual(await message({ from: 'Tracy', to: 'Tracy, CA' }), [422, 'The truck is already at the pickup.']);
  fake(() => Response.json({ items: [] }));
  assert.match((await message({ from: 'Nowhereville', to: 'SF' }))[1], /was not found/);
  fake(() => new Response('{}', { status: 429 }));
  assert.match((await message({ from: 'Fresno', to: 'Reno' }))[1], /limit/);
  fake(() => new Response('{}', { status: 401 }));
  assert.match((await message({ from: 'Boise', to: 'Salem' }))[1], /did not accept the key/);
  fake((url) => (url.hostname.startsWith('router') ? Response.json({ routes: [] }) : works(() => Response.json({}))(url)));
  assert.match((await message({ from: 'Tracy, NV', to: 'Elko' }))[1], /No road was found/);
});
