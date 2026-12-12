'use client';

/** Runs any call script: shows one question, the answers, what to say next, and saves the result. */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowLeft, Lightbulb, MessageCircleQuestion, PhoneOff } from 'lucide-react';
import { FieldLabel, inputClassName } from '@/components/ui/Controls';
import { useYourName } from '@/components/ui/useYourName';
import {
  OTHER_ANSWER, applyAnswer, hasValue, landOn, nextNode, sectionIndex, str, textOf, visibleFields,
  type CallField, type Script, type ScriptContext, type ScriptNode,
} from '@/lib/calls/engine';
import { fieldOptions, labelOf } from '@/lib/calls/options';
import { NEEDS_FOLLOW_UP, OUTCOMES, OUTCOME_LABELS, finishProblems } from '@/lib/calls/outcomes';
import type { CallData, CallFields, CallOutcome, CallRecord, CallStep, CallValue } from '@/types/call';
import { CallFieldInput, chipClass, fromLocalInput, toLocalInput } from './CallFieldInput';
import { useCallSettings } from './callSettings';

const card = 'rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900';

const showValue = (field: CallField, data: CallData): string => {
  const v = data[field.key];
  if (Array.isArray(v)) return v.map((x) => labelOf(fieldOptions(field, data), x)).join(', ');
  if (!v) return '';
  if (field.type === 'datetime') return new Date(v).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
  return `${labelOf(fieldOptions(field, data), v)}${field.unit ? ` ${field.unit}` : ''}`;
};

/** Details set by an answer button (not by a box), shown in "Written down so far". */
const ANSWER_LABELS: Record<string, string> = {
  operatingType: 'Operator', authorityOwner: 'Authority', operatingScope: 'Runs', hasDispatcher: 'Has a dispatcher', usesFactoring: 'Factoring',
  authorityResult: 'FMCSA check', interest: 'Interest', issue: 'Problem', isAvailable: 'Available', changeType: 'Changed',
};

export function CallRunner({
  call,
  script,
  context,
  data,
  onData,
  onAutosave,
  onFinish,
  renderPanel,
  aside,
  canFinish,
}: {
  call: CallRecord;
  script: Script;
  context?: ScriptContext;
  data: CallData;
  onData: (patch: CallData) => void;
  onAutosave: (fields: Partial<CallFields>) => Promise<unknown>;
  onFinish: (fields: Partial<CallFields>) => Promise<void>;
  /** Extra block for a question (documents, rate check, recap…). */
  renderPanel?: (node: ScriptNode) => ReactNode;
  aside?: ReactNode;
  /** Extra reasons the call cannot be saved with this result. */
  canFinish?: (outcome: CallOutcome) => string[];
}) {
  const [yourName, setYourName] = useYourName();
  const [settings, setSettings] = useCallSettings();
  const ctx: ScriptContext = {
    ...context,
    me: yourName.trim() || '[your name]',
    company: settings.company.trim() || '[your company]',
    fee: settings.fee.trim() || '[your fee]',
    myPhone: settings.myPhone.trim() || '[your phone]',
  };

  const [path, setPath] = useState<CallStep[]>(call.path);
  const [current, setCurrent] = useState(() => (call.currentNode && script.nodes[call.currentNode] ? call.currentNode : landOn(script, script.start, data, ctx)));
  const [before, setBefore] = useState<CallData>({});
  const [reply, setReply] = useState('');
  const [explain, setExplain] = useState(false);
  const [other, setOther] = useState<{ text: string; goTo: string } | null>(null);
  const [ending, setEnding] = useState(false);
  const [outcome, setOutcome] = useState<CallOutcome | null>(call.outcome);
  const [notes, setNotes] = useState(call.notes);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [autosave, setAutosave] = useState<'saved' | 'saving' | 'failed'>('saved');
  const heading = useRef<HTMLHeadingElement>(null);

  const node = script.nodes[current];
  const atEnd = Boolean(node.end) || ending;
  const chosen = outcome ?? node.end ?? null;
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
      setAutosave('saving');
      autosaveRef.current(JSON.parse(snapshot) as Partial<CallFields>).then(
        () => setAutosave('saved'),
        () => setAutosave('failed')
      );
    }, 700);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [snapshot]);

  const moveTo = (id: string, withData: CallData, say: string) => {
    setBefore(id === current ? before : withData);
    setCurrent(id);
    setReply(say);
    setExplain(false);
    setOther(null);
    setEnding(false);
    setOutcome(null);
    setTimeout(() => heading.current?.focus(), 0);
  };

  const step = (answerId: string | null, text = '') => setPath((p) => [...p, { nodeId: current, answerId, text, at: new Date().toISOString() }]);

  const answer = (answerId: string) => {
    const picked = node.answers?.find((a) => a.id === answerId);
    if (picked?.set) onData(picked.set);
    const next = applyAnswer(script, current, answerId, data);
    const target = nextNode(script, current, answerId, next, ctx);
    if (!picked?.stay) step(answerId);
    if (target) moveTo(target, next, textOf(picked?.reply, next, ctx));
  };

  const goOn = () => {
    step(null);
    const target = node.next ? landOn(script, node.next, data, ctx) : null;
    if (target) moveTo(target, data, '');
  };

  const saveOther = () => {
    if (!other?.text.trim()) return;
    step(OTHER_ANSWER, other.text.trim());
    setNotes((n) => [n.trim(), `${node.title}: “${other.text.trim()}”`].filter(Boolean).join('\n'));
    moveTo(other.goTo, {}, '');
  };

  const back = () => {
    if (ending) return setEnding(false);
    const last = path[path.length - 1];
    if (!last) return;
    setPath(path.slice(0, -1));
    moveTo(last.nodeId, {}, '');
  };

  const finish = async () => {
    setError('');
    const problems = [...finishProblems({ kind: call.kind, data, outcome: chosen, followUpAt: followUpAt || null }), ...(chosen && canFinish ? canFinish(chosen) : [])];
    if (!yourName.trim()) problems.push('Enter your name in “Your details”.');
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

  const fields = visibleFields(node, data, before);
  const defaultGoTo = node.next ?? node.answers?.map((a) => a.next).find((n): n is string => typeof n === 'string') ?? script.start;
  const section = sectionIndex(script, current);

  // Everything captured, once per detail, in script order.
  const captured = new Map<string, { label: string; value: string }>();
  for (const [key, label] of Object.entries(ANSWER_LABELS)) if (hasValue(data[key])) captured.set(key, { label, value: String(data[key]).replace(/_/g, ' ') });
  for (const n of Object.values(script.nodes)) for (const f of n.fields ?? []) if (hasValue(data[f.key])) captured.set(f.key, { label: f.label, value: showValue(f, data) });

  // Asked for first while the script would still show gaps like [your name].
  const [detailsReady] = useState(Boolean(yourName.trim() && settings.company.trim()));
  const details = (
        <details className={card} open={!detailsReady || undefined}>
          <summary className="cursor-pointer text-sm font-semibold">Your details (used in the script)</summary>
          <div className="mt-3 space-y-3">
            <div>
              <FieldLabel label="Your name" htmlFor="my-name" />
              <input id="my-name" value={yourName} onChange={(e) => setYourName(e.target.value)} className={inputClassName} />
            </div>
            {(
              [
                ['company', 'Dispatch company'],
                ['myPhone', 'Your phone'],
                ['fee', 'Your fee, in words'],
              ] as const
            ).map(([key, label]) => (
              <div key={key}>
                <FieldLabel label={label} htmlFor={`my-${key}`} />
                <input id={`my-${key}`} value={settings[key]} placeholder={key === 'fee' ? 'e.g. a percent of the rate, or a flat fee per load' : undefined} onChange={(e) => setSettings({ ...settings, [key]: e.target.value })} className={inputClassName} />
              </div>
            ))}
          </div>
        </details>
  );

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start">
      <div className="min-w-0 space-y-4">
        <ol aria-label="Parts of the call" className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
          {script.sections.map((s, i) => (
            <li key={s} aria-current={i === section ? 'step' : undefined} className={i === section ? 'font-semibold text-blue-700 dark:text-blue-300' : 'text-slate-500 dark:text-slate-400'}>
              {s}
            </li>
          ))}
        </ol>

        <section aria-live="polite" className={`${card} sm:p-6`}>
          <h2 ref={heading} tabIndex={-1} className="text-sm font-semibold text-slate-600 outline-none dark:text-slate-300">
            {node.title}
          </h2>
          {reply && <p className="mt-3 border-l-2 border-emerald-500 pl-3 text-lg leading-relaxed text-slate-700 dark:text-slate-200">“{reply}”</p>}
          <p className="mt-3 text-xl font-medium leading-relaxed">“{textOf(node.say, data, ctx)}”</p>

          {(node.why || node.tip) && (
            <div className="mt-3 space-y-1 text-sm text-slate-600 dark:text-slate-400">
              {node.why && <p>Why we ask: {node.why}</p>}
              {node.tip && (
                <p className="flex items-start gap-1.5">
                  <Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
                  {textOf(node.tip, data, ctx)}
                </p>
              )}
            </div>
          )}
          {node.explain && (
            <div className="mt-2">
              <button type="button" aria-expanded={explain} onClick={() => setExplain(!explain)} className="inline-flex min-h-[36px] items-center gap-1.5 text-sm font-semibold text-blue-700 hover:underline dark:text-blue-300">
                <MessageCircleQuestion className="h-4 w-4" aria-hidden="true" />
                They don’t understand
              </button>
              {explain && <p className="mt-1 rounded-lg bg-blue-50 p-3 text-base leading-relaxed dark:bg-blue-950/40">“{node.explain}”</p>}
            </div>
          )}

          {fields.length > 0 && (
            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              {fields.map((f) => (
                <CallFieldInput key={f.key} field={f} data={data} onChange={(v: CallValue) => onData({ [f.key]: v })} />
              ))}
            </div>
          )}
          {node.panel && renderPanel && <div className="mt-5">{renderPanel(node)}</div>}

          {!atEnd && (
            <div className="mt-6 border-t border-slate-100 pt-4 dark:border-slate-800">
              {node.answers && (
                <>
                  <p className="mb-2 text-sm font-semibold">What did they say?</p>
                  <div className="flex flex-col items-stretch gap-2 sm:flex-row sm:flex-wrap">
                    {node.answers.map((a) => (
                      <button key={a.id} type="button" onClick={() => answer(a.id)} className={`${chipClass(false)} min-h-[44px] text-left`}>
                        {a.label}
                      </button>
                    ))}
                    <button type="button" onClick={() => setOther(other ? null : { text: '', goTo: defaultGoTo })} aria-expanded={Boolean(other)} className={`${chipClass(Boolean(other))} min-h-[44px] border-dashed text-left`}>
                      Something else…
                    </button>
                  </div>
                </>
              )}
              {other && (
                <div className="mt-3 grid gap-3 rounded-lg bg-slate-50 p-3 sm:grid-cols-2 dark:bg-slate-800/50">
                  <div className="sm:col-span-2">
                    <FieldLabel label="Their words" htmlFor="other-text" />
                    <textarea id="other-text" autoFocus rows={2} value={other.text} onChange={(e) => setOther({ ...other, text: e.target.value })} className={inputClassName} />
                  </div>
                  <div>
                    <FieldLabel label="Then go to" htmlFor="other-goto" />
                    <select id="other-goto" value={other.goTo} onChange={(e) => setOther({ ...other, goTo: e.target.value })} className={inputClassName}>
                      {script.sections.map((s) => (
                        <optgroup key={s} label={s}>
                          {Object.values(script.nodes).filter((n) => n.section === s).map((n) => (
                            <option key={n.id} value={n.id}>{n.title}</option>
                          ))}
                        </optgroup>
                      ))}
                    </select>
                  </div>
                  <div className="flex items-end">
                    <button type="button" disabled={!other.text.trim()} onClick={saveOther} className="min-h-[40px] rounded-lg bg-blue-600 px-4 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50">
                      Write it down and continue
                    </button>
                  </div>
                </div>
              )}
              <div className="mt-4 flex flex-wrap items-center gap-2">
                {!node.answers && (
                  <button type="button" onClick={goOn} className="min-h-[44px] rounded-lg bg-blue-600 px-5 text-sm font-semibold text-white hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500">
                    Next question
                  </button>
                )}
                {node.answers && node.next && (
                  <button type="button" onClick={goOn} className="min-h-[40px] rounded-lg px-3 text-sm font-medium text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800">
                    Skip for now
                  </button>
                )}
                {path.length > 0 && (
                  <button type="button" onClick={back} className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-3 text-sm font-medium text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800">
                    <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                    Back
                  </button>
                )}
                <button type="button" onClick={() => setEnding(true)} className="ml-auto inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-3 text-sm font-medium text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800">
                  <PhoneOff className="h-4 w-4" aria-hidden="true" />
                  End the call here
                </button>
              </div>
            </div>
          )}

          {atEnd && (
            <div className="mt-6 space-y-4 border-t border-slate-100 pt-4 dark:border-slate-800">
              <div role="group" aria-label="Result of the call">
                <p className="mb-2 text-sm font-semibold">Result of the call</p>
                <div className="flex flex-wrap gap-2">
                  {OUTCOMES[call.kind].map((o) => (
                    <button key={o} type="button" aria-pressed={chosen === o} onClick={() => setOutcome(o)} className={chipClass(chosen === o)}>
                      {OUTCOME_LABELS[o]}
                    </button>
                  ))}
                </div>
              </div>
              {!fields.some((f) => f.key === 'followUpAt') && (
                <div className="max-w-xs">
                  <FieldLabel label={chosen && NEEDS_FOLLOW_UP.includes(chosen) ? 'Call again on' : 'Call again on (optional)'} htmlFor="call-follow-up" />
                  <input id="call-follow-up" type="datetime-local" value={toLocalInput(followUpAt)} onChange={(e) => onData({ followUpAt: fromLocalInput(e.target.value) })} className={inputClassName} />
                </div>
              )}
              {error && <p role="alert" className="text-sm font-medium text-red-700 dark:text-red-400">{error}</p>}
              <div className="flex flex-wrap gap-2">
                <button type="button" disabled={saving} onClick={finish} className="min-h-[44px] rounded-lg bg-blue-600 px-5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50">
                  {saving ? 'Saving…' : 'Save the call'}
                </button>
                <button type="button" onClick={back} className="min-h-[44px] rounded-lg px-3 text-sm font-medium text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800">
                  Back to the script
                </button>
              </div>
            </div>
          )}
        </section>

        <section className={card}>
          <div className="flex items-center justify-between">
            <FieldLabel label="Notes" htmlFor="call-notes" />
            <span role="status" className={`text-xs ${autosave === 'failed' ? 'font-semibold text-red-700 dark:text-red-400' : 'text-slate-500'}`}>
              {autosave === 'saving' ? 'Saving…' : autosave === 'failed' ? 'Not saved. Check that the app is running.' : 'Saved'}
            </span>
          </div>
          <textarea id="call-notes" rows={4} value={notes} onChange={(e) => setNotes(e.target.value)} className={inputClassName} placeholder="Never write bank account or ID numbers here" />
        </section>
      </div>

      <aside className="space-y-4">
        {!detailsReady && details}
        {aside}
        <section className={card}>
          <h2 className="text-sm font-semibold">If they say…</h2>
          <div className="mt-2 divide-y divide-slate-100 dark:divide-slate-800">
            {script.objections.map((o) => (
              <details key={o.id} className="py-1">
                <summary className="cursor-pointer py-1.5 text-sm font-medium">{o.label}</summary>
                <p className="pb-2 text-sm leading-relaxed text-slate-700 dark:text-slate-200">{textOf(o.say, data, ctx)}</p>
                {o.goTo?.map((g) => (
                  <button key={g.node} type="button" onClick={() => { step(null); moveTo(g.node, {}, ''); }} className="mb-2 mr-3 text-sm font-semibold text-blue-700 hover:underline dark:text-blue-300">
                    {g.label}
                  </button>
                ))}
              </details>
            ))}
          </div>
        </section>
        <section className={card}>
          <h2 className="text-sm font-semibold">Written down so far</h2>
          {captured.size === 0 ? (
            <p className="mt-2 text-sm text-slate-500">Answers show up here as you go.</p>
          ) : (
            <dl className="mt-2 max-h-80 space-y-1.5 overflow-y-auto text-sm">
              {[...captured.entries()].map(([key, c]) => (
                <div key={key} className="flex justify-between gap-3">
                  <dt className="text-slate-500 dark:text-slate-400">{c.label}</dt>
                  <dd className="min-w-0 break-words text-right font-medium">{c.value}</dd>
                </div>
              ))}
            </dl>
          )}
        </section>
        {detailsReady && details}
      </aside>
    </div>
  );
}
