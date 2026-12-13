'use client';

import { useYourName } from '@/components/ui/useYourName';
import type { DocOwnerType } from '@/types/document';
import { DocumentsPanel } from './DocumentsPanel';

/** Files box for a carrier / broker / driver / truck editor. Asks for your name if it is not saved yet. */
export function OwnerFiles({ ownerType, ownerId }: { ownerType: DocOwnerType; ownerId: string }) {
  const [yourName, setYourName] = useYourName();
  return (
    <div className="mt-4 flex flex-col gap-2">
      {!yourName.trim() && (
        <label className="flex items-center gap-2 text-sm">
          <span className="font-semibold">Your name (saved with each upload)</span>
          <input onBlur={(e) => setYourName(e.target.value)} className="w-40 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-950" />
        </label>
      )}
      <DocumentsPanel key={ownerId} ownerType={ownerType} ownerId={ownerId} yourName={yourName} />
    </div>
  );
}
