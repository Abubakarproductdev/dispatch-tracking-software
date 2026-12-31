'use client';

import { useState } from 'react';
import { LocateFixed, Trash2 } from 'lucide-react';
import { NumberInput } from '@/components/carriers/parts';
import { Field, cardClass, fieldClass, outlineClass, primaryClass } from '@/components/ui/fields';
import { useNow } from '@/components/ui/useNow';
import { useYourName } from '@/components/ui/useYourName';
import { useWorkspace } from '@/components/workspace/Workspace';
import { fetchMiles, findPlace } from '@/lib/api';
import { truckText } from '@/lib/carrierSummary';
import { EQUIPMENT_LABELS } from '@/lib/defaults';
import { EQUIPMENT_ORDER, NO_AVAILABILITY } from '@/lib/fleet';
import type { Verdict } from '@/lib/filters';
import { historyFromLoad, rateStats, sameState } from '@/lib/market';
import { compareMove, demand, direction, isOld, rateFor, sourceText } from '@/lib/marketRates';
import { codeOf, nearbyHubs, placeText, readPlace } from '@/lib/places';
import { kindOf } from '@/lib/routing/trucks';
import type { EquipmentType } from '@/types/load';
import { Card, NextStep, StepPage, VERDICTS, linkClass, quietClass } from './parts';
import { RateForm, RateServices } from './RateForm';

const money = (n: number) => `$${n.toFixed(2)}`;
const usd = (n: number) => `${n < 0 ? '-' : '+'}$${Math.abs(n).toLocaleString('en-US')}`;
const WORTH = { yes: { text: 'Worth it', verdict: 'pass' }, close: { text: 'About the same', verdict: 'caution' }, no: { text: 'Not worth it', verdict: 'fail' } } as const;

export function MarketStep() {
  const w = useWorkspace();
  const now = useNow();
  const [yourName] = useYourName();
  const [typed, setTyped] = useState<string | null>(null);
  const [type, setType] = useState<EquipmentType | null>(null);
  const [found, setFound] = useState<{ for: string; lat: number; lon: number } | null>(null);
  const [busy, setBusy] = useState('');
  const [problem, setProblem] = useState('');
  const [formFor, setFormFor] = useState<string | null>(null);
  const [nextMiles, setNextMiles] = useState<number | null>(500);
  /** Real truck miles, by "from > to". */
  const [road, setRoad] = useState<Record<string, number>>({});

  const from = typed ?? (w.truck?.availability?.location || '');
  const equipment = type ?? w.truck?.equipment ?? 'dry_van';
  const place = readPlace(from);
  const name = placeText(place);
  const today = now ? new Date(now).toLocaleDateString('en-CA') : '';
  const cost = w.carrier?.costPerMile?.perMile ?? null;
  const hit = rateFor(w.market_rates, place, equipment);
  const out = hit?.rate.outPerMile ?? null;
  const way = hit ? direction(hit.rate) : null;
  const need = hit ? demand(hit.rate) : null;
  const old = Boolean(hit && today && isOld(hit.rate, today));
  const own = rateStats(w.loads.map(historyFromLoad).filter((r) => r !== null).filter((r) => r.source === 'booked_load' && r.equipment === equipment && sameState(codeOf(r.originState), codeOf(place.state))));

  const look = async () => {
    setProblem('');
    if (!from.trim()) return setProblem('Type where the truck is, for example Dallas, TX.');
    setBusy('place');
    try {
      const at = await findPlace(from.trim());
      if (!at) setProblem(`“${from}” was not found on the map. Check the city and the state.`);
      else {
        setFound({ for: from, lat: at.lat, lon: at.lon });
        // The other tabs use the same place.
        if (w.truck && w.truck.availability?.location !== from.trim()) {
          w.edit('trucks', w.truck.id, (t) => ({ availability: { ...(t.availability ?? NO_AVAILABILITY), location: from.trim(), updatedAt: new Date().toISOString(), updatedBy: yourName } }));
        }
      }
    } catch (e) {
      setProblem(e instanceof Error ? e.message : 'Try again.');
    }
    setBusy('');
  };
  const milesTo = async (to: string) => {
    setBusy(to);
    setProblem('');
    try {
      const r = await fetchMiles(from.trim(), to, kindOf(equipment));
      setRoad((x) => ({ ...x, [`${from} > ${to}`]: r.miles }));
    } catch (e) {
      setProblem(e instanceof Error ? e.message : 'Try again.');
    }
    setBusy('');
  };

  const near = found?.for === from ? nearbyHubs(found) : [];
  const checks: { q: string; verdict: Verdict; a: string }[] = [
    { q: 'Do loads out of here pay more than your cost?', verdict: out === null || cost === null ? 'unknown' : out < cost ? 'fail' : out < cost * 1.1 ? 'caution' : 'pass', a: out === null ? 'The rate is unknown' : cost === null ? 'Your cost per mile is unknown. See Step 1' : `${money(out)} against ${money(cost)}` },
    { q: 'Are there more loads than trucks?', verdict: need === null ? 'unknown' : need.level === 'weak' ? 'fail' : need.level === 'even' ? 'caution' : 'pass', a: need === null ? 'Look at the loads and trucks on your board' : `${need.perTruck} loads for each truck. Over 3 is strong, under 1.5 is weak` },
    { q: 'Do loads out pay more than loads in?', verdict: way === null ? 'unknown' : way === 'backhaul' ? 'caution' : 'pass', a: way === null ? 'Look up the rate in and the rate out' : way === 'headhaul' ? 'Yes, a headhaul market. Ask for more' : way === 'backhaul' ? 'No, a backhaul market. Good loads are few' : 'About the same' },
    { q: 'Is the number fresh?', verdict: !hit ? 'unknown' : old ? 'caution' : 'pass', a: !hit ? 'No number yet' : `${sourceText(hit.rate)}${old ? '. Older than a week, check again' : ''}` },
  ];

  return (
    <StepPage slug="market-analysis" action={<NextStep slug="find-loads" strong={false} />}>
      <div className="flex flex-col gap-4">
        <section className={cardClass}>
          <form className="grid items-end gap-3 sm:grid-cols-[1fr_200px_auto]" onSubmit={(e) => { e.preventDefault(); void look(); }}>
            <Field label="Where is the truck?" placeholder="Dallas, TX" value={from} onChange={setTyped} />
            <label className="block text-sm font-medium">
              <span className="mb-1 block">Truck type</span>
              <select value={equipment} onChange={(e) => setType(e.target.value as EquipmentType)} className={fieldClass}>{EQUIPMENT_ORDER.map((e) => <option key={e} value={e}>{EQUIPMENT_LABELS[e]}</option>)}</select>
            </label>
            <button type="submit" disabled={busy !== ''} className={primaryClass}><LocateFixed className="h-4 w-4" aria-hidden /> {busy === 'place' ? 'Looking…' : 'Check this market'}</button>
          </form>
          <p className={`mt-2 ${quietClass}`}>{w.truck ? `Truck from ${w.carrier?.companyName || 'the carrier'}: ${truckText(w.truck)}.` : 'No truck is picked, so check the truck type.'}</p>
          {problem && <p role="alert" className="mt-2 text-sm text-red-700 dark:text-red-400">{problem}</p>}
        </section>

        <div className="grid gap-4 lg:grid-cols-2">
          <section className={cardClass} aria-label="Average rate">
            <p className="text-sm">Average rate{name ? ` out of ${name}` : ''}, {EQUIPMENT_LABELS[equipment].toLowerCase()}</p>
            <p className="text-4xl font-bold tabular-nums">{out === null ? 'Unknown' : `${money(out)} a mile`}</p>
            {hit && <p className={`mt-1 ${quietClass}`}>{sourceText(hit.rate)}{hit.exact ? '' : `. This is ${placeText(hit.rate) || hit.rate.state}, not ${place.city || 'your city'}`}</p>}
            {!hit && <p className={`mt-1 ${quietClass}`}>No live rate service is connected. Type what your load board shows.</p>}
            {own.average !== null && <p className="mt-2 text-sm">Your own {own.withRate} booked load{own.withRate === 1 ? '' : 's'} out of {codeOf(place.state)}: <strong>{money(own.average)}</strong> a mile ({own.firstDate} to {own.lastDate}).</p>}
            <div className="mt-3">
              {formFor === name ? <RateForm key={name} place={name} equipment={equipment} onDone={() => setFormFor(null)} /> : <button type="button" onClick={() => setFormFor(name)} className={hit ? outlineClass : primaryClass}>{hit ? 'Type new numbers' : 'Type the rate'}</button>}
              <RateServices />
            </div>
          </section>

          <Card title="Check these four things">
            <ul className="space-y-3">
              {checks.map((c) => {
                const v = VERDICTS[c.verdict];
                return <li key={c.q} className="flex gap-3 text-sm"><v.icon className={`mt-0.5 h-5 w-5 shrink-0 ${v.ink}`} aria-label={c.verdict === 'unknown' ? 'Unknown' : v.label} /><span><span className="block font-semibold">{c.q}</span>{c.a}</span></li>;
              })}
            </ul>
          </Card>
        </div>

        <Card title="Better places nearby">
          {found?.for !== from ? <p className={quietClass}>Press “Check this market” to see freight cities around the truck.</p> : near.length === 0 ? <p className={quietClass}>No big freight city within 300 miles.</p> : (
            <>
              <div className="mb-3 max-w-56"><NumberInput label="Length of the next load" unit="miles" value={nextMiles} onChange={setNextMiles} /></div>
              <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {near.map((h) => {
                  const to = placeText(h);
                  const real = road[`${from} > ${to}`];
                  const miles = real ?? Math.round(h.miles * 1.2);
                  const r = rateFor(w.market_rates, h, equipment);
                  const there = r?.exact ? r.rate.outPerMile : null;
                  const move = there !== null && out !== null && nextMiles ? compareMove(out, there, miles, nextMiles, cost) : null;
                  const need = out !== null && nextMiles ? compareMove(out, out, miles, nextMiles, cost).needs : null;
                  return (
                    <li key={to} className="rounded-lg border border-slate-200 p-3 text-sm dark:border-slate-700">
                      <p className="flex flex-wrap items-center justify-between gap-2"><span className="font-bold">{to}</span>{move && <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${VERDICTS[WORTH[move.worth].verdict].box}`}>{WORTH[move.worth].text}</span>}</p>
                      <p>{real === undefined ? `About ${miles} miles` : `${miles} truck miles`} {real === undefined && <button type="button" disabled={busy !== ''} onClick={() => void milesTo(to)} className={linkClass}>{busy === to ? 'Working…' : 'Get the real miles'}</button>}</p>
                      <p className="mt-1">{there === null ? 'Rate unknown' : <><strong>{money(there)}</strong> a mile ({sourceText(r!.rate)})</>}</p>
                      {move && <p className="mt-1">{usd(move.gain)} {move.gain < 0 ? 'less' : 'more'} than staying, after {miles} empty miles.</p>}
                      {need !== null && <p className={quietClass}>Must pay over {money(need)} to be worth the drive.</p>}
                      {formFor === to ? <div className="mt-2"><RateForm place={to} equipment={equipment} onDone={() => setFormFor(null)} /></div> : <button type="button" onClick={() => setFormFor(to)} className={`mt-1 min-h-[36px] ${linkClass}`}>{there === null ? 'Type its rate' : 'New numbers'}</button>}
                    </li>
                  );
                })}
              </ul>
              <p className={`mt-3 ${quietClass}`}>“About” miles are the straight line plus 20%. {cost === null ? 'Your cost per mile is unknown, so only the pay per driven mile is compared.' : `Each empty mile is counted at your cost of ${money(cost)}.`} Both loads are taken to be {nextMiles ?? '?'} miles long.</p>
            </>
          )}
        </Card>

        {w.market_rates.length > 0 && (
          <details className={cardClass}>
            <summary className="cursor-pointer font-bold">Numbers you typed ({w.market_rates.length})</summary>
            <ul className="mt-3 divide-y divide-slate-100 text-sm dark:divide-slate-800">
              {[...w.market_rates].sort((a, b) => b.seenOn.localeCompare(a.seenOn)).map((r) => (
                <li key={r.id} className="flex items-center gap-3 py-1">
                  <span className="min-w-0 flex-1"><strong>{placeText(r)}</strong>, {EQUIPMENT_LABELS[r.equipment]}: out {r.outPerMile === null ? 'unknown' : money(r.outPerMile)}, in {r.inPerMile === null ? 'unknown' : money(r.inPerMile)}, {r.loads ?? '?'} loads, {r.trucks ?? '?'} trucks. {sourceText(r)}</span>
                  <button type="button" onClick={() => void w.remove('market_rates', r.id, 'Removed by the dispatcher').catch((e: unknown) => setProblem(`Not removed: ${e instanceof Error ? e.message : 'try again.'}`))} aria-label={`Remove the numbers of ${placeText(r)} from ${r.seenOn}`} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:text-red-600"><Trash2 className="h-4 w-4" aria-hidden /></button>
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>
    </StepPage>
  );
}
