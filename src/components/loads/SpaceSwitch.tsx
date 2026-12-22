'use client';

import Link from 'next/link';
import { ArrowLeft, Check } from 'lucide-react';
import { SESSIONS, type MainStep, type SessionId } from '@/lib/mainSteps';

/** Small links to the same load in the other two sections. Each one is its own page. */
export function SpaceSwitch({ id, space, steps, onLeave }: { id: string; space: SessionId; steps: MainStep[]; onLeave: (href: string) => void }) {
  return (
    <nav aria-label="Sections of this load">
      <ol className="flex gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
        {SESSIONS.map((x, i) => {
          const done = steps.filter((s) => x.steps.includes(s.id)).every((s) => s.state === 'done');
          const href = `/loads/${x.id}/${id}`;
          return (
            <li key={x.id}>
              <Link
                href={href}
                aria-current={x.id === space ? 'page' : undefined}
                onClick={(e) => {
                  if (e.ctrlKey || e.metaKey || e.shiftKey) return;
                  e.preventDefault();
                  if (x.id !== space) onLeave(href);
                }}
                className={`flex min-h-[44px] items-center gap-2 rounded-md px-3 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-blue-500 ${x.id === space ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-950 dark:text-white' : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'}`}
              >
                <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-xs ${done ? 'bg-emerald-600 text-white' : x.id === space ? 'bg-blue-600 text-white' : 'bg-slate-300 text-slate-800 dark:bg-slate-600 dark:text-white'}`}>{done ? <Check className="h-3 w-3" aria-label="Done" /> : i + 1}</span>
                {x.title.replace(' the load', '')}
              </Link>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

/** Back to the list of this section. */
export function BackLink({ space, onLeave }: { space: SessionId; onLeave?: (href: string) => void }) {
  const href = `/loads/${space}`;
  return (
    <Link
      href={href}
      onClick={(e) => {
        if (!onLeave || e.ctrlKey || e.metaKey || e.shiftKey) return;
        e.preventDefault();
        onLeave(href);
      }}
      className="inline-flex min-h-[44px] items-center gap-1.5 text-sm font-semibold text-blue-700 hover:underline dark:text-blue-300"
    >
      <ArrowLeft className="h-4 w-4" aria-hidden="true" />
      {SESSIONS.find((x) => x.id === space)!.list}
    </Link>
  );
}
