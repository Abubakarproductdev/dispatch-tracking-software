import type { DbRecord } from '@/lib/db';

export type InvoiceLineKind = 'linehaul' | 'fuel' | 'accessorial' | 'lumper' | 'other';

export interface InvoiceLine {
  id: string;
  kind: InvoiceLineKind;
  description: string;
  amount: number;
  /** The problem the money came from (detention, layover…), if any. */
  problemId: string | null;
}

export interface InvoicePayment {
  id: string;
  /** Date the money arrived (YYYY-MM-DD). */
  receivedOn: string;
  amount: number;
  from: 'broker' | 'factoring';
  /** Remittance / check / ACH reference. A driver saying "it's paid" is not proof. */
  proof: string;
  recordedBy: string;
  recordedAt: string;
}

export type SentChannel = 'email' | 'broker_portal' | 'factoring_portal' | 'mail';

export interface InvoiceFields {
  invoiceNumber: string;
  loadId: string;
  loadNumber: string;
  carrierId: string | null;
  carrierName: string;
  brokerId: string | null;
  brokerName: string;
  lines: InvoiceLine[];
  /** Who the broker pays: the factoring company (NOA) or the carrier (voided check). */
  payTo: { kind: 'factoring' | 'carrier'; name: string; details: string };
  createdBy: string;
  sentAt: string | null;
  sentTo: 'broker' | 'factoring' | null;
  sentChannel: SentChannel | null;
  sentToAddress: string;
  sentBy: string;
  /** Payment due date (YYYY-MM-DD), from the broker's payment terms. */
  dueDate: string | null;
  payments: InvoicePayment[];
  /** The payer says the payment is final but it is short: a Problem tracks the dispute. */
  shortPaid: boolean;
  shortPaidProblemId: string | null;
  notes: string;
}

export type Invoice = DbRecord & InvoiceFields;
