'use client';

/** New Carrier Call: every main question on one page. A question opens to its replies and follow-ups. */
import { ChevronDown } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { inputClassName } from '@/components/ui/Controls';
import { useYourName } from '@/components/ui/useYourName';
import { hasValue, str, type CallField, type ScriptContext } from '@/lib/calls/engine';
import { NEW_CARRIER_SHEET, PERSON_FIELDS } from '@/lib/calls/newCarrier';
import { NEEDS_FOLLOW_UP, OUTCOMES, OUTCOME_LABELS, finishProblems } from '@/lib/calls/outcomes';
import { answerText, chooseReply, pickedReply, sayText, shownFields, suggestedOutcome, type SheetQuestion, type SheetState } from '@/lib/calls/sheet';
import type { CallData, CallFields, CallOutcome, CallRecord } from '@/types/call';
import { AskDocuments } from './AskDocuments';
import { CallFieldInput, chipClass } from './CallFieldInput';
import { FmcsaLink } from './FmcsaLink';
import { MyDetails } from './MyDetails';
import { useCallSettings } from './callSettings';
import { useAutosave } from './useAutosave';

const SHEET = NEW_CARRIER_SHEET;
const FOLLOW_UP: CallField = { key: 'followUpAt', label: 'Call again', type: 'datetime' };
const ids = SHEET.map((q) => q.id);

export function NewCarrierCall({
  call,
  warning,
  onAutosave,
  onFinish,
}: {
  call: CallRecord;
  warning: (phone: string) => string | undefined;
  onAutosave: (fields: Partial<CallFields>) => Promise<unknown>;
  onFinish: (fields: Partial<CallFields>) => Promise<void>;
}) {
  const [yourName] = useYourName();
  const [settings, setSettings] = useCallSettings();
  const ctx: ScriptContext = {
    me: yourName.trim() || 'me',
    company: settings.company.trim() || 'our company',
    fee: settings.fee.trim() || '____',
    myPhone: settings.myPhone.trim(),
  };
  const [state, setState] = useState<SheetState>({ data: call.data, path: call.path });
  const { data, path } = state;
  const [open, setOpen] = useState<string[]>(() => [SHEET.find((q) => !answerText(q, { data: call.data, path: call.path }))?.id ?? ids[0]]);
  const [ownOutcome, setOwnOutcome] = useState<CallOutcome | null>(call.outcome);
  const [notes, setNotes] = useState(call.notes);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [needsDetails, setNeedsDetails] = useState(!yourName.trim() || !settings.company.trim());
  const [needsFee] = useState(!settings.fee.trim());

  const outcome = ownOutcome ?? suggestedOutcome(SHEET, state);
  const autosave = useAutosave<Partial<CallFields>>({ data, path, notes, dispatcher: yourName, outcome: ownOutcome }, onAutosave);

  const setData = (patch: CallData) => setState((s) => ({ ...s, data: { ...s.data, ...patch } }));
  const toggle = (id: string) => setOpen((o) => (o.includes(id) ? o.filter((x) => x !== id) : [...o, id]));

  const choose = (mainId: string, q: SheetQuestion, replyId: string) => {
    const again = pickedReply(q, path)?.id === replyId;
    const next = chooseReply(SHEET, state, q.id, again ? null : replyId, new Date().toISOString());
    setState(next);
    setError('');
    // Nothing more to say or ask here: go on to the next main question.
    const reply = pickedReply(q, next.path);
    const after = ids[ids.indexOf(mainId) + 1];
    if (reply && !reply.say && !reply.ask && !reply.fields && !q.fields && after) setOpen((o) => [...o.filter((x) => x !== mainId && x !== after), after]);
  };

  const finish = async () => {
    setError('');
    const problems = finishProblems({ kind: call.kind, data, outcome, followUpAt: str(data, 'followUpAt') || null });
    if (problems.length) {
      if (outcome === 'onboarding_started' && !hasValue(data.companyName)) setOpen((o) => (o.includes('numbers') ? o : [...o, 'numbers']));
      return setError(problems.join(' '));
    }
    setSaving(true);
    await autosave.stop();
    try {
      await onFinish({ data, path, notes, dispatcher: yourName, outcome, followUpAt: str(data, 'followUpAt') || null });
    } catch (e) {
      autosave.resume();
      setError(e instanceof Error ? e.message : 'The call could not be saved. Try again.');
      setSaving(false);
    }
  };

  if (needsDetails) return <MyDetails onDone={() => setNeedsDetails(false)} />;

  const fieldGrid = (prefix: string, fields: CallField[]) =>
    fields.length > 0 && (
      <div className="grid gap-4 sm:grid-cols-2">
        {fields.map((f) => (
          <CallFieldInput key={f.key} idPrefix={prefix} field={f} data={data} hideLabel={fields.length === 1 && f.type !== 'datetime'} onChange={(v) => setData({ [f.key]: v })} />
        ))}
      </div>
    );

  const body = (mainId: string, q: SheetQuestion): ReactNode => {
    const reply = pickedReply(q, path);
    return (
      <div className="space-y-4">
        {q.panel === 'fee' && needsFee && (
          <div>
            <label htmlFor="call-fee" className="mb-1.5 block text-sm font-medium">Your fee</label>
            <input id="call-fee" value={settings.fee} onChange={(e) => setSettings({ ...settings, fee: e.target.value })} className={inputClassName} />
          </div>
        )}
        {q.panel === 'fmcsa' && <FmcsaLink />}
        {q.panel === 'documents' && <AskDocuments data={data} onData={setData} company={settings.company} me={yourName} />}
        {fieldGrid(q.id, shownFields(q.fields, data))}
        {q.replies && (
          <div role="group" aria-label={sayText(q.say, data, ctx)} className="flex flex-wrap gap-2">
            {q.replies.map((r) => (
              <button key={r.id} type="button" aria-pressed={reply?.id === r.id} onClick={() => choose(mainId, q, r.id)} className={`${chipClass(reply?.id === r.id)} min-h-[44px]`}>
                {r.label}
              </button>
            ))}
          </div>
        )}
        {reply && (
          <div aria-live="polite" className="space-y-4 empty:hidden">
            {reply.say && <p className="text-base font-medium text-blue-800 dark:text-blue-300">{sayText(reply.say, data, ctx)}</p>}
            {fieldGrid(`${q.id}-${reply.id}`, shownFields(reply.fields, data))}
            {reply.ask?.map((f) => (
              <div key={f.id} className="space-y-3 border-l-2 border-slate-200 pl-4 dark:border-slate-700">
                <h3 className="text-base font-semibold">{sayText(f.say, data, ctx)}</h3>
                {body(mainId, f)}
              </div>
            ))}
          </div>
        )}
      </div>
    );
  };

  const allOpen = ids.every((id) => open.includes(id));
  const warn = warning(str(data, 'phone'));
  return (
    <div className="space-y-8">
      <div className="space-y-4">
        <h1 className="text-2xl font-semibold">New carrier</h1>
        {warn && <p role="alert" className="text-sm font-medium text-red-700 dark:text-red-400">{warn}</p>}
        {fieldGrid('person', PERSON_FIELDS)}
      </div>

      <div>
        <div className="mb-2 flex justify-end">
          <button type="button" onClick={() => setOpen(allOpen ? [] : ids)} className="min-h-[44px] rounded-lg px-3 text-sm font-medium text-slate-600 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-blue-500 dark:text-slate-300 dark:hover:bg-slate-800">
            {allOpen ? 'Close all' : 'Open all'}
          </button>
        </div>
        <ol className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900">
          {SHEET.map((q, i) => {
            const isOpen = open.includes(q.id);
            const answered = answerText(q, state);
            return (
              <li key={q.id}>
                <h2>
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    aria-controls={`q-${q.id}`}
                    onClick={() => toggle(q.id)}
                    className="flex w-full items-start gap-3 rounded-xl px-4 py-3 text-left focus-visible:outline-2 focus-visible:outline-blue-500"
                  >
                    <span className="w-6 shrink-0 text-base tabular-nums text-slate-500 dark:text-slate-400">{i + 1}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-base font-semibold">{sayText(q.say, data, ctx)}</span>
                      {answered && <span className="mt-0.5 block break-words text-sm text-blue-700 dark:text-blue-300">{answered}</span>}
                    </span>
                    <ChevronDown aria-hidden className={`mt-0.5 size-5 shrink-0 text-slate-500 ${isOpen ? 'rotate-180' : ''}`} />
                  </button>
                </h2>
                <div id={`q-${q.id}`} hidden={!isOpen} className="px-4 pb-5 sm:pl-13">
                  {isOpen && body(q.id, q)}
                </div>
              </li>
            );
          })}
        </ol>
      </div>

      <div>
        <label htmlFor="call-notes" className="mb-1.5 block text-sm font-medium">Note</label>
        <textarea id="call-notes" rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} className={inputClassName} />
        {autosave.failed && <p role="alert" className="mt-1 text-sm font-medium text-red-700 dark:text-red-400">Not saved. Check your internet connection.</p>}
      </div>

      <div className="space-y-4">
        <h2 className="text-base font-semibold">How did the call end?</h2>
        <div role="group" aria-label="Result" className="flex flex-wrap gap-2">
          {OUTCOMES.new_carrier.map((o) => (
            <button key={o} type="button" aria-pressed={outcome === o} onClick={() => { setOwnOutcome(o); setError(''); }} className={`${chipClass(outcome === o)} min-h-[44px]`}>
              {OUTCOME_LABELS[o]}
            </button>
          ))}
        </div>
        {outcome && NEEDS_FOLLOW_UP.includes(outcome) && fieldGrid('end', [FOLLOW_UP])}
        {error && <p role="alert" className="text-sm font-medium text-red-700 dark:text-red-400">{error}</p>}
        <button type="button" disabled={saving || !outcome} onClick={finish} className="min-h-[48px] rounded-lg bg-blue-600 px-6 text-base font-semibold text-white hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500 disabled:opacity-50">
          {saving ? 'Saving…' : 'Save call'}
        </button>
      </div>
    </div>
  );
}
