import { Suspense } from 'react';
import { MarketCheckPage } from '@/components/market/MarketCheckPage';

export default function Page() {
  return (
    <Suspense fallback={<main className="flex-1 p-6 text-sm text-slate-500">Loading Market Check…</main>}>
      <MarketCheckPage />
    </Suspense>
  );
}
