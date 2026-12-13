'use client';

import { FieldLabel, SectionCard, SegmentedControl, inputClassName } from '@/components/ui/Controls';
import {
  CheckboxField,
  DateField,
  SelectField,
  StatusPill,
  TextField,
  WarningsBox,
} from '@/components/records/RecordParts';
import { DRIVER_STATUS_LABELS, getDriverWarnings, truckLabel } from '@/lib/fleet';
import type { CdlClass, DriverFields, DriverStatus, Truck } from '@/types/fleet';
import type { CarrierOption } from './TruckForm';

export function driverStatusPill(status: DriverStatus) {
  const tone = status === 'available' ? 'green' : status === 'on_load' ? 'slate' : 'amber';
  return <StatusPill tone={tone}>{DRIVER_STATUS_LABELS[status]}</StatusPill>;
}

export function DriverForm({
  value,
  onChange,
  carriers,
  trucks,
  showValidation,
}: {
  value: DriverFields;
  onChange: (next: DriverFields) => void;
  carriers: CarrierOption[];
  trucks: Truck[];
  showValidation: boolean;
}) {
  function set<K extends keyof DriverFields>(key: K, v: DriverFields[K]) {
    onChange({ ...value, [key]: v });
  }

  const assignedTruck = trucks.find((t) => t.id === value.assignedTruckId) ?? null;
  const warnings = getDriverWarnings(value, assignedTruck);
  // Show this carrier's trucks first; trucks from other carriers are still listed so a mistake is visible.
  const carrierTrucks = trucks.filter((t) => !value.carrierId || t.carrierId === value.carrierId);

  return (
    <div className="flex flex-col gap-4">
      <WarningsBox
        heading="Driver check:"
        badge={driverStatusPill(value.status)}
        warnings={warnings}
        okText="All key details entered."
        footnote="Reminders based on what the carrier told you. This is not an official driver-qualification check."
      />

      <SectionCard title="Basics">
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            id="driver-name"
            label="Driver name"
            required
            value={value.name}
            onChange={(v) => set('name', v)}
            error={showValidation && !value.name.trim() ? 'Enter the driver’s name.' : null}
          />
          <TextField id="driver-phone" label="Phone" type="tel" value={value.phone} onChange={(v) => set('phone', v)} />
          <TextField id="driver-email" label="Email" type="email" value={value.email} onChange={(v) => set('email', v)} />
          <TextField id="driver-home" label="Home base" value={value.homeBase} onChange={(v) => set('homeBase', v)} placeholder="City, ST" />
          <SelectField
            id="driver-carrier"
            label="Carrier"
            value={value.carrierId ?? ''}
            onChange={(v) => onChange({ ...value, carrierId: v || null })}
            options={[{ value: '', label: carriers.length ? 'Pick a carrier…' : 'Add a carrier first (Carriers page)' }, ...carriers.map((c) => ({ value: c.id, label: c.label }))]}
          />
          <SelectField
            id="driver-truck"
            label="Assigned truck"
            value={value.assignedTruckId ?? ''}
            onChange={(v) => set('assignedTruckId', v || null)}
            options={[
              { value: '', label: carrierTrucks.length ? 'No truck assigned' : 'No trucks for this carrier yet' },
              ...carrierTrucks.map((t) => ({ value: t.id, label: truckLabel(t) })),
              // Keep the current choice visible even if it belongs to another carrier.
              ...(assignedTruck && !carrierTrucks.includes(assignedTruck) ? [{ value: assignedTruck.id, label: `${truckLabel(assignedTruck)} (other carrier)` }] : []),
            ]}
          />
          <div className="sm:col-span-2">
            <FieldLabel label="Status" />
            <SegmentedControl<DriverStatus>
              name="Driver status"
              value={value.status}
              onChange={(v) => set('status', v)}
              options={(Object.keys(DRIVER_STATUS_LABELS) as DriverStatus[]).map((s) => ({ value: s, label: DRIVER_STATUS_LABELS[s] }))}
            />
          </div>
        </div>
      </SectionCard>

      <SectionCard title="Licence & endorsements" subtitle="As confirmed by the carrier. Do not type the licence number itself.">
        <FieldLabel label="CDL class" />
        <SegmentedControl<CdlClass>
          name="CDL class"
          value={value.cdlClass}
          onChange={(v) => set('cdlClass', v)}
          options={[
            { value: 'A', label: 'Class A' },
            { value: 'B', label: 'Class B' },
            { value: 'C', label: 'Class C' },
            { value: 'none', label: 'No CDL' },
            { value: 'unknown', label: 'Not sure' },
          ]}
        />
        <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
          Smaller box trucks (26,000 lbs GVWR or less) usually don’t need a CDL unless hauling hazmat. Confirm with the carrier.
        </p>
        <div className="mt-4 grid gap-4 sm:grid-cols-3">
          <TextField id="driver-cdl-state" label="Licence state" value={value.cdlState} onChange={(v) => set('cdlState', v.toUpperCase())} placeholder="e.g. TX" />
          <DateField id="driver-cdl-exp" label="CDL expires on" value={value.cdlExpiresOn} onChange={(v) => set('cdlExpiresOn', v)} />
          <DateField id="driver-med-exp" label="Medical card expires on" value={value.medicalCardExpiresOn} onChange={(v) => set('medicalCardExpiresOn', v)} />
        </div>
        <div className="mt-3 grid gap-x-6 sm:grid-cols-2">
          <CheckboxField label="Tanker endorsement (N)" checked={value.tankerEndorsement} onChange={(v) => set('tankerEndorsement', v)} />
          <CheckboxField label="Hazmat endorsement (H)" checked={value.hazmatEndorsement} onChange={(v) => set('hazmatEndorsement', v)} />
        </div>
      </SectionCard>

      <SectionCard title="Notes">
        <label htmlFor="driver-notes" className="sr-only">
          Notes
        </label>
        <textarea id="driver-notes" rows={3} value={value.notes} onChange={(e) => set('notes', e.target.value)} className={inputClassName} />
      </SectionCard>
    </div>
  );
}
