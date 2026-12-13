/**
 * Free U.S. government data. Server only.
 * - Census Bureau: address and city → map point
 * - National Weather Service (api.weather.gov): current weather, hourly forecast, official alerts
 */
import type { FoundPlace, PointWeather, RoutePlace } from '@/types/route';

const AGENT = { 'User-Agent': 'DispatchDesk (load planning tool)', Accept: 'application/geo+json' };
const MINUTE = 60_000;

/** A small memory cache, so the free services are not asked the same thing twice. */
const cache = new Map<string, { until: number; value: Promise<unknown> }>();
export function cached<T>(key: string, minutes: number, load: () => Promise<T>): Promise<T> {
  const hit = cache.get(key);
  if (hit && hit.until > Date.now()) return hit.value as Promise<T>;
  if (cache.size > 2000) cache.clear();
  const value = load();
  cache.set(key, { until: Date.now() + minutes * MINUTE, value });
  value.catch(() => cache.delete(key));
  return value;
}

async function getJson<T>(url: string, headers: Record<string, string> = {}): Promise<T> {
  // These services sometimes fail for a moment: try twice.
  for (let attempt = 0; ; attempt++) {
    try {
      const response = await fetch(url, { headers, signal: AbortSignal.timeout(15_000) });
      if (!response.ok) throw new Error(`${new URL(url).hostname} answered ${response.status}`);
      return (await response.json()) as T;
    } catch (error) {
      if (attempt >= 1) throw error;
      await new Promise((r) => setTimeout(r, 600));
    }
  }
}

// ---------------------------------------------------------------------------
// Places
// ---------------------------------------------------------------------------

/** Census (FIPS) numbers of the states. */
const FIPS: Record<string, string> = {
  AL: '01', AK: '02', AZ: '04', AR: '05', CA: '06', CO: '08', CT: '09', DE: '10', DC: '11', FL: '12', GA: '13', HI: '15', ID: '16', IL: '17', IN: '18', IA: '19', KS: '20',
  KY: '21', LA: '22', ME: '23', MD: '24', MA: '25', MI: '26', MN: '27', MS: '28', MO: '29', MT: '30', NE: '31', NV: '32', NH: '33', NJ: '34', NM: '35', NY: '36', NC: '37',
  ND: '38', OH: '39', OK: '40', OR: '41', PA: '42', RI: '44', SC: '45', SD: '46', TN: '47', TX: '48', UT: '49', VT: '50', VA: '51', WA: '53', WV: '54', WI: '55', WY: '56',
};

export async function findPlace(place: RoutePlace): Promise<FoundPlace | null> {
  const { street, city, state, zip } = place;
  if (street.trim() && (zip.trim() || (city.trim() && state.trim()))) {
    const text = [street, city, [state, zip].filter(Boolean).join(' ')].map((x) => x.trim()).filter(Boolean).join(', ');
    const url = `https://geocoding.geo.census.gov/geocoder/locations/onelineaddress?${new URLSearchParams({ address: text, benchmark: 'Public_AR_Current', format: 'json' })}`;
    const found = await cached(`addr:${text.toLowerCase()}`, 60 * 24, () =>
      getJson<{ result?: { addressMatches?: { coordinates: { x: number; y: number }; matchedAddress: string }[] } }>(url)
    ).catch(() => null);
    const match = found?.result?.addressMatches?.[0];
    if (match) return { label: match.matchedAddress, lat: match.coordinates.y, lon: match.coordinates.x, precision: 'address' };
  }
  const fips = FIPS[state.trim().toUpperCase()];
  if (!city.trim() || !fips) return null;
  // Only letters, spaces and a few signs go into the query.
  const name = city.trim().replace(/[^\p{L}\p{N} .'-]/gu, '').replace(/'/g, "''");
  for (const layer of [4, 5]) {
    const url = `https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb/Places_CouSub_ConCity_SubMCD/MapServer/${layer}/query?${new URLSearchParams({
      where: `UPPER(BASENAME)=UPPER('${name}') AND STATE='${fips}'`,
      outFields: 'BASENAME,CENTLAT,CENTLON',
      returnGeometry: 'false',
      f: 'json',
    })}`;
    const found = await cached(`city:${layer}:${name.toLowerCase()}:${fips}`, 60 * 24, () =>
      getJson<{ features?: { attributes: { BASENAME: string; CENTLAT: string; CENTLON: string } }[] }>(url)
    ).catch(() => null);
    const a = found?.features?.[0]?.attributes;
    if (a) return { label: `${a.BASENAME}, ${state.trim().toUpperCase()}`, lat: Number(a.CENTLAT), lon: Number(a.CENTLON), precision: 'city' };
  }
  return null;
}

// ---------------------------------------------------------------------------
// Weather
// ---------------------------------------------------------------------------

interface NwsPoint {
  properties: {
    forecastHourly: string;
    observationStations: string;
    timeZone: string;
    relativeLocation?: { properties?: { city?: string; state?: string } };
  };
}
interface NwsPeriod {
  startTime: string;
  endTime: string;
  temperature: number;
  temperatureUnit: string;
  windSpeed: string;
  shortForecast: string;
  probabilityOfPrecipitation?: { value: number | null };
}
interface NwsAlerts {
  features?: { properties: { event: string; severity: string; headline?: string; onset?: string; effective?: string; ends?: string; expires?: string } }[];
}

/** "10 to 15 mph" → 15 */
export const windFromText = (text: string): number | null => {
  const numbers = (text.match(/\d+/g) ?? []).map(Number);
  return numbers.length ? Math.max(...numbers) : null;
};

/** The forecast hour that covers this moment, or null (the forecast only reaches about 6 to 7 days). */
export function periodAt(periods: NwsPeriod[], at: number): NwsPeriod | null {
  return periods.find((p) => Date.parse(p.startTime) <= at && Date.parse(p.endTime) > at) ?? null;
}

export async function weatherAt(lat: number, lon: number, at: number): Promise<PointWeather> {
  const spot = `${lat.toFixed(3)},${lon.toFixed(3)}`;
  const point = await cached(`nws:point:${spot}`, 60 * 24, () => getJson<NwsPoint>(`https://api.weather.gov/points/${spot}`, AGENT));
  const { forecastHourly, observationStations, timeZone, relativeLocation } = point.properties;

  const [hourly, alerts, now] = await Promise.all([
    cached(`nws:hourly:${forecastHourly}`, 30, () => getJson<{ properties: { periods: NwsPeriod[] } }>(forecastHourly, AGENT)).catch(() => null),
    cached(`nws:alerts:${spot}`, 5, () => getJson<NwsAlerts>(`https://api.weather.gov/alerts/active?point=${spot}`, AGENT)),
    cached(`nws:now:${observationStations}`, 10, () => currentWeather(observationStations)).catch(() => null),
  ]);

  const period = hourly ? periodAt(hourly.properties.periods, Math.max(at, Date.now())) : null;
  return {
    place: relativeLocation?.properties?.city ?? 'Unknown place',
    state: relativeLocation?.properties?.state ?? '',
    timeZone,
    now,
    forecast: period
      ? {
          startsAt: period.startTime,
          tempF: period.temperatureUnit === 'C' ? Math.round(period.temperature * 1.8 + 32) : period.temperature,
          windMph: windFromText(period.windSpeed),
          rainChance: period.probabilityOfPrecipitation?.value ?? null,
          text: period.shortForecast,
        }
      : null,
    alerts: (alerts.features ?? []).map(({ properties: p }) => ({
      event: p.event,
      severity: p.severity,
      headline: p.headline ?? p.event,
      starts: p.onset ?? p.effective ?? null,
      ends: p.ends ?? p.expires ?? null,
    })),
  };
}

async function currentWeather(stationsUrl: string): Promise<PointWeather['now']> {
  const stations = await getJson<{ features?: { properties: { stationIdentifier: string; name: string } }[] }>(stationsUrl, AGENT);
  // The closest station can be silent: try the next ones, and only use a report from the last 3 hours.
  for (const s of (stations.features ?? []).slice(0, 3)) {
    const o = await getJson<{ properties: { textDescription: string; timestamp: string; temperature: { value: number | null }; windSpeed: { value: number | null } } }>(
      `https://api.weather.gov/stations/${s.properties.stationIdentifier}/observations/latest`,
      AGENT
    ).catch(() => null);
    const p = o?.properties;
    if (!p?.textDescription || Date.now() - Date.parse(p.timestamp) > 180 * MINUTE) continue;
    const c = p.temperature?.value;
    const kmh = p.windSpeed?.value;
    return {
      text: p.textDescription,
      tempF: typeof c === 'number' ? Math.round(c * 1.8 + 32) : null,
      windMph: typeof kmh === 'number' ? Math.round(kmh * 0.621371) : null,
      station: s.properties.name,
      at: p.timestamp,
    };
  }
  return null;
}
