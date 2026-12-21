'use client';

import { useState } from 'react';
import { ChevronDown, FileCheck2, FileWarning, FileX2 } from 'lucide-react';
import { SectionCard } from '@/components/ui/Controls';
import { DOC_TYPE_LABELS, docState, isUsable } from '@/lib/documents';
import { guideFor, loadDocsNeeded } from '@/lib/documentGuide';
import type { DocumentRecord } from '@/types/document';
import type { LoadFields } from '@/types/loadRecord';

/** Every document this load may need: who gives it, when, who signs it, and where to put it. */
export function DocumentGuide({ load, docs }: { load: Pick<LoadFields, 'call' | 'tracking'>; docs: DocumentRecord[] }) {
  const [open, setOpen] = useState<string | null>(null);
  const list = loadDocsNeeded(load);
  const required = list.filter((d) => d.required);
  const onFile = required.filter((d) => isUsable(docState(docs, d.type))).length;
  return (
    <SectionCard title="Document guide" subtitle="Tap a document to see who gives it, when, who signs it and where it goes.">
      <div className="mb-3 flex items-center gap-3">
        <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
          <div className="h-full bg-emerald-500 transition-[width] duration-500" style={{ width: `${(onFile / (required.length || 1)) * 100}%` }} />
        </div>
        <span className="text-xs font-semibold tabular-nums">{onFile} of {required.length} required on file</span>
      </div>
      <ul className="flex flex-col gap-2">
        {list.map((d) => {
          const g = guideFor(d.type === 'rate_confirmation_signed' ? 'rate_confirmation' : d.type);
          const st = docState(docs, d.type);
          const ok = isUsable(st);
          const Icon = ok ? FileCheck2 : d.required ? FileX2 : FileWarning;
          const isOpen = open === d.type;
          return (
            <li key={d.type} className="rounded-lg border border-slate-200 dark:border-slate-800">
              <button
                type="button"
                aria-expanded={isOpen}
                onClick={() => setOpen(isOpen ? null : d.type)}
                className="flex min-h-[44px] w-full items-center gap-2 px-3 py-2 text-left text-sm"
              >
                <Icon className={`h-5 w-5 shrink-0 ${ok ? 'text-emerald-600' : d.required ? 'text-red-600' : 'text-slate-400'}`} aria-hidden="true" />
                <span className="flex-1 font-semibold">{DOC_TYPE_LABELS[d.type]}</span>
                <span className={`text-xs ${ok ? 'text-emerald-700 dark:text-emerald-300' : d.required ? 'text-red-700 dark:text-red-300' : 'text-slate-500'}`}>
                  {ok ? 'On file' : d.required ? 'Required' : d.why}
                </span>
                <ChevronDown className={`h-4 w-4 transition-transform ${isOpen ? 'rotate-180' : ''}`} aria-hidden="true" />
              </button>
              {isOpen && g && (
                <dl className="grid grid-cols-1 gap-x-4 gap-y-1.5 border-t border-slate-100 px-3 py-2 text-sm sm:grid-cols-[110px_1fr] dark:border-slate-800">
                  <dt className="text-xs font-semibold text-slate-500">What it is</dt><dd>{g.what}</dd>
                  <dt className="text-xs font-semibold text-slate-500">Who gives it</dt><dd>{g.from}</dd>
                  <dt className="text-xs font-semibold text-slate-500">When</dt><dd>{g.when}</dd>
                  <dt className="text-xs font-semibold text-slate-500">Who signs</dt><dd>{g.signs}</dd>
                  <dt className="text-xs font-semibold text-slate-500">Where it goes</dt><dd>{g.where}</dd>
                  <dt className="text-xs font-semibold text-slate-500">Watch out</dt><dd className="text-amber-800 dark:text-amber-300">{g.tip}</dd>
                </dl>
              )}
            </li>
          );
        })}
      </ul>
      <p className="mt-3 text-xs text-slate-500">W-9, insurance (COI) and the carrier packet are kept on the Carriers and Brokers pages, not on each load.</p>
    </SectionCard>
  );
}
