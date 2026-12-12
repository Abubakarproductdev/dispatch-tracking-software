/**
 * Weather risk hints from a forecast. These are ESTIMATES made by this app with the simple limits below.
 * They are not official road reports: only a state DOT can say a road has ice.
 */
import type { PointWeather, WeatherAlert } from '@/types/route';

export type RiskLevel = 'high' | 'watch';
export interface Risk {
  level: RiskLevel;
  label: string;
  why: string;
}

/** Planning limits of this app, not legal limits. */
const LIMITS = { windWatch: 30, windHigh: 40, freezing: 34, rainChance: 40, snowIceChance: 20 };

export function estimateRisks(f: PointWeather['forecast']): Risk[] {
  if (!f) return [];
  const out: Risk[] = [];
  const text = f.text.toLowerCase();
  const chance = f.rainChance ?? 0;
  const snow = /snow|blizzard|flurr/.test(text);
  const ice = /freezing|sleet|ice|wintry/.test(text);

  if (ice) out.push({ level: 'high', label: 'Ice possible', why: `Forecast says “${f.text}”` });
  if (snow) out.push({ level: /heavy|blizzard/.test(text) || chance >= 60 ? 'high' : 'watch', label: 'Snow', why: `Forecast says “${f.text}”` });
  if (!ice && f.tempF <= LIMITS.freezing && (snow || chance >= LIMITS.snowIceChance || /rain|drizzle|fog|shower/.test(text))) {
    out.push({ level: 'watch', label: 'Possible black ice', why: `${f.tempF} °F and wet. Estimated, not confirmed by a road report` });
  }
  if (f.windMph !== null && f.windMph >= LIMITS.windWatch) {
    out.push({ level: f.windMph >= LIMITS.windHigh ? 'high' : 'watch', label: 'Strong wind', why: `About ${f.windMph} mph. Empty and high trailers are at most risk` });
  }
  if (/heavy rain|thunderstorm|t-storm/.test(text) && chance >= LIMITS.rainChance) out.push({ level: 'watch', label: 'Heavy rain or storms', why: `${chance}% chance` });
  if (/fog/.test(text)) out.push({ level: 'watch', label: 'Fog', why: `Forecast says “${f.text}”` });
  return out;
}

/** Does this official alert cover the time the truck is there? Unknown times count as yes. */
export function alertCovers(a: WeatherAlert, at: number): boolean {
  const starts = a.starts ? Date.parse(a.starts) : -Infinity;
  const ends = a.ends ? Date.parse(a.ends) : Infinity;
  return at >= starts && at <= ends;
}
