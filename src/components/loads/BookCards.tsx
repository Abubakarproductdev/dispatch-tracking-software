'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { Check, ExternalLink } from 'lucide-react';
import { emptyTerms } from '@/lib/calls/brokerFields';
import { calculateLoadRate } from '@/lib/calculations';
import { emptyPlan, realisticRate } from '@/lib/deal';
import { ageText, historyFromLoad, marketHistory, type HistoryRecord } from '@/lib/market';
import { amountPaid } from '@/lib/invoices';
import { todayLocal } from '@/lib/carrierReadiness';
import type { Broker } from '@/types/broker';
import type { Truck } from '@/types/fleet';
import type { Invoice } from '@/types/invoice';
import type { LoadFields, LoadRecord } from '@/types/loadRecord';
import { Field, Tile, cardClass, numberText, outlineClass, primaryClass, toNumber, usd } from './fields';
import { CopyButton } from './visuals';

export interface CardProps {
  load: LoadRecord;
  yourName: string;
  busy: boolean;
  onSave: (fields: Partial<LoadFields>, reason: string) => Promise<unknown> | void;
  /** Typed but not saved yet, so going to another step can save it. null = nothing. */
  onDraft: (draft: Draft | null) => void;
}
export interface Draft {
  fields: Partial<LoadFields>;
  reason: string;
}

/** Tells the page about unsaved typing, and forgets it when the card goes away. */
export function useDraft(draft: Draft | null, onDraft: (draft: Draft | null) => void) {
  useEffect(() => {
    onDraft(draft);
    return () => onDraft(null);
  });
}

/** Shown while something typed is not saved yet. */
export function SaveBar({ off, draft, onSave, onDraft }: { off: boolean; draft: Draft; onSave: CardProps['onSave']; onDraft: CardProps['onDraft'] }) {
  useDraft(draft, onDraft);
  return (
    <div className="sticky bottom-3 z-10 flex items-center justify-between gap-3 rounded-xl border border-blue-300 bg-white p-3 pl-4 shadow-lg dark:border-blue-800 dark:bg-slate-900">
      <span className="text-sm font-medium">Not saved yet</span>
      <button type="button" disabled={off} onClick={() => void onSave(draft.fields, draft.reason)} className={primaryClass}><Check className="h-4 w-4" aria-hidden="true" /> Save</button>
    </div>
  );
}

/** Rate, costs and the carrier's minimum on one line, so the gap is visible. */
function RateLine({ now, min, lane }: { now: number | null; min: number | null; lane: { low: number; high: number } | null }) {
  const top = Math.max(now ?? 0, min ?? 0, lane?.high ?? 0) * 1.25;
  if (!top) return null;
  const x = (n: number) => `${(n / top) * 100}%`;
  return (
    <div className="relative mb-9 mt-9 h-3 rounded-full bg-slate-200 dark:bg-slate-700" role="img" aria-label={`This load ${usd(now, 2)} per mile, minimum ${usd(min, 2)}${lane ? `, lane ${usd(lane.low, 2)} to ${usd(lane.high, 2)}` : ''}`}>
      {lane && <span className="absolute inset-y-0 rounded-full bg-blue-300 dark:bg-blue-700" style={{ left: x(lane.low), width: `max(6px, ${((lane.high - lane.low) / top) * 100}%)` }} />}
      {min !== null && min > 0 && <span className="absolute -bottom-1 -top-1 w-1 -translate-x-1/2 bg-slate-800 dark:bg-slate-100" style={{ left: x(min) }}><span className="absolute left-1/2 top-6 -translate-x-1/2 whitespace-nowrap text-sm">Minimum {usd(min, 2)}</span></span>}
      {now !== null && <span className={`absolute top-1/2 h-6 w-6 -translate-x-1/2 -translate-y-1/2 rounded-full border-4 border-white dark:border-slate-900 ${min !== null && now < min ? 'bg-red-600' : 'bg-emerald-600'}`} style={{ left: x(now) }}><span className="absolute -top-8 left-1/2 -translate-x-1/2 whitespace-nowrap text-sm font-bold">{usd(now, 2)} a mile</span></span>}
    </div>
  );
}

const RELOAD = [{ value: 'good', label: 'Yes, many' }, { value: 'ok', label: 'Some' }, { value: 'poor', label: 'Hardly any' }] as const;

/** Session 1, step 3: is this load worth it. */
export function RateCard({ load, yourName, busy, onSave, onDraft, truck, otherLoads }: CardProps & { truck: Truck | null; otherLoads: LoadRecord[] }) {
  const { rate, miles, stops } = load.call;
  const plan = load.plan ?? emptyPlan();
  const [offer, setOffer] = useState(numberText(rate.brokerBaseRate));
  const [min, setMin] = useState(numberText(rate.carrierMinTargetPerTotalMile ?? truck?.minTargetPerTotalMile));
  const [cost, setCost] = useState(numberText(rate.operatingCostPerMile ?? truck?.operatingCostPerMile));
  const [low, setLow] = useState(numberText(rate.marketLowPerLoadedMile));
  const [high, setHigh] = useState(numberText(rate.marketHighPerLoadedMile));
  const [reload, setReload] = useState(plan.reload);
  const off = busy || !yourName.trim();
  const tolls = plan.routes.find((r) => r.id === plan.chosenRouteId)?.tolls ?? 0;
  const today = todayLocal();
  const draft = {
    ...rate, brokerBaseRate: toNumber(offer), carrierMinTargetPerTotalMile: toNumber(min), operatingCostPerMile: toNumber(cost),
    marketLowPerLoadedMile: toNumber(low), marketHighPerLoadedMile: toNumber(high),
    marketCheckedAt: low !== numberText(rate.marketLowPerLoadedMile) || high !== numberText(rate.marketHighPerLoadedMile) ? today : rate.marketCheckedAt,
  };
  const r = calculateLoadRate({ ...miles, ...draft, fixedTripExpenses: (rate.fixedTripExpenses ?? 0) + tolls });
  const pickup = stops.find((s) => s.type === 'pickup');
  const drop = [...stops].reverse().find((s) => s.type === 'delivery');
  const history = useMemo(
    () => marketHistory(otherLoads.map(historyFromLoad).filter((h): h is HistoryRecord => h !== null), { originCity: pickup?.city ?? '', originState: pickup?.state ?? '', destinationCity: drop?.city ?? '', destinationState: drop?.state ?? '' }, load.call.loadBasics.equipmentRequired),
    [otherLoads, pickup?.city, pickup?.state, drop?.city, drop?.state, load.call.loadBasics.equipmentRequired]
  );
  const lane = realisticRate(draft, history.bookedStats);
  // Never ask for less than is already offered, or than the lane is known to pay.
  const ask = Math.max(r.recommendedOpeningAsk ?? 0, draft.brokerBaseRate ?? 0, lane && miles.loadedMiles ? Math.round(lane.high * miles.loadedMiles) : 0);
  const running = draft.operatingCostPerMile !== null && r.totalMiles ? draft.operatingCostPerMile * r.totalMiles : null;
  const profit = r.hasOffer && running !== null ? r.carrierRevenue - running - tolls - (rate.fixedTripExpenses ?? 0) : null;
  const perMile = r.hasOffer ? r.effectiveRateAllMiles : null;
  const good = perMile !== null && draft.carrierMinTargetPerTotalMile !== null ? perMile >= draft.carrierMinTargetPerTotalMile : null;
  const dirty = JSON.stringify(draft) !== JSON.stringify(rate) || reload !== plan.reload;
  const milesKnown = miles.loadedMiles !== null;

  return (
    <>
      <section className={cardClass}>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Tile label="All miles" value={milesKnown ? r.totalMiles.toLocaleString('en-US') : '?'} />
          <Tile label="Pay per mile" value={usd(perMile, 2)} tone={good === null ? 'plain' : good ? 'good' : 'bad'} />
          <Tile label="Profit" value={usd(profit)} tone={profit === null ? 'plain' : profit > 0 ? 'good' : 'bad'} />
          <Tile label="Ask for" value={ask > 0 ? usd(ask) : '?'} />
        </div>
        <RateLine now={perMile} min={draft.carrierMinTargetPerTotalMile} lane={lane} />
        {good === false && <p role="alert" className="mb-4 font-semibold text-red-700 dark:text-red-400">Below the minimum. Ask for more, or don’t book.</p>}
        {!milesKnown && <p className="mb-4 text-sm text-amber-800 dark:text-amber-300">Add the miles in “Route and time” first.</p>}
        <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-3">
          <Field label="Broker offers" unit="$" value={offer} onChange={setOffer} numeric />
          <Field label="Carrier’s minimum" unit="$/mile" value={min} onChange={setMin} numeric />
          <Field label="Truck costs, with fuel" unit="$/mile" value={cost} onChange={setCost} numeric />
        </div>
        {tolls > 0 && <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">Tolls of {usd(tolls)} on your route are taken off.</p>}
      </section>

      <section className={cardClass}>
        <h3 className="mb-1 font-bold">What does this lane pay?</h3>
        <p className="mb-4 text-sm">
          {lane
            ? <><strong>{usd(lane.low, 2)} to {usd(lane.high, 2)}</strong> a loaded mile{miles.loadedMiles ? <>, so {usd(lane.low * miles.loadedMiles)} to {usd(lane.high * miles.loadedMiles)}</> : ''}. {lane.source === 'board' ? `You saw this ${draft.marketCheckedAt ? ageText(draft.marketCheckedAt.slice(0, 10), today) : 'on a load board'}.` : `From your own ${lane.count} past load${lane.count === 1 ? '' : 's'}, newest ${ageText(history.bookedStats.lastDate, today)}. Not today’s market.`}</>
            : 'No numbers yet. This app has no live rates: look at your load board and type what you see.'}
        </p>
        <div className="grid grid-cols-2 gap-3 sm:max-w-md">
          <Field label="Load board, lowest" unit="$/mile" value={low} onChange={setLow} numeric />
          <Field label="Load board, highest" unit="$/mile" value={high} onChange={setHigh} numeric />
        </div>
      </section>

      <section className={cardClass}>
        <h3 className="mb-3 font-bold">Are there loads out of {drop?.city || 'the delivery city'}?</h3>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Next loads near the delivery">
          {RELOAD.map((o) => <button key={o.value} type="button" aria-pressed={reload === o.value} onClick={() => setReload(o.value)} className={reload === o.value ? primaryClass : outlineClass}>{o.label}</button>)}
        </div>
        <p className="mt-3 text-sm text-slate-600 dark:text-slate-300">
          Look at your load board. {history.outbound.length ? `You booked ${history.outbound.length} load${history.outbound.length === 1 ? '' : 's'} out of ${drop?.state} before, newest ${ageText(history.outboundStats.lastDate, today)}.` : `You have no past loads out of ${drop?.state || 'there'}.`}
          {reload === 'poor' && ' Hard to leave: ask for a higher rate.'}
        </p>
      </section>
      {dirty && <SaveBar off={off} draft={{ fields: { call: { ...load.call, rate: draft }, plan: { ...plan, reload } }, reason: 'Rate and profit worked out' }} onSave={onSave} onDraft={onDraft} />}
    </>
  );
}

const DAYS = [7, 15, 21, 30, 45];

/** Session 1, step 4: may we work with this broker. The ticks are in the checklist beside it. */
export function BrokerVetCard({ load, yourName, busy, onSave, broker, otherLoads, invoices }: Omit<CardProps, 'onDraft'> & { broker: Broker | null; otherLoads: LoadRecord[]; invoices: Invoice[] }) {
  const b = load.call.broker;
  const mc = (broker?.mcNumber || b.mcNumber).trim();
  const days = load.call.terms?.paymentTermsDays ?? null;
  const known = broker?.paymentTermsDays ?? null;
  const off = busy || !yourName.trim();
  const before = otherLoads.filter((l) => load.brokerId && l.brokerId === load.brokerId).length;
  const paid = invoices.filter((i) => load.brokerId && i.brokerId === load.brokerId && i.sentAt && amountPaid(i) > 0 && i.sentTo === 'broker');
  const took = paid.map((i) => Math.round((Date.parse(`${i.payments.at(-1)!.receivedOn}T12:00:00Z`) - Date.parse(i.sentAt!)) / 86_400_000)).filter((n) => n >= 0);
  const setDays = (n: number) => void onSave({ call: { ...load.call, terms: { ...(load.call.terms ?? emptyTerms()), paymentTermsDays: n } } }, `Broker pays in ${n} days`);

  return (
    <>
      <section className={cardClass}>
        <h3 className="text-lg font-bold">{broker?.companyName || b.companyName || 'No broker name'}</h3>
        <p className="mb-4 text-sm text-slate-600 dark:text-slate-300">{[b.contactName, b.phone, b.email].filter((v) => v.trim()).join(' · ') || 'No phone or email yet'}</p>
        {mc ? (
          <div className="mb-4 flex flex-wrap items-center gap-3"><span className="text-3xl font-bold tabular-nums">MC {mc.replace(/^MC\s*#?/i, '')}</span><CopyButton text={mc.replace(/\D/g, '') || mc} label="Copy number" /></div>
        ) : (
          <p className="mb-4 font-semibold text-red-700 dark:text-red-400">No MC number. <Link href={`/loads/${load.id}/edit`} className="underline">Add it</Link></p>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          {[
            { href: 'https://safer.fmcsa.dot.gov/CompanySnapshot.aspx', title: '1. Company page', text: 'Paste the MC. It must say “Broker” and be active. Compare phone and name.' },
            { href: 'https://li-public.fmcsa.dot.gov/', title: '2. Bond page', text: 'Paste the MC. Look for a BMC-84 or BMC-85 of $75,000.' },
          ].map((l) => (
            <a key={l.href} href={l.href} target="_blank" rel="noreferrer" className="rounded-xl border border-slate-300 p-4 hover:border-blue-500 dark:border-slate-700">
              <span className="flex items-center gap-2 font-semibold text-blue-700 dark:text-blue-300">{l.title} <ExternalLink className="h-4 w-4" aria-hidden="true" /></span>
              <span className="mt-1 block text-sm">{l.text}</span>
            </a>
          ))}
        </div>
      </section>

      <section className={cardClass}>
        <h3 className="mb-3 font-bold">When do they pay?</h3>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Payment terms in days">
          {DAYS.map((n) => <button key={n} type="button" disabled={off} aria-pressed={days === n} onClick={() => setDays(n)} className={days === n ? primaryClass : outlineClass}>{n} days</button>)}
        </div>
        <p className="mt-3 text-sm text-slate-600 dark:text-slate-300">
          {known !== null && days !== known && `This broker’s usual terms are ${known} days. `}
          {before ? `You had ${before} other load${before === 1 ? '' : 's'} with them.` : 'You had no other loads with them.'}
          {took.length > 0 && ` They paid ${took.length} invoice${took.length === 1 ? '' : 's'}, on average after ${Math.round(took.reduce((a, n) => a + n, 0) / took.length)} days.`}
        </p>
      </section>
    </>
  );
}
