'use client';

/** Shared pieces of the eight workflow steps. */
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { ArrowRight, Check, CircleAlert, CircleCheck, CircleHelp, CircleX, Copy, Plus, type LucideIcon } from 'lucide-react';
import { cardClass, outlineClass, primaryClass } from '@/components/ui/fields';
import { RemoveButton, removeFiles } from '@/components/ui/RemoveButton';
import { useYourName } from '@/components/ui/useYourName';
import { useWorkspace } from '@/components/workspace/Workspace';
import { fetchRecords } from '@/lib/api';
import type { Verdict } from '@/lib/filters';
import { moveTo, tick, type LoadEdit } from '@/lib/loadEdit';
import { emptyLoad, loadName, SIMPLE_STAGES } from '@/lib/loads';
import { WORKFLOW_STEPS } from '@/lib/navigation';
import type { DocumentRecord } from '@/types/document';
import type { LoadRecord } from '@/types/loadRecord';

export const linkClass = 'font-semibold text-blue-700 underline dark:text-blue-300';
export const quietClass = 'text-sm text-slate-600 dark:text-slate-300';

// ---------------------------------------------------------------------------
// The load
// ---------------------------------------------------------------------------

/** The active load, and a way to change it that saves itself. */
export function useLoad() {
  const w = useWorkspace();
  const [yourName] = useYourName();
  const router = useRouter();
  const load = w.load;
  const change = (edit: LoadEdit) => load && w.edit('loads', load.id, edit);
  return {
    ...w, change,
    toggle: (id: string) => change(tick(id, yourName.trim() || 'Dispatcher', new Date().toISOString())),
    /** Opens the step, and notes on the load how far it is. */
    go: (slug: string) => {
      // Only a step after "Find Loads" says something about this load. Its carrier is never changed by moving on.
      if (WORKFLOW_STEPS.findIndex((s) => s.slug === slug) > WORKFLOW_STEPS.findIndex((s) => s.slug === 'find-loads')) change(moveTo(slug));
      router.push(`/workflow/${slug}` as Parameters<typeof router.push>[0]);
    },
  };
}
export type LoadTools = ReturnType<typeof useLoad>;

const ownerOf = (w: Pick<ReturnType<typeof useWorkspace>, 'carrier' | 'truck' | 'driver'>) => ({ carrierId: w.carrier?.id ?? null, carrierName: w.carrier?.companyName ?? '', truckId: w.truck?.id ?? null, truckLabel: w.truck?.unitNumber ?? '', driverId: w.driver?.id ?? null });

export function useNewLoad() {
  const w = useWorkspace();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const create = async () => {
    setBusy(true);
    setProblem('');
    try {
      const fields = emptyLoad();
      fields.call.miles.currentTruckLocation = w.truck?.availability?.location ?? '';
      const id = await w.add('loads', { ...fields, ...ownerOf(w) });
      w.choose({ loadId: id });
    } catch (e) {
      setProblem(e instanceof Error ? e.message : 'Try again.');
    }
    setBusy(false);
  };
  return { create, busy, problem };
}

export function NewLoadButton({ quiet = false }: { quiet?: boolean }) {
  const { create, busy, problem } = useNewLoad();
  return (
    <div>
      <button type="button" disabled={busy} onClick={() => void create()} className={quiet ? outlineClass : primaryClass}><Plus className="h-4 w-4" aria-hidden /> {busy ? 'Adding…' : 'New load'}</button>
      {problem && <p role="alert" className="mt-1 text-sm text-red-700 dark:text-red-400">Not added: {problem}</p>}
    </div>
  );
}

const stageText = (l: LoadRecord) => SIMPLE_STAGES.find((s) => s.id === l.stage)?.label ?? l.stage.replace(/_/g, ' ');

function PickLoad() {
  const w = useWorkspace();
  const newest = [...w.loads].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 8);
  return (
    <section className={cardClass}>
      <h2 className="font-bold">Which load?</h2>
      <p className={`mb-3 ${quietClass}`}>{newest.length ? 'Pick one, or start a new one. Everything can stay empty.' : 'Start your first one. Everything can stay empty.'}</p>
      <NewLoadButton />
      {newest.length > 0 && (
        <ul className="mt-4 grid gap-2 sm:grid-cols-2">
          {newest.map((l) => (
            <li key={l.id}>
              <button type="button" onClick={() => w.choose({ loadId: l.id })} className="min-h-[44px] w-full rounded-lg border border-slate-300 px-3 py-2 text-left hover:border-blue-600 dark:border-slate-700">
                <span className="block font-semibold">{loadName(l)}</span>
                <span className={quietClass}>{[l.brokerName, stageText(l)].filter(Boolean).join(', ')}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** The load belongs to one carrier. When another one is active, say so. */
function OwnerNote() {
  const w = useWorkspace();
  const { load, carrier } = w;
  if (!load || !carrier || load.carrierId === carrier.id) return null;
  const saved = w.carriers.find((c) => c.id === load.carrierId);
  return (
    <div className="mb-4 flex flex-wrap items-center gap-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-950 dark:bg-amber-950/40 dark:text-amber-100">
      <p className="flex-1">{saved ? <>This load is saved for <strong>{saved.companyName || 'another carrier'}</strong>, but <strong>{carrier.companyName || 'this carrier'}</strong> is active.</> : <>No carrier is saved on this load yet.</>}</p>
      <button type="button" onClick={() => w.edit('loads', load.id, ownerOf(w))} className={outlineClass}>Use {carrier.companyName || 'the active carrier'} for it</button>
      {saved && <button type="button" onClick={() => w.choose({ carrierId: saved.id, truckId: load.truckId, driverId: load.driverId })} className={outlineClass}>Go back to {saved.companyName || 'the saved carrier'}</button>}
    </div>
  );
}

export function RemoveLoad({ load }: { load: LoadRecord }) {
  const w = useWorkspace();
  return (
    <RemoveButton
      key={load.id}
      what={`load ${loadName(load)}`}
      also="The load and its files will be removed."
      onRemove={async () => {
        await removeFiles((await fetchRecords<DocumentRecord>('documents')).filter((d) => d.ownerType === 'load' && d.ownerId === load.id));
        await w.remove('loads', load.id, 'Removed in the workflow');
      }}
    />
  );
}

// ---------------------------------------------------------------------------
// The page
// ---------------------------------------------------------------------------

export function StepPage({ slug, needsLoad = false, action, children }: { slug: string; needsLoad?: boolean; action?: ReactNode; children: ReactNode }) {
  const w = useWorkspace();
  const index = WORKFLOW_STEPS.findIndex((s) => s.slug === slug);
  const { label, about } = WORKFLOW_STEPS[index];
  return (
    <main className="mx-auto w-full max-w-6xl flex-1 p-4 sm:p-6">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-sm font-semibold text-slate-600 dark:text-slate-300">Step {index + 1}</p>
          <h1 className="text-2xl font-semibold">{label}</h1>
          <p className={quietClass}>{about}</p>
        </div>
        {w.ready && action}
      </div>
      {w.problem ? <p role="alert" className="text-sm text-red-700 dark:text-red-400">Your records could not be opened: {w.problem} Reload the page to try again.</p> : !w.ready ? <p className="text-sm text-slate-500">Opening…</p> : needsLoad && !w.load ? <PickLoad /> : (
        <>
          {needsLoad && <OwnerNote />}
          {children}
        </>
      )}
    </main>
  );
}

/** Opens the next step. Always possible: nothing locks. */
export function NextStep({ slug, label, strong = true, note }: { slug: string; label?: string; strong?: boolean; note?: string }) {
  const { go } = useLoad();
  const index = WORKFLOW_STEPS.findIndex((s) => s.slug === slug);
  return (
    <div className="flex flex-wrap items-center gap-3">
      <button type="button" onClick={() => go(slug)} className={strong ? primaryClass : outlineClass}>{label ?? `Go to Step ${index + 1}: ${WORKFLOW_STEPS[index].label}`} <ArrowRight className="h-4 w-4" aria-hidden /></button>
      {note && <p className={quietClass}>{note}</p>}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Small pieces
// ---------------------------------------------------------------------------

export function Card({ title, aside, children, id }: { title: string; aside?: ReactNode; children: ReactNode; id?: string }) {
  return (
    <section id={id} className={cardClass} aria-label={title}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-bold">{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

export const VERDICTS: Record<Verdict, { label: string; icon: LucideIcon; box: string; ink: string }> = {
  pass: { label: 'Pass', icon: CircleCheck, box: 'bg-emerald-50 text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200', ink: 'text-emerald-700 dark:text-emerald-400' },
  caution: { label: 'Caution', icon: CircleAlert, box: 'bg-amber-50 text-amber-950 dark:bg-amber-950/40 dark:text-amber-100', ink: 'text-amber-700 dark:text-amber-400' },
  fail: { label: 'Fail', icon: CircleX, box: 'bg-red-50 text-red-900 dark:bg-red-950/40 dark:text-red-200', ink: 'text-red-700 dark:text-red-400' },
  unknown: { label: 'Not enough information', icon: CircleHelp, box: 'bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-200', ink: 'text-slate-500 dark:text-slate-400' },
};
export function VerdictPill({ verdict, label }: { verdict: Verdict; label?: string }) {
  const v = VERDICTS[verdict];
  return <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-semibold ${v.box}`}><v.icon className="h-4 w-4 shrink-0" aria-hidden /> {label ?? v.label}</span>;
}

/** Label and value, one a line. Empty = Unknown. */
export function Facts({ rows, columns = false }: { rows: { label: string; text: string }[]; columns?: boolean }) {
  return (
    <dl className={`grid gap-x-6 text-sm ${columns ? 'sm:grid-cols-2' : ''}`}>
      {rows.map((r) => (
        <div key={r.label} className="flex gap-3 border-b border-slate-100 py-2 dark:border-slate-800">
          <dt className="w-28 shrink-0 text-slate-600 dark:text-slate-300">{r.label}</dt>
          <dd className={`min-w-0 flex-1 break-words ${r.text ? 'font-semibold' : 'text-slate-500 dark:text-slate-400'}`}>{r.text || 'Unknown'}</dd>
        </div>
      ))}
    </dl>
  );
}

export function CopyButton({ text, label = 'Copy', strong = false }: { text: string; label?: string; strong?: boolean }) {
  const [state, setState] = useState<'' | 'done' | 'failed'>('');
  return (
    <button
      type="button"
      onClick={() => {
        navigator.clipboard.writeText(text).then(() => setState('done'), () => setState('failed'));
        setTimeout(() => setState(''), 2500);
      }}
      className={strong ? primaryClass : outlineClass}
    >
      {state === 'done' ? <Check className="h-4 w-4" aria-hidden /> : <Copy className="h-4 w-4" aria-hidden />}
      <span aria-live="polite">{state === 'done' ? 'Copied' : state === 'failed' ? 'Copy did not work. Select the text' : label}</span>
    </button>
  );
}

/** A tick with its name. Who and when stands behind it. */
export function Tick({ id, label, about, extra }: { id: string; label: string; about?: string; extra?: ReactNode }) {
  const { load, toggle } = useLoad();
  const mark = load?.checks[id];
  return (
    <li className="flex flex-wrap items-start gap-x-3 border-b border-slate-100 last:border-0 dark:border-slate-800">
      <label className="flex min-h-[44px] min-w-0 flex-1 cursor-pointer items-start gap-3 py-2.5 text-sm">
        <input type="checkbox" checked={Boolean(mark)} onChange={() => toggle(id)} className="mt-0.5 h-5 w-5 shrink-0 accent-blue-600" />
        <span>
          <span className="font-semibold">{label}</span>
          {about && <span className="block text-slate-600 dark:text-slate-300">{about}</span>}
          {mark && <span className="block text-xs text-slate-500 dark:text-slate-400">{new Date(mark.at).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</span>}
        </span>
      </label>
      {extra}
    </li>
  );
}

export function Progress({ done, all, what }: { done: number; all: number; what: string }) {
  return (
    <div className="flex items-center gap-2 text-sm">
      <span className="h-2 w-24 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700" aria-hidden><span className="block h-full rounded-full bg-emerald-600" style={{ width: `${all ? (done / all) * 100 : 0}%` }} /></span>
      <span>{done} of {all} {what}</span>
    </div>
  );
}

export const CarrierLink = ({ children }: { children: ReactNode }) => <Link href="/carriers" className={linkClass}>{children}</Link>;
