'use client';

import { useEffect, useMemo, useState } from 'react';
import { History, Loader2, NotebookPen, TrendingUp } from 'lucide-react';
import { PageHeader, StatusPill } from '@/components/records/RecordParts';
import { SectionCard, inputClassName, parseNumericInput } from '@/components/ui/Controls';
import { useYourName } from '@/components/ui/useYourName';
import { useWorkspace } from '@/components/workspace/Workspace';
import { truckText } from '@/lib/carrierSummary';
import { fetchRecords, saveNewRecord } from '@/lib/api';
import { todayLocal } from '@/lib/carrierReadiness';
import { costPerMile as workOutCost } from '@/lib/costPerMile';
import { EQUIPMENT_LABELS } from '@/lib/defaults';
import { cityOf, firstPickup, lastDelivery, loadName, milesOf } from '@/lib/loads';
import { ageText, calculateOffer, historyFromLoad, historyFromObservation, marketHistory, type HistoryRecord, type OfferInput, type RateStats } from '@/lib/market';
import type { EquipmentType } from '@/types/load';
import type { LoadRecord } from '@/types/loadRecord';
import type { MarketObservation, ObservationSource } from '@/types/market';

const COSTS_KEY = 'dispatch-desk.market-costs';
const usd = (n: number | null, digits = 0) => (n === null ? '—' : n.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: digits, minimumFractionDigits: digits }));
const perMile = (n: number | null) => (n === null ? '—' : `$${n.toFixed(2)}/mi`);

/** "Dallas, TX" → city and state. */
const readPlace = (text: string) => {
  const m = text.trim().match(/^(.*?)[,\s]+([A-Za-z]{2})$/);
  return m ? { city: m[1].trim(), state: m[2].toUpperCase() } : { city: text.trim(), state: '' };
};

const SOURCES: Record<ObservationSource, string> = {
  broker_offer: 'Broker offered it',
  broker_quote: 'Broker quoted it',
  load_board_seen: 'Seen on a load board (by me)',
  carrier_feedback: 'Carrier or driver told me',
  other: 'Other',
};

function Kpi({ label, value, tone = 'slate', sub }: { label: string; value: string; tone?: 'slate' | 'green' | 'red'; sub?: string }) {
  const color = tone === 'green' ? 'text-emerald-700 dark:text-emerald-300' : tone === 'red' ? 'text-red-700 dark:text-red-300' : '';
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
      <p className="text-xs text-slate-500 dark:text-slate-400">{label}</p>
      <p className={`text-xl font-bold tabular-nums ${color}`}>{value}</p>
      {sub && <p className="text-[11px] text-slate-500">{sub}</p>}
    </div>
  );
}

/** Where the money of this offer goes: one bar, each part labelled. */
function MoneyBar({ rate, parts }: { rate: number; parts: { label: string; value: number; color: string }[] }) {
  const costs = parts.reduce((a, p) => a + p.value, 0);
  const profit = rate - costs;
  const scale = Math.max(rate, costs) || 1;
  const all = [...parts, ...(profit > 0 ? [{ label: 'Profit', value: profit, color: 'bg-emerald-500' }] : [])].filter((p) => p.value > 0);
  return (
    <div>
      <div className="flex h-7 w-full overflow-hidden rounded-md bg-slate-100 dark:bg-slate-800" role="img" aria-label={all.map((p) => `${p.label} ${usd(p.value)}`).join(', ')}>
        {all.map((p) => (
          <div key={p.label} className={`${p.color} h-full transition-[width] duration-500`} style={{ width: `${(p.value / scale) * 100}%` }} title={`${p.label}: ${usd(p.value)}`} />
        ))}
      </div>
      {profit < 0 && <p className="mt-1 text-xs font-semibold text-red-700 dark:text-red-300">Costs are {usd(-profit)} more than the rate.</p>}
      <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs">
        {all.map((p) => (
          <li key={p.label} className="flex items-center gap-1.5"><span className={`h-2.5 w-2.5 rounded-sm ${p.color}`} aria-hidden="true" />{p.label} <span className="font-semibold tabular-nums">{usd(p.value)}</span></li>
        ))}
      </ul>
    </div>
  );
}

/** This offer's rate per mile on the range of your own past records. */
function RateRange({ offer, stats }: { offer: number | null; stats: RateStats }) {
  if (stats.low === null || stats.high === null || stats.average === null) return null;
  const lo = Math.min(stats.low, offer ?? stats.low) * 0.9;
  const hi = Math.max(stats.high, offer ?? stats.high) * 1.1;
  const at = (v: number) => `${((v - lo) / (hi - lo || 1)) * 100}%`;
  return (
    <div className="mt-2" role="img" aria-label={`Your past booked rates from ${perMile(stats.low)} to ${perMile(stats.high)}, average ${perMile(stats.average)}${offer !== null ? `; this offer ${perMile(offer)}` : ''}`}>
      <div className="relative h-8">
        <div className="absolute top-3.5 h-1.5 rounded-full bg-blue-200 dark:bg-blue-900" style={{ left: at(stats.low), width: `calc(${at(stats.high)} - ${at(stats.low)})` }} />
        <div className="absolute top-2 h-4 w-0.5 bg-blue-700" style={{ left: at(stats.average) }} title={`Average ${perMile(stats.average)}`} />
        {offer !== null && <div className="absolute top-1 h-6 w-6 -translate-x-1/2 rounded-full border-2 border-white bg-amber-500 shadow" style={{ left: at(offer) }} title={`This offer ${perMile(offer)}`} />}
      </div>
      <div className="flex justify-between text-[11px] text-slate-500"><span>Low {perMile(stats.low)}</span><span className="text-blue-700 dark:text-blue-300">Average {perMile(stats.average)}</span><span>High {perMile(stats.high)}</span></div>
    </div>
  );
}

function RecordList({ records, empty }: { records: HistoryRecord[]; empty: string }) {
  if (!records.length) return <p className="text-sm text-slate-500">{empty}</p>;
  return (
    <ul className="flex flex-col divide-y divide-slate-100 text-sm dark:divide-slate-800">
      {records.slice(0, 8).map((r) => (
        <li key={r.id} className="flex flex-wrap items-baseline justify-between gap-2 py-1.5">
          <span>
            {r.originCity || '?'}, {r.originState} → {r.destinationCity || '?'}, {r.destinationState}
            <span className="ml-1 text-xs text-slate-500">· {EQUIPMENT_LABELS[r.equipment]} · {r.label}{r.note ? ` · “${r.note}”` : ''}</span>
          </span>
          <span className="tabular-nums">
            <span className="font-semibold">{perMile(r.ratePerMile)}</span>
            <span className="ml-2 text-xs text-slate-500">{usd(r.rate)} · {r.date}</span>
          </span>
        </li>
      ))}
      {records.length > 8 && <li className="py-1.5 text-xs text-slate-500">…and {records.length - 8} more.</li>}
    </ul>
  );
}

const statsLine = (s: RateStats, today: string) =>
  s.count === 0 ? 'No records yet.' : `${s.count} record${s.count === 1 ? '' : 's'} (${s.withRate} with miles and rate), from ${s.firstDate} to ${s.lastDate}. Newest ${ageText(s.lastDate, today)}.`;

/** Rate, costs and profit of one offer, next to what the dispatcher's own records say about the lane. */
export function MarketCheckPage() {
  const [yourName] = useYourName();
  const [today, setToday] = useState('');
  const [truckAt, setTruckAt] = useState('');
  const [pickup, setPickup] = useState('');
  const [delivery, setDelivery] = useState('');
  const [equipment, setEquipment] = useState<EquipmentType>('dry_van');
  const [anyEquipment, setAnyEquipment] = useState(false);
  const [driver, setDriver] = useState<{ when: string; status: 'available' | 'unsure' | 'not_available' }>({ when: '', status: 'unsure' });
  const [offer, setOffer] = useState<OfferInput>({ deadheadMiles: null, loadedMiles: null, rate: null, mpg: null, fuelPrice: null, tolls: null, costPerMile: null, otherCosts: null });
  const [loads, setLoads] = useState<LoadRecord[] | null>(null);
  const [notes, setNotes] = useState<MarketObservation[]>([]);
  const [loadError, setLoadError] = useState('');
  const [note, setNote] = useState({ source: 'broker_offer' as ObservationSource, text: '' });
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState('');

  // The active truck fills in what it knows, once. Everything stays editable.
  const { carrier, truck, load } = useWorkspace();
  const [filledFrom, setFilledFrom] = useState('');
  if (truck && truck.id !== filledFrom) {
    setFilledFrom(truck.id);
    setEquipment(truck.equipment);
    if (truck.availability?.location) setTruckAt(truck.availability.location);
    if (truck.milesPerGallon !== null) setOffer((o) => ({ ...o, mpg: truck.milesPerGallon }));
  }

  // Diesel and the cost without fuel come from the calculator of Step 1. A typed total cannot be split.
  const sheet = carrier?.costPerMile?.source === 'calculated' ? carrier.costSheet : null;
  const costs = sheet ? workOutCost(sheet) : null;
  const costKey = costs?.perMile != null && costs.fuelPerMile !== null ? `${carrier!.id} ${costs.perMile} ${costs.fuelPerMile} ${sheet!.fuelPrice}` : '';
  const [costsFrom, setCostsFrom] = useState('');
  if (costKey && costKey !== costsFrom) {
    setCostsFrom(costKey);
    setOffer((o) => ({ ...o, mpg: o.mpg ?? sheet!.milesPerGallon, fuelPrice: sheet!.fuelPrice, costPerMile: Math.round((costs!.perMile! - sheet!.fuelPrice! / sheet!.milesPerGallon!) * 1000) / 1000 }));
  }

  // The active load fills in its places, miles and rate, again only when they change.
  const m = load ? milesOf(load) : null;
  const known = load ? { from: cityOf(firstPickup(load)), to: cityOf(lastDelivery(load)), at: load.call.miles.currentTruckLocation.trim(), empty: m!.empty, loaded: m!.loaded, rate: load.call.rate.brokerBaseRate, tolls: load.flow?.tolls ?? null } : null;
  const loadKey = known && (known.from || known.to) ? JSON.stringify([load!.id, known]) : '';
  const [loadFrom, setLoadFrom] = useState('');
  if (loadKey && loadKey !== loadFrom) {
    setLoadFrom(loadKey);
    setPickup(known!.from);
    setDelivery(known!.to);
    if (known!.at) setTruckAt(known!.at);
    setOffer((o) => ({ ...o, deadheadMiles: known!.empty, loadedMiles: known!.loaded, rate: known!.rate, tolls: known!.tolls }));
  }

  useEffect(() => {
    // Clock and saved values exist only in the browser: read after hydration so server and client HTML match.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setToday(todayLocal());
    try {
      const saved = JSON.parse(localStorage.getItem(COSTS_KEY) ?? '{}') as Partial<OfferInput>;
      setOffer((o) => ({ ...o, mpg: o.mpg ?? saved.mpg ?? null, fuelPrice: o.fuelPrice ?? saved.fuelPrice ?? null, costPerMile: o.costPerMile ?? saved.costPerMile ?? null }));
    } catch {
      /* nothing saved yet */
    }
    Promise.all([fetchRecords<LoadRecord>('loads'), fetchRecords<MarketObservation>('market_observations')]).then(
      ([l, n]) => {
        setLoads(l);
        setNotes(n);
      },
      (e: unknown) => setLoadError(e instanceof Error ? e.message : 'Past loads could not be read.')
    );
  }, []);

  const set = (key: keyof OfferInput, raw: string) => {
    const value = parseNumericInput(raw);
    setOffer((o) => {
      const next = { ...o, [key]: value };
      if (key === 'mpg' || key === 'fuelPrice' || key === 'costPerMile') localStorage.setItem(COSTS_KEY, JSON.stringify({ mpg: next.mpg, fuelPrice: next.fuelPrice, costPerMile: next.costPerMile }));
      return next;
    });
  };

  const result = calculateOffer(offer);
  const from = readPlace(pickup);
  const to = readPlace(delivery);
  const laneReady = Boolean(from.state && to.state);

  const history = useMemo(() => {
    if (!loads || !laneReady) return null;
    const all: HistoryRecord[] = [...loads.map(historyFromLoad).filter((r): r is HistoryRecord => r !== null), ...notes.map(historyFromObservation)];
    return marketHistory(all, { originCity: from.city, originState: from.state, destinationCity: to.city, destinationState: to.state }, anyEquipment ? null : equipment);
  }, [loads, notes, laneReady, from.city, from.state, to.city, to.state, equipment, anyEquipment]);

  const saveNote = async () => {
    setSaveMessage('');
    if (!laneReady) return setSaveMessage('Enter the pickup and delivery as “City, ST” first.');
    if (offer.rate === null && !note.text.trim()) return setSaveMessage('Enter a rate or write what you saw.');
    setSaving(true);
    try {
      const saved = await saveNewRecord<MarketObservation>(
        'market_observations',
        {
          originCity: from.city, originState: from.state, destinationCity: to.city, destinationState: to.state, equipment,
          rate: offer.rate, loadedMiles: offer.loadedMiles, observedOn: today, source: note.source, note: note.text.trim(), recordedBy: yourName || 'Dispatcher',
        },
        'Market note written on Market Check'
      );
      setNotes((n) => [...n, saved]);
      setNote((n) => ({ ...n, text: '' }));
      setSaveMessage('Saved. It now shows under “Your market notes”.');
    } catch (e) {
      setSaveMessage(e instanceof Error ? e.message : 'The note could not be saved. Try again.');
    } finally {
      setSaving(false);
    }
  };

  const label = 'mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300';
  const num = (id: keyof OfferInput, text: string, placeholder = '') => (
    <div>
      <label htmlFor={`m-${id}`} className={label}>{text}</label>
      <input id={`m-${id}`} inputMode="decimal" value={offer[id] ?? ''} onChange={(e) => set(id, e.target.value)} placeholder={placeholder} className={inputClassName} />
    </div>
  );

  return (
    <main className="mx-auto w-full max-w-[1400px] flex-1 px-4 py-6 sm:px-6">
      <PageHeader title="Market Check" note="History is from your own records, not today's market." description="Work out what an offer pays after costs, and compare it with loads you booked before." />

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,420px)_minmax(0,1fr)]">
        <SectionCard title="The offer" subtitle="You can change everything here.">
          {truck && <p className="mb-3 text-sm text-slate-600 dark:text-slate-300">Truck of {carrier?.companyName.trim() || 'the active carrier'}: {truckText(truck)}{loadKey && `. Load ${loadName(load!)}`}</p>}
          <div className="grid grid-cols-2 gap-3">
            <div className="col-span-2">
              <label htmlFor="m-truck" className={label}>Truck is now in</label>
              <input id="m-truck" value={truckAt} onChange={(e) => setTruckAt(e.target.value)} placeholder="Oklahoma City, OK" className={inputClassName} />
            </div>
            <div>
              <label htmlFor="m-pickup" className={label}>Pickup (City, ST)</label>
              <input id="m-pickup" value={pickup} onChange={(e) => setPickup(e.target.value)} placeholder="Dallas, TX" className={inputClassName} />
            </div>
            <div>
              <label htmlFor="m-delivery" className={label}>Delivery (City, ST)</label>
              <input id="m-delivery" value={delivery} onChange={(e) => setDelivery(e.target.value)} placeholder="Atlanta, GA" className={inputClassName} />
            </div>
            {num('deadheadMiles', 'Deadhead miles', 'empty to pickup')}
            {num('loadedMiles', 'Loaded miles')}
            {num('rate', 'Rate offered ($)', 'total pay')}
            <div>
              <label htmlFor="m-eq" className={label}>Equipment</label>
              <select id="m-eq" value={equipment} onChange={(e) => setEquipment(e.target.value as EquipmentType)} className={inputClassName}>
                {(Object.keys(EQUIPMENT_LABELS) as EquipmentType[]).map((k) => <option key={k} value={k}>{EQUIPMENT_LABELS[k]}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="m-driver" className={label}>Driver available</label>
              <select id="m-driver" value={driver.status} onChange={(e) => setDriver((d) => ({ ...d, status: e.target.value as typeof d.status }))} className={inputClassName}>
                <option value="available">Yes</option>
                <option value="unsure">Not confirmed yet</option>
                <option value="not_available">No</option>
              </select>
            </div>
            <div>
              <label htmlFor="m-driver-when" className={label}>From</label>
              <input id="m-driver-when" type="datetime-local" value={driver.when} onChange={(e) => setDriver((d) => ({ ...d, when: e.target.value }))} className={inputClassName} />
            </div>
          </div>
          <p className="mt-4 mb-2 text-sm font-semibold">Trip costs</p>
          <div className="grid grid-cols-2 gap-3">
            {num('mpg', 'Miles per gallon', 'e.g. 6.5')}
            {num('fuelPrice', 'Diesel $/gallon', 'what you pay today')}
            {num('tolls', 'Tolls ($)', 'for your route')}
            {num('costPerMile', 'Other cost per mile ($)', 'not fuel')}
            {num('otherCosts', 'Other trip costs ($)', 'parking, scale…')}
          </div>
          <p className="mt-2 text-xs text-slate-500">Miles per gallon, diesel price and cost per mile are remembered on this computer.</p>
        </SectionCard>

        <div className="flex min-w-0 flex-col gap-4">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Kpi label="Total miles" value={result.totalMiles === null ? '—' : result.totalMiles.toLocaleString('en-US')} sub={offer.deadheadMiles ? `${offer.deadheadMiles} empty + ${offer.loadedMiles ?? '?'} loaded` : undefined} />
            <Kpi label="Rate per loaded mile" value={perMile(result.ratePerLoadedMile)} />
            <Kpi label="Rate per total mile" value={perMile(result.ratePerTotalMile)} sub="counts the empty miles" />
            <Kpi label="Estimated profit" value={usd(result.profit)} tone={result.profit === null ? 'slate' : result.profit >= 0 ? 'green' : 'red'} sub={result.profitPerTotalMile !== null ? `${perMile(result.profitPerTotalMile)} total` : undefined} />
          </div>

          <SectionCard title="Where the money goes" note="An estimate, not a quote.">
            {offer.rate !== null ? (
              <MoneyBar
                rate={offer.rate}
                parts={[
                  { label: 'Fuel', value: result.fuel ?? 0, color: 'bg-orange-500' },
                  { label: 'Tolls', value: result.tolls, color: 'bg-violet-500' },
                  { label: 'Operating', value: result.operating ?? 0, color: 'bg-slate-500' },
                  { label: 'Other', value: result.other, color: 'bg-pink-500' },
                ]}
              />
            ) : (
              <p className="text-sm text-slate-500">Enter the rate offered to see the split.</p>
            )}
            {result.missing.length > 0 && <p className="mt-2 text-xs text-amber-800 dark:text-amber-300">Not counted yet: {result.missing.join(', ')}.</p>}
            {driver.status !== 'available' && <p className="mt-2 text-xs text-amber-800 dark:text-amber-300">Driver availability is not confirmed. Confirm it before you offer the truck.</p>}
          </SectionCard>

          <SectionCard
            title="Your history on this lane"
            note={laneReady ? `${from.state} → ${to.state}${anyEquipment ? ', any trailer' : `, ${EQUIPMENT_LABELS[equipment]}`}. From loads and notes saved in this app.` : 'Enter the pickup and delivery as “City, ST”.'}
            rightSlot={
              <label className="flex items-center gap-2 text-xs">
                <input type="checkbox" checked={anyEquipment} onChange={(e) => setAnyEquipment(e.target.checked)} className="h-4 w-4" /> Any trailer
              </label>
            }
          >
            <p className="mb-3 flex items-center gap-2 rounded-lg border border-blue-200 bg-blue-50 p-2 text-xs text-blue-900 dark:border-blue-900 dark:bg-blue-950/40 dark:text-blue-200">
              <History className="h-4 w-4 shrink-0" aria-hidden="true" />
              Historical: what you booked or wrote down before. It does not show loads available now, today&apos;s rates or demand.
            </p>
            {loadError && <p role="alert" className="text-sm text-red-700">{loadError}</p>}
            {!loads && !loadError && <p className="flex items-center gap-2 text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />Reading your past loads…</p>}
            {history && (
              <div className="flex flex-col gap-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-semibold">Booked on this lane</p>
                    <StatusPill tone={history.booked.length ? 'green' : 'slate'}>{history.bookedStats.average !== null ? `Average ${perMile(history.bookedStats.average)}` : 'No rate yet'}</StatusPill>
                  </div>
                  <p className="text-xs text-slate-500">{statsLine(history.bookedStats, today)}</p>
                  <RateRange offer={result.ratePerLoadedMile} stats={history.bookedStats} />
                  <div className="mt-2"><RecordList records={history.booked} empty="You have not booked this lane before." /></div>
                </div>
                <div>
                  <p className="font-semibold">Your market notes</p>
                  <p className="text-xs text-slate-500">{statsLine(history.observationStats, today)}{history.observationStats.average !== null ? ` Average ${perMile(history.observationStats.average)}.` : ''}</p>
                  <div className="mt-1"><RecordList records={history.observations} empty="No notes for this lane yet. Write one below." /></div>
                </div>
                {history.quoted.length > 0 && (
                  <div>
                    <p className="font-semibold">Offered but not booked</p>
                    <p className="text-xs text-slate-500">Loads you looked at on this lane that did not get booked. An offer is not a booked rate.</p>
                    <div className="mt-1"><RecordList records={history.quoted} empty="" /></div>
                  </div>
                )}
                <div>
                  <p className="font-semibold">Loads you booked out of {to.state} before</p>
                  <p className="text-xs text-slate-500">Where the truck may find its next load after this delivery. {statsLine(history.outboundStats, today)}</p>
                  <div className="mt-1"><RecordList records={history.outbound} empty={`No booked loads leaving ${to.state} yet.`} /></div>
                </div>
                <div>
                  <p className="font-semibold">Where your delivered loads from {from.state} went</p>
                  {history.destinations.length ? (
                    <ul className="mt-1 flex flex-col gap-1">
                      {history.destinations.slice(0, 6).map((d) => {
                        const max = history.destinations[0].count;
                        return (
                          <li key={d.state} className="flex items-center gap-2 text-sm">
                            <span className="w-8 font-semibold">{d.state}</span>
                            <span className="h-3 rounded bg-blue-500" style={{ width: `${(d.count / max) * 50 + 4}%` }} aria-hidden="true" />
                            <span className="text-xs text-slate-600 dark:text-slate-300 tabular-nums">{d.count} load{d.count === 1 ? '' : 's'} · {perMile(d.averageRatePerMile)} avg · last {d.lastDate}</span>
                          </li>
                        );
                      })}
                    </ul>
                  ) : (
                    <p className="text-sm text-slate-500">No delivered loads from {from.state} yet.</p>
                  )}
                </div>
              </div>
            )}
          </SectionCard>

          <SectionCard title="Write down what you see in the market" subtitle="Saved with today's date, the lane, the trailer, and the rate and miles above.">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-[220px_minmax(0,1fr)_auto] sm:items-end">
              <div>
                <label htmlFor="m-src" className={label}>Where from</label>
                <select id="m-src" value={note.source} onChange={(e) => setNote((n) => ({ ...n, source: e.target.value as ObservationSource }))} className={inputClassName}>
                  {(Object.keys(SOURCES) as ObservationSource[]).map((k) => <option key={k} value={k}>{SOURCES[k]}</option>)}
                </select>
              </div>
              <div>
                <label htmlFor="m-note" className={label}>Note</label>
                <input id="m-note" value={note.text} onChange={(e) => setNote((n) => ({ ...n, text: e.target.value }))} placeholder="e.g. Broker would not go above $2.30; many trucks posted" className={inputClassName} />
              </div>
              <button type="button" onClick={() => void saveNote()} disabled={saving} className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60">
                {saving ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <NotebookPen className="h-4 w-4" aria-hidden="true" />} Save note
              </button>
            </div>
            {saveMessage && <p className="mt-2 text-sm" role="status">{saveMessage}</p>}
            <p className="mt-2 flex items-center gap-1.5 text-xs text-slate-500"><TrendingUp className="h-3.5 w-3.5" aria-hidden="true" />Notes build your own lane history over time. They are never shown as live market data.</p>
          </SectionCard>
        </div>
      </div>
    </main>
  );
}
