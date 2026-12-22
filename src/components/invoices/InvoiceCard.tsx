'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Plus, Printer, Trash2 } from 'lucide-react';
import { SectionCard } from '@/components/ui/Controls';
import { StatusPill } from '@/components/records/RecordParts';
import { saveChanges, saveNewRecord } from '@/lib/api';
import { formatCurrency } from '@/lib/calculations';
import { todayLocal } from '@/lib/carrierReadiness';
import {
  INVOICE_STATE_LABELS,
  amountPaid,
  balance,
  dueDateFor,
  invoiceState,
  invoiceTotal,
  isInvoiceOverdue,
  payToFor,
  sendBlockers,
  suggestInvoiceNumber,
  suggestLines,
} from '@/lib/invoices';
import { newProblem } from '@/lib/problems';
import type { Broker } from '@/types/broker';
import type { Carrier, DocumentStatus } from '@/types/carrier';
import type { DocType } from '@/types/document';
import type { Invoice, InvoiceFields, InvoiceLine, InvoicePayment, SentChannel } from '@/types/invoice';
import type { LoadRecord } from '@/types/loadRecord';
import type { Problem } from '@/types/problem';

const fieldClass = 'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950';
const labelClass = 'mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500';
const CHANNELS: Record<SentChannel, string> = { email: 'Email', broker_portal: 'Broker portal', factoring_portal: 'Factoring portal', mail: 'Mail' };
const num = (v: string) => (v.trim() === '' || !Number.isFinite(Number(v)) ? null : Number(v));

export function InvoiceCard({
  load,
  invoice,
  allInvoices,
  carrier,
  carrierDocs,
  broker,
  problems,
  loadDocs,
  yourName,
  part = 'all',
  onSaved,
}: {
  load: LoadRecord;
  invoice: Invoice | null;
  allInvoices: Invoice[];
  carrier: Carrier | null;
  carrierDocs: { type: DocType; status: DocumentStatus }[];
  broker: Broker | null;
  problems: Problem[];
  loadDocs: { type: DocType; status: DocumentStatus }[];
  yourName: string;
  /** Which step it is shown in: make it, send it, or write down the money. */
  part?: 'all' | 'make' | 'send' | 'money';
  /** Called after any save, so the page can refresh and move the load's stage on. */
  onSaved: (invoice: Invoice, reason: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async (work: () => Promise<Invoice>, reason: string) => {
    if (!yourName.trim()) return setError('Enter your name at the top of the page first.');
    setBusy(true);
    setError(null);
    try {
      onSaved(await work(), reason);
    } catch (e) {
      setError(`Not saved: ${e instanceof Error ? e.message : 'unknown error'}`);
    } finally {
      setBusy(false);
    }
  };
  const by = (reason: string) => `${reason} (by ${yourName.trim()})`;
  const update = (fields: Partial<InvoiceFields>, reason: string) => run(() => saveChanges<Invoice>('invoices', invoice!.id, fields, by(reason)), reason);

  const { payTo, warnings } = payToFor(carrier, carrierDocs);
  const suggestion = suggestLines(load, problems);

  if (!invoice) {
    const create = () =>
      run(() => {
        const fields: InvoiceFields = {
          invoiceNumber: suggestInvoiceNumber(allInvoices, load.carrierId),
          loadId: load.id,
          loadNumber: load.brokerLoadNumber,
          carrierId: load.carrierId,
          carrierName: load.carrierName,
          brokerId: load.brokerId,
          brokerName: load.brokerName,
          lines: suggestion.lines,
          payTo: payTo ?? { kind: 'carrier', name: '', details: '' },
          createdBy: yourName.trim(),
          sentAt: null,
          sentTo: null,
          sentChannel: null,
          sentToAddress: '',
          sentBy: '',
          dueDate: null,
          payments: [],
          shortPaid: false,
          shortPaidProblemId: null,
          notes: '',
        };
        return saveNewRecord<Invoice>('invoices', fields as unknown as Record<string, unknown>, by('Invoice started'));
      }, 'Invoice started');
    return (
      <SectionCard title="Invoice" subtitle="Made from the load, its RC and confirmed extra charges.">
        <div className="flex flex-col gap-2 text-sm">
          <p className="text-slate-600 dark:text-slate-300">No invoice yet for this load.</p>
          <button type="button" disabled={busy} onClick={() => void create()} className="self-start rounded-lg bg-blue-600 px-3 py-2 font-semibold text-white hover:bg-blue-700 disabled:opacity-50">
            Make invoice
          </button>
          {error && <p role="alert" className="text-xs text-red-700 dark:text-red-400">{error}</p>}
        </div>
      </SectionCard>
    );
  }

  const state = invoiceState(invoice);
  const today = todayLocal();
  const overdue = isInvoiceOverdue(invoice, today);
  const draft = state === 'draft';
  const blockers = sendBlockers(invoice, loadDocs);

  return (
    <SectionCard
      title={`Invoice ${invoice.invoiceNumber || '(no number)'}`}
      note={`Pay to: ${invoice.payTo.name || 'not set'}`}
      rightSlot={<StatusPill tone={state === 'paid' ? 'green' : overdue || state === 'short_paid' ? 'red' : draft ? 'slate' : 'amber'}>{overdue ? 'Overdue' : INVOICE_STATE_LABELS[state]}</StatusPill>}
    >
      <div className="flex flex-col gap-4 text-sm">
        {draft && part !== 'all' && part !== 'make' ? (
          <p className="text-2xl font-bold tabular-nums">{formatCurrency(invoiceTotal(invoice))}</p>
        ) : draft ? (
          <DraftEditor
            key={invoice.updatedAt}
            invoice={invoice}
            payTo={payTo}
            warnings={warnings}
            leftOut={suggestion.leftOut}
            busy={busy}
            onUpdate={update}
          />
        ) : (
          <SentView invoice={invoice} />
        )}

        <div className="flex flex-wrap gap-2">
          <Link href={`/invoices/${invoice.id}`} target="_blank" className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-2 font-semibold hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800">
            <Printer className="h-4 w-4" aria-hidden /> Open / print invoice package
          </Link>
        </div>

        {draft && part === 'money' && <p>Not sent yet. Send it in the step before.</p>}
        {draft && (part === 'all' || part === 'send') && (
          <SendForm
            invoice={invoice}
            broker={broker}
            blockers={blockers}
            busy={busy}
            onSend={(fields) => void update({ ...fields, sentBy: yourName.trim() }, `Invoice sent to ${fields.sentTo === 'factoring' ? 'factoring company' : 'broker'} by ${CHANNELS[fields.sentChannel as SentChannel]}${fields.sentToAddress ? ` (${fields.sentToAddress})` : ''}`)}
          />
        )}

        {!draft && (part === 'all' || part === 'money') && (
          <PaymentForm
            invoice={invoice}
            yourName={yourName}
            busy={busy}
            onAddPayment={(p) => void update({ payments: [...invoice.payments, p] }, `Payment recorded: ${formatCurrency(p.amount)} from ${p.from} (proof: ${p.proof})`)}
            onShortPaid={() =>
              void run(async () => {
                const owed = balance(invoice);
                const problem = await saveNewRecord<Problem>(
                  'problems',
                  {
                    ...newProblem('short_paid', {
                      loadId: load.id,
                      loadNumber: load.brokerLoadNumber,
                      carrierId: load.carrierId,
                      carrierName: load.carrierName,
                      truckId: load.truckId,
                      reportedBy: yourName.trim(),
                      reportedAt: new Date().toISOString(),
                      location: '',
                      description: `Invoice ${invoice.invoiceNumber}: invoiced ${formatCurrency(invoiceTotal(invoice))}, paid ${formatCurrency(amountPaid(invoice))}, still owed ${formatCurrency(owed)}.`,
                      owner: yourName.trim(),
                      dueAt: new Date(Date.now() + 3 * 86_400_000).toISOString(),
                    }),
                  } as unknown as Record<string, unknown>,
                  by(`Short pay dispute opened for invoice ${invoice.invoiceNumber}`)
                );
                return saveChanges<Invoice>('invoices', invoice.id, { shortPaid: true, shortPaidProblemId: problem.id }, by(`Marked short paid: ${formatCurrency(owed)} still owed; dispute opened`));
              }, 'Short paid')
            }
          />
        )}
        {!draft && state !== 'paid' && (
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              const why = window.prompt('Why does the sent invoice need a correction? (The old version stays in the change log.)');
              if (why?.trim()) void update({ sentAt: null, sentTo: null, sentChannel: null, sentBy: '' }, `Invoice reopened for correction: ${why.trim()}`);
            }}
            className="self-start text-xs font-semibold text-slate-600 hover:underline dark:text-slate-300"
          >
            Correct this invoice (unsend)
          </button>
        )}
        {error && <p role="alert" className="text-xs text-red-700 dark:text-red-400">{error}</p>}
      </div>
    </SectionCard>
  );
}

function DraftEditor({
  invoice,
  payTo,
  warnings,
  leftOut,
  busy,
  onUpdate,
}: {
  invoice: Invoice;
  payTo: InvoiceFields['payTo'] | null;
  warnings: string[];
  leftOut: string[];
  busy: boolean;
  onUpdate: (fields: Partial<InvoiceFields>, reason: string) => void;
}) {
  const [number, setNumber] = useState(invoice.invoiceNumber);
  const [lines, setLines] = useState(invoice.lines.map((l) => ({ ...l, amountText: String(l.amount) })));
  const dirty = JSON.stringify(lines.map(({ amountText, ...l }) => ({ ...l, amount: num(amountText) ?? 0 }))) !== JSON.stringify(invoice.lines);

  const saveLines = () => {
    const clean: InvoiceLine[] = lines.map(({ amountText, ...l }) => ({ ...l, amount: num(amountText) ?? 0 }));
    onUpdate({ lines: clean }, 'Invoice lines changed');
  };

  return (
    <div className="flex flex-col gap-3">
      <label className="max-w-xs">
        <span className={labelClass}>Invoice number (unique per carrier)</span>
        <input value={number} onChange={(e) => setNumber(e.target.value)} onBlur={() => number.trim() !== invoice.invoiceNumber && onUpdate({ invoiceNumber: number.trim() }, `Invoice number set to ${number.trim()}`)} className={fieldClass} />
      </label>

      <div>
        <h3 className={labelClass}>Lines</h3>
        <ul className="flex flex-col gap-2">
          {lines.map((l, i) => (
            <li key={l.id} className="flex items-center gap-2">
              <input
                aria-label="Description"
                value={l.description}
                onChange={(e) => setLines((x) => x.map((y, j) => (j === i ? { ...y, description: e.target.value } : y)))}
                className={`${fieldClass} flex-1`}
              />
              <input
                aria-label="Amount"
                value={l.amountText}
                inputMode="decimal"
                onChange={(e) => setLines((x) => x.map((y, j) => (j === i ? { ...y, amountText: e.target.value } : y)))}
                className={`${fieldClass} w-28 text-right`}
              />
              {l.kind === 'lumper' && <span className="text-xs text-slate-500">own line</span>}
              <button type="button" aria-label="Remove line" onClick={() => setLines((x) => x.filter((_, j) => j !== i))} className="text-slate-400 hover:text-red-600">
                <Trash2 className="h-4 w-4" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => setLines((x) => [...x, { id: `line-${Date.now()}`, kind: 'other', description: '', amount: 0, amountText: '', problemId: null }])}
            className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 dark:text-blue-300"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden /> Add line
          </button>
          {dirty && (
            <button type="button" disabled={busy} onClick={saveLines} className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50">
              Save lines
            </button>
          )}
          <span className="ml-auto font-semibold">Total {formatCurrency(invoiceTotal({ lines: lines.map((l) => ({ ...l, amount: num(l.amountText) ?? 0 })) }))}</span>
        </div>
        {leftOut.length > 0 && (
          <div className="mt-2 rounded-lg border border-amber-200 bg-amber-50 p-2 text-xs text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
            <p className="font-semibold">Not included (only money the broker confirmed in writing goes on the invoice):</p>
            <ul className="list-disc pl-4">
              {leftOut.map((x) => (
                <li key={x}>{x}</li>
              ))}
            </ul>
          </div>
        )}
      </div>

      <div>
        <h3 className={labelClass}>Pay to</h3>
        <p>
          <b>{invoice.payTo.name || 'Not set'}</b> {invoice.payTo.kind === 'factoring' ? '(factoring company)' : '(carrier)'}
        </p>
        <p className="text-xs text-slate-600 dark:text-slate-300">{invoice.payTo.details}</p>
        {payTo && JSON.stringify(payTo) !== JSON.stringify(invoice.payTo) && (
          <button type="button" disabled={busy} onClick={() => onUpdate({ payTo }, `Pay to set to ${payTo.name}`)} className="mt-1 text-xs font-semibold text-blue-700 hover:underline dark:text-blue-300">
            Use the carrier’s current details: {payTo.name}
          </button>
        )}
        {warnings.map((w) => (
          <p key={w} className="text-xs text-amber-700 dark:text-amber-300">
            {w}
          </p>
        ))}
      </div>
    </div>
  );
}

function SentView({ invoice }: { invoice: Invoice }) {
  return (
    <div className="flex flex-col gap-2">
      <table className="w-full text-sm">
        <tbody>
          {invoice.lines.map((l) => (
            <tr key={l.id} className="border-b border-slate-100 dark:border-slate-800">
              <td className="py-1">{l.description}</td>
              <td className="py-1 text-right">{formatCurrency(l.amount)}</td>
            </tr>
          ))}
          <tr className="font-semibold">
            <td className="py-1">Total</td>
            <td className="py-1 text-right">{formatCurrency(invoiceTotal(invoice))}</td>
          </tr>
          <tr>
            <td className="py-1">Paid</td>
            <td className="py-1 text-right">{formatCurrency(amountPaid(invoice))}</td>
          </tr>
          <tr className="font-semibold">
            <td className="py-1">Balance</td>
            <td className="py-1 text-right">{formatCurrency(balance(invoice))}</td>
          </tr>
        </tbody>
      </table>
      <p className="text-xs text-slate-600 dark:text-slate-300">
        Sent {invoice.sentAt && new Date(invoice.sentAt).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })} by {invoice.sentBy} to{' '}
        {invoice.sentTo === 'factoring' ? 'factoring company' : 'broker'} via {invoice.sentChannel ? CHANNELS[invoice.sentChannel] : 'Unknown'}
        {invoice.sentToAddress && ` (${invoice.sentToAddress})`} · due {invoice.dueDate ?? 'Unknown'}
      </p>
      {invoice.payments.length > 0 && (
        <ul className="text-xs">
          {invoice.payments.map((p) => (
            <li key={p.id}>
              {p.receivedOn}: {formatCurrency(p.amount)} from {p.from === 'factoring' ? 'factoring company' : 'broker'} · proof {p.proof} · recorded by {p.recordedBy}
            </li>
          ))}
        </ul>
      )}
      {invoice.shortPaidProblemId && (
        <Link href={`/problems?id=${invoice.shortPaidProblemId}`} className="text-xs font-semibold text-red-700 hover:underline dark:text-red-400">
          Short pay dispute (open the problem)
        </Link>
      )}
    </div>
  );
}

function SendForm({ invoice, broker, blockers, busy, onSend }: { invoice: Invoice; broker: Broker | null; blockers: string[]; busy: boolean; onSend: (f: Partial<InvoiceFields>) => void }) {
  const factoring = invoice.payTo.kind === 'factoring';
  const [sentTo, setSentTo] = useState<'broker' | 'factoring'>(factoring ? 'factoring' : 'broker');
  const [channel, setChannel] = useState<SentChannel>(factoring ? 'factoring_portal' : 'email');
  const [address, setAddress] = useState<string>(factoring ? '' : String(broker?.invoiceSendTo ?? ''));
  const [sentOn, setSentOn] = useState(todayLocal());
  const terms = broker?.paymentTermsDays ?? null;
  const [due, setDue] = useState(dueDateFor(todayLocal(), terms) ?? '');

  return (
    <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
      <h3 className="mb-2 font-semibold">Send</h3>
      {blockers.length > 0 && (
        <div className="mb-2 text-xs text-red-700 dark:text-red-400">
          <p className="font-semibold">Not ready to send. Missing:</p>
          <ul className="list-disc pl-4">
            {blockers.map((b) => (
              <li key={b}>{b}</li>
            ))}
          </ul>
        </div>
      )}
      <div className="grid gap-2 sm:grid-cols-2">
        <label>
          <span className={labelClass}>Sent to</span>
          <select value={sentTo} onChange={(e) => setSentTo(e.target.value as 'broker' | 'factoring')} className={fieldClass}>
            <option value="broker">Broker (direct pay)</option>
            <option value="factoring">Factoring company</option>
          </select>
        </label>
        <label>
          <span className={labelClass}>How</span>
          <select value={channel} onChange={(e) => setChannel(e.target.value as SentChannel)} className={fieldClass}>
            {Object.entries(CHANNELS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span className={labelClass}>Email / portal / address</span>
          <input value={address} onChange={(e) => setAddress(e.target.value)} className={fieldClass} />
        </label>
        <label>
          <span className={labelClass}>Sent on</span>
          <input
            type="date"
            value={sentOn}
            onChange={(e) => {
              setSentOn(e.target.value);
              const d = dueDateFor(e.target.value, terms);
              if (d) setDue(d);
            }}
            className={fieldClass}
          />
        </label>
        <label>
          <span className={labelClass}>Due date {terms !== null ? `(${terms}-day terms)` : '(broker terms unknown)'}</span>
          <input type="date" value={due} onChange={(e) => setDue(e.target.value)} className={fieldClass} />
        </label>
      </div>
      <button
        type="button"
        disabled={busy || blockers.length > 0}
        onClick={() =>
          onSend({
            sentTo,
            sentChannel: channel,
            sentToAddress: address.trim(),
            sentAt: sentOn === todayLocal() ? new Date().toISOString() : new Date(`${sentOn}T12:00:00`).toISOString(),
            sentBy: '',
            dueDate: due || null,
          })
        }
        className="mt-2 rounded-lg bg-emerald-600 px-3 py-2 font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
      >
        I sent the invoice
      </button>
    </div>
  );
}

function PaymentForm({ invoice, yourName, busy, onAddPayment, onShortPaid }: { invoice: Invoice; yourName: string; busy: boolean; onAddPayment: (p: InvoicePayment) => void; onShortPaid: () => void }) {
  const [amount, setAmount] = useState('');
  const [receivedOn, setReceivedOn] = useState(todayLocal());
  const [from, setFrom] = useState<'broker' | 'factoring'>(invoice.payTo.kind === 'factoring' ? 'factoring' : 'broker');
  const [proof, setProof] = useState('');
  const [error, setError] = useState<string | null>(null);
  const owed = balance(invoice);
  if (owed <= 0) return null;

  const add = () => {
    const a = num(amount);
    if (a === null || a <= 0) return setError('Enter the amount received.');
    if (!proof.trim()) return setError('Enter the remittance / check / ACH reference. A driver saying “it’s paid” is not proof.');
    setError(null);
    onAddPayment({ id: crypto.randomUUID(), receivedOn, amount: a, from, proof: proof.trim(), recordedBy: yourName.trim(), recordedAt: new Date().toISOString() });
    setAmount('');
    setProof('');
  };

  return (
    <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
      <h3 className="mb-2 font-semibold">Record a payment ({formatCurrency(owed)} still owed)</h3>
      <div className="grid gap-2 sm:grid-cols-2">
        <label>
          <span className={labelClass}>Amount ($)</span>
          <input value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" placeholder={String(owed)} className={fieldClass} />
        </label>
        <label>
          <span className={labelClass}>Received on</span>
          <input type="date" value={receivedOn} onChange={(e) => setReceivedOn(e.target.value)} className={fieldClass} />
        </label>
        <label>
          <span className={labelClass}>Paid by</span>
          <select value={from} onChange={(e) => setFrom(e.target.value as 'broker' | 'factoring')} className={fieldClass}>
            <option value="broker">Broker</option>
            <option value="factoring">Factoring company</option>
          </select>
        </label>
        <label>
          <span className={labelClass}>Proof (remittance / check / ACH #)</span>
          <input value={proof} onChange={(e) => setProof(e.target.value)} className={fieldClass} />
        </label>
      </div>
      <div className="mt-2 flex flex-wrap gap-2">
        <button type="button" disabled={busy} onClick={add} className="rounded-lg bg-blue-600 px-3 py-2 font-semibold text-white hover:bg-blue-700 disabled:opacity-50">
          Record payment
        </button>
        {invoice.payments.length > 0 && !invoice.shortPaid && (
          <button type="button" disabled={busy} onClick={onShortPaid} className="rounded-lg border border-red-300 px-3 py-2 font-semibold text-red-700 disabled:opacity-50 dark:border-red-800 dark:text-red-400">
            Payer says this is final: mark short paid
          </button>
        )}
      </div>
      {error && <p role="alert" className="mt-1 text-xs text-red-700 dark:text-red-400">{error}</p>}
    </div>
  );
}
