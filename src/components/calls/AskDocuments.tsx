'use client';

import { useState } from 'react';
import { DOCUMENT_LABELS } from '@/lib/carrierReadiness';
import { ALWAYS_DOCS, DEPENDS_DOCS, suggestedDocs } from '@/lib/calls/carrierFromCall';
import { hasValue, list, str } from '@/lib/calls/engine';
import type { CallData } from '@/types/call';
import type { CarrierDocumentType } from '@/types/carrier';

/** Which documents to ask for, plus a ready message to send. */
export function AskDocuments({ data, onData, company, me }: { data: CallData; onData: (patch: CallData) => void; company: string; me: string }) {
  const [copied, setCopied] = useState('');
  const suggested = suggestedDocs(data);
  const picked = (hasValue(data.docsRequested) ? list(data, 'docsRequested') : []) as CarrierDocumentType[];
  const toggle = (t: CarrierDocumentType) => onData({ docsRequested: picked.includes(t) ? picked.filter((x) => x !== t) : [...picked, t] });

  const message = [
    `Hi ${str(data, 'ownerName') || 'there'},`,
    '',
    `Thanks for your time today. To start finding loads for ${str(data, 'companyName') || 'your company'}, please reply to this email with:`,
    ...picked.map((t) => `- ${DOCUMENT_LABELS[t]}`),
    '',
    'Please send private papers by email only, not by text. We share them only with brokers for loads you approve.',
    '',
    'Thank you,',
    [me, company].filter(Boolean).join(', '),
  ].join('\n');

  const row = (type: CarrierDocumentType, when?: string) => (
    <label key={type} className="flex min-h-[44px] items-start gap-3 py-1.5 text-sm">
      <input type="checkbox" checked={picked.includes(type)} onChange={() => toggle(type)} className="mt-0.5 h-4 w-4 accent-blue-600" />
      <span>
        <span className="font-medium">{DOCUMENT_LABELS[type]}</span>
        {when && <span className="block text-xs text-slate-500 dark:text-slate-400">{when}</span>}
      </span>
    </label>
  );

  return (
    <div className="rounded-lg border border-slate-200 p-4 dark:border-slate-800">
      <button type="button" onClick={() => onData({ docsRequested: suggested })} className="mb-3 min-h-[40px] rounded-lg border border-slate-300 px-3 text-sm font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800">
        Tick what this carrier needs ({suggested.length})
      </button>
      <div className="grid gap-x-6 sm:grid-cols-2">
        <div>
          <p className="text-sm font-semibold">Always</p>
          {ALWAYS_DOCS.map((t) => row(t))}
        </div>
        <div>
          <p className="text-sm font-semibold">Only when it applies</p>
          {DEPENDS_DOCS.map((d) => row(d.type, d.when))}
        </div>
      </div>
      {picked.length > 0 && (
        <details className="mt-3">
          <summary className="cursor-pointer text-sm font-semibold">Email to send</summary>
          <pre className="mt-2 whitespace-pre-wrap rounded-lg bg-slate-50 p-3 font-sans text-sm dark:bg-slate-800/50">{message}</pre>
          <button
            type="button"
            onClick={() => navigator.clipboard.writeText(message).then(() => setCopied('Copied.'), () => setCopied('Could not copy. Select the text instead.'))}
            className="mt-2 min-h-[40px] rounded-lg border border-slate-300 px-3 text-sm font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
          >
            Copy the email
          </button>
          <span role="status" className="ml-2 text-sm text-slate-600 dark:text-slate-400">{copied}</span>
        </details>
      )}
    </div>
  );
}
