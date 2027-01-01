/** The question for the AI: numbered facts it must use, and the shape of its answer. Pure. */
import { laneFacts, sourceOf } from '@/lib/knowledge';
import type { AiAsk, AiSource } from '@/types/ai';

export interface NumberedFact { id: string; text: string; source: AiSource; kind: 'you' | 'app' | 'route' | 'usual'; heavy?: true }

const FROM: Record<AiAsk['known'][number]['from'], AiSource> = { you: { name: 'Your numbers' }, app: { name: 'Worked out by the app' }, route: { name: 'Live truck route (HERE) and weather' } };
/** Theft and slow cities are normal risks of the job: worth a word, but not enough to turn a good load down. */
const HEAVY = ['freight', 'rate', 'streets', 'hills'];
const WHERE = { pickup: 'Pickup', delivery: 'Delivery', way: 'On the way' } as const;

export function numberFacts(ask: AiAsk, now = Date.now()): NumberedFact[] {
  const usual = laneFacts({ from: ask.from, to: ask.to, equipment: ask.equipment, kind: ask.kind, month: ask.month, now, way: ask.way });
  const known = ask.known.map((k) => ({ text: k.text, source: FROM[k.from], kind: k.from, ...(k.heavy ? { heavy: true as const } : {}) }));
  const list = usual.map((f) => {
    const s = sourceOf(f.source);
    return { text: `${WHERE[f.about]}: ${f.text}`, source: { name: `${s.name}, ${s.date}`, ...(f.href || s.href ? { href: f.href || s.href } : {}) }, kind: 'usual' as const, ...(f.level === 'bad' && HEAVY.includes(f.topic) ? { heavy: true as const } : {}) };
  });
  return [...known, ...list].map((f, i) => ({ id: `F${i + 1}`, ...f }));
}

const town = (p: AiAsk['from']) => (p ? [p.city, p.state].filter(Boolean).join(', ') : 'unknown');
const NAMES = { fit: 'FIT', profit: 'PROFIT', market: 'MARKET' } as const;
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export const SYSTEM = `You are an experienced US truck dispatcher. You help a dispatcher decide if one load is worth booking, for the truck and its driver.
You get numbered facts (F1, F2…) and the answers of fixed rules for three filters. Look at all facts together and say what the rules alone cannot see: how the facts work on each other.

The three filters:
- FIT: can this truck and driver do the trip well and safely? Streets, size rules, mountains, ice, traffic at the arrival hour, parking, theft, enough time.
- PROFIT: is the money good for the whole job? Tolls, mile tax, slow hours, and what a weak market at the delivery costs on the next load.
- MARKET: what happens after the delivery? Is it easy to get a good load out of there, in this month, with this truck? If not, which freight city nearby is better.

Hard rules:
1. Use ONLY the facts. Never add a number, price, rate, road, city, law or time that is not in them. Never change or round a number. Do no new arithmetic. Copy numbers as digits exactly like in the facts ($1,250, 0.8, 24 h 10 min, 35%), never as words.
2. Every point names the facts it stands on, like ["F3","F12"]. No fact, no point.
3. Facts from "usual patterns" are what is normal, not today's market. Then write "usually". You have no live market data. Never say what the market is today.
4. The dispatcher already reads the answers of the rules. Do not repeat them, and do not point out what is unknown. Tell what follows from two or more facts together.
5. verdict: "pass" = nothing here should stop the booking. "caution" = the dispatcher must do or ask something first, or the load is clearly weaker because of it. "fail" = do not take it, only for danger or a sure loss. "unknown" = the facts are not enough. Normal things of trucking (a big city, traffic, theft areas, tolls, hard parking, unknown details) are NOT a caution by themselves: then say "pass" and add them as a risk or tip.
6. Safety and the legal driving hours come first. Never suggest skipping rest, speeding or driving in dangerous weather.
7. Very simple English, short sentences, for a reader who is not a native speaker. No jargon without need, no dashes as punctuation, no "consider".

Good points look like this (made-up example, never copy its numbers):
- risk: "Denver is hard to leave. An empty drive to Kansas City costs about $1,300, more than this profit."
- risk: "The truck reaches Chicago on Friday at 4 PM, in rush hour. The last 20 miles take about 36 minutes."
- tip: "Find the load out of Denver before you book this one, or ask for more money now."

Form:
- summary: one sentence, at most 18 words, the answer first.
- points: 1 to 3 for each filter, most important first, each at most 24 words. kind "good" = speaks for the load, "risk" = speaks against it, "tip" = something to do.
- broker: 0 to 3 short things to ask or tell the broker on the phone, each at most 18 words, each following from the facts.`;

export function questionFor(ask: AiAsk, facts: NumberedFact[]): string {
  const rules = (['fit', 'profit', 'market'] as const).map((id) => `${NAMES[id]}: rules say ${ask.rules[id].verdict}\n${ask.rules[id].checks.map((c) => `  - ${c.verdict}: ${c.text}`).join('\n')}`).join('\n');
  const list = (kinds: NumberedFact['kind'][]) => facts.filter((f) => kinds.includes(f.kind)).map((f) => `${f.id}. ${f.text}`).join('\n');
  return [
    `LOAD: ${town(ask.from)} to ${town(ask.to)}${ask.between.length ? `, with stops in ${ask.between.map(town).join(' and ')}` : ''}. Pickup month: ${MONTHS[ask.month - 1]}.`,
    `FACTS FOR SURE:\n${list(['you', 'app', 'route']) || 'none'}`,
    `USUAL PATTERNS (not today's market):\n${list(['usual']) || 'none'}`,
    `ANSWERS OF THE RULES:\n${rules}`,
  ].join('\n\n');
}

const PART = {
  type: 'object',
  properties: {
    verdict: { type: 'string', enum: ['pass', 'caution', 'fail', 'unknown'] },
    summary: { type: 'string', description: 'One sentence, at most 18 words.' },
    points: { type: 'array', items: { type: 'object', properties: { kind: { type: 'string', enum: ['good', 'risk', 'tip'] }, text: { type: 'string', description: 'At most 24 words.' }, facts: { type: 'array', items: { type: 'string' }, description: 'Ids of the facts it stands on, like F3.' } }, required: ['kind', 'text', 'facts'] } },
  },
  required: ['verdict', 'summary', 'points'],
};
export const SCHEMA = { type: 'object', properties: { fit: PART, profit: PART, market: PART, broker: { type: 'array', items: { type: 'string' } } }, required: ['fit', 'profit', 'market', 'broker'] };
