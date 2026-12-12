import { Suspense } from 'react';
import { ProblemsPage } from '@/components/problems/ProblemsPage';

export default function Page() {
  return (
    <Suspense fallback={<main className="flex-1 p-6 text-sm text-slate-500">Loading problems…</main>}>
      <ProblemsPage />
    </Suspense>
  );
}
