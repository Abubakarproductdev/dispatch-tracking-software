'use client';

import { useState } from 'react';
import { CostForm } from '@/components/carriers/forms';
import { NumberInput } from '@/components/carriers/parts';
import { Choice, Tile, cardClass, fieldClass, primaryClass } from '@/components/ui/fields';
import { useWorkspace } from '@/components/workspace/Workspace';
import { DeleteCost } from '@/components/workspace/Deletes';
import { COST_LINES, US_AVERAGE, costPerMile, emptyCostSheet, type CostLine } from '@/lib/costPerMile';
import type { CostPer, CostSheet } from '@/types/cost';
import { Card, CarrierLink, NextStep, StepPage, linkClass, quietClass } from './parts';

const money = (n: number | null, digits = 2) => (n === null ? 'Unknown' : `$${n.toFixed(digits)}`);
const PER: { value: CostPer; label: string }[] = [{ value: 'week', label: 'a week' }, { value: 'month', label: 'a month' }, { value: 'year', label: 'a year' }, { value: 'mile', label: 'a mile' }];

function Line({ line, sheet, set }: { line: CostLine; sheet: CostSheet; set: (change: (s: CostSheet) => CostSheet) => void }) {
  const now = sheet.lines[line.id] ?? { amount: null, per: line.per };
  const save = (change: Partial<typeof now>) => set((s) => ({ ...s, lines: { ...s.lines, [line.id]: { ...(s.lines[line.id] ?? { amount: null, per: line.per }), ...change } } }));
  return (
    <div>
      <div className="flex items-end gap-2">
        <div className="min-w-0 flex-1"><NumberInput label={line.label} unit="$" value={now.amount} onChange={(amount) => save({ amount })} /></div>
        <div className="w-28 shrink-0">
          <select aria-label={`${line.label}: how often`} value={now.per} onChange={(e) => save({ per: e.target.value as CostPer })} className={fieldClass}>
            {PER.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
          </select>
        </div>
      </div>
      <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{line.about}</p>
    </div>
  );
}

export function CostStep() {
  const w = useWorkspace();
  const c = w.carrier;
  // Without a carrier the calculator still works, it just cannot be saved.
  const [loose, setLoose] = useState<CostSheet>(emptyCostSheet);
  const [way, setWay] = useState<'work' | 'type'>('work');
  const sheet = c ? (c.costSheet ?? emptyCostSheet()) : loose;
  const set = (change: (s: CostSheet) => CostSheet) => (c ? w.edit('carriers', c.id, (now) => ({ costSheet: change(now.costSheet ?? emptyCostSheet()) })) : setLoose(change));
  const r = costPerMile(sheet);
  const saved = c?.costPerMile ?? null;
  const most = Math.max(...r.parts.map((p) => p.perMile), 0.01);
  const same = saved?.source === 'calculated' && saved.perMile === r.perMile;

  return (
    <StepPage slug="cost-per-mile" action={<NextStep slug="market-analysis" strong={false} />}>
      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <Tile label={c ? `Saved for ${c.companyName || 'this carrier'}` : 'Saved'} value={saved ? `${money(saved.perMile)} a mile` : 'Unknown'} tone={saved ? 'good' : 'plain'} />
        <Tile label="US average, without tolls" value={`${money(US_AVERAGE.total)} a mile`} />
        <div className={`${cardClass} flex items-center !p-3`}><Choice label="How do you want to do it?" value={way} options={[{ value: 'work', label: 'Work it out' }, { value: 'type', label: 'Type my own' }]} onChange={setWay} /></div>
      </div>

      {way === 'type' ? (c ? <CostForm carrier={c} /> : <p className={cardClass}>Pick or add a carrier first, so the number has a place to be saved. <CarrierLink>Open Carrier Assignment</CarrierLink></p>) : (
        <div className="grid gap-4 lg:grid-cols-[1fr_360px]">
          <div className="flex flex-col gap-4">
            <Card title="Miles and fuel">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <NumberInput label="Miles in a month" value={sheet.milesPerMonth} onChange={(milesPerMonth) => set((s) => ({ ...s, milesPerMonth }))} />
                  <p className={quietClass}>All miles of this truck, loaded and empty.</p>
                </div>
                <div>
                  <NumberInput label="Empty miles out of 100" value={sheet.emptyPercent} onChange={(emptyPercent) => set((s) => ({ ...s, emptyPercent }))} />
                  <p className={quietClass}>Shows what each paid mile must bring.</p>
                </div>
                <div>
                  <NumberInput label="Diesel price" unit="$ a gallon" value={sheet.fuelPrice} onChange={(fuelPrice) => set((s) => ({ ...s, fuelPrice }))} />
                  <p className={quietClass}>What the truck really pays. <a href="https://www.eia.gov/petroleum/gasdiesel/" target="_blank" rel="noreferrer" className={linkClass}>US price of this week</a></p>
                </div>
                <div>
                  <NumberInput label="Miles per gallon" value={sheet.milesPerGallon ?? null} onChange={(milesPerGallon) => set((s) => ({ ...s, milesPerGallon }))} />
                  {w.truck?.milesPerGallon && sheet.milesPerGallon === null ? <button type="button" onClick={() => set((s) => ({ ...s, milesPerGallon: w.truck!.milesPerGallon }))} className={`text-sm ${linkClass}`}>Use {w.truck.milesPerGallon} from the truck</button> : <p className={quietClass}>From the ELD or the fuel receipts.</p>}
                </div>
              </div>
            </Card>
            <Card title="Fixed costs"><p className={`-mt-2 mb-3 ${quietClass}`}>You pay these even when the truck stands still.</p><div className="grid gap-4 sm:grid-cols-2">{COST_LINES.filter((l) => l.kind === 'fixed').map((l) => <Line key={l.id} line={l} sheet={sheet} set={set} />)}</div></Card>
            <Card title="Running costs"><p className={`-mt-2 mb-3 ${quietClass}`}>These grow with every mile.</p><div className="grid gap-4 sm:grid-cols-2">{COST_LINES.filter((l) => l.kind === 'running').map((l) => <Line key={l.id} line={l} sheet={sheet} set={set} />)}</div></Card>
          </div>

          <div className="order-first lg:order-none">
            <section className={`${cardClass} lg:sticky lg:top-4`} aria-label="Result">
              <p className="text-sm">One mile costs</p>
              <p className="text-4xl font-bold tabular-nums">{money(r.perMile)}</p>
              {r.problem ? <p className={`mt-1 ${quietClass}`}>{r.problem}</p> : <p className={`mt-1 ${quietClass}`}>Fixed {money(r.fixedPerMile)} + running {money(r.runningPerMile)}</p>}
              {r.perLoadedMile !== null && <p className="mt-2 text-sm">Each paid mile must bring <strong>{money(r.perLoadedMile)}</strong>, because {sheet.emptyPercent} of 100 miles are empty.</p>}
              {r.fixedPerDay !== null && <p className="mt-1 text-sm">A parked day costs <strong>${r.fixedPerDay}</strong>.</p>}
              {r.parts.length > 0 && (
                <ul className="mt-4 space-y-2" aria-label="Cost of one mile by part">
                  {[...r.parts].sort((a, b) => b.perMile - a.perMile).map((p) => {
                    const us = p.id === 'fuel' ? US_AVERAGE.fuel : US_AVERAGE.lines[p.id];
                    return (
                      <li key={p.id} className="text-sm">
                        <span className="flex justify-between gap-2"><span>{p.label}</span><span className="font-semibold tabular-nums">{money(p.perMile)}</span></span>
                        <span className="mt-0.5 block h-2 rounded-r bg-blue-600" style={{ width: `${Math.max(1, (p.perMile / most) * 100)}%` }} aria-hidden />
                        {us !== undefined && <span className="text-xs text-slate-500 dark:text-slate-400">US average {money(us)}</span>}
                      </li>
                    );
                  })}
                </ul>
              )}
              {r.missing.length > 0 && <p className="mt-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-950 dark:bg-amber-950/40 dark:text-amber-100"><strong>Not counted, because it is unknown:</strong> {r.missing.join(', ')}. The real cost may be higher.</p>}
              {c ? (
                <button type="button" disabled={r.perMile === null || same} onClick={() => w.edit('carriers', c.id, { costPerMile: { perMile: r.perMile!, source: 'calculated', savedAt: new Date().toISOString(), tollsIncluded: 'no' } })} className={`mt-4 w-full ${primaryClass}`}>
                  {same ? 'Saved' : r.perMile === null ? 'Nothing to save yet' : `Save ${money(r.perMile)} for ${c.companyName || 'this carrier'}`}
                </button>
              ) : <p className="mt-4 text-sm"><CarrierLink>Pick a carrier</CarrierLink> to save it.</p>}
              {c && <div className="mt-3"><DeleteCost carrier={c} /></div>}
              <p className="mt-4 text-xs text-slate-500 dark:text-slate-400">Way of counting: monthly costs ÷ all miles + costs of each mile. US numbers: <a href={US_AVERAGE.href} target="_blank" rel="noreferrer" className="underline">{US_AVERAGE.source}</a>. Only to compare.</p>
            </section>
          </div>
        </div>
      )}
    </StepPage>
  );
}
