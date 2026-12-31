import assert from 'node:assert/strict';
import { test } from 'node:test';
import { emptyCarrierFields, withCarrierDefaults } from '@/lib/carrierReadiness';
import { carrierSummary, hasPreferences, neededPapers, paperState, resolveActive, truckMissing, truckText } from '@/lib/carrierSummary';
import { emptyDriverFields, emptyPreferences, emptyTruckFields, withDriverDefaults, withTruckDefaults } from '@/lib/fleet';
import { gearFor } from '@/lib/gear';
import { CARRIER_ITEM, RESEARCH_ITEMS, WORKFLOW_STEPS } from '@/lib/navigation';
import type { CarrierFields } from '@/types/carrier';
import type { TruckFields } from '@/types/fleet';

const TODAY = '2026-12-31';
const part = (parts: ReturnType<typeof carrierSummary>, id: string) => parts.find((p) => p.id === id)!;

test('an empty carrier shows Unknown everywhere, never zero', () => {
  const parts = carrierSummary(emptyCarrierFields(), [], [], [], TODAY);
  for (const id of ['company', 'truck', 'driver', 'cost']) assert.equal(part(parts, id).answer, 'Unknown', id);
  assert.equal(part(parts, 'documents').answer, '0 of 4 papers');
  assert.ok(parts.every((p) => p.missing.length > 0));
});

test('a full carrier has nothing missing', () => {
  const carrier: CarrierFields = { ...emptyCarrierFields(), companyName: 'A', phone: '1', email: 'a@b.c', mcNumber: '1', dotNumber: '2', costPerMile: { perMile: 1.9, source: 'typed', savedAt: '2026-12-31T00:00:00Z', tollsIncluded: 'unknown' } };
  const truck: TruckFields = { ...emptyTruckFields(), equipment: 'dry_van', lengthFeet: 53, maxPayloadLbs: 44000, roadHeightIn: 162, gear: { 'Pallet jack': 'no', Liftgate: 'no' } };
  const driver = { ...emptyDriverFields(), name: 'D', phone: '3', preferences: { ...emptyPreferences(), destinations: ['TX'], tripStyle: 'either' as const, maxDaysOut: 10 } };
  const docs = neededPapers(carrier).map((type) => ({ ownerType: 'carrier' as const, type, status: 'received' as const, expiresOn: null }));
  const parts = carrierSummary(carrier, [truck], [driver], docs, TODAY);
  assert.deepEqual(parts.flatMap((p) => p.missing), []);
  assert.equal(part(parts, 'truck').answer, '53 ft Dry Van · 44,000 lbs');
  assert.equal(part(parts, 'cost').answer, '$1.90');
});

test('a "No" answer is known, an unanswered one is missing', () => {
  const base: TruckFields = { ...emptyTruckFields(), equipment: 'dry_van', lengthFeet: 53, maxPayloadLbs: 1, roadHeightIn: 1 };
  assert.deepEqual(truckMissing(base), ['pallet jack', 'liftgate']);
  assert.deepEqual(truckMissing({ ...base, gear: { 'Pallet jack': 'no', Liftgate: 'unknown' } }), ['liftgate']);
  assert.deepEqual(truckMissing({ ...base, equipment: 'flatbed' }), []);
  assert.deepEqual(truckMissing({ ...base, equipment: 'reefer', gear: { 'Pallet jack': 'no', Liftgate: 'no' }, reeferTempMinF: -20 }), ['temperature range']);
  assert.equal(truckText({ equipment: 'dry_van', lengthFeet: null, maxPayloadLbs: null }), 'Dry Van');
});

test('older trucks: a tick means yes, no tick means nobody asked', () => {
  const t = withTruckDefaults({ hasPalletJack: true, hasLiftgate: false, equipmentList: ['Straps'] });
  assert.deepEqual(t.gear, { Straps: 'yes', 'Pallet jack': 'yes' });
  assert.deepEqual(withTruckDefaults({ hasPalletJack: true, gear: { 'Pallet jack': 'no' } }).gear, { 'Pallet jack': 'no' });
  assert.ok(gearFor('flatbed', { Winch: 'yes', Old: 'unknown' }).includes('Winch'));
  assert.ok(!gearFor('flatbed', { Old: 'unknown' }).includes('Old'));
});

test('older carriers and drivers get the new parts without losing anything', () => {
  const c = withCarrierDefaults({ companyName: 'Old', insurance: { cargo: 100000 } as CarrierFields['insurance'] });
  assert.equal(c.costPerMile, null);
  assert.deepEqual(c.insurance, { agentName: '', agentPhone: '', autoLiability: null, cargo: 100000 });
  const d = withDriverDefaults({ name: 'Old' });
  assert.equal(hasPreferences(d.preferences), false);
  assert.equal(hasPreferences({ ...d.preferences, homeBy: '2027-01-08T18:00' }), true);
});

test('papers: an expired one does not count, a newer one does, factoring needs the NOA', () => {
  const c = emptyCarrierFields();
  const coi = (expiresOn: string | null) => ({ ownerType: 'carrier' as const, type: 'coi' as const, status: 'received' as const, expiresOn });
  assert.equal(paperState(c, [], 'coi', TODAY), 'missing');
  assert.equal(paperState(c, [coi('2026-12-30')], 'coi', TODAY), 'expired');
  assert.equal(paperState(c, [coi('2026-12-31')], 'coi', TODAY), 'have');
  assert.equal(paperState(c, [coi('2026-12-30'), coi(null)], 'coi', TODAY), 'have');
  assert.equal(paperState({ documents: { ...c.documents, w9: { status: 'requested', expiresOn: null, note: '' } } }, [], 'w9', TODAY), 'asked');
  assert.ok(neededPapers({ usesFactoring: 'yes' }).includes('noa'));
  assert.ok(neededPapers({ usesFactoring: 'unknown' }).includes('voided_check'));
});

test('the active choice survives, drops what was removed and picks the only truck', () => {
  const data = { carriers: [{ id: 'a' }, { id: 'b' }], trucks: [{ id: 't1', carrierId: 'a' }, { id: 't2', carrierId: 'b' }, { id: 't3', carrierId: 'b' }], drivers: [], loads: [{ id: 'l' }] };
  assert.deepEqual(resolveActive({ carrierId: 'a', truckId: null, driverId: null, loadId: 'l' }, data), { carrierId: 'a', truckId: 't1', driverId: null, loadId: 'l' });
  assert.equal(resolveActive({ carrierId: 'b', truckId: null, driverId: null, loadId: null }, data).truckId, null);
  assert.equal(resolveActive({ carrierId: 'b', truckId: 't1', driverId: null, loadId: null }, data).truckId, null, 'not the truck of another carrier');
  assert.deepEqual(resolveActive({ carrierId: 'gone', truckId: 't1', driverId: null, loadId: 'gone' }, data), { carrierId: null, truckId: null, driverId: null, loadId: null });
});

test('the menu: carrier first, eight steps in order, research apart', () => {
  assert.equal(CARRIER_ITEM.href, '/carriers');
  assert.deepEqual(WORKFLOW_STEPS.map((s) => s.label), ['Cost Per Mile', 'Market Analysis', 'Find Loads', 'Call Broker', 'Driver Confirmation', 'Carrier Setup', 'Rate Confirmation', 'Dispatch the Load']);
  assert.deepEqual(RESEARCH_ITEMS.map((i) => i.href), ['/market', '/traffic', '/weather']);
});
