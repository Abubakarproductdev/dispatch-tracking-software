import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createEmptyLoadDraft } from '../defaults';
import { loadFromCall } from '../loads';
import { buildDashboard, realStage, weekRange } from '../dashboard';
import { emptyCarrierFields } from '../carrierReadiness';
import { newProblem } from '../problems';
import { emptyTracking } from '../tracking';
import type { LoadRecord, LoadStage } from '@/types/loadRecord';
import type { CallRecord } from '@/types/call';
import type { Invoice } from '@/types/invoice';

const NOW = Date.parse('2026-12-14T15:00:00Z'); // 9:00 AM in Chicago
const TODAY = '2026-12-14';

function load(id: string, stage: LoadStage, pickup = { date: '2026-12-14', time: '10:00' }): LoadRecord {
  const d = createEmptyLoadDraft(null, 'Abu');
  d.broker.loadId = id;
  d.stops = d.stops.map((s, i) => ({ ...s, city: i ? 'Dallas' : 'Chicago', state: i ? 'TX' : 'IL', date: i ? '2026-12-15' : pickup.date, startTime: i ? '08:00' : pickup.time, timeZone: 'America/Chicago' }));
  d.rate.brokerBaseRate = 2000;
  d.miles.loadedMiles = 1000;
  return { ...loadFromCall(d, { brokerId: null, carrierId: 'c1', carrierName: 'A', truckId: 't1', truckLabel: 'Unit 1', stage }), id, createdAt: '2026-12-13T00:00:00Z', updatedAt: '2026-12-14T09:00:00Z' };
}

test('weekRange is Monday to next Monday', () => {
  assert.deepEqual(weekRange('2026-12-14'), { from: '2026-12-14', to: '2026-12-21' }); // a Monday
  assert.deepEqual(weekRange('2026-12-20'), { from: '2026-12-14', to: '2026-12-21' }); // Sunday
});

test('Step 14: the dashboard lists today’s work and simple numbers', () => {
  const waiting = load('W1', 'waiting_carrier_ok', { date: '2026-12-20', time: '08:00' });
  const rc = load('R1', 'rc_check', { date: '2026-12-20', time: '08:00' });
  const soon = load('B1', 'booked'); // pickup 10:00 Chicago = in 1 h
  const later = load('B2', 'driver_sheet_sent', { date: '2026-12-14', time: '18:00' }); // in 9 h
  const road = load('T1', 'in_transit');
  road.tracking = { updates: [{ id: 'u', at: '2026-12-14T09:00:00Z', recordedAt: 'x', by: 'Abu', status: 'in_transit', stopIndex: null, source: 'driver_call', location: '', eta: '', note: '', brokerUpdated: false }], stopTimes: {}, bol: null, checkCallHours: 4 };
  const delivered = load('D1', 'delivered');
  const cancelled = load('C1', 'cancelled');

  const inv: Invoice = {
    id: 'i1', createdAt: 'x', updatedAt: 'x', invoiceNumber: 'INV-1', loadId: 'X', loadNumber: 'X', carrierId: 'c1', carrierName: 'A', brokerId: null, brokerName: 'XYZ',
    lines: [{ id: 'l', kind: 'linehaul', description: '', amount: 1000, problemId: null }], payTo: { kind: 'carrier', name: 'A', details: '' }, createdBy: 'Abu',
    sentAt: '2026-11-01T00:00:00Z', sentTo: 'broker', sentChannel: 'email', sentToAddress: '', sentBy: 'Abu', dueDate: '2026-12-01', payments: [], shortPaid: false, shortPaidProblemId: null, notes: '',
  };
  const problem = { ...newProblem('breakdown', { loadId: 'T1', loadNumber: 'T1', carrierId: 'c1', carrierName: 'A', truckId: 't1', reportedBy: 'Abu', reportedAt: 'x', location: '', description: '', owner: 'Abu', dueAt: '2026-12-14T14:00:00Z' }), id: 'p1', createdAt: 'x', updatedAt: 'x' };
  const carrier = { ...emptyCarrierFields(), id: 'c1', createdAt: 'x', updatedAt: 'x', companyName: 'A Trucking' };
  carrier.documents = { ...carrier.documents, coi: { status: 'checked', expiresOn: '2026-12-20', note: '' } };

  const d = buildDashboard({ loads: [waiting, rc, soon, later, road, delivered, cancelled], problems: [problem], invoices: [inv], documents: [], carriers: [carrier], drivers: [] }, NOW, TODAY);

  assert.deepEqual(d.waitingCarrierOk.map((i) => i.title), ['Load W1']);
  assert.deepEqual(d.rcToCheck.map((i) => i.detail), ['RC not received yet']);
  assert.deepEqual(d.pickups.within2.map((i) => i.title), ['Load B1']);
  assert.deepEqual(d.pickups.within12.map((i) => i.title), ['Load B2']);
  assert.deepEqual(d.noUpdate.map((i) => i.title), ['Load T1'], 'last update 6 h ago');
  assert.equal(d.openProblems[0].title, 'Breakdown (tire, engine, transmission, reefer)');
  assert.match(d.openProblems[0].detail, /OVERDUE/);
  assert.deepEqual(d.deliveredNoPod.map((i) => i.detail), ['Delivered / POD pending']);
  assert.deepEqual(d.invoicesNotSent.map((i) => i.title), ['Load D1']);
  assert.deepEqual(d.invoicesOverdue.map((i) => i.title), ['Invoice INV-1']);
  assert.deepEqual(d.expiring.map((i) => i.detail), ['expires in 6 days']);
  // This week: booked or later, not cancelled: B1, B2, T1, D1 = 4 loads × $2,000; 4,000 loaded miles.
  assert.deepEqual(d.numbers, { loadsThisWeek: 4, grossRevenue: 8000, avgRatePerMile: 2, milesCounted: 4000, owed: 1000 });
});

test('late steps and promised call-backs are on the dashboard', () => {
  const data = { problems: [], invoices: [], documents: [], carriers: [], drivers: [] };
  // Pickup was at 10:00 in Chicago; it is 11 hours later and the driver never arrived.
  const late = { ...load('B1', 'going_to_pickup') };
  const at = (hours: number) => new Date(NOW + hours * 3_600_000).toISOString();
  const call = (id: string, followUpAt: string) => ({ id, kind: 'broker', status: 'done', title: id, followUpAt, followUpDone: false }) as unknown as CallRecord;
  const d = buildDashboard({ ...data, loads: [late], calls: [call('old', at(-1)), call('today', at(3)), call('next week', at(100))] }, NOW, TODAY);
  assert.deepEqual(d.callBacks.map((c) => [c.title, Boolean(c.urgent)]), [['old', true], ['today', false]]);
  const tonight = buildDashboard({ ...data, loads: [late] }, NOW + 11 * 3_600_000, TODAY);
  assert.equal(tonight.lateTasks.length, 1);
  assert.match(tonight.lateTasks[0].title, /^Load B1: /);
  assert.deepEqual(buildDashboard({ ...data, loads: [load('P', 'paid')] }, NOW + 11 * 3_600_000, TODAY).lateTasks, []);
});

test('a delivered truck counts as delivered even when the paperwork is behind', () => {
  const l = load('L9', 'rc_check');
  const update = { id: 'u', at: '2026-12-14T09:00:00Z', recordedAt: '2026-12-14T09:00:00Z', by: 'Abu', status: 'delivered' } as unknown as NonNullable<LoadRecord['tracking']>['updates'][number];
  const done = { ...l, tracking: { ...emptyTracking(), updates: [update] } };
  assert.deepEqual([realStage(l), realStage(done), realStage({ ...done, stage: 'cancelled' })], ['rc_check', 'delivered', 'cancelled']);
  const d = buildDashboard({ loads: [done], problems: [], invoices: [], documents: [], carriers: [], drivers: [] }, Date.parse('2026-12-14T12:00:00Z'), '2026-12-14');
  assert.equal(d.deliveredNoPod.length, 1);
});
