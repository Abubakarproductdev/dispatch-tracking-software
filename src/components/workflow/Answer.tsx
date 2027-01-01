'use client';

/** The three filters and the one answer. Used in Step 3 and, short, in Step 4. */
import Link from 'next/link';
import { useState } from 'react';
import { ArrowRight, Route as RouteIcon } from 'lucide-react';
import { CostForm, DriverForm } from '@/components/carriers/forms';
import { cardClass, outlineClass, primaryClass } from '@/components/ui/fields';
import { useNow } from '@/components/ui/useNow';
import { FILTERS, checkLoad, runRules, type FilterInput, type FilterResult, type LoadAnswer, type Verdict } from '@/lib/filters';
import type { AiAnswer } from '@/types/ai';
import { profitOf } from '@/lib/filters/profit';
import { hasPreferences } from '@/lib/carrierSummary';
import { emptyDriverFields } from '@/lib/fleet';
import { cityOf, lastDelivery, milesOf, routeOf } from '@/lib/loads';
import { spell } from '@/lib/routing/trip';
import { AiButton, AiNote, freshAi } from './Ai';
import { inputOf } from './input';
import { Card, VERDICTS, VerdictPill, linkClass, quietClass, useLoad } from './parts';
import { RateForm, RateServices } from './RateForm';
import { useRoute } from './useRoute';

const money = (n: number) => `${n < 0 ? '-' : ''}$${Math.abs(n).toLocaleString('en-US', { maximumFractionDigits: 0 })}`;

export interface FullAnswer extends LoadAnswer { input: FilterInput; ai: AiAnswer | null }
/** The rules, with the AI on top when it was asked about exactly these numbers. */
export function useAnswer(): FullAnswer | null {
  const w = useLoad();
  const now = useNow();
  if (!w.load || !now) return null;
  const input = inputOf(w, now);
  const ai = w.load.flow?.ai ? freshAi(input, runRules(input)) : null;
  return { ...checkLoad(input, ai), input, ai };
}

const TONE: Record<LoadAnswer['overall'], Verdict> = { good: 'pass', maybe: 'caution', not_good: 'fail' };

export function AnswerCard({ answer }: { answer: FullAnswer }) {
  const w = useLoad();
  const { go } = w;
  const v = VERDICTS[answer.tooLittle ? 'unknown' : TONE[answer.overall]];
  return (
    <section className={`rounded-xl p-5 ${v.box}`} aria-label="Answer">
      <p className="flex items-center gap-2 text-3xl font-bold"><v.icon className="h-8 w-8 shrink-0" aria-hidden /> {answer.title}</p>
      <p className="mt-1">{answer.why}.</p>
      {answer.suggestions.length > 0 && <ul className="mt-3 list-disc space-y-1 pl-5 text-sm">{answer.suggestions.slice(0, 4).map((s) => <li key={s}>{s}</li>)}</ul>}
      {answer.ai && answer.ai.broker.length > 0 && <><p className="mt-3 text-sm font-semibold">On the phone with the broker</p><ul className="list-disc space-y-1 pl-5 text-sm">{answer.ai.broker.map((s) => <li key={s}>{s}</li>)}</ul></>}
      {w.load && <div className="mt-4"><AiButton key={w.load.id} tools={{ ...w, load: w.load }} now={answer.input.now} answer={answer.ai} main={answer.overall !== 'good'} /></div>}
      <button type="button" onClick={() => go('call-broker')} className={`mt-3 ${answer.overall === 'good' ? primaryClass : outlineClass}`}>{answer.overall === 'good' ? 'Move to Step 4: Call Broker' : 'Move to Step 4 anyway'} <ArrowRight className="h-4 w-4" aria-hidden /></button>
    </section>
  );
}

/** Asked right here when the driver's wishes are not saved yet. */
function AskWishes() {
  const w = useLoad();
  const [open, setOpen] = useState(false);
  const [problem, setProblem] = useState('');
  if (!w.carrier) return <p className="text-sm">Pick a carrier on top first. Then you can type what the driver wants.</p>;
  const start = async () => {
    setOpen(true);
    if (w.driver) return;
    try {
      w.choose({ driverId: await w.add('drivers', { ...emptyDriverFields(), carrierId: w.carrier!.id, assignedTruckId: w.truck?.id ?? null }) });
    } catch (e) {
      setProblem(e instanceof Error ? e.message : 'Try again.');
    }
  };
  if (open && w.driver) return <div className="flex flex-col gap-3"><DriverForm driver={w.driver} /><button type="button" onClick={() => setOpen(false)} className={outlineClass}>Close</button></div>;
  if (w.driver && hasPreferences(w.driver.preferences)) return null;
  return (
    <div className="rounded-lg bg-blue-50 p-3 text-sm dark:bg-blue-950/40">
      <p className="mb-2 font-semibold">What does the driver want? Tell the app first.</p>
      <button type="button" onClick={() => void start()} className={primaryClass}>Type the driver’s wishes</button>
      {problem && <p role="alert" className="mt-2 text-red-700 dark:text-red-400">{problem}</p>}
    </div>
  );
}

function Sum() {
  const { load, carrier, truck } = useLoad();
  const p = profitOf(load!, carrier, truck);
  if (!p.income.length && !p.costs.length) return null;
  const row = (label: string, amount: number, how: string, minus: boolean) => (
    <tr key={label} className="border-b border-slate-100 align-top dark:border-slate-800">
      <td className="py-1.5 pr-2">{label}<span className="block text-xs text-slate-500 dark:text-slate-400">{how}</span></td>
      <td className="py-1.5 text-right font-semibold tabular-nums">{minus ? '-' : ''}{money(amount)}</td>
    </tr>
  );
  return (
    <table className="w-full text-sm">
      <caption className="mb-1 text-left font-semibold">The calculation</caption>
      <tbody>
        {p.income.map((l) => row(l.label, l.amount, l.how, false))}
        {p.costs.map((l) => row(l.label, l.amount, l.how, true))}
        <tr><td className="py-2 font-bold">Profit</td><td className="py-2 text-right text-lg font-bold tabular-nums">{p.total === null ? 'Unknown' : money(p.total)}</td></tr>
      </tbody>
    </table>
  );
}

function FilterCard({ result, name }: { result: FilterResult; name: string }) {
  const w = useLoad();
  const [form, setForm] = useState(false);
  const drop = w.load ? lastDelivery(w.load) : undefined;
  const equipment = w.truck?.equipment ?? w.load?.call.loadBasics.equipmentRequired ?? 'dry_van';
  return (
    <Card title={name} aside={<VerdictPill verdict={result.verdict} />}>
      <AiNote result={result} />
      {result.id === 'fit' && <div className="mb-3 empty:hidden"><AskWishes /></div>}
      {result.id === 'profit' && !w.carrier?.costPerMile && <div className="mb-3">{w.carrier ? <CostForm carrier={w.carrier} /> : <p className="text-sm">Pick a carrier on top first. Then you can type the cost per mile.</p>}</div>}
      <ul className="divide-y divide-slate-100 dark:divide-slate-800">
        {result.checks.map((c) => {
          const v = VERDICTS[c.verdict];
          return (
            <li key={c.id} className="flex gap-3 py-2.5 text-sm">
              <v.icon className={`mt-0.5 h-5 w-5 shrink-0 ${v.ink}`} aria-label={c.verdict === 'unknown' ? 'Unknown' : v.label} />
              <div className="min-w-0"><p className="text-slate-600 dark:text-slate-300">{c.question}</p><p className="font-semibold">{c.answer}</p>{c.why && <p className="text-xs text-slate-500 dark:text-slate-400">{c.why}</p>}</div>
            </li>
          );
        })}
      </ul>
      {result.id === 'profit' && <div className="mt-3"><Sum /></div>}
      {result.id === 'market' && (
        <div className="mt-3">
          {form ? <RateForm place={cityOf(drop)} equipment={equipment} onDone={() => setForm(false)} /> : <button type="button" onClick={() => setForm(true)} className={outlineClass}>Type rates for {cityOf(drop) || 'the delivery city'}</button>}
          <RateServices />
        </div>
      )}
      {result.missing.length > 0 && <p className={`mt-2 ${quietClass}`}><strong>Fill in for a better answer:</strong> {result.missing.join(', ')}.</p>}
    </Card>
  );
}

export function RouteCard() {
  const w = useLoad();
  const { load, change } = w;
  const r = useRoute(w);
  const found = routeOf(load!);
  const m = milesOf(load!);
  const options = found ? load!.plan!.routes.filter((x) => x.facts) : [];
  const trouble = found?.route.facts.trouble.slice(0, 3) ?? [];
  return (
    <Card title="Route" aside={<button type="button" disabled={r.working} onClick={() => void r.work()} className={found?.timed ? outlineClass : primaryClass}><RouteIcon className="h-4 w-4" aria-hidden /> {r.working ? 'Working it out…' : found ? 'Work it out again' : 'Work out the route'}</button>}>
      <p className="text-2xl font-bold tabular-nums">{m.loaded === null ? 'Miles unknown' : `${m.loaded.toLocaleString('en-US')} loaded miles`}</p>
      <p className={quietClass}>{m.empty === null ? 'Empty miles unknown' : `${m.empty.toLocaleString('en-US')} empty miles`}{m.source && ` · ${m.source}`}</p>
      {r.problem && <p role="alert" className="mt-2 text-sm text-red-700 dark:text-red-400">{r.problem}</p>}
      {r.note && <p className="mt-2 text-sm">{r.note}</p>}
      {load!.plan?.trip && !found && <p className="mt-2 text-sm text-amber-700 dark:text-amber-400">The places changed. Work out the route again.</p>}
      {found && !found.timed && <p className="mt-2 text-sm text-amber-700 dark:text-amber-400">An address or a time changed. Work it out again for the exact miles and times.</p>}
      {options.length > 0 && (
        <ul className="mt-3 space-y-2" aria-label="Ways to drive">
          {options.map((o) => {
            const picked = o.id === found!.route.id;
            return (
              <li key={o.id}>
                <button type="button" aria-pressed={picked} onClick={() => change((l) => ({ plan: { ...l.plan!, chosenRouteId: o.id }, routePlan: o.weather, call: { ...l.call, miles: { ...l.call.miles, loadedMiles: o.miles, mileageSource: 'Route map' } } }))} className={`w-full rounded-lg border-2 p-2.5 text-left text-sm ${picked ? 'border-blue-600' : 'border-slate-200 hover:border-slate-400 dark:border-slate-700'}`}>
                  <span className="font-semibold">{o.name}</span> {o.facts!.tags.slice(0, 2).map((t) => <span key={t} className="ml-1 rounded-full bg-slate-100 px-2 py-0.5 text-xs dark:bg-slate-800">{t}</span>)}
                  <span className="block">{o.miles} miles, {spell(o.facts!.driveMinutes)} of driving, {o.facts!.tollHigh === null ? 'tolls unknown' : o.facts!.tollHigh === 0 ? 'no tolls' : `${money(o.facts!.tollHigh)} tolls`}</span>
                  {o.facts!.limits.length > 0 && <span className="block text-red-700 dark:text-red-400">{o.facts!.limits[0]}</span>}
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {trouble.length > 0 && <ul className="mt-3 list-disc space-y-1 pl-5 text-sm">{trouble.map((t) => <li key={t.text}>{t.text}</li>)}</ul>}
      {found && load!.plan!.trip!.notes.length > 0 && (
        <details className="mt-2 text-sm">
          <summary className="min-h-[44px] cursor-pointer py-2.5 font-semibold">Good to know ({load!.plan!.trip!.notes.length})</summary>
          <ul className="list-disc space-y-1 pl-5">{load!.plan!.trip!.notes.map((n) => <li key={n}>{n}</li>)}</ul>
        </details>
      )}
      {found && <p className={`mt-3 ${quietClass}`}>Worked out {new Date(load!.plan!.trip!.at).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}. Always follow the truck GPS and the road signs.</p>}
    </Card>
  );
}

export function Filters({ answer }: { answer: LoadAnswer }) {
  return <>{answer.results.map((r) => <FilterCard key={r.id} result={r} name={`Filter ${FILTERS.findIndex((f) => f.id === r.id) + 1}: ${FILTERS.find((f) => f.id === r.id)!.name}`} />)}</>;
}

/** One line for Step 4: is it still good to book? */
export function AnswerLine({ answer }: { answer: LoadAnswer }) {
  const w = useLoad();
  const r = useRoute(w);
  const ready = routeOf(w.load!)?.timed;
  return (
    <div className={`${cardClass} flex flex-wrap items-center gap-3 !p-3`}>
      <VerdictPill verdict={answer.tooLittle ? 'unknown' : TONE[answer.overall]} label={answer.title} />
      <p className="min-w-0 flex-1 text-sm">{answer.why}.</p>
      {!ready && <button type="button" disabled={r.working} onClick={() => void r.work()} className={outlineClass}><RouteIcon className="h-4 w-4" aria-hidden /> {r.working ? 'Working it out…' : 'Work out the route'}</button>}
      <Link href="/workflow/find-loads" className={`text-sm ${linkClass}`}>See the three filters</Link>
      {r.problem && <p role="alert" className="w-full text-sm text-red-700 dark:text-red-400">{r.problem}</p>}
    </div>
  );
}
