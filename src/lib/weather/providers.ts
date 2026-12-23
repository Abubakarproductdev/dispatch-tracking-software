/**
 * The only two outside data services this app uses: Xweather and Tomorrow.io. Server only: the keys never
 * reach the browser, and no key is ever written to a log or an answer.
 *
 * Keys come from the .env file:
 *   xWeather_api  = "<client id>_<client secret>"  (or XWEATHER_CLIENT_ID + XWEATHER_CLIENT_SECRET)
 *   Tomorrow_api  = "<api key>"                    (or TOMORROW_API_KEY)
 */
import type { FoundWaypoint, PointWeather, ProviderReport, RouteWeatherResponse, WaypointInput, WeatherProvider, WxAlert, WxDay, WxHour, WxRoadIndex, WxSurface } from '@/types/weather';
import { BudgetError, cached, isCached, pause, spend, usage } from './budget';
import { readTomorrowDay, readTomorrowHour, readXweatherAlert, readXweatherDay, readXweatherPeriod, readXweatherRoad, readXweatherSurface } from './parse';

type Raw = Record<string, unknown>;

// ---------------------------------------------------------------------------
// Keys
// ---------------------------------------------------------------------------

export function xweatherKeys(): { id: string; secret: string } | null {
  const id = process.env.XWEATHER_CLIENT_ID?.trim();
  const secret = process.env.XWEATHER_CLIENT_SECRET?.trim();
  if (id && secret) return { id, secret };
  const joined = (process.env.xWeather_api ?? process.env.XWEATHER_API ?? '').trim();
  const cut = joined.indexOf('_');
  if (cut <= 0 || cut === joined.length - 1) return null;
  return { id: joined.slice(0, cut), secret: joined.slice(cut + 1) };
}

export function tomorrowKey(): string | null {
  return (process.env.Tomorrow_api ?? process.env.TOMORROW_API_KEY ?? '').trim() || null;
}

export const weatherUsage = () => [usage('xweather', xweatherKeys() !== null), usage('tomorrow', tomorrowKey() !== null)];

// ---------------------------------------------------------------------------
// HTTP
// ---------------------------------------------------------------------------

export class ProviderError extends Error {}

const NAMES: Record<WeatherProvider, string> = { xweather: 'Xweather', tomorrow: 'Tomorrow.io' };

/** One GET to a provider. Never puts the URL (which holds the key) into an error. */
async function getJson(provider: WeatherProvider, url: URL): Promise<Raw> {
  let response: Response;
  try {
    response = await fetch(url, { signal: AbortSignal.timeout(15_000), cache: 'no-store' });
  } catch (error) {
    const timeout = error instanceof Error && error.name === 'TimeoutError';
    throw new ProviderError(`${NAMES[provider]} did not answer${timeout ? ' within 15 seconds' : ''}. Check the internet connection.`);
  }
  const body = (await response.json().catch(() => null)) as Raw | null;
  const code = str((body?.error as Raw | undefined)?.code);
  if (response.status === 429 || /maxhits|rate/i.test(code)) {
    const retry = Number(response.headers.get('retry-after'));
    pause(provider, Number.isFinite(retry) ? retry : null);
    throw new ProviderError(`${NAMES[provider]} says the account limit is reached. The app will wait before asking again.`);
  }
  if (response.status === 401 || response.status === 403 || /invalid_client|unauthorized|deny/i.test(code)) {
    throw new ProviderError(`${NAMES[provider]} did not accept the key in the .env file (${response.status}).`);
  }
  if (!response.ok || !body) throw new ProviderError(`${NAMES[provider]} answered with an error (${response.status}).`);
  if (provider === 'xweather' && body.success === false) {
    throw new ProviderError(`Xweather: ${str((body.error as Raw | undefined)?.description) || 'request failed'}.`);
  }
  return body;
}

const str = (v: unknown) => (typeof v === 'string' ? v : '');
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

// ---------------------------------------------------------------------------
// Places (Xweather)
// ---------------------------------------------------------------------------

/** "39.74, -104.99" → coordinates, or null. */
export function readCoordinates(text: string): { lat: number; lon: number } | null {
  const m = text.trim().match(/^(-?\d{1,2}(?:\.\d+)?)\s*[, ]\s*(-?\d{1,3}(?:\.\d+)?)$/);
  if (!m) return null;
  const lat = Number(m[1]);
  const lon = Number(m[2]);
  return Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? { lat, lon } : null;
}

/**
 * What to ask Xweather for. Xweather finds cities and ZIP codes, not street addresses, so a full address
 * is cut down to its ZIP, or to "city,ST".
 */
export function placeQuery(text: string): string | null {
  const t = text.trim();
  if (!t) return null;
  const zip = t.match(/\b(\d{5})(?:-\d{4})?\s*$/);
  if (zip) return zip[1];
  const cityState = t.match(/([A-Za-z .'-]+?),?\s+([A-Za-z]{2})\s*$/);
  if (cityState) {
    const parts = cityState[1].split(',');
    return `${parts[parts.length - 1].trim().toLowerCase()},${cityState[2].toLowerCase()}`;
  }
  return t.toLowerCase().replace(/\s*,\s*/g, ',');
}

async function findPlace(input: WaypointInput): Promise<FoundWaypoint | null> {
  const keys = xweatherKeys();
  const coords = Number.isFinite(input.lat) && Number.isFinite(input.lon) ? { lat: input.lat as number, lon: input.lon as number } : readCoordinates(input.query);
  // Coordinates need no lookup: the weather answers carry the town name, time zone and height.
  if (coords) return { label: input.label, query: input.query, ...coords, name: `${coords.lat.toFixed(3)}, ${coords.lon.toFixed(3)}`, timeZone: null, elevationFt: null };
  const q = placeQuery(input.query);
  if (!q || !keys) return null;
  const key = `xw:place:${q}`;
  if (!isCached(key)) spend('xweather');
  const body = await cached(key, 60 * 24 * 7, async () => {
    const url = new URL(`https://data.api.xweather.com/places/${encodeURIComponent(q)}`);
    url.searchParams.set('fields', 'loc,place,profile');
    url.searchParams.set('client_id', keys.id);
    url.searchParams.set('client_secret', keys.secret);
    try {
      return await getJson('xweather', url);
    } catch (error) {
      if (error instanceof ProviderError && /not found|invalid_location/i.test(error.message)) return { response: null };
      throw error;
    }
  });
  const r = body.response as Raw | null;
  const loc = (r?.loc ?? {}) as Raw;
  const lat = num(loc.lat);
  const lon = num(loc.long);
  if (!r || lat === null || lon === null) return null;
  const place = (r.place ?? {}) as Raw;
  const profile = (r.profile ?? {}) as Raw;
  return {
    label: input.label,
    query: input.query,
    lat,
    lon,
    name: [str(place.name), str(place.state).toUpperCase()].filter(Boolean).join(', ') || q,
    timeZone: str(profile.tz) || null,
    elevationFt: num(profile.elevFT),
  };
}

// ---------------------------------------------------------------------------
// Xweather route requests: one request answers for every waypoint
// ---------------------------------------------------------------------------

const HOUR_FIELDS = ['dateTimeISO', 'tempF', 'feelslikeF', 'windSpeedMPH', 'windGustMPH', 'windDirDEG', 'visibilityMI', 'pop', 'snowIN', 'iceaccumIN', 'weather', 'weatherPrimary', 'weatherPrimaryCoded'];
const DAY_FIELDS = ['dateTimeISO', 'minTempF', 'maxTempF', 'pop', 'snowIN', 'iceaccumIN', 'windSpeedMaxMPH', 'windGustMPH', 'visibilityMI', 'weather', 'weatherPrimary', 'weatherPrimaryCoded'];
const periodFields = (f: string[]) => ['loc', 'place', 'profile', ...f.map((x) => `periods.${x}`)].join(',');

interface XwPoint {
  /** The per-point answer, or null when Xweather had nothing for that point. */
  response: Raw | Raw[] | null;
  error: string | null;
}

async function xwRoute(kind: string, points: Pick<FoundWaypoint, 'lat' | 'lon'>[], params: Record<string, string>, minutes: number, cost = 1): Promise<XwPoint[]> {
  const keys = xweatherKeys();
  if (!keys) throw new ProviderError('Xweather is not connected: add xWeather_api to the .env file.');
  const p = points.map((w) => `${w.lat.toFixed(3)},${w.lon.toFixed(3)}`).join(';');
  const cacheKey = `xw:${kind}:${JSON.stringify(params)}:${p}`;
  if (!isCached(cacheKey)) spend('xweather', points.length * cost);
  return cached(cacheKey, minutes, async () => {
    const url = new URL(`https://data.api.xweather.com/${kind}/route`);
    url.searchParams.set('p', p);
    for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
    url.searchParams.set('client_id', keys.id);
    url.searchParams.set('client_secret', keys.secret);
    const body = await getJson('xweather', url);
    const features = Array.isArray(body.response) ? (body.response as Raw[]) : [];
    return points.map((_, i) => {
      const props = (features[i]?.properties ?? {}) as Raw;
      const request = (props.request ?? {}) as Raw;
      const error = request.error as Raw | null | undefined;
      return { response: (props.response as Raw | Raw[] | null) ?? null, error: error ? str(error.description) || 'No data' : null };
    });
  });
}

const firstObject = (r: Raw | Raw[] | null): Raw | null => (Array.isArray(r) ? (r[0] ?? null) : r);
const periodsOf = (r: Raw | Raw[] | null): Raw[] => {
  const o = firstObject(r);
  return Array.isArray(o?.periods) ? (o.periods as Raw[]) : [];
};

async function xweatherReports(points: FoundWaypoint[]): Promise<{ reports: ProviderReport[]; places: (Partial<FoundWaypoint> | null)[] }> {
  const fetchedAt = new Date().toISOString();
  const empty = (error: string | null): ProviderReport => ({ provider: 'xweather', ok: false, error, fetchedAt: null, now: null, hourly: [], daily: [], alerts: null, road: null });
  const settle = <T,>(p: Promise<T>) => p.then((value) => ({ value, error: null as string | null }), (e: unknown) => ({ value: null as T | null, error: e instanceof Error ? e.message : 'Request failed' }));

  // Asked one after another, so a budget refusal stops the rest instead of half-spending it.
  const now = await settle(xwRoute('conditions', points, { fields: periodFields(HOUR_FIELDS) }, 10));
  const hourly = await settle(xwRoute('forecasts', points, { filter: '1hr', limit: '120', fields: periodFields(HOUR_FIELDS) }, 30));
  const daily = await settle(xwRoute('forecasts', points, { filter: 'day', limit: '7', fields: periodFields(DAY_FIELDS) }, 60));
  const alerts = await settle(xwRoute('alerts', points, { fields: 'details.name,details.body,timestamps.beginsISO,timestamps.expiresISO' }, 5));
  const road = await settle(xwRoute('roadweather', points, { limit: '72', fields: 'periods.dateTimeISO,periods.summary' }, 30));

  const reports = points.map((_, i): ProviderReport => {
    const main = hourly.value?.[i];
    if (!hourly.value && !now.value) return empty(hourly.error ?? now.error);
    const parsedHours = periodsOf(main?.response ?? null).map(readXweatherPeriod).filter((h): h is WxHour => h !== null);
    const nowHour = periodsOf(now.value?.[i]?.response ?? null).map(readXweatherPeriod).find(Boolean) ?? null;
    const days = periodsOf(daily.value?.[i]?.response ?? null).map(readXweatherDay).filter((d): d is WxDay => d !== null);
    const alertList = alerts.value ? ((Array.isArray(alerts.value[i]?.response) ? alerts.value[i].response : []) as Raw[]).map(readXweatherAlert).filter((a): a is WxAlert => a !== null) : null;
    const roadList = road.value ? periodsOf(road.value[i]?.response ?? null).map(readXweatherRoad).filter((r): r is WxRoadIndex => r !== null) : null;
    const partErrors = [hourly.error && `hourly forecast: ${hourly.error}`, now.error && `current weather: ${now.error}`, daily.error && `daily forecast: ${daily.error}`, alerts.error && `alerts: ${alerts.error}`].filter(Boolean);
    return {
      provider: 'xweather',
      ok: parsedHours.length > 0 || nowHour !== null,
      error: partErrors.length ? partErrors.join(' · ') : parsedHours.length || nowHour ? null : main?.error ?? 'No data for this place',
      fetchedAt,
      now: nowHour,
      hourly: parsedHours,
      daily: days,
      alerts: alertList,
      road: roadList && roadList.length ? roadList : null,
    };
  });

  // The answers also say where each point is: town, time zone and height.
  const places = points.map((_, i) => {
    const o = firstObject(hourly.value?.[i]?.response ?? now.value?.[i]?.response ?? null);
    if (!o) return null;
    const place = (o.place ?? {}) as Raw;
    const profile = (o.profile ?? {}) as Raw;
    const name = [str(place.name).replace(/\b\w/g, (c) => c.toUpperCase()), str(place.state).toUpperCase()].filter(Boolean).join(', ');
    return { name: name || undefined, timeZone: str(profile.tz) || undefined, elevationFt: num(profile.elevFT) ?? undefined };
  });
  return { reports, places };
}

// ---------------------------------------------------------------------------
// Weather and road surface along a route line (Xweather only: Tomorrow.io's hourly limit is too small for it)
// ---------------------------------------------------------------------------

export interface PathPoint {
  lat: number;
  lon: number;
  /** When a truck is here (UTC ms). Several, when several routes pass this point. */
  times: number[];
}

export interface PathWeather {
  points: PointWeather[];
  /** The expected road surface at a time. null = not known there, or more than 24 hours ahead. */
  surfaceAt: (point: number, ms: number) => WxSurface | null;
  notes: string[];
}

/** Road-surface data costs five times a normal request, so only the coldest places are asked. */
const SURFACE_MAX_POINTS = 10;
const HOUR_MS = 3_600_000;

export async function pathWeather(path: PathPoint[], now = Date.now()): Promise<PathWeather> {
  const notes: string[] = [];
  const settle = async (kind: string, points: PathPoint[], params: Record<string, string>, minutes: number, cost?: number) => {
    try {
      return await xwRoute(kind, points, params, minutes, cost);
    } catch (error) {
      notes.push(error instanceof Error ? error.message : 'The weather could not be read.');
      return null;
    }
  };
  const hourly = await settle('forecasts', path, { filter: '1hr', limit: '120', fields: periodFields(HOUR_FIELDS) }, 30);
  const alerts = hourly && (await settle('alerts', path, { fields: 'details.name,details.body,timestamps.beginsISO,timestamps.expiresISO' }, 5));
  const fetchedAt = new Date(now).toISOString();
  const hours = path.map((_, i) => periodsOf(hourly?.[i]?.response ?? null).map(readXweatherPeriod).filter((h): h is WxHour => h !== null));

  // The road can only be icy where it is cold when the truck is there.
  const coldest = path
    .map((p, i) => {
      const soon = p.times.filter((t) => t >= now - HOUR_MS && t <= now + 24 * HOUR_MS);
      const temps = soon.flatMap((t) => hours[i].filter((h) => Date.parse(h.at) <= t && Date.parse(h.at) + HOUR_MS > t).map((h) => h.tempF)).filter((t): t is number => t !== null);
      return { i, temp: temps.length ? Math.min(...temps) : Infinity };
    })
    .filter((p) => p.temp <= 40)
    .sort((a, b) => a.temp - b.temp)
    .slice(0, SURFACE_MAX_POINTS)
    .map((p) => p.i);
  const surface = new Map<number, { at: number; state: WxSurface }[]>();
  if (coldest.length) {
    const roads = await settle('roadweather/conditions', coldest.map((i) => path[i]), { limit: '72', fields: 'periods.dateTimeISO,periods.roadSurface.condition' }, 30, 5);
    roads?.forEach((r, k) => surface.set(coldest[k], periodsOf(r.response).map(readXweatherSurface).filter((x): x is { at: number; state: WxSurface } => x !== null)));
  }

  const points = path.map((p, i): PointWeather => {
    const o = firstObject(hourly?.[i]?.response ?? null);
    const place = (o?.place ?? {}) as Raw;
    const profile = (o?.profile ?? {}) as Raw;
    const list = (Array.isArray(alerts?.[i]?.response) ? alerts[i].response : []) as Raw[];
    const none: ProviderReport = { provider: 'tomorrow', ok: false, error: null, fetchedAt: null, now: null, hourly: [], daily: [], alerts: null, road: null };
    return {
      waypoint: {
        label: '', query: '', lat: p.lat, lon: p.lon,
        name: [str(place.name).replace(/\b\w/g, (c) => c.toUpperCase()), str(place.state).toUpperCase()].filter(Boolean).join(', ') || 'On the road',
        timeZone: str(profile.tz) || null, elevationFt: num(profile.elevFT),
      },
      xweather: {
        provider: 'xweather', ok: hours[i].length > 0, error: hours[i].length ? null : 'No data for this place', fetchedAt, now: null, hourly: hours[i], daily: [],
        alerts: alerts ? list.map(readXweatherAlert).filter((a): a is WxAlert => a !== null) : null, road: null,
      },
      tomorrow: none,
    };
  });
  return {
    points,
    surfaceAt: (i, ms) => (surface.get(i) ?? []).filter((x) => x.at <= ms && ms - x.at < HOUR_MS * 1.5).at(-1)?.state ?? null,
    notes: [...new Set(notes)],
  };
}

// ---------------------------------------------------------------------------
// Tomorrow.io: one request per waypoint
// ---------------------------------------------------------------------------

/** At most this many waypoints per check go to Tomorrow.io, to stay inside its small hourly limit. */
export const TOMORROW_MAX_POINTS = 8;

/** Picks up to `max` indexes spread evenly, always keeping the first and the last. */
export function spreadPick(length: number, max: number): number[] {
  if (length <= max) return Array.from({ length }, (_, i) => i);
  const out = new Set<number>();
  for (let k = 0; k < max; k++) out.add(Math.round((k * (length - 1)) / (max - 1)));
  return [...out].sort((a, b) => a - b);
}

async function tomorrowReport(w: FoundWaypoint, timeZone: string | null): Promise<ProviderReport> {
  const key = tomorrowKey();
  const fail = (error: string): ProviderReport => ({ provider: 'tomorrow', ok: false, error, fetchedAt: null, now: null, hourly: [], daily: [], alerts: null, road: null });
  if (!key) return fail('Tomorrow.io is not connected: add Tomorrow_api to the .env file.');
  const spot = `${w.lat.toFixed(2)},${w.lon.toFixed(2)}`;
  const cacheKey = `tm:forecast:${spot}`;
  try {
    if (!isCached(cacheKey)) {
      spend('tomorrow');
      await new Promise((r) => setTimeout(r, 350)); // 3 a second at most
    }
    const { body, fetchedAt } = await cached(cacheKey, 30, async () => {
      const url = new URL('https://api.tomorrow.io/v4/weather/forecast');
      url.searchParams.set('location', spot);
      url.searchParams.set('units', 'imperial');
      url.searchParams.set('timesteps', '1h,1d');
      url.searchParams.set('apikey', key);
      return { body: await getJson('tomorrow', url), fetchedAt: new Date().toISOString() };
    });
    const timelines = (body.timelines ?? {}) as Raw;
    const hourly = ((timelines.hourly ?? []) as Raw[]).map(readTomorrowHour).filter((h): h is WxHour => h !== null);
    const daily = ((timelines.daily ?? []) as Raw[]).map((d) => readTomorrowDay(d, timeZone)).filter((d): d is WxDay => d !== null);
    const nowMs = Date.now();
    const thisHour = hourly.find((h) => Date.parse(h.at) <= nowMs && Date.parse(h.at) + 3_600_000 > nowMs) ?? hourly[0] ?? null;
    return { provider: 'tomorrow', ok: hourly.length > 0, error: hourly.length ? null : 'No forecast for this place', fetchedAt, now: thisHour, hourly, daily, alerts: null, road: null };
  } catch (error) {
    return fail(error instanceof Error ? error.message : 'Request failed');
  }
}

// ---------------------------------------------------------------------------
// Both, for a whole route
// ---------------------------------------------------------------------------

export const MAX_WAYPOINTS = 25;

export async function routeWeather(inputs: WaypointInput[]): Promise<RouteWeatherResponse> {
  const notes: string[] = [];
  const found: FoundWaypoint[] = [];
  const notFound: string[] = [];

  for (const input of inputs) {
    try {
      const place = await findPlace(input);
      if (place) found.push(place);
      else notFound.push(input.label || input.query);
    } catch (error) {
      notFound.push(input.label || input.query);
      if (error instanceof BudgetError || error instanceof ProviderError) notes.push(`Place lookup: ${error.message}`);
    }
  }
  if (!found.length) return { points: [], notFound, usage: weatherUsage(), notes: [...new Set(notes)] };

  const xw = xweatherKeys()
    ? await xweatherReports(found)
    : { reports: found.map((): ProviderReport => ({ provider: 'xweather', ok: false, error: 'Xweather is not connected: add xWeather_api to the .env file.', fetchedAt: null, now: null, hourly: [], daily: [], alerts: null, road: null })), places: found.map(() => null) };

  const waypoints = found.map((w, i) => {
    const extra = xw.places[i];
    return { ...w, name: w.name.match(/^-?\d/) && extra?.name ? extra.name : w.name, timeZone: w.timeZone ?? extra?.timeZone ?? null, elevationFt: w.elevationFt ?? extra?.elevationFt ?? null };
  });

  const picked = new Set(spreadPick(waypoints.length, TOMORROW_MAX_POINTS));
  if (picked.size < waypoints.length) notes.push(`Tomorrow.io was asked about ${picked.size} of ${waypoints.length} places (first, last and evenly spread) to stay inside its hourly limit.`);
  const tomorrow: ProviderReport[] = [];
  for (let i = 0; i < waypoints.length; i++) {
    tomorrow.push(
      picked.has(i)
        ? await tomorrowReport(waypoints[i], waypoints[i].timeZone)
        : { provider: 'tomorrow', ok: false, error: 'Not asked for this place, to stay inside the Tomorrow.io hourly limit.', fetchedAt: null, now: null, hourly: [], daily: [], alerts: null, road: null }
    );
  }

  const points: PointWeather[] = waypoints.map((w, i) => ({ waypoint: w, xweather: xw.reports[i], tomorrow: tomorrow[i] }));
  for (const provider of ['xweather', 'tomorrow'] as const) {
    const errors = [...new Set(points.map((p) => p[provider]).filter((r) => !r.ok && r.error && !r.error.startsWith('Not asked')).map((r) => r.error as string))];
    if (errors.length) notes.push(`${NAMES[provider]}: ${errors[0]}`);
  }
  return { points, notFound, usage: weatherUsage(), notes: [...new Set(notes)] };
}
