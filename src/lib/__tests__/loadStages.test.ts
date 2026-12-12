import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createEmptyLoadDraft } from '../defaults';
import { emptyBrokerFields, updateCarrierSetup } from '../brokers';
import { loadFromCall } from '../loads';
import { getChecklist, getLoadDocuments, getNextAction, nextStage, stopTimeText, timeZoneAbbreviation, type LoadContext } from '../loadStages';
import type { LoadFields } from '@/types/loadRecord';

function fullLoad(): LoadFields {
  const d = createEmptyLoadDraft(null, 'Abu');
  d.broker = { ...d.broker, companyName: 'XYZ Logistics', loadId: 'XYZ-1' };
  d.stops = d.stops.map((s, i) => ({ ...s, city: i === 0 ? 'Chicago' : 'Dallas', state: i === 0 ? 'IL' : 'TX', date: '2026-12-14' }));
  d.freight.totalWeightLbs = 8000;
  d.rate.brokerBaseRate = 2100;
  return loadFromCall(d, { brokerId: 'b1', carrierId: 'c1', carrierName: 'Carrier A', truckId: 't1', truckLabel: 'Unit 26' });
}

const ctx = (load: LoadFields, broker: LoadContext['broker'] = null): LoadContext => ({ load: { ...load, id: 'L1' }, broker });

test('plan test: a new load says what is next and lists what is missing', () => {
  const load = fullLoad();
  load.call.freight.totalWeightLbs = null;
  load.truckId = null;
  const next = getNextAction(ctx(load));
  assert.match(next.text, /^Freight weight entered: missing/);
  assert.deepEqual(next.missing.map((m) => m.id), ['found.weight', 'found.truck', 'found.fit']);
  assert.equal(next.canMoveTo, null);
});

test('when the checklist is done, the load can move to the next stage', () => {
  const load = fullLoad();
  load.checks['found.fit'] = { by: 'Abu', at: '2026-12-11T10:00:00Z' };
  const next = getNextAction(ctx(load));
  assert.equal(next.canMoveTo, 'waiting_carrier_ok');
  assert.deepEqual(next.missing, []);
});

test('broker setup is done only when this broker approved this carrier', () => {
  const load = { ...fullLoad(), stage: 'broker_setup' as const };
  let broker = emptyBrokerFields();
  assert.equal(getChecklist(ctx(load, broker)).find((i) => i.id === 'setup.approved')?.done, false);
  broker = updateCarrierSetup(broker, 'other-carrier', { status: 'approved' });
  assert.equal(getChecklist(ctx(load, broker)).find((i) => i.id === 'setup.approved')?.done, false);
  broker = updateCarrierSetup(broker, 'c1', { status: 'approved' });
  assert.equal(getNextAction(ctx(load, broker)).canMoveTo, 'rc_check');
});

test('stage order and the end', () => {
  assert.equal(nextStage('found'), 'waiting_carrier_ok');
  assert.equal(nextStage('delivered'), 'invoiced');
  assert.equal(nextStage('paid'), null);
  assert.equal(nextStage('cancelled'), null);
  const paid = { ...fullLoad(), stage: 'paid' as const, checks: { 'paid.matched': { by: 'Abu', at: 'x' } } };
  assert.match(getNextAction(ctx(paid)).text, /paid and closed/);
});

test('a problem load says to solve the problem first', () => {
  const load = { ...fullLoad(), stage: 'problem' as const, stageBeforeException: 'in_transit' as const };
  assert.match(getNextAction(ctx(load)).text, /Solve the open problem/);
});

test('documents: needed now vs later, lumper receipt only if a lumper may be used', () => {
  const load = { ...fullLoad(), stage: 'loaded' as const };
  load.call.lumper.expected = 'no';
  const docs = getLoadDocuments(load);
  assert.deepEqual(docs.map((d) => [d.type, d.neededNow]), [
    ['rate_confirmation', true],
    ['driver_sheet', true],
    ['bol', true],
    ['pod', false],
    ['invoice', false],
  ]);
  load.call.lumper.expected = 'yes';
  assert.ok(getLoadDocuments(load).some((d) => d.type === 'lumper_receipt'));
});

test('stop times show the local time zone for that date', () => {
  assert.equal(timeZoneAbbreviation('America/Chicago', '2026-12-14'), 'CST');
  assert.equal(timeZoneAbbreviation('America/Chicago', '2026-07-14'), 'CDT');
  assert.equal(
    stopTimeText({ date: '2026-12-14', startTime: '08:00', endTime: '10:00', timeZone: 'America/New_York', fcfs: 'no' }),
    'Mon, Dec 14 · 08:00–10:00 EST'
  );
  assert.equal(stopTimeText({ date: '', startTime: '', endTime: '', timeZone: '', fcfs: 'no' }), 'Date unknown · time unknown · time zone unknown');
});
