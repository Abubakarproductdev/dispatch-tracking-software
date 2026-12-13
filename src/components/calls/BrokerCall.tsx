'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { useYourName } from '@/components/ui/useYourName';
import { autosaveCall, fetchRecords, finishCall, startCall } from '@/lib/api';
import { formatCurrency, type RateCalculationResult } from '@/lib/calculations';
import { BROKER_SCRIPT } from '@/lib/calls/broker';
import { applyToDraft, dataFromDraft, isLoadField } from '@/lib/calls/brokerFields';
import { str, type CallField } from '@/lib/calls/engine';
import { openFollowUps } from '@/lib/calls/outcomes';
import type { CompatibilityIssue } from '@/lib/compatibility';
import type { CallData, CallOutcome, CallRecord } from '@/types/call';
import type { Carrier } from '@/types/carrier';
import type { LoadDraft, TruckProfile } from '@/types/load';
import { CallSummary } from './CallPage';
import { FmcsaLink } from './FmcsaLink';
import { CallRunner } from './CallRunner';

const bigChoice = 'flex min-h-[52px] w-full items-center rounded-lg border border-slate-300 bg-white px-4 text-left text-base font-medium hover:border-blue-600 hover:bg-blue-50/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:hover:bg-slate-800';
const linkButton = 'min-h-[44px] text-base font-semibold text-blue-700 hover:underline dark:text-blue-300';

const SAVES_LOAD: CallOutcome[] = ['load_accepted', 'waiting_carrier_ok'];

/** A load cannot be saved without these. */
const NEEDED: CallField[] = [
  { key: 'b_company', label: 'Broker', type: 'text' },
  { key: 'offer', label: 'Agreed rate', type: 'number', unit: '$' },
  { key: 'pu_city', label: 'Pickup city', type: 'text' },
  { key: 'pu_state', label: 'Pickup state', type: 'text' },
  { key: 'de_city', label: 'Delivery city', type: 'text' },
  { key: 'de_state', label: 'Delivery state', type: 'text' },
];
const dollars = (n: number) => formatCurrency(n).replace(/\.00$/, '');

/** The guided broker call. Answers are written into the load form the other views use. */
export function BrokerCall({
  draft,
  onUpdateDraft,
  onOpenDraft,
  calc,
  trucks,
  truck,
  onSelectTruck,
  carrier,
  truckIsSaved,
  issues,
  onNewCall,
  keepDraft,
  onOpenView,
}: {
  draft: LoadDraft;
  onUpdateDraft: (updater: (prev: LoadDraft) => LoadDraft) => void;
  onOpenDraft: (draft: LoadDraft) => void;
  calc: RateCalculationResult;
  trucks: TruckProfile[];
  truck: TruckProfile | null;
  onSelectTruck: (truckId: string) => void;
  carrier: Carrier | null;
  /** false = only the built-in example trucks exist. */
  truckIsSaved: boolean;
  issues: CompatibilityIssue[];
  onNewCall: () => void;
  /** true = a saved load is open, so its details must stay. */
  keepDraft: boolean;
  onOpenView: (view: 'route' | 'details') => void;
}) {
  const [yourName] = useYourName();
  const [calls, setCalls] = useState<CallRecord[] | null>(null);
  const [call, setCall] = useState<CallRecord | null>(null);
  const [extra, setExtra] = useState<CallData>({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const startFresh = useRef(onNewCall);
  useEffect(() => {
    startFresh.current = onNewCall;
  });
  useEffect(() => {
    let cancelled = false;
    fetchRecords<CallRecord>('calls')
      .then((all) => {
        if (cancelled) return;
        const mine = all.filter((c) => c.kind === 'broker');
        setCalls(mine);
        const same = mine.find((c) => c.draftId === draft.id && c.status === 'in_progress');
        if (same) {
          setExtra(same.data);
          setCall(same);
        } else if (!keepDraft && mine.some((c) => c.draftId === draft.id)) {
          // That call is finished: the next one starts empty.
          startFresh.current();
        }
      })
      .catch((e: Error) => !cancelled && setError(e.message));
    return () => {
      cancelled = true;
    };
  }, [draft.id, keepDraft]);

  const begin = async (followUp?: CallRecord) => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const target = followUp?.draft ?? draft;
      const started = await startCall({ kind: 'broker', draftId: target.id, followUpOf: followUp?.id, dispatcher: yourName });
      setExtra(started.data);
      setCall(started);
      if (followUp?.draft) onOpenDraft(followUp.draft);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The call could not be started.');
    } finally {
      setBusy(false);
    }
  };

  const carrierName = carrier?.companyName || (truckIsSaved ? truck?.carrierName : '') || '[carrier]';
  // A number people say out loud: rounded up to the next $25.
  const ask = calc.recommendedOpeningAsk ? Math.ceil(calc.recommendedOpeningAsk / 25) * 25 : null;
  const context = {
    carrier: carrierName,
    mc: carrier?.mcNumber || '[not saved]',
    location: draft.miles.currentTruckLocation.trim(),
    ask: ask ? `I need ${dollars(ask)} all in. Can you do that?` : 'I need a little more. What can you do?',
  };

  if (call?.status === 'done') return <CallSummary call={call} onNext={onNewCall} />;

  if (!call) {
    const followUps = openFollowUps(calls ?? []).filter((c) => c.draft);
    return (
      <div className="space-y-6">
        {truckIsSaved ? (
          <>
            <h1 className="text-2xl font-semibold">Which truck needs a load?</h1>
            <div className="space-y-2">
              {trucks.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  disabled={busy || (!calls && !error)}
                  onClick={() => {
                    if (t.id !== draft.selectedTruckId) onSelectTruck(t.id);
                    begin();
                  }}
                  className={bigChoice}
                >
                  {t.carrierName}, {t.truckLabel}
                </button>
              ))}
            </div>
          </>
        ) : (
          <>
            <h1 className="text-2xl font-semibold">Add a truck first</h1>
            <div className="space-y-2">
              <Link href="/call-desk/carriers" className={bigChoice}>Call a carrier</Link>
              <Link href="/drivers-trucks" className={bigChoice}>Add a truck</Link>
            </div>
          </>
        )}
        {error && <p role="alert" className="text-sm font-medium text-red-700 dark:text-red-400">{error}</p>}
        {followUps.length > 0 && (
          <section>
            <h2 className="mb-2 text-sm font-medium">Call back</h2>
            <div className="space-y-2">
              {followUps.map((c) => (
                <button key={c.id} type="button" disabled={busy} onClick={() => begin(c)} className={`${bigChoice} justify-between gap-3`}>
                  <span className="min-w-0 truncate">{c.title}</span>
                  <span className="shrink-0 text-sm font-normal text-slate-600 dark:text-slate-400">{new Date(c.followUpAt!).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}</span>
                </button>
              ))}
            </div>
          </section>
        )}
      </div>
    );
  }

  const data: CallData = { ...extra, ...dataFromDraft(draft) };
  const onData = (patch: CallData) => {
    const own = Object.fromEntries(Object.entries(patch).filter(([k]) => !isLoadField(k)));
    if (Object.keys(own).length) setExtra((prev) => ({ ...prev, ...own }));
    if (Object.keys(own).length < Object.keys(patch).length) onUpdateDraft((prev) => applyToDraft(prev, patch));
  };
  const withDraft = (fields: object) => ({ ...fields, data: extra, draft: { ...draft, dispatcherName: yourName || draft.dispatcherName } });
  const blocking = issues.filter((i) => i.severity === 'error');

  return (
    <CallRunner
      key={call.id}
      call={call}
      script={BROKER_SCRIPT}
      context={context}
      data={data}
      onData={onData}
      onAutosave={(fields) => autosaveCall(call.id, withDraft(fields))}
      missingFor={(outcome) => (SAVES_LOAD.includes(outcome) ? NEEDED.filter((f) => !str(data, f.key).trim()) : [])}
      onFinish={async (fields) => {
        const result = await finishCall(call.id, withDraft(fields));
        setCall(result.call);
      }}
      renderPanel={(node) => {
        if (node.panel === 'rate') return <RateCheck calc={calc} />;
        if (node.panel === 'recap') return <><Recap draft={draft} /><button type="button" onClick={() => onOpenView('details')} className={linkButton}>All details</button></>;
        if (node.panel === 'fmcsa') return <FmcsaLink />;
        if (node.panel === 'miles') return <button type="button" onClick={() => onOpenView('route')} className={linkButton}>Open the route map</button>;
        return null;
      }}
      warning={blocking.length ? blocking.map((i) => i.message).join(' ') : undefined}
    />
  );
}

/** The lowest rate the carrier takes. Only shown when it is known. */
function RateCheck({ calc }: { calc: RateCalculationResult }) {
  return calc.minimumRateToAccept ? <p className="text-base font-medium">Minimum {dollars(calc.minimumRateToAccept)}</p> : null;
}

/** Everything that must be on the rate confirmation, to read out loud. */
function Recap({ draft }: { draft: LoadDraft }) {
  const unknown = 'Unknown: ask now';
  const stops = (type: 'pickup' | 'delivery') =>
    draft.stops
      .filter((s) => s.type === type)
      .map((s) => {
        const place = [s.facilityName, s.streetAddress, s.city, s.state, s.zip].filter((x) => x.trim()).join(', ') || unknown;
        const time = [s.date, [s.startTime, s.endTime].filter(Boolean).join(' to ')].filter(Boolean).join(', ') || 'Time unknown: ask now';
        return `${place} · ${time}`;
      });
  const { freight, rate, terms } = draft;
  const detention = draft.accessorials.detention;
  const lines: [string, string[]][] = [
    ['Pickup', stops('pickup')],
    ['Delivery', stops('delivery')],
    ['Freight', [[freight.commodity || 'Commodity unknown', freight.totalWeightLbs ? `${freight.totalWeightLbs.toLocaleString()} lbs` : 'weight unknown'].join(', ')]],
    ['Rate', [rate.brokerBaseRate === null ? unknown : `${formatCurrency(rate.brokerBaseRate)}${rate.isAllIn === 'yes' ? ', all in' : ''}`]],
    ['Detention', [detention.amount ? `${detention.amount} after ${detention.freeTimeHours || '?'} free hours` : unknown]],
    ['Payment', [terms?.paymentTermsDays ? `${terms.paymentTermsDays} days` : unknown]],
  ];
  return (
    <dl className="space-y-2 rounded-lg border border-slate-200 p-4 text-base dark:border-slate-800">
      {lines.map(([label, values]) => (
        <div key={label} className="grid gap-x-4 sm:grid-cols-[7rem_1fr]">
          <dt className="text-sm text-slate-500 dark:text-slate-400">{label}</dt>
          <dd>
            {values.map((v, i) => (
              <p key={i} className={/unknown/i.test(v) ? 'text-amber-800 dark:text-amber-300' : ''}>
                {v}
              </p>
            ))}
          </dd>
        </div>
      ))}
    </dl>
  );
}
