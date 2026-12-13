import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { CarrierFields } from '@/types/carrier';
import {
  documentRequirement,
  emptyCarrierFields,
  getCarrierReadiness,
  readinessSummary,
} from '../carrierReadiness';

const TODAY = '2026-12-10';

/** A carrier with everything filled in correctly. */
function readyCarrier(): CarrierFields {
  const c = emptyCarrierFields();
  c.companyName = 'ABC Trucking LLC';
  c.dotNumber = '1234567';
  c.mcNumber = '987654';
  c.operatingScope = 'interstate';
  c.authorityResult = 'active';
  c.authorityCheckedOn = '2026-12-01';
  c.usesFactoring = 'no';
  c.documents.mc_certificate.status = 'received';
  c.documents.coi = { status: 'checked', expiresOn: '2027-06-01', note: '' };
  c.documents.w9.status = 'received';
  c.documents.voided_check.status = 'received';
  c.documents.dispatch_agreement.status = 'received';
  return c;
}

test('a complete carrier is Ready', () => {
  const r = getCarrierReadiness(readyCarrier(), TODAY);
  assert.equal(r.status, 'Ready');
  assert.deepEqual(r.reasons, []);
  assert.deepEqual(r.warnings, []);
});

test('plan test: a carrier missing a COI shows "Not ready: COI missing"', () => {
  const c = readyCarrier();
  c.documents.coi = { status: 'missing', expiresOn: null, note: '' };
  const r = getCarrierReadiness(c, TODAY);
  assert.equal(r.status, 'Not ready');
  assert.equal(readinessSummary(r), 'Not ready: COI missing');
});

test('a new empty carrier is Not ready and lists what is missing', () => {
  const r = getCarrierReadiness(emptyCarrierFields(), TODAY);
  assert.equal(r.status, 'Not ready');
  assert.ok(r.reasons.includes('DOT number missing'));
  assert.ok(r.reasons.includes('Authority not checked on FMCSA yet'));
  assert.ok(r.reasons.includes('W-9 missing'));
});

test('inactive authority blocks the carrier (acceptance test 2)', () => {
  const c = readyCarrier();
  c.authorityResult = 'inactive';
  assert.equal(getCarrierReadiness(c, TODAY).status, 'Blocked');
});

test('expired COI blocks; COI expiring within 30 days only warns (acceptance test 3)', () => {
  const expired = readyCarrier();
  expired.documents.coi.expiresOn = '2026-12-09';
  const r1 = getCarrierReadiness(expired, TODAY);
  assert.equal(r1.status, 'Blocked');
  assert.ok(r1.reasons.includes('COI expired on 2026-12-09'));

  const soon = readyCarrier();
  soon.documents.coi.expiresOn = '2026-12-25';
  const r2 = getCarrierReadiness(soon, TODAY);
  assert.equal(r2.status, 'Ready');
  assert.deepEqual(r2.warnings, ['COI expires in 15 days (2026-12-25)']);
});

test('COI without an expiry date is not accepted', () => {
  const c = readyCarrier();
  c.documents.coi.expiresOn = null;
  assert.ok(getCarrierReadiness(c, TODAY).reasons.includes('COI expiry date not entered'));
});

test('factoring carrier needs an NOA and company name, not a voided check', () => {
  const c = readyCarrier();
  c.usesFactoring = 'yes';
  c.documents.voided_check.status = 'missing';
  assert.equal(documentRequirement(c, 'voided_check'), 'not_applicable');
  const r = getCarrierReadiness(c, TODAY);
  assert.deepEqual(r.reasons, ['Factoring company name missing', 'NOA missing']);

  c.factoringCompany = 'RTS Financial';
  c.documents.noa.status = 'received';
  assert.equal(getCarrierReadiness(c, TODAY).status, 'Ready');
});

test('intrastate carrier does not need MC number or MC certificate', () => {
  const c = readyCarrier();
  c.operatingScope = 'intrastate';
  c.mcNumber = '';
  c.documents.mc_certificate.status = 'missing';
  assert.equal(getCarrierReadiness(c, TODAY).status, 'Ready');
});

test('hazmat and liquor permits are only required when switched on', () => {
  const c = readyCarrier();
  assert.equal(documentRequirement(c, 'hazmat_permit'), 'not_applicable');
  c.haulsHazmat = true;
  const r = getCarrierReadiness(c, TODAY);
  assert.equal(r.status, 'Not ready');
  assert.ok(r.reasons.includes('Hazmat permit missing'));
});

test('a document marked "needs replacement" does not count as on file', () => {
  const c = readyCarrier();
  c.documents.w9.status = 'needs_replacement';
  assert.ok(getCarrierReadiness(c, TODAY).reasons.includes('W-9 needs replacement'));
});

test('manual block shows the written reason', () => {
  const c = readyCarrier();
  c.manuallyBlocked = true;
  c.blockReason = 'Dispatch fee unpaid';
  const r = getCarrierReadiness(c, TODAY);
  assert.equal(readinessSummary(r), 'Blocked: Blocked by dispatcher: Dispatch fee unpaid');
});

test('old authority check gives a re-check warning', () => {
  const c = readyCarrier();
  c.authorityCheckedOn = '2026-10-01';
  assert.deepEqual(getCarrierReadiness(c, TODAY).warnings, [
    'Authority last checked 70 days ago; check FMCSA again',
  ]);
});
