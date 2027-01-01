/** The three filters of Step 3, and the one answer. */
import { runFit, fitFilter } from './fit';
import { marketFilter, runMarket } from './market';
import { profitFilter, runProfit } from './profit';
import type { AiAnswer } from '@/types/ai';
import { withAi } from './ai';
import type { FilterInput, FilterResult, LoadFilter } from './types';

/** The order on screen. */
export const FILTERS: LoadFilter[] = [fitFilter, profitFilter, marketFilter];

export interface LoadAnswer {
  overall: 'good' | 'maybe' | 'not_good';
  /** true = hardly anything is known, so "maybe" only means "fill in more". */
  tooLittle: boolean;
  title: string;
  why: string;
  suggestions: string[];
  results: FilterResult[];
}

/**
 * Not good: the load does not fit, or it loses money.
 * Good: it fits and earns, and the market after it is not bad.
 * Everything else is Maybe. A bad market alone is Maybe: a high rate can pay for the way out.
 */
export function overall(results: FilterResult[]): LoadAnswer {
  const of = (id: string) => results.find((r) => r.id === id)?.verdict ?? 'unknown';
  const [fit, profit, market] = [of('fit'), of('profit'), of('market')];
  const suggestions = [...new Set(results.flatMap((r) => r.suggestions))];
  const missing = [...new Set(results.flatMap((r) => r.missing))];
  const reasons = (verdict: string) => results.filter((r) => r.verdict === verdict).flatMap((r) => r.reasons);
  const base = { results, suggestions, tooLittle: false };
  if (fit === 'fail' || profit === 'fail') return { ...base, overall: 'not_good', title: 'Not good', why: results.filter((r) => r.id !== 'market' && r.verdict === 'fail').flatMap((r) => r.reasons).slice(0, 2).join('. ') };
  if (fit === 'pass' && profit === 'pass' && market === 'pass') return { ...base, overall: 'good', title: 'Good', why: results.find((r) => r.id === 'profit')!.reasons[0] };
  const unknown = results.filter((r) => r.verdict === 'unknown');
  if (unknown.length && !reasons('fail').length && !reasons('caution').length) return { ...base, overall: 'maybe', tooLittle: unknown.length > 1, title: 'Maybe', why: `Not enough information. Fill in ${missing.slice(0, 3).join(', ')}` };
  return { ...base, overall: 'maybe', title: 'Maybe', why: [...reasons('fail'), ...reasons('caution')].slice(0, 2).join('. ') };
}

export const runRules = (input: FilterInput): FilterResult[] => [runFit(input), runProfit(input), runMarket(input)];
/** The answer of the rules, and of the AI when it was asked about exactly this load. */
export const checkLoad = (input: FilterInput, ai: AiAnswer | null = null): LoadAnswer => overall(ai ? withAi(runRules(input), ai) : runRules(input));

export type { Check, FilterInput, FilterResult, Verdict } from './types';
