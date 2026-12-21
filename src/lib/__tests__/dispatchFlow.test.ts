import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createEmptyLoadDraft } from '../defaults';
import { loadFromCall, withLoadDefaults } from '../loads';
import { addUpdate } from '../tracking';
import { buildProgress, progressReminders, MARK_PREFIX } from '../progress';
import { closingBlockers, closingChecklist } from '../closing';
import { buildMessages } from '../driverMessages';
import { buildDriverSheet, sheetFingerprint } from '../driverSheet';
import { SITUATIONS } from '../problemSolver';
import { PROBLEM_TEMPLATES } from '../problems';
import type { LoadRecord, TrackingStatus } from '@/types/loadRecord';

function makeLoad() {
  const d = createEmptyLoadDraft(null, 'Abu');
  d.broker.loadId = 'L-77';
  d.stops = d.stops.map((s, i) => ({ ...s, facilityName: i ? 'Big Receiver' : 'Big Shipper', city: i ? 'Atlanta' : 'Dallas', state: i ? 'GA' : 'TX', date: '2026-12-22', startTime: '08:00', referenceNumber: i ? 'D-2' : 'P-1' }));
  d.freight.commodity = 'Paper';
  d.freight.totalWeightLbs = 40000;
  d.freight.pallets = 20;
  return withLoadDefaults({ ...loadFromCall(d, { brokerId: null, carrierId: 'c1', carrierName: 'A', truckId: 't1', truckLabel: 'Unit 1', stage: 'booked' }), id: 'L1', createdAt: '', updatedAt: '' } as LoadRecord);
}
const update = (status: TrackingStatus, at: string) => ({ id: at, at, recordedAt: at, by: 'Abu', status, stopIndex: null, source: 'dispatcher' as const, location: '', eta: '', note: '', brokerUpdated: false });

test('progress: 15 stages, current one follows the tracking updates and marks', () => {
  const load = makeLoad();
  let steps = buildProgress(load, []);
  assert.equal(steps.length, 15);
  assert.equal(steps[0].state, 'done');
  assert.equal(steps.find((s) => s.state === 'current')?.id, 'rc_signed');

  load.checks = { 'rc.signed': { by: 'Abu', at: '2026-12-21T10:00:00Z' } };
  load.driverId = 'd1';
  load.driverSheet = { versions: [{ version: 1, fingerprint: 'x', sentAt: '2026-12-21T11:00:00Z', sentBy: 'Abu', method: 'text' }], acknowledgedVersion: 1 } as LoadRecord['driverSheet'];
  load.tracking = addUpdate(load.tracking, update('loaded', '2026-12-22T09:00:00Z'));
  steps = buildProgress(load, []);
  // Loaded without "heading to pickup" or "approaching pickup": those count as passed.
  assert.equal(steps.find((s) => s.id === 'approaching_pickup')?.state, 'done');
  assert.equal(steps.find((s) => s.state === 'current')?.id, 'bol_received');
  assert.ok(progressReminders(load, steps, new Date('2026-12-22T10:00:00Z')).some((r) => r.id === 'bol'));

  load.checks[`${MARK_PREFIX}approaching_delivery`] = { by: 'Abu', at: 'x' };
  steps = buildProgress(load, [{ type: 'bol', status: 'received' }]);
  assert.equal(steps.find((s) => s.id === 'in_transit')?.state, 'done');
  assert.equal(steps.find((s) => s.state === 'current')?.id, 'arrived');
});

test('closing: needs the papers or an allowed exception', () => {
  const load = makeLoad();
  load.tracking = addUpdate(load.tracking, update('delivered', '2026-12-22T15:00:00Z'));
  const draft = { emptyLocation: 'Atlanta, GA', paymentTerms: 'Net 30' };
  const docs = [{ type: 'rate_confirmation', status: 'checked' as const }, { type: 'rate_confirmation_signed', status: 'checked' as const }, { type: 'bol', status: 'received' as const }];
  const items = closingChecklist(load, docs, draft, []);
  assert.deepEqual(closingBlockers(items, null).map((b) => b.split(':')[0]), ['Proof of delivery (POD) on file']);
  assert.deepEqual(closingBlockers(items, { reason: 'Receiver emails POD to broker', authorizedBy: 'Owner', by: 'Abu', at: 'x' }), []);
  // An exception never covers non-document items.
  assert.equal(closingBlockers(closingChecklist(load, docs, draft, ['Receiver refuses delivery']), { reason: 'long enough', authorizedBy: 'Owner', by: 'Abu', at: 'x' }).length, 1);
});

test('messages: nine ready messages; unknowns stay in brackets; weather does not change the sheet version', () => {
  const load = makeLoad();
  const people = { carrierPhone: '', carrierAfterHours: '', dispatcherName: 'Abu', dispatcherPhone: '', driverName: 'Sam Lee', driverPhone: '' };
  const sheet = buildDriverSheet(load, people);
  const msgs = buildMessages(load, sheet, { location: '', eta: '' });
  assert.equal(msgs.length, 9);
  assert.match(msgs.find((m) => m.id === 'in_transit')!.text, /\[location\].*\[ETA\]/);
  assert.match(msgs.find((m) => m.id === 'booked')!.text, /Hi Sam, you are booked on load L-77/);
  const withWeather = buildDriverSheet({ ...load, routePlan: { checkedAt: '2026-12-21T10:00:00Z', checkedBy: 'Abu', level: 'red', waypoints: [{ label: 'a', name: 'Cheyenne, WY', eta: 'Dec 22 3 PM', level: 'red', warnings: ['Crosswind 41 mph'] }], recommendations: ['Allow extra time'], totalMiles: 500, milesEstimated: true, providers: ['xweather'] } }, people);
  assert.equal(sheetFingerprint(withWeather), sheetFingerprint(sheet));
  assert.match(buildMessages(load, withWeather, { location: '', eta: '' })[1].text, /Crosswind 41 mph/);
});

test('problem solver: every situation has all six parts and logs as a known problem type', () => {
  assert.equal(SITUATIONS.length, 20);
  for (const s of SITUATIONS) {
    assert.ok(s.happened && s.now.length && s.contact.length && s.say.includes('{load}') && s.evidence.length && s.next.length, s.id);
    assert.ok(PROBLEM_TEMPLATES.some((t) => t.type === s.logAs), `${s.id} → ${s.logAs}`);
  }
});
