'use client';

import { useState } from 'react';
import { Check, Clock, Handshake, Mail, MapPin, MessageSquare, Package, PackageCheck, Phone, Radar, Truck, Warehouse, type LucideIcon } from 'lucide-react';
import { MoreDetailsAccordion } from '@/components/ui/Controls';
import { useNow } from '@/components/ui/useNow';
import { BROKER_NEWS, beforeLoading, brokerUpdateText, buildMessages, newsFor, type BrokerNews, type ReadyMessage } from '@/lib/driverMessages';
import type { DriverSheet } from '@/lib/driverSheet';
import { SOURCE_LABELS, STATUS_LABELS, TRACKING_STATUSES, addUpdate, checkCallStatus, currentStopIndex, durationText, emptyTracking, hasStatus, lastUpdate } from '@/lib/tracking';
import { zonedToUtc } from '@/lib/booking';
import { TRIP_STATUSES, type TripStep } from '@/lib/mainSteps';
import type { LoadRecord, TrackingLog, TrackingStatus, TrackingUpdate, UpdateSource } from '@/types/loadRecord';
import { StopTimesTable } from './TrackingCard';
import { CopyButton, QUESTION_ICONS } from './visuals';

const field = 'w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950';
const bigButton = 'inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg px-4 text-sm font-semibold disabled:opacity-50';
const outline = `${bigButton} border border-slate-300 bg-white hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:hover:bg-slate-800`;
const clock = (iso: string) => new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const cityOf = (load: Pick<LoadRecord, 'call'>, type: 'pickup' | 'delivery') => {
  const list = load.call.stops.filter((s) => s.type === type);
  const s = type === 'pickup' ? list[0] : list.at(-1);
  return [s?.city, s?.state].filter((v) => v?.trim()).join(', ') || (type === 'pickup' ? 'Pickup' : 'Delivery');
};

const STATUS_ICONS: Record<Exclude<TrackingStatus, 'check_call'>, LucideIcon> = {
  going_to_pickup: Truck, at_pickup: Warehouse, loaded: Package, in_transit: Truck, at_delivery: Warehouse, delivered: PackageCheck,
};

/** How far along the last reported status is, 0 to 6. */
const reached = (load: Pick<LoadRecord, 'tracking'>) => TRACKING_STATUSES.reduce((n, s, i) => (hasStatus(load, s.id) ? i + 1 : n), 0);

/** Pickup on the left, delivery on the right, and the truck at the last thing the driver reported. Not a GPS position. */
export function RoadLine({ load, compact = false }: { load: Pick<LoadRecord, 'tracking' | 'call'>; compact?: boolean }) {
  const at = reached(load);
  const share = at === 0 ? 0 : (at - 1) / (TRACKING_STATUSES.length - 1);
  return (
    <div className="w-full" role="img" aria-label={`${cityOf(load, 'pickup')} to ${cityOf(load, 'delivery')}. ${at ? STATUS_LABELS[TRACKING_STATUSES[at - 1].id] : 'Not started'}.`}>
      <div className={`relative ${compact ? 'h-6' : 'h-11'}`}>
        <div className="absolute inset-x-1 bottom-1.5 h-1 rounded bg-slate-200 dark:bg-slate-700" />
        <div className="absolute bottom-1.5 left-1 h-1 rounded bg-emerald-500 transition-[width] duration-700" style={{ width: `calc((100% - 0.5rem) * ${share})` }} />
        {TRACKING_STATUSES.map((s, i) => (
          <span key={s.id} className={`absolute bottom-0.5 h-3 w-3 -translate-x-1/2 rounded-full border-2 ${i < at ? 'border-emerald-500 bg-emerald-500' : 'border-slate-300 bg-white dark:border-slate-600 dark:bg-slate-900'}`} style={{ left: `calc(0.375rem + (100% - 0.75rem) * ${i / (TRACKING_STATUSES.length - 1)})` }} />
        ))}
        <Truck className={`absolute bottom-3.5 -translate-x-1/2 text-blue-600 transition-[left] duration-700 dark:text-blue-400 ${compact ? 'h-4 w-4' : 'h-7 w-7'}`} style={{ left: `clamp(${compact ? '0.5rem' : '0.875rem'}, ${share * 100}%, calc(100% - ${compact ? '0.5rem' : '0.875rem'}))` }} />
      </div>
      <div className={`flex justify-between gap-4 font-semibold ${compact ? 'text-xs' : 'text-sm'}`}>
        <span>{cityOf(load, 'pickup')}</span>
        <span className="text-right">{cityOf(load, 'delivery')}</span>
      </div>
    </div>
  );
}

/** Time to the next check call, as a ring that runs out. */
function CheckCallRing({ load, now }: { load: LoadRecord; now: number }) {
  const cc = now ? checkCallStatus(load, new Date(now)) : { state: 'not_needed' as const };
  const every = (load.tracking?.checkCallHours || 4) * 60;
  const left = cc.state === 'ok' ? cc.minutesLeft : 0;
  const around = 2 * Math.PI * 29;
  const late = cc.state === 'overdue';
  return (
    <div className="flex items-center gap-3" role={late ? 'alert' : undefined}>
      <span className="relative flex h-16 w-16 shrink-0 items-center justify-center">
        <svg viewBox="0 0 64 64" className="absolute inset-0 -rotate-90" aria-hidden="true">
          <circle cx="32" cy="32" r="29" fill="none" strokeWidth="5" className={late ? 'stroke-red-500' : 'stroke-slate-200 dark:stroke-slate-700'} />
          {left > 0 && <circle cx="32" cy="32" r="29" fill="none" strokeWidth="5" strokeLinecap="round" strokeDasharray={`${around * Math.min(1, left / every)} ${around}`} className="stroke-emerald-500" />}
        </svg>
        <Phone className={`h-6 w-6 ${late ? 'text-red-600' : 'text-slate-500'}`} aria-hidden="true" />
      </span>
      <div>
        <p className="text-xs text-slate-500 dark:text-slate-400">Next check call</p>
        <p className={`text-base font-bold ${late ? 'text-red-700 dark:text-red-400' : ''}`}>
          {cc.state === 'not_needed' ? 'Not on the road' : late ? (cc.minutesLate ? `${durationText(cc.minutesLate)} late` : 'Call now') : durationText(left)}
        </p>
      </div>
    </div>
  );
}

function LastPlace({ update, now }: { update: TrackingUpdate | null; now: number }) {
  if (!update) return <p className="flex items-center gap-2 text-sm text-slate-500"><MapPin className="h-5 w-5" aria-hidden="true" /> No place yet</p>;
  const ago = now ? Math.max(0, Math.round((now - Date.parse(update.at)) / 60_000)) : null;
  return (
    <div className="flex flex-wrap gap-x-6 gap-y-2">
      <p className="flex items-center gap-2"><MapPin className="h-5 w-5 text-blue-600 dark:text-blue-400" aria-hidden="true" /><span className="font-bold">{update.location || 'Place not given'}</span></p>
      <p className="flex items-center gap-2"><Clock className="h-5 w-5 text-slate-500" aria-hidden="true" /><span>ETA <strong>{update.eta || '?'}</strong></span></p>
      {ago !== null && <p className="text-sm text-slate-500 dark:text-slate-400">{ago < 1 ? 'just now' : `${durationText(ago)} ago`}</p>}
    </div>
  );
}

const WAYS: { source: UpdateSource; label: string; icon: LucideIcon }[] = [
  { source: 'driver_call', label: 'Call', icon: Phone },
  { source: 'driver_text', label: 'Text', icon: MessageSquare },
  { source: 'eld_app', label: 'Tracking app', icon: Radar },
];
const QUESTIONS: [LucideIcon, string][] = [
  [QUESTION_ICONS.where, 'Where are you?'], [QUESTION_ICONS.when, 'What time will you arrive?'], [QUESTION_ICONS.hours, 'How many hours left?'], [QUESTION_ICONS.ok, 'Any problem?'],
];
const TEXT_TO_DRIVER = 'Check call: where are you now? What time will you arrive? How many driving hours do you have left? Is everything OK? Answer when you are parked.';

/** The driver's side and the broker's side of the same news, one at a time. */
export function OnTheRoad({
  load, yourName, busy, driver, step, onSave, onTold,
}: PanelProps & {
  driver: { name: string; phone: string } | null;
  step: TripStep;
  onSave: (tracking: TrackingLog, reason: string, status?: TrackingStatus) => void;
  onTold: (tracking: TrackingLog, news: BrokerNews, text: string) => void;
}) {
  const last = lastUpdate(load);
  const unheard = Boolean(last && !last.brokerUpdated);
  const [side, setSide] = useState<'driver' | 'broker'>('driver');
  const [news, setNews] = useState<BrokerNews | null>(null);
  const tell = (what: BrokerNews | null) => {
    setNews(what);
    setSide('broker');
  };
  return (
    <div className="flex flex-col gap-5">
      {step === 'pickup' && !hasStatus(load, 'at_pickup') && <NearPickup load={load} onTell={() => tell('near')} />}
      <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-100 p-1.5 dark:bg-slate-800" role="group" aria-label="Who are you talking to?">
        {([['driver', 'Ask the driver', Truck], ['broker', 'Tell the broker', Handshake]] as const).map(([id, label, Icon]) => (
          <button key={id} type="button" aria-pressed={side === id} onClick={() => { setNews(null); setSide(id); }} className={`${bigButton} min-h-[52px] ${side === id ? 'bg-white shadow-sm dark:bg-slate-950' : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'}`}>
            <Icon className="h-5 w-5" aria-hidden="true" /> {label}
            {id === 'broker' && unheard && <span className="h-2.5 w-2.5 rounded-full bg-amber-500"><span className="sr-only">Has news</span></span>}
          </button>
        ))}
      </div>
      {side === 'driver'
        ? <TrackDriver load={load} yourName={yourName} busy={busy} driver={driver} step={step} onSave={onSave} onTellBroker={() => tell(null)} />
        : <UpdateBroker key={news ?? 'any'} load={load} yourName={yourName} busy={busy} start={news} onTold={onTold} />}
    </div>
  );
}

/** Counts down to 15 minutes before the pickup appointment: the time to call the broker. */
function NearPickup({ load, onTell }: { load: LoadRecord; onTell: () => void }) {
  const now = useNow();
  const pickup = load.call.stops.find((s) => s.type === 'pickup');
  const told = load.tasks['pre.near']?.status === 'completed';
  const callAt = pickup?.date && (pickup.startTime || pickup.endTime) ? zonedToUtc(pickup.date, pickup.startTime || pickup.endTime, pickup.timeZone) - 15 * 60_000 : null;
  const left = callAt !== null && now ? Math.round((callAt - now) / 60_000) : null;
  const due = left !== null && left <= 0;
  return (
    <section className={`flex flex-wrap items-center gap-4 rounded-xl border-2 p-4 ${told ? 'border-emerald-400 dark:border-emerald-800' : due ? 'border-red-500' : 'border-amber-400 dark:border-amber-700'}`}>
      <Clock className={`h-9 w-9 shrink-0 ${told ? 'text-emerald-700 dark:text-emerald-400' : due ? 'text-red-600' : 'text-amber-600'}`} aria-hidden="true" />
      <div className="min-w-[200px] flex-1">
        <p className="font-bold">{told ? 'Broker knows the truck is close' : '15 minutes before pickup: tell the broker'}</p>
        {!told && <p className="text-sm">{callAt === null ? 'Add the pickup time to see when.' : `${new Date(callAt).toLocaleString('en-US', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: pickup?.timeZone || 'UTC' })} pickup time${left === null ? '' : due ? `, ${durationText(-left)} ago` : `, in ${durationText(left)}`}`}</p>}
      </div>
      {!told && <button type="button" onClick={onTell} className={`${bigButton} bg-blue-600 text-white hover:bg-blue-700`}><Handshake className="h-4 w-4" aria-hidden="true" /> Tell the broker</button>}
    </section>
  );
}

interface PanelProps {
  load: LoadRecord;
  yourName: string;
  busy: boolean;
}

function TrackDriver({
  load, yourName, busy, driver, step, onSave, onTellBroker,
}: PanelProps & {
  driver: { name: string; phone: string } | null;
  /** Only the buttons of this part of the trip are shown first. */
  step: TripStep;
  onSave: (tracking: TrackingLog, reason: string, status?: TrackingStatus) => void;
  onTellBroker: () => void;
}) {
  const now = useNow();
  const log = load.tracking ?? emptyTracking();
  const [source, setSource] = useState<UpdateSource>('driver_call');
  const [place, setPlace] = useState('');
  const [eta, setEta] = useState('');
  const [when, setWhen] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const last = lastUpdate(load);
  const at = reached(load);
  const [all, setAll] = useState(false);
  const mine = TRACKING_STATUSES.filter((s) => all || (TRIP_STATUSES[step] as readonly string[]).includes(s.id));
  const off = busy || !yourName.trim();

  const record = (status: TrackingStatus) => {
    const def = TRACKING_STATUSES.find((s) => s.id === status);
    const stopIndex = def?.stopType ? currentStopIndex(load.call, log, def.stopType) : null;
    const stop = stopIndex !== null ? load.call.stops[stopIndex] : null;
    const location = place.trim() || (stop ? [stop.facilityName, stop.city, stop.state].filter((x) => x.trim()).join(', ') : '');
    if (!location) return setError('Type where the driver is.');
    setError(null);
    const update: TrackingUpdate = {
      id: crypto.randomUUID(), at: when ? new Date(when).toISOString() : new Date().toISOString(), recordedAt: new Date().toISOString(), by: yourName.trim(),
      status, stopIndex, source, location, eta: eta.trim(), note: note.trim(), brokerUpdated: false,
    };
    onSave(addUpdate(log, update), `${STATUS_LABELS[status]} (${SOURCE_LABELS[source]}, ${location})`, status === 'check_call' ? undefined : status);
    setPlace('');
    setEta('');
    setWhen('');
    setNote('');
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="grid gap-5 rounded-xl border border-slate-200 bg-white p-5 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col gap-4">
          <RoadLine load={load} />
          <LastPlace update={last} now={now} />
        </div>
        <div className="flex flex-col gap-2">
          <CheckCallRing load={load} now={now} />
          <label className="flex items-center gap-2 text-sm">
            Call every
            <select value={log.checkCallHours} disabled={off} onChange={(e) => onSave({ ...log, checkCallHours: Number(e.target.value) }, `Check calls every ${e.target.value} h`)} className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 dark:border-slate-700 dark:bg-slate-950">
              {[1, 2, 3, 4, 6, 8].map((h) => <option key={h} value={h}>{h} h</option>)}
            </select>
          </label>
        </div>
      </div>

      {last && !last.brokerUpdated && (
        <button type="button" onClick={onTellBroker} className="flex min-h-[52px] items-center gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 text-left font-semibold text-amber-900 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
          <Handshake className="h-5 w-5 shrink-0" aria-hidden="true" /> Broker does not know this yet. Tell the broker
        </button>
      )}

      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <h3 className="mb-3 font-bold">Where is the truck?</h3>
        <div className="mb-4 flex flex-wrap items-center gap-2" role="group" aria-label="How you track the driver">
          {WAYS.map((w) => (
            <button key={w.source} type="button" aria-pressed={source === w.source} onClick={() => setSource(w.source)} className={`${bigButton} ${source === w.source ? 'bg-blue-600 text-white' : 'border border-slate-300 bg-white hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:hover:bg-slate-800'}`}>
              <w.icon className="h-4 w-4" aria-hidden="true" /> {w.label}
            </button>
          ))}
        </div>

        {source === 'eld_app' ? (
          <p className="mb-4 text-sm">Open the broker’s tracking app or the carrier’s ELD page, then type the place here. This app has no live GPS.</p>
        ) : (
          <ul className="mb-4 grid grid-cols-2 gap-2 xl:grid-cols-4">
            {QUESTIONS.map(([Icon, q]) => (
              <li key={q} className="flex items-center gap-2 rounded-lg bg-slate-50 p-3 text-sm font-medium dark:bg-slate-800/60">
                <Icon className="h-5 w-5 shrink-0 text-blue-600 dark:text-blue-400" aria-hidden="true" /> {q}
              </li>
            ))}
          </ul>
        )}
        <div className="mb-5 flex flex-wrap gap-2">
          {source === 'driver_call' && (driver?.phone ? (
            <a href={`tel:${driver.phone}`} className={`${bigButton} bg-emerald-700 text-white hover:bg-emerald-800`}><Phone className="h-4 w-4" aria-hidden="true" /> Call {driver.name}</a>
          ) : (
            <p className="text-sm text-slate-500">{driver ? `No phone number saved for ${driver.name}.` : 'No driver picked yet.'}</p>
          ))}
          {source === 'driver_text' && <CopyButton text={TEXT_TO_DRIVER} label="Copy the questions" />}
        </div>

        <div className="grid gap-3 sm:grid-cols-[2fr_1fr_auto] sm:items-end">
          <label className="text-sm font-medium"><span className="mb-1 block">Where is the driver?</span><input value={place} onChange={(e) => setPlace(e.target.value)} placeholder="I-40 near Amarillo, TX" className={field} /></label>
          <label className="text-sm font-medium"><span className="mb-1 block">ETA</span><input value={eta} onChange={(e) => setEta(e.target.value)} placeholder="3:30 PM local" className={field} /></label>
          <button type="button" disabled={off} onClick={() => record('check_call')} className={`${bigButton} bg-blue-600 text-white hover:bg-blue-700`}><Check className="h-4 w-4" aria-hidden="true" /> Save position</button>
        </div>
        {error && <p role="alert" className="mt-2 text-sm font-medium text-red-700 dark:text-red-400">{error}</p>}
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <h3 className="mb-3 font-bold">What just happened?</h3>
        <div className={`grid grid-cols-2 gap-2 ${all ? 'sm:grid-cols-3' : ''}`}>
          {mine.map((s) => {
            const i = TRACKING_STATUSES.indexOf(s);
            const Icon = STATUS_ICONS[s.id];
            const done = hasStatus(load, s.id);
            return (
              <button
                key={s.id}
                type="button"
                disabled={off}
                onClick={() => record(s.id)}
                className={`relative flex min-h-[84px] flex-col items-center justify-center gap-2 rounded-xl border-2 p-2 text-sm font-semibold disabled:opacity-60 ${done ? 'border-emerald-500 bg-emerald-50 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300' : i === at ? 'border-blue-600 text-blue-700 hover:bg-blue-50 dark:text-blue-300 dark:hover:bg-blue-950/40' : 'border-slate-200 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800'}`}
              >
                {done && <Check className="absolute right-1.5 top-1.5 h-4 w-4" aria-label="Done" />}
                <Icon className="h-6 w-6" aria-hidden="true" /> {s.label}
              </button>
            );
          })}
        </div>
        <button type="button" onClick={() => setAll(!all)} className="mt-2 min-h-[44px] text-sm font-semibold text-blue-700 hover:underline dark:text-blue-300">{all ? 'Show fewer' : 'Show all moments'}</button>
        <MoreDetailsAccordion title="Another time, or a note">
          <div className="grid gap-3 text-sm sm:grid-cols-2">
            <label><span className="mb-1 block font-medium">When it happened</span><input type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} className={field} /></label>
            <label><span className="mb-1 block font-medium">Note</span><input value={note} onChange={(e) => setNote(e.target.value)} className={field} /></label>
          </div>
        </MoreDetailsAccordion>
        <MoreDetailsAccordion title="Arrival and departure times"><div className="text-sm"><StopTimesTable load={load} log={log} now={now} onSave={onSave} /></div></MoreDetailsAccordion>
        {log.updates.length > 0 && <MoreDetailsAccordion title={`All updates (${log.updates.length})`}><UpdateList log={log} busy={off} onSave={onSave} /></MoreDetailsAccordion>}
      </section>
    </div>
  );
}

function UpdateList({ log, busy, onSave }: { log: TrackingLog; busy: boolean; onSave: (t: TrackingLog, reason: string) => void }) {
  return (
    <ol className="flex flex-col divide-y divide-slate-100 text-sm dark:divide-slate-800">
      {[...log.updates].reverse().map((u) => {
        const Icon = u.status === 'check_call' ? Phone : STATUS_ICONS[u.status];
        return (
          <li key={u.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5">
            <Icon className="h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
            <span className="font-semibold">{STATUS_LABELS[u.status]}</span>
            <span className="text-slate-600 dark:text-slate-300">{[u.location, u.eta && `ETA ${u.eta}`, u.note].filter(Boolean).join(' · ')}</span>
            <span className="text-slate-500 dark:text-slate-400">{clock(u.at)} · {SOURCE_LABELS[u.source]} · {u.by}</span>
            <button
              type="button"
              disabled={busy}
              aria-pressed={u.brokerUpdated}
              onClick={() => onSave({ ...log, updates: log.updates.map((x) => (x.id === u.id ? { ...x, brokerUpdated: !u.brokerUpdated } : x)) }, u.brokerUpdated ? 'Broker not told after all' : 'Broker told about a tracking update')}
              className={`ml-auto inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-2 font-semibold disabled:opacity-50 ${u.brokerUpdated ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-800 underline dark:text-amber-300'}`}
            >
              {u.brokerUpdated ? <><Check className="h-4 w-4" aria-hidden="true" /> Broker told</> : 'Mark broker told'}
            </button>
          </li>
        );
      })}
    </ol>
  );
}

function UpdateBroker({
  load, yourName, busy, start = null, onTold,
}: PanelProps & {
  /** News to begin with. null = what fits the last report. */
  start?: BrokerNews | null;
  /** Saves the update as told to the broker, logs the words, and ticks the matching task. */
  onTold: (tracking: TrackingLog, news: BrokerNews, text: string) => void;
}) {
  const now = useNow();
  const log = load.tracking ?? emptyTracking();
  const last = lastUpdate(load);
  const [picked, setPicked] = useState<BrokerNews | null>(start);
  const [place, setPlace] = useState<string | null>(null);
  const [eta, setEta] = useState<string | null>(null);
  const [typed, setTyped] = useState<string | null>(null);
  const news = picked ?? newsFor(load);
  const where = place ?? last?.location ?? '';
  const time = eta ?? last?.eta ?? '';
  const text = typed ?? brokerUpdateText(news, load, { location: where, eta: time });
  const holes = /\[[^\]]+\]/.test(text);
  const b = load.call.broker;
  const off = busy || !yourName.trim();

  const told = () => {
    const changed = !last || where.trim() !== last.location || time.trim() !== last.eta;
    const at = new Date().toISOString();
    const tracking: TrackingLog = changed && where.trim()
      ? addUpdate(log, { id: crypto.randomUUID(), at, recordedAt: at, by: yourName.trim(), status: 'check_call', stopIndex: null, source: 'dispatcher', location: where.trim(), eta: time.trim(), note: '', brokerUpdated: true })
      : { ...log, updates: log.updates.map((u) => (u.id === last?.id ? { ...u, brokerUpdated: true } : u)) };
    onTold(tracking, news, text);
    setPicked(null);
    setPlace(null);
    setEta(null);
    setTyped(null);
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <RoadLine load={load} />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <LastPlace update={last} now={now} />
          {last && (
            <span className={`inline-flex items-center gap-1.5 text-sm font-semibold ${last.brokerUpdated ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-800 dark:text-amber-300'}`}>
              {last.brokerUpdated ? <Check className="h-4 w-4" aria-hidden="true" /> : <Clock className="h-4 w-4" aria-hidden="true" />} {last.brokerUpdated ? 'Broker knows' : 'Broker does not know yet'}
            </span>
          )}
        </div>
      </div>

      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <h3 className="mb-3 font-bold">What do you tell {b.contactName.trim() || 'the broker'}?</h3>
        <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="News">
          {BROKER_NEWS.map((n) => (
            <button key={n.id} type="button" aria-pressed={news === n.id} onClick={() => { setPicked(n.id); setTyped(null); }} className={`${bigButton} ${news === n.id ? 'bg-blue-600 text-white' : 'border border-slate-300 bg-white hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:hover:bg-slate-800'}`}>{n.label}</button>
          ))}
        </div>
        <div className="mb-4 grid gap-3 sm:grid-cols-2">
          <label className="text-sm font-medium"><span className="mb-1 block">Truck is near</span><input value={where} onChange={(e) => { setPlace(e.target.value); setTyped(null); }} placeholder="Amarillo, TX" className={field} /></label>
          <label className="text-sm font-medium"><span className="mb-1 block">{news === 'arrived' || news === 'delivered' ? 'Time' : `ETA at ${beforeLoading(load) ? 'pickup' : 'delivery'}`}</span><input value={time} onChange={(e) => { setEta(e.target.value); setTyped(null); }} placeholder="3:30 PM local" className={field} /></label>
        </div>
        <label className="text-sm font-medium">
          <span className="mb-1 block">Say or send this</span>
          <textarea rows={3} value={text} onChange={(e) => setTyped(e.target.value)} className={`${field} text-base leading-relaxed`} />
        </label>
        {holes && <p className="mt-1 text-sm text-amber-800 dark:text-amber-300">Fill in the [brackets] first.</p>}
        <div className="mt-4 flex flex-wrap gap-2">
          {b.phone.trim() && <a href={`tel:${b.phone}`} className={outline}><Phone className="h-4 w-4" aria-hidden="true" /> Call</a>}
          {b.email.trim() && <a href={`mailto:${b.email}?subject=${encodeURIComponent(`Load ${load.brokerLoadNumber}`)}&body=${encodeURIComponent(text)}`} className={outline}><Mail className="h-4 w-4" aria-hidden="true" /> Email</a>}
          <CopyButton text={text} />
          <button type="button" disabled={off || holes} onClick={told} className={`${bigButton} bg-emerald-700 text-white hover:bg-emerald-800`}><Check className="h-4 w-4" aria-hidden="true" /> I told the broker</button>
        </div>
      </section>
    </div>
  );
}

/** Ready texts for the driver, closed until needed. */
export function DriverTexts({ load, sheet }: { load: LoadRecord; sheet: DriverSheet }) {
  const last = lastUpdate(load);
  const messages: ReadyMessage[] = buildMessages(load, sheet, { location: last?.location ?? '', eta: last?.eta ?? '' }).filter((m) => m.to === 'Driver');
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
      <h3 className="mb-1 font-bold">Texts for the driver</h3>
      {messages.map((m) => (
        <MoreDetailsAccordion key={m.id} title={m.title}>
          <pre className="mb-3 whitespace-pre-wrap font-sans text-sm">{m.text}</pre>
          <CopyButton text={m.text} />
        </MoreDetailsAccordion>
      ))}
    </section>
  );
}
