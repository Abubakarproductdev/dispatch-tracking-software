'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { Handshake, PackageSearch, Plus, Search, Truck } from 'lucide-react';
import { PageHeader, StatusPill, matchesSearch } from '@/components/records/RecordParts';
import { fetchRecords } from '@/lib/api';
import { withBrokerDefaults } from '@/lib/brokers';
import { formatCurrency } from '@/lib/calculations';
import { EXCEPTION_STAGES, LOAD_STAGES, stageLabel, withLoadDefaults } from '@/lib/loads';
import { isExceptionStage, stopTimeText } from '@/lib/loadStages';
import { getCarrierReadiness, readinessSummary, withCarrierDefaults } from '@/lib/carrierReadiness';
import { invoiceState } from '@/lib/invoices';
import { getWorkflow } from '@/lib/loadWorkflow';
import { SESSIONS, currentStep, getMainSteps } from '@/lib/mainSteps';
import { useNow } from '@/components/ui/useNow';
import { RoadLine } from './TrackDriver';
import { STATE_LOOK } from './visuals';
import { blockingProblems } from '@/lib/problems';
import type { Broker } from '@/types/broker';
import type { Carrier } from '@/types/carrier';
import type { DocumentRecord } from '@/types/document';
import type { Invoice } from '@/types/invoice';
import type { Problem } from '@/types/problem';
import type { Driver } from '@/types/fleet';
import type { LoadRecord, LoadStage } from '@/types/loadRecord';

type StageFilter = 'active' | 'all' | LoadStage;

export function stageTone(stage: LoadStage): 'green' | 'amber' | 'red' | 'slate' {
  if (stage === 'problem' || stage === 'carrier_rejected' || stage === 'tonu') return 'red';
  if (stage === 'cancelled') return 'slate';
  if (stage === 'paid') return 'green';
  return 'amber';
}

export function LoadsPage() {
  const [loads, setLoads] = useState<LoadRecord[] | null>(null);
  const [brokers, setBrokers] = useState<Broker[]>([]);
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [other, setOther] = useState<{ carriers: Carrier[]; docs: DocumentRecord[]; invoices: Invoice[]; problems: Problem[] }>({ carriers: [], docs: [], invoices: [], problems: [] });
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<StageFilter>('active');
  const now = useNow();

  useEffect(() => {
    Promise.all([fetchRecords<LoadRecord>('loads'), fetchRecords<Broker>('brokers'), fetchRecords<Driver>('drivers'), fetchRecords<Carrier>('carriers'), fetchRecords<DocumentRecord>('documents'), fetchRecords<Invoice>('invoices'), fetchRecords<Problem>('problems')])
      .then(([l, b, d, c, docs, inv, probs]) => {
        setLoads(l.map((x) => withLoadDefaults(x)).sort((a, b2) => b2.createdAt.localeCompare(a.createdAt)));
        setBrokers(b);
        setDrivers(d);
        setOther({ carriers: c, docs, invoices: inv, problems: probs });
      })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : 'Could not load the list.'));
  }, []);

  const rows = useMemo(
    () =>
      (loads ?? []).map((load) => {
        const broker = brokers.find((b) => b.id === load.brokerId);
        const driver = drivers.find((d) => d.id === load.driverId);
        const pickup = load.call.stops.find((s) => s.type === 'pickup');
        const carrier = other.carriers.find((c) => c.id === load.carrierId);
        const ready = carrier ? getCarrierReadiness(withCarrierDefaults(carrier)) : null;
        const invoice = other.invoices.find((i) => i.loadId === load.id);
        const sheet = load.driverSheet;
        const lastSheet = sheet?.versions.at(-1);
        const x = {
          load,
          now,
          broker: broker ? withBrokerDefaults(broker) : null,
          carrier: ready ? { status: ready.status, summary: readinessSummary(ready) } : null,
          otherLoads: (loads ?? []).filter((l) => l.id !== load.id),
          sheet: !lastSheet ? ('not_sent' as const) : sheet?.acknowledgedVersion === lastSheet.version ? ('acknowledged' as const) : ('sent' as const),
          docs: other.docs.filter((d) => d.ownerType === 'load' && d.ownerId === load.id),
          invoice: invoice ? { state: invoiceState(invoice), dueDate: invoice.dueDate } : null,
          payTo: carrier?.usesFactoring === 'yes' ? ('factoring' as const) : carrier?.usesFactoring === 'no' ? ('direct' as const) : null,
          blockingProblems: blockingProblems(other.problems.filter((p) => p.loadId === load.id)),
          freightProblemResolved: other.problems.some((p) => p.loadId === load.id && p.type === 'weight_differs' && p.status === 'closed'),
        };
        return {
          load,
          driverName: driver?.name ?? '',
          pickupText: pickup?.date ? stopTimeText(pickup) : 'No pickup date',
          steps: getMainSteps(x, getWorkflow(x)),
        };
      }),
    [loads, brokers, drivers, other, now]
  );

  const counts = useMemo(() => {
    const c: Record<string, number> = { all: rows.length, active: 0 };
    for (const r of rows) {
      c[r.load.stage] = (c[r.load.stage] ?? 0) + 1;
      if (r.load.stage !== 'paid' && (!isExceptionStage(r.load.stage) || r.load.stage === 'problem')) c.active += 1;
    }
    return c;
  }, [rows]);

  const shown = rows.filter(({ load, driverName }) => {
    const stageOk =
      filter === 'all' ||
      (filter === 'active' ? load.stage !== 'paid' && (!isExceptionStage(load.stage) || load.stage === 'problem') : load.stage === filter);
    return (
      stageOk &&
      matchesSearch(search, [load.brokerLoadNumber, load.brokerName, load.carrierName, load.truckLabel, driverName, ...load.call.stops.map((s) => `${s.city} ${s.state} ${s.zip}`)])
    );
  });

  const chip = (id: StageFilter, label: string) => {
    const n = counts[id] ?? 0;
    if (n === 0 && id !== 'active' && id !== 'all' && filter !== id) return null;
    return (
      <button
        key={id}
        type="button"
        onClick={() => setFilter(id)}
        aria-pressed={filter === id}
        className={`rounded-full border px-3 py-1 text-xs font-semibold ${
          filter === id
            ? 'border-blue-700 bg-blue-700 text-white'
            : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800'
        }`}
      >
        {label} <span className="tabular-nums opacity-80">{n}</span>
      </button>
    );
  };

  return (
    <main className="mx-auto flex w-full max-w-[1400px] flex-1 flex-col px-4 py-6 sm:px-6">
      <PageHeader
        title="Loads"
        action={
          <Link href="/loads/new" className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-blue-700 px-4 text-sm font-semibold text-white hover:bg-blue-800">
            <Plus className="h-4 w-4" aria-hidden="true" /> Add a load
          </Link>
        }
      />

      <div className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col gap-3 border-b border-slate-200 p-3 dark:border-slate-800">
          <label className="relative block max-w-md">
            <span className="sr-only">Search loads</span>
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Load #, broker, carrier, driver, city"
              className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </label>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Filter by stage">
            {chip('active', 'Active')}
            {chip('all', 'All')}
            {LOAD_STAGES.map((s) => chip(s.id, s.label))}
            {EXCEPTION_STAGES.map((s) => chip(s.id, s.label))}
          </div>
        </div>

        {error ? (
          <p role="alert" className="p-6 text-sm text-red-700 dark:text-red-400">{error}</p>
        ) : loads === null ? (
          <p className="p-6 text-sm text-slate-500">Loading loads…</p>
        ) : loads.length === 0 ? (
          <div className="flex flex-col items-center gap-2 p-10 text-center">
            <PackageSearch className="h-8 w-8 text-slate-400" aria-hidden="true" />
            <p className="font-semibold">No loads yet</p>
            <Link href="/loads/new" className="font-semibold text-blue-700 hover:underline dark:text-blue-300">Add your first load</Link>
          </div>
        ) : shown.length === 0 ? (
          <div className="flex flex-col items-start gap-2 p-6 text-sm text-slate-500">
            <p>No loads match this search and stage filter.</p>
            <button type="button" className="font-semibold text-blue-700 hover:underline dark:text-blue-300" onClick={() => { setSearch(''); setFilter('all'); }}>
              Show all loads
            </button>
          </div>
        ) : (
          <ul className="divide-y divide-slate-200 dark:divide-slate-800">
            {shown.map(({ load, driverName, pickupText, steps }) => {
              const late = steps.reduce((n, x) => n + x.late, 0);
              const current = steps.find((x) => x.id === currentStep(steps));
              return (
                <li key={load.id}>
                  <Link href={`/loads/${load.id}`} className="grid gap-x-8 gap-y-4 p-4 hover:bg-slate-50 md:grid-cols-2 md:items-center xl:grid-cols-[minmax(180px,1fr)_minmax(220px,1.3fr)_auto] dark:hover:bg-slate-800/50">
                    <div className="flex min-w-0 flex-col gap-1.5">
                      <span className="flex flex-wrap items-center gap-2"><span className="text-lg font-bold">{load.brokerLoadNumber || 'No number yet'}</span><StatusPill tone={stageTone(load.stage)}>{stageLabel(load.stage)}</StatusPill></span>
                      <span className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate-600 dark:text-slate-300">
                        <span className="inline-flex items-center gap-1.5"><Handshake className="h-4 w-4 text-slate-400" aria-hidden="true" />{load.brokerName || 'No broker'}</span>
                        <span className="inline-flex items-center gap-1.5"><Truck className="h-4 w-4 text-slate-400" aria-hidden="true" />{[load.carrierName, driverName].filter(Boolean).join(', ') || 'No truck'}</span>
                        <span className="font-semibold tabular-nums">{formatCurrency(load.call.rate.brokerBaseRate)}</span>
                      </span>
                    </div>
                    <div>
                      <RoadLine load={load} compact />
                      <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{pickupText}</p>
                    </div>
                    <div className="flex min-w-0 flex-col gap-1.5 md:col-span-2 xl:col-span-1 xl:items-end">
                      <span className="grid w-full grid-cols-3 gap-2 xl:w-72">
                        {SESSIONS.map((g) => {
                          const mine = steps.filter((x) => g.steps.includes(x.id));
                          return (
                            <span key={g.id} className="text-xs font-medium text-slate-600 dark:text-slate-300">
                              {g.title}
                              <span className="mt-1 flex gap-0.5" aria-hidden="true">{mine.map((x) => <span key={x.id} title={`${x.title}: ${STATE_LOOK[x.state].word}`} className={`h-2 flex-1 rounded-sm ${x.state === 'done' ? 'bg-emerald-500' : x.state === 'late' ? 'bg-red-600' : x.state === 'doing' ? 'bg-blue-400' : 'bg-slate-200 dark:bg-slate-700'}`} />)}</span>
                            </span>
                          );
                        })}
                      </span>
                      <span className="text-sm text-slate-500 dark:text-slate-400">{late > 0 && <strong className="text-red-700 dark:text-red-400">{late} late · </strong>}{current ? `Now: ${current.title}` : 'All steps done'}</span>
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </main>
  );
}
