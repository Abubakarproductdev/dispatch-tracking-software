import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addStop, agreeRate, moveTo, removeStop, setMiles, setPostedRate, setStop, tick, type LoadEdit } from '../loadEdit';
import { emptyLoad, loadName, milesOf, normalizeMc, placesChanged, placesKey, routeOf, routeSummary, stopTime, withLoadDefaults } from '../loads';
import type { LoadFields } from '@/types/loadRecord';

const run = (l: LoadFields, ...edits: LoadEdit[]) => edits.reduce((x, e) => ({ ...x, ...e(x) }), l);
const AT = '2026-12-31T10:00:00Z';

test('MC numbers match however they are typed', () => {
  assert.equal(normalizeMc('MC-0123456'), '123456');
  assert.equal(normalizeMc('mc 123456'), '123456');
});

test('a new load knows nothing, and says so', () => {
  const l = emptyLoad();
  assert.deepEqual({ ...milesOf(l) }, { empty: null, loaded: null, total: null, known: 0, source: '' });
  assert.equal(l.call.loadBasics.equipmentRequired, null);
  assert.equal(routeSummary(l.call), 'Unknown → Unknown');
  assert.equal(loadName(l), 'No number');
  assert.equal(stopTime(l.call.stops[0]), '');
});

test('an old load gets the new parts, keeps its own, and loses only the example town', () => {
  const old = JSON.parse(JSON.stringify(emptyLoad())) as LoadFields;
  delete (old as Partial<LoadFields>).flow;
  delete (old as Partial<LoadFields>).checks;
  old.call.miles.currentTruckLocation = 'Dallas, TX';
  old.call.rate.brokerBaseRate = 1800;
  const l = withLoadDefaults(old);
  assert.equal(l.call.rate.brokerBaseRate, 1800);
  assert.equal(l.call.miles.currentTruckLocation, '');
  assert.deepEqual([l.checks, l.flow!.tolls, l.flow!.driver.answer], [{}, null, null]);
  // On a new load the same town was really typed.
  l.call.miles.currentTruckLocation = 'Dallas, TX';
  assert.equal(withLoadDefaults(l).call.miles.currentTruckLocation, 'Dallas, TX');
});

test('stops: pickups stay first, and a new address forgets the time zone', () => {
  let l = run(emptyLoad(), addStop('pickup'), addStop('delivery'));
  assert.deepEqual(l.call.stops.map((s) => s.type), ['pickup', 'pickup', 'delivery', 'delivery']);
  const id = l.call.stops[1].id;
  l = run(l, setStop(id, { timeZone: 'America/Chicago', city: 'Joliet' }), setStop(id, { date: '2027-01-02', streetAddress: '5 Dock Rd', zip: '60431' }));
  assert.equal(l.call.stops[1].timeZone, 'America/Chicago');
  assert.equal(run(l, setStop(id, { city: 'Reno' })).call.stops[1].timeZone, '');
  assert.equal(run(l, removeStop(id)).call.stops.length, 3);
});

test('miles of the map stop counting when a place changes, typed miles do not', () => {
  const l = emptyLoad();
  l.call.miles = { ...l.call.miles, deadheadToPickup: 40, loadedMiles: 900, mileageSource: 'Route map', mileageCheckedAt: AT };
  l.plan = { routes: [{ id: 'a', facts: {} }], chosenRouteId: 'a', trip: { key: '', from: '', kind: 'semi', driveHoursLeft: null } } as unknown as LoadFields['plan'];
  l.flow!.routeKey = placesKey(l);
  assert.equal(milesOf(l).total, 940);
  assert.ok(routeOf(l));
  // A street in the same town keeps the miles, but the clock has to be worked out again.
  const base = run(l, setStop(l.call.stops[0].id, { city: 'Nashville', state: 'TN' }), setStop(l.call.stops[1].id, { city: 'Dallas', state: 'TX' }));
  base.flow!.routeKey = placesKey(base);
  const street = run(base, setStop(base.call.stops[1].id, { streetAddress: '2200 Commerce St', zip: '75201' }));
  assert.equal(milesOf(street).total, 940);
  assert.match(milesOf(street).source, /before the address changed/);
  assert.equal(routeOf(street)!.timed, false);
  assert.equal(milesOf(run(base, setStop(base.call.stops[1].id, { city: 'Plano' }))).total, null);
  const moved = run(l, setStop(l.call.stops[1].id, { city: 'Reno' }));
  assert.ok(placesChanged(moved));
  assert.deepEqual([milesOf(moved).empty, milesOf(moved).loaded, routeOf(moved)], [null, null, null]);
  // One number typed: the stale other one does not come back.
  const typed = run(moved, setMiles({ loaded: 500 }, AT));
  assert.deepEqual([milesOf(typed).empty, milesOf(typed).loaded, milesOf(typed).total, routeOf(typed)], [null, 500, null, null]);
});

test('the rate: the board price counts until a rate is agreed', () => {
  let l = run(emptyLoad(), setPostedRate(2000));
  assert.equal(l.call.rate.brokerBaseRate, 2000);
  l = run(l, agreeRate(2300, AT), setPostedRate(2100));
  assert.deepEqual([l.call.rate.brokerBaseRate, l.flow!.postedRate], [2300, 2100]);
  l = run(l, agreeRate(null, AT));
  assert.deepEqual([l.call.rate.brokerBaseRate, l.flow!.rateAgreedAt], [2100, null]);
});

test('moving on raises the status, and opening an earlier step never lowers it', () => {
  let l = run(emptyLoad(), moveTo('rate-confirmation'));
  assert.equal(l.stage, 'rc_check');
  l = run(l, moveTo('call-broker'));
  assert.equal(l.stage, 'rc_check');
  assert.equal(run({ ...l, stage: 'delivered' }, moveTo('dispatch')).stage, 'delivered');
  l = run(l, tick('go:rc', 'Abu', AT));
  assert.equal(l.checks['go:rc'].by, 'Abu');
  assert.deepEqual(run(l, tick('go:rc', 'Abu', AT)).checks, {});
});
