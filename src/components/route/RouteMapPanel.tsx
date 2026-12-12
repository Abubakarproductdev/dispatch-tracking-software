'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Plus, Route as RouteIcon, X } from 'lucide-react';
import { FieldLabel, SegmentedControl, inputClassName, parseNumericInput } from '@/components/ui/Controls';
import { useYourName } from '@/components/ui/useYourName';
import { fetchRecord, fetchRoads, fetchRouteStatus, fetchRouteWeather, fetchTruckStopsNear, planRoute, saveChanges } from '@/lib/api';
import { zonedToUtc } from '@/lib/booking';
import { withTruckDefaults } from '@/lib/fleet';
import { lateMessage } from '@/lib/hos';
import { thin } from '@/lib/routing/geo';
import { ROAD_SITES } from '@/lib/routing/stateRoads';
import { EXTRA_STOP_MINUTES, PICKUP_BUFFER_MINUTES, buildTrip, cityState, priceText, tripRows, type Trip, type TripRow } from '@/lib/routing/trip';
import type { Truck, TruckAvailability } from '@/types/fleet';
import type { LoadStop } from '@/types/load';
import type { FoundPlace, LatLon, PlanResponse, PointWeather, RoadsResponse, RoutePlace, TruckRoute, TruckSize } from '@/types/route';
import { RouteMap, type MapMark } from './RouteMap';

const HAZMAT = [
  ['', 'No hazmat'],
  ['explosive', 'Explosive'],
  ['gas', 'Gas'],
  ['flammable', 'Flammable'],
  ['combustible', 'Combustible'],
  ['organic', 'Organic'],
  ['poison', 'Poison'],
  ['radioactive', 'Radioactive'],
  ['corrosive', 'Corrosive'],
  ['poisonousInhalation', 'Poisonous to breathe'],
  ['other', 'Other'],
] as const;

const DOT = { serious: '#b91c1c', area: '#b45309', restriction: '#b45309', road: '#0f766e', toll: '#7c3aed', rest: '#475569', stop: '#1d4ed8' };
const NO_SIZE: TruckSize = { heightIn: null, widthIn: null, lengthFt: null, grossLbs: null, axles: null };
/** The usual maximums for a 5-axle truck with a 53 ft trailer. Only a starting point. */
const TYPICAL: TruckSize = { heightIn: 162, widthIn: 102, lengthFt: 75, grossLbs: 80_000, axles: 5 };

type Filter = 'all' | 'risks' | 'tolls' | 'rests';

interface Result {
  inputs: string;
  plan: PlanResponse;
  labels: string[];
  hasDeadhead: boolean;
  /** Towns added by hand (only used without a truck route). */
  passing: string[];
  mph: number;
  miles: number | null;
  pickupAt: number;
  departAt: number;
  hours: { drive: number | null; duty: number | null; cycle: number | null };
  states: string[];
}

const hm = (minutes: number) => `${Math.floor(minutes / 60)} h ${String(Math.round(minutes % 60)).padStart(2, '0')} min`;
const when = (ms: number, timeZone: string | null | undefined) =>
  new Date(ms).toLocaleString('en-US', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: timeZone || undefined, timeZoneName: 'short' });

/** Truck route, tolls, restrictions and the weather at the hour the truck gets there. */
export function RouteMapPanel({
  stops,
  onStopChange,
  truckId,
  truckLabel,
  truckLocation,
  freightLbs,
  typedMiles,
  hazmat,
  reportedHours = null,
  onMiles,
}: {
  stops: LoadStop[];
  /** Left out on the load page, where the stops are changed elsewhere. */
  onStopChange?: (id: string, patch: Partial<LoadStop>) => void;
  truckId: string | null;
  truckLabel: string;
  truckLocation: string;
  freightLbs: number | null;
  typedMiles: number | null;
  hazmat: boolean;
  /** A newer report than the one saved with the truck. */
  reportedHours?: Pick<TruckAvailability, 'driveHoursLeft' | 'dutyHoursLeft' | 'cycleHoursLeft' | 'updatedAt'> | null;
  onMiles?: (miles: { loaded: number; deadhead: number | null }) => void;
}) {
  const [yourName] = useYourName();
  const [status, setStatus] = useState<{ truckRouting: boolean; states: string[] } | null>(null);
  const [truck, setTruck] = useState<Truck | null>(null);
  const [size, setSize] = useState<TruckSize>(NO_SIZE);
  const [sizeNote, setSizeNote] = useState('');
  const [hazClass, setHazClass] = useState('');
  const [leave, setLeave] = useState<{ date: string; time: string } | null>(null);
  const [mph, setMph] = useState<number | null>(50);
  const [hours, setHours] = useState<Result['hours']>({ drive: null, duty: null, cycle: null });
  const [extra, setExtra] = useState<string[]>([]);
  const [extraText, setExtraText] = useState('');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [result, setResult] = useState<Result | null>(null);
  const [pick, setPick] = useState(0);
  const [weather, setWeather] = useState<(PointWeather | null)[]>([]);
  const [roads, setRoads] = useState<RoadsResponse | null>(null);
  const [filter, setFilter] = useState<Filter>('all');
  const [selected, setSelected] = useState<string | null>(null);

  useEffect(() => {
    fetchRouteStatus().then(setStatus, () => setStatus({ truckRouting: false, states: [] }));
  }, []);

  useEffect(() => {
    let cancelled = false;
    if (!truckId) return;
    fetchRecord<Truck>('trucks', truckId).then(
      (t) => {
        if (cancelled) return;
        const full = { ...withTruckDefaults(t), id: t.id } as Truck;
        setTruck(full);
        setSize({ heightIn: full.roadHeightIn, widthIn: full.roadWidthIn, lengthFt: full.roadLengthFt, grossLbs: full.roadGrossLbs, axles: full.axleCount });
      },
      () => undefined // an example truck: the sizes are typed by hand
    );
    return () => {
      cancelled = true;
    };
  }, [truckId]);

  const pickupIndex = Math.max(0, stops.findIndex((s) => s.type === 'pickup'));
  const pickup = stops[pickupIndex];
  const last = stops[stops.length - 1];
  const leaveDate = leave?.date ?? pickup?.date ?? '';
  const leaveTime = leave?.time ?? (pickup?.endTime || pickup?.startTime || '');
  const here = cityState(truckLocation);
  const told = reportedHours ?? truck?.availability;
  const toldHours = told && (told.driveHoursLeft !== null || told.dutyHoursLeft !== null || told.cycleHoursLeft !== null) ? told : null;

  const inputs = JSON.stringify([stops.map((s) => [s.streetAddress, s.city, s.state, s.zip, s.date, s.startTime, s.endTime, s.timeZone]), size, hazClass, leaveDate, leaveTime, mph, hours, extra, truckLocation, typedMiles]);

  const check = async () => {
    setError('');
    setSelected(null);
    const incomplete = stops.filter((s) => !s.zip.trim() && !(s.city.trim() && s.state.trim()));
    if (stops.length < 2 || incomplete.length) return setError('Enter the city and state (or the ZIP) of the pickup and the delivery.');
    if (!leaveDate || !leaveTime) return setError('Enter when the truck leaves the pickup. The weather and arrival times depend on it.');
    setBusy('Finding the places…');
    try {
      const routing = status?.truckRouting ?? false;
      const order = [...stops.filter((s) => s.type === 'pickup'), ...stops.filter((s) => s.type !== 'pickup' && s !== last), ...(last.type === 'pickup' ? [] : [last])];
      const letter = (i: number) => String.fromCharCode(65 + i);
      const names = order.map((s, i) => `${letter(i)}. ${s.type === 'pickup' ? 'Pickup' : s.type === 'delivery' ? 'Delivery' : 'Stop'}`);
      let places: RoutePlace[] = order.map((s, i) => ({ label: names[i], street: s.streetAddress, city: s.city, state: s.state, zip: s.zip }));
      let labels = names;
      // Without a truck route the towns to check are added by hand, between pickup and delivery.
      if (!routing && extra.length) {
        const towns = extra.map((t) => ({ label: t, street: '', zip: '', ...cityState(t)! }));
        places = [...places.slice(0, -1), ...towns, places[places.length - 1]];
        labels = [...labels.slice(0, -1), ...extra, labels[labels.length - 1]];
      }
      const hasDeadhead = Boolean(here);
      if (here) {
        places = [{ label: 'Truck now', street: '', zip: '', ...here }, ...places];
        labels = ['Truck now', ...labels];
      }
      const zone = order[0].timeZone;
      const departAt = zonedToUtc(leaveDate, leaveTime, zone);
      const pickupAt = order[0].date && order[0].startTime ? zonedToUtc(order[0].date, order[0].startTime, zone) : departAt;
      if (routing) setBusy('Looking for a truck route…');
      const plan = await planRoute({ places, size, hazmat: hazClass, departAt: new Date(departAt).toISOString() });
      const next: Result = { inputs, plan, labels, hasDeadhead, passing: routing ? [] : extra, mph: mph ?? 0, miles: typedMiles, pickupAt: Math.min(pickupAt, departAt), departAt, hours, states: places.map((p) => p.state) };
      setResult(next);
      setPick(0);
      if (plan.message) setError(plan.message);
      await loadConditions(next, 0);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The route could not be checked.');
    } finally {
      setBusy('');
    }
  };

  const loadConditions = async (r: Result, index: number) => {
    setWeather([]);
    setRoads(null);
    const trip = tripOf(r, index);
    const route = r.plan.routes?.[index] ?? null;
    if (!trip) return;
    setBusy('Getting the weather for each area…');
    const states = route ? route.states.map((s) => s.state) : r.states;
    const line = route ? thin(route.points, 4000) : trip.spots.map((s) => s.at);
    const [w, e] = await Promise.all([
      fetchRouteWeather(trip.spots.map((s) => ({ lat: s.at[0], lon: s.at[1], at: s.clock }))),
      fetchRoads({ line, states, isRoute: Boolean(route) }).catch(() => ({ events: [], checked: [], failed: ['Road reports'] }) satisfies RoadsResponse),
    ]);
    setWeather(w);
    setRoads(e);
  };

  const choose = async (index: number) => {
    if (!result) return;
    setPick(index);
    setSelected(null);
    try {
      await loadConditions(result, index);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The weather could not be loaded.');
    } finally {
      setBusy('');
    }
  };

  const route = result?.plan.routes?.[pick] ?? null;
  const trip = useMemo(() => (result ? tripOf(result, pick) : null), [result, pick]);
  const rows = useMemo(() => (trip ? tripRows(trip, route, weather, roads?.events ?? []) : []), [trip, route, weather, roads]);

  const marks = useMemo<MapMark[]>(() => {
    const out: MapMark[] = [];
    for (const r of rows) {
      if (!r.at || r.kind === 'stop') continue;
      const red = r.flags.some((f) => f.tone === 'red');
      if (r.kind === 'area' && r.flags.length === 0) continue; // quiet weather stays off the map
      out.push({ id: r.id, at: r.at, label: [r.title, ...r.flags.map((f) => `${f.source}: ${f.text}`)].join(' · '), color: red ? DOT.serious : DOT[r.kind as keyof typeof DOT] });
    }
    (result?.plan.places ?? []).forEach((p, i) => {
      if (!p) return;
      const label = result!.labels[i];
      const truckNow = i === 0 && result!.hasDeadhead;
      out.push({ id: `place-${i}`, at: [p.lat, p.lon], label: `${label}: ${p.label}`, letter: truckNow ? 'T' : /^[A-Z]\./.test(label) ? label[0] : '•', color: truckNow ? '#334155' : DOT.stop });
    });
    return out;
  }, [rows, result]);
  const line = useMemo<LatLon[]>(() => (route ? thin(route.points, 3000) : []), [route]);
  const others = useMemo(() => (result?.plan.routes ?? []).filter((_, i) => i !== pick).map((r) => thin(r.points, 1500)), [result, pick]);
  const onSelect = useCallback((id: string) => setSelected(id), []);

  const shown = rows.filter((r) => (filter === 'all' ? true : filter === 'risks' ? r.flags.length > 0 : filter === 'tolls' ? r.kind === 'toll' : r.kind === 'rest'));
  const states = route ? [...new Set(route.states.map((s) => s.state))] : [...new Set([...stops.map((s) => s.state.trim().toUpperCase()), ...extra.map((t) => cityState(t)?.state ?? '')].filter((s) => ROAD_SITES[s]))];

  const setSizeField = (key: keyof TruckSize, value: number | null) => setSize((prev) => ({ ...prev, [key]: value }));
  const saveSize = async () => {
    if (!truck) return;
    try {
      await saveChanges('trucks', truck.id, { roadHeightIn: size.heightIn, roadWidthIn: size.widthIn, roadLengthFt: size.lengthFt, roadGrossLbs: size.grossLbs, axleCount: size.axles }, `Road size saved from the route map${yourName ? ` (by ${yourName})` : ''}`);
      setSizeNote(`Saved to ${truckLabel}.`);
    } catch (e) {
      setSizeNote(e instanceof Error ? e.message : 'Could not save.');
    }
  };
  const addTown = () => {
    const town = cityState(extraText);
    if (!town) return setError('Write the town as “City, ST”, for example “Jackson, MS”.');
    setError('');
    setExtra((prev) => [...prev, `${town.city}, ${town.state}`]);
    setExtraText('');
  };

  return (
    <div className="space-y-5">
      {status && !status.truckRouting && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
          <p className="font-semibold">Truck route not connected yet</p>
          <p className="mt-1">
            There is no route line, toll price or low-bridge check until a HERE key is added. We do not show a car route instead, because it is not safe for a truck. The places, the weather and the official alerts below are real.
          </p>
          <details className="mt-2">
            <summary className="cursor-pointer font-medium">How to connect it</summary>
            <ol className="mt-2 list-decimal space-y-1 pl-5">
              <li>Make an account at platform.here.com and create an API key.</li>
              <li>Copy the file .env.example to .env.local and paste the key after HERE_API_KEY=</li>
              <li>Stop the app and start it again.</li>
            </ol>
          </details>
        </div>
      )}

      <div className="grid gap-5 xl:grid-cols-2">
        <section aria-label="Trip" className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 sm:p-5 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-base font-semibold">Trip</h2>
          {stops.map((s, i) => (
            <StopInputs key={s.id} stop={s} name={s.type === 'pickup' ? 'Pickup' : s.type === 'delivery' ? 'Delivery' : `Stop ${i + 1}`} onChange={onStopChange && ((patch) => onStopChange(s.id, patch))} />
          ))}
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Truck now: <span className="font-medium text-slate-900 dark:text-slate-100">{truckLocation.trim() || 'Unknown'}</span>
            {truckLocation.trim() && !here && '. Write it as “City, ST” to add the empty miles.'}
          </p>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <FieldLabel label="Leaves the pickup on" htmlFor="route-leave-date" />
              <input id="route-leave-date" type="date" value={leaveDate} onChange={(e) => setLeave({ date: e.target.value, time: leaveTime })} className={inputClassName} />
            </div>
            <div>
              <FieldLabel label="At" htmlFor="route-leave-time" hint={pickup?.timeZone ? 'pickup’s local time' : undefined} />
              <input id="route-leave-time" type="time" value={leaveTime} onChange={(e) => setLeave({ date: leaveDate, time: e.target.value })} className={inputClassName} />
            </div>
          </div>
          {status && !status.truckRouting && (
            <>
              <div className="sm:w-1/2 sm:pr-2">
                <NumberBox id="route-mph" label="Planning speed (mph)" hint="your own average" value={mph} onChange={setMph} />
              </div>
              <div>
                <FieldLabel label="Towns on the way to check" htmlFor="route-town" hint="City, ST" />
                <div className="flex gap-2">
                  <input id="route-town" value={extraText} onChange={(e) => setExtraText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), addTown())} className={inputClassName} />
                  <button type="button" onClick={addTown} className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-300 px-3 text-sm font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800">
                    <Plus className="h-4 w-4" aria-hidden="true" /> Add
                  </button>
                </div>
                {extra.length > 0 && (
                  <ul className="mt-2 flex flex-wrap gap-2">
                    {extra.map((t, i) => (
                      <li key={`${t}-${i}`} className="inline-flex items-center gap-1 rounded-lg bg-slate-100 py-1 pl-3 pr-1 text-sm dark:bg-slate-800">
                        {t}
                        <button type="button" aria-label={`Remove ${t}`} onClick={() => setExtra((prev) => prev.filter((_, x) => x !== i))} className="rounded p-1.5 hover:bg-slate-200 dark:hover:bg-slate-700">
                          <X className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </>
          )}
        </section>

        <section aria-label="Truck" className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 sm:p-5 dark:border-slate-800 dark:bg-slate-900">
          <div>
            <h2 className="text-base font-semibold">Truck and trailer</h2>
            <p className="text-sm text-slate-600 dark:text-slate-400">{truckLabel || 'No truck picked'}. Outside size, used to avoid low bridges and weight limits.</p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <FieldLabel label="Height (ft, in)" htmlFor="route-height-ft" />
              <div className="flex gap-2">
                <input id="route-height-ft" inputMode="numeric" aria-label="Height, feet" value={size.heightIn === null ? '' : Math.floor(size.heightIn / 12)} onChange={(e) => { const ft = parseNumericInput(e.target.value); setSizeField('heightIn', ft === null ? null : ft * 12 + ((size.heightIn ?? 0) % 12)); }} className={inputClassName} />
                <input id="route-height-in" inputMode="numeric" aria-label="Height, inches" value={size.heightIn === null ? '' : size.heightIn % 12} onChange={(e) => setSizeField('heightIn', Math.floor((size.heightIn ?? 0) / 12) * 12 + Math.min(11, parseNumericInput(e.target.value) ?? 0))} className={inputClassName} />
              </div>
            </div>
            <NumberBox id="route-width" label="Width (inches)" value={size.widthIn} onChange={(v) => setSizeField('widthIn', v)} />
            <NumberBox id="route-length" label="Total length (ft)" hint="truck + trailer" value={size.lengthFt} onChange={(v) => setSizeField('lengthFt', v)} />
            <NumberBox id="route-gross" label="Total weight (lbs)" hint="truck + trailer + freight" value={size.grossLbs} onChange={(v) => setSizeField('grossLbs', v)} />
            <NumberBox id="route-axles" label="Axles" value={size.axles} onChange={(v) => setSizeField('axles', v)} />
            <div>
              <FieldLabel label="Hazmat" htmlFor="route-hazmat" />
              <select id="route-hazmat" value={hazClass} onChange={(e) => setHazClass(e.target.value)} className={inputClassName}>
                {HAZMAT.map(([value, label]) => (
                  <option key={value} value={value}>{label}</option>
                ))}
              </select>
            </div>
          </div>
          {freightLbs !== null && <p className="text-sm text-slate-600 dark:text-slate-400">This freight: {freightLbs.toLocaleString()} lbs.</p>}
          {hazmat && !hazClass && <p className="text-sm font-medium text-amber-800 dark:text-amber-300">This load is marked hazmat. Pick the class, or the route will not avoid hazmat limits.</p>}
          {size.grossLbs !== null && size.grossLbs > 80_000 && <p className="text-sm font-medium text-amber-800 dark:text-amber-300">Over 80,000 lbs usually needs a permit. Check before booking.</p>}
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => { setSize(TYPICAL); setSizeNote('These are the usual maximums for a 53 ft trailer. Check them against the real truck.'); }} className="min-h-[40px] rounded-lg border border-slate-300 px-3 text-sm font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800">
              Fill usual 53 ft size
            </button>
            {truck && (
              <button type="button" onClick={saveSize} className="min-h-[40px] rounded-lg border border-slate-300 px-3 text-sm font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800">
                Save to this truck
              </button>
            )}
          </div>
          {sizeNote && <p role="status" className="text-sm text-slate-600 dark:text-slate-400">{sizeNote}</p>}

          <div className="border-t border-slate-100 pt-4 dark:border-slate-800">
            <h3 className="text-sm font-semibold">Driver’s hours left when leaving the pickup</h3>
            <p className="mb-3 text-sm text-slate-600 dark:text-slate-400">From the driver’s ELD. Leave empty if unknown: a full day is then assumed.</p>
            <div className="grid grid-cols-3 gap-3">
              <NumberBox id="route-drive" label="Driving" value={hours.drive} onChange={(v) => setHours((p) => ({ ...p, drive: v }))} />
              <NumberBox id="route-duty" label="On duty" value={hours.duty} onChange={(v) => setHours((p) => ({ ...p, duty: v }))} />
              <NumberBox id="route-cycle" label="Week" value={hours.cycle} onChange={(v) => setHours((p) => ({ ...p, cycle: v }))} />
            </div>
            {toldHours && (
              <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
                Last told: {toldHours.driveHoursLeft ?? '?'} h driving, {toldHours.dutyHoursLeft ?? '?'} h on duty, {toldHours.cycleHoursLeft ?? '?'} h for the week ({new Date(toldHours.updatedAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}).{' '}
                <button type="button" onClick={() => setHours({ drive: toldHours.driveHoursLeft, duty: toldHours.dutyHoursLeft, cycle: toldHours.cycleHoursLeft })} className="font-medium text-blue-700 hover:underline dark:text-blue-300">
                  Use these
                </button>
              </p>
            )}
          </div>
        </section>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={check} disabled={Boolean(busy) || !status} className="inline-flex min-h-[48px] items-center gap-2 rounded-lg bg-blue-600 px-6 text-base font-semibold text-white hover:bg-blue-700 disabled:opacity-50">
          <RouteIcon className="h-5 w-5" aria-hidden="true" />
          {result ? 'Check again' : status?.truckRouting ? 'Find the truck route' : 'Check places and weather'}
        </button>
        <p role="status" className="text-sm text-slate-600 dark:text-slate-400">{busy || (result && result.inputs !== inputs ? 'Something changed. Check again to update the results.' : '')}</p>
      </div>
      {error && <p role="alert" className="text-sm font-medium text-red-700 dark:text-red-400">{error}</p>}

      {result && (
        <>
          {result.plan.routes && result.plan.routes.length > 0 && <RouteChoice routes={result.plan.routes} pick={pick} onPick={choose} />}
          {trip && <TripSummary trip={trip} route={route} last={last} lastZone={weather[weather.length - 1]?.timeZone ?? last?.timeZone} pickupZone={pickup?.timeZone} onMiles={onMiles} />}
          {!trip && !route && <p className="text-sm text-slate-600 dark:text-slate-400">Enter the loaded miles to see arrival times and the weather for the trip.</p>}
          {result.plan.places.some((p) => p?.precision === 'city') && (
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Only the town was found for: {result.plan.places.flatMap((p, i) => (p?.precision === 'city' ? [result.labels[i]] : [])).join(', ')}. The last miles can differ.
            </p>
          )}

          <RouteMap marks={marks} line={line} otherLines={others} selected={selected} onSelect={onSelect} />
          <Legend isRoute={Boolean(route)} />

          {trip && (
            <section aria-label="Along the way">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-base font-semibold">Along the way</h2>
                <SegmentedControl<Filter>
                  name="Show"
                  value={filter}
                  onChange={setFilter}
                  options={[
                    { value: 'all', label: 'Everything' },
                    { value: 'risks', label: 'Warnings' },
                    ...(route ? [{ value: 'tolls' as const, label: 'Tolls' }] : []),
                    { value: 'rests', label: 'Rests' },
                  ]}
                />
              </div>
              {shown.length === 0 ? (
                <p className="text-sm text-slate-600 dark:text-slate-400">{filter === 'risks' ? 'No warnings in the data we could check.' : 'Nothing here for this trip.'}</p>
              ) : (
                <ol className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900">
                  {shown.map((r) => (
                    <Row key={r.id} row={r} selected={selected === r.id} onSelect={onSelect} canFindStops={Boolean(status?.truckRouting)} />
                  ))}
                </ol>
              )}
            </section>
          )}

          <section aria-label="Official road reports" className="rounded-xl border border-slate-200 bg-white p-4 text-sm sm:p-5 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="text-base font-semibold">Official road reports</h2>
            <p className="mt-1 text-slate-600 dark:text-slate-400">
              {roads?.checked.length ? `Checked for you: ${roads.checked.join(', ')}. ` : 'No live road source is connected, so closures and construction are not checked here. '}
              {roads?.failed.length ? `Could not reach: ${roads.failed.join(', ')}. ` : ''}
              Open the state’s own page before the truck leaves:
            </p>
            <ul className="mt-3 flex flex-wrap gap-2">
              {states.filter((s) => ROAD_SITES[s]).map((s) => (
                <li key={s}>
                  <a href={ROAD_SITES[s]} target="_blank" rel="noreferrer" className="inline-flex min-h-[40px] items-center rounded-lg border border-slate-300 px-3 font-medium text-blue-700 hover:bg-slate-50 dark:border-slate-700 dark:text-blue-300 dark:hover:bg-slate-800">
                    {s} roads
                  </a>
                </li>
              ))}
            </ul>
          </section>
        </>
      )}
    </div>
  );
}

function tripOf(r: Result, index: number): Trip | null {
  if (r.plan.places.some((p) => !p)) return null;
  return buildTrip({
    labels: r.labels,
    places: r.plan.places as FoundPlace[],
    hasDeadhead: r.hasDeadhead,
    passing: r.passing,
    route: r.plan.routes?.[index] ?? null,
    typedMiles: r.miles,
    mph: r.mph,
    pickupAt: r.pickupAt,
    departAt: r.departAt,
    hours: r.hours,
  });
}

function NumberBox({ id, label, hint, value, onChange }: { id: string; label: string; hint?: string; value: number | null; onChange: (v: number | null) => void }) {
  // Own text, so "10." can be typed on the way to "10.5".
  const [text, setText] = useState<string | null>(null);
  return (
    <div>
      <FieldLabel label={label} htmlFor={id} hint={hint} />
      <input
        id={id}
        inputMode="decimal"
        value={text ?? value ?? ''}
        onChange={(e) => {
          setText(e.target.value);
          onChange(parseNumericInput(e.target.value));
        }}
        onBlur={() => setText(null)}
        className={inputClassName}
      />
    </div>
  );
}

function StopInputs({ stop, name, onChange }: { stop: LoadStop; name: string; onChange?: (patch: Partial<LoadStop>) => void }) {
  if (!onChange) {
    return (
      <p className="text-sm">
        <span className="block font-semibold">{name}</span>
        {[stop.streetAddress, stop.city, [stop.state, stop.zip].filter(Boolean).join(' ')].filter(Boolean).join(', ') || 'Address unknown'}
        <span className="block text-slate-600 dark:text-slate-400">{[stop.date, [stop.startTime, stop.endTime].filter(Boolean).join(' to ')].filter(Boolean).join(', ') || 'Time unknown'}</span>
      </p>
    );
  }
  const field = (key: 'streetAddress' | 'city' | 'state' | 'zip', label: string, className: string) => (
    <div className={className}>
      <FieldLabel label={label} htmlFor={`route-${stop.id}-${key}`} />
      <input id={`route-${stop.id}-${key}`} value={stop[key]} maxLength={key === 'state' ? 2 : undefined} onChange={(e) => onChange({ [key]: key === 'state' ? e.target.value.toUpperCase() : e.target.value })} className={inputClassName} />
    </div>
  );
  return (
    <fieldset>
      <legend className="mb-2 text-sm font-semibold">{name}</legend>
      <div className="grid grid-cols-6 gap-3">
        {field('streetAddress', 'Street', 'col-span-6')}
        {field('city', 'City', 'col-span-6 sm:col-span-3')}
        {field('state', 'State', 'col-span-2 sm:col-span-1')}
        {field('zip', 'ZIP', 'col-span-4 sm:col-span-2')}
      </div>
    </fieldset>
  );
}

const tollTotal = (r: TruckRoute) => {
  if (r.tolls.length === 0) return 'No tolls found';
  const known = r.tolls.filter((t) => t.low !== null);
  if (known.length === 0) return `${r.tolls.length} toll places, prices not given`;
  const text = priceText(known.reduce((s, t) => s + t.low!, 0), known.reduce((s, t) => s + t.high!, 0));
  return known.length < r.tolls.length ? `${text} (+ ${r.tolls.length - known.length} without a price)` : text;
};

function RouteChoice({ routes, pick, onPick }: { routes: TruckRoute[]; pick: number; onPick: (i: number) => void }) {
  return (
    <div role="radiogroup" aria-label="Routes" className="grid gap-3 md:grid-cols-3">
      {routes.map((r, i) => {
        const blocked = r.notices.some((n) => n.critical);
        return (
          <button key={r.id} type="button" role="radio" aria-checked={pick === i} onClick={() => onPick(i)} className={`rounded-xl border bg-white p-4 text-left text-sm dark:bg-slate-900 ${pick === i ? 'border-blue-600 ring-1 ring-blue-600' : 'border-slate-200 hover:border-slate-400 dark:border-slate-800'}`}>
            <span className="block font-semibold">{blocked ? `Route ${i + 1}: not for this truck` : i === 0 ? 'Recommended truck route' : `Other truck route ${i}`}</span>
            <span className="mt-1 block tabular-nums">{r.miles.toLocaleString()} mi · {hm(r.driveMinutes)} driving</span>
            <span className="block text-slate-600 dark:text-slate-400">Tolls: {tollTotal(r)}</span>
            {blocked && <span className="mt-1 block font-medium text-red-700 dark:text-red-400">Breaks a truck limit. Do not use it as it is.</span>}
          </button>
        );
      })}
    </div>
  );
}

function TripSummary({ trip, route, last, lastZone, pickupZone, onMiles }: { trip: Trip; route: TruckRoute | null; last: LoadStop; lastZone?: string | null; pickupZone?: string; onMiles?: (m: { loaded: number; deadhead: number | null }) => void }) {
  const [used, setUsed] = useState(false);
  const due = last?.date && (last.endTime || last.startTime) ? zonedToUtc(last.date, last.endTime || last.startTime, last.timeZone) : null;
  const late = due === null ? null : lateMessage(trip.arriveAt, due);
  const facts: [string, string][] = [
    ['Loaded miles', `${trip.loadedMiles.toLocaleString()} mi${route ? '' : ' (typed by you)'}`],
    ['Empty miles to pickup', trip.deadheadMiles === null ? 'Unknown' : `${trip.deadheadMiles.toLocaleString()} mi`],
    ...(trip.deadheadMiles === null ? [] : ([['Total distance', `${(Math.round((trip.loadedMiles + trip.deadheadMiles) * 10) / 10).toLocaleString()} mi`]] as [string, string][])),
    ['Driving time, loaded', `${hm(trip.loadedMinutes)}${route ? '' : ' (estimate)'}`],
    ...(trip.leaveBy ? ([['Leave for the pickup by', when(trip.leaveBy, pickupZone)]] as [string, string][]) : []),
    ['Reaches the delivery', when(trip.arriveAt, lastZone)],
    ['Breaks planned', `${trip.plan.breaks} × 30 min, ${trip.plan.rests} long rest${trip.plan.rests === 1 ? '' : 's'}`],
    ['Tolls', route ? tollTotal(route) : 'Unknown (needs the truck route)'],
  ];
  return (
    <section aria-label="Trip summary" className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5 dark:border-slate-800 dark:bg-slate-900">
      <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
        {facts.map(([label, value]) => (
          <div key={label}>
            <dt className="text-slate-500 dark:text-slate-400">{label}</dt>
            <dd className="font-semibold tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      {late && (
        <p className="mt-4 flex gap-2 text-sm font-medium text-red-700 dark:text-red-400">
          <AlertTriangle className="h-5 w-5 shrink-0" aria-hidden="true" /> {late}
        </p>
      )}
      <p className="mt-4 text-sm text-slate-600 dark:text-slate-400">
        Planned inside the driving-hours limits{trip.plan.assumedFull ? ', with a full day assumed because the driver’s hours are unknown' : ''}. Extra stops count {EXTRA_STOP_MINUTES / 60} hours each, and the pickup plan has {PICKUP_BUFFER_MINUTES} minutes to spare. The driver and the ELD always decide.
      </p>
      {onMiles && route && (
        <button type="button" onClick={() => { onMiles({ loaded: Math.round(trip.loadedMiles), deadhead: trip.deadheadMiles === null ? null : Math.round(trip.deadheadMiles) }); setUsed(true); }} className="mt-3 min-h-[40px] rounded-lg border border-slate-300 px-3 text-sm font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800">
          {used ? 'Miles copied to the load' : 'Use these miles for the load'}
        </button>
      )}
    </section>
  );
}

function Legend({ isRoute }: { isRoute: boolean }) {
  const items: [string, string][] = [
    [DOT.serious, 'Serious warning'],
    [DOT.area, isRoute ? 'Weather or limit to watch' : 'Weather to watch'],
    ...(isRoute ? ([[DOT.toll, 'Toll'], [DOT.rest, 'Break or rest']] as [string, string][]) : []),
    [DOT.road, 'Road report'],
  ];
  return (
    <ul className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-slate-600 dark:text-slate-400">
      {items.map(([color, label]) => (
        <li key={label} className="inline-flex items-center gap-2">
          <span className="h-3 w-3 rounded-full" style={{ background: color }} aria-hidden="true" />
          {label}
        </li>
      ))}
    </ul>
  );
}

function Row({ row, selected, onSelect, canFindStops }: { row: TripRow; selected: boolean; onSelect: (id: string) => void; canFindStops: boolean }) {
  const [stops, setStops] = useState<Awaited<ReturnType<typeof fetchTruckStopsNear>> | null>(null);
  const [note, setNote] = useState('');
  return (
    <li className={`grid gap-x-5 gap-y-1 px-4 py-3 text-sm sm:grid-cols-[11rem_1fr_auto] ${selected ? 'bg-blue-50 dark:bg-blue-950/40' : ''}`}>
      <span className="tabular-nums text-slate-600 dark:text-slate-400">{when(row.clock, row.timeZone)}</span>
      <div className="min-w-0">
        <p className="font-semibold">{row.title}</p>
        {row.flags.map((f, i) => (
          <p key={i} className={`font-medium ${f.tone === 'red' ? 'text-red-700 dark:text-red-400' : 'text-amber-800 dark:text-amber-300'}`}>
            {f.source}: {f.text}
          </p>
        ))}
        {row.lines.filter(Boolean).map((l, i) => (
          <p key={i} className="text-slate-600 dark:text-slate-400">{l}</p>
        ))}
        {row.kind === 'rest' && canFindStops && row.at && !stops && (
          <button type="button" onClick={() => { setNote('Looking…'); fetchTruckStopsNear(row.at!).then((s) => { setStops(s); setNote(s.length ? '' : 'None found nearby.'); }, (e: Error) => setNote(e.message)); }} className="mt-1 font-medium text-blue-700 hover:underline dark:text-blue-300">
            Find truck stops near here
          </button>
        )}
        {note && <p className="text-slate-600 dark:text-slate-400">{note}</p>}
        {stops?.map((s) => (
          <p key={`${s.name}-${s.address}`}>{s.name}, {s.miles} mi away <span className="text-slate-600 dark:text-slate-400">{s.address}</span></p>
        ))}
      </div>
      {row.at && (row.flags.length > 0 || row.kind !== 'area') && row.kind !== 'stop' ? (
        <button type="button" onClick={() => onSelect(row.id)} aria-label={`Show on the map: ${row.title}`} className="justify-self-start font-medium text-blue-700 hover:underline sm:justify-self-end dark:text-blue-300">
          Show on map
        </button>
      ) : null}
    </li>
  );
}
