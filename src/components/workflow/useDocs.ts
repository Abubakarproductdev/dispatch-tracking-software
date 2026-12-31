'use client';

import { useEffect, useState } from 'react';
import { fetchRecords } from '@/lib/api';
import type { DocumentRecord } from '@/types/document';

/** All saved files. null = still loading, or they could not be read. */
export function useDocs(): { docs: DocumentRecord[] | null; failed: boolean; setDocs: (d: DocumentRecord[]) => void } {
  const [docs, setDocs] = useState<DocumentRecord[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    fetchRecords<DocumentRecord>('documents').then(setDocs, () => setFailed(true));
  }, []);
  return { docs, failed, setDocs };
}
