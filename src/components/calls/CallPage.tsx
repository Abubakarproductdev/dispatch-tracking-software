'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { autosaveCall, fetchRecord, fetchRecords, finishCall, startCall } from '@/lib/api';
import { COLD_SHEET } from '@/lib/calls/coldCall';
import { callSummary, hasValue } from '@/lib/calls/engine';
import { NEW_CARRIER_SHEET } from '@/lib/calls/newCarrier';
import { sheetSummary } from '@/lib/calls/sheet';
import { OLD_CARRIER_SCRIPT } from '@/lib/calls/oldCarrier';
import { OUTCOME_LABELS, phoneWarning } from '@/lib/calls/outcomes';
import { BROKER_SCRIPT } from '@/lib/calls/broker';
import { routeSummary } from '@/lib/loads';
import type { CallData, CallFields, CallRecord } from '@/types/call';
import type { LoadRecord } from '@/types/loadRecord';
import { CallRunner } from './CallRunner';
import { ColdCall } from './ColdCall';
import { NewCarrierCall } from './NewCarrierCall';

const DONE_STAGES = ['delivered', 'invoiced', 'paid', 'cancelled', 'carrier_rejected', 'tonu'];

export function CallPage({ id }: { id: string }) {
  const router = useRouter();
  const [call, setCall] = useState<CallRecord | null>(null);
  const [calls, setCalls] = useState<CallRecord[]>([]);
  const [loads, setLoads] = useState<LoadRecord[]>([]);
  const [data, setData] = useState<CallData>({});
  const [error, setError] = useState('');
  // Coming back to an open call keeps what is on the screen: it is newer than what was saved.
  const loaded = useRef(false);

  useEffect(() => {
    let cancelled = false;
    Promise.all([fetchRecord<CallRecord>('calls', id), fetchRecords<CallRecord>('calls'), fetchRecords<LoadRecord>('loads')])
      .then(([c, all, allLoads]) => {
        if (cancelled) return;
        setCalls(all);
        setLoads(allLoads);
        if (loaded.current) return;
        loaded.current = true;
        setData(c.data);
        setCall(c);
      })
      .catch((e: Error) => !cancelled && setError(e.message));
    return () => {
      cancelled = true;
    };
  }, [id]);

  const shell = (children: React.ReactNode) => <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-8 sm:px-6">{children}</main>;

  if (error) return shell(<p role="alert" className="text-sm text-red-700 dark:text-red-400">This call could not be opened: {error}</p>);
  if (!call) return shell(<div className="h-64 animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800" aria-label="Loading" />);
  if (call.status === 'done') return shell(<CallSummary call={call} />);
  if (call.kind === 'broker') return shell(<Link href="/call-desk/brokers" className="font-semibold text-blue-700 hover:underline dark:text-blue-300">Continue this broker call</Link>);

  const active = loads.find((l) => l.carrierId === call.carrierId && (!call.truckId || l.truckId === call.truckId) && !DONE_STAGES.includes(l.stage) && call.carrierId);
  const context = { currentLoad: active ? routeSummary(active.call) : '' };
  const onData = (patch: CallData) => setData((d) => ({ ...d, ...patch }));

  const onAutosave = (fields: Partial<CallFields>) => autosaveCall(id, fields);
  const onFinish = async (fields: Partial<CallFields>) => {
    const result = await finishCall(id, fields);
    setCall(result.call);
  };

  const warning = (phone: string) => phoneWarning(calls, phone, call);
  if (call.kind === 'cold_call') {
    const finishCold = async (fields: Partial<CallFields>, callNext: boolean) => {
      const { call: done } = await finishCall(id, fields);
      // The call is saved now. If the next one cannot be started, the finished call is shown instead.
      const next = callNext ? await startCall({ kind: 'cold_call', dispatcher: done.dispatcher }).catch(() => null) : null;
      setCall(done);
      if (next) router.push(`/cold-call/${next.id}`);
    };
    return <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:px-6"><ColdCall call={call} warning={warning} onAutosave={onAutosave} onFinish={finishCold} /></main>;
  }
  if (call.kind === 'new_carrier') {
    return shell(<NewCarrierCall call={call} warning={warning} onAutosave={onAutosave} onFinish={onFinish} />);
  }

  return shell(
    <CallRunner
      call={call}
      script={OLD_CARRIER_SCRIPT}
      context={context}
      data={data}
      onData={onData}
      onAutosave={onAutosave}
      onFinish={onFinish}
    />
  );
}

/** A finished call: the result, the note and the next thing to do. */
export function CallSummary({ call, onNext }: { call: CallRecord; onNext?: () => void }) {
  const links: { href: string; label: string }[] = [];
  if (call.loadId) links.push({ href: `/loads/${call.loadId}`, label: 'Open the load' });
  if (call.carrierId && call.kind !== 'broker') links.push({ href: `/carriers?id=${call.carrierId}`, label: 'Open the carrier' });
  if (call.outcome === 'available') links.push({ href: '/call-desk/brokers', label: 'Call a broker' });
  if (call.outcome === 'issue_reported') links.push({ href: '/problems', label: 'Open Problems' });
  if (!onNext) links.push({ href: call.kind === 'broker' ? '/call-desk/brokers' : call.kind === 'cold_call' ? '/cold-call' : '/call-desk/carriers', label: 'Next call' });
  const said = call.kind === 'cold_call' ? sheetSummary(COLD_SHEET, call) : call.kind === 'new_carrier' ? sheetSummary(NEW_CARRIER_SHEET, call) : callSummary(call.kind === 'broker' ? BROKER_SCRIPT : OLD_CARRIER_SCRIPT, call.path);
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">{call.title}</h1>
        <p className="mt-1">{call.outcome ? OUTCOME_LABELS[call.outcome] : 'Unknown'}</p>
        {call.followUpAt && !call.followUpDone && <p className="mt-1">Call again: {new Date(call.followUpAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}</p>}
      </div>
      {hasValue(call.notes) && <p className="whitespace-pre-wrap">{call.notes}</p>}
      <div className="flex flex-wrap gap-2">
        {links.map((l, i) => (
          <Link key={l.label} href={l.href} className={`inline-flex min-h-[48px] items-center rounded-lg px-5 text-base font-semibold ${i === 0 ? 'bg-blue-600 text-white hover:bg-blue-700' : 'border border-slate-300 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800'}`}>
            {l.label}
          </Link>
        ))}
        {onNext && (
          <button type="button" onClick={onNext} className="min-h-[48px] rounded-lg border border-slate-300 px-5 text-base font-semibold hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800">
            Next call
          </button>
        )}
      </div>
      {said.length > 0 && (
        <details className="text-sm">
          <summary className="cursor-pointer font-medium">Answers</summary>
          <ul className="mt-2 space-y-1">
            {said.map((line, i) => (
              <li key={i}>{line}</li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
