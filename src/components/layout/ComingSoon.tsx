import Link from 'next/link';
import { Construction } from 'lucide-react';
import { getNavItem } from '@/lib/navigation';

/** Placeholder page for a menu item that is not built yet. */
export function ComingSoon({ href }: { href: string }) {
  const item = getNavItem(href);
  const Icon = item.icon;

  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-10 sm:px-8">
      <div className="flex items-center gap-3">
        <Icon className="h-6 w-6 text-blue-600 dark:text-blue-400" aria-hidden="true" />
        <h1 className="text-2xl font-semibold">{item.label}</h1>
      </div>

      <div className="mt-6 rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-2 text-sm font-semibold text-amber-700 dark:text-amber-400">
          <Construction className="h-4 w-4" aria-hidden="true" />
          Coming soon: built in Step {item.planStep} of SIMPLE_PLAN.md
        </div>
        <p className="mt-3 text-sm leading-6 text-slate-600 dark:text-slate-300">
          {item.summary}
        </p>
        <Link
          href="/call-desk"
          className="mt-5 inline-flex items-center rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500"
        >
          Open Call Desk
        </Link>
      </div>
    </main>
  );
}
