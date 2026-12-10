import { Suspense } from 'react';
import { CarriersPage } from '@/components/carriers/CarriersPage';

// Readiness uses today's date (for COI expiry), so the page renders on each visit, not at build time.
export default function Page() {
  return (
    <Suspense
      fallback={<main className="p-6 text-sm text-slate-500">Loading carriers…</main>}
    >
      <CarriersPage />
    </Suspense>
  );
}
