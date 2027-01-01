/** Reads the question that comes from the browser. Anything odd is dropped, and private texts are cleaned once more. Pure. */
import { EQUIPMENT_LABELS } from '@/lib/defaults';
import { codeOf } from '@/lib/places';
import { kindOf } from '@/lib/routing/trucks';
import type { AiAsk, AiPartId, AiPlace, AiVerdict } from '@/types/ai';
import type { EquipmentType } from '@/types/load';
import type { LatLon } from '@/types/trip';
import { scrub } from './scrub';

type Bag = Record<string, unknown>;
const bag = (v: unknown): Bag => (typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Bag) : {});
const list = (v: unknown, max: number): unknown[] => (Array.isArray(v) ? v.slice(0, max) : []);
const point = (v: unknown): LatLon | null => (Array.isArray(v) && v.length === 2 && v.every((n) => typeof n === 'number' && Number.isFinite(n)) && Math.abs(v[0]) <= 90 && Math.abs(v[1]) <= 180 ? [v[0], v[1]] : null);
const VERDICTS: AiVerdict[] = ['pass', 'caution', 'fail', 'unknown'];
const verdict = (v: unknown): AiVerdict => VERDICTS.find((x) => x === v) ?? 'unknown';

function place(v: unknown): AiPlace | null {
  const b = bag(v);
  const state = typeof b.state === 'string' ? codeOf(b.state) : '';
  if (!state) return null;
  const city = typeof b.city === 'string' ? b.city.trim() : '';
  // A town, never a street: letters only.
  return { city: /^[\p{L}][\p{L} .'-]{0,38}$/u.test(city) ? city : '', state, at: point(b.at) };
}

/** null = no useful question. */
export function readAsk(body: unknown): AiAsk | null {
  const b = bag(body);
  const [from, to] = [place(b.from), place(b.to)];
  if (!from || !to) return null;
  const equipment = typeof b.equipment === 'string' && b.equipment in EQUIPMENT_LABELS ? (b.equipment as EquipmentType) : null;
  const way = b.way ? bag(b.way) : null;
  const miles = way ? Object.entries(bag(way.stateMiles)).filter((x): x is [string, number] => Boolean(codeOf(x[0])) && typeof x[1] === 'number' && x[1] >= 0 && x[1] < 5000) : [];
  const part = (id: AiPartId) => {
    const r = bag(bag(b.rules)[id]);
    return { verdict: verdict(r.verdict), checks: list(r.checks, 14).map(bag).filter((c) => typeof c.text === 'string').map((c) => ({ verdict: verdict(c.verdict), text: scrub(c.text as string) })) };
  };
  return {
    from, to, between: list(b.between, 8).map(place).filter((x) => x !== null), equipment, kind: kindOf(equipment), month: typeof b.month === 'number' && b.month >= 1 && b.month <= 12 ? Math.floor(b.month) : new Date().getMonth() + 1,
    known: list(b.known, 40).map(bag).filter((k) => typeof k.text === 'string').map((k) => ({ text: scrub(k.text as string), from: k.from === 'you' || k.from === 'route' ? k.from : 'app', ...(k.heavy === true ? { heavy: true } : {}) })),
    way: way ? { line: list(way.line, 80).map(point).filter((x) => x !== null), states: list(way.states, 48).map((s) => (typeof s === 'string' ? codeOf(s) : '')).filter(Boolean), ...(miles.length ? { stateMiles: Object.fromEntries(miles) } : {}) } : null,
    rules: { fit: part('fit'), profit: part('profit'), market: part('market') },
  };
}
