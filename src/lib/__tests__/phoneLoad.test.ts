import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDefaultStop } from '../defaults';
import { loadFromCall } from '../loads';
import { WORKFLOW, stepOfStage } from '../loadWorkflow';
import { addStop, blankPhoneLoad, draftFromLoad, phoneLoadErrors } from '../phoneLoad';
import type { LoadRecord } from '@/types/loadRecord';

test('a new phone load starts with nothing guessed', () => {
  const d = blankPhoneLoad();
  assert.deepEqual([d.selectedTruckId, d.miles.currentTruckLocation, d.loadBasics.equipmentRequired, d.loadBasics.requiredLengthFeet], ['', '', 'other', null]);
  assert.deepEqual([d.rate.carrierMinTargetPerTotalMile, d.rate.operatingCostPerMile, d.rate.negotiationBufferPercent], [null, null, null]);
  assert.ok(d.stops.every((s) => s.timeZone === ''));
});

test('only the broker, the rate and the cities are needed to save', () => {
  const d = blankPhoneLoad();
  const [p, v] = d.stops;
  assert.deepEqual(Object.keys(phoneLoadErrors(d)), ['company', 'rate', `${p.id}-city`, `${p.id}-state`, `${v.id}-city`, `${v.id}-state`]);
  d.broker.companyName = 'XYZ';
  d.rate.brokerBaseRate = 2400;
  Object.assign(p, { city: 'Chicago', state: 'IL', date: '2026-12-18', startTime: '10:00', endTime: '08:00' });
  Object.assign(v, { city: 'Dallas', state: 'tx', date: '2026-12-17' });
  assert.deepEqual(Object.keys(phoneLoadErrors(d)), [`${p.id}-endTime`, `${v.id}-date`]);
});

test('an extra pickup goes before the deliveries', () => {
  const d = blankPhoneLoad();
  assert.deepEqual(addStop(addStop(d.stops, createDefaultStop('pickup')), createDefaultStop('delivery')).map((s) => s.type), ['pickup', 'pickup', 'delivery', 'delivery']);
});

test('changing a saved load keeps its id, so no copy is made', () => {
  const d = { ...blankPhoneLoad(), callNotes: 'gate 4' };
  const load = { ...loadFromCall(d, { brokerId: null, carrierId: null, carrierName: '', truckId: 'T', truckLabel: '' }), id: 'L', createdAt: 'a', updatedAt: 'b' } as LoadRecord;
  const back = draftFromLoad(load);
  assert.deepEqual([back.id, back.callNotes, back.selectedTruckId], [d.id, 'gate 4', 'T']);
});

test('every step says what it is for and when to stop; a stopped load keeps its step', () => {
  for (const s of WORKFLOW) assert.ok(s.goal.length > 20 && s.stop.length > 20, s.title);
  assert.equal(stepOfStage({ stage: 'rc_check', stageBeforeException: null }).id, 3);
  assert.equal(stepOfStage({ stage: 'problem', stageBeforeException: 'in_transit' }).id, 7);
});
