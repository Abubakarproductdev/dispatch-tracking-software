'use client';

import React from 'react';
import { AlertTriangle, CheckCircle2, Info, Truck } from 'lucide-react';
import type { TruckProfile } from '@/types/load';
import type { CompatibilityIssue } from '@/lib/compatibility';
import { EQUIPMENT_LABELS } from '@/lib/defaults';
import { formatCurrency } from '@/lib/calculations';

interface TruckSelectorStripProps {
  trucks: TruckProfile[];
  selectedCarrierFilter: string;
  selectedTruckId: string;
  onCarrierFilterChange: (carrier: string) => void;
  onTruckChange: (truckId: string) => void;
  onOpenTruckProfiles: () => void;
  /** null = shown somewhere else on the page. */
  compatibilityIssues: CompatibilityIssue[] | null;
}

export function TruckSelectorStrip({
  trucks,
  selectedCarrierFilter,
  selectedTruckId,
  onCarrierFilterChange,
  onTruckChange,
  onOpenTruckProfiles,
  compatibilityIssues,
}: TruckSelectorStripProps) {
  const carriers = Array.from(new Set(trucks.map((t) => t.carrierName))).sort();
  const filteredTrucks =
    selectedCarrierFilter === 'all'
      ? trucks
      : trucks.filter((t) => t.carrierName === selectedCarrierFilter);

  const selectedTruck =
    trucks.find((t) => t.id === selectedTruckId) ?? filteredTrucks[0] ?? null;

  const errorIssues = (compatibilityIssues ?? []).filter((i) => i.severity === 'error');
  const warningIssues = (compatibilityIssues ?? []).filter((i) => i.severity === 'warning');

  return (
    <div className="no-print border-b border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-900/70">
      <div className="mx-auto max-w-[1440px] px-4 py-3 sm:px-6">
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-12 lg:items-center">
          {/* Carrier & Truck selectors */}
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:col-span-5">
            <div>
              <label
                htmlFor="carrier-select"
                className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400"
              >
                Carrier / Client
              </label>
              <select
                id="carrier-select"
                value={selectedCarrierFilter}
                onChange={(e) => onCarrierFilterChange(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-medium text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                <option value="all">All Carriers ({trucks.length} trucks)</option>
                {carriers.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="truck-select"
                className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400"
              >
                Active Truck Profile
              </label>
              <select
                id="truck-select"
                value={selectedTruck?.id ?? ''}
                onChange={(e) => onTruckChange(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-semibold text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                {filteredTrucks.map((truck) => (
                  <option key={truck.id} value={truck.id}>
                    {truck.truckLabel} ({EQUIPMENT_LABELS[truck.equipment]})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Saved Truck Summary */}
          <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 lg:col-span-7 dark:border-slate-800 dark:bg-slate-950">
            {selectedTruck ? (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                  <span className="inline-flex items-center gap-1 font-bold text-slate-900 dark:text-white">
                    <Truck className="h-3.5 w-3.5 text-blue-600" />
                    {EQUIPMENT_LABELS[selectedTruck.equipment]}
                    {selectedTruck.lengthFeet ? ` • ${selectedTruck.lengthFeet} ft` : ''}
                  </span>
                  <span className="text-slate-600 dark:text-slate-300">
                    Max Payload:{' '}
                    <strong>
                      {selectedTruck.maxPayloadLbs
                        ? `${selectedTruck.maxPayloadLbs.toLocaleString()} lbs`
                        : '—'}
                    </strong>
                  </span>
                  <span className="text-slate-600 dark:text-slate-300">
                    Base: <strong>{selectedTruck.baseLocation || '—'}</strong>
                  </span>
                  <span className="text-slate-600 dark:text-slate-300">
                    Liftgate:{' '}
                    <strong>
                      {selectedTruck.hasLiftgate
                        ? `Yes${
                            selectedTruck.liftgateCapacityLbs
                              ? ` (${selectedTruck.liftgateCapacityLbs.toLocaleString()} lbs)`
                              : ''
                          }`
                        : 'No'}
                    </strong>
                  </span>
                  <span className="text-slate-600 dark:text-slate-300">
                    Pallet Jack: <strong>{selectedTruck.hasPalletJack ? 'Yes' : 'No'}</strong>
                  </span>
                  {selectedTruck.securementTools && (
                    <span className="text-slate-600 dark:text-slate-300">
                      Tools: <strong>{selectedTruck.securementTools}</strong>
                    </span>
                  )}
                  {selectedTruck.equipment === 'reefer' && (
                    <span className="text-blue-700 dark:text-blue-300">
                      Temp Range:{' '}
                      <strong>
                        {selectedTruck.reeferTempMinF ?? '?'}°F to{' '}
                        {selectedTruck.reeferTempMaxF ?? '?'}°F
                      </strong>
                    </span>
                  )}
                  <span className="text-slate-600 dark:text-slate-300">
                    Target:{' '}
                    <strong>
                      {selectedTruck.minTargetPerTotalMile
                        ? `${formatCurrency(selectedTruck.minTargetPerTotalMile)}/total mi`
                        : 'Not set'}
                    </strong>
                  </span>
                </div>
                <button
                  type="button"
                  onClick={onOpenTruckProfiles}
                  className="text-xs font-semibold text-blue-600 hover:underline dark:text-blue-400"
                >
                  Edit Profile
                </button>
              </div>
            ) : (
              <div className="text-xs text-slate-500">No truck profile selected.</div>
            )}
          </div>
        </div>

        {/* Compatibility Warnings */}
        {!compatibilityIssues ? null : compatibilityIssues.length > 0 ? (
          <div
            role="alert"
            className={`mt-2.5 rounded-lg border px-3 py-2 text-xs ${
              errorIssues.length > 0
                ? 'border-red-300 bg-red-50 text-red-900 dark:border-red-900/70 dark:bg-red-950/40 dark:text-red-200'
                : 'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-900/70 dark:bg-amber-950/40 dark:text-amber-200'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 font-bold">
              <span className="inline-flex items-center gap-1.5">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                Truck / Load Compatibility Warning ({errorIssues.length} mismatch
                {errorIssues.length === 1 ? '' : 'es'}
                {warningIssues.length > 0 ? `, ${warningIssues.length} check` : ''})
              </span>
              <span className="text-[11px] font-normal opacity-80">
                Compatibility check only — does not certify legal weight, axle, route, or regulatory compliance.
              </span>
            </div>
            <ul className="mt-1 list-disc space-y-0.5 pl-5">
              {compatibilityIssues.map((issue) => (
                <li key={issue.id}>
                  <strong>{issue.field}:</strong> {issue.message}
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50/70 px-3 py-1.5 text-xs text-emerald-900 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-200">
            <span className="inline-flex items-center gap-1.5 font-medium">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
              No truck/load mismatches detected based on entered fields.
            </span>
            <span className="inline-flex items-center gap-1 text-[11px] opacity-80">
              <Info className="h-3 w-3" />
              Compatibility check only — not a legal weight, axle, or compliance certification.
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
