'use client';

import { useState } from 'react';
import { Copy } from 'lucide-react';
import { SectionCard } from '@/components/ui/Controls';
import { StatusPill } from '@/components/records/RecordParts';
import { RC_ITEMS, materialTerms, rcCorrectionMessage, rcState } from '@/lib/booking';
import { todayLocal } from '@/lib/carrierReadiness';
import type { LoadRecord, RcCheck, RcItem } from '@/types/loadRecord';

const fieldClass = 'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950';
const labelClass = 'mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500';
const when = (iso: string) => new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

export function RcCheckCard({
  load,
  yourName,
  busy,
  onSave,
}: {
  load: LoadRecord;
  yourName: string;
  busy: boolean;
  onSave: (rcCheck: RcCheck, reason: string) => void;
}) {
  const [copied, setCopied] = useState(false);
  const rc = load.rcCheck;
  const state = rcState(load);
  const noName = !yourName.trim();

  const blank = (): RcCheck => ({ receivedOn: todayLocal(), items: {}, note: '', checkedBy: yourName.trim(), checkedAt: null, correctionRequestedAt: null, terms: null });

  const setItem = (id: RcItem, value: 'matches' | 'wrong') => {
    if (!rc) return;
    const label = RC_ITEMS.find((i) => i.id === id)?.label ?? id;
    onSave(
      { ...rc, items: { ...rc.items, [id]: value }, checkedBy: yourName.trim(), checkedAt: new Date().toISOString(), terms: materialTerms(load) },
      `RC: “${label}” ${value === 'matches' ? 'matches' : 'is wrong'}`
    );
  };

  return (
    <SectionCard title="Rate confirmation check" subtitle="Compare every line of the broker’s RC with the load before signing.">
      {!rc || !rc.receivedOn ? (
        <div className="flex flex-col items-start gap-2 text-sm">
          <p>No rate confirmation yet.</p>
          <button type="button" disabled={busy || noName} onClick={() => onSave(blank(), 'RC received')} className="inline-flex min-h-[40px] items-center rounded-lg bg-blue-700 px-4 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-50">
            RC received today
          </button>
          {noName && <p className="text-xs text-amber-700 dark:text-amber-400">Enter your name at the top of the page first.</p>}
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span>Received {rc.receivedOn}</span>
            {state.state === 'ok' && <StatusPill tone="green">All matches</StatusPill>}
            {state.state === 'checking' && <StatusPill tone="amber">{state.left} left to check</StatusPill>}
            {state.state === 'wrong' && <StatusPill tone="red">Has mistakes</StatusPill>}
            {state.state === 'stale' && <StatusPill tone="red">Out of date</StatusPill>}
          </div>

          {state.state === 'stale' && (
            <p className="rounded-lg bg-red-50 p-3 text-sm text-red-800 dark:bg-red-950/40 dark:text-red-300">
              The load changed after this RC was checked ({state.changes.join(', ')}). Get a revised RC from the broker, then press “New RC received”.
            </p>
          )}

          <ul className="flex flex-col divide-y divide-slate-100 dark:divide-slate-800">
            {RC_ITEMS.map((item) => {
              const v = rc.items[item.id];
              return (
                <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                  <span className={v === 'wrong' ? 'font-semibold text-red-700 dark:text-red-400' : ''}>{item.label}</span>
                  <span className="flex gap-1" role="group" aria-label={item.label}>
                    <button
                      type="button"
                      aria-pressed={v === 'matches'}
                      disabled={busy || noName}
                      onClick={() => setItem(item.id, 'matches')}
                      className={`rounded-md border px-2.5 py-1 text-xs font-semibold disabled:opacity-50 ${v === 'matches' ? 'border-green-700 bg-green-700 text-white' : 'border-slate-300 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800'}`}
                    >
                      Matches
                    </button>
                    <button
                      type="button"
                      aria-pressed={v === 'wrong'}
                      disabled={busy || noName}
                      onClick={() => setItem(item.id, 'wrong')}
                      className={`rounded-md border px-2.5 py-1 text-xs font-semibold disabled:opacity-50 ${v === 'wrong' ? 'border-red-700 bg-red-700 text-white' : 'border-slate-300 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800'}`}
                    >
                      Wrong
                    </button>
                  </span>
                </li>
              );
            })}
          </ul>

          <label className="text-sm">
            <span className={labelClass}>What is wrong (for the broker)</span>
            <input
              defaultValue={rc.note}
              key={rc.note}
              onBlur={(e) => e.target.value !== rc.note && onSave({ ...rc, note: e.target.value }, 'RC note updated')}
              placeholder="e.g. RC says $1,900, we agreed $2,100"
              className={fieldClass}
            />
          </label>

          {state.state === 'wrong' && (
            <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm dark:border-red-900 dark:bg-red-950/40">
              <p className="font-semibold text-red-800 dark:text-red-300">Ask the broker to correct the RC. Don’t sign it yet.</p>
              <textarea readOnly rows={6} value={rcCorrectionMessage(load)} className={`${fieldClass} mt-2 font-mono text-xs`} aria-label="Message to the broker" />
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard.writeText(rcCorrectionMessage(load)).then(() => setCopied(true));
                  }}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-sm font-semibold hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900"
                >
                  <Copy className="h-4 w-4" aria-hidden="true" /> {copied ? 'Copied' : 'Copy message'}
                </button>
                <button
                  type="button"
                  disabled={busy || noName}
                  onClick={() => onSave({ ...rc, correctionRequestedAt: new Date().toISOString() }, 'Asked broker to correct the RC')}
                  className="inline-flex min-h-[36px] items-center rounded-lg bg-red-700 px-3 text-sm font-semibold text-white hover:bg-red-800 disabled:opacity-50"
                >
                  I sent it to the broker
                </button>
                {rc.correctionRequestedAt && <span className="text-xs">Correction requested {when(rc.correctionRequestedAt)}</span>}
              </div>
            </div>
          )}

          <button
            type="button"
            disabled={busy || noName}
            onClick={() => onSave(blank(), 'New (revised) RC received: check it again')}
            className="self-start text-sm font-semibold text-blue-700 hover:underline disabled:opacity-50 dark:text-blue-300"
          >
            New RC received (start the check again)
          </button>
        </div>
      )}
    </SectionCard>
  );
}
