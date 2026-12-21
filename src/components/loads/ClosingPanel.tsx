'use client';

import { useState } from 'react';
import { CheckCircle2, Circle, Lock, LockOpen } from 'lucide-react';
import { SectionCard, inputClassName } from '@/components/ui/Controls';
import { closingBlockers, type ClosingItem } from '@/lib/closing';
import type { LoadClosing } from '@/types/loadRecord';

export const emptyClosing = (): LoadClosing => ({ emptyLocation: '', paymentTerms: '', exception: null, closedAt: null, closedBy: '' });

/** Delivery and closing: every paper on file (or an allowed exception), then close. */
export function ClosingPanel({
  closing,
  items: buildItems,
  suggestedTerms,
  yourName,
  busy,
  onClose,
  onReopen,
}: {
  closing: LoadClosing | null;
  /** The checklist for what is typed now. */
  items: (draft: Pick<LoadClosing, 'emptyLocation' | 'paymentTerms'>) => ClosingItem[];
  suggestedTerms: string;
  yourName: string;
  busy: boolean;
  onClose: (c: LoadClosing) => void;
  onReopen: () => void;
}) {
  const saved = closing ?? emptyClosing();
  const [emptyLocation, setEmptyLocation] = useState(saved.emptyLocation);
  const [paymentTerms, setPaymentTerms] = useState(saved.paymentTerms || suggestedTerms);
  const [withException, setWithException] = useState(Boolean(saved.exception));
  const [reason, setReason] = useState(saved.exception?.reason ?? '');
  const [authorizedBy, setAuthorizedBy] = useState(saved.exception?.authorizedBy ?? '');
  const items = buildItems({ emptyLocation, paymentTerms });
  const exception = withException && reason.trim() && authorizedBy.trim() ? { reason: reason.trim(), authorizedBy: authorizedBy.trim(), by: yourName.trim(), at: new Date().toISOString() } : null;
  const blockers = closingBlockers(items, exception);
  const missingDocs = items.some((i) => i.document && !i.done);
  const done = items.filter((i) => i.done).length;

  if (saved.closedAt) {
    return (
      <SectionCard title="Load closed" subtitle={`Closed ${new Date(saved.closedAt).toLocaleString()} by ${saved.closedBy || 'dispatcher'}.`}>
        <div className="flex flex-col gap-2 text-sm">
          <p className="flex items-center gap-2 font-semibold text-emerald-700 dark:text-emerald-300"><Lock className="h-5 w-5" aria-hidden="true" />Closed. Next: send the invoice with the RC and POD.</p>
          <p>Truck empty in: <span className="font-semibold">{saved.emptyLocation}</span> · Payment terms: <span className="font-semibold">{saved.paymentTerms}</span></p>
          {saved.exception && <p className="rounded bg-amber-50 p-2 text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">Closed with an exception allowed by {saved.exception.authorizedBy}: {saved.exception.reason}</p>}
          <button type="button" disabled={busy} onClick={onReopen} className="inline-flex min-h-[40px] items-center gap-1.5 self-start rounded-lg border border-slate-300 px-3 text-sm font-semibold dark:border-slate-700">
            <LockOpen className="h-4 w-4" aria-hidden="true" /> Reopen closing
          </button>
        </div>
      </SectionCard>
    );
  }

  return (
    <SectionCard title="Delivery and closing checklist" subtitle="Close the load only when every paper is on file, or an exception is allowed by someone who can allow it.">
      <div className="mb-3 flex items-center gap-3">
        <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
          <div className="h-full bg-emerald-500 transition-[width] duration-500" style={{ width: `${(done / (items.length || 1)) * 100}%` }} />
        </div>
        <span className="text-xs font-semibold tabular-nums">{done} of {items.length}</span>
      </div>
      <ul className="flex flex-col gap-1.5">
        {items.map((i) => (
          <li key={i.id} className="flex items-start gap-2 text-sm">
            {i.done ? <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" aria-hidden="true" /> : <Circle className="mt-0.5 h-5 w-5 shrink-0 text-slate-400" aria-hidden="true" />}
            <span>
              <span className={i.done ? '' : 'font-semibold'}>{i.label}</span>
              {!i.done && i.hint && <span className="block text-xs text-slate-500">{i.hint}</span>}
            </span>
          </li>
        ))}
      </ul>
      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className="text-xs font-medium">
          Truck is empty in
          <input value={emptyLocation} onChange={(e) => setEmptyLocation(e.target.value)} placeholder="City, ST" className={inputClassName} />
        </label>
        <label className="text-xs font-medium">
          Payment terms
          <input value={paymentTerms} onChange={(e) => setPaymentTerms(e.target.value)} placeholder="Net 30 / Quick pay 2%" className={inputClassName} />
        </label>
      </div>
      {missingDocs && (
        <div className="mt-4 rounded-lg border border-amber-300 p-3 dark:border-amber-800">
          <label className="flex items-center gap-2 text-sm font-semibold">
            <input type="checkbox" checked={withException} onChange={(e) => setWithException(e.target.checked)} className="h-4 w-4" />
            Close with a missing paper (allowed exception)
          </label>
          {withException && (
            <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
              <label className="text-xs font-medium">
                Why
                <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Receiver emails the POD to the broker directly" className={inputClassName} />
              </label>
              <label className="text-xs font-medium">
                Allowed by (name)
                <input value={authorizedBy} onChange={(e) => setAuthorizedBy(e.target.value)} placeholder="Owner or lead dispatcher" className={inputClassName} />
              </label>
            </div>
          )}
        </div>
      )}
      {blockers.length > 0 && (
        <ul className="mt-3 list-disc pl-5 text-xs text-red-700 dark:text-red-300">
          {blockers.map((b) => <li key={b}>{b}</li>)}
        </ul>
      )}
      <button
        type="button"
        disabled={busy || blockers.length > 0 || !yourName.trim()}
        onClick={() => onClose({ emptyLocation: emptyLocation.trim(), paymentTerms: paymentTerms.trim(), exception: missingDocs ? exception : null, closedAt: new Date().toISOString(), closedBy: yourName.trim() })}
        className="mt-4 inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-emerald-600 px-5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
      >
        <Lock className="h-4 w-4" aria-hidden="true" /> Close the load
      </button>
      {!yourName.trim() && <p className="mt-1 text-xs text-amber-800 dark:text-amber-300">Type your name at the top of the page first.</p>}
    </SectionCard>
  );
}
