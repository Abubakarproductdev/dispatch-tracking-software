'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowRight, Check, ChevronDown, CircleCheck, CircleDashed, Copy, Paperclip } from 'lucide-react';
import { StatusPill } from '@/components/records/RecordParts';
import { DOC_TYPE_LABELS } from '@/lib/documents';
import { stageLabel } from '@/lib/loads';
import type { NextAction } from '@/lib/loadStages';
import { TASK_STATUS_LABELS, emptyTaskMark, type StepView, type TaskView, type Tool, type Workflow } from '@/lib/loadWorkflow';
import type { DocType, DocumentRecord } from '@/types/document';
import type { LoadStage, TaskMark, TaskStatus, TimelineNote } from '@/types/loadRecord';

const fieldClass = 'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950';
const labelClass = 'mb-1 block text-sm font-medium text-slate-700 dark:text-slate-300';
const smallButton = 'inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-300 px-3 text-sm font-medium hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:hover:bg-slate-800';
const short = (at: number | string) => new Date(at).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
/** Reminders are in this computer's time, so always say which zone that is. */
const dueText = (at: number) => new Date(at).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' });
const toLocalInput = (iso: string | null) => (iso ? new Date(Date.parse(iso) - new Date(iso).getTimezoneOffset() * 60_000).toISOString().slice(0, 16) : '');

const TONE: Record<TaskStatus, 'green' | 'amber' | 'red' | 'slate'> = {
  not_started: 'slate',
  pending: 'slate',
  in_progress: 'amber',
  waiting_broker: 'amber',
  waiting_driver: 'amber',
  completed: 'green',
  delayed: 'red',
  attention: 'red',
  not_needed: 'slate',
};

const TOOL_LABELS: Record<Tool, string> = {
  assign: 'Go to carrier, truck and driver',
  carrier_ok: 'Go to the carrier’s answer',
  packet: 'Go to the packet status',
  rc: 'Go to the rate confirmation check',
  sheet: 'Go to the driver dispatch sheet',
  hours: 'Go to the driver’s hours',
  tracking: 'Go to tracking',
  invoice: 'Go to the invoice',
  route: 'Open route and weather',
  documents: 'Open documents',
  details: 'Fix it on the Call Desk',
  carrier: 'Open the carrier',
  problems: 'Open a problem',
};

export function StepNav({ flow, open, onOpen }: { flow: Workflow; open: number; onOpen: (id: number) => void }) {
  const bar = useRef<HTMLElement>(null);
  // Keep the open step in sight when the bar is wider than the screen.
  useEffect(() => {
    const el = bar.current?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (bar.current && el) bar.current.scrollLeft = el.offsetLeft - 60;
  }, [open]);
  return (
    <nav ref={bar} aria-label="Steps of this load" className="relative -mx-4 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0">
      <ol className="flex min-w-max gap-2 xl:grid xl:min-w-0 xl:grid-cols-9">
        {flow.steps.map((s) => (
          <li key={s.id}>
            <button
              type="button"
              aria-current={s.id === flow.current ? 'step' : undefined}
              aria-pressed={s.id === open}
              onClick={() => onOpen(s.id)}
              className={`flex h-full min-h-[60px] w-32 flex-col justify-between rounded-lg border p-2.5 text-left text-sm xl:w-full ${
                s.id === open ? 'border-blue-600 bg-blue-50 ring-1 ring-blue-600 dark:bg-blue-950/50' : 'border-slate-200 bg-white hover:border-slate-400 dark:border-slate-800 dark:bg-slate-900'
              }`}
            >
              <span className="font-semibold leading-tight">{s.id}. {s.title}</span>
              <span className={`mt-1 text-xs font-medium ${s.state === 'done' ? 'text-emerald-700 dark:text-emerald-400' : s.state === 'missing' ? 'text-red-700 dark:text-red-400' : s.state === 'now' ? 'text-blue-700 dark:text-blue-300' : 'text-slate-500 dark:text-slate-400'}`}>
                {s.state === 'done' ? 'Done' : s.state === 'missing' ? `${s.total - s.done} missed` : s.state === 'now' ? `Now: ${s.done} of ${s.total}` : `${s.done} of ${s.total}`}
              </span>
            </button>
          </li>
        ))}
      </ol>
    </nav>
  );
}

/** What to do now, with the button to move the load on. */
export function NextBox({ next, stage, busy, onMove }: { next: NextAction; stage: LoadStage; busy: boolean; onMove: (to: LoadStage) => void }) {
  const good = next.canMoveTo !== null || stage === 'paid';
  return (
    <section
      aria-label="Next action"
      className={`rounded-xl border p-4 sm:p-5 ${
        stage === 'problem' ? 'border-red-300 bg-red-50 dark:border-red-900 dark:bg-red-950/40' : good ? 'border-emerald-300 bg-emerald-50 dark:border-emerald-900 dark:bg-emerald-950/40' : 'border-blue-300 bg-blue-50 dark:border-blue-900 dark:bg-blue-950/40'
      }`}
    >
      <h2 className="text-sm font-semibold text-slate-600 dark:text-slate-300">Next action</h2>
      <p className="mt-1 text-base font-semibold leading-snug">{next.text}</p>
      {next.missing.length > 1 && (
        <details className="mt-2 text-sm">
          <summary className="cursor-pointer font-medium">Needed before the next stage ({next.missing.length})</summary>
          <ul className="mt-1 list-disc space-y-1 pl-5">
            {next.missing.map((m) => (
              <li key={m.id}>{m.label}</li>
            ))}
          </ul>
        </details>
      )}
      {next.canMoveTo && (
        <button type="button" disabled={busy} onClick={() => onMove(next.canMoveTo!)} className="mt-3 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50">
          Move to “{stageLabel(next.canMoveTo)}” <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </button>
      )}
    </section>
  );
}

/** Delayed, missed and coming tasks, always in sight. */
export function Reminders({ flow, onOpenTask }: { flow: Workflow; onOpenTask: (t: TaskView) => void }) {
  const groups: [string, TaskView[], string][] = [
    ['Delayed', flow.delayed, 'text-red-700 dark:text-red-400'],
    ['Missed or needs attention', flow.missing, 'text-red-700 dark:text-red-400'],
    ['Coming next', flow.next, 'text-slate-700 dark:text-slate-300'],
  ];
  const shown = groups.filter(([, list]) => list.length > 0);
  if (shown.length === 0) return null;
  return (
    <section aria-label="Reminders" className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 text-sm sm:p-5 dark:border-slate-800 dark:bg-slate-900">
      {shown.map(([title, list, tone]) => (
        <div key={title}>
          <h2 className={`font-semibold ${tone}`}>{title} ({list.length})</h2>
          <ul className="mt-1">
            {list.slice(0, 6).map((t) => (
              <li key={t.id}>
                <button type="button" onClick={() => onOpenTask(t)} className="w-full rounded py-1.5 text-left hover:underline">
                  {t.name}
                  {t.dueAt !== null && <span className="text-slate-500 dark:text-slate-400"> · {t.status === 'delayed' ? 'was due' : 'due'} {dueText(t.dueAt)}</span>}
                </button>
              </li>
            ))}
            {list.length > 6 && <li className="py-1 text-slate-500 dark:text-slate-400">and {list.length - 6} more in the steps</li>}
          </ul>
        </div>
      ))}
    </section>
  );
}

export interface TaskActions {
  busy: boolean;
  yourName: string;
  onMark: (task: TaskView, mark: TaskMark, done?: boolean) => void;
  onLog: (note: Pick<TimelineNote, 'kind' | 'with' | 'text' | 'taskId'>) => void;
  onUpload: (type: DocType, file: File, note: string) => Promise<string | null>;
  onTool: (tool: Tool) => void;
}

export function StepTasks({ step, openTask, onOpenTask, notes, docs, actions, children }: { step: StepView; openTask: string | null; onOpenTask: (id: string | null) => void; notes: TimelineNote[]; docs: DocumentRecord[]; actions: TaskActions; children?: ReactNode }) {
  return (
    <section aria-labelledby="step-title" className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
      <div className="flex flex-wrap items-baseline justify-between gap-2 px-4 pb-3 pt-4 sm:px-5">
        <h2 id="step-title" className="text-lg font-semibold">{step.id}. {step.title}</h2>
        <p className="text-sm text-slate-600 dark:text-slate-400">{step.done} of {step.total} done</p>
      </div>
      {!actions.yourName.trim() && <p className="px-4 pb-3 text-sm font-medium text-amber-800 sm:px-5 dark:text-amber-300">Enter your name at the top first. It is saved with everything you tick.</p>}
      <ul className="divide-y divide-slate-100 border-t border-slate-100 dark:divide-slate-800 dark:border-slate-800">
        {step.tasks.map((t) => (
          <TaskRow key={t.id} task={t} open={openTask === t.id} onToggle={() => onOpenTask(openTask === t.id ? null : t.id)} notes={notes.filter((n) => n.taskId === t.id)} docs={docs.filter((d) => (t.doc && d.type === t.doc) || d.note === attachNote(t))} actions={actions} />
        ))}
      </ul>
      {children}
    </section>
  );
}

const attachNote = (t: TaskView) => `For: ${t.name}`;

function TaskRow({ task: t, open, onToggle, notes, docs, actions }: { task: TaskView; open: boolean; onToggle: () => void; notes: TimelineNote[]; docs: DocumentRecord[]; actions: TaskActions }) {
  const ticked = t.status === 'completed';
  const canChange = !actions.busy && Boolean(actions.yourName.trim());
  return (
    <li id={`task-${t.id}`} className={open ? 'bg-slate-50 dark:bg-slate-950/40' : ''}>
      <div className="flex items-start gap-3 px-4 py-2.5 sm:px-5">
        {t.canTick && !(ticked && !t.doneAt) ? (
          <button
            type="button"
            role="checkbox"
            aria-checked={ticked}
            aria-label={t.name}
            disabled={!canChange}
            onClick={() => actions.onMark(t, t.mark ?? emptyTaskMark(), !ticked)}
            className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded border-2 disabled:opacity-50 ${ticked ? 'border-emerald-600 bg-emerald-600 text-white' : 'border-slate-400 bg-white hover:border-blue-600 dark:border-slate-500 dark:bg-slate-950'}`}
          >
            {ticked && <Check className="h-4 w-4" aria-hidden="true" />}
          </button>
        ) : ticked ? (
          <CircleCheck className="mt-0.5 h-6 w-6 shrink-0 text-emerald-600" aria-label="Done" />
        ) : (
          <CircleDashed className="mt-0.5 h-6 w-6 shrink-0 text-slate-400" aria-label="Fills in by itself" />
        )}
        <button type="button" onClick={onToggle} aria-expanded={open} className="flex min-w-0 flex-1 items-start gap-3 text-left">
          <span className="min-w-0 flex-1">
            <span className={`block font-medium ${t.done ? 'text-slate-500 dark:text-slate-400' : ''}`}>{t.name}</span>
            <span className="block text-sm text-slate-500 dark:text-slate-400">
              {[
                t.person,
                t.doneAt && `done ${short(t.doneAt)}${t.doneBy ? ` by ${t.doneBy}` : ''}`,
                t.dueAt !== null && `${t.status === 'delayed' ? 'was due' : 'due'} ${dueText(t.dueAt)}`,
                docs.length > 0 && `${docs.length} file${docs.length === 1 ? '' : 's'}`,
                notes.length > 0 && `${notes.length} message${notes.length === 1 ? '' : 's'}`,
                t.optional && !t.done && 'only if needed',
              ].filter(Boolean).join(' · ')}
            </span>
            {t.mark?.notes && <span className="mt-0.5 block text-sm">{t.mark.notes}</span>}
          </span>
          <StatusPill tone={TONE[t.status]}>{TASK_STATUS_LABELS[t.status]}</StatusPill>
          <ChevronDown className={`mt-0.5 h-4 w-4 shrink-0 text-slate-400 ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
        </button>
      </div>
      {open && <TaskDetails task={t} notes={notes} docs={docs} actions={actions} />}
    </li>
  );
}

function TaskDetails({ task: t, notes, docs, actions }: { task: TaskView; notes: TimelineNote[]; docs: DocumentRecord[]; actions: TaskActions }) {
  const mark = t.mark ?? emptyTaskMark();
  const [person, setPerson] = useState(mark.person);
  const [text, setText] = useState(mark.notes);
  const [log, setLog] = useState('');
  const [message, setMessage] = useState(t.message?.text ?? '');
  const [copied, setCopied] = useState(false);
  const [note, setNote] = useState('');
  const file = useRef<HTMLInputElement>(null);
  const off = actions.busy || !actions.yourName.trim();
  const set = (patch: Partial<TaskMark>) => actions.onMark(t, { ...mark, ...patch });

  const upload = async (picked: File) => {
    setNote('Uploading…');
    const problem = await actions.onUpload(t.doc ?? 'other', picked, attachNote(t));
    setNote(problem ?? 'Saved.');
    if (file.current) file.current.value = '';
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(message);
      setCopied(true);
    } catch {
      setNote('Copying is blocked here. Select the text and copy it by hand.');
    }
  };

  return (
    <div className="space-y-4 px-4 pb-5 pt-1 text-sm sm:pl-14 sm:pr-5">
      <p className="max-w-prose text-slate-700 dark:text-slate-300">{t.description}</p>
      {!t.canTick && !t.done && <p className="text-slate-500 dark:text-slate-400">This one is ticked by itself when the information is in.</p>}

      {(t.tool || !t.done) && (
        <div className="flex flex-wrap gap-2">
          {t.tool && (
            <button type="button" onClick={() => actions.onTool(t.tool!)} className={smallButton}>
              {TOOL_LABELS[t.tool]} <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>
      )}

      {t.message && (
        <div>
          <label htmlFor={`msg-${t.id}`} className={labelClass}>Message to the {t.message.to}</label>
          <textarea id={`msg-${t.id}`} rows={3} value={message} onChange={(e) => { setMessage(e.target.value); setCopied(false); }} className={fieldClass} />
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <button type="button" onClick={copy} className={smallButton}>
              <Copy className="h-4 w-4" aria-hidden="true" /> {copied ? 'Copied' : 'Copy'}
            </button>
            <button type="button" disabled={off} onClick={() => actions.onLog({ kind: 'message', with: t.message!.to, text: message.trim(), taskId: t.id })} className={smallButton}>
              I sent it
            </button>
            <span className="text-slate-500 dark:text-slate-400">The app does not send messages. Fill in anything in [brackets] first.</span>
          </div>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-3">
        <div>
          <label htmlFor={`status-${t.id}`} className={labelClass}>Status</label>
          <select
            id={`status-${t.id}`}
            disabled={off || (t.done && t.status !== 'not_needed')}
            value={mark.status === 'completed' ? '' : (mark.status ?? '')}
            onChange={(e) => set({ status: (e.target.value || null) as TaskStatus | null })}
            className={fieldClass}
          >
            <option value="">{t.done ? TASK_STATUS_LABELS[t.status] : 'Let the app decide'}</option>
            {(['in_progress', 'waiting_broker', 'waiting_driver', 'delayed', 'attention', 'not_needed'] as const).map((s) => (
              <option key={s} value={s}>{TASK_STATUS_LABELS[s]}</option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor={`person-${t.id}`} className={labelClass}>Who does it</label>
          <input id={`person-${t.id}`} disabled={off} value={person} placeholder={t.person} onChange={(e) => setPerson(e.target.value)} onBlur={() => person.trim() !== mark.person && set({ person: person.trim() })} className={fieldClass} />
        </div>
        <div>
          <label htmlFor={`due-${t.id}`} className={labelClass}>Remind me at (your time)</label>
          <input id={`due-${t.id}`} type="datetime-local" disabled={off} defaultValue={toLocalInput(mark.dueAt)} onBlur={(e) => { const at = e.target.value ? new Date(e.target.value).toISOString() : null; if (at !== mark.dueAt) set({ dueAt: at }); }} className={fieldClass} />
        </div>
      </div>
      <div>
        <label htmlFor={`notes-${t.id}`} className={labelClass}>Notes</label>
        <textarea id={`notes-${t.id}`} rows={2} disabled={off} value={text} onChange={(e) => setText(e.target.value)} onBlur={() => text.trim() !== mark.notes && set({ notes: text.trim() })} className={fieldClass} />
      </div>

      <div>
        <p className={labelClass}>Files</p>
        {docs.length > 0 && (
          <ul className="mb-2 space-y-1">
            {docs.map((d) => (
              <li key={d.id}>
                <a href={`/api/files/${d.id}`} target="_blank" rel="noreferrer" className="font-medium text-blue-700 hover:underline dark:text-blue-300">{d.fileName}</a>
                <span className="text-slate-500 dark:text-slate-400"> {DOC_TYPE_LABELS[d.type]}, {short(d.uploadedAt)}</span>
              </li>
            ))}
          </ul>
        )}
        <input ref={file} id={`file-${t.id}`} type="file" className="sr-only" disabled={off} onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
        <button type="button" disabled={off} onClick={() => file.current?.click()} className={smallButton}>
          <Paperclip className="h-4 w-4" aria-hidden="true" /> Add {t.doc ? DOC_TYPE_LABELS[t.doc].toLowerCase().replace('bol', 'BOL').replace('pod', 'POD') : 'a file'}
        </button>
        {note && <p role="status" className="mt-1 text-slate-600 dark:text-slate-400">{note}</p>}
      </div>

      <div>
        <p className={labelClass}>Calls and messages about this</p>
        {notes.length > 0 && (
          <ul className="mb-2 space-y-1.5">
            {[...notes].reverse().map((n) => (
              <li key={n.id}>
                <span className="text-slate-500 dark:text-slate-400">{short(n.at)} · {n.kind}{n.with && n.with !== 'other' ? ` with ${n.with}` : ''} · {n.by}</span>
                <span className="block whitespace-pre-wrap">{n.text}</span>
              </li>
            ))}
          </ul>
        )}
        <div className="flex flex-col gap-2 sm:flex-row">
          <input aria-label="What was said" value={log} disabled={off} onChange={(e) => setLog(e.target.value)} placeholder="What was said or agreed" className={fieldClass} />
          <button type="button" disabled={off || !log.trim()} onClick={() => { actions.onLog({ kind: 'call', with: t.message?.to ?? (t.person.startsWith('Driver') ? 'driver' : t.person === 'Broker' ? 'broker' : t.person === 'Carrier' ? 'carrier' : 'other'), text: log.trim(), taskId: t.id }); setLog(''); }} className={`${smallButton} shrink-0 justify-center`}>
            Save call
          </button>
        </div>
      </div>
    </div>
  );
}
