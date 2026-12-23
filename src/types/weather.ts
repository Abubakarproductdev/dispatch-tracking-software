/** Weather from the two connected providers, in one shape. US units: °F, mph, miles, inches. */

export type WeatherProvider = 'xweather' | 'tomorrow';

export const PROVIDER_NAMES: Record<WeatherProvider, string> = { xweather: 'Xweather', tomorrow: 'Tomorrow.io' };

/** What falls from the sky, read from the provider's weather code. */
export type Precip = 'none' | 'rain' | 'drizzle' | 'snow' | 'mix' | 'sleet' | 'freezing_rain' | 'freezing_drizzle' | 'thunder' | 'hail';

/** Weather for one hour (or "now"). Missing values are null: never guessed. */
export interface WxHour {
  /** UTC ISO time the hour starts. */
  at: string;
  text: string;
  /** Icon to draw: see WeatherIcon. */
  icon: 'clear' | 'cloud' | 'rain' | 'snow' | 'mix' | 'ice' | 'thunder' | 'fog' | 'wind';
  precip: Precip;
  /** true = heavy (Xweather intensity H/VH, Tomorrow.io heavy codes). */
  heavy: boolean;
  tempF: number | null;
  feelsF: number | null;
  windMph: number | null;
  gustMph: number | null;
  /** Where the wind comes FROM, degrees. */
  windDirDeg: number | null;
  visibilityMi: number | null;
  /** Chance of rain or snow, 0 to 100. */
  precipChance: number | null;
  /** Snow expected in this hour, inches. */
  snowIn: number | null;
  /** Ice build-up expected in this hour, inches. */
  iceIn: number | null;
  fog: boolean;
}

export interface WxDay {
  /** Local date YYYY-MM-DD at the place. */
  date: string;
  text: string;
  icon: WxHour['icon'];
  precip: Precip;
  minF: number | null;
  maxF: number | null;
  precipChance: number | null;
  snowIn: number | null;
  iceIn: number | null;
  windMaxMph: number | null;
  gustMaxMph: number | null;
  visibilityMinMi: number | null;
}

/** An official alert passed on by the provider (in the US these come from the National Weather Service). */
export interface WxAlert {
  title: string;
  /** "warning", "watch", "advisory" or "statement", read from the alert name. */
  level: 'warning' | 'watch' | 'advisory' | 'statement';
  starts: string | null;
  ends: string | null;
  text: string;
}

/** Xweather's road-weather index: an ESTIMATE of driving conditions made from the weather, not a road report. */
export interface WxRoadIndex {
  at: string;
  summary: 'GREEN' | 'YELLOW' | 'RED';
}

/** What the road surface is expected to be (Xweather road forecast, next 24 hours). */
export type WxSurface = 'DRY' | 'MOIST' | 'WET' | 'SLUSH' | 'SNOW' | 'ICE';

/** What one provider said about one place. `ok: false` = the request failed; the reason is in `error`. */
export interface ProviderReport {
  provider: WeatherProvider;
  ok: boolean;
  error: string | null;
  /** When this app got the data (UTC ISO). A cached copy keeps its first time. */
  fetchedAt: string | null;
  now: WxHour | null;
  hourly: WxHour[];
  daily: WxDay[];
  /** null = this provider does not give alerts here (Tomorrow.io's location endpoints do not). */
  alerts: WxAlert[] | null;
  /** null = not given (only Xweather has it, and only near supported roads). */
  road: WxRoadIndex[] | null;
}

/** A place on the route as the dispatcher typed it. Either text ("Denver, CO", a ZIP) or coordinates. */
export interface WaypointInput {
  label: string;
  query: string;
  lat?: number | null;
  lon?: number | null;
}

export interface FoundWaypoint {
  label: string;
  query: string;
  lat: number;
  lon: number;
  /** Name the provider found, e.g. "Denver, CO". */
  name: string;
  timeZone: string | null;
  /** Height above sea level in feet, when known. Used for mountain warnings. */
  elevationFt: number | null;
}

export interface PointWeather {
  waypoint: FoundWaypoint;
  xweather: ProviderReport;
  tomorrow: ProviderReport;
}

export interface UsageView {
  provider: WeatherProvider;
  configured: boolean;
  usedLastMinute: number;
  usedLastHour: number;
  usedToday: number;
  limits: { perMinute: number; perHour: number; perDay: number };
}

/** The route and weather check, saved on the load so the driver sheet and the timeline can show it. */
export interface SavedRoutePlan {
  checkedAt: string;
  checkedBy: string;
  level: 'red' | 'amber' | 'green';
  waypoints: { label: string; name: string; eta: string | null; level: 'red' | 'amber' | 'green'; warnings: string[] }[];
  recommendations: string[];
  totalMiles: number;
  /** true when some leg miles were estimated from the straight line. */
  milesEstimated: boolean;
  /** Providers that answered. */
  providers: WeatherProvider[];
}

export interface RouteWeatherRequest {
  waypoints: WaypointInput[];
}

export interface RouteWeatherResponse {
  points: PointWeather[];
  /** Places that could not be found, by label. */
  notFound: string[];
  usage: UsageView[];
  /** Plain-words notes, e.g. "Tomorrow.io: hourly limit reached, showing Xweather only". */
  notes: string[];
}
