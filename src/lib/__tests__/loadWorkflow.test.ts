import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildBookingCheck } from '../bookingCheck';
import { createEmptyLoadDraft } from '../defaults';
import { checkLabel } from '../loadStages';
import { loadFromCall } from '../loads';
import { WORKFLOW, emptyTaskMark, getWorkflow, type WorkflowContext } from '../loadWorkflow';
import { addUpdate } from '../tracking';
import type { LoadFields, LoadStage, TrackingStatus } from '@/types/loadRecord';

const NOW = Date.parse('2026-12-14T12:00:00Z');

function ctx(stage: LoadStage, change: (l: LoadFields) => void = () => undefined, extra: Partial<WorkflowContext> = {}): WorkflowContext {
  const d = createEmptyLoadDraft(null, 'Abu');
  d.broker = { ...d.broker, companyName: 'XYZ', contactName: 'Anna', phone: '1', loadId: 'XYZ-1' };
  d.stops = d.stops.map((s, i) => ({ ...s, streetAddress: '1 Main', city: i ? 'Dallas' : 'Chicago', state: i ? 'TX' : 'IL', date: i ? '2026-12-16' : '2026-12-14', startTime: '14:00', endTime: '', timeZone: 'America/Chicago' }));
  d.freight = { ...d.freight, commodity: 'Paper', totalWeightLbs: 20000 };
  d.accessorials.detention = { ...d.accessorials.detention, amount: '$50', freeTimeHours: '2' };
  const load = loadFromCall(d, { brokerId: 'b', carrierId: 'c', carrierName: 'C', truckId: 't', truckLabel: 'Unit 1', stage });
  change(load);
  return { load: { ...load, id: 'L' }, broker: null, docs: [], now: NOW, ...extra };
}
const all = (x: WorkflowContext) => getWorkflow(x).steps.flatMap((s) => s.tasks);
const task = (x: WorkflowContext, id: string) => all(x).find((t) => t.id === id);
const track = (l: LoadFields, status: TrackingStatus, at: string, stopIndex: number | null = null) => {
  l.tracking = addUpdate(l.tracking, { id: `${status}${at}`, at, recordedAt: at, by: 'Abu', status, stopIndex, source: 'driver_call', location: 'x', eta: '', note: '', brokerUpdated: false });
};

test('nine steps, unique task ids, every task explained, ticks shared with the stage checklist', () => {
  assert.deepEqual(WORKFLOW.map((s) => s.id), [1, 2, 3, 4, 5, 6, 7, 8, 9]);
  const tasks = WORKFLOW.flatMap((s) => s.tasks);
  assert.equal(new Set(tasks.map((t) => t.id)).size, tasks.length);
  assert.ok(tasks.length >= 80);
  for (const t of tasks) {
    assert.ok(t.description.length > 5, t.id);
    if (t.check) assert.notEqual(checkLabel(t.check), t.check, `${t.check} is a real checklist item`);
  }
});

test('a new load: current step pending, later steps not started, data counts as done', () => {
  const x = ctx('found');
  const w = getWorkflow(x);
  assert.equal(w.current, 1);
  assert.equal(task(x, 'info.addresses')!.status, 'completed');
  assert.equal(task(x, 'info.fit')!.status, 'pending');
  assert.equal(task(x, 'go.broker')!.status, 'not_started');
  assert.ok(w.now.length > 0 && w.next.every((t) => t.step === 2));
});

test('a skipped task in an earlier step needs attention and stays visible', () => {
  const w = getWorkflow(ctx('booked'));
  assert.ok(w.missing.some((t) => t.id === 'info.fit'));
  assert.equal(w.steps[0].state, 'missing');
  assert.ok(!w.missing.some((t) => t.optional));
});

test('marks: waiting, done by hand, not needed', () => {
  const x = ctx('found', (l) => {
    l.tasks['info.broker_checked'] = { ...emptyTaskMark(), status: 'waiting_broker' };
    l.tasks['info.route'] = { ...emptyTaskMark(), status: 'completed', doneAt: 'x', doneBy: 'Abu' };
    l.tasks['info.extras'] = { ...emptyTaskMark(), status: 'not_needed' };
    // Everything can be ticked by hand. The booking check still looks at the data itself.
    l.call.stops[0].streetAddress = '';
    l.tasks['info.addresses'] = { ...emptyTaskMark(), status: 'completed' };
  });
  assert.equal(task(x, 'info.broker_checked')!.status, 'waiting_broker');
  assert.deepEqual([task(x, 'info.route')!.status, task(x, 'info.route')!.doneBy], ['completed', 'Abu']);
  assert.equal(task(x, 'info.addresses')!.done, true);
  const checks = buildBookingCheck({ load: { ...x.load, hos: null, bookingOverrides: {} } as never, carrier: null, broker: null, truck: null, driver: null, today: '2026-12-14', now: NOW });
  assert.notEqual(checks.find((c) => c.id === 'load.addresses')!.light, 'green');
});

test('late things turn "Delayed" by themselves, also with an own reminder', () => {
  // Pickup 14:00 in Chicago = 20:00 UTC. At 21:00 UTC the driver has still not arrived.
  const late = ctx('going_to_pickup', (l) => track(l, 'going_to_pickup', '2026-12-14T15:00:00Z'), { now: Date.parse('2026-12-14T21:00:00Z') });
  assert.equal(task(late, 'pre.arrived')!.status, 'delayed');
  assert.ok(getWorkflow(late).delayed.some((t) => t.id === 'pre.arrived'));
  const own = ctx('found', (l) => { l.tasks['info.route'] = { ...emptyTaskMark(), dueAt: '2026-12-14T11:00:00Z' }; });
  assert.equal(task(own, 'info.route')!.status, 'delayed');
});

test('detention: warn before free time ends; no claim when the driver left in time', () => {
  const waiting = ctx('going_to_pickup', (l) => track(l, 'at_pickup', '2026-12-14T09:00:00Z', 0));
  assert.equal(task(waiting, 'pre.detention')!.status, 'delayed');
  assert.equal(task(ctx('going_to_pickup', (l) => track(l, 'at_pickup', '2026-12-14T11:00:00Z', 0)), 'pre.detention')!.dueAt, Date.parse('2026-12-14T12:30:00Z'));
  const left = (out: string) => ctx('loaded', (l) => { track(l, 'at_pickup', '2026-12-14T07:00:00Z', 0); track(l, 'loaded', out, 0); });
  assert.equal(task(left('2026-12-14T08:30:00Z'), 'post.detention'), undefined);
  assert.ok(task(left('2026-12-14T11:30:00Z'), 'post.detention'));
});

test('hours: a driver report counts for 24 hours only', () => {
  const hos = (at: string) => ctx('in_transit', (l) => { l.hos = { driveHoursLeft: 5, dutyHoursLeft: 6, cycleHoursLeft: 30, source: 'eld_screen', at, by: 'Abu', note: '' }; });
  assert.equal(task(hos('2026-12-14T08:00:00Z'), 'go.hours')!.done, true);
  assert.equal(task(hos('2026-12-12T08:00:00Z'), 'go.hours')!.done, false);
});

test('step 9 starts when the POD is in and checked, and the broker knows; papers and payment follow', () => {
  const delivered = (docs: WorkflowContext['docs'], ticked = true) => ctx('delivered', (l) => {
    track(l, 'at_delivery', '2026-12-14T10:00:00Z', 1);
    track(l, 'delivered', '2026-12-14T11:00:00Z', 1);
    for (const t of ticked ? WORKFLOW[7].tasks.filter((t) => !t.auto) : []) l.tasks[t.id] = { ...emptyTaskMark(), status: 'completed' };
  }, { docs });
  assert.equal(getWorkflow(delivered([{ type: 'pod', status: 'received' }], false)).current, 8, 'the POD must be checked for damage notes first');
  assert.equal(getWorkflow(delivered([])).current, 8);
  const w = getWorkflow(delivered([{ type: 'pod', status: 'received' }]));
  assert.equal(w.current, 9);
  assert.ok(w.now.some((t) => t.id === 'pay.files'), 'the rate confirmation is still missing');
});

test('messages are filled from the load, unknown parts stay in brackets', () => {
  const x = ctx('rc_check');
  assert.match(task(x, 'rc.request')!.message!.text, /^Hi Anna, please send the rate confirmation for load XYZ-1, Chicago, IL to Dallas, TX/);
  assert.match(task(ctx('booked'), 'tell.broker_driver')!.message!.text, /\[name\]/);
});

test('cancelled and paid loads stop asking for things', () => {
  for (const stage of ['cancelled', 'paid'] as const) {
    const w = getWorkflow(ctx(stage, (l) => { l.stageBeforeException = 'booked'; }));
    assert.equal(w.now.length + w.delayed.length + w.missing.length + w.next.length, 0);
  }
});

test('driver has everything: the page moves on to the pickup', () => {
  assert.equal(getWorkflow(ctx('driver_sheet_sent')).current, 4);
  const ready = ctx('driver_sheet_sent', (l) => {
    for (const t of WORKFLOW[3].tasks) l.tasks[t.id] = { ...emptyTaskMark(), status: 'not_needed' };
  });
  assert.equal(getWorkflow(ready).current, 5);
});
