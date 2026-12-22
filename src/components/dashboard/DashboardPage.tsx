'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import {
  CalendarClock, CheckCircle2, CircleDollarSign, ClipboardCheck, Clock, FileClock, FileSearch, FileX2, Gauge, Handshake, Package, PackageCheck, PhoneCall, PhoneMissed,
  Receipt, ReceiptText, Truck, TriangleAlert, Wallet, type LucideIcon,
} from 'lucide-react';
import { RoadLine } from '@/components/loads/TrackDriver';
import { useNow } from '@/components/ui/useNow';
import { fetchRecords } from '@/lib/api';
import { formatCurrency } from '@/lib/calculations';
import { todayLocal } from '@/lib/carrierReadiness';
import { buildDashboard, type DashItem } from '@/lib/dashboard';
import { withLoadDefaults } from '@/lib/loads';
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

/** The road a load takes, in four stops. */
const ROAD: { label: string; icon: LucideIcon; stages: LoadStage[] }[] = [
  { label: 'Booking', icon: Handshake, stages: ['found', 'waiting_carrier_ok', 'broker_setup', 'rc_check'] },
  { label: 'Ready to go', icon: ClipboardCheck, stages: ['booked', 'driver_sheet_sent'] },
  { label: 'On the road', icon: Truck, stages: ['going_to_pickup', 'loaded', 'in_transit'] },
  { label: 'Delivered, unpaid', icon: PackageCheck, stages: ['delivered', 'invoiced'] },
];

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
  const stageOf = (l: LoadRecord) => (l.stage === 'problem' ? (l.stageBeforeException ?? 'found') : l.stage);
  const moving = data.loads.filter((l) => ROAD[2].stages.includes(stageOf(l)));

  const lists: { title: string; clear: string; icon: LucideIcon; items: DashItem[] }[] = [
    { title: 'Late steps', clear: 'Late steps', icon: Clock, items: d.lateTasks },
    { title: 'Open problems', clear: 'Problems', icon: TriangleAlert, items: d.openProblems },
    { title: 'Check calls due', clear: 'Check calls', icon: PhoneMissed, items: d.noUpdate },
    { title: 'Pickups in 12 hours', clear: 'Pickups', icon: CalendarClock, items: [...d.pickups.within2, ...d.pickups.within4, ...d.pickups.within12] },
    { title: 'Call back', clear: 'Call-backs', icon: PhoneCall, items: d.callBacks },
    { title: 'Carrier must say yes', clear: 'Carrier answers', icon: Handshake, items: d.waitingCarrierOk },
    { title: 'RCs to check', clear: 'RCs', icon: FileSearch, items: d.rcToCheck },
    { title: 'POD missing', clear: 'PODs', icon: FileX2, items: d.deliveredNoPod },
    { title: 'Invoices to send', clear: 'Invoices', icon: ReceiptText, items: d.invoicesNotSent },
    { title: 'Payments overdue', clear: 'Payments', icon: Receipt, items: d.invoicesOverdue },
    { title: 'Papers expiring', clear: 'Expiring papers', icon: FileClock, items: d.expiring },
  ];
  const todo = lists.filter((l) => l.items.length).sort((a, b) => Number(b.items.some((i) => i.urgent)) - Number(a.items.some((i) => i.urgent)));
  const clear = lists.filter((l) => !l.items.length);

  return (
    <main className="mx-auto flex w-full max-w-[1400px] flex-1 flex-col gap-6 px-4 py-6 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Today</h1>
        <div className="flex flex-wrap gap-2">
          <Link href="/call-desk" className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:hover:bg-slate-800"><PhoneCall className="h-4 w-4" aria-hidden="true" /> Start a call</Link>
          <Link href="/loads/new" className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-blue-600 px-4 text-sm font-semibold text-white hover:bg-blue-700"><Package className="h-4 w-4" aria-hidden="true" /> Add a load</Link>
        </div>
      </div>

      <section aria-label="Where your loads are" className="rounded-xl border border-slate-200 bg-white px-4 py-6 dark:border-slate-800 dark:bg-slate-900">
        <ol className="relative grid grid-cols-2 gap-y-6 md:grid-cols-4">
          <li aria-hidden="true" className="absolute left-[12.5%] right-[12.5%] top-8 hidden h-1 rounded bg-slate-200 md:block dark:bg-slate-700" />
          {ROAD.map((r) => {
            const n = data.loads.filter((l) => r.stages.includes(stageOf(l))).length;
            return (
              <li key={r.label} className="relative">
                <Link href="/loads" className="mx-auto flex w-fit flex-col items-center gap-2 rounded-xl px-3 text-center hover:text-blue-700 dark:hover:text-blue-300">
                  <span className={`relative flex h-16 w-16 items-center justify-center rounded-full border-4 border-white dark:border-slate-900 ${n ? 'bg-blue-600 text-white' : 'bg-slate-200 text-slate-500 dark:bg-slate-700 dark:text-slate-400'}`}><r.icon className="h-7 w-7" aria-hidden="true" /></span>
                  <span className="text-2xl font-bold leading-none tabular-nums">{n}</span>
                  <span className="text-sm font-medium">{r.label}</span>
                </Link>
              </li>
            );
          })}
        </ol>
      </section>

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

      <section aria-label="To do" className="flex flex-col gap-3">
        <h2 className="text-sm font-semibold text-slate-600 dark:text-slate-400">To do</h2>
        {todo.length > 0 && <div className="grid gap-3 md:grid-cols-2 md:items-start xl:grid-cols-3">{todo.map((l) => <Todo key={l.title} title={l.title} icon={l.icon} items={l.items} />)}</div>}
        {clear.length > 0 && (
          <ul className="flex flex-wrap gap-x-5 gap-y-2 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm dark:border-slate-800 dark:bg-slate-900">
            <li className="font-semibold">Nothing waiting:</li>
            {clear.map((l) => <li key={l.clear} className="flex items-center gap-1.5 text-slate-600 dark:text-slate-400"><CheckCircle2 className="h-4 w-4 text-emerald-600" aria-hidden="true" />{l.clear}</li>)}
          </ul>
        )}
      </section>

      <section aria-label="This week" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Loads this week" icon={Package} value={String(d.numbers.loadsThisWeek)} about="Booked or later, by pickup date, Monday to Sunday" />
        <Stat label="Revenue this week" icon={CircleDollarSign} value={formatCurrency(d.numbers.grossRevenue)} about="Invoice total, or the broker rate if not invoiced yet" />
        <Stat label="Average per mile" icon={Gauge} value={d.numbers.avgRatePerMile === null ? 'Unknown' : `$${d.numbers.avgRatePerMile.toFixed(2)}`} about={d.numbers.milesCounted ? `Over ${d.numbers.milesCounted.toLocaleString('en-US')} loaded miles` : 'No loaded miles entered this week'} />
        <Stat label="Owed to you" icon={Wallet} value={formatCurrency(d.numbers.owed)} about="On sent invoices" />
      </section>
    </main>
  );
}
