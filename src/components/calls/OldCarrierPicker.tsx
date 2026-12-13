'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { matchesSearch } from '@/components/records/RecordParts';
import { inputClassName } from '@/components/ui/Controls';
import { useYourName } from '@/components/ui/useYourName';
import { fetchRecords, startCall } from '@/lib/api';
import { withCarrierDefaults } from '@/lib/carrierReadiness';
import { truckLabel, withTruckDefaults } from '@/lib/fleet';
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
  // Next.js keeps this page in memory after leaving it: turn the buttons back on for the next call.
  useEffect(() => () => setBusy(false), []);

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

  const choices = carriers.flatMap((c) => {
    const trucks = records!.trucks.filter((t) => t.carrierId === c.id);
    return (trucks.length ? trucks : [null]).map((truck) => ({ carrier: c, truck }));
  });

  return (
    <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-8 sm:px-6">
      <h1 className="mb-6 text-2xl font-semibold">Which carrier?</h1>
      {(records?.carriers.length ?? 0) > 5 && (
        <input type="search" aria-label="Search" placeholder="Search" value={search} onChange={(e) => setSearch(e.target.value)} className={`${inputClassName} mb-4`} />
      )}
      {error && <p role="alert" className="mb-4 text-sm font-medium text-red-700 dark:text-red-400">{error}</p>}
      {!records && !error && <div className="h-20 animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800" aria-label="Loading" />}
      {records && choices.length === 0 && (search ? <p>No carrier found.</p> : <Link href="/call-desk/carriers" className="text-base font-semibold text-blue-700 hover:underline dark:text-blue-300">No carriers yet. Call a new one</Link>)}
      <div className="space-y-2">
        {choices.map(({ carrier: c, truck: t }) => (
          <button
            key={`${c.id}-${t?.id ?? 'none'}`}
            type="button"
            disabled={busy}
            onClick={() => begin(c.id, t?.id ?? null)}
            className="flex min-h-[52px] w-full flex-wrap items-center justify-between gap-x-3 rounded-lg border border-slate-300 bg-white px-4 py-2 text-left text-base font-medium hover:border-blue-600 hover:bg-blue-50/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:hover:bg-slate-800"
          >
            <span>{[c.companyName, t && truckLabel(t)].filter(Boolean).join(', ')}</span>
            <span className={`text-sm font-normal ${c.manuallyBlocked ? 'text-red-700 dark:text-red-400' : 'text-slate-600 dark:text-slate-400'}`}>{c.manuallyBlocked ? 'Blocked' : c.phone}</span>
          </button>
        ))}
      </div>
    </main>
  );
}
