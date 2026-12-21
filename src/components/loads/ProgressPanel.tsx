'use client';

import { useState } from 'react';
import { Bell, Check, CircleDot, Copy, FileText, MapPin, Timer, UserRound } from 'lucide-react';
import { SectionCard, inputClassName } from '@/components/ui/Controls';
import { DOC_TYPE_LABELS } from '@/lib/documents';
import { buildMessages, type ReadyMessage } from '@/lib/driverMessages';
import type { DriverSheet } from '@/lib/driverSheet';
import type { ProgressStep, Reminder } from '@/lib/progress';
import type { LoadFields, TrackingStatus } from '@/types/loadRecord';

const time = (iso: string | null) => (iso ? new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '');

function CopyButton({ text, label }: { text: string; label: string }) {
  const [state, setState] = useState<'idle' | 'copied' | 'blocked'>('idle');
  return (
    <button
      type="button"
      onClick={() =>
        void navigator.clipboard.writeText(text).then(
          () => {
            setState('copied');
            setTimeout(() => setState('idle'), 2000);
          },
          () => setState('blocked')
        )
      }
      aria-label={`Copy ${label}`}
      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-300 px-3 text-xs font-semibold hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
    >
      {state === 'copied' ? <Check className="h-4 w-4 text-emerald-600" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />}
      {state === 'copied' ? 'Copied' : state === 'blocked' ? 'Select and copy by hand' : 'Copy'}
    </button>
  );
}

/** A horizontal run of 15 dots: done, current (pulsing), waiting. */
function StageRail({ steps, onPick }: { steps: ProgressStep[]; onPick: (id: string) => void }) {
  const done = steps.filter((s) => s.state === 'done').length;
  return (
    <div className="overflow-x-auto pb-2">
      <ol className="relative flex min-w-[900px] items-start justify-between" aria-label={`${done} of ${steps.length} stages done`}>
        <div className="absolute left-3 right-3 top-3 h-1 rounded bg-slate-200 dark:bg-slate-700" aria-hidden="true" />
        <div className="absolute left-3 top-3 h-1 rounded bg-emerald-500 transition-[width] duration-700" style={{ width: `calc((100% - 1.5rem) * ${Math.max(0, done - 1) / (steps.length - 1)})` }} aria-hidden="true" />
        {steps.map((s, i) => (
          <li key={s.id} className="relative z-10 flex w-[60px] flex-col items-center gap-1 text-center">
            <button
              type="button"
              onClick={() => onPick(s.id)}
              aria-label={`${i + 1}. ${s.label}: ${s.state}`}
              className={`flex h-7 w-7 items-center justify-center rounded-full border-2 text-[11px] font-bold ${
                s.state === 'done'
                  ? 'border-emerald-500 bg-emerald-500 text-white'
                  : s.state === 'current'
                    ? 'guide-pulse border-blue-600 bg-white text-blue-700 dark:bg-slate-900'
                    : 'border-slate-300 bg-white text-slate-400 dark:border-slate-600 dark:bg-slate-900'
              }`}
            >
              {s.state === 'done' ? <Check className="h-4 w-4" aria-hidden="true" /> : i + 1}
            </button>
            <span className={`text-[10px] leading-tight ${s.state === 'current' ? 'font-bold text-blue-700 dark:text-blue-300' : 'text-slate-600 dark:text-slate-400'}`}>{s.label}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

export function ProgressPanel({
  load,
  steps,
  reminders,
  sheet,
  busy,
  canWrite,
  onTrack,
  onMark,
}: {
  load: Pick<LoadFields, 'brokerLoadNumber' | 'call' | 'tracking'>;
  steps: ProgressStep[];
  reminders: Reminder[];
  sheet: DriverSheet;
  busy: boolean;
  canWrite: boolean;
  /** Records a manual tracking update (the app has no live GPS). */
  onTrack: (status: TrackingStatus, location: string, eta: string) => void;
  onMark: (stepId: string, done: boolean) => void;
}) {
  const [location, setLocation] = useState('');
  const [eta, setEta] = useState('');
  const [picked, setPicked] = useState<string | null>(null);
  const current = steps.find((s) => s.state === 'current') ?? null;
  const shown = steps.find((s) => s.id === picked) ?? current;
  const messages: ReadyMessage[] = buildMessages(load, sheet, { location, eta });
  const last = load.tracking?.updates.at(-1) ?? null;

  return (
    <div className="flex flex-col gap-4">
      <SectionCard title="Load progress" subtitle="15 stages from booking to closing. Updates are entered by hand: the app has no live GPS tracking.">
        <StageRail steps={steps} onPick={setPicked} />
        {reminders.length > 0 && (
          <ul className="mt-3 flex flex-col gap-1.5">
            {reminders.map((r) => (
              <li key={r.id} className={`flex items-start gap-2 rounded-lg border p-2 text-sm ${r.tone === 'red' ? 'border-red-300 bg-red-50 text-red-900 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200' : 'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200'}`}>
                <Bell className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" /> {r.text}
              </li>
            ))}
          </ul>
        )}
        {shown && (
          <div className="mt-4 rounded-xl border border-slate-200 p-4 dark:border-slate-800">
            <div className="flex flex-wrap items-center gap-2">
              <CircleDot className={`h-5 w-5 ${shown.state === 'done' ? 'text-emerald-600' : shown.state === 'current' ? 'text-blue-600' : 'text-slate-400'}`} aria-hidden="true" />
              <h3 className="text-lg font-bold">{steps.indexOf(shown) + 1}. {shown.label}</h3>
              <span className="text-xs font-semibold uppercase text-slate-500">{shown.state === 'done' ? 'Done' : shown.state === 'current' ? 'Now' : 'Later'}</span>
              {picked && picked !== current?.id && (
                <button type="button" onClick={() => setPicked(null)} className="ml-auto text-xs font-semibold text-blue-700 underline dark:text-blue-300">Back to the current stage</button>
              )}
            </div>
            <dl className="mt-2 grid grid-cols-1 gap-x-4 gap-y-1.5 text-sm sm:grid-cols-[130px_1fr]">
              <dt className="flex items-center gap-1 text-xs font-semibold text-slate-500"><UserRound className="h-3.5 w-3.5" aria-hidden="true" />Who</dt><dd>{shown.who.join(', ')}</dd>
              <dt className="text-xs font-semibold text-slate-500">What to do</dt><dd>{shown.action}</dd>
              <dt className="flex items-center gap-1 text-xs font-semibold text-slate-500"><Timer className="h-3.5 w-3.5" aria-hidden="true" />Time</dt><dd>{shown.at ? `${time(shown.at)}${shown.by ? ` · ${shown.by}` : ''}` : shown.state === 'done' ? 'Done (time not recorded)' : 'Not yet'}</dd>
              <dt className="flex items-center gap-1 text-xs font-semibold text-slate-500"><FileText className="h-3.5 w-3.5" aria-hidden="true" />Documents</dt>
              <dd>{shown.docs.length ? shown.docs.map((d) => `${DOC_TYPE_LABELS[d]}${shown.docsOnFile.includes(d) ? ' ✓' : ' (not on file)'}`).join(', ') : 'None for this stage'}</dd>
              <dt className="text-xs font-semibold text-slate-500">Next</dt><dd>{shown.next}</dd>
            </dl>
            <div className="mt-3 flex flex-wrap gap-2">
              {shown.via.kind === 'tracking' && shown.state !== 'done' && (
                <button type="button" disabled={busy || !canWrite} onClick={() => shown.via.kind === 'tracking' && onTrack(shown.via.status, location, eta)} className="min-h-[40px] rounded-lg bg-blue-600 px-4 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50">
                  Record “{shown.label}” now
                </button>
              )}
              {shown.via.kind === 'mark' && (
                <button type="button" disabled={busy || !canWrite} onClick={() => onMark(shown.id, shown.state !== 'done')} className="min-h-[40px] rounded-lg bg-blue-600 px-4 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50">
                  {shown.state === 'done' ? 'Undo' : `Mark “${shown.label}” done`}
                </button>
              )}
              {shown.via.kind === 'derived' && shown.state !== 'done' && <p className="text-xs text-slate-500">This stage is done from the Steps, Documents or Closing tabs.</p>}
            </div>
            {!canWrite && <p className="mt-1 text-xs text-amber-800 dark:text-amber-300">Type your name at the top of the page to record updates.</p>}
          </div>
        )}
      </SectionCard>

      <SectionCard title="Manual location and ETA" subtitle="What the driver told you. Used in the messages below, and saved as a check call.">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
          <label className="text-xs font-medium">
            <span className="mb-1 flex items-center gap-1"><MapPin className="h-3.5 w-3.5" aria-hidden="true" />Driver’s location</span>
            <input value={location} onChange={(e) => setLocation(e.target.value)} placeholder="e.g. I-40 near Amarillo, TX" className={inputClassName} />
          </label>
          <label className="text-xs font-medium">
            ETA (as the driver said it)
            <input value={eta} onChange={(e) => setEta(e.target.value)} placeholder="e.g. 3:30 PM local" className={inputClassName} />
          </label>
          <button type="button" disabled={busy || !canWrite || (!location.trim() && !eta.trim())} onClick={() => onTrack('check_call', location, eta)} className="min-h-[42px] rounded-lg border border-blue-600 px-4 text-sm font-semibold text-blue-700 hover:bg-blue-50 disabled:opacity-50 dark:text-blue-300 dark:hover:bg-blue-950/40">
            Save check call
          </button>
        </div>
        {last && <p className="mt-2 text-xs text-slate-500">Last update: {last.status.replace(/_/g, ' ')} · {time(last.at)}{last.location ? ` · ${last.location}` : ''}{last.eta ? ` · ETA ${last.eta}` : ''}</p>}
      </SectionCard>

      <SectionCard title="Ready messages" subtitle="Copy, check the [brackets], and send from your phone or email. Nothing is sent by the app.">
        <ul className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          {messages.map((m) => (
            <li key={m.id} className="flex flex-col gap-2 rounded-lg border border-slate-200 p-3 dark:border-slate-800">
              <div className="flex flex-wrap items-center gap-2">
                <span className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${m.to === 'Driver' ? 'bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-200' : 'bg-violet-100 text-violet-800 dark:bg-violet-950 dark:text-violet-200'}`}>To {m.to}</span>
                <p className="font-semibold">{m.title}</p>
                <span className="ml-auto"><CopyButton text={m.text} label={m.title} /></span>
              </div>
              <p className="text-xs text-slate-500">{m.when}</p>
              <pre className="max-h-48 overflow-auto whitespace-pre-wrap rounded bg-slate-50 p-2 font-sans text-sm dark:bg-slate-950">{m.text}</pre>
            </li>
          ))}
        </ul>
      </SectionCard>
    </div>
  );
}
