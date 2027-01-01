/**
 * Puts the AI's answer on top of the rules. The rules stay the boss:
 * a Fail stays a Fail, a Caution stays a Caution, and unknown money stays unknown.
 * The AI can only warn (Pass becomes Caution), or say what a market is usually like when no rate is typed.
 */
import type { AiAnswer, AiPart } from '@/types/ai';
import type { FilterResult, Verdict } from './types';

export function mix(rule: FilterResult, ai: AiPart): Verdict {
  const warns = ai.verdict === 'caution' || ai.verdict === 'fail';
  if (rule.verdict === 'pass') return warns ? 'caution' : 'pass';
  if (rule.verdict === 'unknown' && rule.id === 'market') {
    const usual = rule.checks.find((c) => c.id === 'way')?.verdict;
    // A good word for a market needs a good usual pattern behind it.
    return warns ? 'caution' : ai.verdict === 'pass' && usual === 'pass' ? 'pass' : 'unknown';
  }
  return rule.verdict;
}

export function withAi(rules: FilterResult[], ai: AiAnswer): FilterResult[] {
  return rules.map((rule) => {
    const part = ai.parts[rule.id];
    if (!part?.points.length) return rule;
    const verdict = mix(rule, part);
    const said = (part.summary || part.points.find((p) => p.kind !== 'good')?.text || part.points[0].text).replace(/[.\s]+$/, '');
    return { ...rule, verdict, by: 'ai', ai: part, reasons: verdict === rule.verdict ? rule.reasons : [said] };
  });
}
