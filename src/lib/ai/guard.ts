/** Checks every sentence of the AI against the facts. What cannot be proven is left out. Pure. */
import type { AiAnswer, AiAsk, AiPart, AiPartId, AiPoint, AiVerdict } from '@/types/ai';
import type { NumberedFact } from './prompt';

const PARTS: AiPartId[] = ['fit', 'profit', 'market'];
const VERDICTS: AiVerdict[] = ['pass', 'caution', 'fail', 'unknown'];

/** "$1,200.50" → "1200.5" */
const numbersIn = (text: string): string[] => (text.match(/\d[\d,]*(?:\.\d+)?/g) ?? []).map((n) => String(Number(n.replace(/,/g, ''))));

const SPELLED = /\b(?:three|four|five|six|seven|eight|nine|ten|eleven|twelve|(?:thir|four|fif|six|seven|eigh|nine)teen|(?:twen|thir|for|fif|six|seven|eigh|nine)ty|hundred|thousand)\b/i;

export interface Ground { numbers: Set<string>; text: string }
export function groundOf(ask: AiAsk, facts: NumberedFact[]): Ground {
  const towns = [ask.from, ask.to, ...ask.between].filter((p) => p !== null).map((p) => `${p.city}, ${p.state}`);
  const text = [...facts.map((f) => f.text), ...PARTS.flatMap((id) => ask.rules[id].checks.map((c) => c.text)), ...towns].join('\n');
  return { numbers: new Set(numbersIn(text)), text: text.toLowerCase() };
}

/** Why a sentence may not be shown. null = it is fine. */
export function problemWith(sentence: string, ground: Ground): string | null {
  const wrong = numbersIn(sentence).find((n) => !ground.numbers.has(n) && Number(n) > 2);
  if (wrong) return `number ${wrong}`;
  // A number in words cannot be checked, and is hard to read.
  const spelled = sentence.match(SPELLED)?.[0];
  if (spelled) return `number in words: ${spelled}`;
  // "Savannah, GA" must be a place from the facts.
  for (const [, city, state] of sentence.matchAll(/((?:[A-Z][A-Za-z.'-]+ ?){1,3}), ([A-Z]{2})\b/g)) {
    const words = city.trim().toLowerCase().split(' ');
    // The words before a town can be the start of a sentence: "Reload from Savannah, GA".
    if (!words.some((_, i) => ground.text.includes(`${words.slice(i).join(' ')}, ${state.toLowerCase()}`))) return `place ${city}, ${state}`;
  }
  if (/\b(skip|ignore|shorten|without)\b[^.]{0,25}\b(rest|break|breaks|hours of service|log)/i.test(sentence) && !/\b(not|never|no)\b/i.test(sentence)) return 'unsafe advice';
  if (/\b(today|right now|currently|this week|at the moment)\b/i.test(sentence) && /\b(market|rates?|demand|loads?)\b/i.test(sentence)) return 'claims to know the market of today';
  return null;
}

const words = (v: unknown, max: number): string => {
  const t = typeof v === 'string' ? v.replace(/\s+/g, ' ').replace(/\s*\(?\bF\d+(?:,\s*F\d+)*\)?/g, '').replace(/\s*[—–]\s*/g, ', ').replace(/^(?:caution|warning|pass|fail|unknown)\b\s*(?:[:,.-]|is needed for)\s*/i, '').replace(/^\p{Ll}/u, (c) => c.toUpperCase()).trim() : '';
  return t.length > max ? '' : t;
};

/** The checked answer, or null when nothing useful is left and another model should try. */
export function checkAnswer(raw: unknown, ask: AiAsk, facts: NumberedFact[]): Pick<AiAnswer, 'parts' | 'broker'> | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const body = raw as Record<string, unknown>;
  const ground = groundOf(ask, facts);
  const byId = new Map(facts.map((f) => [f.id, f]));
  const part = (id: AiPartId): AiPart => {
    const p = (typeof body[id] === 'object' && body[id] !== null ? body[id] : {}) as Record<string, unknown>;
    let serious = false;
    const points = (Array.isArray(p.points) ? p.points : []).flatMap((x): AiPoint[] => {
      const o = (x ?? {}) as Record<string, unknown>;
      const text = words(o.text, 260);
      const used = (Array.isArray(o.facts) ? o.facts : []).map((f) => byId.get(String(f).trim().toUpperCase())).filter((f) => f !== undefined);
      if (!text || !used.length || problemWith(text, ground)) return [];
      const kind = (['good', 'risk', 'tip'] as const).find((k) => k === o.kind) ?? 'tip';
      if (kind !== 'good' && used.some((f) => f.heavy)) serious = true;
      return [{ kind, text, sources: [...new Map(used.map((f) => [f.source.name, f.source])).values()].slice(0, 3) }];
    }).slice(0, 3);
    let verdict = VERDICTS.find((v) => v === p.verdict) ?? 'unknown';
    // A warning only counts when a serious fact stands behind it. Else the risk is shown, and the verdict stays with the rules.
    if ((verdict === 'caution' || verdict === 'fail') && !serious) verdict = 'pass';
    if (!points.length) verdict = 'unknown';
    const said = words(p.summary, 220);
    return { verdict, summary: said && points.length && !problemWith(said, ground) ? said : '', points };
  };
  const parts = { fit: part('fit'), profit: part('profit'), market: part('market') };
  if (PARTS.every((id) => !parts[id].points.length)) return null;
  const broker = (Array.isArray(body.broker) ? body.broker : []).map((b) => words(b, 200)).filter((b) => b && !problemWith(b, ground)).slice(0, 3);
  return { parts, broker };
}
