'use client';

/** The page title and the small status pill, shared by the pages. */
import { useState, type ReactNode } from 'react';
import { InfoButton } from '@/components/ui/Controls';

export function PageHeader({ title, description, note, action }: { title: string; description?: string; /** Always visible. */ note?: string; action?: ReactNode }) {
  const [showInfo, setShowInfo] = useState(false);
  return (
    <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
      <div>
        <div className="flex items-center gap-1">
          <h1 className="text-2xl font-semibold">{title}</h1>
          {description && <InfoButton open={showInfo} onToggle={() => setShowInfo((v) => !v)} about={title} />}
        </div>
        {note && <p className="text-sm text-slate-600 dark:text-slate-400">{note}</p>}
        {description && showInfo && <p className="mt-1 max-w-prose text-sm text-slate-600 dark:text-slate-400">{description}</p>}
      </div>
      {action}
    </div>
  );
}

/** Small status pill (text + colour). */
export function StatusPill({ tone, children }: { tone: 'green' | 'amber' | 'red' | 'slate'; children: ReactNode }) {
  const tones = {
    green: 'bg-emerald-50 text-emerald-800 ring-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:ring-emerald-900',
    amber: 'bg-amber-50 text-amber-800 ring-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:ring-amber-900',
    red: 'bg-red-50 text-red-800 ring-red-200 dark:bg-red-950/50 dark:text-red-300 dark:ring-red-900',
    slate: 'bg-slate-100 text-slate-700 ring-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:ring-slate-700',
  };
  return <span className={`inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-xs font-semibold ring-1 ${tones[tone]}`}>{children}</span>;
}
