import { Suspense } from 'react';
import { DashboardPage } from '@/components/dashboard/DashboardPage';

export default function Page() {
  return (
    <Suspense fallback={<main className="flex-1 p-6 text-sm text-slate-500">Loading today’s work…</main>}>
      <DashboardPage />
    </Suspense>
  );
}
