'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Handshake, Truck } from 'lucide-react';
import { MyDetails } from './MyDetails';

export const choiceClass =
  'flex min-h-28 items-center justify-center rounded-xl border border-slate-300 bg-white p-6 text-center text-xl font-semibold hover:border-blue-600 hover:bg-blue-50/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:hover:bg-slate-800';

/** First screen of the Call Desk: who are you calling? */
export function CallDeskHome() {
  const [editing, setEditing] = useState(false);
  return (
    <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-8 sm:px-6">
      {editing ? (
        <MyDetails onDone={() => setEditing(false)} />
      ) : (
        <>
          <h1 className="mb-6 text-2xl font-semibold">Who are you calling?</h1>
          <div className="grid gap-4 sm:grid-cols-2">
            <Link href="/call-desk/carriers" className={`${choiceClass} flex-col gap-3`}><Truck className="h-10 w-10 text-blue-600 dark:text-blue-400" aria-hidden="true" />Carrier</Link>
            <Link href="/call-desk/brokers" className={`${choiceClass} flex-col gap-3`}><Handshake className="h-10 w-10 text-blue-600 dark:text-blue-400" aria-hidden="true" />Broker</Link>
          </div>
          <button type="button" onClick={() => setEditing(true)} className="mt-6 min-h-[44px] text-sm font-medium text-slate-600 hover:underline dark:text-slate-400">
            My details
          </button>
        </>
      )}
    </main>
  );
}
