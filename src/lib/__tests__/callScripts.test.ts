import assert from 'node:assert/strict';
import test from 'node:test';
import { checkScript, isSkipped, landOn, nextNode, textOf, visibleFields, applyAnswer } from '../calls/engine';
import { NEW_CARRIER_SCRIPT } from '../calls/newCarrier';
import { OLD_CARRIER_SCRIPT } from '../calls/oldCarrier';
import { BROKER_SCRIPT } from '../calls/broker';
import { applyToDraft, dataFromDraft, isLoadField } from '../calls/brokerFields';
import { createEmptyLoadDraft } from '../defaults';
import { applyToCarrier, applyToTruck, findSameCarrier, newTruckFor, suggestedDocs } from '../calls/carrierFromCall';
import { emptyCarrierFields } from '../carrierReadiness';
import { finishProblems } from '../calls/outcomes';
import { fieldOptions, EQUIPMENT_FIELD, SIZE_FIELDS } from '../calls/options';

const ctx = { me: 'Sam', company: 'Test Dispatch', fee: '[your fee]', myPhone: '[your phone]', currentLoad: '' };

test('every question leads somewhere and every path can end', () => {
  assert.deepEqual(checkScript(NEW_CARRIER_SCRIPT), []);
  assert.deepEqual(checkScript(OLD_CARRIER_SCRIPT), []);
  assert.deepEqual(checkScript(BROKER_SCRIPT), []);
});

test('every question is short, so the call screen stays simple', () => {
  for (const s of [NEW_CARRIER_SCRIPT, OLD_CARRIER_SCRIPT, BROKER_SCRIPT]) {
    for (const n of Object.values(s.nodes)) {
      const say = textOf(n.say, {}, { ...ctx, carrier: 'ABC', mc: '1', location: '', ask: 'I need $2,000 all in.' });
      assert.ok(say.split(' ').length <= 30, `${n.id} is too long: ${say}`);
      assert.ok(!/undefined|\[/.test(say.replace('[your fee]', '').replace('[your phone]', '')), `${n.id}: ${say}`);
      assert.ok((n.fields?.length ?? 0) <= 7 && (n.answers?.length ?? 0) <= 7, `${n.id} asks too much at once`);
    }
  }
});

test('answers lead to their own next question', () => {
  const s = NEW_CARRIER_SCRIPT;
  assert.equal(nextNode(s, 'authority', 'own', {}, ctx), 'scope');
  assert.equal(nextNode(s, 'authority', 'leased', {}, ctx), 'leased');
  assert.equal(nextNode(s, 'authority', 'none', {}, ctx), 'no_mc');
  assert.equal(nextNode(s, 'authority', 'dont_know', {}, ctx), 'authority'); // explained, then asked again
  assert.equal(applyAnswer(s, 'authority', 'new', {}).authorityAge, 'Less than 3 months');
});

test('captured details are never asked twice', () => {
  const s = NEW_CARRIER_SCRIPT;
  const known = { companyName: 'ABC', dbaName: 'ABC', ownerName: 'Al', phone: '1', mcNumber: '1', dotNumber: '2', authorityResult: 'active', operatingType: 'owner_operator' };
  assert.equal(landOn(s, 'ob_company', known, ctx), 'ob_truck');
  assert.equal(isSkipped(s.nodes.scope, { operatingScope: 'intrastate' }, ctx), true);
  assert.deepEqual(visibleFields(s.nodes.ob_contact, { email: 'x' }, { email: 'x' }).map((f) => f.key), ['phone', 'commPreference']);
  // A field being typed now stays on screen.
  assert.ok(visibleFields(s.nodes.ob_contact, { email: 'x' }, {}).some((f) => f.key === 'email'));
});

test('equipment questions depend on the trailer', () => {
  const flat = fieldOptions(EQUIPMENT_FIELD, { trailerType: 'flatbed' }).map((o) => o.value);
  const van = fieldOptions(EQUIPMENT_FIELD, { trailerType: 'dry_van' }).map((o) => o.value);
  assert.ok(flat.includes('Tarps') && !flat.includes('Liftgate'));
  assert.ok(van.includes('Load bars') && !van.includes('Chains'));
  assert.equal(SIZE_FIELDS.find((f) => f.key === 'reeferTempMinF')!.showIf!({ trailerType: 'dry_van' }), false);
});

const stamp = { by: 'Sam', at: '2026-01-02T10:00:00.000Z', today: '2026-01-02' };

test('a new carrier call fills the carrier and the truck, and only what was answered', () => {
  const d = {
    companyName: 'ABC Trucking', mcNumber: '123', dotNumber: '456', operatingScope: 'interstate', usesFactoring: 'yes', authorityResult: 'active',
    trailerType: 'flatbed', maxPayloadLbs: '47,000', equipmentList: ['Straps', 'Tarps', 'Chains'], location: 'Dallas, TX', loaded: 'empty', docsRequested: ['coi', 'w9'],
  };
  const c = applyToCarrier(emptyCarrierFields(), d, stamp);
  assert.equal(c.companyName, 'ABC Trucking');
  assert.equal(c.authorityCheckedBy, 'Sam');
  assert.equal(c.documents.coi.status, 'requested');
  assert.equal(c.documents.mc_certificate.status, 'missing');
  const t = applyToTruck(newTruckFor('c1'), d, stamp);
  assert.equal(t.maxPayloadLbs, 47000);
  assert.equal(t.hasTarpsAndChains, true);
  assert.equal(t.availability?.location, 'Dallas, TX');
  assert.equal(t.availability?.driveHoursLeft, null); // never guessed
  assert.ok(suggestedDocs(d).includes('noa') && !suggestedDocs(d).includes('voided_check'));
  assert.ok(!suggestedDocs(d).includes('drivers_license'));
});

test('the same MC or DOT number is never saved twice', () => {
  const list = [{ mcNumber: 'MC-00123', dotNumber: '' }];
  assert.equal(findSameCarrier(list, { mcNumber: 'mc 123' }), list[0]);
  assert.equal(findSameCarrier(list, { companyName: 'ABC' }), null);
});

test('a checked document is not set back to requested, and changed insurance needs a new file', () => {
  const c = emptyCarrierFields();
  c.documents.coi.status = 'checked';
  assert.equal(applyToCarrier(c, { docsRequested: ['coi'] }, stamp).documents.coi.status, 'checked');
  assert.equal(applyToCarrier(c, { changeType: 'insurance' }, stamp).documents.coi.status, 'needs_replacement');
});

test('broker answers go into the load form and back', () => {
  const draft = applyToDraft(createEmptyLoadDraft(null, 'Sam'), { b_company: 'XYZ', pu_city: 'Atlanta', pu_state: 'GA', de_city: 'Denver', de_state: 'co', offer: '2,400', payDays: '30', detentionAmount: '$50/hr', hazmat: 'no', redFlags: 'x' });
  assert.equal(draft.broker.companyName, 'XYZ');
  assert.equal(draft.stops[0].city, 'Atlanta');
  assert.equal(draft.stops[0].timeZone, 'America/New_York');
  assert.equal(draft.stops[1].timeZone, 'America/Denver');
  assert.equal(draft.rate.brokerBaseRate, 2400);
  assert.equal(draft.terms?.paymentTermsDays, 30);
  assert.equal(draft.accessorials.detention.applies, 'yes');
  const back = dataFromDraft(draft);
  assert.equal(back.offer, '2400');
  assert.equal(back.stackable, undefined); // unknown stays empty
});

test('every broker question that belongs to the load is connected to the load form', () => {
  const own = ['followUpAt', 'timeNote', 'redFlags'];
  const keys = Object.values(BROKER_SCRIPT.nodes).flatMap((n) => (n.fields ?? []).map((f) => f.key));
  assert.deepEqual(keys.filter((k) => !isLoadField(k) && !own.includes(k)), []);
});

test('a call cannot be saved without what its result needs', () => {
  assert.equal(finishProblems({ kind: 'new_carrier', data: {}, outcome: 'onboarding_started', followUpAt: null }).length, 1);
  assert.equal(finishProblems({ kind: 'new_carrier', data: {}, outcome: 'call_back_later', followUpAt: null }).length, 1);
  assert.equal(finishProblems({ kind: 'new_carrier', data: {}, outcome: 'not_interested', followUpAt: null }).length, 0);
});
