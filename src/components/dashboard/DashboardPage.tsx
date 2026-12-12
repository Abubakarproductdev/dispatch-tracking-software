'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useNow } from '@/components/ui/useNow';
import { fetchRecords } from '@/lib/api';
import { formatCurrency } from '@/lib/calculations';
import { todayLocal } from '@/lib/carrierReadiness';
import { buildDashboard, type DashItem } from '@/lib/dashboard';
import { withLoadDefaults } from '@/lib/loads';
import type { Broker } from '@/types/broker';
import type { CallRecord } from '@/types/call';
import type { Carrier } from '@/types/carrier';
import type { DocumentRecord } from '@/types/document';
import type { Driver } from '@/types/fleet';
import type { Invoice } from '@/types/invoice';
import type { LoadRecord } from '@/types/loadRecord';
import type { Problem } from '@/types/problem';

type Data = Parameters<typeof buildDashboard>[0];

function Box({ title, items, empty, hint }: { title: string; items: DashItem[]; empty: string; hint?: string }) {
  const urgent = items.some((i) => i.urgent);
  return (
    <section className={`rounded-xl border bg-white p-4 dark:bg-slate-900 ${urgent ? 'border-red-200 dark:border-red-900' : 'border-slate-200 dark:border-slate-800'}`}>
      <h2 className="mb-1 flex items-center justify-between font-semibold">
        <span>{title}</span>
        <span className={`rounded-full px-2 text-sm ${items.length === 0 ? 'bg-slate-100 text-slate-500 dark:bg-slate-800' : urgent ? 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300' : 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'}`}>{items.length}</span>
      </h2>
      {hint && <p className="mb-2 text-xs text-slate-500">{hint}</p>}
      {items.length === 0 ? (
        <p className="text-sm text-slate-500">{empty}</p>
      ) : (
        <ul className="flex flex-col gap-1.5 text-sm">
          {items.slice(0, 8).map((i) => (
            <li key={i.id}>
              <Link href={i.href} className="block rounded-lg px-2 py-1 hover:bg-slate-50 dark:hover:bg-slate-800">
                <span className={`font-semibold ${i.urgent ? 'text-red-700 dark:text-red-400' : ''}`}>{i.title}</span>
                <span className="block text-xs text-slate-600 dark:text-slate-300">{i.detail}</span>
              </Link>
            </li>
          ))}
          {items.length > 8 && <li className="px-2 text-xs text-slate-500">…and {items.length - 8} more</li>}
        </ul>
      )}
    </section>
  );
}

function Stat({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</p>
      <p className="mt-1 text-2xl font-bold tabular-nums">{value}</p>
      {note && <p className="text-xs text-slate-500">{note}</p>}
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
  const pickups = [...d.pickups.within2, ...d.pickups.within4, ...d.pickups.within12];

  return (
    <main className="mx-auto w-full max-w-[1400px] flex-1 px-4 py-6 sm:px-6">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Today’s work</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">Red items need action now. Refreshes every minute.</p>
        </div>
        <Link href="/call-desk" className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700">
          Open Call Desk
        </Link>
      </div>

      <div className="mb-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Loads this week" value={String(d.numbers.loadsThisWeek)} note="Booked or later, by pickup date (Mon–Sun)" />
        <Stat label="Gross revenue this week" value={formatCurrency(d.numbers.grossRevenue)} note="Invoice total, or broker rate if not invoiced yet" />
        <Stat label="Average rate per mile" value={d.numbers.avgRatePerMile === null ? 'Unknown' : `$${d.numbers.avgRatePerMile.toFixed(2)}`} note={d.numbers.milesCounted ? `Over ${d.numbers.milesCounted.toLocaleString('en-US')} loaded miles` : 'No loaded miles entered this week'} />
        <Stat label="Money owed on sent invoices" value={formatCurrency(d.numbers.owed)} />
      </div>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        <Box title="Late steps on loads" items={d.lateTasks} empty="No step is late." />
        <Box title="Calls to make again" items={d.callBacks} empty="No call-backs in the next 12 hours." />
        <Box title="Open problems" items={d.openProblems} empty="No open problems." />
        <Box title="Pickups in the next 12 hours" items={pickups} empty="No pickups in the next 12 hours." hint={`Next 2 h: ${d.pickups.within2.length} · 2–4 h: ${d.pickups.within4.length} · 4–12 h: ${d.pickups.within12.length}`} />
        <Box title="No update in 4+ hours" items={d.noUpdate} empty="Every truck on the road has a recent update." />
        <Box title="Waiting for carrier OK" items={d.waitingCarrierOk} empty="Nothing waiting for a carrier." />
        <Box title="Rate confirmations to check" items={d.rcToCheck} empty="No RCs to check." />
        <Box title="Delivered, POD missing" items={d.deliveredNoPod} empty="Every delivered load has its POD." />
        <Box title="Invoices not sent" items={d.invoicesNotSent} empty="Every delivered load is invoiced." />
        <Box title="Invoices overdue / short paid" items={d.invoicesOverdue} empty="Nothing overdue." />
        <Box title="Documents expiring (30 days)" items={d.expiring} empty="Nothing expiring soon." hint="COIs, permits, uploaded files with an expiry, driver CDL and medical card" />
      </div>
    </main>
  );
}
