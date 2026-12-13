import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createEmptyLoadDraft } from '../defaults';
import { loadFromCall } from '../loads';
import { buildDriverSheet, sheetFingerprint, sheetState, sheetToText } from '../driverSheet';
import { getNextAction } from '../loadStages';
import type { LoadFields } from '@/types/loadRecord';

const people = { carrierPhone: '555-1000', carrierAfterHours: '', dispatcherName: 'Abu', dispatcherPhone: '555-2000', driverName: 'Sam', driverPhone: '555-3000' };

function makeLoad(): LoadFields & { id: string } {
  const d = createEmptyLoadDraft(null, 'Abu');
  d.broker = { ...d.broker, companyName: 'XYZ Logistics', loadId: 'XYZ-1' };
  d.stops = d.stops.map((s, i) => ({ ...s, facilityName: i ? 'Receiver Inc' : 'Shipper Co', streetAddress: '1 Main St', city: i ? 'Dallas' : 'Chicago', state: i ? 'TX' : 'IL', date: i ? '2026-12-15' : '2026-12-14', startTime: '08:00', timeZone: 'America/Chicago', referenceNumber: i ? '' : 'PU-77' }));
  d.freight.commodity = 'Paper';
  d.freight.totalWeightLbs = 8000;
  d.rate.brokerBaseRate = 2100;
  d.loadBasics.equipmentRequired = 'reefer';
  d.loadBasics.reeferTempMinF = 34;
  d.loadBasics.reeferTempMaxF = 38;
  d.loadBasics.reeferMode = 'continuous';
  d.lumper.expected = 'yes';
  d.loadingChecklist.driverAssistRequired = 'yes';
  return { ...loadFromCall(d, { brokerId: 'b1', carrierId: 'c1', carrierName: 'Carrier A', truckId: 't1', truckLabel: 'Unit 26', stage: 'booked' }), id: 'L1', driverId: 'd1' };
}

test('the sheet has the stops, references, freight, special rules and the BOL reminder, but no carrier pay', () => {
  const load = makeLoad();
  const sheet = buildDriverSheet(load, people);
  const text = sheetToText(sheet, 1);
  assert.match(text, /Load XYZ-1/);
  assert.match(text, /PICKUP: Shipper Co/);
  assert.match(text, /Ref: PU-77/);
  assert.match(text, /Ref: Unknown/, 'a missing reference says Unknown');
  assert.match(text, /Paper · 8,000 lbs/);
  assert.match(text, /Reefer temperature: 34–38 °F, continuous/);
  assert.match(text, /Lumper expected: call dispatch before paying/);
  assert.match(text, /Driver assist/);
  assert.match(text, /Check the freight against the BOL BEFORE you sign/);
  assert.doesNotMatch(text, /2,?100/, 'carrier pay is never on the sheet');
});

test('Step 9: the sheet always shows the latest details, and a change means a new version', () => {
  const load = makeLoad();
  const sheet = buildDriverSheet(load, people);
  assert.equal(sheetState(load, sheet).state, 'not_sent');
  assert.ok(getNextAction({ load, broker: null, sheet: 'not_sent' }).missing.some((m) => m.id === 'booked.sheet'));
  assert.ok(!getNextAction({ load, broker: null, sheet: 'sent' }).missing.some((m) => m.id === 'booked.sheet'));

  load.driverSheet = { versions: [{ version: 1, fingerprint: sheetFingerprint(sheet), sentAt: '2026-12-13T10:00:00Z', sentBy: 'Abu', method: 'text' }], acknowledgedVersion: null, acknowledgedAt: null, acknowledgedBy: '' };
  assert.deepEqual(sheetState(load, sheet), { state: 'current', version: load.driverSheet.versions[0], acknowledged: false });

  // The dispatcher's own phone is not a load change.
  assert.equal(sheetState(load, buildDriverSheet(load, { ...people, dispatcherPhone: '555-9999' })).state, 'current');

  // The broker moves the delivery time: the sent sheet is out of date.
  load.call.stops[1].startTime = '13:00';
  const newSheet = buildDriverSheet(load, people);
  assert.equal(sheetState(load, newSheet).state, 'outdated');
  assert.match(sheetToText(newSheet, 2), /13:00/);
  load.stage = 'going_to_pickup';
  const next = getNextAction({ load, broker: null, sheet: 'outdated' });
  assert.match(next.text, /changed after the driver got the sheet/);
});
