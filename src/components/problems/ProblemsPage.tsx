'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Check, Copy, ShieldAlert, Truck as TruckIcon } from 'lucide-react';
import { SectionCard } from '@/components/ui/Controls';
import { useNow } from '@/components/ui/useNow';
import { useYourName } from '@/components/ui/useYourName';
import { MoneyEditor } from './MoneyEditor';
import { PageHeader, PrimaryButton, RecordListPanel, StatusPill, matchesSearch, type ListItem } from '@/components/records/RecordParts';
import { fetchRecords, saveChanges, saveNewRecord } from '@/lib/api';
import {
  PROBLEM_GROUPS,
  PROBLEM_TEMPLATES,
  SEVERITY_LABELS,
  STATUS_LABELS,
  brokerMessageFor,
  closeBlockers,
  isOpen,
  isOverdue,
  moneyText,
  newProblem,
  problemTemplate,
} from '@/lib/problems';
import { withLoadDefaults } from '@/lib/loads';
import type { LoadRecord } from '@/types/loadRecord';
import type { Problem, ProblemFields, ProblemSeverity, ProblemStatus, ProblemType } from '@/types/problem';

const fieldClass = 'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950';
const labelClass = 'mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500';
const when = (iso: string) => new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const toLocalInput = (iso: string | null) => {
  if (!iso) return '';
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};
const SEVERITY_TONE: Record<ProblemSeverity, 'red' | 'amber' | 'slate'> = { critical: 'red', action: 'amber', waiting: 'slate' };
const SEVERITY_ORDER: ProblemSeverity[] = ['critical', 'action', 'waiting'];

type Filter = 'open' | 'closed' | 'all';

export function ProblemsPage() {
  const params = useSearchParams();
  const router = useRouter();
  const now = useNow();
  const [yourName, setYourName] = useYourName();
  const [problems, setProblems] = useState<Problem[] | null>(null);
  const [loads, setLoads] = useState<LoadRecord[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>('open');
  const [search, setSearch] = useState('');

  const selectedId = params.get('id');
  const creating = params.get('new') === '1';
  const select = (id: string | null, extra = '') => router.replace(id ? `/problems?id=${id}` : `/problems${extra}`, { scroll: false });

  const reload = useCallback(async () => {
    try {
      const [p, l] = await Promise.all([fetchRecords<Problem>('problems'), fetchRecords<LoadRecord>('loads')]);
      setProblems(p);
      setLoads(l.map((x) => withLoadDefaults(x)));
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : 'unknown error');
    }
  }, []);
  useEffect(() => {
    // Loading data from the server when the page opens.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void reload();
  }, [reload]);

  const shown = useMemo(() => {
    const list = (problems ?? []).filter((p) => (filter === 'all' ? true : filter === 'open' ? isOpen(p) : !isOpen(p)));
    return list
      .filter((p) => matchesSearch(search, [p.title, p.loadNumber, p.carrierName, p.owner, p.description, p.location]))
      .sort((a, b) => {
        if (isOpen(a) !== isOpen(b)) return isOpen(a) ? -1 : 1;
        const s = SEVERITY_ORDER.indexOf(a.severity) - SEVERITY_ORDER.indexOf(b.severity);
        if (s) return s;
        return (a.dueAt ?? '9999').localeCompare(b.dueAt ?? '9999');
      });
  }, [problems, filter, search]);

  const items: ListItem[] = shown.map((p) => ({
    id: p.id,
    title: p.title,
    subtitle: `${p.loadNumber ? `Load ${p.loadNumber}` : 'No load'} · ${p.owner || 'no owner'}`,
    badge: (
      <StatusPill tone={p.status === 'closed' ? 'green' : SEVERITY_TONE[p.severity]}>
        {p.status === 'closed' ? 'Closed' : now && isOverdue(p, now) ? 'Overdue' : SEVERITY_LABELS[p.severity]}
      </StatusPill>
    ),
    detail: p.dueAt && isOpen(p) ? `Due ${when(p.dueAt)}` : p.status !== 'open' && p.status !== 'closed' ? STATUS_LABELS[p.status] : undefined,
  }));

  const selected = problems?.find((p) => p.id === selectedId) ?? null;
  const counts = { open: (problems ?? []).filter(isOpen).length, closed: (problems ?? []).filter((p) => !isOpen(p)).length, all: problems?.length ?? 0 };

  return (
    <main className="mx-auto w-full max-w-[1400px] flex-1 px-4 py-6 sm:px-6">
      <PageHeader
        title="Problems"
        description="Every problem gets ready-made steps, a message for the broker, an owner and a due time."
        action={
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2 text-sm">
              <span className="font-semibold">Your name</span>
              <input value={yourName} onChange={(e) => setYourName(e.target.value)} className="w-36 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-950" />
            </label>
            <PrimaryButton onClick={() => select(null, '?new=1')}>New problem</PrimaryButton>
          </div>
        }
      />
      <div className="mb-3 flex flex-wrap gap-2" role="group" aria-label="Show">
        {(['open', 'closed', 'all'] as Filter[]).map((f) => (
          <button
            key={f}
            type="button"
            onClick={() => setFilter(f)}
            aria-pressed={filter === f}
            className={`rounded-full px-3 py-1 text-sm font-semibold ${filter === f ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900' : 'border border-slate-300 dark:border-slate-700'}`}
          >
            {f === 'open' ? 'Open' : f === 'closed' ? 'Closed' : 'All'} ({counts[f]})
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[360px_minmax(0,1fr)] lg:items-start">
        <RecordListPanel
          label="Problems"
          items={items}
          totalCount={problems?.length ?? 0}
          loading={problems === null}
          loadError={loadError}
          selectedId={selectedId}
          onSelect={(id) => select(id)}
          search={search}
          onSearch={setSearch}
          searchPlaceholder="Search load #, carrier, owner…"
          emptyIcon={AlertTriangle}
          emptyTitle="No problems yet"
          emptyText="Open one when something goes wrong on a load."
          addLabel="New problem"
          onAdd={() => select(null, '?new=1')}
        />
        <div>
          {creating ? (
            <NewProblemForm
              loads={loads}
              presetLoadId={params.get('load')}
              presetType={params.get('type') as ProblemType | null}
              yourName={yourName}
              onCreated={async (id) => {
                await reload();
                select(id);
              }}
              onCancel={() => select(null)}
            />
          ) : selected ? (
            <ProblemDetail
              key={selected.id}
              problem={selected}
              yourName={yourName}
              now={now}
              onSaved={(p) => setProblems((list) => (list ?? []).map((x) => (x.id === p.id ? p : x)))}
            />
          ) : (
            <p className="rounded-xl border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500 dark:border-slate-700">Pick a problem on the left, or press “New problem”.</p>
          )}
        </div>
      </div>
    </main>
  );
}

function NewProblemForm({
  loads,
  presetLoadId,
  presetType,
  yourName,
  onCreated,
  onCancel,
}: {
  loads: LoadRecord[];
  presetLoadId: string | null;
  presetType: ProblemType | null;
  yourName: string;
  onCreated: (id: string) => void;
  onCancel: () => void;
}) {
  const [loadId, setLoadId] = useState(presetLoadId ?? '');
  const [type, setType] = useState<ProblemType>(presetType && PROBLEM_TEMPLATES.some((t) => t.type === presetType) ? presetType : 'running_late');
  const [description, setDescription] = useState('');
  const [location, setLocation] = useState('');
  const [owner, setOwner] = useState('');
  const [dueHours, setDueHours] = useState('1');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const t = problemTemplate(type);

  const create = async () => {
    if (!yourName.trim()) return setError('Enter your name at the top of the page first.');
    if (!description.trim()) return setError('Write what happened, in plain words.');
    setError(null);
    setSaving(true);
    const load = loads.find((l) => l.id === loadId);
    const fields = newProblem(type, {
      loadId: load?.id ?? null,
      loadNumber: load?.brokerLoadNumber ?? '',
      carrierId: load?.carrierId ?? null,
      carrierName: load?.carrierName ?? '',
      truckId: load?.truckId ?? null,
      reportedBy: yourName.trim(),
      reportedAt: new Date().toISOString(),
      location: location.trim(),
      description: description.trim(),
      owner: owner.trim() || yourName.trim(),
      dueAt: new Date(Date.now() + Number(dueHours) * 3_600_000).toISOString(),
    });
    try {
      const saved = await saveNewRecord<Problem>('problems', fields as unknown as Record<string, unknown>, `Problem opened: ${t.label} (by ${yourName.trim()})`);
      onCreated(saved.id);
    } catch (e) {
      setError(`Not saved: ${e instanceof Error ? e.message : 'unknown error'}. Try again.`);
      setSaving(false);
    }
  };

  const active = loads.filter((l) => !['paid', 'cancelled'].includes(l.stage));
  return (
    <SectionCard title="New problem" subtitle="Pick what happened: the steps and the broker message are filled in for you.">
      <div className="grid gap-3 text-sm sm:grid-cols-2">
        <label>
          <span className={labelClass}>Load</span>
          <select value={loadId} onChange={(e) => setLoadId(e.target.value)} className={fieldClass}>
            <option value="">No load / general</option>
            {active.map((l) => (
              <option key={l.id} value={l.id}>
                {l.brokerLoadNumber || '(no #)'} · {l.brokerName || 'broker unknown'} · {l.carrierName || 'no carrier'}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span className={labelClass}>What happened</span>
          <select value={type} onChange={(e) => setType(e.target.value as ProblemType)} className={fieldClass}>
            {PROBLEM_GROUPS.map((g) => (
              <optgroup key={g} label={g}>
                {PROBLEM_TEMPLATES.filter((x) => x.group === g).map((x) => (
                  <option key={x.type} value={x.type}>
                    {x.label}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </label>
        <label className="sm:col-span-2">
          <span className={labelClass}>Details (plain words)</span>
          <textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={3} className={fieldClass} placeholder="e.g. Driver called: front tire blowout on I-40, safe on the shoulder" />
        </label>
        <label>
          <span className={labelClass}>Where</span>
          <input value={location} onChange={(e) => setLocation(e.target.value)} className={fieldClass} placeholder="e.g. I-40 mile 112, Amarillo TX" />
        </label>
        <label>
          <span className={labelClass}>Owner (who handles it)</span>
          <input value={owner} onChange={(e) => setOwner(e.target.value)} className={fieldClass} placeholder={yourName || 'Your name'} />
        </label>
        <label>
          <span className={labelClass}>Next action due in</span>
          <select value={dueHours} onChange={(e) => setDueHours(e.target.value)} className={fieldClass}>
            {[
              ['0.25', '15 minutes'],
              ['0.5', '30 minutes'],
              ['1', '1 hour'],
              ['2', '2 hours'],
              ['4', '4 hours'],
              ['24', '1 day'],
              ['72', '3 days'],
            ].map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </label>
        <div className="self-end text-xs text-slate-600 dark:text-slate-300">
          Severity: <b>{SEVERITY_LABELS[t.severity]}</b> (change it after opening)
        </div>
      </div>
      {t.safety && <SafetyBanner text={t.safety} />}
      {error && <p role="alert" className="mt-2 text-xs text-red-700 dark:text-red-400">{error}</p>}
      <div className="mt-3 flex gap-2">
        <button type="button" disabled={saving} onClick={() => void create()} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50">
          Open problem
        </button>
        <button type="button" onClick={onCancel} className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold dark:border-slate-700">
          Cancel
        </button>
      </div>
    </SectionCard>
  );
}

function SafetyBanner({ text }: { text: string }) {
  return (
    <p role="alert" className="mt-3 flex items-start gap-2 rounded-lg border border-red-300 bg-red-50 p-3 text-sm font-semibold text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
      <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /> {text}
    </p>
  );
}

export function ProblemDetail({ problem, yourName, now, onSaved }: { problem: Problem; yourName: string; now: number; onSaved: (p: Problem) => void }) {
  const t = problemTemplate(problem.type);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [closeReason, setCloseReason] = useState('');
  const [lowerWhy, setLowerWhy] = useState('');
  const [copied, setCopied] = useState(false);
  const closed = problem.status === 'closed';

  const save = async (fields: Partial<ProblemFields>, reason: string, table: 'problems' | 'trucks' = 'problems') => {
    if (!yourName.trim()) {
      setError('Enter your name at the top of the page first.');
      return false;
    }
    setBusy(true);
    setError(null);
    try {
      if (table === 'trucks' && problem.truckId) {
        await saveChanges('trucks', problem.truckId, fields, `${reason} (by ${yourName.trim()})`);
      } else {
        onSaved(await saveChanges<Problem>('problems', problem.id, fields, `${reason} (by ${yourName.trim()})`));
      }
      return true;
    } catch (e) {
      setError(`Not saved: ${e instanceof Error ? e.message : 'unknown error'}. Try again.`);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const toggleStep = (i: number, on: boolean) => {
    const steps = { ...problem.steps };
    if (on) steps[String(i)] = { by: yourName.trim(), at: new Date().toISOString() };
    else delete steps[String(i)];
    void save({ steps }, `${on ? 'Step done' : 'Step undone'}: ${t.steps[i]}`);
  };

  const setSeverity = (s: ProblemSeverity) => {
    if (problem.severity === 'critical' && s !== 'critical' && !lowerWhy.trim()) return setError('Lowering a critical problem needs a reason: write it in the box first.');
    void save({ severity: s }, problem.severity === 'critical' && s !== 'critical' ? `Severity lowered to ${SEVERITY_LABELS[s]}: ${lowerWhy.trim()}` : `Severity set to ${SEVERITY_LABELS[s]}`).then((ok) => ok && setLowerWhy(''));
  };

  const blockers = closeBlockers(problem, closeReason);
  const message = brokerMessageFor(t, problem.loadNumber);
  const doneSteps = t.steps.filter((_, i) => problem.steps[String(i)]).length;

  return (
    <SectionCard
      title={problem.title}
      subtitle={`Opened ${when(problem.reportedAt)} by ${problem.reportedBy}${problem.location ? ` · ${problem.location}` : ''}`}
      rightSlot={<StatusPill tone={closed ? 'green' : SEVERITY_TONE[problem.severity]}>{closed ? 'Closed' : SEVERITY_LABELS[problem.severity]}</StatusPill>}
    >
      <div className="flex flex-col gap-4 text-sm">
        {t.safety && !closed && <SafetyBanner text={t.safety} />}
        <p>{problem.description}</p>
        {problem.loadId && (
          <p>
            <Link href={`/loads/${problem.loadId}`} className="font-semibold text-blue-700 hover:underline dark:text-blue-300">
              Open load {problem.loadNumber || '(no #)'}
            </Link>
            {problem.carrierName && ` · ${problem.carrierName}`}
          </p>
        )}

        {!closed && (
          <div className="grid gap-3 sm:grid-cols-3">
            <label>
              <span className={labelClass}>Severity</span>
              <select value={problem.severity} disabled={busy} onChange={(e) => setSeverity(e.target.value as ProblemSeverity)} className={fieldClass}>
                {SEVERITY_ORDER.map((s) => (
                  <option key={s} value={s}>
                    {SEVERITY_LABELS[s]}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span className={labelClass}>State</span>
              <select value={problem.status} disabled={busy} onChange={(e) => void save({ status: e.target.value as ProblemStatus }, `State: ${STATUS_LABELS[e.target.value as ProblemStatus]}`)} className={fieldClass}>
                {(['open', 'escalated_to_carrier', 'pending_external'] as ProblemStatus[]).map((s) => (
                  <option key={s} value={s}>
                    {STATUS_LABELS[s]}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span className={labelClass}>Owner</span>
              <input defaultValue={problem.owner} onBlur={(e) => e.target.value.trim() !== problem.owner && void save({ owner: e.target.value.trim() }, `Owner: ${e.target.value.trim() || 'none'}`)} className={fieldClass} />
            </label>
            <label>
              <span className={labelClass}>Next action due {now && isOverdue(problem, now) && <span className="text-red-600">(overdue)</span>}</span>
              <input
                type="datetime-local"
                defaultValue={toLocalInput(problem.dueAt)}
                onBlur={(e) => {
                  const v = e.target.value ? new Date(e.target.value).toISOString() : null;
                  if (v !== problem.dueAt) void save({ dueAt: v }, `Due time ${v ? 'changed' : 'cleared'}`);
                }}
                className={fieldClass}
              />
            </label>
            {problem.severity === 'critical' && (
              <label className="sm:col-span-2">
                <span className={labelClass}>Why lower it? (needed to lower a critical problem)</span>
                <input value={lowerWhy} onChange={(e) => setLowerWhy(e.target.value)} className={fieldClass} />
              </label>
            )}
          </div>
        )}

        <div>
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
            Steps ({doneSteps} of {t.steps.length} done)
          </h3>
          <ol className="flex flex-col gap-1.5">
            {t.steps.map((s, i) => {
              const mark = problem.steps[String(i)];
              return (
                <li key={s}>
                  <label className="flex items-start gap-2">
                    <input type="checkbox" className="mt-1" checked={Boolean(mark)} disabled={busy || closed} onChange={(e) => toggleStep(i, e.target.checked)} />
                    <span className={mark ? 'text-slate-500 line-through' : ''}>
                      {s}
                      {mark && <span className="ml-1 text-xs no-underline">({mark.by}, {when(mark.at)})</span>}
                    </span>
                  </label>
                </li>
              );
            })}
          </ol>
          {problem.type === 'breakdown' && problem.truckId && !closed && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void save({ status: 'out_of_service' } as unknown as Partial<ProblemFields>, 'Truck marked out of service (breakdown)', 'trucks')}
              className="mt-2 inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold dark:border-slate-700"
            >
              <TruckIcon className="h-4 w-4" aria-hidden /> Mark this truck out of service
            </button>
          )}
        </div>

        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
          <div className="mb-1 flex items-center justify-between">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Sample message to the broker</h3>
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard.writeText(message);
                setCopied(true);
                setTimeout(() => setCopied(false), 2000);
              }}
              className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 dark:text-blue-300"
            >
              {copied ? <Check className="h-3.5 w-3.5" aria-hidden /> : <Copy className="h-3.5 w-3.5" aria-hidden />} {copied ? 'Copied' : 'Copy'}
            </button>
          </div>
          <p className="whitespace-pre-wrap">{message}</p>
          <p className="mt-1 text-xs text-slate-500">Fill in the ___ blanks before sending. You send it yourself.</p>
        </div>

        {problem.counts && <CountsEditor problem={problem} busy={busy || closed} onSave={(counts, reason) => void save({ counts }, reason)} />}
        {problem.money && (
          <MoneyEditor
            key={`${problem.money.status}-${problem.money.confirmedAt}`}
            money={problem.money}
            yourName={yourName}
            busy={busy || closed}
            summary={moneyText(problem)}
            onSave={(money, reason) => void save({ money }, reason)}
          />
        )}

        <div>
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Notes and contact attempts ({problem.notes.length})</h3>
          {problem.notes.length > 0 && (
            <ol className="mb-2 flex flex-col gap-1.5">
              {problem.notes.map((n) => (
                <li key={n.id} className="rounded-lg border border-slate-200 p-2 dark:border-slate-800">
                  <p className="text-xs text-slate-500">
                    {when(n.at)} · {n.by}
                  </p>
                  <p>{n.text}</p>
                </li>
              ))}
            </ol>
          )}
          {!closed && (
            <div className="flex gap-2">
              <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. 2:10 PM called receiver, no answer" className={fieldClass} />
              <button
                type="button"
                disabled={busy || !note.trim()}
                onClick={() =>
                  void save({ notes: [...problem.notes, { id: crypto.randomUUID(), at: new Date().toISOString(), by: yourName.trim(), text: note.trim() }] }, 'Note added').then((ok) => ok && setNote(''))
                }
                className="rounded-lg border border-slate-300 px-3 py-2 font-semibold disabled:opacity-50 dark:border-slate-700"
              >
                Add
              </button>
            </div>
          )}
        </div>

        <div className="border-t border-slate-200 pt-3 dark:border-slate-800">
          {closed ? (
            <div className="flex flex-col gap-2">
              <p>
                <b>Closed</b> {problem.closedAt && when(problem.closedAt)} by {problem.closedBy}: {problem.closeReason}
              </p>
              <div className="flex gap-2">
                <input value={closeReason} onChange={(e) => setCloseReason(e.target.value)} placeholder="Why reopen?" className={fieldClass} />
                <button
                  type="button"
                  disabled={busy || !closeReason.trim()}
                  onClick={() => void save({ status: 'open', closedAt: null, closedBy: '' }, `Problem reopened: ${closeReason.trim()}`).then((ok) => ok && setCloseReason(''))}
                  className="rounded-lg border border-slate-300 px-3 py-2 font-semibold disabled:opacity-50 dark:border-slate-700"
                >
                  Reopen
                </button>
              </div>
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              <label>
                <span className={labelClass}>How was it resolved?</span>
                <input value={closeReason} onChange={(e) => setCloseReason(e.target.value)} placeholder="e.g. Tire replaced, delivered 3 h late, broker informed" className={fieldClass} />
              </label>
              {closeReason.trim() && blockers.length > 0 && (
                <ul className="list-disc pl-5 text-xs text-amber-700 dark:text-amber-300">
                  {blockers.map((b) => (
                    <li key={b}>{b}</li>
                  ))}
                </ul>
              )}
              <button
                type="button"
                disabled={busy || blockers.length > 0}
                onClick={() => void save({ status: 'closed', closeReason: closeReason.trim(), closedAt: new Date().toISOString(), closedBy: yourName.trim() }, `Problem closed: ${closeReason.trim()}`)}
                className="self-start rounded-lg bg-emerald-600 px-4 py-2 font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                Close problem
              </button>
            </div>
          )}
        </div>
        {error && <p role="alert" className="text-xs text-red-700 dark:text-red-400">{error}</p>}
      </div>
    </SectionCard>
  );
}

function CountsEditor({ problem, busy, onSave }: { problem: Problem; busy: boolean; onSave: (c: NonNullable<ProblemFields['counts']>, reason: string) => void }) {
  const c = problem.counts!;
  const [expected, setExpected] = useState(c.expected?.toString() ?? '');
  const [actual, setActual] = useState(c.actual?.toString() ?? '');
  const [unit, setUnit] = useState(c.unit);
  const n = (v: string) => (v.trim() === '' || !Number.isFinite(Number(v)) ? null : Number(v));
  const e = n(expected);
  const a = n(actual);
  return (
    <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
      <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Count: BOL vs. actual</h3>
      <div className="grid gap-2 sm:grid-cols-4">
        <label>
          <span className={labelClass}>BOL says</span>
          <input value={expected} onChange={(x) => setExpected(x.target.value)} inputMode="numeric" className={fieldClass} />
        </label>
        <label>
          <span className={labelClass}>Actually counted</span>
          <input value={actual} onChange={(x) => setActual(x.target.value)} inputMode="numeric" className={fieldClass} />
        </label>
        <label>
          <span className={labelClass}>Unit</span>
          <input value={unit} onChange={(x) => setUnit(x.target.value)} className={fieldClass} />
        </label>
        <button
          type="button"
          disabled={busy}
          onClick={() => onSave({ expected: e, actual: a, unit: unit.trim() || 'pieces' }, `Counts: BOL ${e ?? '?'}, actual ${a ?? '?'} ${unit}`)}
          className="self-end rounded-lg border border-slate-300 px-3 py-2 font-semibold disabled:opacity-50 dark:border-slate-700"
        >
          Save counts
        </button>
      </div>
      {e !== null && a !== null && (
        <p className={`mt-2 font-semibold ${e === a ? 'text-emerald-700' : 'text-red-700 dark:text-red-400'}`}>
          {e === a ? 'Counts match.' : `${Math.abs(e - a)} ${unit} ${a < e ? 'missing (shortage)' : 'extra (overage)'}. Write it on the POD before signing.`}
        </p>
      )}
    </div>
  );
}
