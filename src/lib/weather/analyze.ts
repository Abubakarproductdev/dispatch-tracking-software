/**
 * Reads the weather at each waypoint for the time the truck is there, and turns it into warnings,
 * provider differences and plain advice. Pure: no network.
 *
 * Every level here is a PLANNING estimate made by this app from forecasts. It is not a road report:
 * weather never proves that a road is open, closed or safe. The driver decides whether it is safe to drive.
 */
import { PROVIDER_NAMES, type PointWeather, type ProviderReport, type WeatherProvider, type WxAlert, type WxDay, type WxHour } from '@/types/weather';

export type Level = 'red' | 'amber' | 'green';

export type RiskKind = 'ice' | 'snow' | 'black_ice' | 'wind' | 'crosswind' | 'visibility' | 'cold' | 'storm' | 'rain' | 'mountain' | 'alert' | 'road_index';

export interface Risk {
  level: Exclude<Level, 'green'>;
  kind: RiskKind;
  label: string;
  why: string;
  /** Who said it: a provider, both, or this app's estimate. */
  source: string;
}

/** This app's planning limits. Not legal limits, and not a promise that conditions below them are safe. */
export const LIMITS = {
  windAmber: 30,
  windRed: 40,
  gustAmber: 40,
  gustRed: 50,
  crosswindAmber: 25,
  crosswindRed: 35,
  visibilityAmber: 1,
  visibilityRed: 0.25,
  coldAmber: 10,
  coldRed: -10,
  freezing: 34,
  wetChance: 40,
  snowHourRed: 1,
  snowDayRed: 4,
  mountainFt: 4000,
} as const;

// ---------------------------------------------------------------------------
// Geometry
// ---------------------------------------------------------------------------

const RAD = Math.PI / 180;

export function milesBetween(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const x = Math.sin(((b.lat - a.lat) * RAD) / 2) ** 2 + Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.sin(((b.lon - a.lon) * RAD) / 2) ** 2;
  return 2 * 3958.8 * Math.asin(Math.min(1, Math.sqrt(x)));
}

/** Compass direction from a to b, 0 = north, 90 = east. */
export function bearing(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const y = Math.sin((b.lon - a.lon) * RAD) * Math.cos(b.lat * RAD);
  const x = Math.cos(a.lat * RAD) * Math.sin(b.lat * RAD) - Math.sin(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.cos((b.lon - a.lon) * RAD);
  return (Math.atan2(y, x) / RAD + 360) % 360;
}

/**
 * The part of the wind that blows across the truck, for a truck heading `headingDeg` with wind FROM `windFromDeg`.
 * Uses the straight line between waypoints, not the real road, so it is a rough estimate.
 */
export function crosswind(headingDeg: number, windFromDeg: number, windMph: number): number {
  return Math.round(Math.abs(Math.sin((windFromDeg - headingDeg) * RAD)) * windMph);
}

// ---------------------------------------------------------------------------
// The weather at a time
// ---------------------------------------------------------------------------

export interface WeatherAt {
  kind: 'current' | 'hourly' | 'daily';
  hour: WxHour | null;
  day: WxDay | null;
}

const HOUR = 3_600_000;

/** Local date (YYYY-MM-DD) of a moment at a place. */
export const localDate = (ms: number, timeZone: string | null) => new Date(ms).toLocaleDateString('en-CA', { timeZone: timeZone ?? undefined });

/**
 * What this provider expects at `ms`: current weather for the next hour, then the hourly forecast,
 * then the daily forecast for that local date. null = too far ahead, or no data.
 */
export function weatherAt(report: ProviderReport, ms: number, timeZone: string | null, now = Date.now()): WeatherAt | null {
  if (!report.ok) return null;
  if (ms <= now + HOUR && report.now) return { kind: 'current', hour: report.now, day: null };
  const hour = report.hourly.find((h) => Date.parse(h.at) <= ms && Date.parse(h.at) + HOUR > ms);
  if (hour) return { kind: 'hourly', hour, day: null };
  const day = report.daily.find((d) => d.date === localDate(ms, timeZone));
  if (day) return { kind: 'daily', hour: null, day };
  return null;
}

/** Alerts that cover the time the truck is there. Unknown start or end counts as covering. */
export function alertsAt(alerts: WxAlert[] | null, ms: number): WxAlert[] {
  return (alerts ?? []).filter((a) => (a.starts ? Date.parse(a.starts) <= ms + HOUR : true) && (a.ends ? Date.parse(a.ends) >= ms : true));
}

export const isWinterMonth = (ms: number, timeZone: string | null = null) => {
  const month = Number(new Date(ms).toLocaleDateString('en-US', { month: 'numeric', timeZone: timeZone ?? undefined }));
  return month === 12 || month === 1 || month === 2;
};

const frozen = (p: WxHour['precip']) => p === 'snow' || p === 'mix' || p === 'sleet' || p === 'freezing_rain' || p === 'freezing_drizzle';
const iceType = (p: WxHour['precip']) => p === 'sleet' || p === 'freezing_rain' || p === 'freezing_drizzle';

/** Risks from one provider's weather at one time. */
export function risksFrom(w: WeatherAt, source: string, opts: { elevationFt: number | null; headingDeg: number | null }): Risk[] {
  const out: Risk[] = [];
  const add = (level: Risk['level'], kind: RiskKind, label: string, why: string) => out.push({ level, kind, label, why, source });

  if (w.hour) {
    const h = w.hour;
    const temp = h.tempF;
    if (iceType(h.precip) || (h.iceIn ?? 0) > 0) add('red', 'ice', 'Ice possible', `${h.text}${h.iceIn ? `, ${h.iceIn} in of ice` : ''}`);
    if (h.precip === 'snow' || h.precip === 'mix' || (h.snowIn ?? 0) > 0) {
      const heavy = h.heavy || (h.snowIn ?? 0) >= LIMITS.snowHourRed;
      add(heavy ? 'red' : 'amber', 'snow', heavy ? 'Heavy snow' : 'Snow', `${h.text}${h.snowIn ? `, about ${h.snowIn} in this hour` : ''}`);
    }
    const wet = (h.precipChance ?? 0) >= LIMITS.wetChance || h.precip === 'rain' || h.precip === 'drizzle' || h.fog;
    if (!out.some((r) => r.kind === 'ice') && temp !== null && temp <= LIMITS.freezing && wet) {
      add('amber', 'black_ice', 'Possible black ice', `${temp} °F and wet. Estimated by this app, not seen on the road`);
    }
    if (h.precip === 'thunder' || h.precip === 'hail') add(h.heavy || h.precip === 'hail' ? 'red' : 'amber', 'storm', h.precip === 'hail' ? 'Hail' : 'Thunderstorms', h.text);
    else if (h.precip === 'rain' && h.heavy) add('amber', 'rain', 'Heavy rain', h.text);
    const wind = h.windMph ?? 0;
    const gust = h.gustMph ?? 0;
    if (wind >= LIMITS.windRed || gust >= LIMITS.gustRed) add('red', 'wind', 'Very strong wind', `${wind} mph, gusts ${gust || '?'} mph. Empty and light trailers can be blown over`);
    else if (wind >= LIMITS.windAmber || gust >= LIMITS.gustAmber) add('amber', 'wind', 'Strong wind', `${wind} mph, gusts ${gust || '?'} mph. Most risk for empty and high trailers`);
    if (opts.headingDeg !== null && h.windDirDeg !== null && (h.gustMph ?? h.windMph) !== null) {
      const cross = crosswind(opts.headingDeg, h.windDirDeg, Math.max(h.windMph ?? 0, h.gustMph ?? 0));
      if (cross >= LIMITS.crosswindRed) add('red', 'crosswind', 'Strong crosswind', `About ${cross} mph across the truck (estimate from the straight line between stops)`);
      else if (cross >= LIMITS.crosswindAmber) add('amber', 'crosswind', 'Crosswind', `About ${cross} mph across the truck (estimate from the straight line between stops)`);
    }
    if (h.visibilityMi !== null && h.visibilityMi < LIMITS.visibilityAmber) {
      add(h.visibilityMi < LIMITS.visibilityRed ? 'red' : 'amber', 'visibility', 'Low visibility', `${h.visibilityMi} mile${h.visibilityMi === 1 ? '' : 's'}${h.fog ? ' (fog)' : ''}`);
    } else if (h.fog) add('amber', 'visibility', 'Fog', h.text);
    if (temp !== null && temp <= LIMITS.coldAmber) add(temp <= LIMITS.coldRed ? 'red' : 'amber', 'cold', 'Extreme cold', `${temp} °F${h.feelsF !== null && h.feelsF < temp ? `, feels like ${h.feelsF} °F` : ''}. Fuel can gel and air lines can freeze`);
    if ((opts.elevationFt ?? 0) >= LIMITS.mountainFt && (frozen(h.precip) || (temp !== null && temp <= LIMITS.freezing))) {
      add('amber', 'mountain', 'Mountain weather', `About ${Math.round(opts.elevationFt ?? 0).toLocaleString('en-US')} ft up, ${temp ?? '?'} °F. Grades and passes can be icy even when the valleys are not`);
    }
  } else if (w.day) {
    const d = w.day;
    if (iceType(d.precip) || (d.iceIn ?? 0) > 0) add('red', 'ice', 'Ice possible that day', `${d.text}${d.iceIn ? `, ${d.iceIn} in of ice` : ''}`);
    if (d.precip === 'snow' || d.precip === 'mix' || (d.snowIn ?? 0) >= 0.5) {
      const heavy = (d.snowIn ?? 0) >= LIMITS.snowDayRed;
      add(heavy ? 'red' : 'amber', 'snow', heavy ? 'Heavy snow that day' : 'Snow that day', `${d.text}${d.snowIn ? `, about ${d.snowIn} in` : ''}`);
    }
    if ((d.windMaxMph ?? 0) >= LIMITS.windAmber || (d.gustMaxMph ?? 0) >= LIMITS.gustAmber) {
      const red = (d.windMaxMph ?? 0) >= LIMITS.windRed || (d.gustMaxMph ?? 0) >= LIMITS.gustRed;
      add(red ? 'red' : 'amber', 'wind', 'Strong wind that day', `Up to ${d.windMaxMph ?? '?'} mph, gusts ${d.gustMaxMph ?? '?'} mph`);
    }
    if (d.minF !== null && d.minF <= LIMITS.coldAmber) add(d.minF <= LIMITS.coldRed ? 'red' : 'amber', 'cold', 'Extreme cold that day', `Low of ${d.minF} °F`);
    if (d.precip === 'thunder') add('amber', 'storm', 'Thunderstorms that day', d.text);
    if (d.visibilityMinMi !== null && d.visibilityMinMi < LIMITS.visibilityAmber) add('amber', 'visibility', 'Low visibility that day', `Down to ${d.visibilityMinMi} mi`);
    if ((opts.elevationFt ?? 0) >= LIMITS.mountainFt && (frozen(d.precip) || (d.minF !== null && d.minF <= LIMITS.freezing))) {
      add('amber', 'mountain', 'Mountain weather', `About ${Math.round(opts.elevationFt ?? 0).toLocaleString('en-US')} ft up, low of ${d.minF ?? '?'} °F`);
    }
  }
  return out;
}

export function alertRisks(alerts: WxAlert[]): Risk[] {
  return alerts
    .filter((a) => a.level !== 'statement')
    .map((a) => ({ level: a.level === 'warning' ? 'red' : 'amber', kind: 'alert' as const, label: a.title, why: a.text.slice(0, 220) || 'Official alert in force at this time', source: 'Official alert via Xweather' }));
}

// ---------------------------------------------------------------------------
// Comparing the two providers
// ---------------------------------------------------------------------------

export interface Difference {
  label: string;
  xweather: string;
  tomorrow: string;
}

/** Where the providers disagree by enough to matter for driving. */
export function compare(x: WeatherAt | null, t: WeatherAt | null): Difference[] {
  const a = x?.hour;
  const b = t?.hour;
  if (!a || !b) return [];
  const out: Difference[] = [];
  const show = (v: number | null, unit: string) => (v === null ? 'not given' : `${v}${unit}`);
  if (a.tempF !== null && b.tempF !== null && Math.abs(a.tempF - b.tempF) >= 8) out.push({ label: 'Temperature', xweather: show(a.tempF, ' °F'), tomorrow: show(b.tempF, ' °F') });
  if (a.tempF !== null && b.tempF !== null && (a.tempF <= 32) !== (b.tempF <= 32) && Math.abs(a.tempF - b.tempF) < 8) out.push({ label: 'Above or below freezing', xweather: show(a.tempF, ' °F'), tomorrow: show(b.tempF, ' °F') });
  if (frozen(a.precip) !== frozen(b.precip) || iceType(a.precip) !== iceType(b.precip)) out.push({ label: 'Type of weather', xweather: a.text, tomorrow: b.text });
  if (a.windMph !== null && b.windMph !== null && Math.abs(a.windMph - b.windMph) >= 10) out.push({ label: 'Wind', xweather: show(a.windMph, ' mph'), tomorrow: show(b.windMph, ' mph') });
  if (a.gustMph !== null && b.gustMph !== null && Math.abs(a.gustMph - b.gustMph) >= 15) out.push({ label: 'Gusts', xweather: show(a.gustMph, ' mph'), tomorrow: show(b.gustMph, ' mph') });
  if (a.precipChance !== null && b.precipChance !== null && Math.abs(a.precipChance - b.precipChance) >= 30) out.push({ label: 'Chance of rain or snow', xweather: show(a.precipChance, '%'), tomorrow: show(b.precipChance, '%') });
  if (a.snowIn !== null && b.snowIn !== null && Math.abs(a.snowIn - b.snowIn) >= 1) out.push({ label: 'Snow this hour', xweather: show(a.snowIn, ' in'), tomorrow: show(b.snowIn, ' in') });
  if (a.visibilityMi !== null && b.visibilityMi !== null && Math.min(a.visibilityMi, b.visibilityMi) < 1 && Math.max(a.visibilityMi, b.visibilityMi) >= 3) out.push({ label: 'Visibility', xweather: show(a.visibilityMi, ' mi'), tomorrow: show(b.visibilityMi, ' mi') });
  return out;
}

// ---------------------------------------------------------------------------
// One waypoint, both providers
// ---------------------------------------------------------------------------

export interface WaypointView {
  point: PointWeather;
  /** When the truck is expected there (UTC ms), or null when unknown. */
  eta: number | null;
  at: Record<WeatherProvider, WeatherAt | null>;
  alerts: WxAlert[];
  /** Xweather road-weather index for that hour, when given. */
  roadIndex: 'GREEN' | 'YELLOW' | 'RED' | null;
  risks: Risk[];
  level: Level;
  differences: Difference[];
  /** Providers that gave nothing for this time. */
  missing: WeatherProvider[];
}

/** Same risk from both providers counts once, as "Xweather and Tomorrow.io"; the worse level wins. */
function mergeRisks(lists: Risk[][]): Risk[] {
  const byKind = new Map<string, Risk>();
  for (const r of lists.flat()) {
    const key = r.kind === 'alert' ? `alert:${r.label}` : r.kind;
    const seen = byKind.get(key);
    if (!seen) byKind.set(key, r);
    else {
      const worse = seen.level === 'red' || r.level !== 'red' ? seen : r;
      byKind.set(key, { ...worse, source: seen.source === r.source ? seen.source : `${seen.source} and ${r.source}` });
    }
  }
  return [...byKind.values()].sort((a, b) => (a.level === b.level ? 0 : a.level === 'red' ? -1 : 1));
}

export function viewWaypoint(point: PointWeather, eta: number | null, headingDeg: number | null, now = Date.now()): WaypointView {
  const tz = point.waypoint.timeZone;
  const when = eta ?? now;
  const at = { xweather: weatherAt(point.xweather, when, tz, now), tomorrow: weatherAt(point.tomorrow, when, tz, now) };
  const alerts = alertsAt(point.xweather.alerts, when);
  const road = point.xweather.road?.find((r) => Date.parse(r.at) <= when && Date.parse(r.at) + HOUR > when)?.summary ?? null;
  const opts = { elevationFt: point.waypoint.elevationFt, headingDeg };
  const lists: Risk[][] = [];
  for (const provider of ['xweather', 'tomorrow'] as const) {
    const w = at[provider];
    if (w) lists.push(risksFrom(w, PROVIDER_NAMES[provider], opts));
  }
  lists.push(alertRisks(alerts));
  if (road === 'RED' || road === 'YELLOW') {
    lists.push([{ level: road === 'RED' ? 'red' : 'amber', kind: 'road_index', label: `Road-weather index ${road}`, why: 'Xweather’s estimate of driving conditions from the weather. Not a report of the real road surface or closures', source: 'Xweather' }]);
  }
  const risks = mergeRisks(lists);
  return {
    point,
    eta,
    at,
    alerts,
    roadIndex: road,
    risks,
    level: risks.some((r) => r.level === 'red') ? 'red' : risks.length ? 'amber' : 'green',
    differences: compare(at.xweather, at.tomorrow),
    missing: (['xweather', 'tomorrow'] as const).filter((p) => !at[p]),
  };
}

export function viewRoute(points: PointWeather[], etas: (number | null)[], now = Date.now()): WaypointView[] {
  return points.map((p, i) => {
    const next = points[i + 1] ?? null;
    const prev = points[i - 1] ?? null;
    const a = next ? p.waypoint : prev?.waypoint;
    const b = next ? next.waypoint : p.waypoint;
    const heading = a && b && milesBetween(a, b) > 1 ? bearing(a, b) : null;
    return viewWaypoint(p, etas[i] ?? null, heading, now);
  });
}

// ---------------------------------------------------------------------------
// Advice
// ---------------------------------------------------------------------------

export const SAFETY_NOTE =
  'Weather data never proves a road is open or safe. It cannot see closures, crashes, traffic, truck restrictions or the real road surface. The driver decides when it is safe to drive: never ask a driver to keep going in dangerous weather or past legal hours.';

/** Short, practical steps for the risks found. Most important first. */
export function recommendations(views: WaypointView[], now = Date.now()): string[] {
  const kinds = new Set(views.flatMap((v) => v.risks.map((r) => r.kind)));
  const red = views.some((v) => v.level === 'red');
  const winter = views.some((v) => isWinterMonth(v.eta ?? now, v.point.waypoint.timeZone));
  const out: string[] = [];
  if (red) out.push('Talk to the driver and the carrier before dispatch. If the driver says it is not safe, the truck waits: tell the broker early and ask to move the appointment.');
  if (kinds.has('ice') || kinds.has('snow') || kinds.has('mountain')) {
    out.push('Check the chain-law and road-condition page of each state DOT on the way (their 511 site) before the driver leaves. This app cannot see chain requirements.');
    out.push('Make sure the driver has chains if the route crosses mountain passes, and knows how to put them on.');
  }
  if (kinds.has('ice') || kinds.has('snow') || kinds.has('black_ice') || kinds.has('visibility') || kinds.has('storm')) out.push('Plan extra travel time (an extra 25–50% in snow or ice) and tell the broker the realistic arrival time now.');
  if (kinds.has('ice') || kinds.has('snow') || kinds.has('wind') || kinds.has('storm')) out.push('Pick a safe place to stop and wait before the bad area (a truck stop, not the shoulder), and review an alternate route with the driver.');
  if (kinds.has('wind') || kinds.has('crosswind')) out.push('Strong wind: an empty or light trailer is most at risk. Ask the driver to slow down or wait it out.');
  if (kinds.has('cold')) out.push('Extreme cold: winter-blend fuel or anti-gel, keep tanks over half full, drain air tanks, and make sure the driver has warm clothes, food and water.');
  if (kinds.has('visibility')) out.push('Low visibility: slower speed and more distance between vehicles. Waiting for it to clear is fine.');
  if (kinds.has('alert')) out.push('Read the full official alert for the area before dispatch.');
  if (winter && !out.length) out.push('Winter months: weather changes fast. Check this route again on the morning the truck leaves.');
  if (views.some((v) => v.differences.length)) out.push('The two providers disagree in places: plan for the worse of the two.');
  return out;
}

// ---------------------------------------------------------------------------
// When the truck reaches each waypoint
// ---------------------------------------------------------------------------

/** Straight-line miles times this ≈ road miles, when the dispatcher did not type the miles. */
export const ROAD_FACTOR = 1.2;

export interface EtaInput {
  points: { lat: number; lon: number }[];
  /** When the truck leaves the first waypoint (UTC ms). */
  departAt: number;
  /** Average driving speed, mph. */
  mph: number;
  /** Miles of each leg as typed (leg i = point i to i+1). null = estimate from the straight line. */
  legMiles: (number | null)[];
  /** Minutes spent at each waypoint before leaving it (loading, unloading). */
  stopMinutes: number[];
  /** Times typed by hand for a waypoint (UTC ms). They win over the estimate and the clock carries on from them. */
  fixed: (number | null)[];
  /**
   * The hours-of-service planner, to add breaks and rests. Gets the driving minutes of a stretch, when it starts,
   * and the stop work on the way; returns the clock time for a driving minute.
   */
  planTrip?: (driveMinutes: number, departAt: number, work: { atDrive: number; minutes: number }[]) => (driveMinute: number) => number;
}

export interface EtaResult {
  etas: number[];
  legMiles: number[];
  /** true where the miles of the leg were estimated from the straight line. */
  estimatedLegs: boolean[];
  totalMiles: number;
}

export function estimateEtas(input: EtaInput): EtaResult {
  const { points, mph } = input;
  const legMiles: number[] = [];
  const estimatedLegs: boolean[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const typed = input.legMiles[i];
    if (typed !== null && typed !== undefined && typed > 0) {
      legMiles.push(typed);
      estimatedLegs.push(false);
    } else {
      legMiles.push(Math.round(milesBetween(points[i], points[i + 1]) * ROAD_FACTOR));
      estimatedLegs.push(true);
    }
  }
  const legMinutes = legMiles.map((m) => (mph > 0 ? (m / mph) * 60 : 0));
  const etas: number[] = new Array(points.length).fill(0);
  etas[0] = input.fixed[0] ?? input.departAt;
  // Plan stretch by stretch: a time typed by hand starts a new stretch from that time.
  let start = 0;
  while (start < points.length - 1) {
    let end = start + 1;
    while (end < points.length - 1 && input.fixed[end] == null) end++;
    const cum: number[] = [0];
    for (let j = start; j < end; j++) cum.push(cum[cum.length - 1] + legMinutes[j]);
    const departAt = etas[start] + (input.stopMinutes[start] ?? 0) * 60_000;
    const work = Array.from({ length: end - start - 1 }, (_, k) => ({ atDrive: cum[k + 1], minutes: input.stopMinutes[start + k + 1] ?? 0 }));
    const planned = input.planTrip ? input.planTrip(cum[cum.length - 1], departAt, work) : null;
    for (let j = start + 1; j <= end; j++) {
      if (j === end && input.fixed[end] != null) etas[j] = input.fixed[end] as number;
      // Same place twice (no driving between): only the time at the stop passes.
      else if (legMinutes[j - 1] === 0) etas[j] = etas[j - 1] + (j - 1 === start ? (input.stopMinutes[start] ?? 0) : (input.stopMinutes[j - 1] ?? 0)) * 60_000;
      else if (planned) etas[j] = planned(cum[j - start]);
      else etas[j] = departAt + cum[j - start] * 60_000 + work.slice(0, j - start - 1).reduce((sum, w) => sum + w.minutes * 60_000, 0);
    }
    start = end;
  }
  return { etas, legMiles, estimatedLegs, totalMiles: legMiles.reduce((a, b) => a + b, 0) };
}
