'use client';

import { useRef, useState, type ReactNode } from 'react';
import { ArrowRight, Check, ChevronDown, CircleCheck, CircleDashed, Copy, ExternalLink, Paperclip, TriangleAlert } from 'lucide-react';
import { StatusPill } from '@/components/records/RecordParts';
import { DOC_TYPE_LABELS } from '@/lib/documents';
import { isExceptionStage, type NextAction } from '@/lib/loadStages';
import { TASK_STATUS_LABELS, emptyTaskMark, type TaskView, type Tool, type Workflow } from '@/lib/loadWorkflow';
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

/** Plain states need no label: the tick already says it. */
const QUIET: TaskStatus[] = ['not_started', 'pending', 'completed'];

/** Tools that open another page. The others are shown inside the task. */
const TOOL_LABELS: Partial<Record<Tool, string>> = {
  route: 'Open route and weather',
  documents: 'Open documents',
  details: 'Fill it in',
  carrier: 'Open the carrier',
  problems: 'Open a problem',
};

/** The one thing to do now, with what stands in the way. */
export function DoNow({ next, stage, task, onOpen, moveLabel, onMove, busy }: { next: NextAction; stage: LoadStage; task: TaskView | null; onOpen: (t: TaskView) => void; moveLabel: string | null; onMove: () => void; busy: boolean }) {
  const stopped = isExceptionStage(stage);
  const problems = next.missing.filter((m) => m.isProblem);
  if (!stopped && stage !== 'paid' && !task && !moveLabel && problems.length === 0) return null;
  return (
    <section aria-label="Do this now" className={`rounded-xl border p-4 sm:p-5 ${stopped ? 'border-red-300 bg-red-50 dark:border-red-900 dark:bg-red-950/40' : stage === 'paid' ? 'border-emerald-300 bg-emerald-50 dark:border-emerald-900 dark:bg-emerald-950/40' : 'border-blue-300 bg-blue-50 dark:border-blue-900 dark:bg-blue-950/40'}`}>
      {stopped || stage === 'paid' ? (
        <p className="text-lg font-semibold">{next.text}</p>
      ) : !task && moveLabel ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-lg font-semibold">This step is done.</p>
          <button type="button" disabled={busy} onClick={onMove} className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-blue-700 px-4 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-50">
            {moveLabel} <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      ) : (
        task && (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm font-medium text-slate-600 dark:text-slate-300">{task.status === 'delayed' ? <span className="font-semibold text-red-700 dark:text-red-400">Late. Do this now</span> : 'Do this now'}</p>
              <p className="text-lg font-semibold leading-snug">{task.name}</p>
            </div>
            <button type="button" onClick={() => onOpen(task)} className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-blue-700 px-4 text-sm font-semibold text-white hover:bg-blue-800">
              Show me how <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        )
      )}
      {!stopped && problems.length > 0 && (
        <div className={`text-sm ${task ? 'mt-3 border-t border-blue-200 pt-3 dark:border-blue-900' : ''}`}>
          <p className="font-semibold text-red-700 dark:text-red-400">Sort this out before you go on:</p>
          <ul className="mt-1 list-disc space-y-1 pl-5">
            {problems.map((m) => <li key={m.id}>{m.label}</li>)}
          </ul>
        </div>
      )}
    </section>
  );
}

/** All steps of the load on one page, in order. The current one is open. */
export function LoadGuide({ flow, stage, moveLabel, openStep, onOpenStep, openTask, onOpenTask, onMove, notes, docs, actions, renderTool }: {
  flow: Workflow;
  stage: LoadStage;
  /** The button to the next step, when the checks allow it. */
  moveLabel: string | null;
  openStep: number | null;
  onOpenStep: (id: number | null) => void;
  openTask: string | null;
  onOpenTask: (id: string | null) => void;
  onMove: () => void;
  notes: TimelineNote[];
  docs: DocumentRecord[];
  actions: TaskActions;
  /** The form that does this task, shown inside it. Null when it opens somewhere else. */
  renderTool: (tool: Tool) => ReactNode;
}) {
  return (
    <ol className="flex flex-col gap-3">
      {flow.steps.map((s) => {
        const open = s.id === openStep;
        const now = s.id === flow.current && stage !== 'paid';
        return (
          <li key={s.id} id={`step-${s.id}`} className={`scroll-mt-4 rounded-xl border bg-white dark:bg-slate-900 ${now ? 'border-blue-600 dark:border-blue-500' : 'border-slate-200 dark:border-slate-800'}`}>
            <h2>
              <button type="button" aria-expanded={open} aria-current={now ? 'step' : undefined} onClick={() => onOpenStep(open ? null : s.id)} className="flex min-h-[60px] w-full items-center gap-3 px-4 py-3 text-left sm:px-5">
                <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-bold ${s.state === 'done' ? 'bg-emerald-600 text-white' : now ? 'bg-blue-700 text-white' : 'bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-200'}`}>
                  {s.state === 'done' ? <Check className="h-4 w-4" aria-hidden="true" /> : s.id}
                </span>
                <span className="min-w-0 flex-1 text-base font-semibold">{s.title}</span>
                <span className={`shrink-0 text-sm font-medium ${s.state === 'done' ? 'text-emerald-700 dark:text-emerald-400' : s.state === 'missing' ? 'text-red-700 dark:text-red-400' : now ? 'text-blue-700 dark:text-blue-300' : 'text-slate-500 dark:text-slate-400'}`}>
                  {s.state === 'done' ? 'Done' : s.state === 'missing' ? `${s.total - s.done} missed` : now ? `${s.done} of ${s.total} done` : 'Later'}
                </span>
                <ChevronDown className={`h-5 w-5 shrink-0 text-slate-400 ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
              </button>
            </h2>
            {open && (
              <div className="border-t border-slate-100 dark:border-slate-800">
                <div className="space-y-2 px-4 py-3 sm:px-5">
                  <p>{s.goal}</p>
                  <p className="flex items-start gap-2 text-sm font-medium text-amber-900 dark:text-amber-300">
                    <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" /> {s.stop}
                  </p>
                  {!actions.yourName.trim() && <p className="text-sm font-medium text-red-700 dark:text-red-400">Enter your name at the top first. It is saved with everything you tick.</p>}
                </div>
                <ul className="divide-y divide-slate-100 border-t border-slate-100 dark:divide-slate-800 dark:border-slate-800">
                  {s.tasks.map((t) => (
                    <TaskRow key={t.id} task={t} open={openTask === t.id} onToggle={() => onOpenTask(openTask === t.id ? null : t.id)} notes={notes.filter((n) => n.taskId === t.id)} docs={docs.filter((d) => (t.doc && d.type === t.doc) || d.note === attachNote(t))} actions={actions} renderTool={renderTool} />
                  ))}
                </ul>
                {now && moveLabel && (
                  <div className="border-t border-slate-100 p-4 sm:px-5 dark:border-slate-800">
                    {s.done < s.total && <p className="mb-2 text-sm">{s.total - s.done} {s.total - s.done === 1 ? 'thing is' : 'things are'} still open above. Look at them first.</p>}
                    <button type="button" disabled={actions.busy} onClick={onMove} className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-lg bg-blue-700 px-5 text-base font-semibold text-white hover:bg-blue-800 disabled:opacity-50 sm:w-auto">
                      {moveLabel} <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                )}
              </div>
            )}
          </li>
        );
      })}
    </ol>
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

const attachNote = (t: TaskView) => `For: ${t.name}`;

function TaskRow({ task: t, open, onToggle, notes, docs, actions, renderTool }: { task: TaskView; open: boolean; onToggle: () => void; notes: TimelineNote[]; docs: DocumentRecord[]; actions: TaskActions; renderTool: (tool: Tool) => ReactNode }) {
  const ticked = t.status === 'completed';
  const canChange = !actions.busy && Boolean(actions.yourName.trim());
  return (
    <li id={`task-${t.id}`} className={`scroll-mt-4 ${open ? 'bg-slate-50 dark:bg-slate-950/40' : ''}`}>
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
            {(!t.done || open) && <span className="block text-sm text-slate-700 dark:text-slate-300">{t.description}</span>}
            <span className="block text-sm text-slate-500 dark:text-slate-400">
              {[
                t.person !== 'Dispatcher' && `Who: ${t.person}`,
                t.doneAt && `done ${short(t.doneAt)}${t.doneBy ? ` by ${t.doneBy}` : ''}`,
                t.dueAt !== null && `${t.status === 'delayed' ? 'was due' : 'due'} ${dueText(t.dueAt)}`,
                docs.length > 0 && `${docs.length} file${docs.length === 1 ? '' : 's'}`,
                notes.length > 0 && `${notes.length} message${notes.length === 1 ? '' : 's'}`,
                t.optional && !t.done && 'only if needed',
              ].filter(Boolean).join(' · ')}
            </span>
            {t.mark?.notes && <span className="mt-0.5 block text-sm">{t.mark.notes}</span>}
          </span>
          {QUIET.includes(t.status) ? null : <StatusPill tone={TONE[t.status]}>{TASK_STATUS_LABELS[t.status]}</StatusPill>}
          <ChevronDown className={`mt-0.5 h-4 w-4 shrink-0 text-slate-400 ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
        </button>
      </div>
      {open && <TaskDetails task={t} notes={notes} docs={docs} actions={actions} tool={t.tool ? renderTool(t.tool) : null} />}
    </li>
  );
}

function TaskDetails({ task: t, notes, docs, actions, tool }: { task: TaskView; notes: TimelineNote[]; docs: DocumentRecord[]; actions: TaskActions; tool: ReactNode }) {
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

  // The file can be added right here, so there is no need to go to Documents for it.
  const goLabel = t.tool && !(t.tool === 'documents' && t.doc) ? TOOL_LABELS[t.tool] : undefined;
  const filesPart = (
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
  );

  return (
    <div className="space-y-4 px-4 pb-5 pt-1 text-sm sm:pl-14 sm:pr-5">
      {t.checks.length > 0 && (
        <div>
          <p className="font-semibold">Check:</p>
          <ul className="mt-1 list-disc space-y-1 pl-5">
            {t.checks.map((c) => <li key={c}>{c}</li>)}
          </ul>
        </div>
      )}
      {(t.link || goLabel) && (
        <div className="flex flex-wrap gap-2">
          {t.link && (
            <a href={t.link.href} target="_blank" rel="noreferrer" className={smallButton}>
              {t.link.label} <ExternalLink className="h-4 w-4" aria-hidden="true" />
            </a>
          )}
          {goLabel && (
            <button type="button" onClick={() => actions.onTool(t.tool!)} className={smallButton}>
              {goLabel} <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>
      )}
      {tool}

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

      {(t.doc || docs.length > 0) && filesPart}
      <details>
        <summary className="min-h-[36px] cursor-pointer py-1.5 font-medium">Notes, reminder and calls</summary>
        <div className="space-y-4 pt-2">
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

          {!t.doc && docs.length === 0 && filesPart}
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
      </details>
    </div>
  );
}
