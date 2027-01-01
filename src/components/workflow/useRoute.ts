'use client';

import { useState } from 'react';
import { useYourName } from '@/components/ui/useYourName';
import { fetchMiles, findPlace, planTripOnMap } from '@/lib/api';
import type { LoadEdit } from '@/lib/loadEdit';
import { cityOf, firstPickup, homeKey, lastDelivery, placesKey, stopAddress } from '@/lib/loads';
import { tripKey, tripStops } from '@/lib/routing/trip';
import { kindOf } from '@/lib/routing/trucks';
import type { FoundPlace, LoadFlow } from '@/types/flow';
import type { LoadPlan, RouteOption } from '@/types/loadRecord';
import type { LoadTools } from './parts';

const EMPTY_PLAN: LoadPlan = { decision: null, routes: [], chosenRouteId: null, mph: null, reload: null, reloadNote: '' };
const message = (e: unknown) => (e instanceof Error ? e.message : 'The route could not be worked out. Try again.');

/** Works out miles, time, tolls, hills and the way home, with real map data. */
export function useRoute({ load, truck, carrier, driver, change }: Pick<LoadTools, 'load' | 'truck' | 'carrier' | 'driver' | 'change'>) {
  const [yourName] = useYourName();
  const [working, setWorking] = useState(false);
  const [problem, setProblem] = useState('');
  const [note, setNote] = useState('');

  /** Gives back what it saved on the load, or null when the route could not be worked out. */
  const work = async (): Promise<LoadEdit | null> => {
    if (!load) return null;
    setProblem('');
    setNote('');
    const bare = load.call.stops.find((s) => !cityOf(s) && !s.zip.trim());
    if (bare || !firstPickup(load) || !lastDelivery(load)) {
      setProblem(`Type the ${bare?.type ?? 'pickup and delivery'} city first.`);
      return null;
    }
    setWorking(true);
    let saved: LoadEdit | null = null;
    try {
      // 1. Find every stop on the map, for its time zone and its place.
      const places: LoadFlow['places'] = {};
      await Promise.all(load.call.stops.map(async (s) => {
        const text = stopAddress(s);
        const known: FoundPlace | null | undefined = load.flow!.places[text.toLowerCase()] ?? (await findPlace(text));
        if (!known) throw new Error(`“${text}” was not found on the map. Check the city and the state.`);
        places[text.toLowerCase()] = { label: known.label, exact: known.exact, lat: known.lat, lon: known.lon, timeZone: known.timeZone };
      }));
      const stops = load.call.stops.map((s) => ({ ...s, timeZone: places[stopAddress(s).toLowerCase()].timeZone }));

      // 2. The route. Without the truck's place it starts at the pickup, and the empty miles stay unknown.
      const kind = kindOf(truck?.equipment ?? load.call.loadBasics.equipmentRequired);
      const typed = load.call.miles.currentTruckLocation.trim();
      const from = typed || stopAddress(firstPickup(load)!);
      const driveHoursLeft = load.flow!.driveHoursLeft;
      const free = truck?.availability?.availableAt ? Date.parse(truck.availability.availableAt) : NaN;
      const answer = await planTripOnMap({
        key: tripKey({ stops }, from, kind, driveHoursLeft), kind, from, driveHoursLeft, costPerMile: carrier?.costPerMile?.perMile ?? null, by: yourName.trim() || 'Dispatcher', stops: tripStops(stops),
        size: truck ? { heightIn: truck.roadHeightIn, widthIn: truck.roadWidthIn, lengthFt: truck.roadLengthFt, grossLbs: truck.roadGrossLbs, axles: truck.axleCount } : { heightIn: null, widthIn: null, lengthFt: null, grossLbs: null, axles: null },
        leaveAt: Number.isFinite(free) && free > Date.now() ? free : null, hazmat: load.call.loadBasics.hazmat === 'yes',
      });
      const best = answer.routes[0];
      const routes: RouteOption[] = answer.routes.map((r) => ({ id: r.id, name: r.name, via: '', miles: r.miles, tolls: r.facts.tollHigh, weather: r.weather, facts: r.facts }));

      // 3. From the last delivery to the driver's home. A problem here does not spoil the rest.
      const base = driver?.homeBase.trim() ?? '';
      let home: LoadFlow['home'] = null;
      if (base) {
        try {
          const way = await fetchMiles(stopAddress(lastDelivery(load)!), base, kind);
          home = { key: homeKey(load, base), miles: way.miles, minutes: way.minutes };
        } catch (e) {
          setNote(`The way home was not worked out: ${message(e)}`);
        }
      }

      const save: LoadEdit = (l) => {
        // Typed while the map was working: only take the time zones of stops that are still the same.
        const zoned = l.call.stops.map((s) => ({ ...s, timeZone: places[stopAddress(s).toLowerCase()]?.timeZone ?? s.timeZone }));
        const miles = { ...l.call.miles, deadheadToPickup: typed ? answer.trip.emptyMiles : null, loadedMiles: best.miles, mileageSource: 'Route map' as const, mileageCheckedAt: answer.trip.at };
        return {
          call: { ...l.call, stops: zoned, miles }, plan: { ...EMPTY_PLAN, ...l.plan, trip: answer.trip, routes, chosenRouteId: best.id, mph: null }, routePlan: best.weather,
          flow: { ...l.flow!, places: { ...l.flow!.places, ...places }, home, routeKey: placesKey({ call: load.call }) },
        };
      };
      change(save);
      saved = save;
    } catch (e) {
      setProblem(message(e));
    }
    setWorking(false);
    return saved;
  };
  return { work, working, problem, note };
}
