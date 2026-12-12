/**
 * The call-script engine: one question at a time, with answers that lead to different next steps.
 * No file or network access here, so every script can be tested.
 */
import type { CallData, CallOutcome, CallStep, CallValue } from '@/types/call';

/** Extra facts a script can use in its sentences (names, the selected truck, the rate check…). */
export type ScriptContext = Record<string, string>;

type Text = string | ((d: CallData, ctx: ScriptContext) => string);

export interface CallField {
  key: string;
  label: string;
  type: 'text' | 'number' | 'tel' | 'email' | 'date' | 'time' | 'datetime' | 'textarea' | 'choice' | 'multi';
  options?: { value: string; label: string }[];
  placeholder?: string;
  hint?: string;
  unit?: string;
  showIf?: (d: CallData) => boolean;
}

export interface CallAnswer {
  id: string;
  label: string;
  /** What to say back. */
  reply?: Text;
  /** Where to go next. Left out = the question's own `next`. */
  next?: string | ((d: CallData) => string);
  /** Details this answer fills in. */
  set?: CallData;
  /** Stay on the question (e.g. after explaining a word). */
  stay?: boolean;
}

export interface ScriptNode {
  id: string;
  section: string;
  title: string;
  say: Text;
  /** Why we ask. */
  why?: string;
  /** Simple words to use when they do not understand. */
  explain?: string;
  /** Tip for the dispatcher only (not read out). */
  tip?: Text;
  answers?: CallAnswer[];
  fields?: CallField[];
  /** Where to go when no answer says otherwise. */
  next?: string;
  /** Hide details that were already given earlier, and skip the question when nothing is left to ask. */
  onlyMissing?: boolean;
  skipIf?: (d: CallData, ctx: ScriptContext) => boolean;
  /** Special block under the question. */
  panel?: 'documents' | 'rate' | 'recap' | 'miles' | 'load_so_far';
  /** The call ends here, with this result suggested. */
  end?: CallOutcome;
}

export interface Objection {
  id: string;
  label: string;
  say: Text;
  /** Optional jump after answering it. */
  goTo?: { label: string; node: string }[];
}

export interface Script {
  start: string;
  sections: string[];
  nodes: Record<string, ScriptNode>;
  objections: Objection[];
}

export const OTHER_ANSWER = 'other';

export function makeScript(start: string, sections: string[], nodes: ScriptNode[], objections: Objection[]): Script {
  return { start, sections, nodes: Object.fromEntries(nodes.map((n) => [n.id, n])), objections };
}

export function textOf(text: Text | undefined, d: CallData, ctx: ScriptContext): string {
  if (!text) return '';
  return typeof text === 'function' ? text(d, ctx) : text;
}

export function hasValue(v: CallValue | undefined): boolean {
  return Array.isArray(v) ? v.length > 0 : Boolean(v && v.trim());
}

export const str = (d: CallData, key: string): string => (typeof d[key] === 'string' ? (d[key] as string) : '');
export const list = (d: CallData, key: string): string[] => (Array.isArray(d[key]) ? (d[key] as string[]) : []);

/** The details to ask for on this question. `before` is what was known when the question opened. */
export function visibleFields(node: ScriptNode, d: CallData, before: CallData): CallField[] {
  return (node.fields ?? []).filter((f) => (!f.showIf || f.showIf(d)) && !(node.onlyMissing && hasValue(before[f.key])));
}

/** Nothing left to ask here: it was already answered earlier in the call or is on the carrier's profile. */
export function isSkipped(node: ScriptNode, d: CallData, ctx: ScriptContext): boolean {
  if (node.skipIf?.(d, ctx)) return true;
  return Boolean(node.onlyMissing && node.fields?.length && !node.answers && visibleFields(node, d, d).length === 0);
}

/** Follows skipped questions until one that still needs asking. */
export function landOn(script: Script, id: string, d: CallData, ctx: ScriptContext): string {
  let at = id;
  for (let i = 0; i < 100; i++) {
    const node = script.nodes[at];
    if (!node) return script.start;
    if (!isSkipped(node, d, ctx) || !node.next) return at;
    at = node.next;
  }
  return at;
}

/** The question after this one, or null when the call can end. */
export function nextNode(script: Script, nodeId: string, answerId: string | null, d: CallData, ctx: ScriptContext): string | null {
  const node = script.nodes[nodeId];
  if (!node || node.end) return null;
  const answer = node.answers?.find((a) => a.id === answerId);
  if (answer?.stay) return nodeId;
  const target = typeof answer?.next === 'function' ? answer.next(d) : (answer?.next ?? node.next);
  return target ? landOn(script, target, d, ctx) : null;
}

export function applyAnswer(script: Script, nodeId: string, answerId: string, d: CallData): CallData {
  const set = script.nodes[nodeId]?.answers?.find((a) => a.id === answerId)?.set;
  return set ? { ...d, ...set } : d;
}

/** How far along the call is, by section (for the progress line). */
export function sectionIndex(script: Script, nodeId: string): number {
  return Math.max(0, script.sections.indexOf(script.nodes[nodeId]?.section ?? ''));
}

/** A readable list of what was asked and answered. */
export function callSummary(script: Script, path: CallStep[]): string[] {
  return path.flatMap((s) => {
    const node = script.nodes[s.nodeId];
    if (!node) return [];
    const answer = s.answerId === OTHER_ANSWER ? `Said: “${s.text}”` : (node.answers?.find((a) => a.id === s.answerId)?.label ?? '');
    return answer ? [`${node.title}${node.title.endsWith('?') ? '' : ':'} ${answer}`] : [];
  });
}

/** Problems in a script: a missing question, or a path that can never end. Used by the tests. */
export function checkScript(script: Script): string[] {
  const problems: string[] = [];
  const targets = (n: ScriptNode): string[] => {
    const out = n.next ? [n.next] : [];
    for (const a of n.answers ?? []) {
      if (typeof a.next === 'string') out.push(a.next);
      if (!a.next && !a.stay && !n.next) problems.push(`${n.id}.${a.id} goes nowhere`);
    }
    return out;
  };
  for (const n of Object.values(script.nodes)) {
    if (!script.sections.includes(n.section)) problems.push(`${n.id} has an unknown section "${n.section}"`);
    for (const t of targets(n)) if (!script.nodes[t]) problems.push(`${n.id} points to missing "${t}"`);
    if (!n.end && !n.next && !n.answers?.length) problems.push(`${n.id} is a dead end`);
    if ((n.onlyMissing || n.skipIf) && !n.next) problems.push(`${n.id} can be skipped but has no next`);
  }
  for (const o of script.objections) for (const g of o.goTo ?? []) if (!script.nodes[g.node]) problems.push(`objection ${o.id} points to missing "${g.node}"`);
  // Every question must be able to reach an ending.
  const ends = new Set(Object.values(script.nodes).filter((n) => n.end).map((n) => n.id));
  for (let changed = true; changed; ) {
    changed = false;
    for (const n of Object.values(script.nodes)) {
      if (!ends.has(n.id) && targets(n).some((t) => ends.has(t))) {
        ends.add(n.id);
        changed = true;
      }
    }
  }
  for (const id of Object.keys(script.nodes)) if (!ends.has(id)) problems.push(`${id} can never reach the end of the call`);
  return problems;
}
