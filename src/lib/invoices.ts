/**
 * Invoice rules: lines, pay-to, "ready to send", totals and payment state. No file or network access here.
 */
import type { Carrier, DocumentStatus } from '@/types/carrier';
import type { DocType } from '@/types/document';
import type { Invoice, InvoiceFields, InvoiceLine } from '@/types/invoice';
import type { LoadFields } from '@/types/loadRecord';
import type { Problem } from '@/types/problem';
import { docState, isUsable } from '@/lib/documents';
import { MONEY_LABELS, moneyCounts } from '@/lib/problems';

const round = (n: number) => Math.round(n * 100) / 100;
let counter = 0;
const lineId = () => `line-${Date.now().toString(36)}-${(counter++).toString(36)}`;

/** Suggested lines from the load and its problems. Problem money only if confirmed in writing; lumper on its own line. */
export function suggestLines(load: Pick<LoadFields, 'call'>, problems: Pick<Problem, 'id' | 'money' | 'title'>[]): { lines: InvoiceLine[]; leftOut: string[] } {
  const r = load.call.rate;
  const lines: InvoiceLine[] = [];
  if (r.isAllIn === 'no' && r.linehaul !== null) {
    lines.push({ id: lineId(), kind: 'linehaul', description: 'Linehaul', amount: r.linehaul, problemId: null });
    if (r.fuelSurcharge !== null) lines.push({ id: lineId(), kind: 'fuel', description: 'Fuel surcharge', amount: r.fuelSurcharge, problemId: null });
  } else if (r.brokerBaseRate !== null) {
    lines.push({ id: lineId(), kind: 'linehaul', description: r.isAllIn === 'yes' ? 'Linehaul (all-in rate, fuel included)' : 'Linehaul (rate)', amount: r.brokerBaseRate, problemId: null });
  }
  if (r.confirmedAdditionalCarrierPay) lines.push({ id: lineId(), kind: 'accessorial', description: 'Confirmed extra pay (per RC)', amount: r.confirmedAdditionalCarrierPay, problemId: null });

  const leftOut: string[] = [];
  for (const p of problems) {
    if (!p.money) continue;
    if (moneyCounts(p)) {
      const kind = p.money.kind === 'lumper' ? 'lumper' : 'accessorial';
      lines.push({ id: lineId(), kind, description: `${MONEY_LABELS[p.money.kind]}${p.money.writtenProof ? ` (approved: ${p.money.writtenProof})` : ''}`, amount: p.money.amount as number, problemId: p.id });
    } else if (p.money.status !== 'denied') {
      leftOut.push(`${MONEY_LABELS[p.money.kind]}${p.money.amount !== null ? ` $${p.money.amount}` : ''}: not confirmed in writing${p.money.kind === 'lumper' ? ' or receipt missing' : ''}`);
    }
  }
  if (r.lumperReimbursement && !lines.some((l) => l.kind === 'lumper')) {
    leftOut.push(`Lumper reimbursement $${r.lumperReimbursement} (from the call): add it once approved in writing and the receipt is in (track it with a Lumper problem)`);
  }
  return { lines, leftOut };
}

export function invoiceTotal(inv: Pick<InvoiceFields, 'lines'>): number {
  return round(inv.lines.reduce((s, l) => s + (Number.isFinite(l.amount) ? l.amount : 0), 0));
}
export function amountPaid(inv: Pick<InvoiceFields, 'payments'>): number {
  return round(inv.payments.reduce((s, p) => s + p.amount, 0));
}
export function balance(inv: Pick<InvoiceFields, 'lines' | 'payments'>): number {
  return round(invoiceTotal(inv) - amountPaid(inv));
}

export type InvoiceState = 'draft' | 'sent' | 'partly_paid' | 'short_paid' | 'paid';
export const INVOICE_STATE_LABELS: Record<InvoiceState, string> = {
  draft: 'Not sent',
  sent: 'Sent, waiting for payment',
  partly_paid: 'Partly paid',
  short_paid: 'Short paid (dispute)',
  paid: 'Paid',
};

export function invoiceState(inv: Pick<InvoiceFields, 'sentAt' | 'lines' | 'payments' | 'shortPaid'>): InvoiceState {
  if (!inv.sentAt) return 'draft';
  const paid = amountPaid(inv);
  if (paid > 0 && balance(inv) <= 0) return 'paid';
  if (inv.shortPaid) return 'short_paid';
  return paid > 0 ? 'partly_paid' : 'sent';
}

export function isInvoiceOverdue(inv: Pick<InvoiceFields, 'sentAt' | 'lines' | 'payments' | 'shortPaid' | 'dueDate'>, today: string): boolean {
  const s = invoiceState(inv);
  return (s === 'sent' || s === 'partly_paid') && Boolean(inv.dueDate) && (inv.dueDate as string) < today;
}

/** Who the broker should pay. Never guesses: unknown factoring status is a blocker. */
export function payToFor(
  carrier: Pick<Carrier, 'companyName' | 'address' | 'usesFactoring' | 'factoringCompany' | 'factoringContact' | 'documents'> | null,
  carrierDocs: { type: DocType; status: DocumentStatus }[]
): { payTo: InvoiceFields['payTo'] | null; warnings: string[] } {
  if (!carrier) return { payTo: null, warnings: ['Link the load to a carrier first'] };
  const has = (t: 'noa' | 'voided_check') => isUsable(docState(carrierDocs, t)) || isUsable(carrier.documents?.[t]?.status ?? 'missing');
  if (carrier.usesFactoring === 'yes') {
    if (!carrier.factoringCompany.trim()) return { payTo: null, warnings: ['Enter the factoring company on the Carriers page'] };
    return {
      payTo: { kind: 'factoring', name: carrier.factoringCompany.trim(), details: carrier.factoringContact.trim() || 'Remit-to details: see the NOA' },
      warnings: has('noa') ? [] : ['NOA (notice of assignment) is not on file for this carrier'],
    };
  }
  if (carrier.usesFactoring === 'no') {
    return {
      payTo: { kind: 'carrier', name: carrier.companyName, details: `${carrier.address.trim() || 'Address unknown'} · Bank details: see the voided check (sent with the invoice)` },
      warnings: has('voided_check') ? [] : ['Voided check is not on file for this carrier'],
    };
  }
  return { payTo: null, warnings: ['Set whether this carrier uses factoring (Carriers page): the app will not guess who gets paid'] };
}

/** What is still missing before the invoice can be sent. Empty = ready to send. */
export function sendBlockers(inv: Pick<InvoiceFields, 'invoiceNumber' | 'lines' | 'payTo'>, loadDocs: { type: DocType; status: DocumentStatus }[]): string[] {
  const out: string[] = [];
  if (!inv.invoiceNumber.trim()) out.push('Invoice number');
  if (invoiceTotal(inv) <= 0) out.push('At least one invoice line with an amount');
  if (!inv.payTo.name.trim()) out.push('Pay to (factoring company or carrier)');
  const need: [DocType, string][] = [
    ['rate_confirmation', 'Rate confirmation'],
    ['bol', 'BOL'],
    ['pod', 'POD (signed, readable)'],
  ];
  if (inv.lines.some((l) => l.kind === 'lumper')) need.push(['lumper_receipt', 'Lumper receipt']);
  for (const [type, label] of need) {
    // The signed copy is the rate confirmation.
    if (type === 'rate_confirmation' && isUsable(docState(loadDocs, 'rate_confirmation_signed'))) continue;
    const st = docState(loadDocs, type);
    if (!isUsable(st)) out.push(`${label}${st === 'needs_replacement' ? ' needs replacement' : ' not uploaded'}`);
  }
  return out;
}

/** True when another invoice of the same carrier already uses this number (case and spaces ignored). */
export function isDuplicateNumber(
  invoices: Pick<Invoice, 'id' | 'carrierId' | 'invoiceNumber'>[],
  carrierId: string | null,
  invoiceNumber: string,
  selfId: string | null = null
): boolean {
  const n = invoiceNumber.trim().toUpperCase();
  return Boolean(n) && invoices.some((i) => i.id !== selfId && i.carrierId === carrierId && (i.invoiceNumber ?? '').trim().toUpperCase() === n);
}

/** Suggests the next number for a carrier, e.g. INV-1001, INV-1002… */
export function suggestInvoiceNumber(invoices: Pick<Invoice, 'carrierId' | 'invoiceNumber'>[], carrierId: string | null): string {
  const nums = invoices
    .filter((i) => i.carrierId === carrierId)
    .map((i) => Number(/(\d+)\s*$/.exec(i.invoiceNumber)?.[1] ?? NaN))
    .filter(Number.isFinite);
  return `INV-${nums.length ? Math.max(...nums) + 1 : 1001}`;
}

/** Due date = sent date + broker payment terms (days). Unknown terms → null (never guessed). */
export function dueDateFor(sentOn: string, termsDays: number | null): string | null {
  if (termsDays === null || !/^\d{4}-\d{2}-\d{2}$/.test(sentOn)) return null;
  const d = new Date(`${sentOn}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + termsDays);
  return d.toISOString().slice(0, 10);
}
