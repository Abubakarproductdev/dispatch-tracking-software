/**
 * Delivery and closing checklist. A load is closed only when the required documents are on file,
 * or an exception is recorded with a reason and the name of who allowed it. Pure.
 */
import { loadDocsNeeded } from '@/lib/documentGuide';
import { DOC_TYPE_LABELS, docState, isUsable } from '@/lib/documents';
import { hasStatus } from '@/lib/tracking';
import type { LoadClosing, LoadFields } from '@/types/loadRecord';

export interface ClosingItem {
  id: string;
  label: string;
  done: boolean;
  /** A missing document that an allowed exception can stand in for. */
  document: boolean;
  hint: string;
}

type Docs = { type: string; status: 'missing' | 'requested' | 'received' | 'checked' | 'needs_replacement' }[];

export function closingChecklist(
  load: Pick<LoadFields, 'call' | 'tracking'>,
  docs: Docs,
  closing: Pick<LoadClosing, 'emptyLocation' | 'paymentTerms'>,
  openBlockingProblems: string[]
): ClosingItem[] {
  const items: ClosingItem[] = [
    { id: 'delivered', label: 'Delivery recorded', done: hasStatus(load, 'delivered'), document: false, hint: 'Record “Delivered” under Track the driver.' },
    ...loadDocsNeeded(load)
      .filter((d) => d.required)
      .map((d) => ({
        id: `doc.${d.type}`,
        label: `${DOC_TYPE_LABELS[d.type]} on file`,
        done: isUsable(docState(docs as never, d.type)),
        document: true,
        hint: `Upload it on the Documents tab and set it to Received or Checked (${d.why}).`,
      })),
    { id: 'problems', label: 'No open problem that stops closing', done: openBlockingProblems.length === 0, document: false, hint: openBlockingProblems.length ? `Close first: ${openBlockingProblems.join(', ')}` : '' },
    { id: 'empty', label: 'Where the truck is empty', done: closing.emptyLocation.trim().length > 1, document: false, hint: 'Write the city where the truck is now empty, for the next load.' },
    { id: 'terms', label: 'Payment terms written down', done: closing.paymentTerms.trim().length > 1, document: false, hint: 'e.g. “Net 30” or “Quick pay 2%, 2 days”.' },
  ];
  return items;
}

/** Why the load cannot be closed yet. Empty = it can be closed. */
export function closingBlockers(items: ClosingItem[], exception: LoadClosing['exception']): string[] {
  const exceptionOk = Boolean(exception && exception.reason.trim().length >= 5 && exception.authorizedBy.trim());
  return items.filter((i) => !i.done && !(i.document && exceptionOk)).map((i) => `${i.label}: ${i.hint}`);
}
