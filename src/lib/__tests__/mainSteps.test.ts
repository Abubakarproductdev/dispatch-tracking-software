import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bookingCheckBlockers, buildBookingCheck } from '../bookingCheck';
import { emptyPlan } from '../deal';
import { createEmptyLoadDraft } from '../defaults';
import { brokerUpdateText, newsFor, newsTask } from '../driverMessages';
import { getNextAction } from '../loadStages';
import { loadFromCall, withLoadDefaults } from '../loads';
import { WORKFLOW, emptyTaskMark, getWorkflow, type WorkflowContext } from '../loadWorkflow';
import { LOAD_STAGES } from '../loads';
import { MAIN_MARK, MAIN_STEPS, SESSIONS, currentStep, getMainSteps, pageOf, spaceOf, stepAfter, isMarked, type MainStepId } from '../mainSteps';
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
  assert.deepEqual(SESSIONS.flatMap((g) => g.steps), MAIN_STEPS.map((s) => s.id));
  assert.equal(SESSIONS.length, 3);
  assert.deepEqual([stepAfter('load'), stepAfter('call'), stepAfter('close')], ['route_time', 'packet', null]);
});

test('main steps: any step can be marked, in any order, without touching the others', () => {
  const x = ctx();
  const before = getMainSteps(x, getWorkflow(x));
  x.load.checks = { [`${MAIN_MARK}send`]: { by: 'Abu', at: 'x' } };
  const after = getMainSteps(x, getWorkflow(x));
  assert.equal(after.find((s) => s.id === 'send')!.state, 'done');
  assert.deepEqual(after.filter((s) => s.id !== 'send'), before.filter((s) => s.id !== 'send'));
  assert.ok(isMarked(x.load, 'send') && !isMarked(x.load, 'rate_con'));
  assert.equal(currentStep(after), 'load');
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
  assert.equal(step(x, 'pickup').warning, null);
  x.load.plan = { ...emptyPlan(), decision: { result: 'booked', by: 'Abu', at: 'x', reason: '' } };
  assert.match(step(x, 'pickup').warning!, /^RC not signed/);
  assert.equal(step(x, 'bol').warning, null);
  report(x, 'loaded');
  assert.equal(step(x, 'bol').warning, 'Loaded, no BOL yet');
  assert.equal(step(x, 'pickup').warning, 'Broker not told yet');
  report(x, 'delivered', true, '2026-12-22T11:00:00Z');
  assert.equal(step(x, 'delivery').warning, 'Delivered, no POD yet');
  assert.equal(step(x, 'pickup').warning, null);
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

test('only the Book button finishes the call step, a tick does not', () => {
  const x = ctx();
  x.load.checks[`${MAIN_MARK}call`] = { by: 'Abu', at: 'x' };
  assert.notEqual(step(x, 'call').state, 'done');
  x.load.plan = { ...emptyPlan(), decision: { result: 'booked', by: 'Abu', at: 'x', reason: '' } };
  assert.equal(step(x, 'call').state, 'done');
  x.load.stage = 'cancelled';
  assert.notEqual(step(x, 'call').state, 'done');
});

test('no packet needed: the packet step is done by itself', () => {
  const x = ctx();
  assert.equal(step(x, 'packet').state, 'open');
  x.load.call.terms = { ...x.load.call.terms!, packetRequired: 'no' };
  assert.equal(step(x, 'packet').state, 'done');
});

test('factoring and direct pay show their own tasks only', () => {
  const ids = (payTo: 'factoring' | 'direct') => { const x = { ...ctx(), payTo }; return [...step(x, 'invoice').tasks, ...step(x, 'send').tasks].map((t) => t.id); };
  assert.ok(ids('factoring').includes('pay.noa') && !ids('factoring').includes('pay.bank'));
  assert.ok(ids('direct').includes('pay.bank') && !ids('direct').includes('pay.noa'));
});

test('15 minutes before pickup: the broker is told, at the right time', () => {
  const x = ctx();
  x.load.call.stops = x.load.call.stops.map((s, i) => (i ? s : { ...s, date: '2026-12-22', startTime: '08:00', timeZone: 'America/Chicago' }));
  const near = getWorkflow(x).steps.flatMap((s) => s.tasks).find((t) => t.id === 'pre.near')!;
  assert.equal(new Date(near.dueAt!).toISOString(), '2026-12-22T13:45:00.000Z');
  assert.equal(newsTask('near', x.load), 'pre.near');
  assert.equal(brokerUpdateText('near', x.load, { location: 'Canyon, TX', eta: '' }), 'Load L-77: the driver is about 15 minutes from the pickup in Amarillo, TX. Now near Canyon, TX.');
});

test('a tick does not hide an invoice that was not sent or paid', () => {
  const x = ctx();
  assert.deepEqual([step(x, 'send').warning, step(x, 'money').warning], [null, null]);
  const mark = { by: 'Abu', at: 'x' };
  x.load.checks = { ...x.load.checks, [`${MAIN_MARK}send`]: mark, [`${MAIN_MARK}money`]: mark };
  assert.deepEqual([step(x, 'send').warning, step(x, 'money').warning], ['Invoice not sent yet', 'Not paid in full yet']);
});

test('a load is in one section at a time: book, move, get paid', () => {
  const { load } = ctx();
  load.stage = 'found';
  load.plan = null;
  const pod = [{ type: 'pod' as const, status: 'received' as const }];
  assert.equal(spaceOf(load, []), 'book');
  load.plan = { ...emptyPlan(), decision: { result: 'booked', by: 'Abu', at: 'x', reason: '' } };
  load.stage = 'broker_setup';
  assert.equal(spaceOf(load, []), 'move');
  // Papers alone do not end the trip, and a delivery without a POD is still being moved.
  assert.equal(spaceOf(load, pod), 'move');
  load.stage = 'delivered';
  assert.deepEqual([spaceOf(load, []), spaceOf(load, pod)], ['move', 'paid']);
  assert.equal(spaceOf({ ...load, checks: { [`${MAIN_MARK}delivery`]: { by: 'Abu', at: 'x' } } }, []), 'paid');
  assert.equal(spaceOf({ ...load, stage: 'tonu' }, []), 'paid');
  assert.equal(spaceOf({ ...load, stage: 'cancelled' }, []), 'not_booked');
  assert.equal(spaceOf({ ...load, closing: { closedAt: 'x' } as unknown as typeof load.closing }, pod), 'closed');
  assert.deepEqual([pageOf('not_booked'), pageOf('closed'), pageOf('move')], ['book', 'paid', 'move']);
});

test('every office stage belongs to exactly one section', () => {
  assert.deepEqual(SESSIONS.flatMap((x) => x.stages), LOAD_STAGES.map((x) => x.id));
});
