import { Suspense } from 'react';
import { LoadDetail } from '@/components/loads/LoadDetail';

export default function Page({ params }: PageProps<'/loads/paid/[id]'>) {
  return (
    <Suspense fallback={<main className="flex-1 p-6 text-sm text-slate-500">Loading load…</main>}>
      {params.then(({ id }) => (
        <LoadDetail key={id} id={id} space="paid" />
      ))}
    </Suspense>
  );
}
