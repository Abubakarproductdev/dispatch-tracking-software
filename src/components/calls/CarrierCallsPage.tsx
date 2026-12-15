'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { StatusPill } from '@/components/records/RecordParts';
import { useNow } from '@/components/ui/useNow';
import { useYourName } from '@/components/ui/useYourName';
import { fetchRecords, removeRecord, saveChanges, startCall } from '@/lib/api';
import { OUTCOME_LABELS, openFollowUps } from '@/lib/calls/outcomes';
import type { CallRecord } from '@/types/call';
import { choiceClass } from './CallDeskHome';

const when = (iso: string) => new Date(iso).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });

/** Starting, continuing and repeating calls: for the Call Desk, or with `cold` for cold calls. */
export function CarrierCallsPage({ cold = false }: { cold?: boolean }) {
  const callUrl = (id: string) => `${cold ? '/cold-call' : '/call-desk/calls'}/${id}`;
  const router = useRouter();
  const now = useNow();
  const [yourName] = useYourName();
  const [calls, setCalls] = useState<CallRecord[] | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  // Next.js keeps this page in memory after leaving it: turn the buttons back on for the next call.
  useEffect(() => () => setBusy(false), []);

  const load = useCallback(
    () =>
      fetchRecords<CallRecord>('calls')
        .then(setCalls)
        .catch((e: Error) => setError(e.message)),
    []
  );
  useEffect(() => {
    load();
  }, [load]);

  const begin = async (call: Parameters<typeof startCall>[0]) => {
    setBusy(true);
    setError('');
    try {
      const started = await startCall({ ...call, dispatcher: yourName });
      router.push(callUrl(started.id));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The call could not be started.');
      setBusy(false);
    }
  };
  const act = async (work: () => Promise<unknown>) => {
    try {
      await work();
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'That did not work. Try again.');
    }
  };

  const carrierCalls = (calls ?? []).filter((c) => (cold ? c.kind === 'cold_call' : c.kind === 'new_carrier' || c.kind === 'old_carrier'));
  const followUps = openFollowUps(carrierCalls);
  const open = carrierCalls.filter((c) => c.status === 'in_progress' && (c.path.length > 0 || c.notes));
  const recent = carrierCalls.filter((c) => c.status === 'done').sort((a, b) => b.startedAt.localeCompare(a.startedAt)).slice(0, 10);
  const row = 'flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3';
  const small = 'min-h-[36px] rounded-lg border border-slate-300 px-3 text-sm font-medium hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:hover:bg-slate-800';

  const list = (title: string, items: CallRecord[], body: (c: CallRecord) => React.ReactNode) =>
    items.length > 0 && (
      <section className="mt-6">
        <h2 className="mb-2 text-sm font-semibold">{title}</h2>
        <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900">
          {items.map((c) => (
            <li key={c.id} className={row}>
              {body(c)}
            </li>
          ))}
        </ul>
      </section>
    );

  return (
    <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-8 sm:px-6">
      <h1 className="mb-6 text-2xl font-semibold">{cold ? 'Cold call' : 'New or old carrier?'}</h1>
      <div className="grid gap-4 sm:grid-cols-2">
        {cold ? (
          <button type="button" disabled={busy} onClick={() => begin({ kind: 'cold_call' })} className={choiceClass}>Start a call</button>
        ) : (
          <>
        <button type="button" disabled={busy} onClick={() => begin({ kind: 'new_carrier' })} className={choiceClass}>New carrier</button>
        <Link href="/call-desk/carriers/old" className={choiceClass}>Old carrier</Link>
          </>
        )}
      </div>
      {error && <p role="alert" className="mt-4 text-sm font-medium text-red-700 dark:text-red-400">{error}</p>}

      {list('Call back', followUps, (c) => (
        <>
          <span className="min-w-0 flex-1">
            <span className="block truncate font-medium">{c.title}</span>
            <span className="text-sm text-slate-500 dark:text-slate-400">
              {when(c.followUpAt!)}
            </span>
          </span>
          {now > 0 && Date.parse(c.followUpAt!) <= now && <StatusPill tone="red">Due</StatusPill>}
          <button type="button" disabled={busy} className={small} onClick={() => begin({ kind: c.kind, carrierId: c.carrierId, truckId: c.truckId, followUpOf: c.id })}>Call now</button>
          <button type="button" className={small} onClick={() => act(() => saveChanges('calls', c.id, { followUpDone: true }, `No call needed${yourName ? ` (by ${yourName})` : ''}`))}>Not needed</button>
        </>
      ))}
      {list('Not finished', open, (c) => (
        <>
          <span className="min-w-0 flex-1">
            <span className="block truncate font-medium">{c.title}</span>
            <span className="text-sm text-slate-500 dark:text-slate-400">{when(c.startedAt)}</span>
          </span>
          <Link href={callUrl(c.id)} className={`${small} inline-flex items-center`}>Continue</Link>
          <button type="button" className={small} onClick={() => window.confirm(`Delete the unfinished call “${c.title}”?`) && act(() => removeRecord('calls', c.id, 'Unfinished call deleted'))}>Delete</button>
        </>
      ))}
      {recent.length > 0 && (
        <details className="mt-6">
          <summary className="cursor-pointer text-sm font-semibold">Past calls</summary>
          <ul className="mt-2 divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900">
            {recent.map((c) => (
              <li key={c.id}>
                <Link href={callUrl(c.id)} className="flex min-h-[44px] items-center justify-between gap-3 px-4 py-2 hover:underline">
                  <span className="min-w-0 truncate font-medium">{c.title}</span>
                  <span className="shrink-0 text-sm text-slate-600 dark:text-slate-400">{c.outcome && OUTCOME_LABELS[c.outcome]}</span>
                </Link>
              </li>
            ))}
          </ul>
        </details>
      )}
    </main>
  );
}
