import { Suspense } from 'react';
import { DriverSheetPage } from '@/components/loads/DriverSheet';

export default function Page({ params }: PageProps<'/loads/[id]/sheet'>) {
  return (
    <Suspense fallback={<main className="flex-1 p-6 text-sm text-slate-500">Loading sheet…</main>}>
      {params.then(({ id }) => (
        <DriverSheetPage id={id} />
      ))}
    </Suspense>
  );
}
