'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import { truckText } from '@/lib/carrierSummary';
import { loadName } from '@/lib/loads';
import { DeleteCarrier, DeleteDriver, DeleteLoad, DeleteTruck, carrierName, driverName, truckName } from './Deletes';
import { useWorkspace } from './Workspace';

const selectClass = 'min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-900 sm:w-auto sm:min-w-44 sm:max-w-72 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100';

/** On top of every tab: which carrier and load the tabs are working with. */
export function ActiveBar() {
  const w = useWorkspace();
  const trucks = w.trucks.filter((t) => t.carrierId === w.active.carrierId);
  const drivers = w.drivers.filter((d) => d.carrierId === w.active.carrierId);
  const pick = (name: string, value: string | null, set: (id: string | null) => void, options: { id: string; label: string }[], none: string, del: ReactNode) => (
    <div className="flex w-full items-end sm:w-auto">
    <label className="flex min-w-0 flex-1 flex-col text-xs text-slate-600 dark:text-slate-300">
      {name}
      <select value={value ?? ''} onChange={(e) => set(e.target.value || null)} className={selectClass}>
        <option value="">{none}</option>
        {options.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
      </select>
    </label>
    {del}
    </div>
  );
  return (
    <div className="no-print flex flex-wrap items-end gap-3 border-b border-slate-200 bg-white px-4 py-2 sm:px-6 dark:border-slate-800 dark:bg-slate-900" role="region" aria-label="Active carrier and load">
      {w.problem ? <p role="alert" className="py-2 text-sm text-red-700 dark:text-red-400">Your saved carriers could not be opened: {w.problem}</p> : !w.ready ? <p className="py-4 text-sm text-slate-500">Opening your carriers…</p> : (
        <>
          {pick('Active carrier', w.active.carrierId, (carrierId) => w.choose({ carrierId }), w.carriers.map((c) => ({ id: c.id, label: carrierName(c) })), 'No carrier picked', w.carrier && <DeleteCarrier icon carrier={w.carrier} />)}
          {trucks.length > 1 && pick('Truck', w.active.truckId, (truckId) => w.choose({ truckId }), trucks.map((t) => ({ id: t.id, label: truckName(t) })), 'No truck picked', w.truck && <DeleteTruck icon truck={w.truck} />)}
          {drivers.length > 1 && pick('Driver', w.active.driverId, (driverId) => w.choose({ driverId }), drivers.map((d) => ({ id: d.id, label: driverName(d) })), 'No driver picked', w.driver && <DeleteDriver icon driver={w.driver} />)}
          {pick('Active load', w.active.loadId, (loadId) => w.choose({ loadId }), w.loads.map((l) => ({ id: l.id, label: loadName(l) })), 'No load picked', w.load && <DeleteLoad icon load={w.load} />)}
          <p className="pb-3 text-sm text-slate-600 dark:text-slate-300">
            {w.truck ? truckText(w.truck) : w.carrier ? (trucks.length ? 'Pick a truck' : 'Truck unknown') : w.carriers.length === 0 ? <Link href="/carriers" className="font-semibold text-blue-700 underline dark:text-blue-300">Add your first carrier</Link> : ''}
            {w.carrier?.costPerMile && ` · costs $${w.carrier.costPerMile.perMile.toFixed(2)} a mile`}
          </p>
          {w.saving.is === 'failed' ? (
            <p role="alert" className="ml-auto flex items-center gap-2 pb-1 text-sm text-red-700 dark:text-red-400">
              Not saved: {w.saving.why}
              <button type="button" onClick={w.retrySaving} className="min-h-[36px] rounded-lg border border-red-300 px-3 font-semibold">Save again</button>
            </p>
          ) : (
            <p role="status" className="ml-auto pb-3 text-sm text-slate-500 dark:text-slate-400">{w.saving.is === 'saving' ? 'Saving…' : w.saving.is === 'saved' ? 'Saved' : ''}</p>
          )}
        </>
      )}
    </div>
  );
}
