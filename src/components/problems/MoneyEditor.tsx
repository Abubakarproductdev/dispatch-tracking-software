'use client';

import { useState } from 'react';
import { MONEY_LABELS } from '@/lib/problems';
import type { MoneyStatus, ProblemMoney } from '@/types/problem';

const fieldClass = 'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950';
const labelClass = 'mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500';

/** Money from a problem (detention, lumper…). It only counts once the broker confirms it in writing. */
export function MoneyEditor({
  money,
  yourName,
  busy,
  summary,
  onSave,
}: {
  money: ProblemMoney;
  yourName: string;
  busy: boolean;
  summary: string;
  onSave: (m: ProblemMoney, reason: string) => void;
}) {
  const [amount, setAmount] = useState(money.amount?.toString() ?? '');
  const [proof, setProof] = useState(money.writtenProof);
  const [error, setError] = useState<string | null>(null);
  const label = MONEY_LABELS[money.kind];
  const amt = amount.trim() === '' || !Number.isFinite(Number(amount)) ? null : Number(amount);

  const setStatus = (status: MoneyStatus) => {
    if (status === 'confirmed_in_writing') {
      if (amt === null) return setError('Enter the amount the broker confirmed.');
      if (!proof.trim()) return setError('Paste or describe the written confirmation (email, message, revised RC #).');
    }
    setError(null);
    onSave(
      {
        ...money,
        amount: amt,
        writtenProof: proof.trim(),
        status,
        confirmedBy: status === 'confirmed_in_writing' ? yourName.trim() : money.confirmedBy,
        confirmedAt: status === 'confirmed_in_writing' ? new Date().toISOString() : money.confirmedAt,
      },
      `${label}: ${status === 'confirmed_in_writing' ? `confirmed in writing, $${amt}` : status === 'denied' ? 'denied by broker' : `requested${amt !== null ? `, $${amt}` : ''}`}`
    );
  };

  const counts = summary.endsWith('counts');
  return (
    <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
      <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">Money: {label}</h3>
      <p className={`mb-2 font-semibold ${counts ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-300'}`}>{summary}</p>
      <div className="grid gap-2 sm:grid-cols-2">
        <label>
          <span className={labelClass}>Amount ($)</span>
          <input value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" disabled={busy} className={fieldClass} />
        </label>
        <label>
          <span className={labelClass}>Written proof</span>
          <input value={proof} onChange={(e) => setProof(e.target.value)} disabled={busy} placeholder="e.g. Email from Jane 12/14 3:05 PM, revised RC #2" className={fieldClass} />
        </label>
      </div>
      {money.kind === 'lumper' && (
        <label className="mt-2 flex items-center gap-2">
          <input type="checkbox" checked={money.receiptReceived} disabled={busy} onChange={(e) => onSave({ ...money, receiptReceived: e.target.checked }, e.target.checked ? 'Lumper receipt received' : 'Lumper receipt unmarked')} />
          Lumper receipt received (needed before it counts)
        </label>
      )}
      <div className="mt-2 flex flex-wrap gap-2">
        <button type="button" disabled={busy} onClick={() => setStatus('requested')} className="rounded-lg border border-slate-300 px-3 py-1.5 font-semibold disabled:opacity-50 dark:border-slate-700">
          Requested (waiting)
        </button>
        <button type="button" disabled={busy} onClick={() => setStatus('confirmed_in_writing')} className="rounded-lg bg-emerald-600 px-3 py-1.5 font-semibold text-white disabled:opacity-50">
          Broker confirmed in writing
        </button>
        <button type="button" disabled={busy} onClick={() => setStatus('denied')} className="rounded-lg border border-red-300 px-3 py-1.5 font-semibold text-red-700 disabled:opacity-50 dark:border-red-800 dark:text-red-400">
          Denied
        </button>
      </div>
      {error && <p role="alert" className="mt-1 text-xs text-red-700 dark:text-red-400">{error}</p>}
    </div>
  );
}
