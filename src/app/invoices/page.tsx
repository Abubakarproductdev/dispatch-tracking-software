import { Suspense } from 'react';
import { InvoicesPage } from '@/components/invoices/InvoicesPage';

export default function Page() {
  return (
    <Suspense fallback={<main className="flex-1 p-6 text-sm text-slate-500">Loading invoices…</main>}>
      <InvoicesPage />
    </Suspense>
  );
}
