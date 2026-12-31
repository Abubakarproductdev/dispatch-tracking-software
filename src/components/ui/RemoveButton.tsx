'use client';

import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { buttonClass, outlineClass } from '@/components/ui/fields';
import type { DocumentRecord } from '@/types/document';

const dangerClass = `${buttonClass} bg-red-700 text-white hover:bg-red-800`;

/** A question before something is removed for good, with its name in it. */
export function RemoveButton({ what, also, onRemove }: { what: string; also?: string; onRemove: () => Promise<void> }) {
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  if (!asking) return <button type="button" onClick={() => setAsking(true)} className={outlineClass}><Trash2 className="h-4 w-4" aria-hidden /> Remove</button>;
  return (
    <div role="alertdialog" aria-label={`Remove ${what}`} className="w-full rounded-xl border border-red-300 bg-red-50 p-4 text-sm dark:border-red-900 dark:bg-red-950/40">
      <p className="font-bold">Remove {what}?</p>
      <p className="mt-1">{also} This cannot be undone.</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            setBusy(true);
            onRemove().catch((e: unknown) => {
              setProblem(e instanceof Error ? e.message : 'Try again.');
              setBusy(false);
            });
          }}
          className={dangerClass}
        >
          {busy ? 'Removing…' : `Remove ${what}`}
        </button>
        <button type="button" disabled={busy} onClick={() => setAsking(false)} className={outlineClass}>Keep</button>
      </div>
      {problem && <p role="alert" className="mt-2 text-red-700 dark:text-red-400">Not everything was removed: {problem}</p>}
    </div>
  );
}

export async function removeFiles(files: DocumentRecord[]) {
  for (const f of files) {
    const res = await fetch(`/api/files/${f.id}?reason=${encodeURIComponent('Removed with its carrier, truck or driver')}`, { method: 'DELETE' });
    if (!res.ok && res.status !== 404) throw new Error(`the file ${f.fileName} could not be deleted.`);
  }
}
