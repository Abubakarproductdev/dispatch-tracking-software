'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { CircleCheck, ExternalLink } from 'lucide-react';
import { autosaveCall, fetchRecord, fetchRecords, finishCall } from '@/lib/api';
import { callSummary, hasValue, str } from '@/lib/calls/engine';
import { NEW_CARRIER_SCRIPT } from '@/lib/calls/newCarrier';
import { OLD_CARRIER_SCRIPT } from '@/lib/calls/oldCarrier';
import { CALL_KIND_LABELS, OUTCOME_LABELS, earlierCall } from '@/lib/calls/outcomes';
import { BROKER_SCRIPT } from '@/lib/calls/broker';
import { routeSummary } from '@/lib/loads';
import type { CallData, CallRecord } from '@/types/call';
import type { LoadRecord } from '@/types/loadRecord';
import { useYourName } from '@/components/ui/useYourName';
import { AskDocuments } from './AskDocuments';
import { CallRunner } from './CallRunner';
import { useCallSettings } from './callSettings';

const SCRIPTS = { new_carrier: NEW_CARRIER_SCRIPT, old_carrier: OLD_CARRIER_SCRIPT, broker: BROKER_SCRIPT };
const DONE_STAGES = ['delivered', 'invoiced', 'paid', 'cancelled', 'carrier_rejected', 'tonu'];

export function CallPage({ id }: { id: string }) {
  const [call, setCall] = useState<CallRecord | null>(null);
  const [calls, setCalls] = useState<CallRecord[]>([]);
  const [loads, setLoads] = useState<LoadRecord[]>([]);
  const [data, setData] = useState<CallData>({});
  const [saved, setSaved] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [yourName] = useYourName();
  const [settings] = useCallSettings();

  useEffect(() => {
    let cancelled = false;
    Promise.all([fetchRecord<CallRecord>('calls', id), fetchRecords<CallRecord>('calls'), fetchRecords<LoadRecord>('loads')])
      .then(([c, all, allLoads]) => {
        if (cancelled) return;
        setCalls(all);
        setLoads(allLoads);
        setData(c.data);
        setCall(c);
      })
      .catch((e: Error) => !cancelled && setError(e.message));
    return () => {
      cancelled = true;
    };
  }, [id]);

  const shell = (title: string, children: React.ReactNode) => (
    <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6">
      <Link href={call?.kind === 'broker' ? '/call-desk/brokers' : '/call-desk/carriers'} className="text-sm font-medium text-blue-700 hover:underline dark:text-blue-300">
        {call?.kind === 'broker' ? 'Calling brokers' : 'Calling carriers'}
      </Link>
      <h1 className="mb-4 mt-1 text-2xl font-semibold">{title}</h1>
      {children}
    </main>
  );

  if (error) return shell('Call', <p role="alert" className="text-sm text-red-700 dark:text-red-400">This call could not be opened: {error}</p>);
  if (!call) return shell('Call', <div className="h-64 animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800" aria-label="Loading" />);
  if (call.status === 'done') return shell(call.title, <CallSummary call={call} saved={saved} />);
  if (call.kind === 'broker') return shell(call.title, <Link href="/call-desk/brokers" className="font-semibold text-blue-700 hover:underline dark:text-blue-300">Continue this broker call</Link>);

  const before = earlierCall(calls, str(data, 'phone'), call.id);
  const active = loads.find((l) => l.carrierId === call.carrierId && (!call.truckId || l.truckId === call.truckId) && !DONE_STAGES.includes(l.stage) && call.carrierId);
  const context = { currentLoad: active ? routeSummary(active.call) : '' };
  const onData = (patch: CallData) => setData((d) => ({ ...d, ...patch }));

  return shell(
    call.kind === 'old_carrier' ? call.title : 'New carrier call',
    <CallRunner
      call={call}
      script={SCRIPTS[call.kind]}
      context={context}
      data={data}
      onData={onData}
      onAutosave={(fields) => autosaveCall(id, fields)}
      onFinish={async (fields) => {
        const result = await finishCall(id, fields);
        setSaved(result.saved);
        setCall(result.call);
      }}
      renderPanel={(node) => (node.panel === 'documents' ? <AskDocuments data={data} onData={onData} company={settings.company} me={yourName} /> : null)}
      aside={
        <>
          {before && before.id !== call.followUpOf && call.kind === 'new_carrier' && (
            <p className={`rounded-xl border p-4 text-sm ${str(before.data, 'doNotCall') === 'yes' ? 'border-red-300 bg-red-50 text-red-900 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200' : 'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200'}`}>
              {str(before.data, 'doNotCall') === 'yes' ? 'This person asked not to be called again.' : 'You talked to this number before.'} Last result: {before.outcome && OUTCOME_LABELS[before.outcome]}, {new Date(before.startedAt).toLocaleDateString()}.
            </p>
          )}
          <a href="https://safer.fmcsa.dot.gov/CompanySnapshot.aspx" target="_blank" rel="noreferrer" className="flex min-h-[44px] items-center justify-between rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-blue-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-blue-300">
            Open the FMCSA lookup
            <ExternalLink className="h-4 w-4" aria-hidden="true" />
          </a>
        </>
      }
    />
  );
}

/** What happened on a finished call, what was saved, and the next thing to do. */
export function CallSummary({ call, saved, onNext }: { call: CallRecord; saved: string[]; onNext?: () => void }) {
  const links: { href: string; label: string }[] = [];
  if (call.loadId) links.push({ href: `/loads/${call.loadId}`, label: 'Open the load' });
  if (call.carrierId && call.kind !== 'broker') links.push({ href: `/carriers?id=${call.carrierId}`, label: 'Open the carrier' });
  if (call.outcome === 'available') links.push({ href: '/call-desk/brokers', label: 'Call a broker' });
  if (call.outcome === 'issue_reported') links.push({ href: '/problems', label: 'Open Problems' });
  if (!onNext) links.push({ href: call.kind === 'broker' ? '/call-desk/brokers' : '/call-desk/carriers', label: call.kind === 'broker' ? 'Next broker call' : 'Next carrier call' });
  return (
    <div className="max-w-2xl space-y-5">
      {saved.length > 0 && (
        <ul role="status" className="space-y-1 text-sm">
          {saved.map((s) => (
            <li key={s} className="flex items-start gap-2 text-emerald-800 dark:text-emerald-300">
              <CircleCheck className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              {s}
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap gap-2">
        {links.map((l, i) => (
          <Link key={l.label} href={l.href} className={`inline-flex min-h-[44px] items-center rounded-lg px-4 text-sm font-semibold ${i === 0 ? 'bg-blue-600 text-white hover:bg-blue-700' : 'border border-slate-300 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800'}`}>
            {l.label}
          </Link>
        ))}
        {onNext && (
          <button type="button" onClick={onNext} className="min-h-[44px] rounded-lg border border-slate-300 px-4 text-sm font-semibold hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800">
            New broker call
          </button>
        )}
      </div>
      <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 rounded-xl border border-slate-200 bg-white p-4 text-sm dark:border-slate-800 dark:bg-slate-900">
        <dt className="text-slate-500">Call</dt>
        <dd>{CALL_KIND_LABELS[call.kind]}, {new Date(call.startedAt).toLocaleString()}</dd>
        <dt className="text-slate-500">Result</dt>
        <dd className="font-semibold">{call.outcome ? OUTCOME_LABELS[call.outcome] : 'Unknown'}</dd>
        <dt className="text-slate-500">Called by</dt>
        <dd>{call.dispatcher || 'Unknown'}</dd>
        {call.followUpAt && (
          <>
            <dt className="text-slate-500">Call again</dt>
            <dd>{new Date(call.followUpAt).toLocaleString()}{call.followUpDone && ' (done)'}</dd>
          </>
        )}
        {hasValue(call.notes) && (
          <>
            <dt className="text-slate-500">Notes</dt>
            <dd className="whitespace-pre-wrap">{call.notes}</dd>
          </>
        )}
      </dl>
      <section>
        <h2 className="mb-2 text-sm font-semibold">What was said</h2>
        <ol className="list-decimal space-y-1 pl-5 text-sm">
          {callSummary(SCRIPTS[call.kind], call.path).map((line, i) => (
            <li key={i}>{line}</li>
          ))}
        </ol>
      </section>
    </div>
  );
}
