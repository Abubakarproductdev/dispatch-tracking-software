'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  ArrowRight, Ban, Bed, Camera, MessageSquare, Phone, Zap, CalendarX, Check, Clock, Construction, Copy, DoorClosed, Hourglass, PackageMinus, PackageOpen, PackageX,
  PhoneOff, Scale, Siren, Snowflake, Thermometer, Truck, Users, Wrench, CircleX, type LucideIcon,
} from 'lucide-react';
import { PageHeader } from '@/components/records/RecordParts';
import { SITUATIONS, situationText, type SolverIcon } from '@/lib/problemSolver';

const ICONS: Record<SolverIcon, LucideIcon> = {
  clock: Clock, wrench: Wrench, siren: Siren, snow: Snowflake, roadblock: Construction, bed: Bed, door: DoorClosed, box: PackageOpen,
  phone: PhoneOff, scale: Scale, truck: Truck, x: CircleX, hourglass: Hourglass, users: Users, damage: PackageX, missing: PackageMinus,
  ban: Ban, thermo: Thermometer, calendar: CalendarX,
};

function Part({ icon: Icon, title, children, tone = 'slate' }: { icon: LucideIcon; title: string; children: React.ReactNode; tone?: 'slate' | 'red' }) {
  return (
    <section className={`rounded-xl border p-4 ${tone === 'red' ? 'border-red-300 bg-red-50/60 dark:border-red-900 dark:bg-red-950/30' : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900'}`}>
      <h3 className="mb-2 flex items-center gap-2 text-sm font-bold">
        <Icon className={`h-5 w-5 ${tone === 'red' ? 'text-red-600 dark:text-red-400' : 'text-blue-600 dark:text-blue-400'}`} aria-hidden="true" />
        {title}
      </h3>
      {children}
    </section>
  );
}

/** Pick what went wrong; get what to do, who to call and what to say. No AI: fixed playbooks. */
export function ProblemSolver() {
  const params = useSearchParams();
  const loadId = params.get('load');
  const loadNumber = params.get('loadNumber') ?? '';
  const [picked, setPicked] = useState<string>(params.get('situation') ?? SITUATIONS[0].id);
  const [copied, setCopied] = useState(false);
  const s = SITUATIONS.find((x) => x.id === picked) ?? SITUATIONS[0];
  const Icon = ICONS[s.icon];
  const message = situationText(s, loadNumber);

  return (
    <main className="mx-auto w-full max-w-[1400px] flex-1 px-4 py-6 sm:px-6">
      <PageHeader title="Problem solver" note="Safety and the law always come first." description="Pick what happened. Each playbook says what to do, who to call, what to say and what proof to keep." />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[320px_minmax(0,1fr)]">
        <nav aria-label="Situations" className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-2">
          {SITUATIONS.map((x) => {
            const I = ICONS[x.icon];
            const on = x.id === s.id;
            return (
              <button
                key={x.id}
                type="button"
                aria-current={on ? 'true' : undefined}
                onClick={() => {
                  setPicked(x.id);
                  setCopied(false);
                }}
                className={`flex min-h-[72px] flex-col items-start gap-1 rounded-xl border p-2.5 text-left text-xs font-semibold transition-colors ${
                  on ? 'border-blue-600 bg-blue-50 text-blue-900 dark:bg-blue-950/50 dark:text-blue-100' : 'border-slate-200 bg-white hover:border-slate-400 dark:border-slate-800 dark:bg-slate-900'
                }`}
              >
                <I className={`h-5 w-5 ${x.urgent ? 'text-red-600' : 'text-slate-500'}`} aria-hidden="true" />
                {x.title}
              </button>
            );
          })}
        </nav>

        <article className="flex min-w-0 flex-col gap-3">
          <header className="flex flex-wrap items-center gap-3">
            <span className={`flex h-12 w-12 items-center justify-center rounded-xl ${s.urgent ? 'bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300' : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200'}`}>
              <Icon className="h-7 w-7" aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-xl font-bold">{s.title}</h2>
              <p className="text-sm text-slate-600 dark:text-slate-400">{s.happened}</p>
              {s.urgent && <p className="text-xs font-bold uppercase text-red-700 dark:text-red-300">Safety or legal: act now</p>}
            </div>
            <Link
              href={`/problems?new=1&type=${s.logAs}${loadId ? `&load=${encodeURIComponent(loadId)}` : ''}`}
              className="ml-auto inline-flex min-h-[40px] items-center rounded-lg bg-blue-600 px-4 text-sm font-semibold text-white hover:bg-blue-700"
            >
              Log this problem{loadNumber ? ` on load ${loadNumber}` : ''}
            </Link>
          </header>
          <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
            <Part icon={Zap} title="Do now" tone={s.urgent ? 'red' : 'slate'}>
              <ol className="list-decimal pl-5 text-sm">{s.now.map((x) => <li key={x}>{x}</li>)}</ol>
            </Part>
            <Part icon={Phone} title="Call"><ul className="list-disc pl-5 text-sm">{s.contact.map((x) => <li key={x}>{x}</li>)}</ul></Part>
            <Part icon={MessageSquare} title="Say this">
              <pre className="whitespace-pre-wrap rounded bg-slate-50 p-2 font-sans text-sm dark:bg-slate-950">{message}</pre>
              <button
                type="button"
                onClick={() => void navigator.clipboard.writeText(message).then(() => setCopied(true), () => undefined)}
                className="mt-2 inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-300 px-3 text-xs font-semibold dark:border-slate-700"
              >
                {copied ? <Check className="h-4 w-4 text-emerald-600" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />} {copied ? 'Copied' : 'Copy message'}
              </button>
              <p className="mt-1 text-xs text-slate-500">Fill in every ___ before you send it.</p>
            </Part>
            <Part icon={Camera} title="Keep as proof"><ul className="list-disc pl-5 text-sm">{s.evidence.map((x) => <li key={x}>{x}</li>)}</ul></Part>
            <Part icon={ArrowRight} title="Then"><ul className="list-disc pl-5 text-sm">{s.next.map((x) => <li key={x}>{x}</li>)}</ul></Part>
          </div>
        </article>
      </div>
    </main>
  );
}
