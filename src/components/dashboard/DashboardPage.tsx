'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import {
  CalendarClock, CheckCircle2, CircleDollarSign, Clock, FileClock, FileSearch, FileX2, Gauge, Handshake, Package, PhoneCall, PhoneMissed,
  Receipt, ReceiptText, TriangleAlert, Wallet, type LucideIcon,
} from 'lucide-react';
import { RoadLine } from '@/components/loads/TrackDriver';
import { SESSION_ICONS } from '@/components/loads/visuals';
import { useNow } from '@/components/ui/useNow';
import { fetchRecords } from '@/lib/api';
import { formatCurrency } from '@/lib/calculations';
import { todayLocal } from '@/lib/carrierReadiness';
import { buildDashboard, type DashItem, realStage } from '@/lib/dashboard';
import { withLoadDefaults } from '@/lib/loads';
import { SESSIONS, spaceOf, type SessionId } from '@/lib/mainSteps';
import { lastUpdate } from '@/lib/tracking';
import type { Broker } from '@/types/broker';
import type { CallRecord } from '@/types/call';
import type { Carrier } from '@/types/carrier';
import type { DocumentRecord } from '@/types/document';
import type { Driver } from '@/types/fleet';
import type { Invoice } from '@/types/invoice';
import type { LoadRecord, LoadStage } from '@/types/loadRecord';
import type { Problem } from '@/types/problem';

type Data = Parameters<typeof buildDashboard>[0];

const ON_THE_ROAD: LoadStage[] = ['going_to_pickup', 'loaded', 'in_transit'];

function Todo({ title, icon: Icon, items }: { title: string; icon: LucideIcon; items: DashItem[] }) {
  const urgent = items.some((i) => i.urgent);
  return (
    <section className={`rounded-xl border bg-white p-4 dark:bg-slate-900 ${urgent ? 'border-red-300 dark:border-red-900' : 'border-slate-200 dark:border-slate-800'}`}>
      <h3 className="mb-2 flex items-center gap-3 font-bold">
        <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${urgent ? 'bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-300' : 'bg-amber-50 text-amber-800 dark:bg-amber-950 dark:text-amber-300'}`}><Icon className="h-5 w-5" aria-hidden="true" /></span>
        <span className="flex-1">{title}</span>
        <span className={`text-2xl tabular-nums ${urgent ? 'text-red-700 dark:text-red-400' : ''}`}>{items.length}</span>
      </h3>
      <ul className="flex flex-col text-sm">
        {items.slice(0, 5).map((i) => (
          <li key={i.id}>
            <Link href={i.href} className="flex min-h-[44px] flex-col justify-center rounded-lg px-2 py-1.5 hover:bg-slate-50 dark:hover:bg-slate-800">
              <span className="font-semibold">{i.title}</span>
              <span className="text-slate-600 dark:text-slate-400">{i.detail}</span>
            </Link>
          </li>
        ))}
        {items.length > 5 && <li className="px-2 py-1 text-slate-500">+{items.length - 5} more</li>}
      </ul>
    </section>
  );
}

function Stat({ label, value, icon: Icon, about }: { label: string; value: string; icon: LucideIcon; about: string }) {
  return (
    <div title={about} className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
      <Icon className="h-6 w-6 shrink-0 text-slate-400" aria-hidden="true" />
      <div>
        <p className="text-xl font-bold tabular-nums">{value}</p>
        <p className="text-sm text-slate-500 dark:text-slate-400">{label}</p>
      </div>
    </div>
  );
}

export function DashboardPage() {
  const now = useNow();
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const load = () =>
      Promise.all([
        fetchRecords<LoadRecord>('loads'),
        fetchRecords<Problem>('problems'),
        fetchRecords<Invoice>('invoices'),
        fetchRecords<DocumentRecord>('documents'),
        fetchRecords<Carrier>('carriers'),
        fetchRecords<Driver>('drivers'),
        fetchRecords<CallRecord>('calls'),
        fetchRecords<Broker>('brokers'),
      ])
        .then(([loads, problems, invoices, documents, carriers, drivers, calls, brokers]) => setData({ loads: loads.map((l) => withLoadDefaults(l)), problems, invoices, documents, carriers, drivers, calls, brokers }))
        .catch((e) => setError(e instanceof Error ? e.message : 'Could not load'));
    void load();
    const t = setInterval(load, 60_000); // refresh every minute
    return () => clearInterval(t);
  }, []);

  if (error) return <main className="flex-1 p-6 text-sm text-red-700">Could not load the dashboard: {error}</main>;
  if (!data || !now) return <main className="flex-1 p-6 text-sm text-slate-500">Loading today’s work…</main>;
  const d = buildDashboard(data, now, todayLocal());
  const spaceNow = (l: LoadRecord) => spaceOf(l, data.documents.filter((x) => x.ownerType === 'load' && x.ownerId === l.id));
  const moving = data.loads.filter((l) => ON_THE_ROAD.includes(realStage(l)) && spaceNow(l) === 'move');

  const inPaid = (i: DashItem) => data.loads.some((l) => l.id === i.id && spaceNow(l) === 'paid');
  // Each section keeps its own work. What belongs to no single section is under "Everything else".
  const lists: { title: string; in: SessionId | null; icon: LucideIcon; items: DashItem[] }[] = [
    { title: 'Late steps', in: null, icon: Clock, items: d.lateTasks },
    { title: 'Open problems', in: null, icon: TriangleAlert, items: d.openProblems },
    { title: 'Check calls due', in: 'move', icon: PhoneMissed, items: d.noUpdate },
    { title: 'Pickups in 12 hours', in: 'move', icon: CalendarClock, items: [...d.pickups.within2, ...d.pickups.within4, ...d.pickups.within12] },
    { title: 'Call back', in: 'book', icon: PhoneCall, items: d.callBacks },
    { title: 'Carrier must say yes', in: 'book', icon: Handshake, items: d.waitingCarrierOk },
    { title: 'RCs to check', in: 'move', icon: FileSearch, items: d.rcToCheck },
    { title: 'POD missing', in: 'move', icon: FileX2, items: d.deliveredNoPod.filter((i) => !inPaid(i)) },
    { title: 'POD missing', in: 'paid', icon: FileX2, items: d.deliveredNoPod.filter(inPaid) },
    { title: 'Invoices to send', in: 'paid', icon: ReceiptText, items: d.invoicesNotSent },
    { title: 'Payments overdue', in: 'paid', icon: Receipt, items: d.invoicesOverdue },
    { title: 'Papers expiring', in: null, icon: FileClock, items: d.expiring },
  ];
  const todo = (space: SessionId | null) => lists.filter((l) => l.in === space && l.items.length).sort((a, b) => Number(b.items.some((i) => i.urgent)) - Number(a.items.some((i) => i.urgent)));
  const rest = todo(null);

  return (
    <main className="mx-auto flex w-full max-w-[1400px] flex-1 flex-col gap-6 px-4 py-6 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Today</h1>
        <div className="flex flex-wrap gap-2">
          <Link href="/call-desk" className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:hover:bg-slate-800"><PhoneCall className="h-4 w-4" aria-hidden="true" /> Start a call</Link>
          <Link href="/loads/new" className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-blue-600 px-4 text-sm font-semibold text-white hover:bg-blue-700"><Package className="h-4 w-4" aria-hidden="true" /> Add a load</Link>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-3 lg:items-start">
        {SESSIONS.map((x) => {
          const Icon = SESSION_ICONS[x.id];
          const n = data.loads.filter((l) => spaceNow(l) === x.id).length;
          const mine = todo(x.id);
          return (
            <section key={x.id} aria-label={x.list} className="flex flex-col gap-3 rounded-xl bg-slate-100 p-3 dark:bg-slate-800/50">
              <Link href={`/loads/${x.id}`} className="flex items-center gap-4 rounded-lg bg-white p-4 hover:text-blue-700 dark:bg-slate-900 dark:hover:text-blue-300">
                <span className={`flex h-14 w-14 shrink-0 items-center justify-center rounded-xl ${n ? 'bg-blue-600 text-white' : 'bg-slate-200 text-slate-500 dark:bg-slate-700 dark:text-slate-400'}`}><Icon className="h-7 w-7" aria-hidden="true" /></span>
                <span className="flex-1 text-lg font-bold">{x.list}</span>
                <span className="text-3xl font-bold tabular-nums">{n}</span>
              </Link>
              {mine.map((l) => <Todo key={l.title} title={l.title} icon={l.icon} items={l.items} />)}
              {mine.length === 0 && <p className="flex items-center gap-2 px-2 pb-1 text-sm text-slate-600 dark:text-slate-300"><CheckCircle2 className="h-4 w-4 text-emerald-600" aria-hidden="true" /> Nothing waiting</p>}
            </section>
          );
        })}
      </div>

      {moving.length > 0 && (
        <section aria-label="Trucks on the road">
          <h2 className="mb-2 text-sm font-semibold text-slate-600 dark:text-slate-400">Trucks on the road</h2>
          <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {moving.map((l) => {
              const u = lastUpdate(l);
              return (
                <li key={l.id}>
                  <Link href={`/loads/${l.id}`} className="flex flex-col gap-2 rounded-xl border border-slate-200 bg-white p-4 hover:border-blue-400 dark:border-slate-800 dark:bg-slate-900">
                    <span className="flex justify-between gap-3 text-sm"><strong>{l.brokerLoadNumber || 'No number'}</strong><span className="text-slate-600 dark:text-slate-400">{u?.location || 'No place yet'}</span></span>
                    <RoadLine load={l} compact />
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {rest.length > 0 && (
        <section aria-label="Everything else" className="flex flex-col gap-3">
          <h2 className="text-sm font-semibold text-slate-600 dark:text-slate-400">Everything else</h2>
          <div className="grid gap-3 md:grid-cols-2 md:items-start xl:grid-cols-3">{rest.map((l) => <Todo key={l.title} title={l.title} icon={l.icon} items={l.items} />)}</div>
        </section>
      )}

      <section aria-label="This week" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Loads this week" icon={Package} value={String(d.numbers.loadsThisWeek)} about="Booked or later, by pickup date, Monday to Sunday" />
        <Stat label="Revenue this week" icon={CircleDollarSign} value={formatCurrency(d.numbers.grossRevenue)} about="Invoice total, or the broker rate if not invoiced yet" />
        <Stat label="Average per mile" icon={Gauge} value={d.numbers.avgRatePerMile === null ? 'Unknown' : `$${d.numbers.avgRatePerMile.toFixed(2)}`} about={d.numbers.milesCounted ? `Over ${d.numbers.milesCounted.toLocaleString('en-US')} loaded miles` : 'No loaded miles entered this week'} />
        <Stat label="Owed to you" icon={Wallet} value={formatCurrency(d.numbers.owed)} about="On sent invoices" />
      </section>
    </main>
  );
}
