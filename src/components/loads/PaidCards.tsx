'use client';

import Link from 'next/link';
import { useState } from 'react';
import { ArrowRight, Building2, Check, FileText, Landmark, PackagePlus, TrendingUp } from 'lucide-react';
import { docState, isUsable } from '@/lib/documents';
import type { Carrier } from '@/types/carrier';
import type { DocumentRecord } from '@/types/document';
import type { LoadRecord } from '@/types/loadRecord';
import { Field, cardClass, outlineClass, primaryClass } from './fields';

/** Session 3: who the broker pays. Saved on the carrier, so it is asked once per carrier. */
export function PayToCard({ carrier, docs, busy, yourName, onSave }: { carrier: Carrier | null; docs: Pick<DocumentRecord, 'type' | 'status'>[]; busy: boolean; yourName: string; onSave: (fields: Partial<Carrier>, reason: string) => void }) {
  const [company, setCompany] = useState(carrier?.factoringCompany ?? '');
  const [contact, setContact] = useState(carrier?.factoringContact ?? '');
  const off = busy || !yourName.trim();
  if (!carrier) return <section className={cardClass}><p className="text-sm">Pick a truck with a carrier in “Load details” first.</p></section>;
  const uses = carrier.usesFactoring;
  const need = uses === 'yes' ? 'noa' : uses === 'no' ? 'voided_check' : null;
  const onFile = need && isUsable(docState(docs, need));
  const options = [
    { value: 'yes', icon: Building2, title: 'Factoring company', text: 'Pays now, takes a fee' },
    { value: 'no', icon: Landmark, title: 'Broker pays directly', text: 'Usually after about 30 days' },
  ] as const;
  return (
    <section className={cardClass}>
      <h3 className="mb-3 font-bold">Who pays {carrier.companyName || 'the carrier'}?</h3>
      <div className="grid gap-3 sm:grid-cols-2">
        {options.map((o) => (
          <button key={o.value} type="button" disabled={off} aria-pressed={uses === o.value} onClick={() => uses !== o.value && onSave({ usesFactoring: o.value }, `Paid by: ${o.title}`)} className={`relative flex flex-col items-start gap-2 rounded-xl border-2 p-4 text-left disabled:opacity-60 ${uses === o.value ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/30' : 'border-slate-300 hover:border-blue-500 dark:border-slate-700'}`}>
            <o.icon className="h-8 w-8 shrink-0" aria-hidden="true" />
            <span><span className="block font-bold">{o.title}</span><span className="text-sm">{o.text}</span></span>
            {uses === o.value && <Check className="absolute right-3 top-3 h-5 w-5 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />}
          </button>
        ))}
      </div>
      <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">Saved for all loads of this carrier.</p>
      {uses === 'yes' && (
        <div className="mt-4 grid items-end gap-3 sm:grid-cols-2">
          <Field label="Factoring company" value={company} onChange={setCompany} />
          <Field label="Where to send invoices" value={contact} placeholder="Email or portal" onChange={setContact} />
          <button type="button" disabled={off || !company.trim() || (company.trim() === carrier.factoringCompany && contact.trim() === carrier.factoringContact)} onClick={() => onSave({ factoringCompany: company.trim(), factoringContact: contact.trim() }, 'Factoring company written down')} className={primaryClass}>Save</button>
        </div>
      )}
      {need && (
        <p className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
          <FileText className={`h-5 w-5 ${onFile ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-600'}`} aria-hidden="true" />
          <strong>{need === 'noa' ? 'Notice of assignment (NOA)' : 'Voided check'}: {onFile ? 'on file' : 'missing'}</strong>
          <Link href={`/carriers?id=${carrier.id}`} className="font-semibold text-blue-700 hover:underline dark:text-blue-300">{onFile ? 'Open' : 'Add it'} in the carrier’s papers</Link>
        </p>
      )}
      {uses === 'no' && <p className="mt-2 text-sm">Send the check to the broker by their secure setup form. Don’t type bank numbers in this app.</p>}
    </section>
  );
}

/** The end of the load: where the truck is empty, and the way to the next one. */
export function NextLoadCard({ load }: { load: LoadRecord }) {
  const drop = [...load.call.stops].reverse().find((s) => s.type === 'delivery');
  const place = load.closing?.emptyLocation || [drop?.city, drop?.state].filter((v) => v?.trim()).join(', ');
  return (
    <section className={cardClass}>
      <h3 className="mb-1 font-bold">Next load</h3>
      <p className="mb-4 text-sm">{place ? <>The truck is empty in <strong>{place}</strong>. Look for a pickup close to there.</> : 'Write down where the truck is empty.'}</p>
      <div className="flex flex-wrap gap-2">
        <Link href="/loads/new" className={primaryClass}><PackagePlus className="h-4 w-4" aria-hidden="true" /> Add the next load <ArrowRight className="h-4 w-4" aria-hidden="true" /></Link>
        <Link href="/market" className={outlineClass}><TrendingUp className="h-4 w-4" aria-hidden="true" /> Check rates</Link>
      </div>
    </section>
  );
}
