import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_TRUCK_PROFILES, createEmptyLoadDraft } from '@/lib/defaults';
import { checkTruckCompatibility } from '@/lib/compatibility';
import {
  emptyDriverFields,
  emptyTruckFields,
  fromTruckProfile,
  getDriverWarnings,
  getTruckWarnings,
  toTruckProfile,
  truckLabel,
} from '../fleet';
import type { TruckFields } from '@/types/fleet';

const TODAY = '2026-12-10';

function boxTruck26(): TruckFields & { id: string } {
  return {
    ...emptyTruckFields(),
    id: 'truck-1',
    carrierId: 'carrier-1',
    unitNumber: 'Unit 26',
    equipment: 'box_truck',
    lengthFeet: 26,
    maxPayloadLbs: 10000,
    hasLiftgate: true,
    liftgateCapacityLbs: 2500,
  };
}

test('plan test: a 26 ft box truck with 10,000 lb payload warns on a 12,000 lb load', () => {
  const profile = toTruckProfile(boxTruck26(), 'Test Freight LLC');
  const draft = createEmptyLoadDraft(profile);
  draft.freight.totalWeightLbs = 12000;

  const issues = checkTruckCompatibility(draft, profile);
  const weight = issues.find((i) => i.id === 'weight-exceeded');
  assert.ok(weight, 'expected a weight warning');
  assert.match(weight.message, /12,000 lbs.*10,000 lbs/);
});

test('the same truck has no weight warning on a 9,000 lb load', () => {
  const profile = toTruckProfile(boxTruck26(), 'Test Freight LLC');
  const draft = createEmptyLoadDraft(profile);
  draft.freight.totalWeightLbs = 9000;
  assert.equal(checkTruckCompatibility(draft, profile).some((i) => i.id === 'weight-exceeded'), false);
});

test('truck label reads like the Call Desk labels', () => {
  assert.equal(truckLabel(boxTruck26()), 'Unit 26 — 26ft Box / Straight Truck');
  assert.equal(truckLabel({ unitNumber: 'PO-1', lengthFeet: null, equipment: 'power_only' }), 'PO-1 — Power Only');
});

test('a complete truck has no warnings', () => {
  assert.deepEqual(getTruckWarnings(boxTruck26()), []);
});

test('unknown payload is reported, never guessed', () => {
  const t = boxTruck26();
  t.maxPayloadLbs = null;
  assert.ok(getTruckWarnings(t).includes('Max payload unknown: weight checks cannot run'));
});

test('reefer needs a temperature range; power only needs no length or payload', () => {
  const reefer = { ...boxTruck26(), equipment: 'reefer' as const, lengthFeet: 53, maxPayloadLbs: 44000, hasLiftgate: false };
  assert.deepEqual(getTruckWarnings(reefer), ['Reefer temperature range unknown']);

  const powerOnly = { ...boxTruck26(), equipment: 'power_only' as const, lengthFeet: null, maxPayloadLbs: null, hasLiftgate: false };
  assert.deepEqual(getTruckWarnings(powerOnly), []);
});

test('importing a Call Desk profile keeps all its numbers', () => {
  const sample = DEFAULT_TRUCK_PROFILES[0];
  const imported = fromTruckProfile(sample, 'carrier-9');
  assert.equal(imported.unitNumber, 'Unit 104');
  assert.equal(imported.maxPayloadLbs, sample.maxPayloadLbs);
  assert.equal(imported.minTargetPerTotalMile, sample.minTargetPerTotalMile);
  assert.equal(imported.carrierId, 'carrier-9');

  const roundTrip = toTruckProfile({ ...imported, id: 'x' }, sample.carrierName);
  assert.equal(roundTrip.maxPayloadLbs, sample.maxPayloadLbs);
  assert.equal(roundTrip.equipment, sample.equipment);
});

test('driver warnings: expired CDL, medical card soon, truck from another carrier', () => {
  const driver = {
    ...emptyDriverFields(),
    name: 'Sam',
    phone: '555-0100',
    carrierId: 'carrier-2',
    assignedTruckId: 'truck-1',
    cdlClass: 'A' as const,
    cdlExpiresOn: '2026-12-01',
    medicalCardExpiresOn: '2026-12-20',
  };
  assert.deepEqual(getDriverWarnings(driver, boxTruck26(), TODAY), [
    'Assigned truck belongs to a different carrier',
    'CDL expired on 2026-12-01',
    'Medical card expires in 10 days (2026-12-20)',
  ]);
});

test('a complete driver has no warnings', () => {
  const driver = {
    ...emptyDriverFields(),
    name: 'Sam',
    phone: '555-0100',
    carrierId: 'carrier-1',
    assignedTruckId: 'truck-1',
    cdlClass: 'B' as const,
    cdlExpiresOn: '2028-01-01',
  };
  assert.deepEqual(getDriverWarnings(driver, boxTruck26(), TODAY), []);
});
