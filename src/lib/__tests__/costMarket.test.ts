import { test } from 'node:test';
import assert from 'node:assert/strict';
import { US_AVERAGE, costPerMile, emptyCostSheet } from '../costPerMile';
import { compareMove, demand, direction, isOld, rateFor } from '../marketRates';
import { covers, coversAny, nearbyHubs, readPlace, straightMiles } from '../places';
import type { MarketRate } from '@/types/flow';

test('cost per mile: monthly costs over all miles, plus the costs of each mile', () => {
  const r = costPerMile({
    milesPerMonth: 10000, fuelPrice: 4, milesPerGallon: 8, emptyPercent: 20,
    lines: { truck: { amount: 2000, per: 'month' }, insurance: { amount: 12000, per: 'year' }, driver: { amount: 0.6, per: 'mile' }, tires: { amount: 0.05, per: 'mile' }, trailer: { amount: 0, per: 'month' } },
  });
  // 0.20 truck + 0.10 insurance + 0.60 driver + 0.05 tires + 0.50 fuel
  assert.equal(r.perMile, 1.45);
  assert.deepEqual([r.fixedPerMile, r.runningPerMile, r.fuelPerMile], [0.3, 1.15, 0.5]);
  assert.equal(r.perLoadedMile, 1.81);
  assert.equal(r.fixedPerDay, 99);
  // A typed 0 is known. An empty box is not.
  assert.ok(!r.missing.includes('Trailer payment'));
  assert.ok(r.missing.includes('Repairs and maintenance'));
});

test('cost per mile: nothing typed or no miles gives no number, never zero', () => {
  assert.deepEqual([costPerMile(emptyCostSheet()).perMile, costPerMile(emptyCostSheet()).problem], [null, 'Type at least one cost.']);
  const r = costPerMile({ ...emptyCostSheet(), lines: { truck: { amount: 2000, per: 'month' }, driver: { amount: 0.6, per: 'mile' } } });
  assert.equal(r.perMile, null);
  assert.match(r.problem, /miles a month/);
  // Only costs of each mile need no monthly miles.
  assert.equal(costPerMile({ ...emptyCostSheet(), lines: { driver: { amount: 0.6, per: 'mile' } } }).perMile, 0.6);
});

test('the US numbers add up to the published total without tolls', () => {
  const sum = US_AVERAGE.fuel + US_AVERAGE.payments + Object.values(US_AVERAGE.lines).reduce((a, b) => a + b, 0);
  assert.ok(Math.abs(sum - US_AVERAGE.total) < 0.003, String(sum));
});

test('places: states, names, regions, cities', () => {
  const dallas = { city: 'Dallas', state: 'TX' };
  assert.deepEqual(readPlace('100 Dock Rd, Dallas, TX 75201'), dallas);
  assert.deepEqual(readPlace('dallas tx').state, 'TX');
  assert.deepEqual(readPlace('Texas'), { city: '', state: 'TX' });
  assert.equal(covers('tx', dallas), true);
  assert.equal(covers('Texas', { city: 'Dallas', state: 'Texas' }), true);
  assert.equal(covers('Southwest', dallas), true);
  assert.equal(covers('Midwest', dallas), false);
  assert.equal(covers('Houston, TX', dallas), false);
  assert.equal(covers('Dallas, TX', { city: '', state: 'TX' }), null);
  assert.equal(coversAny(['GA', 'Anywhere'], dallas), 'Anywhere');
  assert.equal(coversAny(['GA'], { city: '', state: '' }), null);
});

test('freight cities nearby, nearest first and never the town itself', () => {
  const near = nearbyHubs({ lat: 32.78, lon: -96.8 });
  assert.ok(near.length > 2 && near.every((h, i) => h.city !== 'Dallas' && (i === 0 || h.miles >= near[i - 1].miles)));
  assert.ok(Math.abs(straightMiles({ lat: 32.78, lon: -96.8 }, { lat: 29.76, lon: -95.37 }) - 225) < 5);
});

const rate = (over: Partial<MarketRate>): MarketRate => ({ id: Math.random().toString(), createdAt: '2026-12-30T00:00:00Z', updatedAt: '2026-12-30T00:00:00Z', city: 'Dallas', state: 'TX', equipment: 'dry_van', outPerMile: 2, inPerMile: 2, loads: null, trucks: null, seenOn: '2026-12-30', source: 'DAT', note: '', ...over });

test('market numbers: newest of the city, else of the state, and never another truck type', () => {
  const list = [rate({ outPerMile: 1.8, seenOn: '2026-12-01' }), rate({ outPerMile: 2.2 }), rate({ city: 'Houston', outPerMile: 2.5 }), rate({ equipment: 'reefer', outPerMile: 3 })];
  assert.equal(rateFor(list, { city: 'dallas', state: 'Texas' }, 'dry_van')!.rate.outPerMile, 2.2);
  assert.equal(rateFor(list, { city: 'Austin', state: 'TX' }, 'dry_van')!.exact, false);
  assert.equal(rateFor(list, { city: 'Dallas', state: 'TX' }, 'flatbed'), null);
  assert.equal(rateFor(list, { city: 'Reno', state: 'NV' }, 'dry_van'), null);
  assert.deepEqual([isOld(list[0], '2026-12-31'), isOld(list[1], '2026-12-31')], [true, false]);
});

test('headhaul, backhaul, and loads for each truck', () => {
  assert.equal(direction({ outPerMile: 2.5, inPerMile: 2 }), 'headhaul');
  assert.equal(direction({ outPerMile: 1.7, inPerMile: 2.2 }), 'backhaul');
  assert.equal(direction({ outPerMile: 2, inPerMile: 2.05 }), 'balanced');
  assert.equal(direction({ outPerMile: 2, inPerMile: null }), null);
  assert.equal(demand({ loads: 400, trucks: 100 })!.level, 'strong');
  assert.equal(demand({ loads: 100, trucks: 100 })!.level, 'weak');
  assert.equal(demand({ loads: null, trucks: 100 }), null);
  assert.equal(demand({ loads: 100, trucks: 0 }), null);
});

test('driving empty to a better market: worth it or not', () => {
  // 500-mile load: +$0.50 x 500 = $250 more, 100 empty miles x $1.50 = $150 of cost.
  const yes = compareMove(2, 2.5, 100, 500, 1.5);
  assert.deepEqual([yes.gain, yes.worth, yes.needs], [100, 'yes', 2.3]);
  assert.equal(compareMove(2, 2.1, 100, 500, 1.5).worth, 'no');
  assert.equal(compareMove(2, 2.3, 100, 500, 1.5).worth, 'close');
  // Without a cost per mile: the pay of all driven miles.
  const blind = compareMove(2, 2.5, 100, 500, null);
  assert.deepEqual([blind.left, blind.perAllMiles, blind.needs], [null, 2.08, 2.4]);
});
