import { Suspense } from 'react';
import { InvoicePrint } from '@/components/invoices/InvoicePrint';

export default function Page({ params }: PageProps<'/invoices/[id]'>) {
  return (
    <Suspense fallback={<main className="flex-1 p-6 text-sm text-slate-500">Loading invoice…</main>}>
      {params.then(({ id }) => (
        <InvoicePrint id={id} />
      ))}
    </Suspense>
  );
}
