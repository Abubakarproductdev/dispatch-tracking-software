import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ageText, calculateOffer, historyFromLoad, historyFromObservation, marketHistory, type HistoryRecord } from '../market';

test('offer: miles, rate per mile, fuel, tolls, operating cost and profit', () => {
  const r = calculateOffer({ deadheadMiles: 50, loadedMiles: 450, rate: 1500, mpg: 6.5, fuelPrice: 3.9, tolls: 40, costPerMile: 0.8, otherCosts: 25 });
  assert.equal(r.totalMiles, 500);
  assert.equal(r.ratePerLoadedMile, 3.33);
  assert.equal(r.ratePerTotalMile, 3);
  assert.equal(r.fuel, 300); // 500 / 6.5 * 3.9
  assert.equal(r.operating, 400);
  assert.equal(r.profit, 1500 - 300 - 400 - 40 - 25);
  assert.equal(r.profitPerTotalMile, 1.47);
  assert.deepEqual(r.missing, []);
});

test('offer: missing inputs are listed, never guessed', () => {
  const r = calculateOffer({ deadheadMiles: null, loadedMiles: 300, rate: 900, mpg: null, fuelPrice: null, tolls: null, costPerMile: null, otherCosts: null });
  assert.equal(r.fuel, null);
  assert.equal(r.operating, null);
  assert.equal(r.profit, 900);
  assert.equal(r.missing.length, 2);
  assert.equal(calculateOffer({ deadheadMiles: 10, loadedMiles: null, rate: null, mpg: 6, fuelPrice: 4, tolls: 0, costPerMile: 1, otherCosts: 0 }).ratePerLoadedMile, null);
});

const stop = (type: 'pickup' | 'delivery', city: string, state: string, date = '') => ({ type, city, state, date });
const load = (id: string, stage: string, from: [string, string], to: [string, string], rate: number | null, miles: number | null, date: string, equipment = 'dry_van') =>
  ({
    id, createdAt: `${date}T10:00:00Z`, stage, stageBeforeException: null, brokerLoadNumber: id, brokerName: 'ABC Logistics',
    call: { stops: [stop('pickup', ...from, date), stop('delivery', ...to)], rate: { brokerBaseRate: rate }, miles: { loadedMiles: miles }, loadBasics: { equipmentRequired: equipment } },
  }) as unknown as Parameters<typeof historyFromLoad>[0];

test('history from loads: booked vs quoted, cancelled left out', () => {
  assert.equal(historyFromLoad(load('1', 'paid', ['Dallas', 'TX'], ['Atlanta', 'GA'], 2000, 800, '2026-11-01'))?.source, 'booked_load');
  assert.equal(historyFromLoad(load('2', 'waiting_carrier_ok', ['Dallas', 'TX'], ['Atlanta', 'GA'], 1800, 800, '2026-11-02'))?.source, 'quoted_load');
  assert.equal(historyFromLoad(load('3', 'cancelled', ['Dallas', 'TX'], ['Atlanta', 'GA'], 1800, 800, '2026-11-02')), null);
  assert.equal(historyFromLoad(load('4', 'paid', ['Dallas', ''], ['Atlanta', 'GA'], 1800, 800, '2026-11-02')), null);
  assert.equal(historyFromLoad(load('5', 'paid', ['Dallas', 'tx'], ['Atlanta', 'GA'], 2000, 800, '2026-11-01'))?.ratePerMile, 2.5);
});

test('market history: same lane, averages, outbound loads and best destinations', () => {
  const records: HistoryRecord[] = [
    load('a', 'paid', ['Dallas', 'TX'], ['Atlanta', 'GA'], 2000, 800, '2026-10-01'),
    load('b', 'delivered', ['Fort Worth', 'TX'], ['Macon', 'GA'], 2400, 800, '2026-11-01'),
    load('c', 'booked', ['Dallas', 'TX'], ['Atlanta', 'GA'], 2200, 800, '2026-12-01', 'reefer'),
    load('d', 'paid', ['Atlanta', 'GA'], ['Miami', 'FL'], 1500, 660, '2026-11-05'),
    load('e', 'paid', ['Houston', 'TX'], ['Denver', 'CO'], 3000, 1000, '2026-09-01'),
    load('f', 'paid', ['Austin', 'TX'], ['Denver', 'CO'], 2600, 1000, '2026-09-10'),
    load('g', 'found', ['Dallas', 'TX'], ['Atlanta', 'GA'], 1700, 800, '2026-12-10'),
  ].map((l) => historyFromLoad(l)!);
  records.push(historyFromObservation({ id: 'o1', originCity: 'Dallas', originState: 'TX', destinationCity: 'Atlanta', destinationState: 'GA', equipment: 'dry_van', rate: 2100, loadedMiles: 800, observedOn: '2026-12-15', source: 'broker_offer', note: 'tight', recordedBy: 'Sam' }));

  const h = marketHistory(records, { originCity: 'Dallas', originState: 'TX', destinationCity: 'Atlanta', destinationState: 'GA' }, 'dry_van');
  assert.deepEqual(h.booked.map((r) => r.id), ['a', 'b']); // exact cities first; the reefer load is another trailer
  assert.equal(h.bookedStats.average, 2.75);
  assert.deepEqual([h.bookedStats.firstDate, h.bookedStats.lastDate], ['2026-10-01', '2026-11-01']);
  assert.deepEqual(h.quoted.map((r) => r.id), ['g']);
  assert.deepEqual(h.observations.map((r) => r.id), ['o1']);
  assert.deepEqual(h.outbound.map((r) => r.id), ['d']);
  assert.deepEqual(h.destinations.map((d) => [d.state, d.count]), [['CO', 2], ['GA', 2]]);

  const any = marketHistory(records, { originCity: 'Dallas', originState: 'TX', destinationCity: 'Atlanta', destinationState: 'GA' }, null);
  assert.equal(any.booked.length, 3);
});

test('age of history in plain words', () => {
  assert.equal(ageText('2026-12-21', '2026-12-21'), 'today');
  assert.equal(ageText('2026-12-01', '2026-12-21'), '20 days ago');
  assert.equal(ageText('2026-06-01', '2026-12-21'), '7 months ago');
  assert.equal(ageText(null, '2026-12-21'), 'no dates');
});
