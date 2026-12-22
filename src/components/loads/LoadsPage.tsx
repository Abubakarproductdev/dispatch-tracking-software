'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, Handshake, PackageSearch, Plus, Search, Truck } from 'lucide-react';
import { PageHeader, StatusPill, matchesSearch } from '@/components/records/RecordParts';
import { fetchRecords } from '@/lib/api';
import { withBrokerDefaults } from '@/lib/brokers';
import { formatCurrency } from '@/lib/calculations';
import { stageLabel, withLoadDefaults } from '@/lib/loads';
import { isExceptionStage, stopTimeText } from '@/lib/loadStages';
import { getCarrierReadiness, readinessSummary, withCarrierDefaults } from '@/lib/carrierReadiness';
import { INVOICE_STATE_LABELS, invoiceState } from '@/lib/invoices';
import { getWorkflow } from '@/lib/loadWorkflow';
import { MAIN_STEPS, SESSIONS, currentStep, getMainSteps, pageOf, sessionOf, spaceOf, type LoadSpace, type SessionId } from '@/lib/mainSteps';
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

const SPACE_LABELS: Record<LoadSpace, string> = { book: 'Book', move: 'Move', paid: 'Get paid', closed: 'Finished', not_booked: 'Not booked' };
const SPACE_ORDER: LoadSpace[] = ['book', 'move', 'paid', 'closed', 'not_booked'];
const EMPTY: Record<SessionId, string> = { book: 'No loads to book', move: 'No loads on the move', paid: 'No loads waiting for money' };

export function stageTone(stage: LoadStage): 'green' | 'amber' | 'red' | 'slate' {
  if (stage === 'problem' || stage === 'carrier_rejected' || stage === 'tonu') return 'red';
  if (stage === 'cancelled') return 'slate';
  if (stage === 'paid') return 'green';
  return 'amber';
}

/** With `space`: only the loads of that section and only its steps. Without: the full list, to find any load. */
export function LoadsPage({ space }: { space?: SessionId }) {
  const [loads, setLoads] = useState<LoadRecord[] | null>(null);
  const [brokers, setBrokers] = useState<Broker[]>([]);
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [other, setOther] = useState<{ carriers: Carrier[]; docs: DocumentRecord[]; invoices: Invoice[]; problems: Problem[] }>({ carriers: [], docs: [], invoices: [], problems: [] });
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<string>('all');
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
        const steps = getMainSteps(x, getWorkflow(x));
        const at = spaceOf(load, x.docs);
        const own = steps.filter((q) => SESSIONS.find((g) => g.id === (space ?? pageOf(at)))!.steps.includes(q.id));
        return {
          load,
          at,
          own,
          current: own.find((q) => q.id === currentStep(own)) ?? null,
          invoiceText: invoice ? `${invoice.invoiceNumber || 'Invoice'}: ${INVOICE_STATE_LABELS[invoiceState(invoice)]}` : 'No invoice yet',
          driverName: driver?.name ?? '',
          pickupText: pickup?.date ? stopTimeText(pickup) : 'No pickup date',
        };
      }).filter((q) => !space || q.at === space),
    [loads, brokers, drivers, other, now, space]
  );

  // In a section you filter by the step a load is at, in the full list by the section it is in.
  const keyOf = (q: (typeof rows)[number]): string => (space ? (q.current?.id ?? 'done') : q.at);
  const chips: { id: string; label: string }[] = space
    ? [...MAIN_STEPS.filter((x) => sessionOf(x.id) === space).map((x) => ({ id: x.id as string, label: x.title })), { id: 'done', label: 'All steps done' }]
    : SPACE_ORDER.map((id) => ({ id, label: SPACE_LABELS[id] }));
  const shown = rows.filter((q) => (filter === 'all' || keyOf(q) === filter) && matchesSearch(search, [q.load.brokerLoadNumber, q.load.brokerName, q.load.carrierName, q.load.truckLabel, q.driverName, ...q.load.call.stops.map((x) => `${x.city} ${x.state} ${x.zip}`)]));

  const chip = (id: string, label: string) => {
    const n = id === 'all' ? rows.length : rows.filter((q) => keyOf(q) === id).length;
    if (n === 0 && id !== 'all' && filter !== id) return null;
    return (
      <button
        key={id}
        type="button"
        onClick={() => setFilter(id)}
        aria-pressed={filter === id}
        className={`min-h-[36px] rounded-full border px-3 text-sm font-semibold ${
          filter === id
            ? 'border-blue-700 bg-blue-700 text-white'
            : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800'
        }`}
      >
        {label} <span className="tabular-nums opacity-80">{n}</span>
      </button>
    );
  };
  const session = SESSIONS.find((x) => x.id === space);

  return (
    <main className="mx-auto flex w-full max-w-[1400px] flex-1 flex-col px-4 py-6 sm:px-6">
      <PageHeader
        title={session?.list ?? 'All loads'}
        action={space === 'move' || space === 'paid' ? undefined :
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
          <div className="flex flex-wrap gap-2" role="group" aria-label={space ? 'Filter by step' : 'Filter by section'}>
            {chip('all', 'All')}
            {chips.map((x) => chip(x.id, x.label))}
          </div>
        </div>

        {error ? (
          <p role="alert" className="p-6 text-sm text-red-700 dark:text-red-400">{error}</p>
        ) : loads === null ? (
          <p className="p-6 text-sm text-slate-500">Loading loads…</p>
        ) : rows.length === 0 ? (
          <div className="flex flex-col items-center gap-2 p-10 text-center">
            <PackageSearch className="h-8 w-8 text-slate-400" aria-hidden="true" />
            <p className="font-semibold">{space ? EMPTY[space] : 'No loads yet'}</p>
            {space === 'move' || space === 'paid'
              ? <Link href="/loads" className="font-semibold text-blue-700 hover:underline dark:text-blue-300">See all loads</Link>
              : <Link href="/loads/new" className="font-semibold text-blue-700 hover:underline dark:text-blue-300">Add a load</Link>}
          </div>
        ) : shown.length === 0 ? (
          <div className="flex flex-col items-start gap-2 p-6 text-sm text-slate-500">
            <p>No loads match this search and filter.</p>
            <button type="button" className="font-semibold text-blue-700 hover:underline dark:text-blue-300" onClick={() => { setSearch(''); setFilter('all'); }}>
              Show all loads
            </button>
          </div>
        ) : (
          <ul className="divide-y divide-slate-200 dark:divide-slate-800">
            {shown.map(({ load, at, own, current, driverName, pickupText, invoiceText }) => {
              const late = own.reduce((n, x) => n + x.late, 0);
              const page = space ?? pageOf(at);
              const over = at === 'closed' || at === 'not_booked';
              const pickup = load.call.stops.find((x) => x.type === 'pickup');
              const drop = [...load.call.stops].reverse().find((x) => x.type === 'delivery');
              const city = (x: typeof pickup) => [x?.city, x?.state].filter((v) => v?.trim()).join(', ') || '?';
              const money = load.call.rate.brokerBaseRate === null ? 'No rate' : formatCurrency(load.call.rate.brokerBaseRate);
              const lane = <span className="flex flex-wrap items-center gap-x-2 font-semibold">{city(pickup)} <ArrowRight className="h-4 w-4 text-slate-400" aria-label="to" /> {city(drop)}</span>;
              return (
                <li key={load.id}>
                  <Link href={`/loads/${page}/${load.id}`} className="grid gap-x-8 gap-y-4 p-4 hover:bg-slate-50 md:grid-cols-2 md:items-center xl:grid-cols-[minmax(180px,1fr)_minmax(220px,1.2fr)_minmax(200px,1fr)] dark:hover:bg-slate-800/50">
                    <div className="flex min-w-0 flex-col gap-1.5">
                      <span className="flex flex-wrap items-center gap-2">
                        <span className="text-lg font-bold">{load.brokerLoadNumber || 'No number yet'}</span>
                        {isExceptionStage(load.stage) ? <StatusPill tone={stageTone(load.stage)}>{stageLabel(load.stage)}</StatusPill> : !space && <StatusPill tone={at === 'closed' ? 'green' : 'slate'}>{SPACE_LABELS[at]}</StatusPill>}
                      </span>
                      <span className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate-600 dark:text-slate-300">
                        <span className="inline-flex items-center gap-1.5"><Handshake className="h-4 w-4 text-slate-400" aria-hidden="true" />{load.brokerName || 'No broker'}</span>
                        {space !== 'book' && <span className="inline-flex items-center gap-1.5"><Truck className="h-4 w-4 text-slate-400" aria-hidden="true" />{[load.carrierName, space === 'paid' ? '' : driverName].filter(Boolean).join(', ') || 'No truck'}</span>}
                      </span>
                    </div>
                    {space === 'move' ? (
                      <div>
                        <RoadLine load={load} compact />
                        <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-300">Pickup {pickupText}</p>
                      </div>
                    ) : space === 'paid' ? (
                      <div>
                        <p className="text-xl font-bold tabular-nums">{money}</p>
                        <p className="text-sm text-slate-600 dark:text-slate-300">{invoiceText}</p>
                      </div>
                    ) : (
                      <div>
                        {lane}
                        <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-300"><span className="font-semibold tabular-nums">{money}</span> · {pickupText}</p>
                      </div>
                    )}
                    <div className="flex min-w-0 flex-col gap-1.5 md:col-span-2 xl:col-span-1">
                      {over ? <span className="text-sm text-slate-600 dark:text-slate-300">{at === 'closed' ? 'Closed' : load.plan?.decision?.reason || 'Not booked'}</span> : (
                        <>
                          <span className="font-semibold">{late > 0 && <span className="text-red-700 dark:text-red-400">{late} late · </span>}{current ? current.title : 'All steps done'}</span>
                          <span className="flex gap-1" aria-hidden="true">{own.map((x) => <span key={x.id} title={`${x.title}: ${STATE_LOOK[x.state].word}`} className={`h-2 flex-1 rounded-sm ${x.state === 'done' ? 'bg-emerald-500' : x.state === 'late' ? 'bg-red-600' : x.state === 'doing' ? 'bg-blue-400' : 'bg-slate-200 dark:bg-slate-700'}`} />)}</span>
                          <span className="text-sm text-slate-600 dark:text-slate-300">{own.filter((x) => x.state === 'done').length} of {own.length} steps</span>
                        </>
                      )}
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
