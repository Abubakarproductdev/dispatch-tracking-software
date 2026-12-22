'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { fetchRecord, fetchRecords } from '@/lib/api';
import { withLoadDefaults } from '@/lib/loads';
import { pageOf, spaceOf } from '@/lib/mainSteps';
import type { DocumentRecord } from '@/types/document';
import type { LoadRecord } from '@/types/loadRecord';

/** /loads/<id> without a section: finds the section the load is in and opens it there. */
export function LoadOpener({ id }: { id: string }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let gone = false;
    Promise.all([fetchRecord<LoadRecord>('loads', id), fetchRecords<DocumentRecord>('documents')])
      .then(([l, docs]) => {
        if (gone) return;
        const load = withLoadDefaults(l);
        router.replace(`/loads/${pageOf(spaceOf(load, docs.filter((d) => d.ownerType === 'load' && d.ownerId === id)))}/${id}`);
      })
      .catch((e: unknown) => {
        if (!gone) setError(e instanceof Error ? e.message : 'Could not open this load.');
      });
    return () => {
      gone = true;
    };
  }, [id, router]);
  if (!error) return <main className="flex-1 p-6 text-sm text-slate-500">Loading load…</main>;
  return (
    <main className="flex-1 p-6 text-sm">
      <p role="alert" className="mb-3 text-red-700 dark:text-red-400">{error}</p>
      <Link href="/loads" className="font-semibold text-blue-700 hover:underline dark:text-blue-300">All loads</Link>
    </main>
  );
}
