import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createEmptyLoadDraft } from '../defaults';
import { loadFromCall } from '../loads';
import { addUpdate, bolProblems, checkCallStatus, stopWait } from '../tracking';
import { getNextAction } from '../loadStages';
import { materialTerms } from '../booking';
import type { LoadFields, TrackingStatus, TrackingUpdate } from '@/types/loadRecord';

function makeLoad(): LoadFields & { id: string } {
  const d = createEmptyLoadDraft(null, 'Abu');
  d.stops = d.stops.map((s, i) => ({ ...s, city: i ? 'Dallas' : 'Chicago', state: i ? 'TX' : 'IL' }));
  d.freight.totalWeightLbs = 8000;
  d.freight.pallets = 10;
  const load = { ...loadFromCall(d, { brokerId: 'b1', carrierId: 'c1', carrierName: 'A', truckId: 't1', truckLabel: 'Unit 26', stage: 'going_to_pickup' }), id: 'L1' };
  // Booked loads have a current carrier OK.
  load.carrierApproval = { decision: 'approved', carrierPerson: 'Mike', method: 'phone', approvedRate: 0, conditions: '', recordedBy: 'Abu', at: 'x', terms: materialTerms(load) };
  return load;
}

const upd = (status: TrackingStatus, at: string, stopIndex: number | null = null): TrackingUpdate => ({
  id: `${status}-${at}`, at, recordedAt: at, by: 'Abu', status, stopIndex, source: 'driver_call', location: 'somewhere', eta: '', note: '', brokerUpdated: false,
});

test('Step 10: a load moves from pickup to delivered, with every update, stop time and the BOL check', () => {
  const load = makeLoad();
  const step = (status: TrackingStatus, at: string, stop: number | null = null) => {
    load.tracking = addUpdate(load.tracking, upd(status, at, stop));
  };
  const next = () => getNextAction({ load, broker: null });

  assert.match(next().text, /Driver arrived at pickup.*: missing\. Press “At pickup”/);
  step('at_pickup', '2026-12-14T14:00:00Z', 0);
  step('loaded', '2026-12-14T16:30:00Z', 0);
  assert.equal(next().canMoveTo, 'loaded');
  assert.deepEqual(load.tracking!.stopTimes['0'], { arrivedAt: '2026-12-14T14:00:00Z', departedAt: '2026-12-14T16:30:00Z' });

  load.stage = 'loaded';
  assert.match(next().text, /BOL received/);
  load.tracking!.bol = { bolNumber: 'B1', bolPieces: null, bolPallets: 10, bolWeightLbs: 8000, loadedPieces: null, loadedPallets: 10, sealNumber: 'S-55', noSeal: false, photoReceived: true, checkedBy: 'Abu', checkedAt: '2026-12-14T16:40:00Z' };
  assert.equal(next().canMoveTo, 'in_transit');

  load.stage = 'in_transit';
  step('in_transit', '2026-12-14T17:00:00Z');
  step('check_call', '2026-12-14T21:00:00Z');
  step('at_delivery', '2026-12-15T13:00:00Z', 1);
  load.checks['transit.updates'] = { by: 'Abu', at: '2026-12-15T13:00:00Z' };
  assert.equal(next().canMoveTo, 'delivered');
  load.stage = 'delivered';
  step('delivered', '2026-12-15T15:00:00Z', 1);
  assert.ok(!next().missing.some((m) => m.id === 'delivered.unloaded'));

  assert.deepEqual(load.tracking!.updates.map((u) => u.status), ['at_pickup', 'loaded', 'in_transit', 'check_call', 'at_delivery', 'delivered']);
  assert.deepEqual(load.tracking!.stopTimes['1'], { arrivedAt: '2026-12-15T13:00:00Z', departedAt: '2026-12-15T15:00:00Z' });
});

test('acceptance 20: weight or count on the BOL differs, so the load cannot move on by assumption', () => {
  const load = makeLoad();
  load.stage = 'loaded';
  load.tracking = { updates: [], stopTimes: {}, checkCallHours: 4, bol: { bolNumber: '', bolPieces: null, bolPallets: 12, bolWeightLbs: 9500, loadedPieces: null, loadedPallets: 10, sealNumber: '', noSeal: true, photoReceived: true, checkedBy: 'Abu', checkedAt: 'x' } };
  assert.deepEqual(bolProblems(load.tracking.bol, load.call), ['Pallets: BOL says 12, driver counted 10', 'Weight (lbs): BOL says 9,500, load says 8,000']);
  const n = getNextAction({ load, broker: null });
  assert.equal(n.canMoveTo, null);
  assert.ok(n.missing.some((m) => m.id === 'loaded.bol_match'));
  assert.equal(getNextAction({ load, broker: null, freightProblemResolved: true }).canMoveTo, 'in_transit');
});

test('check-call reminder and possible detention', () => {
  const load = makeLoad();
  load.stage = 'in_transit';
  load.tracking = addUpdate(null, upd('in_transit', '2026-12-14T10:00:00Z'));
  assert.deepEqual(checkCallStatus(load, new Date('2026-12-14T13:00:00Z')), { state: 'ok', dueAt: '2026-12-14T14:00:00.000Z', minutesLeft: 60 });
  assert.equal(checkCallStatus(load, new Date('2026-12-14T15:30:00Z')).state, 'overdue');
  load.stage = 'delivered';
  assert.equal(checkCallStatus(load, new Date('2026-12-14T15:30:00Z')).state, 'not_needed');

  assert.deepEqual(stopWait({ arrivedAt: '2026-12-14T08:00:00Z', departedAt: '2026-12-14T13:10:00Z' }, 2, new Date()), { minutes: 310, stillThere: false, overFreeMinutes: 190 });
  assert.equal(stopWait({ arrivedAt: '2026-12-14T08:00:00Z', departedAt: null }, null, new Date('2026-12-14T09:00:00Z'))!.overFreeMinutes, null);
});
