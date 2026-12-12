'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { matchesSearch } from '@/components/records/RecordParts';
import { FieldLabel, inputClassName } from '@/components/ui/Controls';
import { useYourName } from '@/components/ui/useYourName';
import { fetchRecords, startCall } from '@/lib/api';
import { withCarrierDefaults } from '@/lib/carrierReadiness';
import { TRUCK_STATUS_LABELS, truckLabel, withTruckDefaults } from '@/lib/fleet';
import type { Carrier } from '@/types/carrier';
import type { Truck } from '@/types/fleet';

/** Old Carrier Call, step one: which carrier and truck. */
export function OldCarrierPicker() {
  const router = useRouter();
  const [yourName] = useYourName();
  const [records, setRecords] = useState<{ carriers: Carrier[]; trucks: Truck[] } | null>(null);
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    Promise.all([fetchRecords<Carrier>('carriers'), fetchRecords<Truck>('trucks')])
      .then(([carriers, trucks]) =>
        setRecords({
          carriers: carriers.map((c) => ({ ...withCarrierDefaults(c), id: c.id }) as Carrier),
          trucks: trucks.map((t) => ({ ...withTruckDefaults(t), id: t.id }) as Truck),
        })
      )
      .catch((e: Error) => setError(e.message));
  }, []);

  const begin = async (carrierId: string, truckId: string | null) => {
    setBusy(true);
    try {
      const call = await startCall({ kind: 'old_carrier', carrierId, truckId, dispatcher: yourName });
      router.push(`/call-desk/calls/${call.id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The call could not be started.');
      setBusy(false);
    }
  };

  const carriers = (records?.carriers ?? [])
    .filter((c) => matchesSearch(search, [c.companyName, c.ownerName, c.phone, c.mcNumber, c.dotNumber]))
    .sort((a, b) => a.companyName.localeCompare(b.companyName));

  return (
    <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-8 sm:px-6">
      <Link href="/call-desk/carriers" className="text-sm font-medium text-blue-700 hover:underline dark:text-blue-300">Calling carriers</Link>
      <h1 className="mb-5 mt-1 text-2xl font-semibold">Which carrier are you calling?</h1>
      <FieldLabel label="Search" htmlFor="carrier-search" />
      <input id="carrier-search" type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Name, phone, MC or DOT" className={inputClassName} />
      {error && <p role="alert" className="mt-3 text-sm font-medium text-red-700 dark:text-red-400">{error}</p>}
      {!records && !error && <div className="mt-4 h-20 animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800" aria-label="Loading" />}
      {records && carriers.length === 0 && (
        <p className="mt-6 text-sm text-slate-600 dark:text-slate-400">
          {search ? `No carrier matches “${search}”.` : 'No carriers saved yet. Carriers show up here after a New Carrier Call where they agree to start.'}
        </p>
      )}
      <ul className="mt-4 space-y-3">
        {carriers.map((c) => {
          const trucks = records!.trucks.filter((t) => t.carrierId === c.id);
          return (
            <li key={c.id} className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="font-semibold">{c.companyName}</span>
                <span className="text-sm text-slate-500 dark:text-slate-400">{[c.ownerName, c.phone || 'No phone'].filter(Boolean).join(' · ')}</span>
              </div>
              {c.manuallyBlocked && <p className="mt-1 text-sm font-medium text-red-700 dark:text-red-400">Blocked: {c.blockReason || 'no reason written'}</p>}
              <div className="mt-3 flex flex-col gap-2">
                {(trucks.length ? trucks : [null]).map((t) => (
                  <button key={t?.id ?? 'none'} type="button" disabled={busy} onClick={() => begin(c.id, t?.id ?? null)} className="flex min-h-[44px] flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-300 px-3 py-2 text-left text-sm hover:border-blue-600 hover:bg-blue-50/40 disabled:opacity-50 dark:border-slate-700 dark:hover:bg-slate-800">
                    <span>
                      <span className="font-medium">{t ? truckLabel(t) : 'No truck saved'}</span>
                      {t && (
                        <span className="block text-xs text-slate-500 dark:text-slate-400">
                          {TRUCK_STATUS_LABELS[t.status]}
                          {t.availability?.location && ` · last in ${t.availability.location} (${new Date(t.availability.updatedAt).toLocaleDateString()})`}
                        </span>
                      )}
                    </span>
                    <span className="font-semibold text-blue-700 dark:text-blue-300">Start the call</span>
                  </button>
                ))}
              </div>
            </li>
          );
        })}
      </ul>
    </main>
  );
}
