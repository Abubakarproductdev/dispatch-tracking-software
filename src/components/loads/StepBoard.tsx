'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  ArrowRight, Check, ChevronDown, CircleAlert, ExternalLink, FilePlus2, FileText, Handshake, LayoutGrid, Lock, MessageSquare, Paperclip, TriangleAlert, Truck, Undo2, UserRound, type LucideIcon,
} from 'lucide-react';
import { DOC_TYPE_LABELS, docState, isUsable } from '@/lib/documents';
import type { NextAction } from '@/lib/loadStages';
import { emptyTaskMark, type Tool } from '@/lib/loadWorkflow';
import { LOAD_STAGES, stageLabel } from '@/lib/loads';
import { MAIN_STEPS, SESSIONS, currentStep, sessionOf, stepAfter, type MainStep, type MainStepId, type MainTask, type SessionId } from '@/lib/mainSteps';
import type { DocType, DocumentRecord } from '@/types/document';
import type { LoadStage, TaskMark, TaskStatus, TimelineNote } from '@/types/loadRecord';
import { CopyButton, HowStrip, SESSION_ICONS, STATE_LOOK, STEP_ICONS, StepRing } from './visuals';

const fieldClass = 'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950';
const labelClass = 'mb-1 block text-sm font-medium text-slate-700 dark:text-slate-300';
const smallButton = 'inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 text-sm font-semibold hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:hover:bg-slate-800';
const stepButton = 'inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg px-4 text-sm font-semibold text-white disabled:opacity-50 sm:w-auto';
const short = (at: number | string) => new Date(at).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const toLocalInput = (iso: string | null) => (iso ? new Date(Date.parse(iso) - new Date(iso).getTimezoneOffset() * 60_000).toISOString().slice(0, 16) : '');

/** Things a task can open on another page. */
const LINKS: Partial<Record<Tool, string>> = { route: 'Open route', details: 'Fill it in', carrier: 'Open carrier', problems: 'Open a problem' };
const PEOPLE: [string, LucideIcon][] = [['Driver', Truck], ['Broker', Handshake], ['Carrier', UserRound]];
const WAITING: Partial<Record<TaskStatus, string>> = { waiting_broker: 'Waiting: broker', waiting_driver: 'Waiting: driver', in_progress: 'In progress', attention: 'Look at this', not_needed: 'Not needed' };

/** Recorded with the big status buttons, so not repeated as a tick, unless late. */
const BY_BUTTON = ['pre.left', 'pre.arrived', 'pre.loaded', 'go.rolling', 'del.arrived', 'del.unloaded'];

export interface TaskActions {
  busy: boolean;
  yourName: string;
  onMark: (task: MainTask, mark: TaskMark, done?: boolean) => void;
  onLog: (note: Pick<TimelineNote, 'kind' | 'with' | 'text' | 'taskId'>) => void;
  onUpload: (type: DocType, file: File, note: string) => Promise<string | null>;
  onTool: (tool: Tool) => void;
}

const sessionDone = (steps: MainStep[]) => steps.filter((s) => s.state === 'done').length;

/** Three sessions; the steps of the open one below, in order. Any card can still be opened or marked at any time. */
export function StepBoard({ steps, last, off, onOpen, onMarkStep }: { steps: MainStep[]; last: MainStepId | null; off: boolean; onOpen: (id: MainStepId) => void; onMarkStep: (id: MainStepId, done: boolean) => void }) {
  const next = currentStep(steps);
  const [picked, setPicked] = useState<SessionId | null>(last && sessionOf(last));
  const shown = picked ?? (next ? sessionOf(next) : 'paid');
  const of = (id: SessionId) => SESSIONS.find((x) => x.id === id)!.steps.map((sid) => steps.find((x) => x.id === sid)!);
  return (
    <div className="flex flex-col gap-5">
      <ol className="grid grid-cols-1 gap-3 sm:grid-cols-3" aria-label="Sessions">
        {SESSIONS.map((x, i) => {
          const mine = of(x.id);
          const done = sessionDone(mine);
          const late = mine.reduce((n, s) => n + s.late, 0);
          const Icon = SESSION_ICONS[x.id];
          const all = done === mine.length;
          return (
            <li key={x.id}>
              <button type="button" aria-pressed={shown === x.id} onClick={() => setPicked(x.id)} className={`flex h-full w-full flex-col justify-between gap-3 rounded-xl border-2 p-4 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500 sm:p-5 ${shown === x.id ? 'border-blue-600 bg-white dark:border-blue-500 dark:bg-slate-900' : 'border-transparent bg-slate-100 hover:border-slate-300 dark:bg-slate-800/60 dark:hover:border-slate-600'}`}>
                <span className="flex items-center gap-3">
                  <span className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-full ${all ? 'bg-emerald-600 text-white' : shown === x.id ? 'bg-blue-600 text-white' : 'bg-white text-slate-600 dark:bg-slate-900 dark:text-slate-300'}`}>{all ? <Check className="h-6 w-6" aria-hidden="true" /> : <Icon className="h-6 w-6" aria-hidden="true" />}</span>
                  <span className="min-w-0"><span className="block text-lg font-bold leading-tight">{i + 1}. {x.title}</span>
                    <span className="block text-sm text-slate-600 dark:text-slate-300">{all ? 'All done' : `${done} of ${mine.length} steps`}{late > 0 && <strong className="text-red-700 dark:text-red-400"> · {late} late</strong>}</span></span>
                </span>
                <span className="flex gap-1" aria-hidden="true">{mine.map((s) => <span key={s.id} className={`h-1.5 flex-1 rounded-full ${s.state === 'done' ? 'bg-emerald-500' : s.state === 'late' ? 'bg-red-500' : s.state === 'doing' ? 'bg-blue-400' : 'bg-slate-300 dark:bg-slate-600'}`} />)}</span>
              </button>
            </li>
          );
        })}
      </ol>
      <ol className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3" aria-label={`Steps: ${SESSIONS.find((x) => x.id === shown)!.title}`}>
        {of(shown).map((s, i) => {
          const look = STATE_LOOK[s.state];
          const isNext = s.id === next;
          return (
            <li key={s.id} className={`relative rounded-xl border bg-white transition-colors dark:bg-slate-900 ${isNext ? 'border-blue-600 ring-1 ring-blue-600 dark:border-blue-500' : s.state === 'late' ? 'border-red-400 dark:border-red-800' : s.state === 'done' ? 'border-emerald-300 dark:border-emerald-900' : 'border-slate-200 hover:border-blue-400 dark:border-slate-800 dark:hover:border-blue-700'}`}>
              <button type="button" aria-current={isNext ? 'step' : undefined} onClick={() => onOpen(s.id)} className="flex w-full items-center gap-4 rounded-xl p-4 pr-16 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500">
                <StepRing step={s} />
                <span className="min-w-0">
                  <span className="block font-bold leading-tight">{i + 1}. {s.title}</span>
                  <span className={`mt-1 block text-sm font-medium ${look.text}`}>{s.state === 'late' ? `${s.late} late` : s.state === 'done' ? 'Done' : isNext ? `Do this now · ${s.done} of ${s.total}` : `${s.done} of ${s.total}`}</span>
                </span>
              </button>
              <MarkButton step={s} off={off} onMark={onMarkStep} />
              {s.warning && (
                <p className="flex items-start gap-1.5 border-t border-slate-100 px-4 py-2 text-sm font-medium text-red-700 dark:border-slate-800 dark:text-red-400">
                  <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" /> {s.warning.split(':')[0]}
                </p>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/** The round tick on a card. Marks the whole step; the tasks inside keep their own ticks. */
function MarkButton({ step: s, off, onMark }: { step: MainStep; off: boolean; onMark: (id: MainStepId, done: boolean) => void }) {
  const done = s.state === 'done';
  const byTasks = done && !s.mark;
  // Booking is a decision with its own two buttons, not a tick.
  if (s.id === 'call' && !done) return null;
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={done}
      aria-label={`${s.title}: ${done ? 'done' : 'mark as done'}`}
      title={byTasks ? (s.id === 'call' ? 'Booked' : 'All tasks are done') : done ? `Marked by ${s.mark!.by}. Press to undo` : 'Mark as done'}
      disabled={off || byTasks}
      onClick={() => onMark(s.id, !done)}
      className="absolute right-2 top-[26px] flex h-11 w-11 items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-blue-500 disabled:cursor-default"
    >
      <span className={`flex h-7 w-7 items-center justify-center rounded-full border-2 ${done ? 'border-emerald-600 bg-emerald-600 text-white' : 'border-slate-400 text-transparent hover:border-emerald-600 hover:text-emerald-600 dark:border-slate-500'}`}>
        <Check className="h-4 w-4" aria-hidden="true" />
      </span>
    </button>
  );
}

/** The steps of this session, to jump from one to any other. */
function StepRail({ steps, open, onOpen }: { steps: MainStep[]; open: MainStepId; onOpen: (id: MainStepId | null) => void }) {
  const bar = useRef<HTMLElement>(null);
  // On a phone the bar is wider than the screen: bring the open step into view.
  useEffect(() => {
    const el = bar.current;
    const at = el?.querySelector<HTMLElement>('[aria-current="step"]');
    if (el && at) el.scrollLeft += at.getBoundingClientRect().left - el.getBoundingClientRect().left - (el.clientWidth - at.offsetWidth) / 2;
  }, [open]);
  return (
    <nav ref={bar} aria-label="Steps of this session" className="-mx-4 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0">
      <ul className="flex min-w-max gap-1.5">
        <li>
          <button type="button" onClick={() => onOpen(null)} className="flex h-[68px] w-[76px] flex-col items-center justify-center gap-1 rounded-lg text-xs font-semibold text-blue-700 hover:bg-blue-50 dark:text-blue-300 dark:hover:bg-blue-950/40">
            <LayoutGrid className="h-6 w-6" aria-hidden="true" /> All steps
          </button>
        </li>
        {SESSIONS.find((x) => x.id === sessionOf(open))!.steps.map((id) => {
          const s = steps.find((x) => x.id === id)!;
          const Icon = STEP_ICONS[id];
          return (
            <li key={id}>
              <button type="button" aria-current={open === id ? 'step' : undefined} onClick={() => onOpen(id)} className={`relative flex h-[68px] w-[76px] flex-col items-center justify-center gap-1 rounded-lg px-1 text-center text-xs font-medium leading-tight ${open === id ? 'bg-blue-600 text-white' : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'}`}>
                <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
                {s.title}
                {(s.state === 'done' || s.state === 'late') && (
                  <span className={`absolute right-1 top-1 flex h-4 w-4 items-center justify-center rounded-full text-white ${s.state === 'done' ? 'bg-emerald-600' : 'bg-red-600'}`}>
                    {s.state === 'done' ? <Check className="h-3 w-3" aria-label="Done" /> : <CircleAlert className="h-3 w-3" aria-label="Late" />}
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** One step, open: how to do it, its ticks, its papers and its form. */
export function StepScreen({
  steps, step: s, off, notes, docs, actions, onOpen, onMarkStep, children,
}: {
  steps: MainStep[];
  step: MainStep;
  off: boolean;
  notes: TimelineNote[];
  docs: DocumentRecord[];
  actions: TaskActions;
  onOpen: (id: MainStepId | null) => void;
  onMarkStep: (id: MainStepId, done: boolean) => void;
  /** The forms of this step. */
  children?: ReactNode;
}) {
  const [openTask, setOpenTask] = useState<string | null>(null);
  const left = s.total - s.done;
  const nextId = stepAfter(s.id);
  const nextTitle = MAIN_STEPS.find((x) => x.id === nextId)?.title;
  const session = SESSIONS.find((x) => x.id === sessionOf(s.id))!;
  const row = (t: MainTask) => (
    <TaskRow key={t.id} task={t} open={openTask === t.id} onToggle={() => setOpenTask(openTask === t.id ? null : t.id)} notes={notes.filter((n) => n.taskId === t.id)} docs={t.doc ? docs.filter((d) => d.type === t.doc) : docs.filter((d) => d.note === `For: ${t.name}`)} actions={actions} hidePaper={Boolean(t.doc && s.papers.includes(t.doc))} />
  );
  return (
    <div className="flex flex-col gap-5">
      <StepRail steps={steps} open={s.id} onOpen={onOpen} />

      <header className="flex flex-col gap-5 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center gap-4">
          <StepRing step={s} size={72} />
          <div className="min-w-[180px] flex-1">
            <p className="text-sm text-slate-600 dark:text-slate-300">{SESSIONS.indexOf(session) + 1}. {session.title}, step {session.steps.indexOf(s.id) + 1} of {session.steps.length}</p>
            <h2 className="text-xl font-bold">{s.title}</h2>
            <p className={`text-sm font-medium ${STATE_LOOK[s.state].text}`}>
              {s.mark ? `Marked done by ${s.mark.by}${left ? ` · ${left} still open below` : ''}` : s.state === 'done' ? 'Done' : `${s.done} of ${s.total}${s.late ? ` · ${s.late} late` : ''}`}
            </p>
          </div>
          {s.mark && <button type="button" disabled={off} onClick={() => onMarkStep(s.id, false)} className={smallButton}><Undo2 className="h-4 w-4" aria-hidden="true" /> Undo</button>}
          {s.state === 'done' ? (
            nextId && <button type="button" onClick={() => onOpen(nextId)} className={`${stepButton} bg-blue-600 hover:bg-blue-700`}>Next: {nextTitle} <ArrowRight className="h-4 w-4" aria-hidden="true" /></button>
          ) : s.id === 'call' ? null : (
            <button type="button" disabled={off} onClick={() => { onMarkStep(s.id, true); if (nextId) onOpen(nextId); }} className={`${stepButton} bg-emerald-700 hover:bg-emerald-800`}>
              <Check className="h-4 w-4" aria-hidden="true" /> {nextId ? 'Done, next step' : 'Done'}
            </button>
          )}
        </div>
        <HowStrip id={s.id} />
        {s.warning && (
          <p role="alert" className="flex items-center gap-2 rounded-lg bg-red-50 px-3 py-2.5 font-semibold text-red-800 dark:bg-red-950/40 dark:text-red-300">
            <TriangleAlert className="h-5 w-5 shrink-0" aria-hidden="true" /> {s.warning}
          </p>
        )}
      </header>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,320px)] lg:items-start">
        <div className="order-2" hidden={s.total + s.extras.length === 0}>
          <section aria-label="Checklist" className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">{s.tasks.filter((t) => !BY_BUTTON.includes(t.id) || t.status === 'delayed').map(row)}</ul>
            {s.extras.length > 0 && (
              <details className="border-t border-slate-200 dark:border-slate-800">
                <summary className="flex min-h-[44px] cursor-pointer items-center px-4 text-sm font-medium text-slate-600 dark:text-slate-400">Only if needed ({s.extras.length})</summary>
                <ul className="divide-y divide-slate-100 border-t border-slate-100 dark:divide-slate-800 dark:border-slate-800">{s.extras.map(row)}</ul>
              </details>
            )}
          </section>
        </div>
        <div className="flex min-w-0 flex-col gap-5 lg:order-1">
          {s.papers.length > 0 && s.total > 0 && <Papers types={s.papers} docs={docs} off={off} onUpload={actions.onUpload} />}
          {children}
        </div>
      </div>
    </div>
  );
}

/** Each paper as a tile: green with a link when it is on file, dashed when it is missing. */
export function Papers({ types, docs, off, onUpload }: { types: DocType[]; docs: DocumentRecord[]; off: boolean; onUpload: TaskActions['onUpload'] }) {
  return (
    <section aria-label="Papers" className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">
      {types.map((t) => <Paper key={t} type={t} docs={docs.filter((d) => d.type === t)} off={off} onUpload={onUpload} />)}
    </section>
  );
}

function Paper({ type, docs, off, onUpload }: { type: DocType; docs: DocumentRecord[]; off: boolean; onUpload: TaskActions['onUpload'] }) {
  const input = useRef<HTMLInputElement>(null);
  const [note, setNote] = useState('');
  const state = docState(docs, type);
  const have = isUsable(state);
  const name = DOC_TYPE_LABELS[type].replace(/ \(.*\)$/, '').replace('Rate confirmation, signed copy', 'Signed RC').replace('Photo / evidence', 'Freight photos');
  const add = async (file: File) => {
    setNote('Uploading…');
    setNote((await onUpload(type, file, '')) ?? '');
    if (input.current) input.current.value = '';
  };
  return (
    <div className={`flex min-h-[132px] flex-col items-center justify-center gap-2 rounded-xl border-2 p-3 text-center ${have ? 'border-emerald-400 bg-emerald-50 dark:border-emerald-800 dark:bg-emerald-950/30' : 'border-dashed border-slate-300 bg-white dark:border-slate-700 dark:bg-slate-900'}`}>
      <span className="relative">
        <FileText className={`h-9 w-9 ${have ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-400'}`} aria-hidden="true" />
        {have && <span className="absolute -bottom-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full bg-emerald-600 text-white"><Check className="h-3 w-3" aria-hidden="true" /></span>}
      </span>
      <span className="text-sm font-semibold leading-tight">{name}</span>
      {state === 'needs_replacement' && <span className="text-sm font-medium text-red-700 dark:text-red-400">Not readable</span>}
      <input ref={input} type="file" className="sr-only" tabIndex={-1} aria-label={`File for ${name}`} disabled={off} onChange={(e) => e.target.files?.[0] && void add(e.target.files[0])} />
      <span className="flex flex-wrap items-center justify-center gap-x-3">
        {docs[0] && <a href={`/api/files/${docs[0].id}`} target="_blank" rel="noreferrer" className="inline-flex min-h-[32px] items-center text-sm font-semibold text-blue-700 hover:underline dark:text-blue-300">Open{docs.length > 1 ? ` (${docs.length})` : ''}</a>}
        <button type="button" disabled={off} onClick={() => input.current?.click()} className="inline-flex min-h-[32px] items-center gap-1 text-sm font-semibold text-blue-700 hover:underline disabled:opacity-50 dark:text-blue-300">
          <FilePlus2 className="h-4 w-4" aria-hidden="true" /> {docs.length ? 'Add more' : 'Add file'}
        </button>
      </span>
      {note && <span role="status" className="text-xs text-slate-600 dark:text-slate-300">{note}</span>}
    </div>
  );
}

function TaskRow({ task: t, open, onToggle, notes, docs, actions, hidePaper }: { task: MainTask; open: boolean; onToggle: () => void; notes: TimelineNote[]; docs: DocumentRecord[]; actions: TaskActions; hidePaper: boolean }) {
  const ticked = t.status === 'completed';
  const off = actions.busy || !actions.yourName.trim();
  const who = PEOPLE.find(([p]) => t.person.startsWith(p));
  return (
    <li className={open ? 'bg-slate-50 dark:bg-slate-950/40' : ''}>
      <div className="flex items-center gap-1 pl-2 pr-1">
        <button
          type="button"
          role="checkbox"
          aria-checked={ticked}
          aria-label={t.label}
          title={t.auto ? 'Filled in from the load' : undefined}
          disabled={off || t.auto}
          onClick={() => actions.onMark(t, t.mark ?? emptyTaskMark(), !ticked)}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg disabled:cursor-default"
        >
          <span className={`flex h-6 w-6 items-center justify-center rounded-md border-2 ${ticked ? 'border-emerald-600 bg-emerald-600 text-white' : off ? 'border-slate-300 dark:border-slate-600' : 'border-slate-400 bg-white hover:border-blue-600 dark:border-slate-500 dark:bg-slate-950'}`}>
            {ticked && <Check className="h-4 w-4" aria-hidden="true" />}
          </span>
        </button>
        <button type="button" onClick={onToggle} aria-expanded={open} className="flex min-h-[48px] min-w-0 flex-1 items-center gap-2 pr-2 text-left">
          <span className="min-w-0 flex-1">
            <span className={`block font-medium leading-tight ${t.done ? 'text-slate-500 dark:text-slate-400' : ''}`}>{t.label}</span>
            {t.status === 'delayed' ? <span className="block text-sm font-semibold text-red-700 dark:text-red-400">Late: {short(t.dueAt!)}</span>
              : WAITING[t.status] && t.mark?.status ? <span className="block text-sm text-amber-800 dark:text-amber-300">{WAITING[t.status]}</span>
              : !t.done && t.dueAt !== null && <span className="block text-sm text-slate-500 dark:text-slate-400">{short(t.dueAt)}</span>}
          </span>
          {(t.mark?.notes || notes.length > 0) && <MessageSquare className="h-4 w-4 shrink-0 text-slate-400" aria-label="Has notes" />}
          {who && !t.done && <span title={t.person} className="shrink-0 text-slate-400"><WhoIcon icon={who[1]} label={t.person} /></span>}
          <ChevronDown className={`h-4 w-4 shrink-0 text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
        </button>
      </div>
      {open && <TaskDetails task={t} notes={notes} docs={docs} actions={actions} hidePaper={hidePaper} />}
    </li>
  );
}

const WhoIcon = ({ icon: Icon, label }: { icon: LucideIcon; label: string }) => <Icon className="h-4 w-4" aria-label={label} />;

function TaskDetails({ task: t, notes, docs, actions, hidePaper }: { task: MainTask; notes: TimelineNote[]; docs: DocumentRecord[]; actions: TaskActions; hidePaper: boolean }) {
  const mark = t.mark ?? emptyTaskMark();
  const [text, setText] = useState(mark.notes);
  const [log, setLog] = useState('');
  const [message, setMessage] = useState(t.message?.text ?? '');
  const [note, setNote] = useState('');
  const file = useRef<HTMLInputElement>(null);
  const off = actions.busy || !actions.yourName.trim();
  const set = (patch: Partial<TaskMark>) => actions.onMark(t, { ...mark, ...patch });
  const talkedTo = t.message?.to ?? (t.person.startsWith('Driver') ? 'driver' : t.person === 'Broker' ? 'broker' : t.person === 'Carrier' ? 'carrier' : 'other');

  const upload = async (picked: File) => {
    setNote('Uploading…');
    setNote((await actions.onUpload(t.doc ?? 'other', picked, `For: ${t.name}`)) ?? 'Saved');
    if (file.current) file.current.value = '';
  };

  return (
    <div className="flex flex-col gap-4 px-4 pb-4 text-sm">
      <p className="text-slate-700 dark:text-slate-300">{t.description}</p>
      {t.checks.length > 0 && (
        <ul className="flex flex-col gap-1.5">
          {t.checks.map((c) => <li key={c} className="flex gap-2"><ArrowRight className="mt-0.5 h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" aria-hidden="true" />{c}</li>)}
        </ul>
      )}
      {(t.link || (t.tool && LINKS[t.tool])) && (
        <div className="flex flex-wrap gap-2">
          {t.link && <a href={t.link.href} target="_blank" rel="noreferrer" className={smallButton}>{t.link.label} <ExternalLink className="h-4 w-4" aria-hidden="true" /></a>}
          {t.tool && LINKS[t.tool] && <button type="button" onClick={() => actions.onTool(t.tool!)} className={smallButton}>{LINKS[t.tool]} <ArrowRight className="h-4 w-4" aria-hidden="true" /></button>}
        </div>
      )}
      {t.message && (
        <div>
          <label htmlFor={`msg-${t.id}`} className={labelClass}>Text for the {t.message.to}</label>
          <textarea id={`msg-${t.id}`} rows={4} value={message} onChange={(e) => setMessage(e.target.value)} className={fieldClass} />
          <div className="mt-2 flex flex-wrap gap-2">
            <CopyButton text={message} />
            <button type="button" disabled={off} onClick={() => actions.onLog({ kind: 'message', with: t.message!.to, text: message.trim(), taskId: t.id })} className={smallButton}><Check className="h-4 w-4" aria-hidden="true" /> I sent it</button>
          </div>
        </div>
      )}
      {t.doneAt && <p className="text-slate-500 dark:text-slate-400">Ticked {short(t.doneAt)}{t.doneBy && ` by ${t.doneBy}`}</p>}

      <details>
        <summary className="flex min-h-[44px] cursor-pointer items-center font-medium">Notes, reminder, files</summary>
        <div className="flex flex-col gap-4 pt-2">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor={`status-${t.id}`} className={labelClass}>Status</label>
              <select id={`status-${t.id}`} disabled={off || (t.done && t.status !== 'not_needed')} value={mark.status === 'completed' ? '' : (mark.status ?? '')} onChange={(e) => set({ status: (e.target.value || null) as TaskStatus | null })} className={fieldClass}>
                <option value="">{t.status === 'completed' ? 'Done' : 'Open'}</option>
                {(['in_progress', 'waiting_broker', 'waiting_driver', 'attention', 'not_needed'] as const).map((v) => <option key={v} value={v}>{WAITING[v]}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor={`due-${t.id}`} className={labelClass}>Remind me</label>
              <input id={`due-${t.id}`} type="datetime-local" disabled={off} defaultValue={toLocalInput(mark.dueAt)} onBlur={(e) => { const at = e.target.value ? new Date(e.target.value).toISOString() : null; if (at !== mark.dueAt) set({ dueAt: at }); }} className={fieldClass} />
            </div>
          </div>
          <div>
            <label htmlFor={`notes-${t.id}`} className={labelClass}>Note</label>
            <textarea id={`notes-${t.id}`} rows={2} disabled={off} value={text} onChange={(e) => setText(e.target.value)} onBlur={() => text.trim() !== mark.notes && set({ notes: text.trim() })} className={fieldClass} />
          </div>
          {!hidePaper && (
            <div>
              {docs.length > 0 && <ul className="mb-2 flex flex-col gap-1">{docs.map((d) => <li key={d.id}><a href={`/api/files/${d.id}`} target="_blank" rel="noreferrer" className="font-medium text-blue-700 hover:underline dark:text-blue-300">{d.fileName}</a></li>)}</ul>}
              <input ref={file} type="file" className="sr-only" tabIndex={-1} aria-label={`File for ${t.label}`} disabled={off} onChange={(e) => e.target.files?.[0] && void upload(e.target.files[0])} />
              <button type="button" disabled={off} onClick={() => file.current?.click()} className={smallButton}><Paperclip className="h-4 w-4" aria-hidden="true" /> Add a file</button>
              {note && <p role="status" className="mt-1 text-slate-600 dark:text-slate-400">{note}</p>}
            </div>
          )}
          <div>
            <label htmlFor={`log-${t.id}`} className={labelClass}>Log a call</label>
            {notes.length > 0 && <ul className="mb-2 flex flex-col gap-1.5">{[...notes].reverse().map((n) => <li key={n.id}><span className="text-slate-500 dark:text-slate-400">{short(n.at)} · {n.by}</span><span className="block whitespace-pre-wrap">{n.text}</span></li>)}</ul>}
            <div className="flex gap-2">
              <input id={`log-${t.id}`} value={log} disabled={off} onChange={(e) => setLog(e.target.value)} placeholder="What was said" className={fieldClass} />
              <button type="button" disabled={off || !log.trim()} onClick={() => { actions.onLog({ kind: 'call', with: talkedTo, text: log.trim(), taskId: t.id }); setLog(''); }} className={smallButton}>Save</button>
            </div>
          </div>
        </div>
      </details>
    </div>
  );
}

/** Where the load officially stands. Only this bar is checked before it moves; the steps are free. */
export function StageBar({ stage, workStage, next, moveLabel, onMove, busy }: { stage: LoadStage; workStage: LoadStage; next: NextAction; moveLabel: string | null; onMove: () => void; busy: boolean }) {
  const at = LOAD_STAGES.findIndex((s) => s.id === workStage);
  const stopped = stage !== workStage;
  const problems = next.missing.some((m) => m.isProblem);
  return (
    <section aria-label="Stage" className="rounded-xl border border-slate-200 bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-900">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
        <p className="shrink-0 text-sm"><span className="text-slate-500 dark:text-slate-400">Stage </span><strong>{stageLabel(stage)}</strong></p>
        <ol className="flex min-w-[160px] flex-1 gap-1" aria-label={`Stage ${at + 1} of ${LOAD_STAGES.length}`}>
          {LOAD_STAGES.map((s, i) => <li key={s.id} title={s.label} className={`h-2 flex-1 rounded-sm ${i < at || workStage === 'paid' ? 'bg-emerald-500' : i === at ? (stopped ? 'bg-red-500' : 'bg-blue-600') : 'bg-slate-200 dark:bg-slate-700'}`} />)}
        </ol>
        {moveLabel ? (
          <button type="button" disabled={busy} onClick={onMove} className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-blue-700 px-4 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-50">{moveLabel} <ArrowRight className="h-4 w-4" aria-hidden="true" /></button>
        ) : next.missing.length > 0 ? (
          <details className="group min-w-0 text-sm open:w-full">
            <summary className={`flex min-h-[44px] cursor-pointer list-none items-center gap-2 font-semibold ${problems ? 'text-red-700 dark:text-red-400' : 'text-slate-700 dark:text-slate-300'}`}>
              <Lock className="h-4 w-4" aria-hidden="true" /> {next.missing.length} needed for the next stage <ChevronDown className="h-4 w-4 group-open:rotate-180" aria-hidden="true" />
            </summary>
            <ul className="mt-1 grid gap-x-6 gap-y-2 pb-2 sm:grid-cols-2">
              {next.missing.map((m) => (
                <li key={m.id} className="flex gap-2">
                  <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${m.isProblem ? 'bg-red-600' : 'bg-amber-500'}`} aria-hidden="true" />{m.label}
                </li>
              ))}
            </ul>
          </details>
        ) : null}
      </div>
    </section>
  );
}
