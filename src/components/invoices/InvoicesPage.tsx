'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { PageHeader, StatusPill } from '@/components/records/RecordParts';
import { fetchRecords } from '@/lib/api';
import { formatCurrency } from '@/lib/calculations';
import { todayLocal } from '@/lib/carrierReadiness';
import { INVOICE_STATE_LABELS, balance, invoiceState, invoiceTotal, isInvoiceOverdue, type InvoiceState } from '@/lib/invoices';
import { withLoadDefaults } from '@/lib/loads';
import type { Invoice } from '@/types/invoice';
import type { LoadRecord } from '@/types/loadRecord';

type Filter = 'open' | 'draft' | 'overdue' | 'short_paid' | 'paid' | 'all';
const FILTERS: [Filter, string][] = [
  ['open', 'Not paid yet'],
  ['draft', 'Not sent'],
  ['overdue', 'Overdue'],
  ['short_paid', 'Short paid'],
  ['paid', 'Paid'],
  ['all', 'All'],
];

export function InvoicesPage() {
  const [invoices, setInvoices] = useState<Invoice[] | null>(null);
  const [loads, setLoads] = useState<LoadRecord[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>('open');
  const today = todayLocal();

  useEffect(() => {
    Promise.all([fetchRecords<Invoice>('invoices'), fetchRecords<LoadRecord>('loads')])
      .then(([i, l]) => {
        setInvoices(i);
        setLoads(l.map((x) => withLoadDefaults(x)));
      })
      .catch((e) => setError(e instanceof Error ? e.message : 'Could not load invoices'));
  }, []);

  const match = (inv: Invoice, f: Filter) => {
    const s: InvoiceState = invoiceState(inv);
    if (f === 'all') return true;
    if (f === 'open') return s !== 'paid';
    if (f === 'overdue') return isInvoiceOverdue(inv, today);
    return s === f;
  };
  const shown = useMemo(() => (invoices ?? []).filter((i) => match(i, filter)).sort((a, b) => (a.dueDate ?? '9999').localeCompare(b.dueDate ?? '9999')), [invoices, filter]); // eslint-disable-line react-hooks/exhaustive-deps
  const notInvoiced = loads.filter((l) => l.stage === 'delivered' && !(invoices ?? []).some((i) => i.loadId === l.id));
  const owed = (invoices ?? []).filter((i) => invoiceState(i) !== 'draft').reduce((s, i) => s + Math.max(0, balance(i)), 0);

  return (
    <main className="mx-auto w-full max-w-[1400px] flex-1 px-4 py-6 sm:px-6">
      <PageHeader title="Invoices" description={`Make and send invoices from each Load page. Money still owed on sent invoices: ${formatCurrency(owed)}.`} />
      {error && <p role="alert" className="mb-3 text-sm text-red-700">{error}</p>}

      {notInvoiced.length > 0 && (
        <section className="mb-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm dark:border-amber-900 dark:bg-amber-950/40">
          <h2 className="mb-1 font-semibold">Delivered, no invoice yet ({notInvoiced.length})</h2>
          <ul className="flex flex-wrap gap-2">
            {notInvoiced.map((l) => (
              <li key={l.id}>
                <Link href={`/loads/${l.id}`} className="font-semibold text-blue-700 hover:underline dark:text-blue-300">
                  {l.brokerLoadNumber || '(no #)'} · {l.brokerName || 'broker unknown'}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="mb-3 flex flex-wrap gap-2" role="group" aria-label="Show">
        {FILTERS.map(([f, label]) => (
          <button
            key={f}
            type="button"
            aria-pressed={filter === f}
            onClick={() => setFilter(f)}
            className={`rounded-full px-3 py-1 text-sm font-semibold ${filter === f ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900' : 'border border-slate-300 dark:border-slate-700'}`}
          >
            {label} ({(invoices ?? []).filter((i) => match(i, f)).length})
          </button>
        ))}
      </div>

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <table className="w-full min-w-[760px] text-sm">
          <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500 dark:bg-slate-950">
            <tr>
              <th className="px-3 py-2">Invoice</th>
              <th className="px-3 py-2">Load</th>
              <th className="px-3 py-2">Carrier</th>
              <th className="px-3 py-2">Broker</th>
              <th className="px-3 py-2 text-right">Total</th>
              <th className="px-3 py-2 text-right">Balance</th>
              <th className="px-3 py-2">Due</th>
              <th className="px-3 py-2">State</th>
            </tr>
          </thead>
          <tbody>
            {invoices === null ? (
              <tr>
                <td colSpan={8} className="px-3 py-6 text-center text-slate-500">
                  Loading…
                </td>
              </tr>
            ) : shown.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-3 py-6 text-center text-slate-500">
                  No invoices here. Invoices are made on the Load page once a load is delivered.
                </td>
              </tr>
            ) : (
              shown.map((i) => {
                const s = invoiceState(i);
                const overdue = isInvoiceOverdue(i, today);
                return (
                  <tr key={i.id} className="border-t border-slate-100 dark:border-slate-800">
                    <td className="px-3 py-2 font-semibold">
                      <Link href={`/invoices/${i.id}`} className="text-blue-700 hover:underline dark:text-blue-300">
                        {i.invoiceNumber || '(no #)'}
                      </Link>
                    </td>
                    <td className="px-3 py-2">
                      <Link href={`/loads/${i.loadId}`} className="hover:underline">
                        {i.loadNumber || '(no #)'}
                      </Link>
                    </td>
                    <td className="px-3 py-2">{i.carrierName || 'Unknown'}</td>
                    <td className="px-3 py-2">{i.brokerName || 'Unknown'}</td>
                    <td className="px-3 py-2 text-right">{formatCurrency(invoiceTotal(i))}</td>
                    <td className="px-3 py-2 text-right">{formatCurrency(balance(i))}</td>
                    <td className={`px-3 py-2 ${overdue ? 'font-semibold text-red-700 dark:text-red-400' : ''}`}>{i.dueDate ?? 'Unknown'}</td>
                    <td className="px-3 py-2">
                      <StatusPill tone={s === 'paid' ? 'green' : overdue || s === 'short_paid' ? 'red' : s === 'draft' ? 'slate' : 'amber'}>{overdue ? 'Overdue' : INVOICE_STATE_LABELS[s]}</StatusPill>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </main>
  );
}
