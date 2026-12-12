import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createRecord, listActivity, listRecords, updateRecord } from '../db';
import { createEmptyLoadDraft } from '../defaults';
import { emptyTruckFields } from '../fleet';
import { findMatchingBroker, normalizeMc, routeSummary } from '../loads';
import { saveLoadFromCallDesk } from '../saveFromCallDesk';
import type { LoadDraft } from '@/types/load';
import type { Broker } from '@/types/broker';

let tempDir: string;

before(async () => {
  tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'dispatch-desk-loads-'));
  process.env.DISPATCH_DATA_DIR = tempDir;
});

after(async () => {
  delete process.env.DISPATCH_DATA_DIR;
  await fs.rm(tempDir, { recursive: true, force: true });
});

function filledCall(truckId: string): LoadDraft {
  const d = createEmptyLoadDraft(null, 'Abu');
  d.selectedTruckId = truckId;
  d.callNotes = 'Broker said dock closes at 3 PM';
  d.broker = { ...d.broker, companyName: 'XYZ Logistics', mcNumber: 'MC-555555', contactName: 'Jo', phone: '555-0123', loadId: 'XYZ-9001' };
  d.freight = { ...d.freight, commodity: 'Paper rolls', totalWeightLbs: 8000, pallets: 10 };
  d.stops[0] = { ...d.stops[0], city: 'Chicago', state: 'IL', facilityName: 'Shipper A' };
  d.stops[d.stops.length - 1] = { ...d.stops[d.stops.length - 1], city: 'Dallas', state: 'TX' };
  d.miles = { ...d.miles, loadedMiles: 925, deadheadToPickup: 40 };
  d.rate = { ...d.rate, brokerBaseRate: 2100, fuelSurcharge: 150 };
  d.lumper = { ...d.lumper, expected: 'yes', estimatedAmount: 175 };
  d.accessorials.detention = { ...d.accessorials.detention, applies: 'yes', amount: '50/hr', freeTimeHours: '2' };
  return d;
}

test('MC numbers match however they are typed', () => {
  assert.equal(normalizeMc('MC-0123456'), '123456');
  assert.equal(normalizeMc('mc 123456'), '123456');
});

test('broker matching: MC first, name only when neither has an MC', () => {
  const brokers = [
    { id: 'a', companyName: 'XYZ Logistics', mcNumber: '111' },
    { id: 'b', companyName: 'ABC Freight, LLC', mcNumber: '' },
  ];
  assert.equal(findMatchingBroker(brokers, { companyName: 'Other name', mcNumber: 'MC 111' })?.id, 'a');
  assert.equal(findMatchingBroker(brokers, { companyName: 'abc freight llc', mcNumber: '' })?.id, 'b');
  // Same name but a different MC is a different broker.
  assert.equal(findMatchingBroker(brokers, { companyName: 'XYZ Logistics', mcNumber: '999' }), null);
});

test('plan test: a filled call becomes a load with all the same details', async () => {
  const carrier = await createRecord('carriers', { companyName: 'Carrier A Trucking' });
  const truck = await createRecord('trucks', { ...emptyTruckFields(), carrierId: carrier.id, unitNumber: '26', equipment: 'box_truck', lengthFeet: 26 });
  const call = filledCall(truck.id);

  const result = await saveLoadFromCallDesk(call);
  const load = result.load;

  assert.equal(result.updatedExisting, false);
  assert.equal(load.stage, 'found');
  assert.equal(load.brokerLoadNumber, 'XYZ-9001');
  assert.equal(load.carrierId, carrier.id);
  assert.equal(load.carrierName, 'Carrier A Trucking');
  assert.equal(load.truckId, truck.id);
  assert.equal(load.dispatcherName, 'Abu');

  // Every section typed on the call is in the load, unchanged.
  for (const key of ['broker', 'freight', 'stops', 'miles', 'rate', 'lumper', 'accessorials', 'tracking', 'loadingChecklist', 'loadBasics', 'callNotes'] as const) {
    assert.deepEqual(load.call[key], call[key], `${key} should be copied`);
  }
  assert.equal(routeSummary(load.call), 'Chicago, IL → Dallas, TX');

  // The broker was created from the call, with the contact.
  assert.deepEqual(result.broker && { name: result.broker.name, created: result.broker.created }, { name: 'XYZ Logistics', created: true });
  const [broker] = (await listRecords('brokers')) as Broker[];
  assert.equal(broker.mcNumber, 'MC-555555');
  assert.equal(broker.contacts[0].name, 'Jo');
  assert.equal(load.brokerId, broker.id);
});

test('saving the same call again updates the same load and reuses the broker', async () => {
  const [truck] = await listRecords('trucks');
  const call = filledCall(truck.id);
  const first = await saveLoadFromCallDesk(call);
  call.rate.brokerBaseRate = 2300;
  const second = await saveLoadFromCallDesk(call);

  assert.equal(second.updatedExisting, true);
  assert.equal(second.load.id, first.load.id);
  assert.equal(second.load.call.rate.brokerBaseRate, 2300);
  assert.equal(second.broker?.created, false);
  assert.equal((await listRecords('brokers')).length, 1);

  const log = await listActivity({ collection: 'loads', recordId: first.load.id });
  assert.equal(log[0].reason, 'Updated from Call Desk');
});

test('a sample truck (not saved on Drivers & Trucks) leaves the carrier empty, never guessed', async () => {
  const result = await saveLoadFromCallDesk(filledCall('truck-box-24'));
  assert.equal(result.load.carrierId, null);
  assert.equal(result.load.carrierName, '');
  assert.equal(result.load.truckId, null);
});

test('saving the call again keeps ticks, notes, stage and driver set on the Load page', async () => {
  const [truck] = await listRecords('trucks');
  const call = filledCall(truck.id);
  call.id = 'draft-keep-work';
  const first = await saveLoadFromCallDesk(call);
  await updateRecord('loads', first.load.id, {
    stage: 'waiting_carrier_ok',
    driverId: 'driver-1',
    checks: { 'found.fit': { by: 'Abu', at: '2026-12-11T10:00:00Z' } },
    timeline: [{ id: 'n1', at: '2026-12-11T10:05:00Z', by: 'Abu', kind: 'call', text: 'Called carrier' }],
  });
  call.freight.totalWeightLbs = 9000;
  const second = await saveLoadFromCallDesk(call);
  assert.equal(second.load.call.freight.totalWeightLbs, 9000);
  assert.equal(second.load.stage, 'waiting_carrier_ok');
  assert.equal(second.load.driverId, 'driver-1');
  assert.ok(second.load.checks['found.fit']);
  assert.equal(second.load.timeline.length, 1);
});
