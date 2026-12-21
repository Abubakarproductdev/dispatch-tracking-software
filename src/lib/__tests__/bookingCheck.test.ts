import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bookingCheckBlockers, buildBookingCheck, MANUAL_CHECKS, summarize } from '../bookingCheck';
import { emptyBrokerFields } from '../brokers';
import { emptyCarrierFields } from '../carrierReadiness';
import { createEmptyLoadDraft } from '../defaults';
import { emptyDriverFields, emptyTruckFields } from '../fleet';
import { loadFromCall, withLoadDefaults } from '../loads';
import type { LoadRecord } from '@/types/loadRecord';

const NOW = Date.parse('2026-12-21T15:00:00Z');

function setup() {
  const d = createEmptyLoadDraft(null, 'Abu');
  d.stops = d.stops.map((s, i) => ({ ...s, city: i ? 'Atlanta' : 'Dallas', state: i ? 'GA' : 'TX', streetAddress: '1 Main St', date: i ? '2026-12-23' : '2026-12-22', startTime: '08:00', appointmentConfirmed: 'yes' as const }));
  d.freight.commodity = 'Paper rolls';
  d.freight.totalWeightLbs = 40000;
  d.freight.pallets = 20;
  d.loadBasics.equipmentRequired = 'dry_van';
  const load = withLoadDefaults({ ...loadFromCall(d, { brokerId: 'b1', carrierId: 'c1', carrierName: 'A', truckId: 't1', truckLabel: 'Unit 1', stage: 'rc_check' }), id: 'L1', createdAt: '', updatedAt: '' } as LoadRecord);
  const carrier = { ...emptyCarrierFields(), mcNumber: '123', dotNumber: '456', authorityResult: 'active' as const, authorityCheckedOn: '2026-12-20' };
  carrier.documents = { ...carrier.documents, coi: { ...carrier.documents.coi, status: 'checked', expiresOn: '2027-06-01' } };
  const broker = { ...emptyBrokerFields(), companyName: 'ABC Logistics', mcNumber: '999', authorityResult: 'active' as const, mainPhone: '555', mainEmail: 'a@b.c', paymentTermsDays: 30, carrierSetups: [{ carrierId: 'c1', status: 'approved' as const, sentOn: null, sentBy: '', sentTo: '', responseOn: null, note: '' }] };
  const truck = { ...emptyTruckFields(), equipment: 'dry_van' as const, maxPayloadLbs: 44000, status: 'available' as const, unitNumber: '1' };
  const driver = { ...emptyDriverFields(), name: 'Sam', status: 'available' as const };
  return { load, carrier, broker, truck, driver, today: '2026-12-21', now: NOW };
}

test('booking check: expired insurance and overweight are RED and cannot be excepted', () => {
  const x = setup();
  x.carrier.documents.coi = { ...x.carrier.documents.coi, expiresOn: '2026-12-22' }; // ends before delivery
  x.load.call.freight.totalWeightLbs = 46000;
  x.load.bookingOverrides = { 'carrier.insurance': { reason: 'agent says fine', authorizedBy: 'Boss', by: 'Abu', at: 'x' } };
  const items = buildBookingCheck(x);
  const ins = items.find((i) => i.id === 'carrier.insurance')!;
  assert.equal(ins.light, 'red');
  assert.equal(ins.override, null);
  assert.equal(items.find((i) => i.id === 'carrier.capacity')!.light, 'red');
  assert.ok(bookingCheckBlockers(items).some((b) => b.id === 'block.check.carrier.insurance'));
});

test('booking check: manual ticks turn green, an allowed exception passes a non-safety check', () => {
  const x = setup();
  x.load.hos = { driveHoursLeft: 9, dutyHoursLeft: 12, cycleHoursLeft: 50, source: 'eld_screen', at: '2026-12-21T14:00:00Z', by: 'Abu', note: '' };
  let s = summarize(buildBookingCheck(x));
  assert.deepEqual(s.blocking.map((i) => i.id).sort(), ['broker.credit']);
  x.load.checks = { ...x.load.checks, [MANUAL_CHECKS.brokerCredit]: { by: 'Abu', at: 'x' } };
  assert.equal(summarize(buildBookingCheck(x)).blocking.length, 0);

  x.load.call.stops[1].startTime = '';
  x.load.call.stops[1].fcfs = 'no';
  s = summarize(buildBookingCheck(x));
  assert.deepEqual(s.blocking.map((i) => i.id), ['load.times']);
  x.load.bookingOverrides = { 'load.times': { reason: 'Broker emails the delivery time today', authorizedBy: 'Boss', by: 'Abu', at: 'x' } };
  assert.equal(summarize(buildBookingCheck(x)).blocking.length, 0);
});

test('booking check: hours not asked, or too few, block booking', () => {
  const x = setup();
  assert.equal(buildBookingCheck(x).find((i) => i.id === 'carrier.hours')!.light, 'yellow');
  x.load.hos = { driveHoursLeft: 0.5, dutyHoursLeft: 3, cycleHoursLeft: 20, source: 'eld_screen', at: '2026-12-21T14:00:00Z', by: 'Abu', note: '' };
  const hours = buildBookingCheck(x).find((i) => i.id === 'carrier.hours')!;
  assert.equal(hours.light, 'red');
  assert.equal(hours.overridable, false);
});
