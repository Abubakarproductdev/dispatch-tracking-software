import { afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { decodeFlex, lineMiles, sampleByTime } from '../routing/geo';
import { readPlace, readRoutes, routeUrl, type HereRoutes } from '../routing/here';
import { icyMilesOf, incidentText, planLoad, usefulRoutes, weatherPlaces, withSurface } from '../routing/plan';
import { LOADING_MINUTES, rankRoutes, tripClock, whyBest } from '../routing/trip';
import { kindOf, sizeOf } from '../routing/trucks';
import { resetBudget } from '../weather/budget';
import type { WaypointView } from '../weather/analyze';
import type { FoundRoute, LatLon, TripRequest, TripRoute } from '@/types/trip';

const MIN = 60_000;
const HOUR = 60 * MIN;
const FULL = { drive: null, duty: null, cycle: null };

// The same encoding HERE sends, to build answers for the tests.
const ABC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
function encode(points: LatLon[]): string {
  const unsigned = (v: number): string => (v > 31 ? ABC[(v % 32) + 32] + unsigned(Math.floor(v / 32)) : ABC[v]);
  const signed = (v: number) => unsigned(v < 0 ? -v * 2 - 1 : v * 2);
  let [a, b] = [0, 0];
  return unsigned(1) + unsigned(5) + points.map(([x, y]) => {
    const [la, lo] = [Math.round(x * 1e5), Math.round(y * 1e5)];
    const text = signed(la - a) + signed(lo - b);
    [a, b] = [la, lo];
    return text;
  }).join('');
}

test('HERE line format: the official example, and our own', () => {
  const points = decodeFlex('BGozinkDq77vZApLwCnfA7aQjL');
  assert.deepEqual(points[0], [52.54482, 13.367221]);
  assert.deepEqual(points[4], [52.544868, 13.365932]);
  const line: LatLon[] = [[32.77666, -96.79584], [33.5, -90], [33.749, -84.388]];
  assert.deepEqual(decodeFlex(encode(line)), line);
  assert.ok(Math.abs(lineMiles(line[0], line[2]) - 720) < 5);
  assert.deepEqual(sampleByTime(line, [0, 60, 120], 3).map((p) => p.at), line);
});

test('the truck’s size goes into the request, in metric', () => {
  const at = Date.UTC(2026, 11, 23, 15);
  const q = routeUrl([[29.6, -95], [33.8, -84.5]], sizeOf('semi'), { departAt: at, alternatives: 6, tolls: true }).searchParams;
  assert.equal(q.get('transportMode'), 'truck');
  assert.deepEqual(['height', 'width', 'grossWeight', 'axleCount', 'trailerCount'].map((k) => q.get(`vehicle[${k}]`)), ['412', '260', '36288', '5', '1']);
  assert.equal(q.get('alternatives'), '6');
  assert.equal(q.get('departureTime'), '2026-12-23T15:00:00Z');
  assert.match(q.get('return')!, /tolls/);
  assert.equal(q.get('apiKey'), null);
  const van = routeUrl([[1, 1], [2, 2], [3, 3]], sizeOf('van'), { departAt: at, alternatives: 6, tolls: false }).searchParams;
  assert.equal(van.get('transportMode'), 'car');
  assert.deepEqual([van.get('vehicle[height]'), van.get('alternatives'), van.getAll('via').length], [null, null, 1]);
  assert.equal(sizeOf('semi', { heightIn: 150, widthIn: null, lengthFt: null, grossLbs: null, axles: null }).heightIn, 150);
  assert.deepEqual([kindOf('reefer'), kindOf('box_truck'), kindOf('sprinter_van')], ['semi', 'box', 'van']);
});

test('an address is only exact when the map found the street number', () => {
  const item = { title: 'x', address: { label: '100 Main St, La Porte, TX 77571, United States' }, position: { lat: 1, lng: 2 }, access: [{ lat: 1.1, lng: 2.1 }], timeZone: { name: 'America/Chicago' }, scoring: { queryScore: 1 } };
  assert.deepEqual(readPlace({ items: [{ ...item, resultType: 'houseNumber' }] }), { label: '100 Main St, La Porte, TX 77571', exact: true, lat: 1.1, lon: 2.1, timeZone: 'America/Chicago' });
  assert.equal(readPlace({ items: [{ ...item, resultType: 'locality' }] })?.exact, false);
  // "st 17, madina town, Smyrna": the city is found, the street is not.
  assert.equal(readPlace({ items: [{ ...item, resultType: 'houseNumber', scoring: { queryScore: 0.6 } }] })?.exact, false);
  assert.equal(readPlace({ items: [{ ...item, scoring: { queryScore: 0.3 } }] }), null);
  // "CA" alone comes back as the middle of Canada, and "Salt Lake City, TX" as Utah.
  assert.equal(readPlace({ items: [{ ...item, resultType: 'administrativeArea' }] }), null);
  assert.equal(readPlace({ items: [{ ...item, resultType: 'locality', scoring: { queryScore: 0.86 } }] })?.unsure, true);
  assert.equal(readPlace({ items: [] }), null);
});

const usdFare = (id: string, value: number) => ({ id, price: { type: 'value', currency: 'USD', value } });
const answer = (over: object = {}): HereRoutes => ({
  routes: [{
    id: 'r1', routeLabels: [{ name: { value: 'I-10' } }, { name: { value: 'I-85' } }],
    sections: [{
      polyline: encode([[30, -95], [30, -93], [30, -91]]), summary: { duration: 7200, length: 241_402, baseDuration: 6000 },
      spans: [{ offset: 0, duration: 3600, length: 120_000, stateCode: 'TX', routeNumbers: [{ value: 'I-10' }], incidents: [0] }, { offset: 1, duration: 3600, length: 121_402, stateCode: 'LA', routeNumbers: [{ value: 'I-10' }], notices: [0], incidents: [0] }],
      incidents: [{ type: 'accident', criticality: 'major', description: 'Two lanes blocked' }], ...over,
    }],
  }],
});

test('a route answer: miles, traffic delay, tolls and limits', () => {
  const [r] = readRoutes(answer({
    tolls: [{ fares: [usdFare('a', 10), usdFare('b', 14)] }, { fares: [usdFare('a', 10), usdFare('b', 14)] }, { fares: [usdFare('c', 5), { id: 'd', price: { currency: 'USD', value: 90 }, pass: { travels: 20 } }] }],
    notices: [{ title: 'Violated vehicle restriction.', code: 'violatedVehicleRestriction', severity: 'critical', details: [{ maxHeight: 381 }] }],
  }));
  assert.equal(r.name, 'I-10 and I-85');
  assert.deepEqual([r.miles, r.driveMinutes, r.delayMinutes], [150, 120, 20]);
  // Fare a and b are counted once, tag or cash. The 20-trip pass is not this trip's price.
  assert.deepEqual([r.tollLow, r.tollHigh], [15, 19]);
  assert.deepEqual(r.limits, ['Height limit 12 ft 6 in on I-10, LA']);
  assert.equal(r.incidents.length, 1);
  assert.deepEqual(r.minutes, [0, 60, 120]);
});

test('a road closed to trucks says where it is', () => {
  const [r] = readRoutes(answer({
    spans: [{ offset: 0, duration: 60, length: 300, stateCode: 'TN', notices: [0] }, { offset: 1, duration: 60, length: 500, stateCode: 'TN', names: [{ value: 'Terminal Dr' }], notices: [0] }, { offset: 1, duration: 7000, length: 200_000, stateCode: 'TN' }],
    notices: [{ title: 'Violated vehicle restriction.', code: 'violatedVehicleRestriction', severity: 'critical', details: [{ type: 'violatedTransportMode' }] }],
  }));
  assert.deepEqual(r.limits, ['No trucks on Terminal Dr, TN, in the first 0.5 miles']);
});

test('tolls: none is zero, a missing price is unknown', () => {
  assert.equal(readRoutes(answer())[0].tollHigh, 0);
  assert.equal(readRoutes(answer({ tolls: [{ fares: [] }] }))[0].tollHigh, null);
  assert.equal(readRoutes(answer({ notices: [{ code: 'tollsDataUnavailable', severity: 'info' }] }))[0].tollHigh, null);
  assert.equal(readRoutes(answer(), false)[0].tollHigh, null);
});

test('the clock: drive to the pickup, wait, load, drive, sleep', () => {
  // 5 h to the pickup, 1 h early, 2 h loading, then 4 h more.
  const c = tripClock({ leaveAt: 0, emptyMinutes: 300, openAt: 6 * HOUR, left: FULL, legMinutes: [240] });
  assert.deepEqual([c.pickupArriveAt, c.loadedAt, c.arriveAt], [5 * HOUR, 8 * HOUR, 12 * HOUR]);
  assert.deepEqual(c.parts.map((p) => p.kind), ['drive', 'wait', 'work', 'drive']);
  assert.deepEqual([c.at(0), c.at(60)], [8 * HOUR, 9 * HOUR]);
  // The hours used to reach the pickup count: 5 + 8 h is over 11, so there is a 10 h sleep.
  assert.equal(tripClock({ leaveAt: 0, emptyMinutes: 300, openAt: null, left: FULL, legMinutes: [480] }).arriveAt, (5 + LOADING_MINUTES / 60 + 8 + 10) * HOUR);
  // Waiting 10 h or more at the pickup is that sleep.
  const long = tripClock({ leaveAt: 0, emptyMinutes: 300, openAt: 20 * HOUR, left: FULL, legMinutes: [480] });
  assert.equal(long.arriveAt, (20 + 2 + 8) * HOUR);
  assert.equal(long.at(60), 23 * HOUR);
  // 2 h left: half an hour of break (9 h were driven), 2 h of driving, 10 h of sleep, 1 h more.
  assert.equal(tripClock({ leaveAt: 0, emptyMinutes: 180, openAt: null, left: { ...FULL, drive: 2 }, legMinutes: [] }).pickupArriveAt, 13.5 * HOUR);
});

const found = (id: string, over: Partial<TripRoute> = {}, level: 'red' | 'green' = 'green', miles = 800): FoundRoute => ({
  id, name: id, miles, weather: { level } as FoundRoute['weather'],
  facts: { driveMinutes: 800, delayMinutes: 0, tollLow: 0, tollHigh: 0, arriveAt: 0, spare: 60, icyMiles: 0, limits: [], trouble: [], tags: [], cost: 1900, parts: [], line: [], ...over },
});

test('the best way: allowed, then safe, then on time, then the lowest cost', () => {
  const first = (...list: FoundRoute[]) => rankRoutes(list, 2.34)[0].id;
  assert.equal(first(found('a', { cost: 1800, limits: ['Low bridge'] }), found('b', { cost: 2500 })), 'b');
  assert.equal(first(found('a', { cost: 1800 }, 'red'), found('b', { cost: 2500 })), 'b');
  assert.equal(first(found('a', { cost: 1800, spare: -5 }), found('b', { cost: 2500 })), 'b');
  assert.equal(first(found('a', { cost: 1800, spare: 9 }, 'red'), found('b', { cost: 2500, spare: -5 })), 'b');
  assert.equal(first(found('a', { cost: 1950 }), found('b')), 'b');
  // 100 icy miles weigh more than a little money.
  assert.equal(first(found('a', { cost: 1850, icyMiles: 100 }), found('b')), 'b');
});

test('the reasons are true comparisons with the other ways', () => {
  const ranked = rankRoutes([found('I-10', { driveMinutes: 780, tollHigh: 0, cost: 1870 }), found('I-20', { driveMinutes: 840, tollHigh: 42, icyMiles: 60, delayMinutes: 25, cost: 2010 })], 2.34);
  assert.deepEqual(ranked[0].facts.tags, ['Fastest', 'No tolls', 'Least traffic', 'Least ice and snow']);
  const why = whyBest(ranked).join(' | ');
  assert.match(why, /No ice or snow expected\. I-20 has about 60 miles/);
  assert.match(why, /Fastest, by 1 h/);
  assert.match(why, /No tolls\. Another way costs up to \$42/);
  const slower = whyBest(rankRoutes([found('a', { driveMinutes: 820, cost: 1800 }), found('b', { cost: 1900, tollHigh: null })], 2.34)).join(' | ');
  assert.match(slower, /20 min slower than the fastest way/);
  assert.doesNotMatch(slower, /tolls\. Another/);
  assert.equal(whyBest([found('a')]).length, 1);
  // A way the truck may not drive is left out of the comparison.
  const three = rankRoutes([found('ok', { delayMinutes: 12, cost: 1800 }), found('jam', { delayMinutes: 54 }), found('low bridge', { limits: ['Low'], delayMinutes: 2, driveMinutes: 100 })], 2.34);
  assert.deepEqual(three.map((r) => r.id), ['ok', 'jam', 'low bridge']);
  assert.deepEqual([three[0].facts.tags, three[2].facts.tags], [['Least traffic'], []]);
  assert.match(whyBest(three)[0], /Allowed for this truck\. 1 other way is not/);
  assert.match(whyBest(three).join(), /12 min of delay, not 54 min/);
});

test('near-copies and long detours are left out; weather places are shared', () => {
  const [r] = readRoutes(answer());
  assert.deepEqual(usefulRoutes([r, { ...r, id: 'copy' }, { ...r, id: 'far', name: 'US-90', driveMinutes: 400 }]).map((x) => x.id), ['r1']);
  const line = (lat: number) => ({ points: Array.from({ length: 101 }, (_, i): LatLon => [lat, -100 + i / 10]), minutes: Array.from({ length: 101 }, (_, i) => i * 8), driveMinutes: 800 });
  const { path, perRoute } = weatherPlaces([line(35), line(35), line(38)], (_, m) => m * MIN);
  assert.ok(path.length <= 24);
  assert.deepEqual(perRoute[0], perRoute[1]);
  assert.equal(perRoute[2].at(-1)!.minute, 800);
});

const view = (risks: { level: 'red' | 'amber'; kind: string; label: string }[] = [], known = true) => ({ level: risks[0]?.level ?? 'green', risks, point: { waypoint: { name: 'Tulsa, OK' } }, at: { xweather: known ? {} : null } }) as unknown as WaypointView;

test('ice: the road-surface forecast replaces the guess, and miles are counted', () => {
  const guess = view([{ level: 'amber', kind: 'black_ice', label: 'Black ice possible' }]);
  assert.deepEqual([withSurface(guess, 'DRY').level, withSurface(guess, null).level], ['green', 'amber']);
  assert.equal(withSurface(view(), 'ICE').level, 'red');
  assert.equal(withSurface(view(), 'SNOW').risks[0].label, 'Snow on the road');
  const ice = withSurface(view(), 'ICE');
  // The middle place stands for half the way.
  assert.equal(icyMilesOf([view(), ice, view()], [0, 60, 120], 200), 100);
  assert.equal(icyMilesOf([ice, ice], [0, 60], 200), 200);
  assert.equal(icyMilesOf([view([], false)], [0], 200), null);
});

test('road trouble only counts when it is big and still there', () => {
  const x = { type: 'construction', major: true, text: 'Night work', where: 'I-10, TX', minute: 0, from: null, until: 2 * HOUR };
  assert.deepEqual(incidentText(x, HOUR), { level: 'amber', text: 'Road work on I-10, TX: Night work' });
  assert.equal(incidentText(x, 3 * HOUR), null);
  assert.equal(incidentText({ ...x, major: false }, HOUR), null);
  assert.equal(incidentText({ ...x, type: 'roadClosure' }, HOUR)?.level, 'red');
});

// ---------------------------------------------------------------------------
// The whole way through, with made-up service answers
// ---------------------------------------------------------------------------

const realFetch = globalThis.fetch;
const env = { ...process.env };
afterEach(() => {
  globalThis.fetch = realFetch;
  process.env = { ...env };
});

test('a whole check: pickup too late is seen, and the icy way is not picked', async () => {
  resetBudget();
  process.env.HERE_API_KEY = 'test-key';
  process.env.xWeather_api = 'id_secret';
  const now = Date.UTC(2026, 11, 23, 12);
  const asked: string[] = [];
  const spots: Record<string, [number, number]> = { katy: [29.78, -95.82], porte: [29.66, -95.02], smyrna: [33.88, -84.51] };
  const way = (id: string, label: string, mid: LatLon, seconds: number) => ({
    id, routeLabels: [{ name: { value: label } }],
    sections: [{ polyline: encode([[29.66, -95.02], mid, [33.88, -84.51]]), summary: { duration: seconds, length: 1_280_000, baseDuration: seconds }, spans: [{ offset: 0, duration: seconds, length: 1_280_000 }] }],
  });
  globalThis.fetch = (async (input: string | URL | Request) => {
    const url = new URL(String(input instanceof Request ? input.url : input));
    asked.push(url.hostname + url.pathname);
    if (url.hostname.startsWith('geocode')) {
      const key = Object.keys(spots).find((k) => url.searchParams.get('q')!.toLowerCase().includes(k))!;
      return Response.json({ items: [{ resultType: 'houseNumber', address: { label: key }, position: { lat: spots[key][0], lng: spots[key][1] }, timeZone: { name: 'America/Chicago' }, scoring: { queryScore: 1 } }] });
    }
    if (url.hostname.startsWith('router')) {
      return url.searchParams.get('alternatives')
        ? Response.json({ routes: [way('north', 'I-20', [36.5, -90], 43_000), way('south', 'I-10', [30.5, -90], 45_000)] })
        : Response.json({ routes: [{ id: 'e', sections: [{ polyline: encode([[29.78, -95.82], [29.66, -95.02]]), summary: { duration: 4 * 3600, length: 80_000 }, spans: [] }] }] });
    }
    const points = url.searchParams.get('p')!.split(';').map((p) => p.split(',').map(Number));
    const hour = (h: number) => new Date(now + h * HOUR).toISOString();
    const north = (p: number[]) => p[0] > 34.5;
    const list = points.map((p) => {
      if (url.pathname.includes('roadweather')) return { success: true, response: [{ periods: Array.from({ length: 24 }, (_, h) => ({ dateTimeISO: hour(h), roadSurface: { condition: north(p) ? 'ICE' : 'DRY' } })) }] };
      if (url.pathname.includes('alerts')) return { success: true, response: [] };
      return { success: true, response: [{ place: { name: 'town', state: 'xx' }, profile: { tz: 'America/Chicago', elevFT: 100 }, periods: Array.from({ length: 72 }, (_, h) => ({ dateTimeISO: hour(h), timestamp: (now + h * HOUR) / 1000, tempF: north(p) ? 25 : 55, windSpeedMPH: 5, windGustMPH: 8, visibilityMI: 10, weatherPrimary: 'Clear', weatherPrimaryCoded: '::CL' })) }] };
    });
    return Response.json({ success: true, response: list.map((x) => ({ properties: x })) });
  }) as typeof fetch;

  const stop = (address: string, city: string, dueAt: number | null) => ({ address, city, state: 'TX', zip: '', openAt: dueAt, dueAt });
  const input: TripRequest = {
    key: 'k', kind: 'semi', size: { heightIn: null, widthIn: null, lengthFt: null, grossLbs: null, axles: null }, from: '1 Main St, Katy, TX',
    stops: [stop('2 Dock Rd', 'La Porte', now + 3 * HOUR), stop('3 Oak St', 'Smyrna', now + 60 * HOUR)], driveHoursLeft: null, leaveAt: null, costPerMile: null, hazmat: false, by: 'Abu',
  };
  const { trip, routes } = await planLoad(input, now);
  assert.equal(trip.emptyMinutes, 240);
  assert.equal(trip.pickupSpare, -60);
  assert.deepEqual(routes.map((r) => r.name), ['I-10', 'I-20']);
  assert.ok(routes[1].facts.icyMiles! > 50, String(routes[1].facts.icyMiles));
  assert.equal(routes[0].facts.icyMiles, 0);
  assert.ok(routes[1].facts.trouble.some((t) => t.level === 'red' && t.text.startsWith('Ice on the road')));
  assert.match(trip.why.join(' '), /No dangerous weather/);
  assert.ok(routes[0].facts.spare! > 0);
  assert.ok(asked.some((a) => a.includes('roadweather/conditions')));
  assert.doesNotMatch(JSON.stringify({ trip, routes }), /test-key|secret/);
});
