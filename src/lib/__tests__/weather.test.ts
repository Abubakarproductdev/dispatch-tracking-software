import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clockAt, planTrip } from '../hos';
import { alertsAt, compare, crosswind, estimateEtas, isWinterMonth, recommendations, risksFrom, viewRoute, weatherAt } from '../weather/analyze';
import { BudgetError, LIMITS, pause, resetBudget, spend, usage } from '../weather/budget';
import { readTomorrowCode, readTomorrowDay, readTomorrowHour, readXweatherAlert, readXweatherCode, readXweatherPeriod } from '../weather/parse';
import { placeQuery, readCoordinates, spreadPick } from '../weather/providers';
import type { PointWeather, ProviderReport, WxHour } from '@/types/weather';

const HOUR = 3_600_000;
const T0 = Date.parse('2026-12-21T15:00:00Z');

const hour = (patch: Partial<WxHour> = {}): WxHour => ({
  at: new Date(T0).toISOString(), text: 'Clear', icon: 'clear', precip: 'none', heavy: false, tempF: 40, feelsF: 40, windMph: 5, gustMph: 10,
  windDirDeg: 270, visibilityMi: 10, precipChance: 0, snowIn: 0, iceIn: 0, fog: false, ...patch,
});
const report = (provider: 'xweather' | 'tomorrow', hours: WxHour[], extra: Partial<ProviderReport> = {}): ProviderReport => ({
  provider, ok: true, error: null, fetchedAt: new Date(T0).toISOString(), now: hours[0] ?? null, hourly: hours, daily: [], alerts: provider === 'xweather' ? [] : null, road: null, ...extra,
});
const point = (lat: number, lon: number, x: ProviderReport, t: ProviderReport, elevationFt: number | null = 500): PointWeather => ({
  waypoint: { label: 'P', query: '', lat, lon, name: 'Somewhere, CO', timeZone: 'America/Denver', elevationFt }, xweather: x, tomorrow: t,
});

// --- parsing -----------------------------------------------------------------

test('xweather codes: coverage:intensity:weather', () => {
  assert.deepEqual(readXweatherCode('C:H:S'), { precip: 'snow', heavy: true, fog: false, cloudy: false });
  assert.equal(readXweatherCode('::ZR').precip, 'freezing_rain');
  assert.equal(readXweatherCode('::F').fog, true);
  assert.equal(readXweatherCode('::SC').precip, 'none');
});

test('xweather period → hour in UTC with US units', () => {
  const h = readXweatherPeriod({ dateTimeISO: '2026-12-21T09:00:00-07:00', tempF: 28.4, windSpeedMPH: 12, windGustMPH: 31, weatherPrimary: 'Light Snow', weatherPrimaryCoded: 'S:L:S', snowIN: 0.4, visibilityMI: 2.25 });
  assert.ok(h);
  assert.equal(h.at, '2026-12-21T16:00:00.000Z');
  assert.equal(h.tempF, 28);
  assert.equal(h.icon, 'snow');
  assert.equal(h.visibilityMi, 2.3);
  assert.equal(h.feelsF, null);
});

test('xweather alert: level from the name', () => {
  const a = readXweatherAlert({ details: { name: 'WINTER STORM WARNING', body: 'Heavy  snow\nexpected.' }, timestamps: { beginsISO: '2026-12-21T10:00:00-07:00', expiresISO: '2026-12-22T10:00:00-07:00' } });
  assert.deepEqual([a?.title, a?.level, a?.text], ['Winter Storm Warning', 'warning', 'Heavy snow expected.']);
  assert.equal(readXweatherAlert({ details: { name: 'Wind Advisory' } })?.level, 'advisory');
});

test('tomorrow.io: codes and freezing-rain intensity win over a milder code', () => {
  assert.equal(readTomorrowCode(6201).heavy, true);
  assert.equal(readTomorrowCode(7000).precip, 'sleet');
  const h = readTomorrowHour({ time: '2026-12-21T15:00:00Z', values: { weatherCode: 4001, freezingRainIntensity: 0.02, temperature: 31 } });
  assert.equal(h?.precip, 'freezing_rain');
  assert.equal(h?.icon, 'ice');
});

test('tomorrow.io daily entry is dated at the place, not in UTC', () => {
  const d = readTomorrowDay({ time: '2026-12-21T07:00:00Z', values: { temperatureMin: 3, temperatureMax: 20, weatherCodeMax: 5101, snowAccumulationSum: 5.2 } }, 'America/Denver');
  assert.deepEqual([d?.date, d?.precip, d?.snowIn], ['2026-12-21', 'snow', 5.2]);
});

test('place text: ZIP or city,ST for Xweather; coordinates read', () => {
  assert.equal(placeQuery('1200 Main St, Fort Worth, TX 76102'), '76102');
  assert.equal(placeQuery('Fort Worth, TX'), 'fort worth,tx');
  assert.equal(placeQuery('Salt Lake City UT'), 'salt lake city,ut');
  assert.deepEqual(readCoordinates('39.74, -104.99'), { lat: 39.74, lon: -104.99 });
  assert.equal(readCoordinates('Denver, CO'), null);
  assert.equal(readCoordinates('99, 10'), null);
});

test('tomorrow.io picks first, last and evenly spread waypoints', () => {
  assert.deepEqual(spreadPick(5, 8), [0, 1, 2, 3, 4]);
  const pick = spreadPick(20, 8);
  assert.equal(pick.length, 8);
  assert.deepEqual([pick[0], pick[7]], [0, 19]);
});

// --- budget ------------------------------------------------------------------

test('budget refuses before a limit is passed and counts nothing then', () => {
  resetBudget();
  // Spaced 2 minutes apart, so the per-minute limit never matters.
  for (let i = 0; i < LIMITS.tomorrow.perHour; i++) spend('tomorrow', 1, T0 + i * 2 * 60_000);
  assert.throws(() => spend('tomorrow', 1, T0 + 50 * 60_000), BudgetError);
  assert.equal(usage('tomorrow', true, T0 + 50 * 60_000).usedLastHour, LIMITS.tomorrow.perHour);
  // An hour after the first call one slot is free again.
  spend('tomorrow', 1, T0 + HOUR + 1);
  resetBudget();
});

test('budget: a route counts every place, and a 429 pauses the provider', () => {
  resetBudget();
  assert.throws(() => spend('xweather', LIMITS.xweather.perMinute + 1, T0), /per-minute/);
  spend('xweather', 5, T0);
  assert.equal(usage('xweather', true, T0).usedLastMinute, 5);
  pause('xweather', 120, T0);
  assert.throws(() => spend('xweather', 1, T0 + 60_000), /paused/);
  spend('xweather', 1, T0 + 121_000);
  resetBudget();
});

// --- analysis ----------------------------------------------------------------

test('weather at a time: current first, then hourly, then the daily forecast', () => {
  const later = hour({ at: new Date(T0 + 5 * HOUR).toISOString(), text: 'Snow' });
  const r = report('tomorrow', [hour(), later], { daily: [{ date: '2026-12-23', text: 'Cold', icon: 'clear', precip: 'none', minF: -12, maxF: 5, precipChance: 0, snowIn: 0, iceIn: 0, windMaxMph: 10, gustMaxMph: 15, visibilityMinMi: 10 }] });
  assert.equal(weatherAt(r, T0 + 10 * 60_000, 'America/Denver', T0)?.kind, 'current');
  assert.equal(weatherAt(r, T0 + 5.5 * HOUR, 'America/Denver', T0)?.hour?.text, 'Snow');
  assert.equal(weatherAt(r, Date.parse('2026-12-23T18:00:00Z'), 'America/Denver', T0)?.kind, 'daily');
  assert.equal(weatherAt(r, T0 + 30 * 24 * HOUR, 'America/Denver', T0), null);
  assert.equal(weatherAt({ ...r, ok: false }, T0, null, T0), null);
});

test('risks: freezing rain is red, cold wet road is possible black ice, mountains flagged', () => {
  const opts = { elevationFt: 6000, headingDeg: null };
  const ice = risksFrom({ kind: 'hourly', hour: hour({ precip: 'freezing_rain', text: 'Freezing rain', tempF: 30 }), day: null }, 'Tomorrow.io', opts);
  assert.ok(ice.some((r) => r.kind === 'ice' && r.level === 'red'));
  assert.ok(ice.some((r) => r.kind === 'mountain'));
  const wet = risksFrom({ kind: 'hourly', hour: hour({ tempF: 33, precipChance: 60, precip: 'rain', text: 'Rain' }), day: null }, 'Xweather', { elevationFt: 300, headingDeg: null });
  assert.deepEqual(wet.map((r) => r.kind), ['black_ice']);
  const calm = risksFrom({ kind: 'hourly', hour: hour(), day: null }, 'Xweather', { elevationFt: 300, headingDeg: null });
  assert.equal(calm.length, 0);
});

test('risks: wind, crosswind, visibility and cold limits', () => {
  assert.equal(crosswind(0, 90, 40), 40);
  assert.equal(crosswind(0, 180, 40), 0);
  const r = risksFrom({ kind: 'hourly', hour: hour({ windMph: 35, gustMph: 52, windDirDeg: 90, visibilityMi: 0.2, tempF: -15, fog: true }), day: null }, 'Xweather', { elevationFt: 0, headingDeg: 0 });
  const kinds = Object.fromEntries(r.map((x) => [x.kind, x.level]));
  // Freezing fog can glaze the road, so it also counts as possible black ice.
  assert.deepEqual(kinds, { black_ice: 'amber', wind: 'red', crosswind: 'red', visibility: 'red', cold: 'red' });
});

test('compare: flags providers that disagree on freezing, type or wind', () => {
  const x = { kind: 'hourly' as const, hour: hour({ tempF: 31, precip: 'snow', text: 'Snow', windMph: 10 }), day: null };
  const t = { kind: 'hourly' as const, hour: hour({ tempF: 35, precip: 'rain', text: 'Rain', windMph: 25 }), day: null };
  assert.deepEqual(compare(x, t).map((d) => d.label), ['Above or below freezing', 'Type of weather', 'Wind']);
  assert.deepEqual(compare(x, null), []);
});

test('route view: one provider failing still shows the other, and says what is missing', () => {
  const bad: ProviderReport = { provider: 'tomorrow', ok: false, error: 'limit reached', fetchedAt: null, now: null, hourly: [], daily: [], alerts: null, road: null };
  const x = report('xweather', [hour({ precip: 'snow', text: 'Snow', heavy: true })], {
    alerts: [{ title: 'Winter Storm Warning', level: 'warning', starts: null, ends: new Date(T0 + 10 * HOUR).toISOString(), text: '' }],
    road: [{ at: new Date(T0).toISOString(), summary: 'RED' }],
  });
  const [v] = viewRoute([point(39.7, -105, x, bad)], [T0], T0);
  assert.equal(v.level, 'red');
  assert.deepEqual(v.missing, ['tomorrow']);
  assert.ok(v.risks.some((r) => r.kind === 'alert'));
  assert.ok(v.risks.some((r) => r.kind === 'road_index'));
  assert.ok(recommendations([v], T0).some((s) => /chain-law/.test(s)));
});

test('the same risk from both providers counts once', () => {
  const snow = hour({ precip: 'snow', text: 'Snow' });
  const [v] = viewRoute([point(39.7, -105, report('xweather', [snow]), report('tomorrow', [snow]))], [T0], T0);
  const snowRisks = v.risks.filter((r) => r.kind === 'snow');
  assert.equal(snowRisks.length, 1);
  assert.equal(snowRisks[0].source, 'Xweather and Tomorrow.io');
});

test('alerts cover the time the truck is there', () => {
  const a = { title: 'Wind Advisory', level: 'advisory' as const, starts: new Date(T0 + 5 * HOUR).toISOString(), ends: new Date(T0 + 8 * HOUR).toISOString(), text: '' };
  assert.equal(alertsAt([a], T0).length, 0);
  assert.equal(alertsAt([a], T0 + 6 * HOUR).length, 1);
  assert.equal(alertsAt(null, T0).length, 0);
});

test('winter months are December, January and February at the place', () => {
  assert.equal(isWinterMonth(Date.parse('2026-12-21T12:00:00Z')), true);
  assert.equal(isWinterMonth(Date.parse('2026-03-01T12:00:00Z'), 'America/Denver'), false);
  // Midnight UTC on March 1 is still February in Denver.
  assert.equal(isWinterMonth(Date.parse('2026-03-01T03:00:00Z'), 'America/Denver'), true);
});

// --- arrival times -------------------------------------------------------------

test('ETAs: typed miles win, missing ones come from the straight line', () => {
  const pts = [{ lat: 39.74, lon: -104.99 }, { lat: 41.14, lon: -104.82 }, { lat: 41.14, lon: -104.82 }];
  const r = estimateEtas({ points: pts, departAt: T0, mph: 50, legMiles: [100, null], stopMinutes: [0, 60, 0], fixed: [null, null, null] });
  assert.deepEqual(r.estimatedLegs, [false, true]);
  assert.equal(r.etas[1], T0 + 2 * HOUR);
  assert.equal(r.etas[2], T0 + 3 * HOUR); // 1 hour at the stop, 0 miles after it
});

test('ETAs: a time typed by hand wins and the clock carries on from it', () => {
  const pts = [{ lat: 0, lon: 0 }, { lat: 0, lon: 1 }, { lat: 0, lon: 2 }];
  const fixed = T0 + 10 * HOUR;
  const r = estimateEtas({ points: pts, departAt: T0, mph: 50, legMiles: [100, 50], stopMinutes: [0, 0, 0], fixed: [null, fixed, null] });
  assert.equal(r.etas[1], fixed);
  assert.equal(r.etas[2], fixed + HOUR);
});

test('ETAs: the hours planner adds the 10-hour rest on a long run', () => {
  const pts = [{ lat: 0, lon: 0 }, { lat: 0, lon: 1 }];
  const planner = (minutes: number, depart: number, work: { atDrive: number; minutes: number }[]) => {
    const plan = planTrip(minutes, depart, { drive: null, duty: null, cycle: null }, work);
    return (m: number) => clockAt(plan, m);
  };
  const r = estimateEtas({ points: pts, departAt: T0, mph: 50, legMiles: [800], stopMinutes: [0, 0], fixed: [null, null], planTrip: planner });
  // 16 h driving + 30 min break + 10 h rest
  assert.equal(r.etas[1], T0 + 26.5 * HOUR);
});
