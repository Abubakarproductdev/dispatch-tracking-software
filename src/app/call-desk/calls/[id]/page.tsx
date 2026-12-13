import { Suspense } from 'react';
import { CallPage } from '@/components/calls/CallPage';

export default function Page({ params }: PageProps<'/call-desk/calls/[id]'>) {
  return (
    <Suspense fallback={<main className="flex-1 p-6 text-sm text-slate-500">Opening the call…</main>}>
      {params.then(({ id }) => (
        <CallPage key={id} id={id} />
      ))}
    </Suspense>
  );
}
