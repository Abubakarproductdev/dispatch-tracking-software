'use client';

import Link from 'next/link';
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Check, CircleDollarSign, Clock, Flag, Gauge, Loader2, MapPin, RefreshCw, Route, TrafficCone, TriangleAlert, type LucideIcon } from 'lucide-react';
import { HillsCard } from '@/components/routes/Hills';
import { Field, cardClass, fieldClass, numberText, outlineClass, primaryClass, toNumber, usd } from '@/components/ui/fields';
import { useNow } from '@/components/ui/useNow';
import { useWorkspace } from '@/components/workspace/Workspace';
import { fetchLiveRoute, fetchRecords } from '@/lib/api';
import { NOT_LOADED_YET, withLoadDefaults } from '@/lib/loads';
import { addressOf, spell, tripStops } from '@/lib/routing/trip';
import { lastUpdate } from '@/lib/tracking';
import type { Truck } from '@/types/fleet';
import type { LiveIncident, LiveResponse, LiveRoute, LiveTruck } from '@/types/live';
import type { LoadRecord } from '@/types/loadRecord';
import { TRAFFIC_COLORS, TrafficMap } from './TrafficMap';

const RED = 'text-red-700 dark:text-red-400';
const AMBER = 'text-amber-800 dark:text-amber-300';
const GREEN = 'text-emerald-700 dark:text-emerald-400';
const QUIET = 'text-slate-600 dark:text-slate-300';

const SIZES: { key: keyof LiveTruck; label: string; unit: string; hint: string }[] = [
  { key: 'heightIn', label: 'Height', unit: 'in', hint: '13 ft 6 in = 162' },
  { key: 'widthIn', label: 'Width', unit: 'in', hint: '' },
  { key: 'lengthFt', label: 'Length', unit: 'ft', hint: 'Truck and trailer' },
  { key: 'grossLbs', label: 'Gross weight', unit: 'lbs', hint: 'Fully loaded' },
  { key: 'currentLbs', label: 'Weight now', unit: 'lbs', hint: '' },
  { key: 'axleLbs', label: 'Heaviest axle', unit: 'lbs', hint: '' },
  { key: 'axles', label: 'Axles', unit: '', hint: '' },
];
type Sizes = Record<keyof LiveTruck, string>;
const NO_SIZES: Sizes = { heightIn: '', widthIn: '', lengthFt: '', grossLbs: '', currentLbs: '', axleLbs: '', axles: '' };
/** The truck record has no "weight now" and no axle weight, so those stay empty until someone types them. */
const sizesOf = (t: Truck | undefined): Sizes => (t ? { ...NO_SIZES, heightIn: numberText(t.roadHeightIn), widthIn: numberText(t.roadWidthIn), lengthFt: numberText(t.roadLengthFt), grossLbs: numberText(t.roadGrossLbs), axles: numberText(t.axleCount) } : NO_SIZES);

const clock = (ms: number, timeZone: string) => new Date(ms).toLocaleString('en-US', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: timeZone || undefined, timeZoneName: 'short' });
const miles = (n: number) => `${n.toLocaleString('en-US', { maximumFractionDigits: n < 100 ? 1 : 0 })} mi`;
const TRAFFIC = { light: { name: 'Light', color: GREEN }, moderate: { name: 'Moderate', color: AMBER }, heavy: { name: 'Heavy', color: RED } };
const tolls = (r: LiveRoute) => (r.tollHigh === null || r.tollLow === null ? 'Unknown' : r.tollHigh === 0 ? 'None' : r.tollHigh - r.tollLow >= 1 ? `${usd(r.tollLow, 2)} to ${usd(r.tollHigh, 2)}` : usd(r.tollHigh, 2));

/** From where the truck is now to the pickup, with the traffic of this moment. Nothing here is saved on the load. */
export function LiveTraffic() {
  const [loads, setLoads] = useState<LoadRecord[]>([]);
  const [trucks, setTrucks] = useState<Truck[]>([]);
  const [listProblem, setListProblem] = useState(false);
  const [loadId, setLoadId] = useState('');
  const [truckId, setTruckId] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [dueAt, setDueAt] = useState<number | null>(null);
  const [sizes, setSizes] = useState<Sizes>(NO_SIZES);
  const [working, setWorking] = useState(false);
  const [problem, setProblem] = useState('');
  const [answer, setAnswer] = useState<{ data: LiveResponse; asked: string } | null>(null);
  const [chosenId, setChosenId] = useState('');
  const now = useNow();
  const asking = useRef<AbortController | null>(null);

  useEffect(() => {
    let here = true;
    Promise.all([fetchRecords<LoadRecord>('loads'), fetchRecords<Truck>('trucks')]).then(
      ([l, t]) => {
        if (!here) return;
        setLoads(l.map((x) => withLoadDefaults(x)).filter((x) => NOT_LOADED_YET.includes(x.stage)));
        setTrucks(t);
      },
      () => here && setListProblem(true)
    );
    return () => {
      here = false;
      asking.current?.abort();
    };
  }, []);

  const truck = trucks.find((t) => t.id === truckId);
  const load = loads.find((l) => l.id === loadId);
  const reported = load ? lastUpdate(load) : null;
  const asked = JSON.stringify([from.trim(), to.trim(), sizes, truckId]);
  const missing = SIZES.filter((s) => toNumber(sizes[s.key]) === null);

  const pickTruck = (id: string) => {
    setTruckId(id);
    setSizes(sizesOf(trucks.find((t) => t.id === id)));
  };
  const pickLoad = (id: string) => {
    setLoadId(id);
    const l = loads.find((x) => x.id === id);
    if (!l) return setDueAt(null);
    const stop = tripStops(l.call.stops)[l.call.stops.findIndex((s) => s.type === 'pickup')];
    const t = trucks.find((x) => x.id === l.truckId);
    setTo(stop ? addressOf(stop) : '');
    setDueAt(stop?.dueAt ?? null);
    setFrom(lastUpdate(l)?.location || t?.availability?.location || l.call.miles.currentTruckLocation);
    pickTruck(t?.id ?? '');
  };

  // The active load and truck are picked already, once. Both can still be changed here.
  const active = useWorkspace().active;
  const [filledFrom, setFilledFrom] = useState('');
  const activeKey = `${active.loadId ?? ''}/${active.truckId ?? ''}`;
  if (trucks.length + loads.length > 0 && activeKey !== '/' && activeKey !== filledFrom) {
    setFilledFrom(activeKey);
    if (loads.some((l) => l.id === active.loadId)) pickLoad(active.loadId!);
    const t = trucks.find((x) => x.id === active.truckId);
    if (t) {
      pickTruck(t.id);
      if (t.availability?.location) setFrom(t.availability.location);
    }
  }

  const calculate = async (e?: FormEvent) => {
    e?.preventDefault();
    if (working) return;
    if (!from.trim()) return setProblem('Type where the truck is now.');
    if (!to.trim()) return setProblem('Type the pickup location.');
    const unreadable = SIZES.find((s) => sizes[s.key].trim() && toNumber(sizes[s.key]) === null);
    if (unreadable) return setProblem(`Type the ${unreadable.label.toLowerCase()} as a number.`);
    setProblem('');
    setWorking(true);
    asking.current = new AbortController();
    const { signal } = asking.current;
    try {
      const facts = Object.fromEntries(SIZES.map((s) => [s.key, toNumber(sizes[s.key])])) as unknown as LiveTruck;
      const data = await fetchLiveRoute({ from: from.trim(), to: to.trim(), truck: facts, equipment: truck?.equipment ?? null }, signal);
      setAnswer({ data, asked });
      setChosenId(data.routes[0].id);
    } catch (error) {
      if (!signal.aborted) setProblem(error instanceof Error ? error.message : 'The route could not be worked out. Try again.');
    } finally {
      if (!signal.aborted) setWorking(false);
    }
  };

  const data = answer?.data;
  const chosen = data?.routes.find((r) => r.id === chosenId) ?? data?.routes[0];
  const onMap = useMemo(() => (chosen ? [...chosen.incidents, ...(chosen.near ?? [])] : []), [chosen]);
  const age = data && now ? Math.max(0, Math.floor((now - data.at) / 60_000)) : 0;
  const changed = answer !== null && answer.asked !== asked;

  return (
    <div className="flex flex-col gap-5">
      <form onSubmit={calculate} className={cardClass} noValidate>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-sm font-medium">
            <span className="mb-1 block">Load <span className={`font-normal ${QUIET}`}>(fills in the rest)</span></span>
            <select value={loadId} onChange={(e) => pickLoad(e.target.value)} className={fieldClass}>
              <option value="">No load</option>
              {loads.map((l) => <option key={l.id} value={l.id}>{[l.brokerLoadNumber || 'No number', l.call.stops.map((s) => s.city).filter(Boolean).join(' to ')].filter(Boolean).join(', ')}</option>)}
            </select>
          </label>
          <label className="block text-sm font-medium">
            <span className="mb-1 block">Truck</span>
            <select value={truckId} onChange={(e) => pickTruck(e.target.value)} className={fieldClass}>
              <option value="">Not picked</option>
              {trucks.map((t) => <option key={t.id} value={t.id}>{[t.unitNumber || 'Unnamed truck', t.truckType || t.equipment.replace(/_/g, ' ')].join(', ')}</option>)}
            </select>
          </label>
          <Field label="Truck is now at" value={from} onChange={setFrom} placeholder="Tracy, California" />
          <Field label="Pickup" value={to} onChange={(v) => { setTo(v); setDueAt(null); }} placeholder="San Francisco, California" />
        </div>
        {listProblem && <p role="status" className={`mt-2 text-sm ${AMBER}`}>Your loads and trucks could not be opened. You can still type both places.</p>}
        <p className={`mt-2 text-sm ${QUIET}`}>
          {reported?.location && reported.location === from ? `Last place the driver reported, ${now ? spell((now - Date.parse(reported.at)) / 60_000) : ''} ago. ` : ''}No live GPS is connected. Type the driver’s latest place, or paste its map point (37.74, -121.43).
        </p>
        <details className="mt-3">
          <summary className={`cursor-pointer text-sm font-semibold ${missing.length ? AMBER : GREEN}`}>{missing.length ? `Truck size: ${missing.length} of ${SIZES.length} missing` : 'Truck size: complete'}</summary>
          <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {SIZES.map((s) => <Field key={s.key} label={s.label} unit={s.unit} placeholder={s.hint} numeric value={sizes[s.key]} onChange={(v) => setSizes((all) => ({ ...all, [s.key]: v }))} />)}
          </div>
          <p className={`mt-2 text-sm ${QUIET}`}>Used for this check only. <Link href="/carriers" className="font-semibold text-blue-700 underline dark:text-blue-300">Save sizes on the truck</Link></p>
        </details>
        <button type="submit" disabled={working} className={`${primaryClass} mt-4 w-full sm:w-auto`}>
          {working ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : answer ? <RefreshCw className="h-4 w-4" aria-hidden="true" /> : <Route className="h-4 w-4" aria-hidden="true" />}
          {working ? 'Checking traffic' : answer ? 'Recalculate route' : 'Calculate Route'}
        </button>
        {problem && <p role="alert" className={`mt-3 text-sm font-medium ${RED}`}>{problem}</p>}
      </form>

      {data && chosen && (
        <>
          {(changed || age >= 10) && <p role="status" className={`flex items-center gap-2 text-sm font-semibold ${AMBER}`}><TriangleAlert className="h-4 w-4 shrink-0" aria-hidden="true" /> {changed ? 'You changed something.' : `This is from ${spell(age)} ago.`} Press “Recalculate route”.</p>}
          <section className={cardClass}>
            <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className={`text-sm ${QUIET}`}>Arrives at the pickup</p>
                <p className="text-3xl font-bold">{clock(chosen.arriveAt, data.to.timeZone)}</p>
                {dueAt !== null && <Spare minutes={Math.floor((dueAt - chosen.arriveAt) / 60_000)} due={clock(dueAt, data.to.timeZone)} />}
                <p className={`text-sm ${QUIET}`}>If it leaves {clock(data.at, data.from.timeZone)}{chosen.restMinutes > 0 && `. ${spell(chosen.restMinutes)} of legal breaks and sleep counted, for a rested driver`}</p>
              </div>
              <span className={`text-sm ${QUIET}`}>Traffic from {age < 1 ? 'just now' : `${spell(age)} ago`}</span>
            </div>
            <ul className="mb-4 grid gap-2 sm:grid-cols-2">
              <Place icon={MapPin} name="Truck" label={data.from.label} exact={data.from.exact} />
              <Place icon={Flag} name="Pickup" label={data.to.label} exact={data.to.exact} />
            </ul>
            <dl className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Fact icon={Gauge} name="Distance" value={miles(chosen.miles)} />
              <Fact icon={Clock} name="Driving time" value={spell(chosen.driveMinutes)} />
              <Fact icon={TrafficCone} name="Traffic now" value={TRAFFIC[chosen.traffic].name} color={TRAFFIC[chosen.traffic].color} more={chosen.delayMinutes ? `${spell(chosen.delayMinutes)} of delay` : 'No delay'} />
              <Fact icon={CircleDollarSign} name="Tolls" value={tolls(chosen)} more={chosen.tollHigh === null ? 'There is a toll, price not known' : chosen.tollHigh > 0 && data.missing.includes('number of axles') ? 'Can be much more: axles not known' : undefined} />
            </dl>
            <TrafficMap from={data.from} to={data.to} routes={data.routes} chosen={chosen} incidents={onMap} onChoose={setChosenId} />
            <ul className={`mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm ${QUIET}`}>
              <Key color={TRAFFIC_COLORS.free} name="Moving" />
              <Key color={TRAFFIC_COLORS.slow} name={`Slow${chosen.slowMiles ? `, ${miles(chosen.slowMiles)}` : ''}`} />
              <Key color={TRAFFIC_COLORS.jam} name={`Jam${chosen.jamMiles ? `, ${miles(chosen.jamMiles)}` : ''}`} />
              {chosen.hills?.steep.some((h) => h.down) && <Key color="#7c2d12" name="Steep downhill" />}
              {data.routes.length > 1 && <Key color="#64748b" name="Other routes" />}
            </ul>
          </section>

          {data.missing.length > 0 && (
            <p className={`flex gap-2 text-sm font-medium ${AMBER}`}><TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" /><span>Truck {data.missing.join(', ')} not known. HERE used truck roads, but could not check those limits for your truck.</span></p>
          )}
          {data.notes.length > 0 && <ul className={`flex flex-col gap-1 text-sm ${data.from.unsure || data.to.unsure ? `font-medium ${AMBER}` : QUIET}`}>{data.notes.map((n) => <li key={n}>{n}</li>)}</ul>}

          <section className={cardClass}>
            <h2 className="mb-3 text-lg font-bold">Incidents and closed roads</h2>
            {chosen.limits.map((l) => <p key={l} className={`mb-3 flex gap-2 font-semibold ${RED}`}><TriangleAlert className="mt-1 h-4 w-4 shrink-0" aria-hidden="true" />Not allowed for this truck: {l}</p>)}
            <Incidents title="On the route" list={chosen.incidents} none="Nothing reported on the route right now." />
            {chosen.near === null
              ? <p className={`mt-4 text-sm ${QUIET}`}>Closed roads beside this route were not checked.</p>
              : chosen.near.length > 0 && <div className="mt-4"><Incidents title="Beside the route: ramps, side roads or the other direction" list={chosen.near} none="" /></div>}
          </section>

          <HillsCard key={chosen.id} hills={chosen.hills} states={chosen.states} miles={chosen.miles} when={data.at} start="the truck" />

          <section className={cardClass}>
            <h2 className="mb-3 text-lg font-bold">{data.routes.length > 1 ? 'Routes' : 'No other sensible route was found'}</h2>
            <ul className="flex flex-col gap-3">
              {data.routes.map((r, i) => (
                <li key={r.id} className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border-2 p-4 ${r.id === chosen.id ? 'border-blue-600 dark:border-blue-500' : 'border-slate-200 dark:border-slate-700'}`}>
                  <div>
                    <p className="flex flex-wrap items-center gap-2 font-bold">{r.name}{i === 0 && !r.limits.length && <span className="rounded-md bg-emerald-700 px-2 py-0.5 text-sm font-semibold text-white">Best</span>}{r.limits.length > 0 && <span className={`text-sm ${RED}`}>Not allowed for this truck</span>}</p>
                    <p>{miles(r.miles)}, {spell(r.driveMinutes)}, arrives <strong>{clock(r.arriveAt, data.to.timeZone)}</strong></p>
                    <p className={`text-sm ${QUIET}`}>Tolls: {tolls(r).toLowerCase()}. Traffic: {TRAFFIC[r.traffic].name.toLowerCase()}{r.delayMinutes ? `, ${spell(r.delayMinutes)} of delay` : ''}</p>
                  </div>
                  {r.id === chosen.id
                    ? <span className="flex items-center gap-1.5 text-sm font-semibold text-blue-700 dark:text-blue-300"><Check className="h-4 w-4" aria-hidden="true" /> On the map</span>
                    : <button type="button" onClick={() => setChosenId(r.id)} className={outlineClass}>Show this route</button>}
                </li>
              ))}
            </ul>
          </section>
          <p className={`text-sm ${QUIET}`}>Traffic changes, and not everything gets reported. The driver follows road signs and decides if it is safe.</p>
        </>
      )}
    </div>
  );
}

function Spare({ minutes, due }: { minutes: number; due: string }) {
  return <p className={`font-semibold ${minutes < 0 ? RED : minutes < 60 ? AMBER : GREEN}`}>{minutes < 0 ? `${spell(minutes)} late` : `${spell(minutes)} early`}, due {due}</p>;
}

function Place({ icon: Icon, name, label, exact }: { icon: LucideIcon; name: string; label: string; exact: boolean }) {
  return (
    <li className="flex gap-2">
      <Icon className="mt-1 h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" aria-hidden="true" />
      <p><span className={`text-sm ${QUIET}`}>{name}{!exact && ', not an exact address'}</span><br /><strong>{label}</strong></p>
    </li>
  );
}

function Fact({ icon: Icon, name, value, more, color = '' }: { icon: LucideIcon; name: string; value: string; more?: string; color?: string }) {
  return (
    <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800/60">
      <dt className={`flex items-center gap-1.5 text-sm ${QUIET}`}><Icon className="h-4 w-4 shrink-0" aria-hidden="true" /> {name}</dt>
      <dd className={`text-xl font-bold tabular-nums ${color}`}>{value}</dd>
      {more && <dd className={`text-sm ${QUIET}`}>{more}</dd>}
    </div>
  );
}

function Key({ color, name }: { color: string; name: string }) {
  return <li className="flex items-center gap-1.5"><span className="h-1.5 w-5 rounded-full" style={{ background: color }} aria-hidden="true" />{name}</li>;
}

const FEW = 6;

function Incidents({ title, list, none }: { title: string; list: LiveIncident[]; none: string }) {
  const [all, setAll] = useState(false);
  if (!list.length) return <p className={`flex items-center gap-2 font-medium ${GREEN}`}><Check className="h-4 w-4" aria-hidden="true" />{none}</p>;
  return (
    <>
      <h3 className="mb-2 text-sm font-semibold">{title}</h3>
      <ul className="flex flex-col gap-2">
        {(all ? list : list.slice(0, FEW)).map((i) => (
          <li key={i.id} className="flex gap-2">
            <TriangleAlert className={`mt-1 h-4 w-4 shrink-0 ${i.closed ? RED : AMBER}`} aria-hidden="true" />
            <p><strong className={i.closed ? RED : ''}>{i.title}</strong>{i.where && ` on ${i.where}`}, {i.milesAhead < 1 ? 'less than 1 mile' : `${i.milesAhead.toLocaleString('en-US')} miles`} from the start{i.text && i.text.toLowerCase() !== i.title.toLowerCase() && <span className={`block text-sm ${QUIET}`}>{i.text}</span>}</p>
          </li>
        ))}
      </ul>
      {list.length > FEW && <button type="button" onClick={() => setAll((v) => !v)} className={`${outlineClass} mt-3`}>{all ? 'Show fewer' : `Show all ${list.length}`}</button>}
    </>
  );
}
