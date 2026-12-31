'use client';

import { TriStateToggle } from '@/components/ui/Controls';
import { Choice, Field, fieldClass } from '@/components/ui/fields';
import { useYourName } from '@/components/ui/useYourName';
import { DeleteCost } from '@/components/workspace/Deletes';
import { useWorkspace } from '@/components/workspace/Workspace';
import { todayLocal } from '@/lib/carrierReadiness';
import { EQUIPMENT_LABELS, EQUIPMENT_ORDER, NO_AVAILABILITY } from '@/lib/fleet';
import { gearFor } from '@/lib/gear';
import type { Carrier, CarrierFields, YesNoUnknown } from '@/types/carrier';
import type { Driver, DriverFields, DriverPreferences, Truck, TruckFields } from '@/types/fleet';
import { DateInput, Group, LanesInput, NotesInput, NumberInput, PlacesInput } from './parts';

const YES_NO_UNKNOWN: { value: YesNoUnknown; label: string }[] = [{ value: 'yes', label: 'Yes' }, { value: 'no', label: 'No' }, { value: 'unknown', label: 'Unknown' }];

export function CompanyForm({ carrier: c }: { carrier: Carrier }) {
  const w = useWorkspace();
  const [yourName] = useYourName();
  const set = (change: Partial<CarrierFields>) => w.edit('carriers', c.id, change);
  const insure = (change: Partial<CarrierFields['insurance']>) => w.edit('carriers', c.id, (now) => ({ insurance: { ...now.insurance, ...change } }));
  return (
    <div className="flex flex-col gap-4">
      <Group title="Contact">
        <Field label="Company name" value={c.companyName} onChange={(companyName) => set({ companyName })} />
        <Field label="Owner or contact person" value={c.ownerName} onChange={(ownerName) => set({ ownerName })} />
        <Field label="Phone" value={c.phone} onChange={(phone) => set({ phone })} />
        <Field label="Email" value={c.email} onChange={(email) => set({ email })} />
        <Field label="Address" value={c.address} onChange={(address) => set({ address })} />
        <Field label="Phone at night or weekend" value={c.afterHoursContact} onChange={(afterHoursContact) => set({ afterHoursContact })} />
      </Group>
      <Group title="Company">
        <Field label="MC number" value={c.mcNumber} onChange={(mcNumber) => set({ mcNumber })} />
        <Field label="DOT number" value={c.dotNumber} onChange={(dotNumber) => set({ dotNumber })} />
        <Field label="Other business name (DBA)" value={c.dbaName} onChange={(dbaName) => set({ dbaName })} />
        <div>
          <Choice label="Authority on the FMCSA website" value={c.authorityResult} options={[{ value: 'active', label: 'Active' }, { value: 'inactive', label: 'Not active' }, { value: 'not_checked', label: 'Not checked' }]} onChange={(authorityResult) => set({ authorityResult, authorityCheckedOn: authorityResult === 'not_checked' ? null : todayLocal(), authorityCheckedBy: authorityResult === 'not_checked' ? '' : yourName })} />
          <p className="mt-1 text-sm">
            {c.authorityCheckedOn && <span className="mr-2">Checked {c.authorityCheckedOn}.</span>}
            <a href="https://safer.fmcsa.dot.gov/CompanySnapshot.aspx" target="_blank" rel="noreferrer" className="font-semibold text-blue-700 underline dark:text-blue-300">Look it up on FMCSA</a>
          </p>
        </div>
      </Group>
      <Group title="Insurance and payment">
        <Field label="Insurance agent" value={c.insurance.agentName} onChange={(agentName) => insure({ agentName })} />
        <Field label="Agent phone or email" value={c.insurance.agentPhone} onChange={(agentPhone) => insure({ agentPhone })} />
        <NumberInput label="Auto liability" unit="$" value={c.insurance.autoLiability} onChange={(autoLiability) => insure({ autoLiability })} />
        <NumberInput label="Cargo insurance" unit="$" value={c.insurance.cargo} onChange={(cargo) => insure({ cargo })} />
        <Choice label="Uses a factoring company?" value={c.usesFactoring} options={YES_NO_UNKNOWN} onChange={(usesFactoring) => set({ usesFactoring })} />
        {c.usesFactoring === 'yes' && <Field label="Factoring company" value={c.factoringCompany} onChange={(factoringCompany) => set({ factoringCompany })} />}
        <NotesInput label="Notes" value={c.notes} onChange={(notes) => set({ notes })} />
      </Group>
    </div>
  );
}

export function TruckForm({ truck: t }: { truck: Truck }) {
  const w = useWorkspace();
  const [yourName] = useYourName();
  const set = (change: Partial<TruckFields>) => w.edit('trucks', t.id, change);
  const num = (label: string, key: 'lengthFeet' | 'maxPayloadLbs' | 'palletSpaces' | 'interiorWidthIn' | 'interiorHeightIn' | 'roadHeightIn' | 'roadWidthIn' | 'roadLengthFt' | 'roadGrossLbs' | 'axleCount' | 'milesPerGallon' | 'reeferTempMinF' | 'reeferTempMaxF', unit?: string, more: { placeholder?: string; below0?: boolean } = {}) => (
    <NumberInput label={label} unit={unit} value={t[key]} onChange={(n) => set({ [key]: n })} {...more} />
  );
  const setGear = (name: string, answer: YesNoUnknown) =>
    w.edit('trucks', t.id, (now) => {
      const gear = { ...now.gear, [name]: answer };
      // The older fields say the same thing, for the parts of the app that still read them.
      return { gear, hasLiftgate: gear.Liftgate === 'yes', hasPalletJack: gear['Pallet jack'] === 'yes', equipmentList: Object.keys(gear).filter((g) => gear[g] === 'yes') };
    });
  const closed = ['box_truck', 'dry_van', 'reefer', 'sprinter_van'].includes(t.equipment);
  return (
    <div className="flex flex-col gap-4">
      <Group title="Type and size">
        <label className="block text-sm font-medium">
          <span className="mb-1 block">Truck type</span>
          <select value={t.equipment} onChange={(e) => set({ equipment: e.target.value as TruckFields['equipment'] })} className={fieldClass}>
            {EQUIPMENT_ORDER.map((e) => <option key={e} value={e}>{EQUIPMENT_LABELS[e]}</option>)}
          </select>
        </label>
        {t.equipment !== 'power_only' && num('Length', 'lengthFeet', 'feet')}
        {num('Most weight it can carry', 'maxPayloadLbs', 'lbs')}
        {closed && num('Pallet spaces', 'palletSpaces')}
        {closed && num('Inside width', 'interiorWidthIn', 'inches')}
        {closed && num('Inside height', 'interiorHeightIn', 'inches')}
        {t.equipment === 'reefer' && num('Coldest it can hold', 'reeferTempMinF', '°F', { below0: true })}
        {t.equipment === 'reefer' && num('Warmest it can hold', 'reeferTempMaxF', '°F', { below0: true })}
      </Group>
      <Group title="Equipment on the truck">
        {gearFor(t.equipment, t.gear).map((g) => <TriStateToggle key={g} label={g} value={t.gear[g] ?? 'unknown'} onChange={(v) => setGear(g, v)} />)}
      </Group>
      <Group title="Now">
        <Field label="Where is the truck now?" placeholder="Dallas, TX" value={t.availability?.location ?? ''} onChange={(location) => set({ availability: { ...(t.availability ?? NO_AVAILABILITY), location, updatedAt: new Date().toISOString(), updatedBy: yourName } })} />
        {num('Miles per gallon', 'milesPerGallon', undefined, { placeholder: 'Unknown, for example 6.5' })}
      </Group>
      <Group title="On the road (for bridges and truck routes)">
        {num('Height', 'roadHeightIn', 'inches', { placeholder: '13 ft 6 in = 162' })}
        {num('Width', 'roadWidthIn', 'inches', { placeholder: '8 ft 6 in = 102' })}
        {num('Total length', 'roadLengthFt', 'feet')}
        {num('Total weight, loaded', 'roadGrossLbs', 'lbs')}
        {num('Axles', 'axleCount')}
      </Group>
      <Group title="Numbers and notes">
        <Field label="Truck number" value={t.unitNumber} onChange={(unitNumber) => set({ unitNumber })} />
        <Field label="Trailer number" value={t.trailerNumber} onChange={(trailerNumber) => set({ trailerNumber })} />
        <Field label="Year and make" placeholder="2021 Freightliner Cascadia" value={t.yearMake} onChange={(yearMake) => set({ yearMake })} />
        <Field label="Plate" value={t.plateNumber} onChange={(plateNumber) => set({ plateNumber })} />
        <NotesInput label="Limits or notes (no NYC, team drivers…)" value={t.restrictions} onChange={(restrictions) => set({ restrictions })} />
      </Group>
    </div>
  );
}

export function DriverForm({ driver: d }: { driver: Driver }) {
  const w = useWorkspace();
  const p = d.preferences;
  const set = (change: Partial<DriverFields>) => w.edit('drivers', d.id, change);
  const like = (change: Partial<DriverPreferences>) => w.edit('drivers', d.id, (now) => ({ preferences: { ...now.preferences, ...change } }));
  return (
    <div className="flex flex-col gap-4">
      <Group title="Driver">
        <Field label="Name" value={d.name} onChange={(name) => set({ name })} />
        <Field label="Phone" value={d.phone} onChange={(phone) => set({ phone })} />
        <Field label="Home city" placeholder="Houston, TX" value={d.homeBase} onChange={(homeBase) => set({ homeBase })} />
        <DateInput label="CDL expires on" value={d.cdlExpiresOn} onChange={(cdlExpiresOn) => set({ cdlExpiresOn })} />
      </Group>
      <Group title="Where the driver likes to go">
        <PlacesInput label="Preferred places" placeholder="TX or Atlanta, GA" value={p.destinations} onChange={(destinations) => like({ destinations })} />
        <PlacesInput label="Places to avoid" placeholder="NY" value={p.avoid} onChange={(avoid) => like({ avoid })} />
        <div className="sm:col-span-2"><LanesInput value={p.lanes} onChange={(lanes) => like({ lanes })} /></div>
      </Group>
      <Group title="Trips and home time">
        <div className="sm:col-span-2">
          <Choice label="Kind of trip" value={p.tripStyle} options={[{ value: 'normal', label: 'Normal trip' }, { value: 'tri_haul', label: 'Tri-haul' }, { value: 'either', label: 'Both are OK' }, { value: 'unknown', label: 'Unknown' }]} onChange={(tripStyle) => like({ tripStyle })} />
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">A tri-haul is three loads in a triangle, to get around a weak market.</p>
        </div>
        <DateInput label="Must be home by" type="datetime-local" value={p.homeBy} onChange={(homeBy) => like({ homeBy })} />
        <NumberInput label="Most days away from home" value={p.maxDaysOut} onChange={(maxDaysOut) => like({ maxDaysOut })} />
      </Group>
      <Group title="Limits">
        <NumberInput label="Lowest rate" unit="$ a mile, empty miles too" value={p.minRatePerMile} onChange={(minRatePerMile) => like({ minRatePerMile })} />
        <NumberInput label="Most empty miles to a pickup" value={p.maxEmptyMiles} onChange={(maxEmptyMiles) => like({ maxEmptyMiles })} />
        <NumberInput label="Longest trip" unit="miles" value={p.maxTripMiles} onChange={(maxTripMiles) => like({ maxTripMiles })} />
        <Choice label="Loads or unloads by hand?" value={p.touchFreight} options={YES_NO_UNKNOWN} onChange={(touchFreight) => like({ touchFreight })} />
        <NotesInput label="Notes" value={d.notes} onChange={(notes) => set({ notes })} />
      </Group>
    </div>
  );
}

export function CostForm({ carrier: c }: { carrier: Carrier }) {
  const w = useWorkspace();
  const cost = c.costPerMile;
  return (
    <Group title="Cost per mile" columns={false}>
      <p className="text-sm">All costs together for one mile, fuel too. Step 1 works it out for you. If you know it already, type it here.</p>
      <div className="max-w-xs">
        <NumberInput label="Cost per mile" unit="$" placeholder="Unknown, for example 1.95" value={cost?.perMile ?? null} onChange={(n) => w.edit('carriers', c.id, { costPerMile: n === null ? null : { perMile: n, source: 'typed', savedAt: new Date().toISOString(), tollsIncluded: cost?.source === 'typed' ? cost.tollsIncluded : 'unknown' } })} />
      </div>
      {cost && <Choice label="Are tolls already in this number?" value={cost.tollsIncluded} options={YES_NO_UNKNOWN} onChange={(tollsIncluded) => w.edit('carriers', c.id, (now) => ({ costPerMile: now.costPerMile && { ...now.costPerMile, tollsIncluded } }))} />}
      {cost && <p className="text-sm text-slate-600 dark:text-slate-300">{cost.source === 'typed' ? 'Typed by you' : 'Worked out in Step 1'} on {new Date(cost.savedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}.</p>}
      <div><DeleteCost carrier={c} /></div>
    </Group>
  );
}
