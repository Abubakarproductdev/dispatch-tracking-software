/**
 * A call sheet: all main questions on one page. Each question opens to its possible replies,
 * and a reply can show what to say back, boxes to fill in, and its own follow-up questions.
 * No file or network access here, so every rule can be tested.
 */
import type { CallData, CallOutcome, CallStep } from '@/types/call';
import { hasValue, textOf, type CallField, type ScriptContext } from './engine';
import { fieldOptions, labelOf } from './options';

type Text = string | ((d: CallData, ctx: ScriptContext) => string);

export interface SheetReply {
  id: string;
  label: string;
  /** What to say back. */
  say?: Text;
  /** Details this reply fills in. */
  set?: CallData | ((d: CallData) => CallData);
  fields?: CallField[];
  /** Follow-up questions, only for this reply. */
  ask?: SheetQuestion[];
  /** How the call most likely ends after this reply. The dispatcher can still change it. */
  result?: CallOutcome;
  /** Main questions that carry on this conversation: shown here, in this order, and no longer in the main list. */
  then?: string[];
  /** Main questions this reply already answered: no longer shown. */
  covers?: string[];
}

export interface SheetQuestion {
  id: string;
  /** Short name, for the list of answers afterwards. */
  title: string;
  say: Text;
  replies?: SheetReply[];
  fields?: CallField[];
  panel?: 'documents' | 'fmcsa' | 'fee' | 'place';
}

export interface SheetState {
  data: CallData;
  path: CallStep[];
}

const repliesAsk = (q: SheetQuestion): SheetQuestion[] => (q.replies ?? []).flatMap((r) => r.ask ?? []);

/** Every question, follow-ups included. */
export function allQuestions(sheet: SheetQuestion[]): SheetQuestion[] {
  return sheet.flatMap((q) => [q, ...allQuestions(repliesAsk(q))]);
}

export function pickedReply(q: SheetQuestion, path: CallStep[]): SheetReply | null {
  const step = path.findLast((s) => s.nodeId === q.id);
  return q.replies?.find((r) => r.id === step?.answerId) ?? null;
}

/** The questions that count now: the main ones, plus the follow-ups of the picked replies. */
export function activeQuestions(sheet: SheetQuestion[], path: CallStep[]): SheetQuestion[] {
  return sheet.flatMap((q) => [q, ...activeQuestions(pickedReply(q, path)?.ask ?? [], path)]);
}

/** Main questions that moved into a conversation, or that a reply already answered. */
export function movedQuestions(sheet: SheetQuestion[], path: CallStep[]): { moved: Set<string>; covered: Set<string> } {
  const replies = activeQuestions(sheet, path).flatMap((q) => pickedReply(q, path) ?? []);
  return { moved: new Set(replies.flatMap((r) => r.then ?? [])), covered: new Set(replies.flatMap((r) => r.covers ?? [])) };
}

const setOf = (r: SheetReply, d: CallData): CallData => (typeof r.set === 'function' ? r.set(d) : (r.set ?? {}));

/** The details these questions fill in. */
function keysOf(questions: SheetQuestion[], path: CallStep[], d: CallData): Set<string> {
  return new Set(
    questions.flatMap((q) => {
      const reply = pickedReply(q, path);
      return [...(q.fields ?? []), ...(reply?.fields ?? [])].map((f) => f.key).concat(reply ? Object.keys(setOf(reply, d)) : []);
    })
  );
}

/**
 * Picks a reply, or takes it back with null. What belonged only to the earlier reply (its details
 * and follow-up answers) is removed, so a changed answer never leaves old details behind.
 */
export function chooseReply(sheet: SheetQuestion[], state: SheetState, questionId: string, replyId: string | null, at: string): SheetState {
  const q = allQuestions(sheet).find((x) => x.id === questionId);
  if (!q) return state;
  const under = [q, ...allQuestions(repliesAsk(q))];
  const oldKeys = keysOf(under, state.path, state.data);
  const path = state.path.filter((s) => !under.some((u) => u.id === s.nodeId));
  if (replyId) path.push({ nodeId: q.id, answerId: replyId, text: '', at });

  const stillUsed = keysOf(activeQuestions(sheet, path), path, state.data);
  const data: CallData = Object.fromEntries(Object.entries(state.data).filter(([k]) => !oldKeys.has(k) || stillUsed.has(k)));
  const reply = pickedReply(q, path);
  return { path, data: reply ? { ...data, ...setOf(reply, data) } : data };
}

export const shownFields = (fields: CallField[] | undefined, d: CallData): CallField[] => (fields ?? []).filter((f) => !f.showIf || f.showIf(d));

function fieldText(f: CallField, d: CallData): string {
  const value = d[f.key];
  if (!hasValue(value)) return '';
  if (f.type === 'datetime') return new Date(String(value)).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
  const text = (Array.isArray(value) ? value : [value]).map((v) => labelOf(fieldOptions(f, d), v)).join(', ');
  return f.unit ? `${text} ${f.unit}` : f.options?.length === 2 ? `${f.label}: ${text}` : text;
}

/** What was answered, in one line. Empty = not asked yet. */
export function answerText(q: SheetQuestion, { data, path }: SheetState): string {
  const reply = pickedReply(q, path);
  const own = [reply?.label ?? '', ...shownFields([...(q.fields ?? []), ...(reply?.fields ?? [])], data).map((f) => fieldText(f, data))];
  return own.concat((reply?.ask ?? []).map((f) => answerText(f, { data, path }))).filter(Boolean).join(', ');
}

/** The most likely result, from the last reply that points to one. */
export function suggestedOutcome(sheet: SheetQuestion[], { data, path }: SheetState): CallOutcome | null {
  const results = activeQuestions(sheet, path).flatMap((q) => pickedReply(q, path)?.result ?? []);
  return results.at(-1) ?? (hasValue(data.companyName) ? 'onboarding_started' : null);
}

/** The answers to keep when calling someone again: all but the greeting and the replies that ended the last call. */
export function carryOver(sheet: SheetQuestion[], path: CallStep[]): CallStep[] {
  const drop = (q: SheetQuestion): boolean => q.id === sheet[0]?.id || Boolean(pickedReply(q, path)?.result) || (pickedReply(q, path)?.ask ?? []).some(drop);
  const gone = new Set(sheet.filter(drop).flatMap((q) => allQuestions([q])).map((q) => q.id));
  return path.filter((s) => !gone.has(s.nodeId));
}

export function sheetSummary(sheet: SheetQuestion[], state: SheetState): string[] {
  return sheet.flatMap((q) => {
    const text = answerText(q, state);
    return text ? [`${q.title}: ${text}`] : [];
  });
}

export const sayText = (say: Text | undefined, d: CallData, ctx: ScriptContext): string => textOf(say, d, ctx);
