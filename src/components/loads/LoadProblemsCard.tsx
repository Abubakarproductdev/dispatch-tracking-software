'use client';

import Link from 'next/link';
import { Plus } from 'lucide-react';
import { SectionCard } from '@/components/ui/Controls';
import { StatusPill } from '@/components/records/RecordParts';
import { SEVERITY_LABELS, isOpen, moneyText } from '@/lib/problems';
import type { Problem } from '@/types/problem';

/** The load's problems, open ones first, with a quick way to open a new one. */
export function LoadProblemsCard({ loadId, problems }: { loadId: string; problems: Problem[] }) {
  const sorted = [...problems].sort((a, b) => Number(isOpen(b)) - Number(isOpen(a)) || b.reportedAt.localeCompare(a.reportedAt));
  return (
    <SectionCard
      title={`Problems (${problems.filter(isOpen).length} open)`}
      rightSlot={
        <Link href={`/problems?new=1&load=${loadId}`} className="inline-flex items-center gap-1 text-sm font-semibold text-blue-700 hover:underline dark:text-blue-300">
          <Plus className="h-4 w-4" aria-hidden /> Open a problem
        </Link>
      }
    >
      {sorted.length === 0 ? (
        <p className="text-sm text-slate-500">No problems on this load.</p>
      ) : (
        <ul className="flex flex-col gap-2 text-sm">
          {sorted.map((p) => (
            <li key={p.id}>
              <Link href={`/problems?id=${p.id}`} className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 p-2 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800">
                <StatusPill tone={!isOpen(p) ? 'green' : p.severity === 'critical' ? 'red' : p.severity === 'action' ? 'amber' : 'slate'}>{isOpen(p) ? SEVERITY_LABELS[p.severity] : 'Closed'}</StatusPill>
                <span className="font-semibold">{p.title}</span>
                {p.money && <span className="w-full text-xs text-slate-600 dark:text-slate-300">{moneyText(p)}</span>}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </SectionCard>
  );
}
