import type { Carrier } from '@/types/carrier';
import type { Driver, Truck } from '@/types/fleet';
import type { MarketRate } from '@/types/flow';
import type { LoadRecord } from '@/types/loadRecord';

export type Verdict = 'pass' | 'caution' | 'fail' | 'unknown';
export type FilterId = 'fit' | 'profit' | 'market';

export interface Check {
  id: string;
  /** The question, as the dispatcher asks it. */
  question: string;
  verdict: Verdict;
  /** The answer first, in a few words. */
  answer: string;
  why?: string;
  /** Without this one the filter cannot say Pass. */
  key?: boolean;
}

export interface FilterResult {
  id: FilterId;
  verdict: Verdict;
  checks: Check[];
  /** Short reasons for the verdict, worst first. */
  reasons: string[];
  suggestions: string[];
  /** What to fill in for a better answer. */
  missing: string[];
  /** Who answered. Later an AI can answer in the same shape. */
  by: 'rules' | 'ai';
}

export interface FilterInput {
  load: LoadRecord;
  carrier: Carrier | null;
  truck: Truck | null;
  driver: Driver | null;
  rates: MarketRate[];
  /** All loads, for what the dispatcher's own records say. */
  loads: LoadRecord[];
  now: number;
}

/**
 * One filter. Now each one is a set of clear rules. An AI filter only needs the same id and the same
 * answer shape (it may be async), and it can be put in the list in index.ts.
 */
export interface LoadFilter {
  id: FilterId;
  name: string;
  run: (input: FilterInput) => FilterResult | Promise<FilterResult>;
}

const ORDER: Verdict[] = ['fail', 'caution', 'unknown', 'pass'];

/** Any Fail fails, any Caution is a caution, a key question without an answer is not enough information. */
export function judge(id: FilterId, checks: Check[], suggestions: string[] = [], missing: string[] = []): FilterResult {
  const verdict: Verdict = checks.some((c) => c.verdict === 'fail') ? 'fail' : checks.some((c) => c.verdict === 'caution') ? 'caution' : checks.some((c) => c.key && c.verdict === 'unknown') || checks.every((c) => c.verdict === 'unknown') ? 'unknown' : 'pass';
  const sorted = [...checks].sort((a, b) => ORDER.indexOf(a.verdict) - ORDER.indexOf(b.verdict));
  const telling = sorted.filter((c) => c.verdict === verdict && (verdict !== 'unknown' || c.key));
  return { id, verdict, checks, reasons: telling.slice(0, 3).map((c) => c.answer), suggestions: [...new Set(suggestions)], missing: [...new Set(missing)], by: 'rules' };
}
