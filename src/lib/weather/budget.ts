/**
 * Keeps both weather accounts inside their limits: a small memory cache, so the same question is not asked
 * twice, and a counter per provider that refuses a call before the provider would. Server only.
 *
 * The counters live in memory, so they start again when the server restarts. The providers still enforce
 * their own limits; when one answers "too many requests" (429) the app pauses that provider for a while.
 */
import type { UsageView, WeatherProvider } from '@/types/weather';

/** Our own ceilings, set a little under each free account's limits. */
export const LIMITS: Record<WeatherProvider, { perMinute: number; perHour: number; perDay: number }> = {
  // Xweather counts every place in a route request as one access.
  // Road-surface data counts as five. The account allows 15,000 a month.
  xweather: { perMinute: 150, perHour: 600, perDay: 900 },
  // Tomorrow.io free plan: 3 a second, 25 an hour, 500 a day.
  tomorrow: { perMinute: 10, perHour: 24, perDay: 480 },
};

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

export class BudgetError extends Error {
  constructor(
    message: string,
    readonly retryAt: number
  ) {
    super(message);
  }
}

interface Ledger {
  /** Time of each counted access (ms), newest last. Only the last day is kept. */
  calls: number[];
  /** Set after a 429: no calls before this time. */
  pausedUntil: number;
}

const ledgers: Record<WeatherProvider, Ledger> = { xweather: { calls: [], pausedUntil: 0 }, tomorrow: { calls: [], pausedUntil: 0 } };

const count = (calls: number[], since: number) => {
  let n = 0;
  for (let i = calls.length - 1; i >= 0 && calls[i] > since; i--) n++;
  return n;
};

const clock = (ms: number) => new Date(ms).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });

/**
 * Counts `accesses` calls for the provider, or throws BudgetError without counting when that would go over a limit.
 * `now` is for tests.
 */
export function spend(provider: WeatherProvider, accesses = 1, now = Date.now()): void {
  const ledger = ledgers[provider];
  ledger.calls = ledger.calls.filter((t) => t > now - DAY);
  const limit = LIMITS[provider];
  const name = provider === 'xweather' ? 'Xweather' : 'Tomorrow.io';
  if (ledger.pausedUntil > now) throw new BudgetError(`${name} asked the app to slow down. It is paused until ${clock(ledger.pausedUntil)}.`, ledger.pausedUntil);
  const windows: [number, number, string][] = [
    [MINUTE, limit.perMinute, 'per-minute'],
    [HOUR, limit.perHour, 'hourly'],
    [DAY, limit.perDay, 'daily'],
  ];
  for (const [length, max, label] of windows) {
    const used = count(ledger.calls, now - length);
    if (used + accesses > max) {
      // The window frees up when its oldest counted call drops out.
      const inWindow = ledger.calls.filter((t) => t > now - length);
      const retryAt = (inWindow[Math.min(inWindow.length - 1, used + accesses - max - 1)] ?? now) + length;
      throw new BudgetError(`${name} ${label} limit reached (${max}). Try again after ${clock(retryAt)}.`, retryAt);
    }
  }
  for (let i = 0; i < accesses; i++) ledger.calls.push(now);
}

/** After the provider answered 429: pause it. Uses Retry-After when given, otherwise 10 minutes. */
export function pause(provider: WeatherProvider, retryAfterSeconds: number | null, now = Date.now()): void {
  const wait = retryAfterSeconds && retryAfterSeconds > 0 ? Math.min(retryAfterSeconds, 24 * 3600) * 1000 : 10 * MINUTE;
  ledgers[provider].pausedUntil = now + wait;
}

export function usage(provider: WeatherProvider, configured: boolean, now = Date.now()): UsageView {
  const { calls } = ledgers[provider];
  return {
    provider,
    configured,
    usedLastMinute: count(calls, now - MINUTE),
    usedLastHour: count(calls, now - HOUR),
    usedToday: count(calls, now - DAY),
    limits: LIMITS[provider],
  };
}

/** For tests only. */
export function resetBudget(): void {
  for (const l of Object.values(ledgers)) {
    l.calls = [];
    l.pausedUntil = 0;
  }
  cache.clear();
}

// ---------------------------------------------------------------------------
// Cache
// ---------------------------------------------------------------------------

const cache = new Map<string, { until: number; value: Promise<unknown> }>();

/** Returns the cached answer for `key`, or runs `load` and keeps its answer for `minutes`. Failures are not kept. */
export function cached<T>(key: string, minutes: number, load: () => Promise<T>): Promise<T> {
  const hit = cache.get(key);
  if (hit && hit.until > Date.now()) return hit.value as Promise<T>;
  if (cache.size > 3000) cache.clear();
  const value = load();
  cache.set(key, { until: Date.now() + minutes * MINUTE, value });
  value.catch(() => cache.delete(key));
  return value;
}

/** True when the answer for `key` is already cached (so asking costs nothing). */
export const isCached = (key: string): boolean => (cache.get(key)?.until ?? 0) > Date.now();
