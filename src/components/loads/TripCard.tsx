'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { Check, CircleDollarSign, Clock, Flag, Gauge, KeyRound, Loader2, MapPin, Mountain, Package, Route, Snowflake, Sparkles, TrafficCone, TriangleAlert, Truck as TruckIcon, type LucideIcon } from 'lucide-react';
import { HillsCard } from '@/components/routes/Hills';
import { useNow } from '@/components/ui/useNow';
import { fetchTripStatus, planTripOnMap } from '@/lib/api';
import { PLAN_MPH, emptyPlan, tripFit } from '@/lib/deal';
import { worstDown } from '@/lib/routing/hills';
import { addressOf, spell, tripKey, tripStops, typedLocation } from '@/lib/routing/trip';
import { TRUCKS, TRUCK_KINDS, kindOf, sizeOf, sizeText } from '@/lib/routing/trucks';
import type { Truck } from '@/types/fleet';
import type { LoadStop } from '@/types/load';
import type { RouteOption } from '@/types/loadRecord';
import type { LatLon, TripAnswer, TripPartView, TripResponse, TripRoute, TruckKind } from '@/types/trip';
import { SaveBar, type CardProps } from './BookCards';
import { Field, cardClass, fieldClass, numberText, outlineClass, primaryClass, toNumber, usd } from './fields';

const at = (ms: number, timeZone: string) => new Date(ms).toLocaleString('en-US', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: timeZone || 'UTC', timeZoneName: 'short' });
/** The time as it was typed, in the stop's own time zone. */
const when = (s: LoadStop) => {
  const clock = (t: string) => new Date(`2000-01-01T${t}Z`).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'UTC' });
  const day = new Date(`${s.date}T00:00Z`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });
  return `${day}, ${[s.startTime, s.endTime].filter(Boolean).map(clock).join(' to ')}`;
};
const RED = 'text-red-700 dark:text-red-400';
const AMBER = 'text-amber-800 dark:text-amber-300';
const GREEN = 'text-emerald-700 dark:text-emerald-400';
const spareColor = (n: number | null) => (n === null ? '' : n < 0 ? RED : n < 60 ? AMBER : GREEN);
/** "100 Dock Rd, Omaha, NE 68102" → "Omaha, NE" */
const city = (label: string) => label.split(', ').slice(-2).join(', ').replace(/\s*\d{5}(-\d{4})?$/, '') || label;

const PARTS: Record<TripPartView['kind'], { name: string; color: string }> = {
  drive: { name: 'Driving', color: 'bg-blue-600' },
  work: { name: 'Loading', color: 'bg-slate-400' },
  wait: { name: 'Waiting', color: 'bg-slate-300 dark:bg-slate-600' },
  break: { name: 'Short break', color: 'bg-amber-400' },
  rest: { name: 'Sleep', color: 'bg-indigo-300 dark:bg-indigo-500' },
  restart: { name: '34 h rest', color: 'bg-indigo-500 dark:bg-indigo-300' },
};

type Found = RouteOption & { facts: TripRoute };

/** Session 1, step 2: type the truck and where it is; everything else is worked out. */
export function TripCard({ load, yourName, busy, truck, costPerMile, onSave, onDraft }: CardProps & { truck: Truck | null; costPerMile: number | null }) {
  const { miles, stops } = load.call;
  const plan = load.plan ?? emptyPlan();
  const saved = plan.trip ?? null;
  const [connected, setConnected] = useState<boolean | null>(null);
  const [kind, setKind] = useState<TruckKind>(saved?.kind ?? kindOf(truck?.equipment ?? load.call.loadBasics.equipmentRequired));
  const [from, setFrom] = useState(saved?.from ?? (truck?.availability?.location || typedLocation(miles.currentTruckLocation)));
  const [hours, setHours] = useState(numberText(saved ? saved.driveHoursLeft : load.hos?.driveHoursLeft));
  const [times, setTimes] = useState<LoadStop[]>(stops);
  const [working, setWorking] = useState(false);
  const [problem, setProblem] = useState('');
  const now = useNow();
  const here = useRef(true);
  useEffect(() => {
    here.current = true;
    fetchTripStatus().then((s) => here.current && setConnected(s.connected), () => here.current && setConnected(false));
    return () => {
      here.current = false;
    };
  }, []);

  const lastDrop = stops.length - 1 - [...stops].reverse().findIndex((s) => s.type === 'delivery');
  const firstPick = stops.findIndex((s) => s.type === 'pickup');
  // Times are only asked here when the load came without them.
  const [askTimes] = useState(() => [firstPick, lastDrop].filter((i) => stops[i] && (!stops[i].date || !(stops[i].startTime || stops[i].endTime))));
  const own = truck ? { heightIn: truck.roadHeightIn, widthIn: truck.roadWidthIn, lengthFt: truck.roadLengthFt, grossLbs: truck.roadGrossLbs, axles: truck.axleCount } : null;
  const ownSize = truck && kindOf(truck.equipment) === kind ? own : null;
  const driveHoursLeft = hours.trim() === '' ? null : toNumber(hours);
  const key = tripKey({ stops: times }, from, kind, driveHoursLeft);
  const fresh = saved?.key === key;
  // The truck and the traffic have moved on since then.
  const old = saved !== null && now > 0 && now - Date.parse(saved.at) > 60 * 60_000;
  const timesChanged = JSON.stringify(times) !== JSON.stringify(stops);
  const off = busy || working || !yourName.trim();

  const calculate = async () => {
    setProblem('');
    if (!from.trim()) return setProblem('Type where the truck is now.');
    if (driveHoursLeft !== null && driveHoursLeft > 11) return setProblem('A driver has at most 11 hours of driving.');
    setWorking(true);
    try {
      const free = truck?.availability?.availableAt ? Date.parse(truck.availability.availableAt) : NaN;
      const answer: TripResponse = await planTripOnMap({
        key, kind, from: from.trim(), driveHoursLeft, costPerMile, by: yourName.trim(), stops: tripStops(times),
        size: ownSize ?? { heightIn: null, widthIn: null, lengthFt: null, grossLbs: null, axles: null },
        leaveAt: Number.isFinite(free) ? free : null, hazmat: load.call.loadBasics.hazmat === 'yes',
      });
      if (!here.current) return;
      const routes: RouteOption[] = answer.routes.map((r) => ({ id: r.id, name: r.name, via: '', miles: r.miles, tolls: r.facts.tollHigh, weather: r.weather, facts: r.facts }));
      const best = answer.routes[0];
      await onSave(
        {
          call: { ...load.call, stops: times, miles: { ...miles, currentTruckLocation: from.trim(), deadheadToPickup: answer.trip.emptyMiles, loadedMiles: best.miles, mileageSource: 'Route map', mileageCheckedAt: answer.trip.at } },
          plan: { ...plan, trip: answer.trip, routes, chosenRouteId: best.id, mph: null },
          routePlan: best.weather,
        },
        `Route and time worked out. Best way: ${best.name}`
      );
    } catch (e) {
      if (here.current) setProblem(e instanceof Error ? e.message : 'The route could not be worked out. Try again.');
    } finally {
      if (here.current) setWorking(false);
    }
  };

  const routes = plan.routes.filter((r): r is Found => Boolean(r.facts));
  const chosen = routes.find((r) => r.id === plan.chosenRouteId) ?? routes[0];
  const pick = (r: Found) =>
    void onSave({ call: { ...load.call, miles: { ...miles, loadedMiles: r.miles } }, plan: { ...plan, chosenRouteId: r.id }, routePlan: r.weather }, `Route picked: ${r.name}`);

  return (
    <>
      <section className={cardClass}>
        <ul className="mb-5 grid gap-3 sm:grid-cols-2">
          {[{ i: firstPick, icon: Package, name: 'Pickup', found: saved?.pickup }, { i: lastDrop, icon: Flag, name: 'Delivery', found: saved?.delivery }].map(({ i, icon: Icon, name, found }) => {
            const s = stops[i];
            const address = s ? addressOf({ address: s.streetAddress, city: s.city, state: s.state, zip: s.zip }) : '';
            const exact = Boolean(s?.streetAddress.trim()) && (!fresh || found?.exact !== false);
            return (
              <li key={name} className="flex gap-3">
                <Icon className="mt-1 h-5 w-5 shrink-0 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                <div className="min-w-0">
                  <p className="text-sm text-slate-600 dark:text-slate-300">{name}</p>
                  <p className="font-semibold">{address || 'No address yet'}</p>
                  {s && !askTimes.includes(i) && <p>{when(s)}</p>}
                  <Link href={`/loads/${load.id}/edit`} className={`text-sm font-semibold underline ${exact ? 'text-blue-700 dark:text-blue-300' : AMBER}`}>{exact ? 'Change' : address ? 'Add the exact address' : 'Add the address'}</Link>
                </div>
              </li>
            );
          })}
        </ul>
        {askTimes.length > 0 && (
          <div className="mb-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {askTimes.map((i) => {
              const name = i === firstPick ? 'Pickup' : 'Delivery';
              const set = (patch: Partial<LoadStop>) => setTimes((list) => list.map((s, k) => (k === i ? { ...s, ...patch } : s)));
              return [
                <label key={`${i}d`} className="block text-sm font-medium"><span className="mb-1 block">{name} date</span><input type="date" value={times[i].date} onChange={(e) => set({ date: e.target.value })} className={fieldClass} /></label>,
                <label key={`${i}t`} className="block text-sm font-medium"><span className="mb-1 block">{name} time</span><input type="time" value={times[i].startTime || times[i].endTime} onChange={(e) => set({ startTime: e.target.value, endTime: '' })} className={fieldClass} /></label>,
              ];
            })}
          </div>
        )}
        {connected === false ? (
          <ByHand load={load} yourName={yourName} busy={busy} times={times} timesChanged={timesChanged} onSave={onSave} onDraft={onDraft} />
        ) : (
          <>
            <div className="grid items-end gap-3 sm:grid-cols-[1fr_1.5fr_0.8fr]">
              <label className="block text-sm font-medium">
                <span className="mb-1 block">Truck type</span>
                <select value={kind} onChange={(e) => setKind(e.target.value as TruckKind)} className={fieldClass}>
                  {TRUCK_KINDS.map((k) => <option key={k} value={k}>{TRUCKS[k].label}</option>)}
                </select>
              </label>
              <Field label="Truck is now at" value={from} onChange={setFrom} placeholder="Street, city, state" />
              <Field label="Driving hours left" value={hours} onChange={setHours} placeholder="11" numeric />
            </div>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">{sizeText(sizeOf(kind, ownSize))}</p>
            <button type="button" disabled={off || connected === null} onClick={() => void calculate()} className={`${primaryClass} mt-4 w-full sm:w-auto`}>
              {working ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Sparkles className="h-4 w-4" aria-hidden="true" />} {working ? 'Checking roads, tolls, traffic and ice' : saved ? 'Work it out again' : 'Find the best route'}
            </button>
            {!yourName.trim() && <p className={`mt-2 text-sm ${AMBER}`}>Type your name at the top first.</p>}
            {problem && <p role="alert" className={`mt-3 text-sm font-medium ${RED}`}>{problem}</p>}
            {timesChanged && !working && <SaveBar off={off} draft={{ fields: { call: { ...load.call, stops: times } }, reason: 'Pickup and delivery times written down' }} onSave={onSave} onDraft={onDraft} />}
          </>
        )}
      </section>

      {saved && chosen && connected !== false && (
        <>
          {(!fresh || old) && <p role="status" className={`flex items-center gap-2 text-sm font-semibold ${AMBER}`}><TriangleAlert className="h-4 w-4" aria-hidden="true" /> {fresh ? 'Checked more than an hour ago.' : 'Something changed.'} Press “Work it out again”.</p>}
          <TimeAnswer trip={saved} route={chosen.facts} />
          <section className={cardClass}>
            <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
              <h3 className={`text-lg font-bold ${routes[0].facts.limits.length ? RED : ''}`}>{routes[0].facts.limits.length ? 'No allowed way found for this truck' : `Best way: ${routes[0].name}`}</h3>
              {now > 0 && <span className="text-sm text-slate-600 dark:text-slate-300">Checked {spell(Math.max(0, (now - Date.parse(saved.at)) / 60_000))} ago</span>}
            </div>
            <RouteSketch trip={saved} routes={routes} chosen={chosen.id} />
            <ul className="my-4 flex flex-col gap-2">
              {saved.why.map((w) => <li key={w} className="flex gap-2"><Check className={`mt-1 h-4 w-4 shrink-0 ${GREEN}`} aria-hidden="true" />{w}</li>)}
            </ul>
            <ul className="flex flex-col gap-3">
              {routes.map((r, i) => <RouteRow key={r.id} route={r} best={i === 0} picked={r.id === chosen.id} off={off} onPick={() => pick(r)} />)}
            </ul>
            {saved.notes.length > 0 && <ul className={`mt-4 flex flex-col gap-1 text-sm ${AMBER}`}>{saved.notes.map((n) => <li key={n}>{n}</li>)}</ul>}
            <p className="mt-4 text-sm text-slate-600 dark:text-slate-300">A plan, not a promise: roads and traffic change. The driver follows road signs and decides if it is safe.</p>
          </section>
          {chosen.facts.hills === undefined
            ? <p className={`flex items-center gap-2 text-sm font-semibold ${AMBER}`}><Mountain className="h-4 w-4 shrink-0" aria-hidden="true" /> To see hills and mountains, press “Work it out again”.</p>
            : <HillsCard key={chosen.id} hills={chosen.facts.hills} states={chosen.facts.states ?? []} miles={chosen.miles ?? 0} when={saved.leaveAt} start="the pickup" />}
        </>
      )}
    </>
  );
}

function TimeAnswer({ trip, route }: { trip: TripAnswer; route: TripRoute }) {
  const late = (trip.pickupSpare ?? 0) < 0 || (route.spare ?? 0) < 0;
  const unknown = trip.pickupSpare === null || route.spare === null;
  const end = Math.max(route.arriveAt, trip.deliveryDueAt ?? 0);
  const total = end - trip.leaveAt;
  const kinds = [...new Set(route.parts.map((p) => p.kind))];
  const drops = [
    { icon: Package, name: 'To the pickup', minutes: trip.emptyMinutes, miles: trip.emptyMiles, arrive: trip.pickupArriveAt, due: trip.pickupDueAt, spare: trip.pickupSpare, zone: trip.pickup.timeZone },
    { icon: Flag, name: 'To the delivery', minutes: route.driveMinutes, miles: null, arrive: route.arriveAt, due: trip.deliveryDueAt, spare: route.spare, zone: trip.delivery.timeZone },
  ];
  return (
    <section className={cardClass}>
      <p className={`mb-4 text-2xl font-bold ${late ? RED : unknown ? '' : GREEN}`}>
        {(trip.pickupSpare ?? 0) < 0 ? `Don’t book: ${spell(trip.pickupSpare!)} too late for the pickup` : (route.spare ?? 0) < 0 ? `Don’t book: ${spell(route.spare!)} too late for the delivery` : unknown ? 'Add the pickup and delivery times to see if it fits' : 'Enough time'}
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        {drops.map(({ icon: Icon, name, minutes, miles, arrive, due, spare, zone }, i) => (
          <div key={name} className="rounded-xl bg-slate-50 p-4 dark:bg-slate-800/60">
            <p className="flex items-center gap-2 text-sm font-medium"><Icon className="h-4 w-4 text-blue-600 dark:text-blue-400" aria-hidden="true" /> {name}{miles !== null && `, ${miles.toLocaleString('en-US')} miles`}</p>
            <p className="my-1 text-3xl font-bold tabular-nums">{spell(minutes)} <span className="text-base font-medium">driving</span></p>
            {i === 0 && <p>If it leaves {at(trip.leaveAt, trip.truck.timeZone)}</p>}
            <p>Gets there <strong>{at(arrive, zone)}</strong></p>
            {due !== null && <p className={`font-semibold ${spareColor(spare)}`}>{spare! < 0 ? `${spell(spare!)} late` : `${spell(spare!)} early`}, due {at(due, zone)}</p>}
          </div>
        ))}
      </div>
      <div className="mt-4 flex h-8 w-full overflow-hidden rounded-md bg-slate-100 dark:bg-slate-800" role="img" aria-label="How the hours are used">
        {route.parts.map((p, i) => <span key={i} title={`${PARTS[p.kind].name}: ${spell((p.end - p.start) / 60_000)}`} className={PARTS[p.kind].color} style={{ width: `${((p.end - p.start) / total) * 100}%` }} />)}
      </div>
      <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate-600 dark:text-slate-300">
        {kinds.map((k) => <li key={k} className="flex items-center gap-1.5"><span className={`h-3 w-3 rounded-sm ${PARTS[k].color}`} aria-hidden="true" />{PARTS[k].name} {spell(route.parts.filter((p) => p.kind === k).reduce((n, p) => n + (p.end - p.start) / 60_000, 0))}</li>)}
      </ul>
    </section>
  );
}

const tollText = (f: TripRoute) => (f.tollHigh === null ? 'Unknown' : f.tollHigh === 0 ? 'None' : f.tollLow !== null && f.tollHigh - f.tollLow >= 1 ? `${usd(f.tollLow)} to ${usd(f.tollHigh)}` : usd(f.tollHigh));

function RouteRow({ route, best, picked, off, onPick }: { route: Found; best: boolean; picked: boolean; off: boolean; onPick: () => void }) {
  const f = route.facts;
  const won = (tag: string) => f.tags.includes(tag);
  const steepest = worstDown(f.hills);
  const numbers: { icon: LucideIcon; name: string; value: string; good: boolean; bad?: boolean }[] = [
    { icon: Clock, name: 'Driving', value: spell(f.driveMinutes), good: won('Fastest') },
    { icon: Gauge, name: 'Miles', value: (route.miles ?? 0).toLocaleString('en-US'), good: won('Shortest') },
    { icon: CircleDollarSign, name: 'Tolls', value: tollText(f), good: won('No tolls') || won('Lowest tolls') },
    { icon: TrafficCone, name: 'Traffic delay', value: f.delayMinutes ? spell(f.delayMinutes) : 'None', good: won('Least traffic') },
    { icon: Snowflake, name: 'Ice or snow', value: f.icyMiles === null ? 'Unknown' : f.icyMiles ? `${f.icyMiles.toLocaleString('en-US')} miles` : 'None', good: won('Least ice and snow'), bad: (f.icyMiles ?? 0) > 0 },
    { icon: Mountain, name: 'Steep downhill', value: !f.hills ? 'Unknown' : steepest ? `Up to ${steepest.steepest}%` : 'None', good: false },
  ];
  return (
    <li className={`rounded-xl border-2 p-4 ${picked ? 'border-blue-600 dark:border-blue-500' : 'border-slate-200 dark:border-slate-700'}`}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <p className="flex flex-wrap items-center gap-2 font-bold">
          {route.name}
          {best && !f.limits.length && <span className="rounded-md bg-emerald-700 px-2 py-0.5 text-sm font-semibold text-white">Best</span>}
          {f.tags.map((t) => <span key={t} className="rounded-md bg-emerald-50 px-2 py-0.5 text-sm font-medium text-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-200">{t}</span>)}
        </p>
        {picked ? <span className="flex items-center gap-1.5 text-sm font-semibold text-blue-700 dark:text-blue-300"><Check className="h-4 w-4" aria-hidden="true" /> Your route</span> : <button type="button" disabled={off} onClick={onPick} className={outlineClass}>Use this route</button>}
      </div>
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {numbers.map(({ icon: Icon, name, value, good, bad }) => (
          <div key={name}>
            <dt className="flex items-center gap-1.5 text-sm text-slate-600 dark:text-slate-300"><Icon className="h-4 w-4 shrink-0" aria-hidden="true" /> {name}</dt>
            <dd className={`font-bold tabular-nums ${good ? GREEN : bad ? RED : ''}`}>{value}</dd>
          </div>
        ))}
      </dl>
      {(f.limits.length > 0 || f.trouble.length > 0) && (
        <details className="mt-3" open={best || picked}>
          <summary className={`cursor-pointer text-sm font-semibold ${f.limits.length || f.trouble.some((t) => t.level === 'red') ? RED : AMBER}`}>{f.limits.length ? 'Not allowed for this truck' : `${f.trouble.length} thing${f.trouble.length === 1 ? '' : 's'} to watch`}</summary>
          <ul className="mt-2 flex flex-col gap-1.5 text-sm">
            {[...f.limits.map((text) => ({ level: 'red' as const, text })), ...f.trouble].map((t) => <li key={t.text} className="flex gap-2"><TriangleAlert className={`mt-0.5 h-4 w-4 shrink-0 ${t.level === 'red' ? RED : AMBER}`} aria-hidden="true" />{t.text}</li>)}
          </ul>
        </details>
      )}
    </li>
  );
}

/** The ways as lines, in the right shape and direction. It is a drawing, not a road map. */
function RouteSketch({ trip, routes, chosen }: { trip: TripAnswer; routes: Found[]; chosen: string }) {
  const ends: LatLon[] = [[trip.truck.lat, trip.truck.lon], [trip.pickup.lat, trip.pickup.lon], [trip.delivery.lat, trip.delivery.lon]];
  const all = [...ends, ...routes.flatMap((r) => r.facts.line)];
  const squeeze = Math.cos((all.reduce((n, p) => n + p[0], 0) / all.length) * (Math.PI / 180));
  const flat = (p: LatLon): [number, number] => [p[1] * squeeze, -p[0]];
  const xs = all.map((p) => flat(p)[0]);
  const ys = all.map((p) => flat(p)[1]);
  const [x0, y0] = [Math.min(...xs), Math.min(...ys)];
  const W = 100;
  const H = 34;
  const scale = Math.min((W - 28) / (Math.max(...xs) - x0 || 0.01), (H - 14) / (Math.max(...ys) - y0 || 0.01));
  const padX = (W - (Math.max(...xs) - x0) * scale) / 2;
  const padY = (H - (Math.max(...ys) - y0) * scale) / 2;
  const xy = (p: LatLon): [number, number] => { const [x, y] = flat(p); return [padX + (x - x0) * scale, padY + (y - y0) * scale]; };
  const line = (ps: LatLon[]) => ps.map((p) => xy(p).map((n) => n.toFixed(2)).join(',')).join(' ');
  const [t, p, d] = ends.map(xy);
  const close = Math.hypot(t[0] - p[0], t[1] - p[1]) < 9;
  const marks = [
    ...(close ? [] : [{ icon: TruckIcon, name: city(trip.truck.label), spot: t, color: 'bg-slate-700' }]),
    { icon: Package, name: city(trip.pickup.label), spot: p, color: 'bg-blue-600' },
    { icon: MapPin, name: city(trip.delivery.label), spot: d, color: 'bg-emerald-700' },
  ];
  return (
    <div className="relative w-full overflow-hidden rounded-xl bg-slate-50 dark:bg-slate-800/60" style={{ aspectRatio: `${W} / ${H}`, minHeight: 170 }} role="img" aria-label={`Drawing of ${routes.length} way${routes.length === 1 ? '' : 's'} from ${city(trip.pickup.label)} to ${city(trip.delivery.label)}`}>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="absolute inset-0 h-full w-full" fill="none" aria-hidden="true">
        {!close && <polyline points={line([ends[0], ends[1]])} vectorEffect="non-scaling-stroke" strokeWidth={2} strokeDasharray="5 5" className="stroke-slate-400" />}
        {[...routes].sort((a, b) => Number(a.id === chosen) - Number(b.id === chosen)).map((r) => (
          <polyline key={r.id} points={line(r.facts.line)} vectorEffect="non-scaling-stroke" strokeLinejoin="round" strokeWidth={r.id === chosen ? 5 : 3} className={r.id === chosen ? 'stroke-blue-600 dark:stroke-blue-400' : 'stroke-slate-300 dark:stroke-slate-500'} />
        ))}
      </svg>
      {marks.map(({ icon: Icon, name, spot, color }) => (
        <span key={color} className="absolute flex -translate-x-1/2 -translate-y-4 flex-col items-center" style={{ left: `${spot[0]}%`, top: `${(spot[1] / H) * 100}%` }}>
          <span className={`flex h-8 w-8 items-center justify-center rounded-full border-2 border-white text-white dark:border-slate-900 ${color}`}><Icon className="h-4 w-4" aria-hidden="true" /></span>
          <span className="mt-0.5 whitespace-nowrap rounded bg-white/90 px-1.5 text-sm font-semibold dark:bg-slate-900/90">{name}</span>
        </span>
      ))}
    </div>
  );
}

/** Until the map service is connected: the miles by hand, and a rough yes or no. */
function ByHand({ load, yourName, busy, times, timesChanged, onSave, onDraft }: CardProps & { times: LoadStop[]; timesChanged: boolean }) {
  const { miles } = load.call;
  const [dead, setDead] = useState(numberText(miles.deadheadToPickup));
  const [loaded, setLoaded] = useState(numberText(miles.loadedMiles));
  const fit = tripFit({ stops: times }, toNumber(loaded), PLAN_MPH);
  const dirty = timesChanged || toNumber(dead) !== miles.deadheadToPickup || toNumber(loaded) !== miles.loadedMiles;
  return (
    <>
      <div className="mb-4 flex gap-3 rounded-xl bg-amber-50 p-4 text-amber-950 dark:bg-amber-950/40 dark:text-amber-100">
        <KeyRound className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
        <div>
          <p className="font-semibold">Truck routes are not connected yet</p>
          <p className="text-sm">Put your HERE key in the .env file as HERE_API_KEY and restart the app. Then this page works out the time, routes, tolls, traffic and ice by itself. Until then, type the miles.</p>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Empty miles to pickup" value={dead} onChange={setDead} numeric />
        <Field label="Loaded miles" value={loaded} onChange={setLoaded} numeric />
      </div>
      {fit && <p className={`mt-3 flex items-center gap-2 font-bold ${spareColor(fit.spare)}`}><Route className="h-5 w-5" aria-hidden="true" /> {fit.spare < 0 ? `About ${spell(fit.spare)} too late` : `About ${spell(fit.spare)} to spare`}, at {PLAN_MPH} mph</p>}
      {dirty && <SaveBar off={busy || !yourName.trim()} draft={{ fields: { call: { ...load.call, stops: times, miles: { ...miles, deadheadToPickup: toNumber(dead), loadedMiles: toNumber(loaded) } } }, reason: 'Miles and times written down' }} onSave={onSave} onDraft={onDraft} />}
    </>
  );
}
