/**
 * Turns Xweather and Tomorrow.io answers into the app's own weather shape. Pure: no network.
 * Field names follow each provider's documented response (US units requested).
 */
import type { Precip, WxAlert, WxDay, WxHour, WxRoadIndex, WxSurface } from '@/types/weather';

type Raw = Record<string, unknown>;
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const str = (v: unknown): string => (typeof v === 'string' ? v : '');
const round = (v: number | null, digits = 0) => (v === null ? null : Math.round(v * 10 ** digits) / 10 ** digits);

// ---------------------------------------------------------------------------
// Shared
// ---------------------------------------------------------------------------

export function iconFor(precip: Precip, fog: boolean, cloudy: boolean, windMph: number | null): WxHour['icon'] {
  if (precip === 'thunder' || precip === 'hail') return 'thunder';
  if (precip === 'freezing_rain' || precip === 'freezing_drizzle' || precip === 'sleet') return 'ice';
  if (precip === 'mix') return 'mix';
  if (precip === 'snow') return 'snow';
  if (precip === 'rain' || precip === 'drizzle') return 'rain';
  if (fog) return 'fog';
  if (windMph !== null && windMph >= 30) return 'wind';
  return cloudy ? 'cloud' : 'clear';
}

// ---------------------------------------------------------------------------
// Xweather
// ---------------------------------------------------------------------------

/**
 * Xweather's coded weather is "coverage:intensity:weather", e.g. "C:H:S" (heavy snow) or "::SC" (partly cloudy).
 * Weather codes: https://www.xweather.com/docs/weather-api/reference/weather-codes
 */
export function readXweatherCode(coded: string): { precip: Precip; heavy: boolean; fog: boolean; cloudy: boolean } {
  const [, intensity = '', weather = ''] = coded.split(':');
  const heavy = intensity === 'H' || intensity === 'VH';
  const map: Record<string, Precip> = {
    R: 'rain', RW: 'rain', L: 'drizzle', S: 'snow', SW: 'snow', BS: 'snow', RS: 'mix', SI: 'mix', WM: 'mix',
    IP: 'sleet', ZR: 'freezing_rain', ZL: 'freezing_drizzle', T: 'thunder', A: 'hail', UP: 'rain',
  };
  return {
    precip: map[weather] ?? 'none',
    heavy,
    fog: weather === 'F' || weather === 'ZF' || weather === 'IF' || weather === 'BR',
    cloudy: weather === 'BK' || weather === 'OV' || weather === 'SC',
  };
}

export function readXweatherPeriod(p: Raw): WxHour | null {
  const at = str(p.dateTimeISO);
  if (!at) return null;
  const code = readXweatherCode(str(p.weatherPrimaryCoded));
  const windMph = num(p.windSpeedMPH);
  return {
    at: new Date(at).toISOString(),
    text: str(p.weatherPrimary) || str(p.weather) || 'No description',
    icon: iconFor(code.precip, code.fog, code.cloudy, windMph),
    precip: code.precip,
    heavy: code.heavy,
    tempF: round(num(p.tempF)),
    feelsF: round(num(p.feelslikeF)),
    windMph: round(windMph),
    gustMph: round(num(p.windGustMPH)),
    windDirDeg: num(p.windDirDEG),
    visibilityMi: round(num(p.visibilityMI), 1),
    precipChance: num(p.pop),
    snowIn: round(num(p.snowIN), 1),
    iceIn: round(num(p.iceaccumIN), 2),
    fog: code.fog,
  };
}

export function readXweatherDay(p: Raw): WxDay | null {
  const at = str(p.dateTimeISO);
  if (!at) return null;
  const code = readXweatherCode(str(p.weatherPrimaryCoded));
  const windMax = num(p.windSpeedMaxMPH);
  return {
    date: at.slice(0, 10),
    text: str(p.weatherPrimary) || str(p.weather) || 'No description',
    icon: iconFor(code.precip, code.fog, code.cloudy, windMax),
    precip: code.precip,
    minF: round(num(p.minTempF)),
    maxF: round(num(p.maxTempF)),
    precipChance: num(p.pop),
    snowIn: round(num(p.snowIN), 1),
    iceIn: round(num(p.iceaccumIN), 2),
    windMaxMph: round(windMax),
    gustMaxMph: round(num(p.windGustMPH)),
    visibilityMinMi: round(num(p.visibilityMI), 1),
  };
}

/**
 * "WINTER STORM WARNING" → level "warning". Alerts that do not change how a truck drives are lowered:
 * fire-weather, heat, air-quality and crop-freeze alerts count as advisories, and sea and beach alerts as statements.
 */
export function alertLevel(name: string): WxAlert['level'] {
  const n = name.toLowerCase();
  if (/marine|small craft|beach|rip current|surf|coastal|lakeshore|tsunami|gale|storm surge|hazardous seas/.test(n)) return 'statement';
  if (/red flag|fire weather|air quality|air stagnation|heat|frost|freeze/.test(n)) return n.includes('statement') ? 'statement' : 'advisory';
  if (n.includes('warning') || n.includes('emergency')) return 'warning';
  if (n.includes('watch')) return 'watch';
  if (n.includes('advisory')) return 'advisory';
  return 'statement';
}

const titleCase = (s: string) => s.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());

export function readXweatherAlert(a: Raw): WxAlert | null {
  const details = (a.details ?? {}) as Raw;
  const times = (a.timestamps ?? {}) as Raw;
  const name = str(details.name);
  if (!name) return null;
  const iso = (v: unknown) => (str(v) ? new Date(str(v)).toISOString() : null);
  return {
    title: titleCase(name),
    level: alertLevel(name),
    starts: iso(times.beginsISO),
    ends: iso(times.expiresISO),
    text: str(details.body).replace(/\s+/g, ' ').trim().slice(0, 600),
  };
}

export function readXweatherRoad(p: Raw): WxRoadIndex | null {
  const summary = str(p.summary).toUpperCase();
  const at = str(p.dateTimeISO);
  if (!at || (summary !== 'GREEN' && summary !== 'YELLOW' && summary !== 'RED')) return null;
  return { at: new Date(at).toISOString(), summary };
}

const SURFACES: WxSurface[] = ['DRY', 'MOIST', 'WET', 'SLUSH', 'SNOW', 'ICE'];

/** One hour of the road-surface forecast. */
export function readXweatherSurface(p: Raw): { at: number; state: WxSurface } | null {
  const at = Date.parse(str(p.dateTimeISO));
  const state = SURFACES.find((s) => s === str(((p.roadSurface ?? {}) as Raw).condition).toUpperCase());
  return state && Number.isFinite(at) ? { at, state } : null;
}

// ---------------------------------------------------------------------------
// Tomorrow.io
// ---------------------------------------------------------------------------

/** Tomorrow.io weather codes: https://docs.tomorrow.io/reference/data-layers-weather-codes */
export const TOMORROW_CODES: Record<number, string> = {
  1000: 'Clear', 1100: 'Mostly clear', 1101: 'Partly cloudy', 1102: 'Mostly cloudy', 1001: 'Cloudy',
  2000: 'Fog', 2100: 'Light fog', 4000: 'Drizzle', 4001: 'Rain', 4200: 'Light rain', 4201: 'Heavy rain',
  5000: 'Snow', 5001: 'Flurries', 5100: 'Light snow', 5101: 'Heavy snow',
  6000: 'Freezing drizzle', 6001: 'Freezing rain', 6200: 'Light freezing rain', 6201: 'Heavy freezing rain',
  7000: 'Ice pellets', 7101: 'Heavy ice pellets', 7102: 'Light ice pellets', 8000: 'Thunderstorm',
};

export function readTomorrowCode(code: number | null): { text: string; precip: Precip; heavy: boolean; fog: boolean; cloudy: boolean } {
  const c = code ?? 0;
  const text = TOMORROW_CODES[c] ?? 'No description';
  const precip: Precip =
    c === 8000 ? 'thunder'
    : c >= 7000 && c < 8000 ? 'sleet'
    : c === 6000 ? 'freezing_drizzle'
    : c >= 6001 && c < 7000 ? 'freezing_rain'
    : c >= 5000 && c < 6000 ? 'snow'
    : c === 4000 ? 'drizzle'
    : c >= 4001 && c < 5000 ? 'rain'
    : 'none';
  return { text, precip, heavy: c === 4201 || c === 5101 || c === 6201 || c === 7101, fog: c === 2000 || c === 2100, cloudy: c === 1001 || c === 1102 || c === 1101 };
}

export function readTomorrowHour(entry: Raw): WxHour | null {
  const at = str(entry.time);
  const v = (entry.values ?? {}) as Raw;
  if (!at) return null;
  const code = readTomorrowCode(num(v.weatherCode));
  // Tomorrow.io can report freezing rain or sleet intensity while the code says something milder: trust the intensity.
  const fzra = num(v.freezingRainIntensity) ?? 0;
  const sleet = num(v.sleetIntensity) ?? 0;
  const precip: Precip = fzra > 0 ? 'freezing_rain' : sleet > 0 && code.precip !== 'freezing_rain' ? 'sleet' : code.precip;
  const windMph = num(v.windSpeed);
  return {
    at: new Date(at).toISOString(),
    text: precip !== code.precip ? (precip === 'freezing_rain' ? 'Freezing rain' : 'Sleet') : code.text,
    icon: iconFor(precip, code.fog, code.cloudy, windMph),
    precip,
    heavy: code.heavy,
    tempF: round(num(v.temperature)),
    feelsF: round(num(v.temperatureApparent)),
    windMph: round(windMph),
    gustMph: round(num(v.windGust)),
    windDirDeg: num(v.windDirection),
    visibilityMi: round(num(v.visibility), 1),
    precipChance: num(v.precipitationProbability),
    snowIn: round(num(v.snowAccumulation), 1),
    iceIn: round(num(v.iceAccumulation), 2),
    fog: code.fog,
  };
}

/** Tomorrow.io daily entries start at local midnight but are labelled in UTC: pass the place's time zone. */
export function readTomorrowDay(entry: Raw, timeZone: string | null): WxDay | null {
  const at = str(entry.time);
  const v = (entry.values ?? {}) as Raw;
  if (!at) return null;
  const code = readTomorrowCode(num(v.weatherCodeMax));
  const windMax = num(v.windSpeedMax);
  const date = new Date(Date.parse(at) + 6 * 3_600_000).toLocaleDateString('en-CA', { timeZone: timeZone ?? 'UTC' });
  return {
    date,
    text: code.text,
    icon: iconFor(code.precip, code.fog, code.cloudy, windMax),
    precip: code.precip,
    minF: round(num(v.temperatureMin)),
    maxF: round(num(v.temperatureMax)),
    precipChance: num(v.precipitationProbabilityMax),
    snowIn: round(num(v.snowAccumulationSum), 1),
    iceIn: round(num(v.iceAccumulationSum), 2),
    windMaxMph: round(windMax),
    gustMaxMph: round(num(v.windGustMax)),
    visibilityMinMi: round(num(v.visibilityMin), 1),
  };
}
