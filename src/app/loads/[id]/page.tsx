import { Suspense } from 'react';
import { LoadOpener } from '@/components/loads/LoadOpener';

/** Goes on to the section the load is in now: booking, moving or getting paid. */
export default function Page({ params }: PageProps<'/loads/[id]'>) {
  return (
    <Suspense fallback={<main className="flex-1 p-6 text-sm text-slate-500">Loading load…</main>}>
      {params.then(({ id }) => (
        <LoadOpener id={id} />
      ))}
    </Suspense>
  );
}
