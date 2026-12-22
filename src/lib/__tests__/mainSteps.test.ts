import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bookingCheckBlockers, buildBookingCheck } from '../bookingCheck';
import { createEmptyLoadDraft } from '../defaults';
import { brokerUpdateText, newsFor, newsTask } from '../driverMessages';
import { getNextAction } from '../loadStages';
import { loadFromCall, withLoadDefaults } from '../loads';
import { WORKFLOW, emptyTaskMark, getWorkflow, type WorkflowContext } from '../loadWorkflow';
import { MAIN_GROUPS, MAIN_MARK, MAIN_STEPS, getMainSteps, isMarked, type MainStepId } from '../mainSteps';
import { addUpdate, checkCallStatus } from '../tracking';
import type { LoadRecord, TrackingStatus } from '@/types/loadRecord';

const NOW = Date.parse('2026-12-22T12:00:00Z');
function ctx(): WorkflowContext & { load: LoadRecord } {
  const d = createEmptyLoadDraft(null, 'Abu');
  d.broker = { ...d.broker, companyName: 'XYZ', loadId: 'L-77' };
  d.stops = d.stops.map((s, i) => ({ ...s, city: i ? 'Denver' : 'Amarillo', state: i ? 'CO' : 'TX' }));
  const load = withLoadDefaults({ ...loadFromCall(d, { brokerId: null, carrierId: null, carrierName: '', truckId: null, truckLabel: '', stage: 'found' }), id: 'L1', createdAt: '', updatedAt: '' } as LoadRecord);
  return { load, broker: null, docs: [], now: NOW };
}
const report = (x: { load: LoadRecord }, status: TrackingStatus, brokerUpdated = false, at = '2026-12-22T10:00:00Z') => {
  x.load.tracking = addUpdate(x.load.tracking, { id: status + at, at, recordedAt: at, by: 'Abu', status, stopIndex: null, source: 'driver_call', location: 'Raton, NM', eta: '', note: '', brokerUpdated });
};
const step = (x: WorkflowContext, id: MainStepId) => getMainSteps(x, getWorkflow(x)).find((s) => s.id === id)!;

test('main steps: every task of the workflow is in exactly one step', () => {
  const inSteps = MAIN_STEPS.flatMap((s) => Object.keys(s.tasks));
  assert.equal(new Set(inSteps).size, inSteps.length);
  assert.deepEqual([...inSteps].sort(), WORKFLOW.flatMap((s) => s.tasks.map((t) => t.id)).sort());
  assert.deepEqual(MAIN_GROUPS.flatMap((g) => g.steps), MAIN_STEPS.map((s) => s.id));
});

test('main steps: any step can be marked, in any order, without touching the others', () => {
  const x = ctx();
  const before = getMainSteps(x, getWorkflow(x));
  x.load.checks = { [`${MAIN_MARK}pay`]: { by: 'Abu', at: 'x' } };
  const after = getMainSteps(x, getWorkflow(x));
  assert.equal(after.find((s) => s.id === 'pay')!.state, 'done');
  assert.deepEqual(after.filter((s) => s.id !== 'pay'), before.filter((s) => s.id !== 'pay'));
  assert.ok(isMarked(x.load, 'pay') && !isMarked(x.load, 'rc'));
});

test('marking every step and every data task by hand never unlocks booking', () => {
  const x = ctx();
  const blockers = () => bookingCheckBlockers(buildBookingCheck({ load: x.load, carrier: null, broker: null, truck: null, driver: null, today: '2026-12-22', now: NOW })).map((b) => b.id);
  const before = blockers();
  assert.ok(before.length > 0);
  for (const s of MAIN_STEPS) x.load.checks[`${MAIN_MARK}${s.id}`] = { by: 'Abu', at: 'x' };
  for (const t of WORKFLOW.flatMap((s) => s.tasks)) x.load.tasks[t.id] = { ...emptyTaskMark(), status: 'completed', doneAt: 'x', doneBy: 'Abu' };
  assert.deepEqual(blockers(), before);
  assert.equal(getNextAction({ load: x.load, broker: null }).canMoveTo, null);
});

test('main steps warn, but do not lock', () => {
  const x = ctx();
  assert.match(step(x, 'track').warning!, /^RC not signed/);
  assert.equal(step(x, 'bol').warning, null);
  report(x, 'loaded');
  assert.equal(step(x, 'bol').warning, 'Loaded, no BOL yet');
  assert.equal(step(x, 'broker').warning, 'Broker not told yet');
  report(x, 'delivered', true, '2026-12-22T11:00:00Z');
  assert.equal(step(x, 'delivery').warning, 'Delivered, no POD yet');
  assert.equal(step(x, 'broker').warning, null);
  x.docs = [{ type: 'pod', status: 'received' }, { type: 'bol', status: 'received' }];
  assert.deepEqual([step(x, 'delivery').warning, step(x, 'bol').warning], [null, null]);
});

test('check calls run as soon as the truck moves, even when the paperwork is behind', () => {
  const x = ctx();
  assert.equal(checkCallStatus(x.load, new Date(NOW)).state, 'not_needed');
  report(x, 'in_transit');
  assert.equal(checkCallStatus(x.load, new Date(NOW)).state, 'ok');
  assert.equal(checkCallStatus(x.load, new Date('2026-12-22T15:00:00Z')).state, 'overdue');
});

test('broker update: only says what was typed, and ticks the right task', () => {
  const x = ctx();
  assert.equal(brokerUpdateText('position', x.load, { location: '', eta: '' }), 'Load L-77: the truck is near [location]. ETA Amarillo, TX: [ETA].');
  assert.equal(newsTask('position', x.load), 'pre.eta');
  report(x, 'in_transit');
  assert.equal(brokerUpdateText('position', x.load, { location: 'Raton, NM', eta: '6 pm' }), 'Load L-77: the truck is near Raton, NM. ETA Denver, CO: 6 pm.');
  assert.deepEqual([newsFor(x.load), newsTask('position', x.load), newsTask('late', x.load)], ['position', 'go.broker', 'go.delay']);
});
