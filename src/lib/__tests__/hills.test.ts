import { afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { decodeFlex, decodeFlex3 } from '../routing/geo';
import { nameHills, readRoutes, routeUrl } from '../routing/here';
import { climbs, hillPlace, hillText, readHills, worstDown } from '../routing/hills';
import { chainRules, roadPages } from '../routing/roadRules';
import { TRUCKS } from '../routing/trucks';
import type { LatLon } from '@/types/trip';

/** A road due north, one point every 0.1 mile, from pieces of [miles, grade in percent]. */
function road(pieces: [number, number][], startFt = 5000): { points: LatLon[]; meters: number[]; miles: number } {
  const heights = [startFt];
  for (const [miles, grade] of pieces) for (let i = 0; i < Math.round(miles * 10); i++) heights.push(heights.at(-1)! + 528 * (grade / 100));
  const points = heights.map((_, i): LatLon => [39 + (i * 0.1) / 69.094, -105]);
  return { points, meters: heights.map((f) => f / 3.28084), miles: (heights.length - 1) / 10 };
}
const read = (pieces: [number, number][]) => { const r = road(pieces); return readHills(r.points, r.meters, r.miles, () => 'I-70, CO')!; };

test('a known grade comes out with its length, grade and drop', () => {
  const h = read([[5, 0], [5, -6], [5, 0]]);
  assert.equal(h.steep.length, 1);
  const [hill] = h.steep;
  assert.ok(hill.down && hill.hard);
  assert.ok(Math.abs(hill.from - 5) <= 0.2 && Math.abs(hill.miles - 5) <= 0.3, JSON.stringify(hill));
  assert.ok(Math.abs(hill.grade - 6) <= 0.2 && hill.steepest <= 6.05);
  assert.ok(Math.abs(h.down - 1584) <= 5 && h.up === 0);
  assert.match(hillText(hill), /miles down at 5\.\d%.*drops 1,5\d0 ft|miles down at 6%.*drops 1,5\d0 ft/);
  assert.equal(worstDown(h), hill);
});

test('what counts as steep: 4% for a mile or 6% for half a mile, and nothing less', () => {
  assert.equal(read([[3, 0], [3, 3.5], [3, 0]]).steep.length, 0);
  assert.equal(read([[3, 0], [0.4, 5], [3, 0]]).steep.length, 0);
  assert.equal(read([[3, 0], [0.8, 8], [3, 0]]).steep.length, 1);
  const up = read([[3, 0], [2, 7], [3, 0]]).steep[0];
  assert.deepEqual([up.down, up.hard], [false, false]);
  // A short flat bit does not end a hill, a climb after a drop is a new one.
  assert.equal(read([[2, 0], [2, -6], [0.3, 0], [2, -6], [2, 0]]).steep.length, 1);
  assert.deepEqual(read([[2, 0], [2, -6], [2, 6], [2, 0]]).steep.map((x) => x.down), [true, false]);
});

test('one wrong height cannot make a hill, and small waves are not climbs', () => {
  const r = road([[10, 0]]);
  r.meters[50] += 9;
  assert.equal(readHills(r.points, r.meters, r.miles, () => '')!.steep.length, 0);
  assert.deepEqual(climbs([100, 110, 95, 108, 100]), { up: 0, down: 0 });
  assert.deepEqual(climbs([0, 500, 200, 900]), { up: 1200, down: 300 });
});

test('no heights means unknown, never flat', () => {
  const r = road([[5, -6]]);
  assert.equal(readHills(r.points, null, r.miles, () => ''), null);
  assert.equal(readHills(r.points, r.meters.slice(1), r.miles, () => ''), null);
});

/** Encodes points with heights the way HERE does (precision 5, elevation, heights in whole meters). */
function encode3(points: LatLon[], meters: number[]): string {
  const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  const un = (v: number): string => (v > 31 ? A[(v % 32) + 32] + un(Math.floor(v / 32)) : A[v]);
  const si = (v: number) => un(v < 0 ? -v * 2 - 1 : v * 2);
  let last = [0, 0, 0];
  return un(1) + un(5 + (3 << 4)) + points.map((p, i) => {
    const now = [Math.round(p[0] * 1e5), Math.round(p[1] * 1e5), Math.round(meters[i])];
    const text = now.map((n, k) => si(n - last[k])).join('');
    last = now;
    return text;
  }).join('');
}

const mountain = () => {
  const r = road([[5, 0], [5, -6], [5, 0]]);
  return { routes: [{ id: 'r', routeLabels: [{ name: { value: 'I-70' } }], sections: [{ polyline: encode3(r.points, r.meters), summary: { duration: 900, length: Math.round(r.miles * 1609.344) }, spans: [
    { offset: 0, duration: 450, length: 12_000, stateCode: 'CO', countryCode: 'USA', routeNumbers: [{ value: 'US-40' }, { value: 'I-70' }] },
    { offset: 90, duration: 450, length: 12_000, stateCode: 'UT', countryCode: 'USA', routeNumbers: [{ value: 'I-70' }] },
  ] }] }] };
};

test('HERE’s answer: heights are read, the hill gets its road, the states are in order', () => {
  // HERE's own example line, with heights.
  assert.deepEqual(decodeFlex3('BlBoz5xJ67i1BU1B7PUzIhaUxL7YU').meters, [10, 20, 30, 40].slice(0, 4));
  assert.equal(decodeFlex('BlBoz5xJ67i1BU1B7PUzIhaUxL7YU').length, 4);
  assert.match(routeUrl([[39, -105], [40, -105]], TRUCKS.semi, { departAt: 0, alternatives: 0, tolls: false }).searchParams.get('return')!, /elevation/);
  const [r] = readRoutes(mountain());
  assert.deepEqual(r.states, ['CO', 'UT']);
  assert.equal(r.hills?.steep.length, 1);
  assert.equal(r.hills?.steep[0].where, 'I-70, CO');
});

const realFetch = globalThis.fetch;
const realKey = process.env.HERE_API_KEY;
afterEach(() => {
  globalThis.fetch = realFetch;
  if (realKey === undefined) delete process.env.HERE_API_KEY;
  else process.env.HERE_API_KEY = realKey;
});

test('hills get the nearest town, and a failed search does not break the route', async () => {
  process.env.HERE_API_KEY = 'test-key';
  globalThis.fetch = (async () => new Response('{}', { status: 429 })) as typeof fetch;
  const [bad] = readRoutes(mountain());
  await nameHills([bad]);
  assert.equal(bad.hills!.steep[0].near, '');
  globalThis.fetch = (async () => Response.json({ items: [{ address: { city: 'Vail', stateCode: 'CO' } }] })) as typeof fetch;
  const [good] = readRoutes(mountain());
  await nameHills([good]);
  assert.equal(good.hills!.steep[0].near, 'Vail, CO');
  assert.equal(hillPlace(good.hills!.steep[0]), 'I-70 near Vail, CO');
  assert.equal(hillPlace({ where: 'I-80, NV', near: 'Truckee, CA' }), 'I-80, NV, near Truckee, CA');
});

test('chain rules in the cold months only, and a road page for each of the 48 states', () => {
  const [winter, summer] = [Date.UTC(2026, 11, 30), Date.UTC(2027, 6, 1)];
  assert.deepEqual(chainRules(['NE', 'CO', 'UT'], winter).map((c) => c.state), ['CO', 'UT']);
  assert.equal(chainRules(['CO'], summer).length, 0);
  const all = 'AL AZ AR CA CO CT DE FL GA ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY'.split(' ');
  assert.deepEqual([all.length, roadPages(all).length], [48, 48]);
  assert.ok(roadPages(all).every((p) => p.href.startsWith('https://')));
});
