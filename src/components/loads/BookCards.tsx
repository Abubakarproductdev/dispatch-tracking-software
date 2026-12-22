'use client';

import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, CloudSun, ExternalLink, Loader2, Plus, Route, Trash2, TriangleAlert } from 'lucide-react';
import { useNow } from '@/components/ui/useNow';
import { checkRouteWeather } from '@/lib/api';
import { emptyTerms } from '@/lib/calls/brokerFields';
import { calculateLoadRate } from '@/lib/calculations';
import { PLAN_MPH, emptyPlan, realisticRate, scoreRoutes, tripFit, viaPlaces } from '@/lib/deal';
import { ageText, historyFromLoad, marketHistory, type HistoryRecord } from '@/lib/market';
import { planFromWeather, waypointsVia } from '@/lib/weather/routeInputs';
import { amountPaid } from '@/lib/invoices';
import { todayLocal } from '@/lib/carrierReadiness';
import type { Broker } from '@/types/broker';
import type { Truck } from '@/types/fleet';
import type { Invoice } from '@/types/invoice';
import type { LoadFields, LoadRecord, RouteOption } from '@/types/loadRecord';
import { Field, Tile, buttonClass, cardClass, numberText, outlineClass, primaryClass, toNumber, usd } from './fields';
import { CopyButton } from './visuals';

interface CardProps {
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

const hours = (minutes: number) => `${Math.floor(Math.abs(minutes) / 60)} h${Math.abs(minutes) % 60 ? ` ${Math.round(Math.abs(minutes) % 60)} min` : ''}`;
const at = (ms: number, timeZone: string) => new Date(ms).toLocaleString('en-US', { weekday: 'short', hour: 'numeric', minute: '2-digit', timeZone: timeZone || 'UTC', ...(timeZone ? { timeZoneName: 'short' } : {}) });
const PART_COLORS = { work: 'bg-slate-400', drive: 'bg-blue-600', break: 'bg-amber-400', rest: 'bg-indigo-300 dark:bg-indigo-500', restart: 'bg-indigo-500 dark:bg-indigo-300' } as const;
const PART_NAMES = { work: 'Loading', drive: 'Driving', break: 'Short break', rest: 'Sleep', restart: '34 h rest' } as const;
type Part = keyof typeof PART_COLORS;
const lengthOf = (p: { start: number; end: number }) => (p.end - p.start) / 60_000;

const newRoute = (name: string, miles: number | null): RouteOption => ({ id: crypto.randomUUID(), name, via: '', miles, tolls: null, weather: null });
const WEATHER_LOOK = { green: 'text-emerald-700 dark:text-emerald-400', amber: 'text-amber-800 dark:text-amber-300', red: 'text-red-700 dark:text-red-400' };
const WEATHER_WORD = { green: 'No bad weather found', amber: 'Be careful', red: 'Dangerous weather' };

/** Session 1, step 2: is there enough time, and which way to drive. */
export function RouteTimeCard({ load, yourName, busy, onSave, onDraft, costPerMile, onOpenRoute }: CardProps & { costPerMile: number | null; onOpenRoute: () => void }) {
  const { miles, stops } = load.call;
  const plan = load.plan ?? emptyPlan();
  const [dead, setDead] = useState(numberText(miles.deadheadToPickup));
  const [loaded, setLoaded] = useState(numberText(miles.loadedMiles));
  const [mph, setMph] = useState(String(plan.mph ?? PLAN_MPH));
  const [routes, setRoutes] = useState<RouteOption[]>(plan.routes);
  const [checking, setChecking] = useState<string | null>(null);
  const [problem, setProblem] = useState('');
  const now = useNow();
  // The weather takes some seconds. Nothing else is saved from this card meanwhile, and nothing after it is left.
  const here = useRef(true);
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
    };
  }, []);
  const off = busy || checking !== null || !yourName.trim();
  const speed = toNumber(mph);
  const fit = tripFit(load.call, toNumber(loaded), speed);
  const pickup = stops.find((s) => s.type === 'pickup');
  const drop = [...stops].reverse().find((s) => s.type === 'delivery');
  const scores = scoreRoutes(routes, load.call, speed, costPerMile);
  const dirty = toNumber(dead) !== miles.deadheadToPickup || toNumber(loaded) !== miles.loadedMiles || speed !== (plan.mph ?? PLAN_MPH) || JSON.stringify(routes) !== JSON.stringify(plan.routes);
  const total = fit ? Math.max(fit.dueAt, fit.arriveAt) - (fit.leaveAt - 120 * 60_000) : 0;

  const setRoute = (id: string, patch: Partial<RouteOption>) => setRoutes((list) => list.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  /** Everything typed on this card, with the changes of the button that was pressed. */
  const fields = (list = routes, more: Partial<LoadFields> = {}, chosen = plan.chosenRouteId): Partial<LoadFields> => {
    const picked = list.find((r) => r.id === chosen);
    return {
      call: { ...load.call, miles: { ...miles, deadheadToPickup: toNumber(dead), loadedMiles: picked?.miles ?? toNumber(loaded) } },
      plan: { ...plan, mph: speed, routes: list, chosenRouteId: picked ? chosen : null },
      ...more,
    };
  };
  const choose = (r: RouteOption) => {
    if (r.miles !== null) setLoaded(String(r.miles));
    // Weather of another route says nothing about this one.
    void onSave(fields(routes, { routePlan: r.weather ?? (plan.chosenRouteId && plan.chosenRouteId !== r.id ? null : load.routePlan) }, r.id), `Route picked: ${r.name || r.via || 'route'}`);
  };
  const weather = async (r: RouteOption) => {
    setChecking(r.id);
    setProblem('');
    try {
      const points = waypointsVia(stops, viaPlaces(r.via));
      const data = await checkRouteWeather(points.map((w) => ({ label: w.id, query: w.query })));
      if (!here.current) return;
      const missing = points.filter((w) => data.notFound.includes(w.id)).map((w) => w.query || w.label);
      const saved = planFromWeather(data, points, { mph: speed || PLAN_MPH, miles: r.miles, hours: { drive: null, duty: null, cycle: null }, now, by: yourName.trim() });
      if (missing.length) setProblem(`Not found: ${missing.join(', ')}. Write it as “Amarillo, TX”.`);
      if (!saved) return;
      const list = routes.map((x) => (x.id === r.id ? { ...x, weather: saved } : x));
      setRoutes(list);
      await onSave(fields(list, plan.chosenRouteId === r.id ? { routePlan: saved } : {}), `Weather checked on route ${r.name || r.via || ''}`.trim());
    } catch (e) {
      setProblem(e instanceof Error ? e.message : 'The weather could not be read. Try again.');
    } finally {
      setChecking(null);
    }
  };

  return (
    <>
      <section className={cardClass}>
        <h3 className="mb-4 font-bold">Is there enough time?</h3>
        {fit ? (
          <div className="mb-5 flex flex-col gap-4">
            <p className={`text-2xl font-bold ${fit.spare < 0 ? 'text-red-700 dark:text-red-400' : fit.spare < 120 ? 'text-amber-800 dark:text-amber-300' : 'text-emerald-700 dark:text-emerald-400'}`}>
              {fit.spare < 0 ? `No: ${hours(fit.spare)} too late` : `Yes, ${hours(fit.spare)} to spare`}
            </p>
            <div>
              <div className="flex h-8 w-full overflow-hidden rounded-md bg-slate-100 dark:bg-slate-800" role="img" aria-label={`Driving ${hours(fit.driveMinutes)}, ${fit.breaks} short breaks, ${fit.rests} sleeps. ${fit.spare < 0 ? 'Late' : 'Spare'} ${hours(fit.spare)}.`}>
                {fit.parts.map((p, i) => <span key={i} title={`${PART_NAMES[p.kind]}: ${hours(lengthOf(p))}`} className={PART_COLORS[p.kind]} style={{ width: `${((p.end - p.start) / total) * 100}%` }} />)}
              </div>
              <div className="mt-1.5 flex flex-wrap justify-between gap-x-4 text-sm">
                <span>Pickup {at(fit.leaveAt - 120 * 60_000, pickup?.timeZone ?? '')}</span>
                <span>Arrives {at(fit.arriveAt, drop?.timeZone ?? '')}, must be there by <strong>{at(fit.dueAt, drop?.timeZone ?? '')}</strong></span>
              </div>
              <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate-600 dark:text-slate-300">
                {(Object.keys(PART_NAMES) as Part[]).filter((k) => fit.parts.some((p) => p.kind === k)).map((k) => (
                  <li key={k} className="flex items-center gap-1.5"><span className={`h-3 w-3 rounded-sm ${PART_COLORS[k]}`} aria-hidden="true" />{PART_NAMES[k]} {hours(fit.parts.filter((p) => p.kind === k).reduce((n, p) => n + lengthOf(p), 0))}</li>
                ))}
              </ul>
            </div>
          </div>
        ) : (
          <p className="mb-4 text-sm text-slate-600 dark:text-slate-300">
            {!pickup?.date || !drop?.date || !(pickup.startTime || pickup.endTime) || !(drop.startTime || drop.endTime)
              ? <>Needs the pickup and delivery times. <Link href={`/loads/${load.id}/edit`} className="font-semibold text-blue-700 hover:underline dark:text-blue-300">Add them</Link></>
              : 'Type the loaded miles to see it.'}
          </p>
        )}
        <div className="grid grid-cols-2 items-end gap-3 sm:grid-cols-3">
          <Field label="Empty miles to pickup" value={dead} onChange={setDead} numeric />
          <Field label="Loaded miles" value={loaded} onChange={setLoaded} numeric />
          <Field label="Average speed" unit="mph" value={mph} onChange={setMph} numeric />
        </div>
      </section>

      <section className={cardClass}>
        <h3 className="mb-1 font-bold">Which way to drive?</h3>
        <p className="mb-4 text-sm text-slate-600 dark:text-slate-300">Take the ways, miles and tolls from your truck map. This app cannot see traffic, closed roads or low bridges.</p>
        <ul className="flex flex-col gap-3">
          {routes.map((r) => {
            const s = scores.find((x) => x.id === r.id)!;
            const picked = plan.chosenRouteId === r.id;
            return (
              <li key={r.id} className={`rounded-xl border-2 p-4 ${picked ? 'border-emerald-500' : 'border-slate-200 dark:border-slate-700'}`}>
                <div className="grid grid-cols-2 items-end gap-3">
                  <Field label="Road" value={r.name} placeholder="I-40" onChange={(name) => setRoute(r.id, { name })} />
                  <Field label="Cities on the way" value={r.via} placeholder="Amarillo, TX; Tulsa, OK" onChange={(via) => setRoute(r.id, { via, weather: null })} />
                  <Field label="Miles" value={numberText(r.miles)} numeric onChange={(v) => setRoute(r.id, { miles: toNumber(v) })} />
                  <Field label="Tolls ($)" value={numberText(r.tolls)} numeric onChange={(v) => setRoute(r.id, { tolls: toNumber(v) })} />
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
                  {s.best && <span className="rounded-md bg-emerald-700 px-2 py-1 font-semibold text-white">Best of these</span>}
                  {s.driveMinutes !== null && <span>{hours(s.driveMinutes)} driving</span>}
                  {s.cost !== null && <span>Costs about {usd(s.cost)}</span>}
                  {s.onTime === false && <span className="font-semibold text-red-700 dark:text-red-400">Too slow</span>}
                  {r.weather && <span className={`font-semibold ${WEATHER_LOOK[r.weather.level]}`}>{WEATHER_WORD[r.weather.level]}</span>}
                </div>
                {r.weather && r.weather.waypoints.some((w) => w.warnings.length > 0) && (
                  <ul className="mt-2 flex flex-col gap-1 text-sm">
                    {r.weather.waypoints.filter((w) => w.warnings.length).slice(0, 4).map((w) => <li key={w.label} className="flex gap-2"><TriangleAlert className={`mt-0.5 h-4 w-4 shrink-0 ${WEATHER_LOOK[w.level]}`} aria-hidden="true" /><span><strong>{w.name}</strong> {w.warnings[0]}</span></li>)}
                  </ul>
                )}
                <div className="mt-3 flex flex-wrap gap-2">
                  <button type="button" disabled={off || picked} onClick={() => choose(r)} className={picked ? `${buttonClass} bg-emerald-700 text-white disabled:opacity-100` : primaryClass}><Check className="h-4 w-4" aria-hidden="true" /> {picked ? 'Your route' : 'Use this route'}</button>
                  <button type="button" disabled={off} onClick={() => void weather(r)} className={outlineClass}>{checking === r.id ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <CloudSun className="h-4 w-4" aria-hidden="true" />} Check weather</button>
                  <button type="button" onClick={() => setRoutes((list) => list.filter((x) => x.id !== r.id))} aria-label={`Remove route ${r.name}`} className={`${buttonClass} text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800`}><Trash2 className="h-4 w-4" aria-hidden="true" /></button>
                </div>
              </li>
            );
          })}
        </ul>
        <div className="mt-3 flex flex-wrap gap-2">
          {routes.length < 3 && <button type="button" onClick={() => setRoutes((list) => [...list, newRoute('', list.length ? null : toNumber(loaded))])} className={outlineClass}><Plus className="h-4 w-4" aria-hidden="true" /> {routes.length ? 'Compare another way' : 'Add a route'}</button>}
          <button type="button" onClick={onOpenRoute} className={outlineClass}><Route className="h-4 w-4" aria-hidden="true" /> Full weather page</button>
        </div>
        {problem && <p role="alert" className="mt-3 text-sm font-medium text-red-700 dark:text-red-400">{problem}</p>}
      </section>
      {dirty && <SaveBar off={off} draft={{ fields: fields(), reason: 'Miles and routes written down' }} onSave={onSave} onDraft={onDraft} />}
    </>
  );
}

/** Tells the page about unsaved typing, and forgets it when the card goes away. */
export function useDraft(draft: Draft | null, onDraft: (draft: Draft | null) => void) {
  useEffect(() => {
    onDraft(draft);
    return () => onDraft(null);
  });
}

/** Shown while something typed is not saved yet. */
function SaveBar({ off, draft, onSave, onDraft }: { off: boolean; draft: Draft; onSave: CardProps['onSave']; onDraft: CardProps['onDraft'] }) {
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
