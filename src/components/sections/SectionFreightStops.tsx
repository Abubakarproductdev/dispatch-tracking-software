'use client';

import React from 'react';
import { Plus, Trash2, MapPin, Navigation } from 'lucide-react';
import type {
  LoadingMethod,
  LoadDraft,
  LoadStop,
  MileageSource,
  StopType,
  YesNo,
  YesNoPending,
} from '@/types/load';
import {
  TECHNICAL_TERM_HINTS,
  US_TIME_ZONES,
  createDefaultStop,
  createId,
} from '@/lib/defaults';
import type { RateCalculationResult } from '@/lib/calculations';
import {
  FieldLabel,
  MoreDetailsAccordion,
  SegmentedControl,
  SectionCard,
  TriStateToggle,
  inputClassName,
  parseNumericInput,
  preventEnterSubmit,
} from '@/components/ui/Controls';

interface SectionFreightStopsProps {
  draft: LoadDraft;
  calc: RateCalculationResult;
  onUpdateDraft: (updater: (prev: LoadDraft) => LoadDraft) => void;
}

export function SectionFreightStops({
  draft,
  calc,
  onUpdateDraft,
}: SectionFreightStopsProps) {
  const updateFreight = <K extends keyof LoadDraft['freight']>(
    field: K,
    value: LoadDraft['freight'][K]
  ) => {
    onUpdateDraft((prev) => ({
      ...prev,
      freight: { ...prev.freight, [field]: value },
    }));
  };

  const updateDimension = (
    id: string,
    field: 'label' | 'lengthIn' | 'widthIn' | 'heightIn' | 'quantity',
    value: string | number | null
  ) => {
    onUpdateDraft((prev) => ({
      ...prev,
      freight: {
        ...prev.freight,
        dimensions: prev.freight.dimensions.map((d) =>
          d.id === id ? { ...d, [field]: value } : d
        ),
      },
    }));
  };

  const addDimensionRow = () => {
    onUpdateDraft((prev) => ({
      ...prev,
      freight: {
        ...prev.freight,
        dimensionsNotProvided: false,
        dimensions: [
          ...prev.freight.dimensions,
          {
            id: createId('dim'),
            label: `Item ${prev.freight.dimensions.length + 1}`,
            lengthIn: null,
            widthIn: null,
            heightIn: null,
            quantity: null,
          },
        ],
      },
    }));
  };

  const removeDimensionRow = (id: string) => {
    onUpdateDraft((prev) => ({
      ...prev,
      freight: {
        ...prev.freight,
        dimensions: prev.freight.dimensions.filter((d) => d.id !== id),
      },
    }));
  };

  const updateStop = <K extends keyof LoadStop>(
    stopId: string,
    field: K,
    value: LoadStop[K]
  ) => {
    onUpdateDraft((prev) => ({
      ...prev,
      stops: prev.stops.map((s) =>
        s.id === stopId ? { ...s, [field]: value } : s
      ),
    }));
  };

  const addStop = (type: StopType) => {
    onUpdateDraft((prev) => ({
      ...prev,
      stops: [...prev.stops, createDefaultStop(type)],
    }));
  };

  const removeStop = (stopId: string) => {
    onUpdateDraft((prev) => {
      if (prev.stops.length <= 2) return prev;
      return {
        ...prev,
        stops: prev.stops.filter((s) => s.id !== stopId),
      };
    });
  };

  const updateMiles = <K extends keyof LoadDraft['miles']>(
    field: K,
    value: LoadDraft['miles'][K]
  ) => {
    onUpdateDraft((prev) => ({
      ...prev,
      miles: { ...prev.miles, [field]: value },
    }));
  };

  return (
    <div className="space-y-4" onKeyDown={preventEnterSubmit}>
      {/* Freight Details */}
      <SectionCard
        title="Freight Details"
        subtitle="Capture exact commodity, weight, pallet count, and dimensions."
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="sm:col-span-2">
            <FieldLabel
              label="Commodity / Product"
              required
              htmlFor="freight-commodity"
            />
            <input
              id="freight-commodity"
              type="text"
              value={draft.freight.commodity}
              onChange={(e) => updateFreight('commodity', e.target.value)}
              placeholder="e.g., Packaged dry food / Auto parts / Lumber"
              className={inputClassName}
            />
          </div>

          <div>
            <FieldLabel
              label="Total Weight (lbs)"
              required
              htmlFor="freight-weight"
            />
            <input
              id="freight-weight"
              type="number"
              inputMode="numeric"
              min={0}
              value={draft.freight.totalWeightLbs ?? ''}
              onChange={(e) =>
                updateFreight('totalWeightLbs', parseNumericInput(e.target.value))
              }
              placeholder="e.g., 42000"
              className={inputClassName}
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <FieldLabel label="Pallets" htmlFor="freight-pallets" />
              <input
                id="freight-pallets"
                type="number"
                inputMode="numeric"
                min={0}
                value={draft.freight.pallets ?? ''}
                onChange={(e) =>
                  updateFreight('pallets', parseNumericInput(e.target.value))
                }
                placeholder="e.g., 24"
                className={inputClassName}
              />
            </div>
            <div>
              <FieldLabel label="Pieces" htmlFor="freight-pieces" />
              <input
                id="freight-pieces"
                type="number"
                inputMode="numeric"
                min={0}
                value={draft.freight.pieces ?? ''}
                onChange={(e) =>
                  updateFreight('pieces', parseNumericInput(e.target.value))
                }
                placeholder="e.g., 48"
                className={inputClassName}
              />
            </div>
          </div>
        </div>

        {/* Freight Dimensions */}
        <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/50">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-xs font-bold uppercase tracking-wide text-slate-700 dark:text-slate-200">
                Freight Dimensions (Inches)
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                Standard pallet is 48&quot; × 40&quot;. Add multiple items if freight varies.
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <label className="flex cursor-pointer items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={draft.freight.dimensionsNotProvided}
                  onChange={(e) =>
                    updateFreight('dimensionsNotProvided', e.target.checked)
                  }
                  className="h-4 w-4 rounded border-slate-300 text-blue-600"
                />
                Dimensions not provided
              </label>
              <button
                type="button"
                onClick={addDimensionRow}
                className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <Plus className="h-3.5 w-3.5" />
                Add item
              </button>
            </div>
          </div>

          {!draft.freight.dimensionsNotProvided && (
            <div className="space-y-2">
              {draft.freight.dimensions.map((dim) => (
                <div
                  key={dim.id}
                  className="grid grid-cols-2 gap-2 sm:grid-cols-12 sm:items-center"
                >
                  <input
                    type="text"
                    value={dim.label}
                    onChange={(e) =>
                      updateDimension(dim.id, 'label', e.target.value)
                    }
                    placeholder="Item label"
                    className={`${inputClassName} col-span-2 sm:col-span-4`}
                  />
                  <input
                    type="number"
                    inputMode="numeric"
                    min={0}
                    value={dim.lengthIn ?? ''}
                    onChange={(e) =>
                      updateDimension(
                        dim.id,
                        'lengthIn',
                        parseNumericInput(e.target.value)
                      )
                    }
                    placeholder='L (in)'
                    className={`${inputClassName} sm:col-span-2`}
                  />
                  <input
                    type="number"
                    inputMode="numeric"
                    min={0}
                    value={dim.widthIn ?? ''}
                    onChange={(e) =>
                      updateDimension(
                        dim.id,
                        'widthIn',
                        parseNumericInput(e.target.value)
                      )
                    }
                    placeholder='W (in)'
                    className={`${inputClassName} sm:col-span-2`}
                  />
                  <input
                    type="number"
                    inputMode="numeric"
                    min={0}
                    value={dim.heightIn ?? ''}
                    onChange={(e) =>
                      updateDimension(
                        dim.id,
                        'heightIn',
                        parseNumericInput(e.target.value)
                      )
                    }
                    placeholder='H (in)'
                    className={`${inputClassName} sm:col-span-2`}
                  />
                  <div className="flex items-center gap-1 sm:col-span-2">
                    <input
                      type="number"
                      inputMode="numeric"
                      min={0}
                      value={dim.quantity ?? ''}
                      onChange={(e) =>
                        updateDimension(
                          dim.id,
                          'quantity',
                          parseNumericInput(e.target.value)
                        )
                      }
                      placeholder="Qty"
                      className={inputClassName}
                    />
                    {draft.freight.dimensions.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removeDimensionRow(dim.id)}
                        aria-label="Remove dimension row"
                        className="rounded-md p-2 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
          <TriStateToggle
            label="Stackable?"
            value={draft.freight.stackable}
            onChange={(v) => updateFreight('stackable', v)}
          />
          <TriStateToggle
            label="Palletized?"
            value={draft.freight.palletized}
            onChange={(v) => updateFreight('palletized', v)}
          />
          <TriStateToggle
            label="Shrink-wrapped / secured?"
            value={draft.freight.shrinkWrapped}
            onChange={(v) => updateFreight('shrinkWrapped', v)}
          />
        </div>

        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-12 sm:items-end">
          <div className="sm:col-span-8">
            <FieldLabel
              label="Special Handling / Freight Instructions"
              htmlFor="freight-notes"
            />
            <input
              id="freight-notes"
              type="text"
              value={draft.freight.specialHandlingNotes}
              onChange={(e) =>
                updateFreight('specialHandlingNotes', e.target.value)
              }
              placeholder="e.g., Fragile, keep dry, do not double stack, food-grade trailer"
              className={inputClassName}
            />
          </div>
          <label className="flex min-h-[40px] cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 sm:col-span-4 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300">
            <input
              type="checkbox"
              checked={draft.freight.photoOrDocReceived}
              onChange={(e) =>
                updateFreight('photoOrDocReceived', e.target.checked)
              }
              className="h-4 w-4 rounded border-slate-300 text-blue-600"
            />
            Freight photo / spec doc received
          </label>
        </div>
      </SectionCard>

      {/* Route & Stop Details */}
      <SectionCard
        title={`Route & Stop Details (${draft.stops.length} stops)`}
        subtitle="Confirm exact addresses, dates, windows, local time zones, and appointment/FCFS rules."
        rightSlot={
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => addStop('pickup')}
              className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Pickup Stop
            </button>
            <button
              type="button"
              onClick={() => addStop('delivery')}
              className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-700 hover:bg-blue-100 dark:border-blue-800 dark:bg-blue-950/60 dark:text-blue-300"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Delivery Stop
            </button>
          </div>
        }
      >
        <div className="space-y-4">
          {draft.stops.map((stop, index) => {
            const isPickup = stop.type === 'pickup';
            return (
              <div
                key={stop.id}
                className="rounded-xl border border-slate-200 bg-slate-50/50 p-3.5 dark:border-slate-800 dark:bg-slate-950/40"
              >
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2 dark:border-slate-800">
                  <div className="flex items-center gap-2">
                    <span
                      className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-bold uppercase ${
                        isPickup
                          ? 'bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300'
                          : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                      }`}
                    >
                      <MapPin className="h-3 w-3" />
                      Stop #{index + 1} — {isPickup ? 'Pickup' : 'Delivery'}
                    </span>
                    <SegmentedControl<StopType>
                      value={stop.type}
                      onChange={(val) => updateStop(stop.id, 'type', val)}
                      name={`Stop ${index + 1} type`}
                      options={[
                        { value: 'pickup', label: 'Pickup' },
                        { value: 'delivery', label: 'Delivery' },
                      ]}
                    />
                  </div>
                  {draft.stops.length > 2 && (
                    <button
                      type="button"
                      onClick={() => removeStop(stop.id)}
                      className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Remove stop
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <div className="sm:col-span-2">
                    <FieldLabel label="Facility / Company Name" />
                    <input
                      type="text"
                      value={stop.facilityName}
                      onChange={(e) =>
                        updateStop(stop.id, 'facilityName', e.target.value)
                      }
                      placeholder="Shipper or receiver warehouse name"
                      className={inputClassName}
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <FieldLabel label="Full Street Address" />
                    <input
                      type="text"
                      value={stop.streetAddress}
                      onChange={(e) =>
                        updateStop(stop.id, 'streetAddress', e.target.value)
                      }
                      placeholder="1234 Industrial Pkwy"
                      className={inputClassName}
                    />
                  </div>

                  <div>
                    <FieldLabel label="City" required />
                    <input
                      type="text"
                      value={stop.city}
                      onChange={(e) =>
                        updateStop(stop.id, 'city', e.target.value)
                      }
                      placeholder="City"
                      className={inputClassName}
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <FieldLabel label="State" required />
                      <input
                        type="text"
                        maxLength={4}
                        value={stop.state}
                        onChange={(e) =>
                          updateStop(
                            stop.id,
                            'state',
                            e.target.value.toUpperCase()
                          )
                        }
                        placeholder="IL"
                        className={inputClassName}
                      />
                    </div>
                    <div>
                      <FieldLabel label="ZIP" />
                      <input
                        type="text"
                        inputMode="numeric"
                        value={stop.zip}
                        onChange={(e) =>
                          updateStop(stop.id, 'zip', e.target.value)
                        }
                        placeholder="60601"
                        className={inputClassName}
                      />
                    </div>
                  </div>

                  <div>
                    <FieldLabel label="Date" required />
                    <input
                      type="date"
                      value={stop.date}
                      onChange={(e) =>
                        updateStop(stop.id, 'date', e.target.value)
                      }
                      className={inputClassName}
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <FieldLabel label="Start Time" />
                      <input
                        type="time"
                        value={stop.startTime}
                        onChange={(e) =>
                          updateStop(stop.id, 'startTime', e.target.value)
                        }
                        className={inputClassName}
                      />
                    </div>
                    <div>
                      <FieldLabel label="End Time" />
                      <input
                        type="time"
                        value={stop.endTime}
                        onChange={(e) =>
                          updateStop(stop.id, 'endTime', e.target.value)
                        }
                        className={inputClassName}
                      />
                    </div>
                  </div>
                </div>

                <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <div>
                    <FieldLabel label="Time Zone (Stop Local)" />
                    <select
                      value={stop.timeZone}
                      onChange={(e) =>
                        updateStop(stop.id, 'timeZone', e.target.value)
                      }
                      className={inputClassName}
                    >
                      {US_TIME_ZONES.map((tz) => (
                        <option key={tz.value} value={tz.value}>
                          {tz.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <FieldLabel label="Loading / Unloading Type" />
                    <select
                      value={stop.loadingMethod}
                      onChange={(e) =>
                        updateStop(
                          stop.id,
                          'loadingMethod',
                          e.target.value as LoadingMethod
                        )
                      }
                      className={inputClassName}
                    >
                      <option value="live">Live load / unload</option>
                      <option value="drop_trailer">Drop trailer</option>
                      <option value="driver_unload">Driver unload</option>
                      <option value="other">Other</option>
                    </select>
                  </div>

                  <div>
                    <FieldLabel label="Ref / PO / Pickup #" />
                    <input
                      type="text"
                      value={stop.referenceNumber}
                      onChange={(e) =>
                        updateStop(stop.id, 'referenceNumber', e.target.value)
                      }
                      placeholder="PO / PU / Del #"
                      className={inputClassName}
                    />
                  </div>

                  <div>
                    <FieldLabel
                      label="FCFS?"
                      hint="First Come, First Served"
                    />
                    <SegmentedControl<YesNo>
                      value={stop.fcfs}
                      onChange={(val) => updateStop(stop.id, 'fcfs', val)}
                      name={`Stop ${index + 1} FCFS`}
                      options={[
                        { value: 'yes', label: 'Yes (FCFS)' },
                        { value: 'no', label: 'No' },
                      ]}
                    />
                  </div>
                </div>

                <div className="mt-3 flex flex-wrap gap-4">
                  <div>
                    <FieldLabel label="Appointment Required?" />
                    <SegmentedControl<YesNo>
                      value={stop.appointmentRequired}
                      onChange={(val) =>
                        updateStop(stop.id, 'appointmentRequired', val)
                      }
                      name={`Stop ${index + 1} appt required`}
                      options={[
                        { value: 'yes', label: 'Yes' },
                        { value: 'no', label: 'No' },
                      ]}
                    />
                  </div>
                  <div>
                    <FieldLabel label="Appointment Confirmed?" />
                    <SegmentedControl<YesNoPending>
                      value={stop.appointmentConfirmed}
                      onChange={(val) =>
                        updateStop(stop.id, 'appointmentConfirmed', val)
                      }
                      name={`Stop ${index + 1} appt confirmed`}
                      options={[
                        { value: 'yes', label: 'Yes' },
                        { value: 'no', label: 'No' },
                        { value: 'pending', label: 'Pending' },
                      ]}
                    />
                  </div>
                </div>

                <MoreDetailsAccordion title="More details (Facility contact & notes)">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div>
                      <FieldLabel label="Stop Contact Name" />
                      <input
                        type="text"
                        value={stop.contactName}
                        onChange={(e) =>
                          updateStop(stop.id, 'contactName', e.target.value)
                        }
                        placeholder="Shipping/receiving desk"
                        className={inputClassName}
                      />
                    </div>
                    <div>
                      <FieldLabel label="Stop Contact Phone" />
                      <input
                        type="tel"
                        value={stop.contactPhone}
                        onChange={(e) =>
                          updateStop(stop.id, 'contactPhone', e.target.value)
                        }
                        placeholder="(555) 000-0000"
                        className={inputClassName}
                      />
                    </div>
                    <div>
                      <FieldLabel label="Facility Notes" />
                      <input
                        type="text"
                        value={stop.notes}
                        onChange={(e) =>
                          updateStop(stop.id, 'notes', e.target.value)
                        }
                        placeholder="Gate code, lumpers, overnight parking..."
                        className={inputClassName}
                      />
                    </div>
                  </div>
                </MoreDetailsAccordion>
              </div>
            );
          })}
        </div>
      </SectionCard>

      {/* Route Miles */}
      <SectionCard
        title="Route Miles"
        subtitle="Enter mileage from DAT, Maps, or another trusted route source. Never guess mileage from city names."
        rightSlot={
          <span
            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold ${
              draft.miles.mileageConfirmed
                ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200'
                : 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-200'
            }`}
          >
            <Navigation className="h-3.5 w-3.5" />
            {draft.miles.mileageConfirmed
              ? 'Route Miles Confirmed'
              : 'Estimate — Not Yet Confirmed'}
          </span>
        }
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="sm:col-span-2">
            <FieldLabel
              label="Current Truck Location"
              htmlFor="current-location"
            />
            <input
              id="current-location"
              type="text"
              value={draft.miles.currentTruckLocation}
              onChange={(e) =>
                updateMiles('currentTruckLocation', e.target.value)
              }
              placeholder="City, State, ZIP"
              className={inputClassName}
            />
          </div>

          <div>
            <FieldLabel
              label="Deadhead to Pickup (mi)"
              hint={TECHNICAL_TERM_HINTS.deadhead}
              htmlFor="miles-deadhead"
            />
            <input
              id="miles-deadhead"
              type="number"
              inputMode="decimal"
              min={0}
              value={draft.miles.deadheadToPickup ?? ''}
              onChange={(e) =>
                updateMiles(
                  'deadheadToPickup',
                  parseNumericInput(e.target.value)
                )
              }
              placeholder="0"
              className={inputClassName}
            />
          </div>

          <div>
            <FieldLabel
              label="Loaded Miles (mi)"
              required
              hint="Sum of loaded route legs"
              htmlFor="miles-loaded"
            />
            <input
              id="miles-loaded"
              type="number"
              inputMode="decimal"
              min={0}
              value={draft.miles.loadedMiles ?? ''}
              onChange={(e) =>
                updateMiles('loadedMiles', parseNumericInput(e.target.value))
              }
              placeholder="0"
              className={inputClassName}
            />
          </div>

          <div>
            <FieldLabel
              label="Empty After Delivery (mi)"
              htmlFor="miles-empty-after"
            />
            <input
              id="miles-empty-after"
              type="number"
              inputMode="decimal"
              min={0}
              value={draft.miles.emptyAfterDelivery ?? ''}
              onChange={(e) =>
                updateMiles(
                  'emptyAfterDelivery',
                  parseNumericInput(e.target.value)
                )
              }
              placeholder="0"
              className={inputClassName}
            />
          </div>

          <div>
            <FieldLabel
              label="Extra Reposition Miles (mi)"
              htmlFor="miles-reposition"
            />
            <input
              id="miles-reposition"
              type="number"
              inputMode="decimal"
              min={0}
              value={draft.miles.extraRepositionMiles ?? ''}
              onChange={(e) =>
                updateMiles(
                  'extraRepositionMiles',
                  parseNumericInput(e.target.value)
                )
              }
              placeholder="0"
              className={inputClassName}
            />
          </div>

          <div>
            <FieldLabel label="Mileage Source" htmlFor="miles-source" />
            <select
              id="miles-source"
              value={draft.miles.mileageSource}
              onChange={(e) =>
                updateMiles('mileageSource', e.target.value as MileageSource)
              }
              className={inputClassName}
            >
              <option value="DAT">DAT</option>
              <option value="Maps">Maps</option>
              <option value="Broker">Broker</option>
              <option value="Route map">Route map (older loads)</option>
              <option value="Other">Other</option>
            </select>
          </div>

          <div>
            <FieldLabel
              label="Mileage Checked Date/Time"
              htmlFor="miles-checked-at"
            />
            <input
              id="miles-checked-at"
              type="text"
              value={draft.miles.mileageCheckedAt}
              onChange={(e) => updateMiles('mileageCheckedAt', e.target.value)}
              placeholder="e.g., 12/10 2:30 PM"
              className={inputClassName}
            />
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
          <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-200">
            <input
              type="checkbox"
              checked={draft.miles.mileageConfirmed}
              onChange={(e) =>
                updateMiles('mileageConfirmed', e.target.checked)
              }
              className="h-4 w-4 rounded border-slate-300 text-blue-600"
            />
            Route mileage verified from {draft.miles.mileageSource}
          </label>

          <div className="flex flex-wrap gap-4 text-xs">
            <div>
              <span className="text-slate-500 dark:text-slate-400">
                Loaded Miles:{' '}
              </span>
              <strong className="font-mono text-sm text-slate-900 dark:text-white">
                {calc.loadedMiles.toLocaleString()} mi
              </strong>
            </div>
            <div>
              <span className="text-slate-500 dark:text-slate-400">
                Deadhead / Empty Miles:{' '}
              </span>
              <strong className="font-mono text-sm text-slate-900 dark:text-white">
                {calc.totalDeadheadMiles.toLocaleString()} mi
              </strong>
            </div>
            <div>
              <span className="text-slate-500 dark:text-slate-400">
                Total Truck Miles:{' '}
              </span>
              <strong className="font-mono text-sm text-blue-700 dark:text-blue-400">
                {calc.totalMiles.toLocaleString()} mi
              </strong>
              {!draft.miles.mileageConfirmed && calc.totalMiles > 0 && (
                <span className="ml-1 text-[11px] text-amber-600 dark:text-amber-400">
                  (unconfirmed)
                </span>
              )}
            </div>
          </div>
        </div>
      </SectionCard>
    </div>
  );
}
