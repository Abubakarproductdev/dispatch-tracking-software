import { Suspense } from 'react';
import { ProblemSolver } from '@/components/problems/ProblemSolver';

export default function Page() {
  return (
    <Suspense fallback={<main className="flex-1 p-6 text-sm text-slate-500">Loading problem solver…</main>}>
      <ProblemSolver />
    </Suspense>
  );
}
