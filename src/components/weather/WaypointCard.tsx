'use client';

import { useState } from 'react';
import { ChevronDown, ChevronRight, Mountain, Siren } from 'lucide-react';
import type { WaypointView, WeatherAt } from '@/lib/weather/analyze';
import { PROVIDER_NAMES, type ProviderReport, type WeatherProvider, type WxHour } from '@/types/weather';
import { LEVEL_STYLE, WeatherIcon } from './WeatherIcon';

export const timeAt = (ms: number, timeZone: string | null, withDay = true) =>
  new Date(ms).toLocaleString('en-US', {
    ...(withDay ? { weekday: 'short', month: 'short', day: 'numeric' } : {}),
    hour: 'numeric',
    minute: '2-digit',
    timeZone: timeZone ?? undefined,
    timeZoneName: 'short',
  });

const KIND_TEXT: Record<WeatherAt['kind'], string> = { current: 'Current conditions', hourly: 'Hourly forecast for that hour', daily: 'Daily forecast for that day' };

function Metric({ label, value, warn }: { label: string; value: string; warn?: boolean }) {
  return (
    <div className="flex flex-col">
      <dt className="text-[11px] text-slate-500 dark:text-slate-400">{label}</dt>
      <dd className={`text-sm font-semibold tabular-nums ${warn ? 'text-red-700 dark:text-red-300' : ''}`}>{value}</dd>
    </div>
  );
}

const show = (v: number | null, unit: string) => (v === null ? '—' : `${v}${unit}`);

function ProviderColumn({ provider, report, at, timeZone }: { provider: WeatherProvider; report: ProviderReport; at: WeatherAt | null; timeZone: string | null }) {
  const name = PROVIDER_NAMES[provider];
  if (!at) {
    return (
      <div className="rounded-lg border border-dashed border-slate-300 p-3 text-sm dark:border-slate-700">
        <p className="font-semibold">{name}</p>
        <p className="mt-1 text-slate-500 dark:text-slate-400">
          {report.ok ? 'No data for that time: it is further ahead than this provider forecasts.' : `Not available: ${report.error ?? 'request failed'}`}
        </p>
      </div>
    );
  }
  const h = at.hour;
  const d = at.day;
  return (
    <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-sm font-semibold">{name}</p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">{KIND_TEXT[at.kind]}</p>
        </div>
        <WeatherIcon icon={h?.icon ?? d?.icon ?? 'cloud'} size={44} />
      </div>
      <p className="mt-1 text-sm">{h?.text ?? d?.text}</p>
      {h && (
        <dl className="mt-2 grid grid-cols-3 gap-x-3 gap-y-2">
          <Metric label="Temp" value={show(h.tempF, '°F')} warn={h.tempF !== null && h.tempF <= 10} />
          <Metric label="Wind / gust" value={`${show(h.windMph, '')} / ${show(h.gustMph, ' mph')}`} warn={(h.gustMph ?? 0) >= 40} />
          <Metric label="Visibility" value={show(h.visibilityMi, ' mi')} warn={h.visibilityMi !== null && h.visibilityMi < 1} />
          <Metric label="Rain/snow chance" value={show(h.precipChance, '%')} />
          <Metric label="Snow (hour)" value={show(h.snowIn, ' in')} warn={(h.snowIn ?? 0) >= 1} />
          <Metric label="Ice (hour)" value={show(h.iceIn, ' in')} warn={(h.iceIn ?? 0) > 0} />
        </dl>
      )}
      {d && (
        <dl className="mt-2 grid grid-cols-3 gap-x-3 gap-y-2">
          <Metric label="Low / high" value={`${show(d.minF, '')} / ${show(d.maxF, '°F')}`} warn={d.minF !== null && d.minF <= 10} />
          <Metric label="Max wind / gust" value={`${show(d.windMaxMph, '')} / ${show(d.gustMaxMph, ' mph')}`} />
          <Metric label="Rain/snow chance" value={show(d.precipChance, '%')} />
          <Metric label="Snow (day)" value={show(d.snowIn, ' in')} warn={(d.snowIn ?? 0) >= 4} />
          <Metric label="Ice (day)" value={show(d.iceIn, ' in')} warn={(d.iceIn ?? 0) > 0} />
          <Metric label="Lowest visibility" value={show(d.visibilityMinMi, ' mi')} />
        </dl>
      )}
      <p className="mt-2 text-[11px] text-slate-400">{report.fetchedAt ? `Updated ${timeAt(Date.parse(report.fetchedAt), timeZone)}` : ''}</p>
    </div>
  );
}

function Toggle({ label, children }: { label: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="flex min-h-[36px] items-center gap-1 text-xs font-semibold text-blue-700 hover:underline dark:text-blue-300">
        {open ? <ChevronDown className="h-4 w-4" aria-hidden="true" /> : <ChevronRight className="h-4 w-4" aria-hidden="true" />}
        {label}
      </button>
      {open && <div className="mt-1">{children}</div>}
    </div>
  );
}

function HourStrip({ hours, timeZone }: { hours: WxHour[]; timeZone: string | null }) {
  if (!hours.length) return <p className="text-xs text-slate-500">No hourly forecast for those hours.</p>;
  return (
    <ol className="flex gap-1 overflow-x-auto pb-1">
      {hours.map((h) => (
        <li key={h.at} className="flex min-w-[64px] flex-col items-center rounded-md bg-slate-50 px-1.5 py-1 text-center dark:bg-slate-800/60">
          <span className="text-[10px] text-slate-500">{new Date(h.at).toLocaleTimeString('en-US', { hour: 'numeric', timeZone: timeZone ?? undefined })}</span>
          <WeatherIcon icon={h.icon} size={26} />
          <span className="text-xs font-semibold tabular-nums">{show(h.tempF, '°')}</span>
          <span className="text-[10px] tabular-nums text-slate-500">{show(h.gustMph ?? h.windMph, ' mph')}</span>
        </li>
      ))}
    </ol>
  );
}

/** One place on the route: both providers side by side, the warnings, and where they disagree. */
export function WaypointCard({ view, label, appointmentAt, index }: { view: WaypointView; label: string; appointmentAt: number | null; index: number }) {
  const w = view.point.waypoint;
  const style = LEVEL_STYLE[view.level];
  const around = (r: ProviderReport) => {
    if (view.eta === null) return r.hourly.slice(0, 8);
    const from = view.eta - 2 * 3_600_000;
    return r.hourly.filter((h) => Date.parse(h.at) >= from).slice(0, 8);
  };
  const late = appointmentAt !== null && view.eta !== null && view.eta - appointmentAt > 15 * 60_000;

  return (
    <article className={`rounded-xl border p-4 ${style.soft}`} aria-labelledby={`wp-${index}`}>
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 id={`wp-${index}`} className="text-base font-bold">
            <span className={`mr-2 inline-flex h-6 w-6 items-center justify-center rounded-full text-xs text-white ${style.dot}`}>{index + 1}</span>
            {label}
          </h3>
          <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-300">
            {w.name}
            {w.elevationFt !== null && w.elevationFt >= 4000 && (
              <span className="ml-2 inline-flex items-center gap-1 text-xs text-slate-500"><Mountain className="h-3.5 w-3.5" aria-hidden="true" />{Math.round(w.elevationFt).toLocaleString('en-US')} ft</span>
            )}
          </p>
        </div>
        <div className="text-right">
          <p className={`text-sm font-bold ${style.text}`}>{style.word}</p>
          <p className="text-sm tabular-nums">{view.eta !== null ? timeAt(view.eta, w.timeZone) : 'Time unknown'}</p>
          {appointmentAt !== null && (
            <p className={`text-xs ${late ? 'font-semibold text-red-700 dark:text-red-300' : 'text-slate-500'}`}>
              Appointment {timeAt(appointmentAt, w.timeZone)}{late ? ' — estimate is later' : ''}
            </p>
          )}
        </div>
      </header>

      {view.risks.length > 0 && (
        <ul className="mt-3 flex flex-col gap-1.5">
          {view.risks.map((r) => (
            <li key={`${r.kind}-${r.label}`} className="flex gap-2 rounded-lg bg-white/70 px-2.5 py-1.5 text-sm dark:bg-slate-900/60">
              <span className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${LEVEL_STYLE[r.level].dot}`} aria-hidden="true" />
              <span>
                <span className="font-semibold">{r.label}</span>
                <span className="text-slate-600 dark:text-slate-300">: {r.why}</span>
                <span className="ml-1 text-[11px] text-slate-500">({r.source})</span>
              </span>
            </li>
          ))}
        </ul>
      )}

      <div className="mt-3 grid grid-cols-1 gap-2 md:grid-cols-2">
        <ProviderColumn provider="xweather" report={view.point.xweather} at={view.at.xweather} timeZone={w.timeZone} />
        <ProviderColumn provider="tomorrow" report={view.point.tomorrow} at={view.at.tomorrow} timeZone={w.timeZone} />
      </div>

      {view.differences.length > 0 && (
        <div className="mt-3 rounded-lg border border-violet-200 bg-violet-50 p-2.5 text-sm dark:border-violet-900 dark:bg-violet-950/40">
          <p className="font-semibold text-violet-900 dark:text-violet-200">The providers disagree here: plan for the worse one</p>
          <table className="mt-1 w-full text-left text-xs">
            <thead>
              <tr className="text-slate-500"><th className="font-medium">What</th><th className="font-medium">Xweather</th><th className="font-medium">Tomorrow.io</th></tr>
            </thead>
            <tbody>
              {view.differences.map((d) => (
                <tr key={d.label}><td className="py-0.5 pr-2">{d.label}</td><td className="pr-2 font-semibold">{d.xweather}</td><td className="font-semibold">{d.tomorrow}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="mt-2 flex flex-col gap-1">
        {view.alerts.length > 0 && (
          <Toggle label={`Official alerts (${view.alerts.length})`}>
            <ul className="flex flex-col gap-2">
              {view.alerts.map((a) => (
                <li key={`${a.title}-${a.starts}`} className="rounded-lg bg-white/70 p-2 text-sm dark:bg-slate-900/60">
                  <p className="flex items-center gap-1.5 font-semibold"><Siren className="h-4 w-4 text-red-600" aria-hidden="true" />{a.title}</p>
                  <p className="text-xs text-slate-500">
                    {a.starts ? `From ${timeAt(Date.parse(a.starts), w.timeZone)}` : 'In force now'}
                    {a.ends ? ` until ${timeAt(Date.parse(a.ends), w.timeZone)}` : ''} · via Xweather
                  </p>
                  {a.text && <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">{a.text}</p>}
                </li>
              ))}
            </ul>
          </Toggle>
        )}
        <Toggle label="Hours around arrival">
          <div className="flex flex-col gap-2">
            <p className="text-xs font-semibold">Xweather</p>
            <HourStrip hours={around(view.point.xweather)} timeZone={w.timeZone} />
            <p className="text-xs font-semibold">Tomorrow.io</p>
            <HourStrip hours={around(view.point.tomorrow)} timeZone={w.timeZone} />
          </div>
        </Toggle>
        <Toggle label="5-day outlook">
          <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
            {(['xweather', 'tomorrow'] as const).map((p) => (
              <div key={p}>
                <p className="text-xs font-semibold">{PROVIDER_NAMES[p]}</p>
                {view.point[p].daily.length ? (
                  <ol className="mt-1 flex flex-col gap-1">
                    {view.point[p].daily.slice(0, 6).map((d) => (
                      <li key={d.date} className="flex items-center gap-2 text-xs">
                        <span className="w-16 text-slate-500">{new Date(`${d.date}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' })}</span>
                        <WeatherIcon icon={d.icon} size={22} />
                        <span className="flex-1 truncate">{d.text}</span>
                        <span className="tabular-nums">{show(d.minF, '')}/{show(d.maxF, '°')}</span>
                        {(d.snowIn ?? 0) > 0 && <span className="tabular-nums text-sky-700 dark:text-sky-300">{d.snowIn}″ snow</span>}
                      </li>
                    ))}
                  </ol>
                ) : (
                  <p className="text-xs text-slate-500">{view.point[p].ok ? 'No daily forecast.' : view.point[p].error}</p>
                )}
              </div>
            ))}
          </div>
        </Toggle>
      </div>
    </article>
  );
}
