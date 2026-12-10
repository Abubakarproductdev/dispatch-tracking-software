'use client';

import React, { useState } from 'react';
import { Plus, Trash2, Truck, X, RotateCcw } from 'lucide-react';
import type { EquipmentType, TruckProfile } from '@/types/load';
import {
  DEFAULT_TRUCK_PROFILES,
  EQUIPMENT_LABELS,
  createId,
} from '@/lib/defaults';
import {
  FieldLabel,
  inputClassName,
  parseNumericInput,
} from '@/components/ui/Controls';

interface TruckProfilesModalProps {
  open: boolean;
  profiles: TruckProfile[];
  activeTruckId: string;
  onClose: () => void;
  onSaveProfiles: (next: TruckProfile[]) => void;
  onSelectTruck: (truckId: string) => void;
}

function createBlankProfile(): TruckProfile {
  return {
    id: createId('truck'),
    carrierName: '',
    truckLabel: '',
    equipment: 'dry_van',
    lengthFeet: 53,
    interiorLengthIn: 636,
    interiorWidthIn: 101,
    interiorHeightIn: 110,
    maxPayloadLbs: 45000,
    gvwrLbs: 80000,
    hasLiftgate: false,
    liftgateCapacityLbs: null,
    hasPalletJack: false,
    palletSpaces: 26,
    hasStrapsOrLoadBars: true,
    hasTarpsAndChains: false,
    securementTools: '',
    reeferTempMinF: null,
    reeferTempMaxF: null,
    hazmatCertified: false,
    baseLocation: '',
    maxRadiusOrLanes: '',
    returnHomeNote: '',
    minTargetPerTotalMile: 2.35,
    operatingCostPerMile: 1.65,
  };
}

export function TruckProfilesModal({
  open,
  profiles,
  activeTruckId,
  onClose,
  onSaveProfiles,
  onSelectTruck,
}: TruckProfilesModalProps) {
  const [editing, setEditing] = useState<TruckProfile | null>(null);
  const [errorMsg, setErrorMsg] = useState('');

  if (!open) return null;

  const startEdit = (profile: TruckProfile) => {
    setErrorMsg('');
    setEditing({ ...profile });
  };

  const startNew = () => {
    setErrorMsg('');
    setEditing(createBlankProfile());
  };

  const handleSave = () => {
    if (!editing) return;
    if (!editing.carrierName.trim() || !editing.truckLabel.trim()) {
      setErrorMsg('Carrier name and Truck label are required.');
      return;
    }
    const exists = profiles.some((p) => p.id === editing.id);
    const next = exists
      ? profiles.map((p) => (p.id === editing.id ? editing : p))
      : [...profiles, editing];
    onSaveProfiles(next);
    onSelectTruck(editing.id);
    setEditing(null);
  };

  const handleDelete = (id: string) => {
    if (profiles.length <= 1) {
      setErrorMsg('Keep at least one truck profile.');
      return;
    }
    const next = profiles.filter((p) => p.id !== id);
    onSaveProfiles(next);
    if (activeTruckId === id) {
      onSelectTruck(next[0].id);
    }
    if (editing?.id === id) {
      setEditing(null);
    }
  };

  const handleResetDefaults = () => {
    onSaveProfiles(DEFAULT_TRUCK_PROFILES);
    onSelectTruck(DEFAULT_TRUCK_PROFILES[0].id);
    setEditing(null);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Truck Profiles Manager"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
    >
      <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <Truck className="h-5 w-5 text-blue-600" />
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Truck Profiles ({profiles.length})
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Store truck dimensions, payload limits, tools, and carrier target $/mile locally in this browser.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          {errorMsg && (
            <div className="mb-3 rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-xs font-semibold text-red-800 dark:border-red-900 dark:bg-red-950/50 dark:text-red-200">
              {errorMsg}
            </div>
          )}

          {!editing ? (
            <>
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={startNew}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700"
                >
                  <Plus className="h-4 w-4" />
                  Add New Truck Profile
                </button>
                <button
                  type="button"
                  onClick={handleResetDefaults}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Restore Sample Trucks
                </button>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {profiles.map((truck) => {
                  const isActive = truck.id === activeTruckId;
                  return (
                    <div
                      key={truck.id}
                      className={`rounded-xl border p-3.5 ${
                        isActive
                          ? 'border-blue-500 bg-blue-50/50 dark:border-blue-600 dark:bg-blue-950/30'
                          : 'border-slate-200 bg-slate-50/60 dark:border-slate-800 dark:bg-slate-950/50'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="text-xs font-semibold text-blue-700 dark:text-blue-400">
                            {truck.carrierName}
                          </div>
                          <div className="text-sm font-bold text-slate-900 dark:text-white">
                            {truck.truckLabel}
                          </div>
                        </div>
                        {isActive && (
                          <span className="rounded-full bg-blue-600 px-2 py-0.5 text-[10px] font-bold text-white">
                            Active
                          </span>
                        )}
                      </div>

                      <div className="mt-2 space-y-1 text-xs text-slate-600 dark:text-slate-300">
                        <div>
                          {EQUIPMENT_LABELS[truck.equipment]} •{' '}
                          {truck.lengthFeet ?? '—'} ft • Max Payload:{' '}
                          {truck.maxPayloadLbs?.toLocaleString() ?? '—'} lbs
                        </div>
                        <div>
                          Base: {truck.baseLocation || '—'} • Target:{' '}
                          <strong>
                            {truck.minTargetPerTotalMile !== null
                              ? `$${truck.minTargetPerTotalMile.toFixed(2)}/mi`
                              : '—'}
                          </strong>
                        </div>
                        <div className="text-[11px] text-slate-500">
                          Liftgate: {truck.hasLiftgate ? 'Yes' : 'No'} | Pallet Jack:{' '}
                          {truck.hasPalletJack ? 'Yes' : 'No'} | Hazmat:{' '}
                          {truck.hazmatCertified ? 'Yes' : 'No'}
                        </div>
                      </div>

                      <div className="mt-3 flex items-center justify-between border-t border-slate-200 pt-2.5 dark:border-slate-800">
                        <button
                          type="button"
                          onClick={() => {
                            onSelectTruck(truck.id);
                            onClose();
                          }}
                          className="text-xs font-semibold text-blue-600 hover:underline dark:text-blue-400"
                        >
                          Use This Truck
                        </button>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => startEdit(truck)}
                            className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(truck.id)}
                            aria-label={`Delete ${truck.truckLabel}`}
                            className="rounded-md p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          ) : (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Edit Truck Profile
                </h3>
                <button
                  type="button"
                  onClick={() => setEditing(null)}
                  className="text-xs font-semibold text-slate-500 hover:underline"
                >
                  Cancel
                </button>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <FieldLabel label="Carrier / Client Name" required />
                  <input
                    type="text"
                    value={editing.carrierName}
                    onChange={(e) =>
                      setEditing({ ...editing, carrierName: e.target.value })
                    }
                    className={inputClassName}
                  />
                </div>
                <div>
                  <FieldLabel label="Truck Label / Unit #" required />
                  <input
                    type="text"
                    value={editing.truckLabel}
                    onChange={(e) =>
                      setEditing({ ...editing, truckLabel: e.target.value })
                    }
                    placeholder="e.g., Unit 104 — 24ft Box Truck"
                    className={inputClassName}
                  />
                </div>
                <div>
                  <FieldLabel label="Equipment Category" />
                  <select
                    value={editing.equipment}
                    onChange={(e) =>
                      setEditing({
                        ...editing,
                        equipment: e.target.value as EquipmentType,
                      })
                    }
                    className={inputClassName}
                  >
                    {(Object.keys(EQUIPMENT_LABELS) as EquipmentType[]).map(
                      (k) => (
                        <option key={k} value={k}>
                          {EQUIPMENT_LABELS[k]}
                        </option>
                      )
                    )}
                  </select>
                </div>

                <div>
                  <FieldLabel label="Truck / Trailer Length (ft)" />
                  <input
                    type="number"
                    inputMode="numeric"
                    value={editing.lengthFeet ?? ''}
                    onChange={(e) =>
                      setEditing({
                        ...editing,
                        lengthFeet: parseNumericInput(e.target.value),
                      })
                    }
                    className={inputClassName}
                  />
                </div>
                <div>
                  <FieldLabel label="Max Payload (lbs)" />
                  <input
                    type="number"
                    inputMode="numeric"
                    value={editing.maxPayloadLbs ?? ''}
                    onChange={(e) =>
                      setEditing({
                        ...editing,
                        maxPayloadLbs: parseNumericInput(e.target.value),
                      })
                    }
                    className={inputClassName}
                  />
                </div>
                <div>
                  <FieldLabel label="GVWR (lbs)" />
                  <input
                    type="number"
                    inputMode="numeric"
                    value={editing.gvwrLbs ?? ''}
                    onChange={(e) =>
                      setEditing({
                        ...editing,
                        gvwrLbs: parseNumericInput(e.target.value),
                      })
                    }
                    className={inputClassName}
                  />
                </div>

                <div>
                  <FieldLabel label="Interior Length (in)" />
                  <input
                    type="number"
                    inputMode="numeric"
                    value={editing.interiorLengthIn ?? ''}
                    onChange={(e) =>
                      setEditing({
                        ...editing,
                        interiorLengthIn: parseNumericInput(e.target.value),
                      })
                    }
                    className={inputClassName}
                  />
                </div>
                <div>
                  <FieldLabel label="Interior Width (in)" />
                  <input
                    type="number"
                    inputMode="numeric"
                    value={editing.interiorWidthIn ?? ''}
                    onChange={(e) =>
                      setEditing({
                        ...editing,
                        interiorWidthIn: parseNumericInput(e.target.value),
                      })
                    }
                    className={inputClassName}
                  />
                </div>
                <div>
                  <FieldLabel label="Interior Height (in)" />
                  <input
                    type="number"
                    inputMode="numeric"
                    value={editing.interiorHeightIn ?? ''}
                    onChange={(e) =>
                      setEditing({
                        ...editing,
                        interiorHeightIn: parseNumericInput(e.target.value),
                      })
                    }
                    className={inputClassName}
                  />
                </div>

                <div>
                  <FieldLabel label="Pallet Spaces" />
                  <input
                    type="number"
                    inputMode="numeric"
                    value={editing.palletSpaces ?? ''}
                    onChange={(e) =>
                      setEditing({
                        ...editing,
                        palletSpaces: parseNumericInput(e.target.value),
                      })
                    }
                    className={inputClassName}
                  />
                </div>
                <div>
                  <FieldLabel label="Carrier Min Target ($/Total Mi)" />
                  <input
                    type="number"
                    inputMode="decimal"
                    step="0.01"
                    value={editing.minTargetPerTotalMile ?? ''}
                    onChange={(e) =>
                      setEditing({
                        ...editing,
                        minTargetPerTotalMile: parseNumericInput(
                          e.target.value
                        ),
                      })
                    }
                    className={inputClassName}
                  />
                </div>
                <div>
                  <FieldLabel label="Operating Cost ($/Mi) — Optional" />
                  <input
                    type="number"
                    inputMode="decimal"
                    step="0.01"
                    value={editing.operatingCostPerMile ?? ''}
                    onChange={(e) =>
                      setEditing({
                        ...editing,
                        operatingCostPerMile: parseNumericInput(e.target.value),
                      })
                    }
                    className={inputClassName}
                  />
                </div>

                <div>
                  <FieldLabel label="Base / Home Location" />
                  <input
                    type="text"
                    value={editing.baseLocation}
                    onChange={(e) =>
                      setEditing({ ...editing, baseLocation: e.target.value })
                    }
                    placeholder="Chicago, IL"
                    className={inputClassName}
                  />
                </div>
                <div>
                  <FieldLabel label="Max Radius / Preferred Lanes" />
                  <input
                    type="text"
                    value={editing.maxRadiusOrLanes}
                    onChange={(e) =>
                      setEditing({
                        ...editing,
                        maxRadiusOrLanes: e.target.value,
                      })
                    }
                    className={inputClassName}
                  />
                </div>
                <div>
                  <FieldLabel label="Return-Home Requirement" />
                  <input
                    type="text"
                    value={editing.returnHomeNote}
                    onChange={(e) =>
                      setEditing({ ...editing, returnHomeNote: e.target.value })
                    }
                    className={inputClassName}
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
                  <input
                    type="checkbox"
                    checked={editing.hasLiftgate}
                    onChange={(e) =>
                      setEditing({ ...editing, hasLiftgate: e.target.checked })
                    }
                    className="h-4 w-4 rounded border-slate-300 text-blue-600"
                  />
                  Has Liftgate
                </label>
                {editing.hasLiftgate && (
                  <div>
                    <FieldLabel label="Liftgate Capacity (lbs)" />
                    <input
                      type="number"
                      inputMode="numeric"
                      value={editing.liftgateCapacityLbs ?? ''}
                      onChange={(e) =>
                        setEditing({
                          ...editing,
                          liftgateCapacityLbs: parseNumericInput(
                            e.target.value
                          ),
                        })
                      }
                      className={inputClassName}
                    />
                  </div>
                )}
                <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
                  <input
                    type="checkbox"
                    checked={editing.hasPalletJack}
                    onChange={(e) =>
                      setEditing({
                        ...editing,
                        hasPalletJack: e.target.checked,
                      })
                    }
                    className="h-4 w-4 rounded border-slate-300 text-blue-600"
                  />
                  Has Pallet Jack
                </label>
                <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
                  <input
                    type="checkbox"
                    checked={editing.hasStrapsOrLoadBars}
                    onChange={(e) =>
                      setEditing({
                        ...editing,
                        hasStrapsOrLoadBars: e.target.checked,
                      })
                    }
                    className="h-4 w-4 rounded border-slate-300 text-blue-600"
                  />
                  Has Straps / Load Bars
                </label>
                <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
                  <input
                    type="checkbox"
                    checked={editing.hasTarpsAndChains}
                    onChange={(e) =>
                      setEditing({
                        ...editing,
                        hasTarpsAndChains: e.target.checked,
                      })
                    }
                    className="h-4 w-4 rounded border-slate-300 text-blue-600"
                  />
                  Has Tarps &amp; Chains
                </label>
                <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
                  <input
                    type="checkbox"
                    checked={editing.hazmatCertified}
                    onChange={(e) =>
                      setEditing({
                        ...editing,
                        hazmatCertified: e.target.checked,
                      })
                    }
                    className="h-4 w-4 rounded border-slate-300 text-blue-600"
                  />
                  Hazmat Certified (Verified)
                </label>
              </div>

              {editing.equipment === 'reefer' && (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <FieldLabel label="Reefer Min Temp (°F)" />
                    <input
                      type="number"
                      inputMode="numeric"
                      value={editing.reeferTempMinF ?? ''}
                      onChange={(e) =>
                        setEditing({
                          ...editing,
                          reeferTempMinF: parseNumericInput(e.target.value),
                        })
                      }
                      className={inputClassName}
                    />
                  </div>
                  <div>
                    <FieldLabel label="Reefer Max Temp (°F)" />
                    <input
                      type="number"
                      inputMode="numeric"
                      value={editing.reeferTempMaxF ?? ''}
                      onChange={(e) =>
                        setEditing({
                          ...editing,
                          reeferTempMaxF: parseNumericInput(e.target.value),
                        })
                      }
                      className={inputClassName}
                    />
                  </div>
                </div>
              )}

              <div>
                <FieldLabel label="Securement Tools Summary" />
                <input
                  type="text"
                  value={editing.securementTools}
                  onChange={(e) =>
                    setEditing({ ...editing, securementTools: e.target.value })
                  }
                  placeholder="e.g., E-track straps, 3 load bars, 8ft lumber tarps"
                  className={inputClassName}
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditing(null)}
                  className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleSave}
                  className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
                >
                  Save Truck Profile
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
