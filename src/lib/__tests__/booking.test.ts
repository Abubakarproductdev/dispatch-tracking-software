import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createEmptyLoadDraft } from '../defaults';
import { emptyBrokerFields, updateCarrierSetup } from '../brokers';
import { loadFromCall } from '../loads';
import {
  RC_ITEMS,
  approvalState,
  carrierDecisionFields,
  findTruckConflicts,
  getBookingBlockers,
  materialTerms,
  rcCorrectionMessage,
  rcState,
  zonedToUtc,
  type BookingContext,
} from '../booking';
import { getNextAction } from '../loadStages';
import type { CarrierApproval, LoadFields, RcCheck } from '@/types/loadRecord';

type TestLoad = LoadFields & { id: string };

function makeLoad(id = 'L1', pickupDate = '2026-12-14', deliveryDate = '2026-12-15'): TestLoad {
  const d = createEmptyLoadDraft(null, 'Abu');
  d.broker = { ...d.broker, companyName: 'XYZ Logistics', loadId: `XYZ-${id}` };
  d.stops = d.stops.map((s, i) => ({
    ...s,
    city: i === 0 ? 'Chicago' : 'Dallas',
    state: i === 0 ? 'IL' : 'TX',
    date: i === 0 ? pickupDate : deliveryDate,
    startTime: i === 0 ? '08:00' : '07:00',
    endTime: i === 0 ? '10:00' : '09:00',
    timeZone: 'America/Chicago',
  }));
  d.freight.totalWeightLbs = 8000;
  d.rate.brokerBaseRate = 2100;
  return { ...loadFromCall(d, { brokerId: 'b1', carrierId: 'c1', carrierName: 'Carrier A', truckId: 't1', truckLabel: 'Unit 26', stage: 'rc_check' }), id };
}

function approve(load: TestLoad, decision: CarrierApproval['decision'] = 'approved'): CarrierApproval {
  return { decision, carrierPerson: 'Mike (owner)', method: 'phone', approvedRate: 2100, conditions: '', recordedBy: 'Abu', at: '2026-12-11T10:00:00Z', terms: materialTerms(load) };
}

function checkedRc(load: TestLoad): RcCheck {
  return {
    receivedOn: '2026-12-11',
    items: Object.fromEntries(RC_ITEMS.map((i) => [i.id, 'matches'])),
    note: '',
    checkedBy: 'Abu',
    checkedAt: '2026-12-11T11:00:00Z',
    correctionRequestedAt: null,
    terms: materialTerms(load),
  };
}

/** A load where everything is in place for booking. */
type Ctx = BookingContext & { load: TestLoad; broker: BookingContext['broker'] };

function readyContext(load = makeLoad()): Ctx {
  load.carrierApproval = approve(load);
  load.rcCheck = checkedRc(load);
  load.checks['rc.available'] = { by: 'Abu', at: '2026-12-11T11:05:00Z' };
  return {
    load,
    broker: updateCarrierSetup(emptyBrokerFields(), 'c1', { status: 'approved' }),
    carrier: { status: 'Ready', summary: 'Ready' },
    otherLoads: [],
  };
}

test('everything in place: nothing blocks booking, and the load can move to Booked', () => {
  const ctx = readyContext();
  assert.deepEqual(getBookingBlockers(ctx), []);
  ctx.load.checks['rc.signed'] = { by: 'Abu', at: 'x' };
  // Signed is not enough: the broker must have the signed copy, and we must have saved it.
  assert.deepEqual(getNextAction(ctx).missing.map((m) => m.id), ['rc.sent_back', 'rc.stored']);
  ctx.load.checks['rc.sent_back'] = { by: 'Abu', at: 'x' };
  assert.equal(getNextAction({ ...ctx, docs: [{ type: 'rate_confirmation_signed', status: 'received' }] }).canMoveTo, 'booked');
});

test('acceptance 7: load no longer available → cannot book', () => {
  const ctx = readyContext();
  delete ctx.load.checks['rc.available'];
  assert.deepEqual(getBookingBlockers(ctx).map((b) => b.id), ['block.available']);
  ctx.load.checks['rc.signed'] = { by: 'Abu', at: 'x' };
  assert.equal(getNextAction(ctx).canMoveTo, null);
});

test('acceptance 12: carrier rejects → stage Carrier rejected, and no booking', () => {
  const ctx = readyContext();
  const fields = carrierDecisionFields(ctx.load, approve(ctx.load, 'rejected'));
  assert.equal(fields.stage, 'carrier_rejected');
  assert.equal(fields.stageBeforeException, 'rc_check');
  Object.assign(ctx.load, fields);
  assert.ok(getBookingBlockers(ctx).some((b) => b.text === 'Carrier rejected this load'));
  assert.equal(getNextAction(ctx).canMoveTo, null);
});

test('acceptance 13: rate changes after approval → approval no longer counts, re-approval needed', () => {
  const ctx = readyContext();
  ctx.load.call.rate.brokerBaseRate = 1900;
  assert.deepEqual(approvalState(ctx.load), { state: 'stale', changes: ['rate'] });
  assert.ok(getBookingBlockers(ctx).some((b) => b.id === 'block.approval' && b.text.includes('rate')));

  // After booking, a change also shows at the top of the next action.
  ctx.load.stage = 'booked';
  assert.match(getNextAction(ctx).text, /Changed since the carrier approved \(rate\)/);

  // New approval for the new terms clears it.
  ctx.load.carrierApproval = approve(ctx.load);
  assert.deepEqual(approvalState(ctx.load), { state: 'approved' });
});

test('stop time and truck changes also need a new carrier OK', () => {
  const load = makeLoad();
  load.carrierApproval = approve(load);
  load.call.stops[0].startTime = '13:00';
  load.truckId = 't2';
  assert.deepEqual(approvalState(load), { state: 'stale', changes: ['truck', 'stop 1 date/time'] });
});

test('acceptance 14: wrong RC → marked as a mistake, with a correction message for the broker', () => {
  const ctx = readyContext();
  ctx.load.rcCheck = { ...checkedRc(ctx.load), items: { ...checkedRc(ctx.load).items, rate: 'wrong', pickup: 'wrong' }, note: 'RC says $1,900' };
  assert.deepEqual(rcState(ctx.load), { state: 'wrong', wrong: ['rate', 'pickup'] });
  assert.ok(getBookingBlockers(ctx).some((b) => b.text.includes('ask the broker to correct it')));
  const msg = rcCorrectionMessage(ctx.load);
  assert.match(msg, /load XYZ-L1/);
  assert.match(msg, /^- Rate$/m);
  assert.match(msg, /Pickup address, date and time/);
  assert.match(msg, /RC says \$1,900/);
  ctx.load.stage = 'rc_check';
  assert.match(getNextAction(ctx).text, /^RC has mistakes: ask the broker to correct it/);
});

test('RC checked before a change must be checked again', () => {
  const ctx = readyContext();
  ctx.load.call.freight.totalWeightLbs = 9500;
  assert.deepEqual(rcState(ctx.load), { state: 'stale', changes: ['weight'] });
});

test('acceptance 16: same truck on an overlapping booked load → blocked', () => {
  const ctx = readyContext(makeLoad('NEW', '2026-12-15', '2026-12-16'));
  const other = { ...makeLoad('OLD', '2026-12-14', '2026-12-15'), stage: 'booked' as const };
  ctx.otherLoads = [other];
  const blockers = getBookingBlockers(ctx);
  assert.equal(blockers.length, 1);
  assert.match(blockers[0].text, /already booked on load XYZ-OLD/);
});

test('truck is free when the times do not overlap, or the other load is not booked', () => {
  const load = makeLoad('NEW', '2026-12-15', '2026-12-16');
  load.call.stops[0].startTime = '12:00'; // other load delivers 07:00–09:00 the same day
  load.call.stops[0].endTime = '14:00';
  const other = { ...makeLoad('OLD', '2026-12-14', '2026-12-15'), stage: 'in_transit' as const };
  assert.deepEqual(findTruckConflicts(load, [other]), []);
  const notBooked = { ...makeLoad('X', '2026-12-15', '2026-12-16'), stage: 'rc_check' as const };
  assert.deepEqual(findTruckConflicts(load, [notBooked]), []);
  const differentTruck = { ...makeLoad('Y', '2026-12-15', '2026-12-16'), stage: 'booked' as const, truckId: 't9' };
  assert.deepEqual(findTruckConflicts(load, [differentTruck]), []);
});

test('other blockers: no truck, carrier not ready, packet not approved', () => {
  const ctx = readyContext();
  ctx.carrier = { status: 'Not ready', summary: 'Not ready: COI missing' };
  ctx.broker = emptyBrokerFields();
  assert.deepEqual(getBookingBlockers(ctx).map((b) => b.text), [
    'Carrier is not ready to dispatch (Not ready: COI missing)',
    'Broker has not approved this carrier’s setup packet (now: Not sent)',
  ]);
  ctx.load.truckId = null;
  assert.equal(getBookingBlockers(ctx)[0].text, 'No carrier and truck assigned');
});

test('local times convert to UTC with daylight saving', () => {
  assert.equal(new Date(zonedToUtc('2026-12-14', '08:00', 'America/Chicago')).toISOString(), '2026-12-14T14:00:00.000Z');
  assert.equal(new Date(zonedToUtc('2026-07-14', '08:00', 'America/Chicago')).toISOString(), '2026-07-14T13:00:00.000Z');
});
