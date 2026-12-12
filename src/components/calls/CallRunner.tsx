'use client';

/** Runs any call script: the question, its answers and one note. Nothing else is shown on purpose. */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { inputClassName } from '@/components/ui/Controls';
import { useYourName } from '@/components/ui/useYourName';
import {
  OTHER_ANSWER, applyAnswer, hasValue, landOn, nextNode, str, textOf, visibleFields,
  type CallField, type Script, type ScriptContext, type ScriptNode,
} from '@/lib/calls/engine';
import { NEEDS_FOLLOW_UP, OUTCOMES, OUTCOME_LABELS, finishProblems } from '@/lib/calls/outcomes';
import type { CallData, CallFields, CallOutcome, CallRecord, CallStep, CallValue } from '@/types/call';
import { CallFieldInput, chipClass } from './CallFieldInput';
import { MyDetails } from './MyDetails';
import { useCallSettings } from './callSettings';

const FOLLOW_UP: CallField = { key: 'followUpAt', label: 'Call again', type: 'datetime' };
const COMPANY: CallField = { key: 'companyName', label: 'Company name', type: 'text' };
const primary = 'min-h-[48px] rounded-lg bg-blue-600 px-6 text-base font-semibold text-white hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500 disabled:opacity-50';
const quiet = 'min-h-[44px] rounded-lg px-3 text-sm font-medium text-slate-600 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-blue-500 dark:text-slate-300 dark:hover:bg-slate-800';
const answerClass = `${chipClass(false)} min-h-[52px] px-4 text-left text-base`;

export function CallRunner({
  call,
  script,
  context,
  data,
  onData,
  onAutosave,
  onFinish,
  renderPanel,
  warning,
  missingFor,
}: {
  call: CallRecord;
  script: Script;
  context?: ScriptContext;
  data: CallData;
  onData: (patch: CallData) => void;
  onAutosave: (fields: Partial<CallFields>) => Promise<unknown>;
  onFinish: (fields: Partial<CallFields>) => Promise<void>;
  /** Something to look at or tick for a question (documents, rate, recap…). */
  renderPanel?: (node: ScriptNode) => ReactNode;
  /** Only for something that must not be missed. */
  warning?: string;
  /** Details this result still needs. They are asked for right on the last screen. */
  missingFor?: (outcome: CallOutcome) => CallField[];
}) {
  const [yourName] = useYourName();
  const [settings, setSettings] = useCallSettings();
  const ctx: ScriptContext = {
    ...context,
    me: yourName.trim() || 'me',
    company: settings.company.trim() || 'our company',
    fee: settings.fee.trim() || '____',
    myPhone: settings.myPhone.trim(),
  };

  const [path, setPath] = useState<CallStep[]>(call.path);
  const [current, setCurrent] = useState(() => (call.currentNode && script.nodes[call.currentNode] ? call.currentNode : landOn(script, script.start, data, ctx)));
  const [before, setBefore] = useState<CallData>({});
  const [reply, setReply] = useState('');
  const [ending, setEnding] = useState(false);
  const [outcome, setOutcome] = useState<CallOutcome | null>(call.outcome);
  const [notes, setNotes] = useState(call.notes);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [asked, setAsked] = useState<CallField[]>([]);
  const [autosaveFailed, setAutosaveFailed] = useState(false);
  const [needsDetails, setNeedsDetails] = useState(!yourName.trim() || !settings.company.trim());
  const [needsFee] = useState(!settings.fee.trim());
  const heading = useRef<HTMLHeadingElement>(null);

  const node = script.nodes[current];
  const atEnd = Boolean(node.end) || ending;
  const chosen = ending ? outcome : (node.end ?? null);
  const followUpAt = str(data, 'followUpAt');

  // Save shortly after every change, so a closed tab or a refresh loses nothing.
  const first = useRef(true);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const finished = useRef(false);
  const snapshot = JSON.stringify({ data, path, currentNode: current, notes, dispatcher: yourName });
  const autosaveRef = useRef(onAutosave);
  useEffect(() => {
    autosaveRef.current = onAutosave;
  });
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    timer.current = setTimeout(() => {
      if (finished.current) return;
      autosaveRef.current(JSON.parse(snapshot) as Partial<CallFields>).then(
        () => setAutosaveFailed(false),
        () => setAutosaveFailed(true)
      );
    }, 700);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [snapshot]);

  const moveTo = (id: string, withData: CallData) => {
    setBefore(withData);
    setCurrent(id);
    setReply('');
    setEnding(false);
    setOutcome(null);
    setAsked([]);
    setError('');
    setTimeout(() => {
      heading.current?.focus();
      window.scrollTo({ top: 0 });
    }, 0);
  };

  const step = (answerId: string | null) => setPath((p) => [...p, { nodeId: current, answerId, text: '', at: new Date().toISOString() }]);

  const answer = (answerId: string) => {
    const picked = node.answers?.find((a) => a.id === answerId);
    if (picked?.set) onData(picked.set);
    if (picked?.stay) return setReply(picked.reply ?? '');
    const next = applyAnswer(script, current, answerId, data);
    const target = nextNode(script, current, answerId, next, ctx);
    step(answerId);
    if (target) moveTo(target, next);
  };

  const goOn = (withData: CallData = data, answerId: string | null = null) => {
    const to = node.next ?? node.answers?.map((a) => a.next).find((n): n is string => typeof n === 'string');
    if (!to) return;
    step(answerId);
    moveTo(landOn(script, to, withData, ctx), withData);
  };

  const fields = visibleFields(node, data, before);

  const change = (field: CallField, value: CallValue) => {
    onData({ [field.key]: value });
    // One question with one choice: picking it is the answer.
    if (atEnd || node.answers || node.panel || field.type !== 'choice' || !hasValue(value)) return;
    const next = { ...data, [field.key]: value };
    if (fields.length === 1 && visibleFields(node, next, before).length === 1) goOn(next);
  };

  const back = () => {
    if (ending) return setEnding(false);
    const last = path[path.length - 1];
    if (!last) return;
    setPath(path.slice(0, -1));
    moveTo(last.nodeId, {});
  };

  const finish = async () => {
    setError('');
    const missing = chosen && missingFor ? missingFor(chosen) : [];
    if (missing.length) {
      setAsked((prev) => [...prev, ...missing.filter((m) => !prev.some((f) => f.key === m.key))]);
      return setError('Please fill these in.');
    }
    const problems = finishProblems({ kind: call.kind, data, outcome: chosen, followUpAt: followUpAt || null });
    if (problems.length) return setError(problems.join(' '));
    setSaving(true);
    finished.current = true;
    if (timer.current) clearTimeout(timer.current);
    try {
      await onFinish({ data, path, currentNode: current, notes, dispatcher: yourName, outcome: chosen, followUpAt: followUpAt || null });
    } catch (e) {
      finished.current = false;
      setError(e instanceof Error ? e.message : 'The call could not be saved. Try again.');
      setSaving(false);
    }
  };

  if (needsDetails) return <MyDetails onDone={() => setNeedsDetails(false)} />;

  // What to fill in: the question's own boxes, or only what the result needs.
  const shown = ending ? (chosen && NEEDS_FOLLOW_UP.includes(chosen) ? [FOLLOW_UP] : []) : [...fields];
  if (atEnd && chosen === 'onboarding_started' && !hasValue(before.companyName)) shown.unshift(COMPANY);
  if (atEnd) shown.push(...asked.filter((a) => !shown.some((f) => f.key === a.key)));
  const question = ending ? 'How did the call end?' : reply || textOf(node.say, data, ctx);

  return (
    <div className="space-y-6">
      <h1 ref={heading} tabIndex={-1} aria-live="polite" className="text-2xl font-semibold leading-snug outline-none">
        {question}
      </h1>

      {warning && !atEnd && <p role="alert" className="text-sm font-medium text-red-700 dark:text-red-400">{warning}</p>}

      {!ending && node.panel === 'fee' && needsFee && (
        <div>
          <label htmlFor="call-fee" className="mb-1.5 block text-sm font-medium">Your fee</label>
          <input id="call-fee" value={settings.fee} onChange={(e) => setSettings({ ...settings, fee: e.target.value })} className={inputClassName} />
        </div>
      )}
      {!ending && node.panel && renderPanel?.(node)}

      {ending && (
        <div role="group" aria-label="Result" className="grid gap-2 sm:grid-cols-2">
          {OUTCOMES[call.kind].map((o) => (
            <button key={o} type="button" aria-pressed={chosen === o} onClick={() => { setOutcome(o); setAsked([]); setError(''); }} className={`${chipClass(chosen === o)} min-h-[52px] px-4 text-left text-base`}>
              {OUTCOME_LABELS[o]}
            </button>
          ))}
        </div>
      )}

      {shown.length > 0 && (
        <div className="grid gap-4 sm:grid-cols-2">
          {shown.map((f) => (
            <CallFieldInput key={f.key} field={f} data={data} hideLabel={shown.length === 1 && !atEnd} onChange={(v) => change(f, v)} />
          ))}
        </div>
      )}

      {!atEnd && node.answers && (
        <div className="grid gap-2 sm:grid-cols-2">
          {node.answers.map((a) => (
            <button key={a.id} type="button" onClick={() => answer(a.id)} className={answerClass}>
              {a.label}
            </button>
          ))}
          <button type="button" onClick={() => goOn(data, OTHER_ANSWER)} className={answerClass}>
            Other
          </button>
        </div>
      )}

      {!atEnd && !node.answers && (
        <button type="button" onClick={() => goOn()} className={primary}>
          Next
        </button>
      )}

      {atEnd && (
        <div className="space-y-3">
          {error && <p role="alert" className="text-sm font-medium text-red-700 dark:text-red-400">{error}</p>}
          <button type="button" disabled={saving || !chosen} onClick={finish} className={primary}>
            {saving ? 'Saving…' : 'Save call'}
          </button>
        </div>
      )}

      <div>
        <label htmlFor="call-notes" className="mb-1.5 block text-sm font-medium">Note</label>
        <textarea id="call-notes" rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} className={inputClassName} />
        {autosaveFailed && <p role="alert" className="mt-1 text-sm font-medium text-red-700 dark:text-red-400">Not saved. Check that the app is running.</p>}
      </div>

      <div className="flex justify-between">
        {path.length > 0 || ending ? <button type="button" onClick={back} className={quiet}>Back</button> : <span />}
        {!atEnd && <button type="button" onClick={() => { setOutcome(null); setEnding(true); }} className={quiet}>End call</button>}
      </div>
    </div>
  );
}
