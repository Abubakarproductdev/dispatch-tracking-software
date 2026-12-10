'use client';

import { FieldLabel, SectionCard, SegmentedControl, inputClassName } from '@/components/ui/Controls';
import {
  CheckboxField,
  NumberField,
  SelectField,
  StatusPill,
  TextField,
  WarningsBox,
} from '@/components/records/RecordParts';
import { EQUIPMENT_GUIDE, EQUIPMENT_LABELS, EQUIPMENT_ORDER, TRUCK_STATUS_LABELS, getTruckWarnings } from '@/lib/fleet';
import type { TruckFields, TruckStatus } from '@/types/fleet';
import type { EquipmentType } from '@/types/load';

export interface CarrierOption {
  id: string;
  label: string;
}

export function truckStatusPill(status: TruckStatus) {
  const tone = status === 'available' ? 'green' : status === 'on_load' ? 'slate' : 'red';
  return <StatusPill tone={tone}>{TRUCK_STATUS_LABELS[status]}</StatusPill>;
}

export function TruckForm({
  value,
  onChange,
  carriers,
  showValidation,
}: {
  value: TruckFields;
  onChange: (next: TruckFields) => void;
  carriers: CarrierOption[];
  showValidation: boolean;
}) {
  function set<K extends keyof TruckFields>(key: K, v: TruckFields[K]) {
    onChange({ ...value, [key]: v });
  }

  const guide = EQUIPMENT_GUIDE[value.equipment];
  const warnings = getTruckWarnings(value);

  return (
    <div className="flex flex-col gap-4">
      <WarningsBox
        heading="Truck check:"
        badge={truckStatusPill(value.status)}
        warnings={warnings}
        okText="All key details entered."
        footnote="Numbers come from the carrier. Unknown stays Unknown: the app never guesses."
      />

      <SectionCard title="Basics">
        <div className="grid gap-4 sm:grid-cols-2">
          <SelectField
            id="truck-carrier"
            label="Carrier"
            required
            value={value.carrierId ?? ''}
            onChange={(v) => set('carrierId', v || null)}
            options={[{ value: '', label: carriers.length ? 'Pick a carrier…' : 'Add a carrier first (Carriers page)' }, ...carriers.map((c) => ({ value: c.id, label: c.label }))]}
          />
          <TextField
            id="truck-unit"
            label="Unit number"
            required
            value={value.unitNumber}
            onChange={(v) => set('unitNumber', v)}
            placeholder="e.g. Unit 104"
            error={showValidation && !value.unitNumber.trim() ? 'Enter a unit number so you can tell trucks apart.' : null}
          />
          <SelectField<EquipmentType>
            id="truck-equipment"
            label="Truck type"
            value={value.equipment}
            onChange={(v) => set('equipment', v)}
            options={EQUIPMENT_ORDER.map((e) => ({ value: e, label: EQUIPMENT_LABELS[e] }))}
          />
          <TextField id="truck-plate" label="Plate number" value={value.plateNumber} onChange={(v) => set('plateNumber', v)} />
          <div className="sm:col-span-2">
            <FieldLabel label="Status" />
            <SegmentedControl<TruckStatus>
              name="Truck status"
              value={value.status}
              onChange={(v) => set('status', v)}
              options={(Object.keys(TRUCK_STATUS_LABELS) as TruckStatus[]).map((s) => ({ value: s, label: TRUCK_STATUS_LABELS[s] }))}
            />
          </div>
        </div>
        {guide.note && <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">{guide.note}</p>}
      </SectionCard>

      <SectionCard title="Size & weight" subtitle="Use the real numbers from the carrier.">
        {guide.lengths.length > 0 && (
          <div className="mb-4">
            <FieldLabel label="Common lengths for this type" />
            <div className="flex flex-wrap gap-2">
              {guide.lengths.map((len) => (
                <button
                  key={len}
                  type="button"
                  onClick={() => set('lengthFeet', len)}
                  aria-pressed={value.lengthFeet === len}
                  className={`min-h-[36px] rounded-lg border px-3 text-sm font-medium ${
                    value.lengthFeet === len
                      ? 'border-blue-600 bg-blue-600 text-white'
                      : 'border-slate-300 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800'
                  }`}
                >
                  {len} ft
                </button>
              ))}
            </div>
          </div>
        )}
        <div className="grid gap-4 sm:grid-cols-3">
          <NumberField id="truck-length" label="Length" unit="ft" value={value.lengthFeet} onChange={(v) => set('lengthFeet', v)} />
          <NumberField id="truck-payload" label="Max payload" unit="lbs" hint={guide.payloadHint} value={value.maxPayloadLbs} onChange={(v) => set('maxPayloadLbs', v)} />
          <NumberField id="truck-gvwr" label="GVWR" unit="lbs" value={value.gvwrLbs} onChange={(v) => set('gvwrLbs', v)} />
          <NumberField id="truck-int-l" label="Inside length" unit="in" value={value.interiorLengthIn} onChange={(v) => set('interiorLengthIn', v)} />
          <NumberField id="truck-int-w" label="Inside width" unit="in" value={value.interiorWidthIn} onChange={(v) => set('interiorWidthIn', v)} />
          <NumberField id="truck-int-h" label="Inside height" unit="in" value={value.interiorHeightIn} onChange={(v) => set('interiorHeightIn', v)} />
          <NumberField id="truck-pallets" label="Pallet spaces" value={value.palletSpaces} onChange={(v) => set('palletSpaces', v)} />
        </div>
      </SectionCard>

      <SectionCard title="Equipment on the truck">
        <div className="grid gap-x-6 sm:grid-cols-2">
          <CheckboxField label="Liftgate" checked={value.hasLiftgate} onChange={(v) => set('hasLiftgate', v)} />
          <CheckboxField label="Pallet jack" checked={value.hasPalletJack} onChange={(v) => set('hasPalletJack', v)} />
          <CheckboxField label="Straps / load bars" checked={value.hasStrapsOrLoadBars} onChange={(v) => set('hasStrapsOrLoadBars', v)} />
          <CheckboxField label="Tarps & chains" checked={value.hasTarpsAndChains} onChange={(v) => set('hasTarpsAndChains', v)} />
          <CheckboxField label="Set up for hazmat (placards etc.)" checked={value.hazmatCertified} onChange={(v) => set('hazmatCertified', v)} />
        </div>
        <div className="mt-3 grid gap-4 sm:grid-cols-2">
          {value.hasLiftgate && (
            <NumberField id="truck-liftgate" label="Liftgate capacity" unit="lbs" value={value.liftgateCapacityLbs} onChange={(v) => set('liftgateCapacityLbs', v)} />
          )}
          <TextField id="truck-tools" label="Other securement tools" value={value.securementTools} onChange={(v) => set('securementTools', v)} placeholder="e.g. E-track straps, 2 load bars" />
        </div>
        {value.equipment === 'reefer' && (
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <NumberField id="truck-temp-min" label="Coldest temp it can hold" unit="°F" value={value.reeferTempMinF} onChange={(v) => set('reeferTempMinF', v)} />
            <NumberField id="truck-temp-max" label="Warmest temp it can hold" unit="°F" value={value.reeferTempMaxF} onChange={(v) => set('reeferTempMaxF', v)} />
          </div>
        )}
      </SectionCard>

      <SectionCard title="Where it runs & rate targets" subtitle="The Call Desk rate calculator uses these targets for this truck.">
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField id="truck-base" label="Home base" value={value.baseLocation} onChange={(v) => set('baseLocation', v)} placeholder="City, ST" />
          <TextField id="truck-lanes" label="Max radius / preferred lanes" value={value.maxRadiusOrLanes} onChange={(v) => set('maxRadiusOrLanes', v)} />
          <div className="sm:col-span-2">
            <TextField id="truck-home" label="Return-home note" value={value.returnHomeNote} onChange={(v) => set('returnHomeNote', v)} />
          </div>
          <NumberField id="truck-min-rate" label="Carrier minimum" unit="$ per total mile" step="0.01" value={value.minTargetPerTotalMile} onChange={(v) => set('minTargetPerTotalMile', v)} />
          <NumberField id="truck-cost" label="Operating cost" unit="$ per mile" step="0.01" value={value.operatingCostPerMile} onChange={(v) => set('operatingCostPerMile', v)} />
        </div>
      </SectionCard>

      <SectionCard title="Notes">
        <label htmlFor="truck-notes" className="sr-only">
          Notes
        </label>
        <textarea id="truck-notes" rows={3} value={value.notes} onChange={(e) => set('notes', e.target.value)} className={inputClassName} />
      </SectionCard>
    </div>
  );
}
