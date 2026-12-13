import { Suspense } from 'react';
import { DriversTrucksPage } from '@/components/fleet/DriversTrucksPage';

// Warnings use today's date (CDL / medical card expiry), so the page renders on each visit.
export default function Page() {
  return (
    <Suspense fallback={<main className="p-6 text-sm text-slate-500">Loading drivers & trucks…</main>}>
      <DriversTrucksPage />
    </Suspense>
  );
}
