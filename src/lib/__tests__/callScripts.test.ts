import assert from 'node:assert/strict';
import test from 'node:test';
import { applyAnswer, checkScript, nextNode, textOf } from '../calls/engine';
import { NEW_CARRIER_SHEET, PERSON_FIELDS, sendVia } from '../calls/newCarrier';
import { activeQuestions, allQuestions, answerText, carryOver, chooseReply, pickedReply, sayText, sheetSummary, suggestedOutcome, type SheetState } from '../calls/sheet';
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
  assert.deepEqual(checkScript(OLD_CARRIER_SCRIPT), []);
  assert.deepEqual(checkScript(BROKER_SCRIPT), []);
});

test('every question is short, so the call screen stays simple', () => {
  for (const s of [OLD_CARRIER_SCRIPT, BROKER_SCRIPT]) {
    for (const n of Object.values(s.nodes)) {
      const say = textOf(n.say, {}, { ...ctx, carrier: 'ABC', mc: '1', location: '', ask: 'I need $2,000 all in.' });
      assert.ok(say.split(' ').length <= 30, `${n.id} is too long: ${say}`);
      assert.ok(!/undefined|\[/.test(say.replace('[your fee]', '').replace('[your phone]', '')), `${n.id}: ${say}`);
      assert.ok((n.fields?.length ?? 0) <= 7 && (n.answers?.length ?? 0) <= 7, `${n.id} asks too much at once`);
    }
  }
});

test('old carrier: answers lead to their own next question', () => {
  assert.equal(nextNode(OLD_CARRIER_SCRIPT, 'open', 'yes', {}, ctx), 'current');
  assert.equal(nextNode(OLD_CARRIER_SCRIPT, 'open', 'driving', {}, ctx), 'callback');
  assert.equal(applyAnswer(OLD_CARRIER_SCRIPT, 'available', 'now', {}).loaded, 'empty');
});

const sheet = NEW_CARRIER_SHEET;
const start: SheetState = { data: {}, path: [] };
const pick = (s: SheetState, q: string, r: string | null) => chooseReply(sheet, s, q, r, 'now');

test('new carrier: the main questions come in the order they are asked', () => {
  const order = sheet.map((q) => q.id);
  assert.equal(order.indexOf('has_dispatcher'), order.indexOf('has_truck') + 1);
  assert.equal(order.at(-1), 'numbers'); // MC number at the end
  assert.ok(order.indexOf('mc_age') < order.indexOf('dot'));
});

test('new carrier: every question is short, has its own id, and can be answered', () => {
  const all = allQuestions(sheet);
  assert.equal(new Set(all.map((q) => q.id)).size, all.length);
  for (const q of all) {
    assert.ok(q.replies?.length || q.fields?.length, `${q.id} cannot be answered`);
    for (const say of [q.say, ...(q.replies ?? []).map((r) => r.say)]) assert.ok(sayText(say, {}, ctx).split(' ').length <= 30, `${q.id} is too long`);
  }
  assert.deepEqual(PERSON_FIELDS.map((f) => f.key), ['ownerName', 'phone']);
});

test('new carrier: a changed answer leaves nothing of the old one behind', () => {
  let s = pick(start, 'mc_age', 'leased');
  s = { ...s, data: { ...s.data, leasedToCompany: 'XYZ', companyName: 'ABC' } };
  s = pick(s, 'leased_ok', 'no');
  assert.equal(suggestedOutcome(sheet, s), 'not_qualified');
  s = pick(s, 'mc_age', 'new');
  assert.deepEqual(s.data, { companyName: 'ABC', authorityOwner: 'own', authorityAge: 'Less than 3 months' });
  assert.deepEqual(s.path.map((p) => p.nodeId), ['mc_age']);
  assert.equal(suggestedOutcome(sheet, s), 'onboarding_started');
  assert.deepEqual(pick(s, 'mc_age', null), { path: [], data: { companyName: 'ABC' } });
});

test('new carrier: follow-up questions only count for the picked reply', () => {
  const s = pick(start, 'has_dispatcher', 'yes');
  const active = activeQuestions(sheet, s.path).map((q) => q.id);
  assert.ok(active.includes('dispatcher_happy') && !active.includes('finds_loads'));
  assert.equal(answerText(sheet.find((q) => q.id === 'has_dispatcher')!, pick(s, 'dispatcher_happy', 'no')), 'Yes, Not really');
});

test('new carrier: the papers are sent the way the carrier wants to be reached', () => {
  const docs = sheet.find((q) => q.id === 'docs')!;
  assert.match(sayText(docs.say, { commPreference: 'text' }, ctx), /text you/);
  assert.match(sayText(docs.say, { commPreference: 'whatsapp' }, ctx), /WhatsApp/);
  assert.match(sayText(docs.say, { commPreference: 'email' }, ctx), /email you/);
  assert.equal(sendVia({ commPreference: 'call' }), '');
  assert.equal(sendVia({ commPreference: 'call', docsVia: 'text' }), 'text');
  assert.equal(sendVia({ commPreference: 'text', docsVia: 'email' }), 'text');
});

test('new carrier: the papers are COI, W-9, MC letter and DOT letter, never the dispatch agreement', () => {
  assert.deepEqual(suggestedDocs({}), ['coi', 'w9', 'mc_certificate', 'dot_registration']);
  assert.ok(!suggestedDocs({ operatingScope: 'intrastate' }).includes('mc_certificate'));
  assert.deepEqual(pick(start, 'docs', 'today').data.docsRequested, ['coi', 'w9', 'mc_certificate', 'dot_registration']);
});

test('new carrier: calling again keeps the answers but not the goodbye', () => {
  const s = pick(pick(pick(start, 'open', 'driving'), 'has_truck', 'yes'), 'interest', 'think');
  const path = carryOver(sheet, s.path);
  assert.deepEqual(path.map((p) => p.nodeId), ['has_truck']);
  assert.equal(pickedReply(sheet[0], path), null);
  assert.deepEqual(sheetSummary(sheet, { data: {}, path }), ['Has a truck: Yes']);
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
  const list = [{ mcNumber: 'MC-00123', dotNumber: '', phone: '' }];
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
