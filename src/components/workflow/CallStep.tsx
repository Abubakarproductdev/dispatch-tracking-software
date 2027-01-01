'use client';

import { CircleAlert, CircleCheck, CircleHelp, CircleX } from 'lucide-react';
import { NumberInput } from '@/components/carriers/parts';
import { Choice, Field, Tile } from '@/components/ui/fields';
import { useNow } from '@/components/ui/useNow';
import { isAnswered, questionsFor, rateHelp, tellBroker, type AskField, type Question } from '@/lib/brokerCall';
import { profitOf } from '@/lib/filters/profit';
import { agreeRate, setAnswer, setCall } from '@/lib/loadEdit';
import { cityOf, firstPickup, stopTime } from '@/lib/loads';
import { matchTruck, matchVerdict, type MatchItem } from '@/lib/matchTruck';
import type { YesNoUnknown } from '@/types/load';
import type { LoadRecord } from '@/types/loadRecord';
import { AnswerLine, useAnswer } from './Answer';
import { inputOf } from './input';
import { Stops, TruckTypeSelect, useFillBroker } from './LoadForm';
import { Card, CopyButton, Facts, NextStep, Progress, StepPage, quietClass, useLoad } from './parts';

const ANSWERS: { value: YesNoUnknown; label: string }[] = [{ value: 'yes', label: 'Yes' }, { value: 'no', label: 'No' }, { value: 'unknown', label: 'Unknown' }];
const usd = (n: number | null) => (n === null ? 'Unknown' : `${n < 0 ? '-' : ''}$${Math.abs(Math.round(n)).toLocaleString('en-US')}`);

function Ask({ field: f, load }: { field: AskField; load: LoadRecord }) {
  const { change } = useLoad();
  if (f.kind === 'number') return <NumberInput label={f.label} unit={f.unit} below0={f.below0} value={f.get(load)} onChange={(v) => change(f.set(v))} />;
  if (f.kind === 'yesno') return <Choice label={f.label} value={f.get(load)} options={ANSWERS} onChange={(v) => change(f.set(v))} />;
  if (f.kind === 'truck') return <TruckTypeSelect label={f.label} value={load.call.loadBasics.equipmentRequired} onChange={(v) => change(f.set(v ?? ''))} />;
  return <Field label={f.label} unit={f.unit} placeholder={f.placeholder} value={f.get(load)} onChange={(v) => change(f.set(v))} />;
}

const ICON = { ok: CircleCheck, bad: CircleX, check: CircleAlert, unknown: CircleHelp };
const INK = { ok: 'text-emerald-700 dark:text-emerald-400', bad: 'text-red-700 dark:text-red-400', check: 'text-amber-700 dark:text-amber-400', unknown: 'text-slate-500 dark:text-slate-400' };
const WORD = { ok: 'Fits', bad: 'Does not fit', check: 'Check this', unknown: 'Unknown' };

function Match({ items }: { items: MatchItem[] }) {
  const verdict = matchVerdict(items);
  const bad = items.filter((i) => i.state === 'bad');
  const order = ['bad', 'check', 'unknown', 'ok'];
  return (
    <Card title="Does the truck fit?">
      {verdict === 'no' ? (
        <p role="alert" className="mb-3 rounded-lg bg-red-600 p-3 font-bold text-white">Stop. {bad.map((b) => b.text).join('. ')}.</p>
      ) : (
        <p className={`mb-2 font-semibold ${verdict === 'fits' ? INK.ok : verdict === 'check' ? INK.check : ''}`}>{verdict === 'fits' ? 'Yes, type, length and weight fit.' : verdict === 'check' ? 'Maybe. Check the points below.' : 'Not known yet. Ask the points below.'}</p>
      )}
      <ul className="divide-y divide-slate-100 text-sm dark:divide-slate-800">
        {[...items].sort((a, b) => order.indexOf(a.state) - order.indexOf(b.state)).map((i) => {
          const Icon = ICON[i.state];
          return <li key={i.id} className="flex gap-3 py-2"><Icon className={`mt-0.5 h-5 w-5 shrink-0 ${INK[i.state]}`} aria-label={WORD[i.state]} /><span><strong>{i.label}.</strong> {i.text}</span></li>;
        })}
      </ul>
    </Card>
  );
}

function Rate({ load }: { load: LoadRecord }) {
  const w = useLoad();
  const now = useNow();
  const { change, carrier, truck } = w;
  const agreed = load.flow!.rateAgreedAt ? load.call.rate.brokerBaseRate : null;
  const h = rateHelp(inputOf(w, now || Date.parse(load.updatedAt)));
  const terms = load.call.terms;
  const at = (rate: number | null) => (rate === null ? null : profitOf({ ...load, call: { ...load.call, rate: { ...load.call.rate, brokerBaseRate: rate } } }, carrier, truck));
  const offer = at(terms.brokerCounter);
  const profitText = (rate: number | null) => {
    const p = at(rate);
    return !p ? '' : p.total === null ? 'The profit is unknown: miles or cost per mile are missing.' : p.total < 0 ? `Loses ${usd(-p.total)}.` : `Leaves ${usd(p.total)}, $${p.perMile!.toFixed(2)} a mile.`;
  };
  return (
    <Card title="The rate">
      <div className="grid gap-2 sm:grid-cols-3">
        <Tile label="Ask for" value={usd(h.ask)} tone="good" />
        <Tile label="Good deal" value={usd(h.target)} />
        <Tile label="Never under" value={usd(h.floor)} tone={h.floor === null ? 'plain' : 'bad'} />
      </div>
      <p className={`mt-2 ${quietClass}`}>{h.floor === null ? 'The miles and the cost per mile give these numbers.' : '“Never under” is your cost. A good deal leaves 15%. “Ask for” has room to come down.'}</p>
      <ul className="mt-3 space-y-1 text-sm">
        <li>On the board: <strong>{usd(load.flow!.postedRate)}</strong></li>
        <li>Market average: <strong>{h.market ? `$${h.market.perMile.toFixed(2)} a mile${h.market.total === null ? '' : `, ${usd(h.market.total)} for this load`}` : 'Unknown'}</strong>{h.market ? ` (${h.market.source}${h.market.old ? ', older than a week' : ''})` : `. Type it in Step 2 for ${cityOf(firstPickup(load)) || 'the pickup city'}`}</li>
        {h.own && <li>Your own loads {h.own.where}: <strong>${h.own.stats.average!.toFixed(2)}</strong> a mile, from ${h.own.stats.low!.toFixed(2)} to ${h.own.stats.high!.toFixed(2)} ({h.own.stats.withRate} loads, last {h.own.stats.lastDate})</li>}
      </ul>
      {h.arguments.length > 0 && <div className="mt-3 rounded-lg bg-blue-50 p-3 text-sm dark:bg-blue-950/40"><p className="font-semibold">Say this to get more:</p><ul className="mt-1 list-disc space-y-1 pl-5">{h.arguments.map((a) => <li key={a}>{a}</li>)}</ul></div>}
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <div><NumberInput label="Broker offers" unit="$" value={terms.brokerCounter} onChange={(brokerCounter) => change(setCall('terms', { brokerCounter }))} /><p className={`mt-1 text-sm ${offer?.total != null && offer.total < 0 ? 'font-semibold text-red-700 dark:text-red-400' : ''}`}>{profitText(terms.brokerCounter)}</p></div>
        <NumberInput label="You ask" unit="$" value={terms.ourAsk} onChange={(ourAsk) => change(setCall('terms', { ourAsk }))} />
        <div className="rounded-lg border-2 border-emerald-700 p-3 sm:col-span-2"><NumberInput label="Agreed rate" unit="$, all in" value={agreed} onChange={(n) => change(agreeRate(n, new Date().toISOString()))} /><p className="mt-1 text-sm">{agreed === null ? 'Type it when you both say yes. All steps then use it.' : profitText(agreed)}</p></div>
      </div>
    </Card>
  );
}

const GROUPS: Question['group'][] = ['The load', 'Loading', 'Money', 'The broker'];

export function CallStep() {
  const { load, carrier, truck, driver, change, toggle } = useLoad();
  const answer = useAnswer();
  const fill = useFillBroker();
  if (!load) return <StepPage slug="call-broker" needsLoad>{null}</StepPage>;
  const questions = questionsFor(load, truck, carrier);
  const timesKnown = load.call.stops.every((s) => cityOf(s) && s.streetAddress.trim() && stopTime(s));
  const done = questions.filter((q) => isAnswered(q, load)).length + Number(timesKnown);
  const facts = tellBroker(load, carrier, truck, driver);
  const closed = load.flow!.answers.open === 'no';
  return (
    <StepPage slug="call-broker" needsLoad>
      <div className="mb-4 flex flex-col gap-3">
        {closed && <p role="alert" className="rounded-xl bg-red-50 p-4 font-bold text-red-900 dark:bg-red-950/40 dark:text-red-200">The load is gone. Look for another one.</p>}
        {answer && <AnswerLine answer={answer} />}
      </div>
      <div key={load.id} className="grid items-start gap-4 lg:grid-cols-[1fr_400px]">
        <div className="order-2 flex flex-col gap-4 lg:order-1">
          <Card title="Ask the broker" aside={<Progress done={done} all={questions.length + 1} what="known" />}>
            {GROUPS.map((g) => (
              <section key={g} className="mb-5 last:mb-0">
                <h3 className="mb-2 font-bold">{g}</h3>
                <ul className="flex flex-col gap-3">
                  {questions.filter((q) => q.group === g).map((q) => {
                    const known = isAnswered(q, load);
                    return (
                      <li key={q.id} className="rounded-lg border border-slate-200 p-3 dark:border-slate-700" onBlur={q.id === 'broker' ? fill : undefined}>
                        <div className="mb-2 flex items-start gap-2">
                          {known ? <CircleCheck className={`mt-0.5 h-5 w-5 shrink-0 ${INK.ok}`} aria-label="Known" /> : <CircleHelp className={`mt-0.5 h-5 w-5 shrink-0 ${INK.unknown}`} aria-label="Not asked yet" />}
                          <p className="flex-1 font-semibold">“{q.question}”</p>
                          <label className="flex min-h-[36px] cursor-pointer items-center gap-2 text-sm"><input type="checkbox" checked={Boolean(load.checks[`ask:${q.id}`])} onChange={() => toggle(`ask:${q.id}`)} className="h-5 w-5 accent-blue-600" /> Asked</label>
                        </div>
                        <div className={`grid gap-3 ${q.fields.length > 1 ? 'sm:grid-cols-2' : ''}`}>{q.fields.map((f) => <Ask key={f.label} field={f} load={load} />)}</div>
                      </li>
                    );
                  })}
                  {g === 'The load' && (
                    <li className="rounded-lg border border-slate-200 p-3 dark:border-slate-700">
                      <div className="mb-2 flex items-start gap-2">
                        {timesKnown ? <CircleCheck className={`mt-0.5 h-5 w-5 shrink-0 ${INK.ok}`} aria-label="Known" /> : <CircleHelp className={`mt-0.5 h-5 w-5 shrink-0 ${INK.unknown}`} aria-label="Not known yet" />}
                        <p className="flex-1 font-semibold">“What are the exact addresses and times?”</p>
                      </div>
                      <Stops full />
                    </li>
                  )}
                </ul>
              </section>
            ))}
            <label className="block text-sm font-medium"><span className="mb-1 block">Notes from the call</span><textarea rows={3} value={load.flow!.answers.callNotes ?? ''} onChange={(e) => change(setAnswer('callNotes', e.target.value))} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950" /></label>
          </Card>
        </div>
        <div className="order-1 flex flex-col gap-4 lg:order-2">
          <Match items={matchTruck(load, truck, driver, carrier)} />
          <Card title="Tell the broker" aside={<CopyButton text={facts.filter((f) => f.text).map((f) => `${f.label}: ${f.text}`).join('\n')} />}>
            <Facts rows={facts} />
          </Card>
          <Rate load={load} />
          <NextStep slug="driver-confirmation" label="Ask the driver now" />
        </div>
      </div>
    </StepPage>
  );
}
