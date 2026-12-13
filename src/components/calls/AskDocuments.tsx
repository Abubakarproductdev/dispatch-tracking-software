'use client';

import { useEffect, useState } from 'react';
import { DOCUMENT_LABELS } from '@/lib/carrierReadiness';
import { ALWAYS_DOCS, DEPENDS_DOCS, suggestedDocs } from '@/lib/calls/carrierFromCall';
import { list, str } from '@/lib/calls/engine';
import type { CallData } from '@/types/call';
import type { CarrierDocumentType } from '@/types/carrier';
import { chipClass } from './CallFieldInput';

/** The documents to ask for. The ones this carrier needs are already picked. */
export function AskDocuments({ data, onData, company, me }: { data: CallData; onData: (patch: CallData) => void; company: string; me: string }) {
  const [copied, setCopied] = useState('');
  const [all, setAll] = useState(false);
  const started = data.docsRequested !== undefined;
  const picked = (started ? list(data, 'docsRequested') : suggestedDocs(data)) as CarrierDocumentType[];
  const needed = suggestedDocs(data);
  const toggle = (t: CarrierDocumentType) => onData({ docsRequested: picked.includes(t) ? picked.filter((x) => x !== t) : [...picked, t] });

  // Asking the question means asking for these, so they are written down right away.
  useEffect(() => {
    if (!started) onData({ docsRequested: picked });
  });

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

  return (
    <div className="flex flex-wrap gap-2">
      {[...ALWAYS_DOCS, ...DEPENDS_DOCS].filter((t) => all || needed.includes(t) || picked.includes(t)).map((t) => (
        <button key={t} type="button" aria-pressed={picked.includes(t)} onClick={() => toggle(t)} className={`${chipClass(picked.includes(t))} min-h-[44px]`}>
          {DOCUMENT_LABELS[t]}
        </button>
      ))}
      {!all && <button type="button" onClick={() => setAll(true)} className={`${chipClass(false)} min-h-[44px]`}>More</button>}
      <button
        type="button"
        onClick={() => navigator.clipboard.writeText(message).then(() => setCopied('Copied'), () => setCopied('Could not copy'))}
        className="min-h-[44px] px-2 text-sm font-semibold text-blue-700 hover:underline dark:text-blue-300"
      >
        {copied || 'Copy email'}
      </button>
    </div>
  );
}
