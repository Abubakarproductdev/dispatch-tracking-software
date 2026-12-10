'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { PackageSearch, Search } from 'lucide-react';
import { PageHeader, StatusPill, matchesSearch } from '@/components/records/RecordParts';
import { fetchRecords } from '@/lib/api';
import { formatCurrency } from '@/lib/calculations';
import { routeSummary, stageLabel } from '@/lib/loads';
import type { LoadRecord } from '@/types/loadRecord';

/** Simple list of loads. Step 7 adds stage filters and the full Load page. */
export function LoadsPage() {
  const [loads, setLoads] = useState<LoadRecord[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');

  useEffect(() => {
    fetchRecords<LoadRecord>('loads')
      .then((list) => setLoads([...list].sort((a, b) => b.createdAt.localeCompare(a.createdAt))))
      .catch((e: unknown) => setError(e instanceof Error ? e.message : 'Could not load the list.'));
  }, []);

  const shown = (loads ?? []).filter((l) =>
    matchesSearch(search, [l.brokerLoadNumber, l.brokerName, l.carrierName, l.truckLabel, ...l.call.stops.map((s) => `${s.city} ${s.state}`)])
  );

  return (
    <main className="mx-auto flex w-full max-w-[1400px] flex-1 flex-col px-4 py-6 sm:px-6">
      <PageHeader
        title="Loads"
        description="Every load saved from the Call Desk. Press Save to Loads on the Call Desk to add one."
        action={
          <Link href="/call-desk" className="inline-flex min-h-[40px] items-center rounded-lg bg-blue-700 px-4 text-sm font-semibold text-white hover:bg-blue-800">
            Open Call Desk
          </Link>
        }
      />

      <div className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="border-b border-slate-200 p-3 dark:border-slate-800">
          <label className="relative block max-w-md">
            <span className="sr-only">Search loads</span>
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Load #, broker, carrier, city"
              className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </label>
        </div>

        {error ? (
          <p role="alert" className="p-6 text-sm text-red-700 dark:text-red-400">{error}</p>
        ) : loads === null ? (
          <p className="p-6 text-sm text-slate-500">Loading loads…</p>
        ) : loads.length === 0 ? (
          <div className="flex flex-col items-center gap-2 p-10 text-center">
            <PackageSearch className="h-8 w-8 text-slate-400" aria-hidden="true" />
            <p className="font-semibold">No loads yet</p>
            <p className="text-sm text-slate-500 dark:text-slate-400">Fill in a call on the Call Desk, then press <strong>Save to Loads</strong>.</p>
          </div>
        ) : shown.length === 0 ? (
          <p className="p-6 text-sm text-slate-500">No loads match “{search}”.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead className="text-xs uppercase tracking-wide text-slate-500 dark:text-slate-400">
                <tr className="border-b border-slate-200 dark:border-slate-800">
                  <th className="px-4 py-2 font-semibold">Load #</th>
                  <th className="px-4 py-2 font-semibold">Stage</th>
                  <th className="px-4 py-2 font-semibold">Broker</th>
                  <th className="px-4 py-2 font-semibold">Carrier / truck</th>
                  <th className="px-4 py-2 font-semibold">Route</th>
                  <th className="px-4 py-2 text-right font-semibold">Rate</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((l) => (
                  <tr key={l.id} className="border-b border-slate-100 last:border-0 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/50">
                    <td className="px-4 py-3">
                      <Link href={`/loads/${l.id}`} className="font-semibold text-blue-700 hover:underline dark:text-blue-300">
                        {l.brokerLoadNumber || 'No load # yet'}
                      </Link>
                    </td>
                    <td className="px-4 py-3"><StatusPill tone="slate">{stageLabel(l.stage)}</StatusPill></td>
                    <td className="px-4 py-3">{l.brokerName || 'Unknown'}</td>
                    <td className="px-4 py-3">
                      {l.carrierName || 'Not linked'}
                      {l.truckLabel && <span className="block text-xs text-slate-500 dark:text-slate-400">{l.truckLabel}</span>}
                    </td>
                    <td className="px-4 py-3">{routeSummary(l.call)}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{formatCurrency(l.call.rate.brokerBaseRate)}</td>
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
