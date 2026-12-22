'use client';

import { useEffect, useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, CloudSun, Loader2, Plus, Save, ShieldAlert, Snowflake, Trash2 } from 'lucide-react';
import { FieldLabel, SectionCard, inputClassName, parseNumericInput } from '@/components/ui/Controls';
import { useYourName } from '@/components/ui/useYourName';
import { checkRouteWeather, fetchWeatherStatus } from '@/lib/api';
import { clockAt, planTrip } from '@/lib/hos';
import { SAFETY_NOTE, estimateEtas, isWinterMonth, recommendations, viewRoute, type WaypointView } from '@/lib/weather/analyze';
import { KIND_LABELS, STOP_MINUTES, legMiles, newWaypointId, summarizeRoute, waypointsFromStops, type RouteWaypoint, type WaypointKind } from '@/lib/weather/routeInputs';
import type { LoadStop } from '@/types/load';
import { PROVIDER_NAMES, type RouteWeatherResponse, type SavedRoutePlan, type UsageView } from '@/types/weather';
import { WaypointCard, timeAt } from './WaypointCard';
import { LEVEL_STYLE, WeatherIcon } from './WeatherIcon';

/** <input type="datetime-local"> value in this browser's time zone. */
const toLocalInput = (ms: number) => {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
const fromLocalInput = (v: string) => (v ? new Date(v).getTime() : null);

const blankWaypoints = (): RouteWaypoint[] => [
  { id: 'wp-start', kind: 'pickup', label: 'Pickup', query: '', stopMinutes: STOP_MINUTES, milesToNext: null, fixedAt: null, appointmentAt: null },
  { id: 'wp-end', kind: 'delivery', label: 'Delivery', query: '', stopMinutes: 0, milesToNext: null, fixedAt: null, appointmentAt: null },
];

/** Picture of the route: one dot per place, coloured by its worst warning, with the time the truck is there. */
function RouteDiagram({ views, labels, legs, estimated }: { views: WaypointView[]; labels: string[]; legs: number[]; estimated: boolean[] }) {
  const step = 150;
  const width = Math.max(320, (views.length - 1) * step + 120);
  return (
    <div className="overflow-x-auto rounded-lg border border-slate-200 bg-slate-50 p-2 dark:border-slate-800 dark:bg-slate-950" role="img" aria-label={`Route with ${views.length} places`}>
      <svg viewBox={`0 0 ${width} 150`} width={width} height={150} className="block">
        {views.slice(0, -1).map((v, i) => {
          const x1 = 60 + i * step;
          const color = { red: '#dc2626', amber: '#f59e0b', green: '#059669' }[views[i + 1].level === 'red' || v.level === 'red' ? 'red' : views[i + 1].level === 'amber' || v.level === 'amber' ? 'amber' : 'green'];
          return (
            <g key={`leg-${i}`}>
              <line x1={x1} y1={56} x2={x1 + step} y2={56} stroke={color} strokeWidth={6} strokeLinecap="round" opacity={0.35} />
              <line x1={x1} y1={56} x2={x1 + step} y2={56} stroke={color} strokeWidth={2} strokeDasharray={estimated[i] ? '6 5' : undefined} className="guide-draw" style={{ ['--guide-length' as string]: step }} />
              <text x={x1 + step / 2} y={48} textAnchor="middle" fontSize={11} className="fill-slate-500">
                {legs[i] ? `${estimated[i] ? '≈' : ''}${legs[i].toLocaleString('en-US')} mi` : ''}
              </text>
            </g>
          );
        })}
        {views.map((v, i) => {
          const x = 60 + i * step;
          const tz = v.point.waypoint.timeZone;
          const fill = { red: '#dc2626', amber: '#f59e0b', green: '#059669' }[v.level];
          const icon = v.at.xweather?.hour?.icon ?? v.at.tomorrow?.hour?.icon ?? v.at.xweather?.day?.icon ?? v.at.tomorrow?.day?.icon ?? null;
          return (
            <g key={v.point.waypoint.label + i}>
              {v.level === 'red' && <circle cx={x} cy={56} r={16} fill={fill} opacity={0.25} className="guide-pulse" />}
              <circle cx={x} cy={56} r={11} fill={fill} stroke="white" strokeWidth={3} />
              <text x={x} y={60} textAnchor="middle" fontSize={11} fontWeight={700} fill="white">{i + 1}</text>
              {icon && (
                <foreignObject x={x - 16} y={4} width={32} height={32}>
                  <WeatherIcon icon={icon} size={32} />
                </foreignObject>
              )}
              <text x={x} y={88} textAnchor="middle" fontSize={12} fontWeight={600} className="fill-slate-800 dark:fill-slate-100">{labels[i].length > 20 ? `${labels[i].slice(0, 19)}…` : labels[i]}</text>
              <text x={x} y={104} textAnchor="middle" fontSize={11} className="fill-slate-500">{v.point.waypoint.name.length > 22 ? `${v.point.waypoint.name.slice(0, 21)}…` : v.point.waypoint.name}</text>
              <text x={x} y={120} textAnchor="middle" fontSize={11} className="fill-slate-600 dark:fill-slate-300">{v.eta !== null ? timeAt(v.eta, tz) : ''}</text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

function UsageChips({ usage }: { usage: UsageView[] }) {
  return (
    <div className="flex flex-wrap gap-2">
      {usage.map((u) => (
        <span key={u.provider} className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs ${u.configured ? 'border-slate-200 dark:border-slate-700' : 'border-red-300 text-red-700 dark:border-red-800 dark:text-red-300'}`}>
          <span className={`h-2 w-2 rounded-full ${u.configured ? 'bg-emerald-500' : 'bg-red-500'}`} aria-hidden="true" />
          {PROVIDER_NAMES[u.provider]}
          {u.configured ? <span className="text-slate-500 tabular-nums">· {u.usedLastHour}/{u.limits.perHour} this hour · {u.usedToday}/{u.limits.perDay} today</span> : ' · not connected'}
        </span>
      ))}
    </div>
  );
}

export interface RouteWeatherPanelProps {
  /** Stops of the load. Leave out for a route typed from scratch. */
  stops?: LoadStop[];
  truckLocation?: string;
  typedLoadedMiles?: number | null;
  deadheadMiles?: number | null;
  /** Driver's hours as last reported. */
  reportedHours?: { drive: number | null; duty: number | null; cycle: number | null } | null;
  /** The check already saved on the load. */
  saved?: SavedRoutePlan | null;
  /** Given on the load page: saves the summary for the driver sheet. */
  onSave?: (plan: SavedRoutePlan) => Promise<void> | void;
}

/** Route weather from Xweather and Tomorrow.io for every place the truck passes, at the hour it is there. */
export function RouteWeatherPanel({ stops, truckLocation = '', typedLoadedMiles = null, deadheadMiles = null, reportedHours = null, saved = null, onSave }: RouteWeatherPanelProps) {
  const [yourName] = useYourName();
  const [waypoints, setWaypoints] = useState<RouteWaypoint[]>(() => (stops && stops.length ? waypointsFromStops(stops, truckLocation, deadheadMiles) : blankWaypoints()));
  // Clock values are set after the page opens, so the server and the browser draw the same first page.
  const [departInput, setDepartInput] = useState('');
  const [mph, setMph] = useState<number | null>(50);
  const [useHos, setUseHos] = useState(true);
  const [hours, setHours] = useState(reportedHours ?? { drive: null, duty: null, cycle: null });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<{ data: RouteWeatherResponse; queries: string; at: number } | null>(null);
  const [usage, setUsage] = useState<UsageView[] | null>(null);
  const [savedNote, setSavedNote] = useState('');
  const [now, setNow] = useState<number | null>(null);
  const [myZone, setMyZone] = useState('');

  useEffect(() => {
    fetchWeatherStatus().then((s) => setUsage(s.usage), () => setUsage(null));
    const start = Date.now();
    // Clock and saved values exist only in the browser: read after hydration so server and client HTML match.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setNow(start);
    setDepartInput((v) => v || toLocalInput(Math.ceil(start / 900_000) * 900_000));
    setMyZone(new Date(start).toLocaleTimeString('en-US', { timeZoneName: 'short' }).split(' ').pop() ?? '');
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);

  const queries = JSON.stringify(waypoints.map((w) => w.query.trim().toLowerCase()));
  const stale = result !== null && result.queries !== queries;

  const update = (id: string, patch: Partial<RouteWaypoint>) => setWaypoints((list) => list.map((w) => (w.id === id ? { ...w, ...patch } : w)));
  const move = (index: number, by: -1 | 1) =>
    setWaypoints((list) => {
      const next = [...list];
      const [item] = next.splice(index, 1);
      next.splice(index + by, 0, item);
      return next;
    });
  const addVia = () =>
    setWaypoints((list) => {
      const next = [...list];
      next.splice(Math.max(1, list.length - 1), 0, { id: newWaypointId(), kind: 'via', label: 'Through', query: '', stopMinutes: 0, milesToNext: null, fixedAt: null, appointmentAt: null });
      return next;
    });

  const check = async () => {
    setError('');
    setSavedNote('');
    const empty = waypoints.filter((w) => !w.query.trim());
    if (waypoints.length < 1 || empty.length) {
      setError(`Enter a city and state, a ZIP code or coordinates for: ${empty.map((w) => w.label || KIND_LABELS[w.kind]).join(', ')}.`);
      return;
    }
    setBusy(true);
    try {
      const data = await checkRouteWeather(waypoints.map((w) => ({ label: w.id, query: w.query.trim() })));
      setResult({ data, queries, at: Date.now() });
      setUsage(data.usage);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The weather could not be read. Try again.');
    } finally {
      setBusy(false);
    }
  };

  // Everything below is worked out again when the times or speed change, without asking the providers again.
  const computed = useMemo(() => {
    if (!result || now === null) return null;
    const byId = new Map(result.data.points.map((p) => [p.waypoint.label, p]));
    const found = waypoints.filter((w) => byId.has(w.id));
    const points = found.map((w) => byId.get(w.id)!);
    if (!points.length) return null;
    const coords = points.map((p) => ({ lat: p.waypoint.lat, lon: p.waypoint.lon }));
    const departAt = fromLocalInput(departInput) ?? now;
    const planner = useHos ? (minutes: number, depart: number, work: { atDrive: number; minutes: number }[]) => {
      const plan = planTrip(minutes, depart, hours, work);
      return (m: number) => clockAt(plan, m);
    } : undefined;
    const base = { points: coords, departAt, mph: mph ?? 0, legMiles: legMiles(found, coords, typedLoadedMiles), stopMinutes: found.map((w) => w.stopMinutes), planTrip: planner };
    const eta = estimateEtas({ ...base, fixed: found.map((w) => w.fixedAt) });
    // Without the typed times: can the truck really make a fixed appointment?
    const free = estimateEtas({ ...base, fixed: found.map((w, i) => (i === 0 ? w.fixedAt : null)) });
    const views = viewRoute(points, eta.etas, now);
    const cannotMake = found
      .map((w, i) => ({ w, i }))
      .filter(({ w, i }) => i > 0 && w.fixedAt !== null && free.etas[i] - (w.fixedAt as number) > 15 * 60_000)
      .map(({ w, i }) => `${w.label}: the truck needs until about ${timeAt(free.etas[i], points[i].waypoint.timeZone)} to get there legally, later than the time typed. Ask the broker to move the appointment. Do not ask the driver to drive longer.`);
    return { found, views, eta, recs: recommendations(views, now), cannotMake };
  }, [result, waypoints, departInput, mph, useHos, hours, typedLoadedMiles, now]);

  const level = computed ? (computed.views.some((v) => v.level === 'red') ? 'red' : computed.views.some((v) => v.level === 'amber') ? 'amber' : 'green') : null;
  const winter = now !== null && isWinterMonth(fromLocalInput(departInput) ?? now);

  const save = async () => {
    if (!computed || !onSave) return;
    const plan = summarizeRoute(computed.views, computed.found.map((w) => w.label), computed.recs, computed.eta.totalMiles, computed.eta.estimatedLegs.some(Boolean), yourName || 'Dispatcher');
    await onSave(plan);
    setSavedNote(`Saved to the load at ${new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}. The driver sheet now shows these warnings.`);
  };

  const label = 'mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300';

  return (
    <div className="flex flex-col gap-4">
      <SectionCard
        title="Route weather"
        subtitle="Weather from Xweather and Tomorrow.io at every place on your chosen route, for the time the truck is there."
        rightSlot={usage && <UsageChips usage={usage} />}
      >
        {winter && (
          <div className="mb-3 flex items-start gap-2 rounded-lg border border-sky-200 bg-sky-50 p-3 text-sm dark:border-sky-900 dark:bg-sky-950/40">
            <Snowflake className="mt-0.5 h-4 w-4 shrink-0 text-sky-600" aria-hidden="true" />
            <p><span className="font-semibold">Winter:</span> snow, black ice, mountain passes, wind. Check again the morning the truck leaves.</p>
          </div>
        )}

        <ol className="flex flex-col gap-2">
          {waypoints.map((w, i) => (
            <li key={w.id} className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
              <div className="flex flex-wrap items-end gap-2">
                <span className="mb-2 inline-flex h-7 w-7 items-center justify-center rounded-full bg-slate-800 text-xs font-bold text-white dark:bg-slate-200 dark:text-slate-900">{i + 1}</span>
                <div className="w-32">
                  <label htmlFor={`kind-${w.id}`} className={label}>Type</label>
                  <select id={`kind-${w.id}`} value={w.kind} onChange={(e) => update(w.id, { kind: e.target.value as WaypointKind })} className={inputClassName}>
                    {(Object.keys(KIND_LABELS) as WaypointKind[]).map((k) => <option key={k} value={k}>{KIND_LABELS[k]}</option>)}
                  </select>
                </div>
                <div className="min-w-[140px] flex-1">
                  <label htmlFor={`label-${w.id}`} className={label}>Name</label>
                  <input id={`label-${w.id}`} value={w.label} onChange={(e) => update(w.id, { label: e.target.value })} className={inputClassName} />
                </div>
                <div className="min-w-[180px] flex-[2]">
                  <label htmlFor={`q-${w.id}`} className={label}>City and state, ZIP, or coordinates</label>
                  <input id={`q-${w.id}`} value={w.query} onChange={(e) => update(w.id, { query: e.target.value })} placeholder="Denver, CO · 80202 · 39.74, -104.99" className={inputClassName} />
                </div>
                <div className="flex gap-1 pb-0.5">
                  <button type="button" onClick={() => move(i, -1)} disabled={i === 0} aria-label={`Move ${w.label} up`} className="flex h-10 w-10 items-center justify-center rounded-lg border border-slate-300 disabled:opacity-30 dark:border-slate-700"><ArrowUp className="h-4 w-4" aria-hidden="true" /></button>
                  <button type="button" onClick={() => move(i, 1)} disabled={i === waypoints.length - 1} aria-label={`Move ${w.label} down`} className="flex h-10 w-10 items-center justify-center rounded-lg border border-slate-300 disabled:opacity-30 dark:border-slate-700"><ArrowDown className="h-4 w-4" aria-hidden="true" /></button>
                  <button type="button" onClick={() => setWaypoints((list) => list.filter((x) => x.id !== w.id))} disabled={waypoints.length <= 1} aria-label={`Remove ${w.label}`} className="flex h-10 w-10 items-center justify-center rounded-lg border border-slate-300 text-red-700 disabled:opacity-30 dark:border-slate-700"><Trash2 className="h-4 w-4" aria-hidden="true" /></button>
                </div>
              </div>
              <details className="mt-1 pl-9" open={w.fixedAt !== null || w.milesToNext !== null || undefined}>
                <summary className="flex min-h-[36px] w-fit cursor-pointer items-center text-sm font-medium text-blue-700 dark:text-blue-300">+ Time and miles</summary>
              <div className="mt-1 flex flex-wrap gap-2">
                <div className="w-56">
                  <label htmlFor={`fixed-${w.id}`} className={label}>Fixed time, your clock (optional)</label>
                  <input id={`fixed-${w.id}`} type="datetime-local" value={w.fixedAt ? toLocalInput(w.fixedAt) : ''} onChange={(e) => update(w.id, { fixedAt: fromLocalInput(e.target.value) })} className={inputClassName} />
                </div>
                <div className="w-28">
                  <label htmlFor={`stay-${w.id}`} className={label}>Minutes here</label>
                  <input id={`stay-${w.id}`} inputMode="numeric" value={w.stopMinutes || ''} onChange={(e) => update(w.id, { stopMinutes: Math.max(0, parseNumericInput(e.target.value) ?? 0) })} placeholder="0" className={inputClassName} />
                </div>
                {i < waypoints.length - 1 && (
                  <div className="w-32">
                    <label htmlFor={`miles-${w.id}`} className={label}>Miles to next</label>
                    <input id={`miles-${w.id}`} inputMode="numeric" value={w.milesToNext ?? ''} onChange={(e) => update(w.id, { milesToNext: parseNumericInput(e.target.value) })} placeholder="estimate" className={inputClassName} />
                  </div>
                )}
              </div>
              </details>
            </li>
          ))}
        </ol>
        <button type="button" onClick={addVia} className="mt-2 inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-dashed border-slate-400 px-3 text-sm font-medium hover:bg-slate-50 dark:hover:bg-slate-800">
          <Plus className="h-4 w-4" aria-hidden="true" /> Add a city on the way
        </button>
        <p className="mt-1 text-xs text-slate-500">This app does not plan roads. Add the cities the truck drives through, in order.</p>

        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="col-span-2">
            <FieldLabel htmlFor="wx-depart" label="Leaves first place" hint={myZone ? `Your clock: ${myZone}` : undefined} />
            <input id="wx-depart" type="datetime-local" value={departInput} onChange={(e) => setDepartInput(e.target.value)} className={inputClassName} />
          </div>
          <div>
            <FieldLabel htmlFor="wx-mph" label="Average mph" />
            <input id="wx-mph" inputMode="numeric" value={mph ?? ''} onChange={(e) => setMph(parseNumericInput(e.target.value))} className={inputClassName} />
          </div>
          <label className="col-span-1 flex items-center gap-2 self-end pb-2 text-sm">
            <input type="checkbox" checked={useHos} onChange={(e) => setUseHos(e.target.checked)} className="h-4 w-4" />
            Add legal breaks and 10-hour rests
          </label>
          {useHos && (
            <div className="col-span-2 grid grid-cols-3 gap-2 sm:col-span-4">
              {([['drive', 'Driving hours left'], ['duty', 'On-duty hours left'], ['cycle', 'Week hours left']] as const).map(([k, text]) => (
                <div key={k}>
                  <label htmlFor={`wx-${k}`} className={label}>{text}</label>
                  <input id={`wx-${k}`} inputMode="decimal" value={hours[k] ?? ''} onChange={(e) => setHours((h) => ({ ...h, [k]: parseNumericInput(e.target.value) }))} placeholder="full" className={inputClassName} />
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button type="button" onClick={() => void check()} disabled={busy} className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-blue-600 px-5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60">
            {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <CloudSun className="h-4 w-4" aria-hidden="true" />}
            {busy ? 'Asking Xweather and Tomorrow.io…' : result ? 'Check weather again' : 'Check route weather'}
          </button>
          {stale && <span className="text-sm font-medium text-amber-700 dark:text-amber-300">Places changed: check again to see their weather.</span>}
          {result && !stale && <span className="text-xs text-slate-500">Weather read at {new Date(result.at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}. Times and speed update without asking again.</span>}
        </div>
        {error && <p role="alert" className="mt-2 text-sm font-medium text-red-700 dark:text-red-300">{error}</p>}
        {saved && !result && (
          <p className="mt-3 text-xs text-slate-500">Last saved check: {new Date(saved.checkedAt).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' })} by {saved.checkedBy}, overall <span className={LEVEL_STYLE[saved.level].text}>{LEVEL_STYLE[saved.level].word.toLowerCase()}</span>.</p>
        )}
      </SectionCard>

      {result && computed && level && (
        <>
          <section className={`rounded-xl border p-4 ${LEVEL_STYLE[level].soft}`} aria-live="polite">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className={`text-lg font-bold ${LEVEL_STYLE[level].text}`}>
                  {level === 'red' ? 'Dangerous weather on this route' : level === 'amber' ? 'Weather to watch on this route' : 'No weather warnings on this route'}
                </p>
                <p className="text-sm text-slate-600 dark:text-slate-300">
                  {computed.views.filter((v) => v.level === 'red').length} danger · {computed.views.filter((v) => v.level === 'amber').length} caution · {computed.views.filter((v) => v.level === 'green').length} clear ·{' '}
                  {computed.eta.estimatedLegs.some(Boolean) ? '≈' : ''}{computed.eta.totalMiles.toLocaleString('en-US')} miles
                  {computed.eta.estimatedLegs.some(Boolean) && ' (dashed legs estimated from the straight line × 1.2)'}
                </p>
              </div>
              {onSave && (
                <button type="button" onClick={() => void save()} className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900">
                  <Save className="h-4 w-4" aria-hidden="true" /> Save to load and driver sheet
                </button>
              )}
            </div>
            {savedNote && <p className="mt-2 text-sm font-medium text-emerald-700 dark:text-emerald-300">{savedNote}</p>}
            <div className="mt-3"><RouteDiagram views={computed.views} labels={computed.found.map((w) => w.label)} legs={computed.eta.legMiles} estimated={computed.eta.estimatedLegs} /></div>

            {(computed.recs.length > 0 || computed.cannotMake.length > 0) && (
              <div className="mt-3">
                <p className="text-sm font-semibold">What to do</p>
                <ul className="mt-1 flex flex-col gap-1 text-sm">
                  {[...computed.cannotMake, ...computed.recs].map((r) => (
                    <li key={r} className="flex gap-2"><span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-slate-500" aria-hidden="true" />{r}</li>
                  ))}
                </ul>
              </div>
            )}
            <p className="mt-3 flex gap-2 rounded-lg bg-white/70 p-2.5 text-xs text-slate-700 dark:bg-slate-900/60 dark:text-slate-300">
              <ShieldAlert className="h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
              {SAFETY_NOTE}
            </p>
            {(result.data.notFound.length > 0 || result.data.notes.length > 0) && (
              <ul className="mt-2 flex flex-col gap-1 text-xs text-amber-800 dark:text-amber-300">
                {result.data.notFound.map((id) => {
                  const w = waypoints.find((x) => x.id === id);
                  return <li key={id}>Not found: {w ? `${w.label} (“${w.query}”)` : id}. Try “City, ST” or a ZIP code. It is left out of the times above.</li>;
                })}
                {result.data.notes.map((n) => <li key={n}>{n}</li>)}
              </ul>
            )}
          </section>

          <ol className="relative flex flex-col gap-3 border-l-2 border-slate-200 pl-4 dark:border-slate-800">
            {computed.views.map((v, i) => (
              <li key={computed.found[i].id} className="relative">
                <span className={`absolute -left-[23px] top-5 h-3 w-3 rounded-full ring-4 ring-white dark:ring-slate-950 ${LEVEL_STYLE[v.level].dot}`} aria-hidden="true" />
                <WaypointCard view={v} label={computed.found[i].label} appointmentAt={computed.found[i].fixedAt === null ? computed.found[i].appointmentAt : null} index={i} />
              </li>
            ))}
          </ol>
        </>
      )}
    </div>
  );
}
