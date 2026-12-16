import { Suspense } from 'react';
import { PhoneLoadForm } from '@/components/loads/PhoneLoadForm';

export default function Page({ params }: PageProps<'/loads/[id]/edit'>) {
  return (
    <Suspense fallback={<main className="flex-1 p-6 text-sm text-slate-500">Loading load…</main>}>
      {params.then(({ id }) => (
        <PhoneLoadForm key={id} id={id} />
      ))}
    </Suspense>
  );
}
