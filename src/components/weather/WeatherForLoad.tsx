'use client';

import { useWorkspace } from '@/components/workspace/Workspace';
import { cityOf, loadName, milesOf, placesKey } from '@/lib/loads';
import { RouteWeatherPanel } from './RouteWeatherPanel';

/** Route Weather with the places of the active load filled in. Every place can still be changed. */
export function WeatherForLoad() {
  const { load } = useWorkspace();
  const known = load?.call.stops.some((s) => cityOf(s) || s.zip.trim());
  if (!load || !known) return <RouteWeatherPanel />;
  const miles = milesOf(load);
  return (
    <>
      <p className="mb-3 text-sm">Filled in from load <strong>{loadName(load)}</strong>. Add the cities on the way.</p>
      <RouteWeatherPanel key={load.id + placesKey(load)} stops={load.call.stops} truckLocation={load.call.miles.currentTruckLocation} typedLoadedMiles={miles.loaded} deadheadMiles={miles.empty} />
    </>
  );
}
