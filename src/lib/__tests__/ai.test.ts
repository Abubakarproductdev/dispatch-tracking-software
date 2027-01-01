import { afterEach, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { arrival, askOf, canAsk, keyOf } from '../ai/ask';
import { MODELS, AiError, askGemini, nextReset, pauseFor, resetModels } from '../ai/gemini';
import { checkAnswer, groundOf, problemWith } from '../ai/guard';
import { numberFacts, questionFor } from '../ai/prompt';
import { readAsk } from '../ai/readAsk';
import { scrub } from '../ai/scrub';
import { emptyCarrierFields } from '../carrierReadiness';
import { checkLoad, runRules, type FilterInput } from '../filters';
import { mix, withAi } from '../filters/ai';
import { emptyDriverFields, emptyPreferences, emptyTruckFields } from '../fleet';
import { laneFacts, mileTax, usualMarket } from '../knowledge';
import { emptyLoad } from '../loads';
import type { AiAnswer, AiPart, AiVerdict } from '@/types/ai';
import type { LoadRecord } from '@/types/loadRecord';

const NOW = Date.parse('2027-01-01T12:00:00Z');
const base = { createdAt: '', updatedAt: '' };

/** Atlanta to Miami: good money, but a hard place to leave. */
function toFlorida(): FilterInput {
  const load: LoadRecord = { ...emptyLoad(), ...base, id: 'L', brokerName: 'Best Broker', brokerLoadNumber: 'REF-7788' };
  load.call.stops[0] = { ...load.call.stops[0], streetAddress: '12 Dock Rd', city: 'Atlanta', state: 'GA', date: '2027-01-04', startTime: '08:00', endTime: '10:00', timeZone: 'America/New_York' };
  load.call.stops[1] = { ...load.call.stops[1], streetAddress: '34 Ocean Ave', city: 'Miami', state: 'FL', date: '2027-01-06', startTime: '08:00', endTime: '16:00', timeZone: 'America/New_York' };
  load.call.miles = { ...load.call.miles, deadheadToPickup: 20, loadedMiles: 660 };
  load.call.rate.brokerBaseRate = 2100;
  load.call.freight.totalWeightLbs = 40000;
  return {
    load, rates: [], loads: [load], now: NOW,
    carrier: { ...emptyCarrierFields(), ...base, id: 'c', companyName: 'ZZ Lines', costPerMile: { perMile: 2.1, source: 'typed', savedAt: '', tollsIncluded: 'no' } },
    truck: { ...emptyTruckFields(), ...base, id: 't', carrierId: 'c', equipment: 'dry_van', lengthFeet: 53, maxPayloadLbs: 44000 },
    driver: { ...emptyDriverFields(), ...base, id: 'd', carrierId: 'c', name: 'Sam Smith', phone: '555-123-4567', preferences: { ...emptyPreferences(), destinations: ['FL'], tripStyle: 'normal' } },
  };
}
const ready = (i = toFlorida()) => {
  const ask = askOf(i, runRules(i));
  return { ask, facts: numberFacts(ask, NOW) };
};
const idOf = (facts: ReturnType<typeof numberFacts>, has: RegExp) => facts.find((f) => has.test(f.text))!.id;
const part = (verdict: AiVerdict, kind: 'good' | 'risk' | 'tip' = 'risk'): AiPart => ({ verdict, summary: 'So.', points: [{ kind, text: 'A reason', sources: [] }] });

test('nothing private is in the question', () => {
  const { ask, facts } = ready();
  const sent = questionFor(ask, facts) + JSON.stringify(ask);
  for (const secret of ['Best Broker', 'ZZ Lines', 'Sam', '555-123', 'REF-7788', 'Dock Rd', 'Ocean Ave']) assert.ok(!sent.includes(secret), secret);
  assert.match(sent, /Atlanta, GA to Miami, FL/);
  assert.equal(scrub('Call Joe at (773) 377-6680 or joe@x.com, 12 North Main St. MC 12345678', ['Joe']), 'Call (name) at (phone) or (email), (address) MC (number)');
  assert.match(scrub('Loaded miles: 1,200, $3,150 and 40,000 lbs'), /1,200, \$3,150 and 40,000/);
});

test('it only asks with both states, and the same load keeps the same key', () => {
  const i = toFlorida();
  assert.equal(canAsk(i), true);
  const key = keyOf(ready(i).ask);
  assert.equal(keyOf(ready({ ...toFlorida(), now: NOW + 3 * 3_600_000 }).ask), key);
  i.load.call.rate.brokerBaseRate = 2200;
  assert.notEqual(keyOf(ready(i).ask), key);
  i.load.call.stops[1].state = '';
  assert.equal(canAsk(i), false);
});

test('the server drops anything odd in the question', () => {
  assert.equal(readAsk(null), null);
  assert.equal(readAsk({ from: { city: 'Dallas', state: 'TX' } }), null);
  const a = readAsk({ from: { city: '1 Main St', state: 'tx', at: [999, 0] }, to: { city: 'Miami', state: 'FL', at: [25.8, -80.2] }, equipment: 'rocket', month: 99, known: [{ text: 'Call 773-377-6680', from: 'boss' }, 5], rules: { fit: { verdict: 'great', checks: 'x' } }, way: { line: [[1, 2], 'x'], states: ['FL', 'ZZ'], stateMiles: { FL: 300, ZZ: 5, GA: -1 } } })!;
  assert.deepEqual(a.from, { city: '', state: 'TX', at: null });
  assert.deepEqual([a.equipment, a.known, a.rules.fit], [null, [{ text: 'Call (phone)', from: 'app' }], { verdict: 'unknown', checks: [] }]);
  assert.deepEqual([a.way!.line, a.way!.states, a.way!.stateMiles], [[[1, 2]], ['FL'], { FL: 300 }]);
  // What the browser sends arrives unchanged, so both sides have the same key.
  const { ask } = ready();
  assert.equal(keyOf(readAsk(JSON.parse(JSON.stringify(ask)))!), keyOf(ask));
});

test('rush hour is only on work days', () => {
  assert.deepEqual(arrival(Date.parse('2027-01-04T22:00:00Z'), 'America/Chicago'), { text: 'Monday at 4 PM', rush: true });
  assert.equal(arrival(Date.parse('2027-01-03T22:00:00Z'), 'America/Chicago')!.rush, false);
  // New Year's Day and Thanksgiving are quiet.
  assert.equal(arrival(Date.parse('2027-01-01T14:00:00Z'), 'America/Chicago')!.rush, false);
  assert.equal(arrival(Date.parse('2026-11-26T14:00:00Z'), 'America/Chicago')!.rush, false);
  assert.equal(arrival(NOW, ''), null);
});

test('knowledge: states, mile tax, New York streets, winter passes', () => {
  assert.deepEqual([usualMarket('FL')!.level, usualMarket('TX')!.level !== 'hard', usualMarket('XX')], ['hard', true, null]);
  assert.equal(mileTax({ KY: 200, OH: 100 }, 'semi')!.dollars, 6);
  assert.equal(mileTax(undefined, 'semi'), null);
  const facts = (from: [string, string], to: [string, string], month: number, line: [number, number][], states: string[]) => laneFacts({ from: { city: from[0], state: from[1], at: null }, to: { city: to[0], state: to[1], at: null }, equipment: 'dry_van', kind: 'semi', month, now: NOW, way: { line, states } });
  const ny = facts(['Chicago', 'IL'], ['Brooklyn', 'NY'], 1, [], ['IL', 'NY']);
  assert.ok(ny.some((f) => f.about === 'delivery' && f.topic === 'streets' && f.level === 'bad'));
  const donner: [number, number][] = [[39.5, -119.8], [39.32, -120.33], [38.6, -121.5]];
  const pass = (month: number) => facts(['Reno', 'NV'], ['Sacramento', 'CA'], month, donner, ['NV', 'CA']).filter((f) => f.topic === 'hills').map((f) => f.text).join();
  assert.match(pass(1), /Donner/);
  // Every fact has a source with a date.
  for (const f of ny) assert.ok(f.source && f.text.length < 260, f.text);
});

test('a 53 ft trailer into New York City is a caution, with or without the AI', () => {
  const i = toFlorida();
  i.load.call.stops[1] = { ...i.load.call.stops[1], city: 'Brooklyn', state: 'NY' };
  i.driver!.preferences.destinations = ['NY'];
  const fit = checkLoad(i).results[0];
  assert.deepEqual([fit.verdict, fit.checks.find((c) => c.id === 'streets')?.verdict], ['caution', 'caution']);
  i.truck!.lengthFeet = 26;
  assert.equal(checkLoad(i).results[0].checks.some((c) => c.id === 'streets'), false);
});

test('without a typed rate the market rule says what is usual, and says it is not today', () => {
  const way = (i: FilterInput) => checkLoad(i).results[2].checks.find((c) => c.id === 'way')!;
  assert.equal(way(toFlorida()).verdict, 'caution');
  assert.match(way(toFlorida()).why ?? '', /not today’s market/);
  const typed = toFlorida();
  typed.rates = [{ ...base, id: 'r', city: 'Miami', state: 'FL', equipment: 'dry_van', outPerMile: 2.9, inPerMile: 2.2, loads: 400, trucks: 100, seenOn: '2026-12-31', source: 'DAT', note: '' }];
  assert.equal(way(typed).verdict, 'pass');
});

test('guard: an invented number, town, market of today or unsafe advice is left out', () => {
  const { ask, facts } = ready();
  const g = groundOf(ask, facts);
  assert.equal(problemWith('The broker pays $2,100 for 660 miles.', g), null);
  assert.equal(problemWith('Two drivers and 2 stops.', g), null);
  assert.match(problemWith('Loads out pay $1,950.', g)!, /number 1950/);
  assert.match(problemWith('It leaves seven hundred dollars.', g)!, /in words/);
  assert.match(problemWith('Reload from Ocala, FL instead.', g)!, /place/);
  assert.equal(problemWith('Reload from Lakeland, FL instead.', g), null);
  assert.match(problemWith('Skip the rest to arrive early.', g)!, /unsafe/);
  assert.equal(problemWith('Never skip the rest.', g), null);
  assert.match(problemWith('The market is strong today.', g)!, /today/);
});

test('guard: points need real facts, warnings need a serious one', () => {
  const { ask, facts } = ready();
  const weak = idOf(facts, /Florida is usually a backhaul/);
  const plain = idOf(facts, /Cargo weight/);
  const answer = (verdict: string, points: unknown[]) => ({ fit: { verdict, summary: 'Caution: the load is heavy.', points }, profit: {}, market: null, broker: ['Ask for $9,999 more', 'Ask about the dock', 7] });
  const a = checkAnswer(answer('caution', [{ kind: 'risk', text: 'Hard to leave (F3).', facts: [weak] }, { kind: 'risk', text: 'No fact', facts: ['F99'] }, { kind: 'risk', text: 'Costs $5,555', facts: [weak] }]), ask, facts)!;
  assert.deepEqual([a.parts.fit.verdict, a.parts.fit.points.map((p) => p.text), a.parts.fit.summary], ['caution', ['Hard to leave.'], 'The load is heavy.']);
  assert.deepEqual([a.parts.profit.verdict, a.parts.market.verdict, a.broker], ['unknown', 'unknown', ['Ask about the dock']]);
  // A normal thing cannot turn a good load into a Maybe.
  assert.equal(checkAnswer(answer('fail', [{ kind: 'risk', text: 'It weighs a lot', facts: [plain] }]), ask, facts)!.parts.fit.verdict, 'pass');
  for (const bad of [null, 'text', [], {}, { fit: { points: 'x' } }, answer('caution', [])]) assert.equal(checkAnswer(bad, ask, facts), null);
});

test('the rules stay the boss', () => {
  const [fit, , market] = runRules(toFlorida());
  const rule = (verdict: AiVerdict) => ({ ...fit, verdict });
  assert.deepEqual((['pass', 'caution', 'fail', 'unknown'] as const).map((v) => mix(rule(v), part('pass', 'good'))), ['pass', 'caution', 'fail', 'unknown']);
  assert.deepEqual((['pass', 'caution', 'fail', 'unknown'] as const).map((v) => mix(rule(v), part('fail'))), ['caution', 'caution', 'fail', 'unknown']);
  const open = (usual: AiVerdict) => ({ ...market, verdict: 'unknown' as const, checks: market.checks.map((c) => (c.id === 'way' ? { ...c, verdict: usual } : c)) });
  assert.deepEqual([mix(open('caution'), part('pass', 'good')), mix(open('pass'), part('pass', 'good')), mix(open('pass'), part('caution'))], ['unknown', 'pass', 'caution']);
  const rules = runRules(toFlorida());
  const nothing: AiPart = { verdict: 'unknown', summary: '', points: [] };
  const ai: AiAnswer = { key: '', at: '', model: '', broker: [], parts: { fit: part('caution'), profit: nothing, market: nothing } };
  const out = withAi(rules, ai);
  assert.deepEqual([out[0].by, out[1]], ['ai', rules[1]]);
});

// --- Google's answers, without the internet ---
const real = globalThis.fetch;
const error = console.error;
const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
const said = (text: string) => reply(200, { candidates: [{ content: { parts: [{ text: 'thinking', thought: true }, { text }] } }] });
const asked: string[] = [];
const fake = (answers: Record<string, () => Response | Promise<Response>>, other: () => Response) => {
  globalThis.fetch = (async (url: string | URL | Request) => {
    const id = String(url).match(/models\/(.+):/)![1];
    asked.push(id);
    assert.ok(!String(url).includes('test-key'));
    return (answers[id] ?? other)();
  }) as typeof fetch;
};
const go = (ms?: number) => askGemini('s', 'q', {}, (raw) => ((raw as { ok?: boolean })?.ok ? 'yes' : null), ms);
beforeEach(() => {
  resetModels();
  asked.length = 0;
  process.env.Gemini_API_KEY = 'test-key';
  console.error = () => {};
});
afterEach(() => {
  globalThis.fetch = real;
  console.error = error;
});
const [one, two, three] = MODELS.map((m) => m.id);

test('a busy model, broken text and a useless answer all go to the next model', async () => {
  fake({ [one]: () => reply(503, {}), [two]: () => said('{"ok": tr'), [three]: () => said('{"ok": false}') }, () => said('```json\n{"ok": true}\n```'));
  assert.deepEqual(await go(), { answer: 'yes', model: MODELS[3].name });
  assert.deepEqual(asked, MODELS.map((m) => m.id));
  // The busy one is left alone for a while.
  asked.length = 0;
  await go();
  assert.ok(!asked.includes(one));
});

test('all free questions used up: a clear message with the time', async () => {
  fake({}, () => reply(429, { error: { details: [{ violations: [{ quotaId: 'GenerateRequestsPerDayPerProjectPerModel-FreeTier' }] }] } }));
  await assert.rejects(go(), (e: AiError) => e.status === 429 && /used up|Try again in/.test(e.message));
  asked.length = 0;
  await assert.rejects(go(), (e: AiError) => e.status === 429);
  assert.equal(asked.length, 0);
});

test('no key, a wrong key and no internet say what to do', async () => {
  fake({}, () => reply(400, { error: { message: 'API key not valid' } }));
  await assert.rejects(go(), (e: AiError) => e.status === 401 && asked.length === 1);
  globalThis.fetch = (async () => { throw new TypeError('fetch failed'); }) as typeof fetch;
  await assert.rejects(go(), (e: AiError) => e.status === 502);
  delete process.env.Gemini_API_KEY;
  await assert.rejects(go(), (e: AiError) => e.status === 503 && /Gemini_API_KEY/.test(e.message));
});

test('the time limit holds when nobody answers', async () => {
  globalThis.fetch = (() => new Promise(() => {})) as typeof fetch;
  const start = Date.now();
  await assert.rejects(go(200), (e: AiError) => e.status === 502);
  assert.ok(Date.now() - start < 2000);
});

test('a silent model does not hold up the answer, and is skipped the next time', async () => {
  fake({ [one]: () => new Promise<Response>(() => {}) }, () => said('{"ok": true}'));
  assert.equal((await go()).model, MODELS[1].name);
  asked.length = 0;
  await go();
  assert.deepEqual(asked, [two]);
});

test('limits come back at midnight in California', () => {
  assert.equal(nextReset(NOW), Date.parse('2027-01-02T08:00:00Z'));
  assert.equal(pauseFor(429, { error: { details: [{ retryDelay: '12s' }] } }, 0), 12_000);
  assert.ok(pauseFor(404, {}, 0) > 3_600_000);
});
