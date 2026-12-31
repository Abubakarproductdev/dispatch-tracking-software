import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isAnswered, questionsFor, rateHelp, QUESTIONS, tellBroker } from '../brokerCall';
import { emptyCarrierFields } from '../carrierReadiness';
import { checkLoad, type FilterInput } from '../filters';
import { tripTime } from '../filters/fit';
import { hillCost, pickupWays, profitOf } from '../filters/profit';
import { emptyDriverFields, emptyPreferences, emptyTruckFields } from '../fleet';
import { emptyLoad, homeKey, placesKey, stopAddress } from '../loads';
import { addStop } from '../loadEdit';
import { matchTruck, matchVerdict } from '../matchTruck';
import { correctionMessage, dispatchMessage, driverOffer, offerText, rcRows, rcState, sameText, setupBefore } from '../paperwork';
import type { Carrier } from '@/types/carrier';
import type { Driver, Truck } from '@/types/fleet';
import type { MarketRate } from '@/types/flow';
import type { LoadRecord } from '@/types/loadRecord';
import type { RouteHills } from '@/types/trip';

const NOW = Date.parse('2026-12-31T12:00:00Z');
const base = { createdAt: '2026-12-31T00:00:00Z', updatedAt: '2026-12-31T00:00:00Z' };
const ZONE = 'America/Chicago';

/** Dallas to Atlanta, 780 miles, $2,400. Everything known and good. */
function good(): FilterInput {
  const load: LoadRecord = { ...emptyLoad(), ...base, id: 'L1', carrierId: 'c', truckId: 't', brokerLoadNumber: 'A-1', brokerName: 'Best Broker' };
  load.call.stops[0] = { ...load.call.stops[0], streetAddress: '1 Dock Rd', city: 'Dallas', state: 'TX', date: '2027-01-04', startTime: '08:00', endTime: '10:00', timeZone: ZONE };
  load.call.stops[1] = { ...load.call.stops[1], streetAddress: '2 Main St', city: 'Atlanta', state: 'GA', date: '2027-01-06', startTime: '08:00', endTime: '16:00', timeZone: 'America/New_York' };
  load.call.miles = { ...load.call.miles, deadheadToPickup: 20, loadedMiles: 780 };
  load.call.rate.brokerBaseRate = 2400;
  load.call.loadBasics = { ...load.call.loadBasics, equipmentRequired: 'dry_van', requiredLengthFeet: 53 };
  load.call.freight = { ...load.call.freight, totalWeightLbs: 40000, pallets: 24, commodity: 'Paper' };
  load.flow = { ...load.flow!, tolls: 0, layover: 'no', postedRate: 2400 };
  const carrier: Carrier = { ...emptyCarrierFields(), ...base, id: 'c', companyName: 'ZZ Lines', mcNumber: '123', costPerMile: { perMile: 1.8, source: 'typed', savedAt: '', tollsIncluded: 'no' } };
  const truck: Truck = { ...emptyTruckFields(), ...base, id: 't', carrierId: 'c', equipment: 'dry_van', lengthFeet: 53, maxPayloadLbs: 44000, palletSpaces: 26, gear: { 'Pallet jack': 'no', Straps: 'yes' } };
  const driver: Driver = { ...emptyDriverFields(), ...base, id: 'd', carrierId: 'c', name: 'Sam', phone: '555', preferences: { ...emptyPreferences(), destinations: ['GA'], tripStyle: 'normal' } };
  const rates: MarketRate[] = [{ ...base, id: 'r', city: 'Atlanta', state: 'GA', equipment: 'dry_van', outPerMile: 2.6, inPerMile: 2.2, loads: 400, trucks: 100, seenOn: '2026-12-30', source: 'DAT', note: '' }];
  return { load, carrier, truck, driver, rates, loads: [load], now: NOW };
}
const verdicts = (i: FilterInput) => checkLoad(i).results.map((r) => r.verdict);
const check = (i: FilterInput, filter: number, id: string) => checkLoad(i).results[filter].checks.find((c) => c.id === id)!;

test('a good load is good, with the profit first', () => {
  const a = checkLoad(good());
  assert.deepEqual(a.results.map((r) => r.verdict), ['pass', 'pass', 'pass']);
  assert.equal(a.overall, 'good');
  // 2,400 - 800 x 1.80 = 960
  assert.match(a.why, /\$960 profit, \$1\.20 a mile/);
});

test('nothing known: not enough information, no made-up numbers', () => {
  const load: LoadRecord = { ...emptyLoad(), ...base, id: 'E' };
  const i: FilterInput = { load, carrier: null, truck: null, driver: null, rates: [], loads: [load], now: NOW };
  const a = checkLoad(i);
  assert.deepEqual(a.results.map((r) => r.verdict), ['unknown', 'unknown', 'unknown']);
  assert.deepEqual([a.overall, a.tooLittle], ['maybe', true]);
  assert.match(a.why, /Not enough information/);
  const p = profitOf(load, null, null);
  assert.deepEqual([p.total, p.perMile, p.realRate, p.breakEven], [null, null, null, null]);
  const h = rateHelp(i);
  assert.deepEqual([h.floor, h.target, h.ask, h.market, h.own], [null, null, null, null, null]);
});

test('fit: places, home time, late pickup, too late delivery', () => {
  const i = good();
  i.driver!.preferences.avoid = ['Georgia'];
  assert.deepEqual([verdicts(i)[0], checkLoad(i).overall], ['fail', 'not_good']);
  i.driver!.preferences.avoid = [];
  i.driver!.preferences.destinations = ['FL'];
  assert.equal(verdicts(i)[0], 'caution');
  i.driver!.preferences.lanes = [{ from: 'TX', to: 'Atlanta, GA' }];
  assert.equal(verdicts(i)[0], 'pass');

  const h = good();
  h.driver!.homeBase = 'Dallas, TX';
  h.driver!.preferences.homeBy = '2027-01-08T18:00';
  assert.equal(check(h, 0, 'home').verdict, 'unknown');
  h.load.flow!.home = { key: homeKey(h.load, 'Dallas, TX'), miles: 780, minutes: 780 };
  assert.equal(check(h, 0, 'home').verdict, 'pass');
  h.driver!.preferences.homeBy = '2027-01-05T18:00';
  assert.equal(check(h, 0, 'home').verdict, 'fail');
  // Another delivery: the old way home no longer counts.
  h.load.call.stops[1].city = 'Macon';
  assert.equal(check(h, 0, 'home').verdict, 'unknown');

  const over = good();
  over.load.call.stops[0].date = '2026-12-30';
  assert.equal(check(over, 0, 'when').verdict, 'fail');
  const late = good();
  late.load.call.stops[1].date = '2027-01-04';
  assert.equal(check(late, 0, 'long').verdict, 'fail');
});

test('fit: the way home starts when the delivery is open and unloaded', () => {
  const i = good();
  i.driver!.homeBase = 'Dallas, TX';
  i.load.flow!.home = { key: homeKey(i.load, 'Dallas, TX'), miles: 780, minutes: 780 };
  // 780 miles at 50 mph are done on Tuesday, but the dock opens Wednesday 8:00 in Atlanta: empty at 10:00.
  const t = tripTime(i.load);
  assert.equal(new Date(t.doneAt!).toISOString(), '2027-01-06T15:00:00.000Z');
  assert.ok(t.deliveredAt! < t.doneAt! - 2 * 3600_000);
  assert.equal(t.totalMinutes, 2 * 1440 + 60);
  // 13 hours of driving home with one rest: Thursday morning. Wednesday night is too early.
  i.driver!.preferences.homeBy = '2027-01-06T23:00';
  assert.equal(check(i, 0, 'home').verdict, 'fail');
  i.driver!.preferences.homeBy = '2027-01-08T18:00';
  assert.equal(check(i, 0, 'home').verdict, 'pass');
});

test('profit: every cost once', () => {
  const i = good();
  i.load.flow!.tolls = 100;
  assert.equal(profitOf(i.load, i.carrier, i.truck).total, 860);
  // Tolls already in the cost per mile are not taken off again.
  i.carrier!.costPerMile!.tollsIncluded = 'yes';
  assert.equal(profitOf(i.load, i.carrier, i.truck).total, 960);
  // Layover pay only counts when there is a layover.
  i.load.flow!.layoverPay = 250;
  assert.equal(profitOf(i.load, i.carrier, i.truck).total, 960);
  i.load.flow!.layover = 'yes';
  const p = profitOf(i.load, i.carrier, i.truck);
  assert.equal(p.total, 1210);
  // At the break-even rate nothing is left.
  i.load.call.rate.brokerBaseRate = p.breakEven;
  assert.equal(profitOf(i.load, i.carrier, i.truck).total, 0);
});

test('profit: a loss fails, a thin one warns, missing empty miles or tolls are said', () => {
  const i = good();
  i.load.call.rate.brokerBaseRate = 1300;
  assert.deepEqual([verdicts(i)[1], checkLoad(i).overall], ['fail', 'not_good']);
  assert.ok(checkLoad(i).suggestions.some((s) => s.includes('at least $1,440')));
  i.load.call.rate.brokerBaseRate = 1500;
  assert.equal(verdicts(i)[1], 'caution');
  const m = good();
  m.load.call.miles.deadheadToPickup = null;
  m.load.flow!.tolls = null;
  const p = profitOf(m.load, m.carrier, m.truck);
  assert.deepEqual(p.notCounted, ['empty miles', 'tolls']);
  assert.equal(p.realRate, null);
  assert.equal(verdicts(m)[1], 'caution');
});

test('hills: rolling country is free, steep drops cost fuel, and it stays small', () => {
  const hills = (steep: [number, number][]): RouteHills => ({ up: 5000, down: 5000, highest: 0, highestMile: 0, highestNear: '', highestAt: [0, 0], profile: [], steep: steep.map(([grade, feet]) => ({ down: true, from: 0, miles: feet / 52.8 / grade, grade, steepest: grade, feet, hard: true, where: '', near: '', at: [0, 0] })) });
  assert.deepEqual([hillCost(hills([]), 1000, 80000, 4).gallons, hillCost(hills([]), 1000, 80000, 4).word], [0, 'flat']);
  // 80,000 lb x 3,000 ft x (6 - 1.2) / 6 = 192 million foot-pounds, over 44.9 million in a gallon.
  assert.equal(hillCost(hills([[6, 3000]]), 500, 80000, 4).gallons, 4.3);
  assert.equal(hillCost(hills([[6, 3000]]), 500, 80000, null).dollars, null);
});

test('two pickups: on the way or the wrong way', () => {
  const i = good();
  i.load = { ...i.load, ...addStop('pickup')(i.load) };
  i.load.call.stops[1] = { ...i.load.call.stops[1], city: 'Shreveport', state: 'LA' };
  assert.equal(pickupWays(i.load), null);
  const put = (n: number, lat: number, lon: number) => { i.load.flow!.places[stopAddress(i.load.call.stops[n]).toLowerCase()] = { label: '', exact: true, lat, lon, timeZone: ZONE }; };
  put(0, 32.78, -96.8); put(1, 32.53, -93.75); put(2, 33.75, -84.39);
  assert.equal(pickupWays(i.load)![0].back, false);
  assert.equal(check(i, 1, 'stops').verdict, 'pass');
  put(1, 31.76, -106.49);
  assert.equal(pickupWays(i.load)![0].back, true);
  assert.equal(check(i, 1, 'stops').verdict, 'caution');
});

test('market: a weak place alone makes it Maybe, not Not good', () => {
  const i = good();
  i.rates = [{ ...i.rates[0], outPerMile: 1.5, inPerMile: 2.4, loads: 50, trucks: 100 }];
  const a = checkLoad(i);
  assert.deepEqual([a.results[2].verdict, a.overall], ['fail', 'maybe']);
  assert.equal(check(i, 2, 'triangle').verdict, 'caution');
  assert.match(check(i, 2, 'way').answer, /Backhaul/);
  // The driver wants a normal trip, so this is said in Fit too.
  assert.equal(check(i, 0, 'style').verdict, 'caution');
  i.rates = [];
  assert.deepEqual([checkLoad(i).results[2].verdict, checkLoad(i).overall], ['unknown', 'maybe']);
});

test('truck match: too heavy and missing pallet jack stop it, unknown never passes', () => {
  const i = good();
  const items = () => matchTruck(i.load, i.truck, i.driver, i.carrier);
  assert.equal(matchVerdict(items()), 'fits');
  i.load.call.loadingChecklist.palletJackRequired = 'yes';
  assert.match(items().find((x) => x.state === 'bad')!.text, /not on the truck/);
  i.truck!.gear['Pallet jack'] = 'unknown';
  assert.equal(items().find((x) => x.id === 'palletJack')!.state, 'unknown');
  i.truck!.gear['Electric pallet jack'] = 'yes';
  assert.equal(items().find((x) => x.id === 'palletJack')!.state, 'ok');
  i.load.call.freight.totalWeightLbs = 45000;
  assert.equal(matchVerdict(items()), 'no');
  assert.equal(verdicts(i)[0], 'fail');
  i.load.call.freight.totalWeightLbs = null;
  assert.equal(matchVerdict(items()), 'unknown');
  i.load.call.freight.totalWeightLbs = 1000;
  i.load.call.loadBasics.equipmentRequired = 'flatbed';
  assert.equal(matchVerdict(items()), 'no');
  i.load.call.loadBasics.equipmentRequired = 'other';
  assert.equal(items().find((x) => x.id === 'type')!.state, 'check');
  assert.equal(matchVerdict(matchTruck(i.load, null, null, null)), 'unknown');
});

test('the call: what to ask depends on the truck, and the rate help keeps its order', () => {
  const i = good();
  const ids = (l: LoadRecord) => questionsFor(l, i.truck, i.carrier).map((q) => q.id);
  assert.ok(ids(i.load).includes('jack') && !ids(i.load).includes('tarps') && !ids(i.load).includes('temp') && !ids(i.load).includes('extraStop'));
  i.load.call.loadBasics.equipmentRequired = 'reefer';
  assert.ok(ids(i.load).includes('temp'));
  // Every field reads what it wrote.
  for (const q of QUESTIONS) for (const f of q.fields) {
    const v = f.kind === 'number' ? 7 : f.kind === 'yesno' ? 'yes' : f.kind === 'truck' ? 'reefer' : 'abc';
    const edit = (f.set as (x: unknown) => (l: LoadRecord) => Partial<LoadRecord>)(v);
    assert.equal(f.get({ ...i.load, ...edit(i.load) }), v, `${q.id}: ${f.label}`);
  }
  assert.equal(isAnswered(QUESTIONS[0], i.load), false);
  const g = good();
  const h = rateHelp(g);
  assert.deepEqual([h.floor, h.target], [1440, 1695]);
  assert.ok(h.ask! > h.target! && h.ask! % 25 === 0);
  assert.equal(tellBroker(g.load, g.carrier, g.truck, g.driver).find((f) => f.label === 'DOT number')!.text, '');
});

test('rate confirmation: compared row by row, with a message for the mistakes', () => {
  const i = good();
  i.load.flow!.rateAgreedAt = '2026-12-31T00:00:00Z';
  const rows = rcRows(i.load, i.carrier);
  const rate = rows.find((r) => r.id === 'rate')!;
  assert.equal(rate.agreed, '$2,400');
  assert.equal(sameText('$2,400', '2400.00'), true);
  assert.equal(sameText('$2,400', '2300'), false);
  assert.equal(sameText('40,000 lbs', '40000'), true);
  assert.equal(sameText('Dallas, TX', 'dallas tx'), true);
  assert.equal(sameText('1 Dock Rd, Dallas', '1 Dock Road, Dallas'), null);
  assert.equal(rcState(rate, undefined), 'open');
  assert.equal(rcState(rate, { same: null, value: '2300' }), 'different');
  assert.equal(rcState(rate, { same: true, value: '' }), 'same');
  i.load.flow!.rc.rate = { same: null, value: '$2,300' };
  assert.match(correctionMessage(i.load, rows), /Total rate: it says "\$2,300", we agreed "\$2,400"/);
  assert.equal(correctionMessage(good().load, rows), '');
  // Before a rate was agreed there is nothing to compare with.
  assert.equal(rcRows(good().load, null).find((r) => r.id === 'rate')!.agreed, '');
  assert.equal(new Set(rows.map((r) => r.id)).size, rows.length);
});

test('messages for the driver: the rate stays out, and what is missing is said', () => {
  const i = good();
  const m = dispatchMessage(i.load, 'Sam', false);
  assert.ok(m.text.includes('1 Dock Rd, Dallas, TX') && m.text.includes('Mon, Jan 4, 8:00 AM to 10:00 AM') && !m.text.includes('2,400'));
  assert.ok(dispatchMessage(i.load, 'Sam', true).text.includes('$2,400'));
  assert.deepEqual(m.missing, ['pickup number']);
  const e = dispatchMessage({ ...emptyLoad(), ...base, id: 'E' }, '', false);
  assert.ok(e.missing.includes('pickup street address') && !/undefined|null|NaN/.test(e.text));
  assert.ok(offerText(driverOffer({ ...emptyLoad(), ...base, id: 'E' }, '')).includes('From: not known yet'));
});

test('a road closed to trucks: a caution on the load, and a line for the driver', () => {
  const i = good();
  const l = i.load;
  l.call.miles = { ...l.call.miles, mileageSource: 'Route map' };
  l.plan = { routes: [{ id: 'a', name: 'I-20', facts: { limits: ['No trucks on Main St, GA, in the last 0.3 miles'], trouble: [], hills: null, tollHigh: 0, tollLow: 0, driveMinutes: 700, parts: [] } }], chosenRouteId: 'a', trip: { key: '', from: '', kind: 'semi', driveHoursLeft: null, notes: [] } } as unknown as LoadRecord['plan'];
  l.flow!.routeKey = placesKey(l);
  assert.equal(check(i, 0, 'road').verdict, 'caution');
  assert.match(dispatchMessage(l, 'Sam', false).text, /Careful: No trucks on Main St/);
});

test('setup: known from an earlier load of the same carrier and broker only', () => {
  const now = good().load;
  const old: LoadRecord = { ...good().load, id: 'OLD', brokerName: 'best broker', checks: { 'setup:approved': { by: 'A', at: '' } } };
  assert.equal(setupBefore(now, [now, old], 'c')?.id, 'OLD');
  assert.equal(setupBefore(now, [now, { ...old, carrierId: 'x' }], 'c'), null);
  assert.equal(setupBefore(now, [now, { ...old, brokerName: 'Other' }], 'c'), null);
  assert.equal(setupBefore({ ...now, brokerName: '' }, [{ ...old, brokerName: '' }], 'c'), null);
});
