import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findTruckConflicts, isTruckBusy, materialTerms } from '../booking';
import type { BookingCheckItem } from '../bookingCheck';
import { bookGate, bookProblems, emptyPlan, isBooked, realisticRate, timeLeft, tripFit } from '../deal';
import { createEmptyLoadDraft } from '../defaults';
import { getNextAction } from '../loadStages';
import { loadFromCall, withLoadDefaults } from '../loads';
import { rateStats } from '../market';
import { tripKey } from '../routing/trip';
import type { LoadRecord, RouteOption } from '@/types/loadRecord';
import type { TripAnswer } from '@/types/trip';

function make(stage: LoadRecord['stage'] = 'found', id = 'L1'): LoadRecord {
  const d = createEmptyLoadDraft(null, 'Abu');
  d.broker = { ...d.broker, companyName: 'XYZ', loadId: id };
  d.rate = { ...d.rate, brokerBaseRate: 2000 };
  d.stops = d.stops.map((s, i) => ({ ...s, city: i ? 'Denver' : 'Dallas', state: i ? 'CO' : 'TX', date: i ? '2026-12-23' : '2026-12-22', startTime: i ? '12:00' : '08:00', endTime: i ? '14:00' : '', timeZone: 'America/Chicago' }));
  return withLoadDefaults({ ...loadFromCall(d, { brokerId: null, carrierId: 'c1', carrierName: 'A', truckId: 't1', truckLabel: 'Unit 1', stage }), id, createdAt: '', updatedAt: '' } as LoadRecord);
}
const item = (id: string, light: BookingCheckItem['light'], critical = true) => ({ id, light, critical, label: id, detail: 'd', fix: 'f', group: 'load', override: null }) as unknown as BookingCheckItem;

test('time between pickup and delivery includes loading, breaks and sleep', () => {
  const { call } = make();
  const near = tripFit(call, 300, 50)!;
  assert.equal(near.driveMinutes, 360);
  // 08:00 + 2 h loading + 6 h driving, due 14:00 the next day.
  assert.deepEqual([near.breaks, near.rests, near.spare], [0, 0, 22 * 60]);
  const far = tripFit(call, 1100, 50)!;
  assert.ok(far.rests >= 1 && far.spare < 0);
  assert.equal(tripFit(call, null, 50), null);
  assert.equal(tripFit({ stops: call.stops.map((s) => ({ ...s, startTime: '', endTime: '' })) }, 300, 50), null);
});

test('time left: the map answer counts, until the load changes', () => {
  const load = make();
  load.call.miles.loadedMiles = 300;
  assert.equal(timeLeft(load), 22 * 60);
  const trip = { from: 'Dallas, TX', kind: 'semi', driveHoursLeft: null, pickupSpare: 40, key: tripKey(load.call, 'Dallas, TX', 'semi', null) } as TripAnswer;
  const route = (spare: number | null) => [{ id: 'a', name: 'I-25', via: '', miles: 300, tolls: 0, weather: null, facts: { spare } }] as unknown as RouteOption[];
  const plan = (pickupSpare: number | null, spare: number | null) => ({ ...load, plan: { ...emptyPlan(), trip: { ...trip, pickupSpare }, routes: route(spare), chosenRouteId: 'a' } });
  assert.equal(timeLeft(plan(40, 90)), 40);
  assert.equal(timeLeft(plan(40, -5)), -5);
  // Late at the pickup is a no, even when the delivery time is not known.
  assert.equal(timeLeft(plan(-10, null)), -10);
  assert.equal(timeLeft(plan(40, null)), null);
  const moved = plan(40, 90);
  moved.call = { ...moved.call, stops: moved.call.stops.map((s) => ({ ...s, startTime: '06:00' })) };
  assert.equal(timeLeft(moved), null);
});

test('realistic rate only comes from typed or own numbers', () => {
  const none = rateStats([]);
  const empty = { marketLowPerLoadedMile: null, marketAvgPerLoadedMile: null, marketHighPerLoadedMile: null };
  assert.equal(realisticRate(empty, none), null);
  assert.deepEqual(realisticRate({ ...empty, marketLowPerLoadedMile: 2.1, marketHighPerLoadedMile: 2.6 }, none), { low: 2.1, high: 2.6, source: 'board', count: 2 });
  assert.equal(realisticRate(empty, { ...none, low: 1.9, high: 2.2, withRate: 3 })?.source, 'own');
});

test('Book: red stops it, unknown is kept for later, the packet comes after', () => {
  const load = make();
  load.checks['found.fit'] = { by: 'Abu', at: 'x' };
  const gate = bookGate(load, [item('load.weight', 'red'), item('carrier.hours', 'yellow'), item('broker.packet', 'red'), item('broker.mc', 'yellow'), item('load.stops', 'red', false), item('load.times', 'green')]);
  assert.deepEqual(gate.stop.map((s) => s.id), ['load.weight', 'broker.mc']);
  assert.deepEqual(gate.later.map((s) => s.id), ['carrier.hours', 'broker.packet']);
  const empty = { ...load, checks: {}, call: { ...load.call, rate: { ...load.call.rate, brokerBaseRate: null } } };
  assert.deepEqual(bookGate(empty, [], [{ brokerLoadNumber: 'X' }]).stop.map((s) => s.id), ['deal.rate', 'deal.fit', 'deal.clash']);
});

test('Book needs a yes to exactly these terms', () => {
  const load = make();
  const clear = { stop: [], later: [] };
  assert.equal(bookProblems(load, clear).length, 1);
  load.carrierApproval = { decision: 'approved', carrierPerson: 'Sam', method: 'phone', approvedRate: 2000, conditions: '', recordedBy: 'Abu', at: 'x', terms: materialTerms(load) };
  assert.deepEqual(bookProblems(load, clear), []);
  load.call = { ...load.call, rate: { ...load.call.rate, brokerBaseRate: 1500 } };
  assert.equal(bookProblems(load, clear).length, 1);
});

test('the truck is taken from the moment of Book, and free again after Don’t book', () => {
  const mine = make('found', 'A');
  const other = make('broker_setup', 'B');
  assert.equal(isTruckBusy(other), false);
  other.plan = { ...emptyPlan(), decision: { result: 'booked', by: 'Abu', at: 'x', reason: '' } };
  assert.ok(isBooked(other) && isTruckBusy(other));
  assert.equal(findTruckConflicts(mine, [other]).length, 1);
  other.stage = 'cancelled';
  assert.ok(!isBooked(other) && !isTruckBusy(other));
});

test('stages: the load waits for Book, and goes past the packet when none is needed', () => {
  const load = make('waiting_carrier_ok');
  load.checks['carrier_ok.sent'] = { by: 'Abu', at: 'x' };
  load.carrierApproval = { decision: 'approved', carrierPerson: 'Sam', method: 'phone', approvedRate: 2000, conditions: '', recordedBy: 'Abu', at: 'x', terms: materialTerms(load) };
  assert.equal(getNextAction({ load, broker: null }).canMoveTo, null);
  load.plan = { ...emptyPlan(), decision: { result: 'booked', by: 'Abu', at: 'x', reason: '' } };
  assert.equal(getNextAction({ load, broker: null }).canMoveTo, 'broker_setup');
  load.stage = 'broker_setup';
  load.brokerId = 'b1';
  const broker = { carrierSetups: [] };
  assert.equal(getNextAction({ load, broker }).canMoveTo, null);
  load.call.terms = { ...load.call.terms!, packetRequired: 'no' };
  assert.equal(getNextAction({ load, broker }).canMoveTo, 'rc_check');
});
