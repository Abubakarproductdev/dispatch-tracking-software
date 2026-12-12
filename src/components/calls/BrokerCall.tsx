'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { PhoneCall } from 'lucide-react';
import { useYourName } from '@/components/ui/useYourName';
import { autosaveCall, fetchRecords, finishCall, startCall } from '@/lib/api';
import { formatCurrency, formatRatePerMile, type RateCalculationResult } from '@/lib/calculations';
import { getCarrierReadiness, readinessSummary } from '@/lib/carrierReadiness';
import { BROKER_SCRIPT } from '@/lib/calls/broker';
import { applyToDraft, dataFromDraft, isLoadField } from '@/lib/calls/brokerFields';
import { OUTCOME_LABELS, openFollowUps } from '@/lib/calls/outcomes';
import type { CompatibilityIssue } from '@/lib/compatibility';
import type { CallData, CallOutcome, CallRecord } from '@/types/call';
import type { Carrier } from '@/types/carrier';
import type { LoadDraft, TruckProfile } from '@/types/load';
import { CallSummary } from './CallPage';
import { CallRunner } from './CallRunner';

const SAVES_LOAD: CallOutcome[] = ['load_accepted', 'waiting_carrier_ok'];

/** The guided broker call. Answers are written into the load form the other views use. */
export function BrokerCall({
  draft,
  onUpdateDraft,
  onOpenDraft,
  calc,
  truck,
  carrier,
  truckIsSaved,
  issues,
  onNewCall,
}: {
  draft: LoadDraft;
  onUpdateDraft: (updater: (prev: LoadDraft) => LoadDraft) => void;
  onOpenDraft: (draft: LoadDraft) => void;
  calc: RateCalculationResult;
  truck: TruckProfile | null;
  carrier: Carrier | null;
  /** false = only the built-in example trucks exist. */
  truckIsSaved: boolean;
  issues: CompatibilityIssue[];
  onNewCall: () => void;
}) {
  const [yourName] = useYourName();
  const [calls, setCalls] = useState<CallRecord[] | null>(null);
  const [call, setCall] = useState<CallRecord | null>(null);
  const [extra, setExtra] = useState<CallData>({});
  const [saved, setSaved] = useState<string[]>([]);
  const [error, setError] = useState('');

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
        }
      })
      .catch((e: Error) => !cancelled && setError(e.message));
    return () => {
      cancelled = true;
    };
  }, [draft.id]);

  const begin = async (followUp?: CallRecord) => {
    setError('');
    try {
      const target = followUp?.draft ?? draft;
      const started = await startCall({ kind: 'broker', draftId: target.id, followUpOf: followUp?.id, dispatcher: yourName });
      setExtra(started.data);
      setCall(started);
      if (followUp?.draft) onOpenDraft(followUp.draft);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The call could not be started.');
    }
  };

  const carrierName = carrier?.companyName || (truckIsSaved ? truck?.carrierName : '') || '[carrier]';
  // A number people say out loud: rounded up to the next $25.
  const ask = calc.recommendedOpeningAsk ? Math.ceil(calc.recommendedOpeningAsk / 25) * 25 : null;
  const target = draft.rate.carrierMinTargetPerTotalMile;
  const context = {
    carrier: carrierName,
    mc: carrier?.mcNumber || '[MC number not saved]',
    truck: truckIsSaved && truck ? `${carrierName}, ${truck.truckLabel}` : 'No saved truck picked yet',
    location: draft.miles.currentTruckLocation.trim() || '[truck location]',
    minRate: calc.minimumRateToAccept ? formatCurrency(calc.minimumRateToAccept) : target ? `${formatRatePerMile(target)} on all miles` : 'unknown, ask the carrier',
    ask: ask ? `With ${calc.totalMiles.toLocaleString()} total miles, I need ${formatCurrency(ask)} all in. Can you do that?` : 'I need a little more than that to make it work for my carrier. What can you do?',
  };

  if (call?.status === 'done') return <CallSummary call={call} saved={saved} onNext={onNewCall} />;

  if (!call) {
    const followUps = openFollowUps(calls ?? []).filter((c) => c.draft);
    const readiness = carrier ? getCarrierReadiness(carrier) : null;
    return (
      <div className="max-w-2xl space-y-5">
        {!truckIsSaved && (
          <p className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
            No truck is saved yet, so the trucks above are only examples. Do a{' '}
            <Link href="/call-desk/carriers" className="font-semibold underline">New Carrier Call</Link> or{' '}
            <Link href="/drivers-trucks" className="font-semibold underline">add a truck</Link> first.
          </p>
        )}
        <div>
          <h2 className="text-xl font-semibold">{draft.broker.companyName.trim() ? `Call ${draft.broker.companyName.trim()}` : 'New broker call'}</h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">Calling for {context.truck}. Change the truck above if that is wrong.</p>
          {carrier && readiness && readiness.status !== 'Ready' && (
            <p className="mt-2 text-sm font-medium text-amber-800 dark:text-amber-300">
              {carrier.companyName}: {readinessSummary(readiness)}. You can ask about loads, but not book yet.
            </p>
          )}
        </div>
        <button type="button" onClick={() => begin()} disabled={!calls && !error} className="inline-flex min-h-[48px] items-center gap-2 rounded-lg bg-blue-600 px-6 text-base font-semibold text-white hover:bg-blue-700 disabled:opacity-50">
          <PhoneCall className="h-5 w-5" aria-hidden="true" />
          Start the call
        </button>
        {error && <p role="alert" className="text-sm font-medium text-red-700 dark:text-red-400">{error}</p>}
        {followUps.length > 0 && (
          <section>
            <h2 className="mb-2 text-sm font-semibold">Brokers to call back</h2>
            <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900">
              {followUps.map((c) => (
                <li key={c.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{c.title}</span>
                    <span className="text-sm text-slate-500 dark:text-slate-400">
                      {new Date(c.followUpAt!).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })} · {c.outcome && OUTCOME_LABELS[c.outcome]}
                    </span>
                  </span>
                  <button type="button" onClick={() => begin(c)} className="min-h-[36px] rounded-lg border border-slate-300 px-3 text-sm font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800">
                    Call now
                  </button>
                </li>
              ))}
            </ul>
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
      canFinish={(outcome) => {
        if (!SAVES_LOAD.includes(outcome)) return [];
        const missing: string[] = [];
        if (!truckIsSaved) missing.push('Pick a saved truck first. The example trucks cannot take a load.');
        if (!draft.broker.companyName.trim()) missing.push('Enter the broker’s company name.');
        if (draft.rate.brokerBaseRate === null) missing.push('Enter the agreed rate.');
        for (const type of ['pickup', 'delivery'] as const) {
          if (!draft.stops.some((s) => s.type === type && s.city.trim() && s.state.trim())) missing.push(`Enter the ${type} city and state.`);
        }
        return missing;
      }}
      onFinish={async (fields) => {
        const result = await finishCall(call.id, withDraft(fields));
        setSaved(result.saved);
        setCall(result.call);
      }}
      renderPanel={(node) => {
        if (node.panel === 'rate') return <RateCheck calc={calc} />;
        if (node.panel === 'recap') return <Recap draft={draft} />;
        return null;
      }}
      aside={
        blocking.length > 0 ? (
          <div className="rounded-xl border border-red-300 bg-red-50 p-4 text-sm text-red-900 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200">
            <p className="font-semibold">Does not fit this truck</p>
            <ul className="mt-1 list-disc space-y-1 pl-4">
              {blocking.map((i) => (
                <li key={i.id}>{i.message}</li>
              ))}
            </ul>
          </div>
        ) : undefined
      }
    />
  );
}

/** Their offer against what the carrier needs. */
function RateCheck({ calc }: { calc: RateCalculationResult }) {
  const rows: [string, string][] = [
    ['Their offer', calc.hasOffer ? formatCurrency(calc.carrierRevenue) : 'Not given yet'],
    ['Per loaded mile', formatRatePerMile(calc.ratePerLoadedMile)],
    ['Per mile, with empty miles', formatRatePerMile(calc.effectiveRateAllMiles)],
    ['Carrier’s minimum (do not say it)', formatCurrency(calc.minimumRateToAccept)],
    ['Ask for at least', formatCurrency(calc.recommendedOpeningAsk)],
  ];
  return (
    <div className="rounded-lg border border-slate-200 p-4 dark:border-slate-800">
      <p className="text-sm font-semibold">{calc.resultLabel}</p>
      <dl className="mt-2 grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
        {rows.map(([label, value]) => (
          <div key={label} className="flex justify-between gap-3">
            <dt className="text-slate-600 dark:text-slate-400">{label}</dt>
            <dd className="font-medium tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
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
