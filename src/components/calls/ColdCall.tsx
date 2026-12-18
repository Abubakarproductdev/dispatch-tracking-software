'use client';

/** Cold call: the questions to ask in order, and next to them what to answer when the driver says something. */
import { Check, X } from 'lucide-react';
import { useRef, useState } from 'react';
import { inputClassName } from '@/components/ui/Controls';
import { useYourName } from '@/components/ui/useYourName';
import { COLD_PERSON, COLD_REPLIES, COLD_SCRIPT, COLD_SHEET, coldOutcome } from '@/lib/calls/coldCall';
import { str, type CallField, type ScriptContext } from '@/lib/calls/engine';
import { NEEDS_FOLLOW_UP, OUTCOMES, OUTCOME_LABELS, finishProblems } from '@/lib/calls/outcomes';
import { answerText, chooseReply, movedQuestions, pickedReply, sayText, type SheetQuestion, type SheetState } from '@/lib/calls/sheet';
import type { CallData, CallFields, CallOutcome, CallRecord } from '@/types/call';
import { chipClass } from './CallFieldInput';
import { MyDetails } from './MyDetails';
import { FieldGrid, QuestionBody, ReplyBody, type SheetTools } from './SheetParts';
import { useCallSettings } from './callSettings';
import { useAutosave } from './useAutosave';

const FOLLOW_UP: CallField = { key: 'followUpAt', label: 'Call again', type: 'datetime' };

export function ColdCall({
  call,
  warning,
  onAutosave,
  onFinish,
}: {
  call: CallRecord;
  warning: (phone: string) => string | undefined;
  onAutosave: (fields: Partial<CallFields>) => Promise<unknown>;
  onFinish: (fields: Partial<CallFields>, callNext: boolean) => Promise<void>;
}) {
  const [yourName] = useYourName();
  const [settings, setSettings] = useCallSettings();
  const ctx: ScriptContext = {
    me: yourName.trim() || 'me',
    company: settings.company.trim() || 'our company',
    fee: settings.fee.trim() || '____',
    place: settings.place.trim() || '____',
    myPhone: settings.myPhone.trim(),
  };
  const [state, setState] = useState<SheetState>({ data: call.data, path: call.path });
  const { data, path } = state;
  const [ownOutcome, setOwnOutcome] = useState<CallOutcome | null>(call.outcome);
  const [notes, setNotes] = useState(call.notes);
  const [said, setSaid] = useState<string | null>(null);
  const [showReplies, setShowReplies] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [needsDetails, setNeedsDetails] = useState(!yourName.trim() || !settings.company.trim());
  const [asks] = useState({ fee: !settings.fee.trim(), place: !settings.place.trim() });
  const openReplies = useRef<HTMLButtonElement>(null);

  const outcome = ownOutcome ?? coldOutcome(path);
  const followUpAt = str(data, 'followUpAt') || null;
  const autosave = useAutosave<Partial<CallFields>>({ data, path, notes, dispatcher: yourName, outcome: ownOutcome }, onAutosave);

  const setData = (patch: CallData) => {
    setError('');
    setState((s) => ({ ...s, data: { ...s.data, ...patch } }));
  };
  const answer = (q: SheetQuestion, replyId: string | null) => {
    setError('');
    // A new answer can change how the call ends, so an earlier own choice no longer counts.
    setOwnOutcome(null);
    setState((s) => chooseReply(COLD_SHEET, s, q.id, replyId, new Date().toISOString()));
  };

  const tools: SheetTools = {
    state,
    ctx,
    onData: setData,
    onChoose: (q, replyId) => answer(q, pickedReply(q, path)?.id === replyId ? null : replyId),
    main: (id) => COLD_SCRIPT.find((q) => q.id === id),
  };

  /** First tap notes it and shows the answer. A tap on the open one takes it back. */
  const tapReply = (q: SheetQuestion) => {
    if (said === q.id) {
      answer(q, null);
      setSaid(null);
    } else {
      if (!pickedReply(q, path)) answer(q, 'said');
      setSaid(q.id);
    }
  };
  const closeReplies = () => {
    setShowReplies(false);
    openReplies.current?.focus();
  };

  const finish = async (callNext: boolean) => {
    setError('');
    const problems = finishProblems({ kind: call.kind, data, outcome, followUpAt });
    if (problems.length) return setError(problems.join(' '));
    setSaving(true);
    await autosave.stop();
    try {
      await onFinish({ data, path, notes, dispatcher: yourName, outcome, followUpAt }, callNext);
    } catch (e) {
      autosave.resume();
      setError(e instanceof Error ? e.message : 'The call could not be saved. Try again.');
      setSaving(false);
    }
  };

  if (needsDetails) return <div className="max-w-2xl"><MyDetails onDone={() => setNeedsDetails(false)} /></div>;

  const warn = warning(str(data, 'phone'));
  const answered = (q: SheetQuestion) => Boolean(answerText(q, state));
  const { moved, covered } = movedQuestions(COLD_SCRIPT, path);
  const numbered = COLD_SCRIPT.map((q, i) => ({ q, n: i + 1 })).filter(({ q }) => !covered.has(q.id));
  const left = numbered.filter(({ q }) => !answered(q));

  const replyList = (
    <ul className="divide-y divide-slate-100 dark:divide-slate-800">
      {COLD_REPLIES.map((q) => {
        const reply = pickedReply(q, path);
        const isOpen = said === q.id && reply !== null;
        const setting = q.panel === 'fee' || q.panel === 'place' ? q.panel : null;
        return (
          <li key={q.id}>
            <button
              type="button"
              aria-expanded={isOpen}
              onClick={() => tapReply(q)}
              className={`flex min-h-[44px] w-full items-center justify-between gap-2 px-4 py-2 text-left text-sm font-medium focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue-500 ${isOpen ? 'bg-blue-600 text-white' : 'hover:bg-slate-50 dark:hover:bg-slate-800'}`}
            >
              {sayText(q.say, data, ctx)}
              {reply && <Check aria-label="They said this" className="size-4 shrink-0" />}
            </button>
            {isOpen && (
              <div className="space-y-4 px-4 py-3">
                {setting && asks[setting] && (
                  <div>
                    <label htmlFor={`cold-${setting}`} className="mb-1.5 block text-sm font-medium">{setting === 'fee' ? 'Your fee' : 'Your city or country'}</label>
                    <input id={`cold-${setting}`} value={settings[setting]} onChange={(e) => setSettings({ ...settings, [setting]: e.target.value })} className={inputClassName} />
                  </div>
                )}
                <ReplyBody q={q} reply={reply} tools={tools} />
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );

  return (
    <div className="gap-6 pb-20 lg:grid lg:grid-cols-[minmax(0,1fr)_320px] lg:items-start lg:pb-0">
      <div className="space-y-8">
        <div className="space-y-4">
          <h1 className="text-2xl font-semibold">Cold call</h1>
          {warn && <p role="alert" className="text-sm font-medium text-red-700 dark:text-red-400">{warn}</p>}
          <div className="grid gap-4 sm:grid-cols-3 [&>div]:contents">
            <FieldGrid prefix="person" fields={COLD_PERSON} data={data} onData={setData} />
          </div>
        </div>

        <ol className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900">
          {numbered.filter(({ q }) => !moved.has(q.id)).map(({ q, n }) => (
            <li key={q.id} id={`ask-${q.id}`} className="flex scroll-mt-4 gap-3 px-4 py-5">
              <span className={`flex size-7 shrink-0 items-center justify-center rounded-full text-sm font-semibold tabular-nums ${answered(q) ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200'}`}>
                {answered(q) ? <Check aria-label={`${n}, asked`} className="size-4" /> : n}
              </span>
              <div className="min-w-0 flex-1 space-y-3">
                <h2 className="text-lg font-semibold leading-snug">{sayText(q.say, data, ctx)}</h2>
                <QuestionBody q={q} tools={tools} />
              </div>
            </li>
          ))}
        </ol>

        <div>
          <label htmlFor="call-notes" className="mb-1.5 block text-sm font-medium">Note</label>
          <textarea id="call-notes" rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} className={inputClassName} />
          {autosave.failed && <p role="alert" className="mt-1 text-sm font-medium text-red-700 dark:text-red-400">Not saved. Check your internet connection.</p>}
        </div>

        <div className="space-y-4">
          {left.length > 0 && left.length < numbered.length && (
            <p className="flex flex-wrap items-center gap-2 text-sm">
              Not asked yet:
              {left.map(({ q, n }) => (
                <a key={q.id} href={`#ask-${q.id}`} aria-label={`${n}, ${q.title}`} className="inline-flex size-11 items-center justify-center rounded-lg border border-slate-300 font-semibold tabular-nums hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800">{n}</a>
              ))}
            </p>
          )}
          <h2 className="text-base font-semibold">How did the call end?</h2>
          <div role="group" aria-label="Result" className="flex flex-wrap gap-2">
            {OUTCOMES.cold_call.map((o) => (
              <button key={o} type="button" aria-pressed={outcome === o} onClick={() => { setOwnOutcome(o); setError(''); }} className={`${chipClass(outcome === o)} min-h-[44px]`}>
                {OUTCOME_LABELS[o]}
              </button>
            ))}
          </div>
          {outcome && (NEEDS_FOLLOW_UP.includes(outcome) || outcome === 'interested') && <FieldGrid prefix="end" fields={[FOLLOW_UP]} data={data} onData={setData} />}
          {error && <p role="alert" className="text-sm font-medium text-red-700 dark:text-red-400">{error}</p>}
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={saving || !outcome} onClick={() => finish(true)} className="min-h-[48px] rounded-lg bg-blue-600 px-6 text-base font-semibold text-white hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500 disabled:opacity-50">
              {saving ? 'Saving…' : 'Save and call next'}
            </button>
            <button type="button" disabled={saving || !outcome} onClick={() => finish(false)} className="min-h-[48px] rounded-lg border border-slate-300 px-6 text-base font-semibold hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500 disabled:opacity-50 dark:border-slate-700 dark:hover:bg-slate-800">
              Save
            </button>
          </div>
        </div>
      </div>

      {/* Beside the questions on a computer, a panel from the bottom on a phone. */}
      <button ref={openReplies} type="button" aria-expanded={showReplies} onClick={() => setShowReplies(true)} className="fixed inset-x-4 bottom-4 z-30 min-h-[52px] rounded-xl bg-slate-900 text-base font-semibold text-white shadow-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500 lg:hidden dark:bg-slate-100 dark:text-slate-900">
        If they say…
      </button>
      <aside
        aria-label="If they say"
        onKeyDown={(e) => e.key === 'Escape' && closeReplies()}
        className={`${showReplies ? 'fixed' : 'hidden'} inset-x-0 bottom-0 z-40 max-h-[75dvh] overflow-y-auto overscroll-contain rounded-t-2xl border border-slate-200 bg-white shadow-2xl lg:sticky lg:inset-x-auto lg:bottom-auto lg:top-4 lg:block lg:max-h-[calc(100dvh-2rem)] lg:rounded-xl lg:shadow-none dark:border-slate-800 dark:bg-slate-900`}
      >
        <div className="sticky top-0 z-10 flex min-h-[52px] items-center justify-between border-b border-slate-200 bg-white pl-4 pr-1 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-base font-semibold">If they say…</h2>
          <button type="button" aria-label="Close" onClick={closeReplies} className="flex size-11 items-center justify-center rounded-lg hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-blue-500 lg:hidden dark:hover:bg-slate-800">
            <X aria-hidden className="size-5" />
          </button>
        </div>
        {replyList}
      </aside>
    </div>
  );
}
