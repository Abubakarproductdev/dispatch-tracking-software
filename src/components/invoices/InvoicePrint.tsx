'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { ArrowLeft, Printer } from 'lucide-react';
import { fetchRecord, fetchRecords } from '@/lib/api';
import { formatCurrency } from '@/lib/calculations';
import { DOC_STATUS_LABELS, DOC_TYPE_LABELS, isUsable } from '@/lib/documents';
import { amountPaid, balance, invoiceTotal } from '@/lib/invoices';
import { routeSummary, withLoadDefaults } from '@/lib/loads';
import { stopTimeText } from '@/lib/loadStages';
import type { DocumentRecord } from '@/types/document';
import type { Invoice } from '@/types/invoice';
import type { LoadRecord } from '@/types/loadRecord';

const PACKAGE: DocumentRecord['type'][] = ['rate_confirmation', 'rate_confirmation_signed', 'bol', 'pod', 'lumper_receipt'];

/** Printable invoice + the list of documents that go with it (/invoices/[id]). */
export function InvoicePrint({ id }: { id: string }) {
  const [data, setData] = useState<{ invoice: Invoice; load: LoadRecord | null; docs: DocumentRecord[] } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      const invoice = await fetchRecord<Invoice>('invoices', id);
      const [load, docs] = await Promise.all([fetchRecord<LoadRecord>('loads', invoice.loadId).catch(() => null), fetchRecords<DocumentRecord>('documents')]);
      setData({
        invoice,
        load: load ? withLoadDefaults(load) : null,
        docs: docs.filter((d) => (d.ownerType === 'load' && d.ownerId === invoice.loadId) || (d.ownerType === 'carrier' && d.ownerId === invoice.carrierId && ['noa', 'voided_check'].includes(d.type))),
      });
    })().catch((e) => setError(e instanceof Error ? e.message : 'Could not load the invoice'));
  }, [id]);

  if (error) return <main className="flex-1 p-6 text-sm text-red-700">{error}</main>;
  if (!data) return <main className="flex-1 p-6 text-sm text-slate-500">Loading invoice…</main>;
  const { invoice: inv, load, docs } = data;
  const hasSigned = docs.some((d) => d.type === 'rate_confirmation_signed');
  // Send the signed rate confirmation, not the unsigned one next to it.
  const attach = docs.filter((d) => !(hasSigned && d.type === 'rate_confirmation')).filter((d) => PACKAGE.includes(d.type) || d.type === (inv.payTo.kind === 'factoring' ? 'noa' : 'voided_check'));
  const issued = inv.sentAt ?? inv.createdAt;

  return (
    <main className="mx-auto w-full max-w-3xl flex-1 bg-white px-6 py-6 text-slate-900">
      <div className="no-print mb-4 flex flex-wrap items-center justify-between gap-2">
        <Link href={`/loads/${inv.loadId}`} className="inline-flex items-center gap-1 text-sm font-semibold text-blue-700">
          <ArrowLeft className="h-4 w-4" aria-hidden /> Back to the load
        </Link>
        <button type="button" onClick={() => window.print()} className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-2 text-sm font-semibold text-white">
          <Printer className="h-4 w-4" aria-hidden /> Print / save as PDF
        </button>
      </div>
      {!inv.sentAt && <p className="no-print mb-4 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">Draft: not recorded as sent yet.</p>}

      <article className="flex flex-col gap-6 text-sm">
        <header className="flex items-end justify-between border-b-2 border-slate-900 pb-2">
          <div>
            <p className="text-xs font-bold uppercase tracking-widest text-slate-500">Invoice</p>
            <h1 className="text-2xl font-bold">{inv.invoiceNumber || '(no number)'}</h1>
          </div>
          <div className="text-right">
            <p>Date: {new Date(issued).toLocaleDateString('en-US')}</p>
            <p>Due: {inv.dueDate ?? 'Unknown'}</p>
          </div>
        </header>

        <section className="grid grid-cols-2 gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">From (carrier)</p>
            <p className="font-semibold">{inv.carrierName || 'Unknown'}</p>
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Bill to (broker)</p>
            <p className="font-semibold">{inv.brokerName || 'Unknown'}</p>
          </div>
          <div className="col-span-2 rounded-lg border-2 border-slate-900 p-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Please pay to</p>
            <p className="font-bold">
              {inv.payTo.name || 'Not set'} {inv.payTo.kind === 'factoring' ? '(factoring company: see the notice of assignment)' : ''}
            </p>
            <p>{inv.payTo.details}</p>
          </div>
        </section>

        <section>
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Load</p>
          <p className="font-semibold">Load # {inv.loadNumber || 'Unknown'}</p>
          {load && (
            <>
              <p>{routeSummary(load.call)}</p>
              {load.call.stops.map((s, i) => (
                <p key={s.id} className="text-xs">
                  {i + 1}. {s.type === 'pickup' ? 'Pickup' : 'Delivery'}: {[s.facilityName, s.city, s.state].filter((x) => x.trim()).join(', ') || 'Unknown'} · {stopTimeText(s)}
                </p>
              ))}
            </>
          )}
        </section>

        <table className="w-full">
          <thead>
            <tr className="border-b-2 border-slate-900 text-left text-xs uppercase">
              <th className="py-1">Description</th>
              <th className="py-1 text-right">Amount</th>
            </tr>
          </thead>
          <tbody>
            {inv.lines.map((l) => (
              <tr key={l.id} className="border-b border-slate-200">
                <td className="py-1.5">{l.description}</td>
                <td className="py-1.5 text-right">{formatCurrency(l.amount)}</td>
              </tr>
            ))}
            <tr className="text-base font-bold">
              <td className="py-2">Total due</td>
              <td className="py-2 text-right">{formatCurrency(invoiceTotal(inv))}</td>
            </tr>
            {inv.payments.length > 0 && (
              <>
                <tr>
                  <td className="py-1">Paid</td>
                  <td className="py-1 text-right">{formatCurrency(amountPaid(inv))}</td>
                </tr>
                <tr className="font-bold">
                  <td className="py-1">Balance</td>
                  <td className="py-1 text-right">{formatCurrency(balance(inv))}</td>
                </tr>
              </>
            )}
          </tbody>
        </table>

        <section className="break-inside-avoid">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Attached documents</p>
          <ul className="list-disc pl-5">
            {attach.length === 0 && <li>None on file</li>}
            {attach.map((d) => (
              <li key={d.id}>
                {DOC_TYPE_LABELS[d.type]}: {d.fileName}
                {!isUsable(d.status) && ` (${DOC_STATUS_LABELS[d.status]})`}
                <a href={`/api/files/${d.id}`} target="_blank" rel="noreferrer" className="no-print ml-2 text-blue-700 underline">
                  Open
                </a>
              </li>
            ))}
          </ul>
          <p className="no-print mt-1 text-xs text-slate-500">Send these files together with the invoice PDF.</p>
        </section>
      </article>
    </main>
  );
}
