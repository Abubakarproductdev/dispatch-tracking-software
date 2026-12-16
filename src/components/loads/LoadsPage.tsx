'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { PackageSearch, Plus, Search } from 'lucide-react';
import { PageHeader, StatusPill, matchesSearch } from '@/components/records/RecordParts';
import { fetchRecords } from '@/lib/api';
import { withBrokerDefaults } from '@/lib/brokers';
import { formatCurrency } from '@/lib/calculations';
import { EXCEPTION_STAGES, LOAD_STAGES, routeSummary, stageLabel, withLoadDefaults } from '@/lib/loads';
import { getNextAction, isExceptionStage, stopTimeText } from '@/lib/loadStages';
import { getCarrierReadiness, readinessSummary, withCarrierDefaults } from '@/lib/carrierReadiness';
import { invoiceState } from '@/lib/invoices';
import { WORKFLOW, stepOfStage } from '@/lib/loadWorkflow';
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
        const next = getNextAction({
          load,
          broker: broker ? withBrokerDefaults(broker) : null,
          carrier: ready ? { status: ready.status, summary: readinessSummary(ready) } : null,
          otherLoads: (loads ?? []).filter((l) => l.id !== load.id),
          sheet: !lastSheet ? 'not_sent' : sheet?.acknowledgedVersion === lastSheet.version ? 'acknowledged' : 'sent',
          docs: other.docs.filter((d) => d.ownerType === 'load' && d.ownerId === load.id),
          invoice: invoice ? { state: invoiceState(invoice), dueDate: invoice.dueDate } : null,
          blockingProblems: blockingProblems(other.problems.filter((p) => p.loadId === load.id)),
          freightProblemResolved: other.problems.some((p) => p.loadId === load.id && p.type === 'weight_differs' && p.status === 'closed'),
        });
        const step = stepOfStage(load);
        return {
          load,
          driverName: driver?.name ?? '',
          pickupText: pickup ? stopTimeText(pickup) : 'Unknown',
          step: isExceptionStage(load.stage) || load.stage === 'paid' ? '' : `Step ${step.id} of ${WORKFLOW.length}: ${step.title}`,
          nextText: next.missing[0] ? `${next.missing[0].isProblem ? 'Sort out' : 'To do'}: ${next.missing[0].label}` : (next.canMoveTo ? 'This step is done. Open it to go on.' : next.text),
          more: next.missing.length - 1,
        };
      }),
    [loads, brokers, drivers, other]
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
        description="Every load, and what to do next."
        action={
          <Link href="/loads/new" className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-blue-700 px-4 text-sm font-semibold text-white hover:bg-blue-800">
            <Plus className="h-4 w-4" aria-hidden="true" /> New load booked on phone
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
            <p className="text-sm text-slate-500 dark:text-slate-400">Press <strong>New load booked on phone</strong>. The app then shows you every step, up to the payment.</p>
          </div>
        ) : shown.length === 0 ? (
          <div className="flex flex-col items-start gap-2 p-6 text-sm text-slate-500">
            <p>No loads match this search and stage filter.</p>
            <button type="button" className="font-semibold text-blue-700 hover:underline dark:text-blue-300" onClick={() => { setSearch(''); setFilter('all'); }}>
              Show all loads
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[980px] text-left text-sm">
              <thead className="text-xs uppercase tracking-wide text-slate-500 dark:text-slate-400">
                <tr className="border-b border-slate-200 dark:border-slate-800">
                  <th className="px-4 py-2 font-semibold">Load #</th>
                  <th className="px-4 py-2 font-semibold">Stage</th>
                  <th className="px-4 py-2 font-semibold">Next action</th>
                  <th className="px-4 py-2 font-semibold">Broker</th>
                  <th className="px-4 py-2 font-semibold">Carrier / truck / driver</th>
                  <th className="px-4 py-2 font-semibold">Route & pickup</th>
                  <th className="px-4 py-2 text-right font-semibold">Rate</th>
                </tr>
              </thead>
              <tbody>
                {shown.map(({ load, driverName, pickupText, step, nextText, more }) => (
                  <tr key={load.id} className="border-b border-slate-100 align-top last:border-0 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/50">
                    <td className="px-4 py-3">
                      <Link href={`/loads/${load.id}`} className="font-semibold text-blue-700 hover:underline dark:text-blue-300">
                        {load.brokerLoadNumber || 'No load # yet'}
                      </Link>
                    </td>
                    <td className="px-4 py-3"><StatusPill tone={stageTone(load.stage)}>{stageLabel(load.stage)}</StatusPill></td>
                    <td className="max-w-[280px] px-4 py-3 text-slate-700 dark:text-slate-300">
                      {step && <span className="block font-semibold">{step}</span>}
                      {nextText}
                      {more > 0 && <span className="block text-xs text-slate-500">+{more} more to do</span>}
                    </td>
                    <td className="px-4 py-3">{load.brokerName || 'Unknown'}</td>
                    <td className="px-4 py-3">
                      {load.carrierName || 'Not linked'}
                      <span className="block text-xs text-slate-500 dark:text-slate-400">
                        {[load.truckLabel, driverName || 'no driver yet'].filter(Boolean).join(' · ')}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      {routeSummary(load.call)}
                      <span className="block text-xs text-slate-500 dark:text-slate-400">Pickup: {pickupText}</span>
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">{formatCurrency(load.call.rate.brokerBaseRate)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </main>
  );
}
