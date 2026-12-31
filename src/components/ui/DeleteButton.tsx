'use client';

import { useId, useRef, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { buttonClass, outlineClass } from '@/components/ui/fields';

const dangerClass = `${buttonClass} bg-red-700 text-white hover:bg-red-800`;
const quietDangerClass = `${buttonClass} border border-red-300 bg-white text-red-700 hover:bg-red-50 dark:border-red-900 dark:bg-slate-900 dark:text-red-400 dark:hover:bg-red-950/40`;
const iconClass = 'inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-red-50 hover:text-red-700 dark:text-slate-400 dark:hover:bg-red-950/40 dark:hover:text-red-400';

/** The one Delete button of the app. It always asks first, with the name in the question. */
export function DeleteButton({ what, also, icon = false, onDelete }: { what: string; also?: string; icon?: boolean; onDelete: () => Promise<void> }) {
  const box = useRef<HTMLDialogElement>(null);
  const title = useId();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const run = async () => {
    setBusy(true);
    setProblem('');
    try {
      await onDelete();
      box.current?.close();
    } catch (e) {
      setProblem(e instanceof Error ? e.message : 'Try again.');
    }
    setBusy(false);
  };
  return (
    <>
      <button type="button" aria-label={`Delete ${what}`} title={icon ? `Delete ${what}` : undefined} onClick={() => { setProblem(''); box.current?.showModal(); }} className={icon ? iconClass : quietDangerClass}>
        <Trash2 className="h-4 w-4" aria-hidden />{!icon && ' Delete'}
      </button>
      <dialog
        ref={box}
        role="alertdialog"
        aria-labelledby={title}
        // It must stay open while it is deleting.
        onCancel={(e) => busy && e.preventDefault()}
        className="m-auto w-[min(28rem,calc(100vw-2rem))] rounded-xl border border-slate-200 bg-white p-5 text-left text-sm font-normal text-slate-900 backdrop:bg-slate-950/50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
      >
        <p id={title} className="text-lg font-bold break-words">Delete {what}?</p>
        <p className="mt-1">{also} You cannot undo this.</p>
        {problem && <p role="alert" className="mt-3 text-red-700 dark:text-red-400">Not everything was deleted: {problem}</p>}
        <div className="mt-4 flex flex-wrap justify-end gap-2">
          <button type="button" disabled={busy} onClick={() => box.current?.close()} className={outlineClass}>Keep it</button>
          <button type="button" disabled={busy} onClick={() => void run()} className={dangerClass}>{busy ? 'Deleting…' : problem ? 'Try again' : 'Delete'}</button>
        </div>
      </dialog>
    </>
  );
}
