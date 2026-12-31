'use client';

import { Plus, X } from 'lucide-react';
import { DateInput, NumberInput } from '@/components/carriers/parts';
import { Choice, Field, fieldClass, outlineClass } from '@/components/ui/fields';
import { setBrokerName, setLoadNumber } from '@/lib/brokerCall';
import { EQUIPMENT_LABELS } from '@/lib/defaults';
import { EQUIPMENT_ORDER } from '@/lib/fleet';
import { addStop, removeStop, setCall, setFlow, setMiles, setPostedRate, setStop } from '@/lib/loadEdit';
import { milesOf } from '@/lib/loads';
import { knownBroker } from '@/lib/paperwork';
import type { EquipmentType, LoadStop, YesNoUnknown } from '@/types/load';
import type { LoadRecord } from '@/types/loadRecord';
import { Card, quietClass, useLoad } from './parts';

const ANSWERS: { value: YesNoUnknown; label: string }[] = [{ value: 'yes', label: 'Yes' }, { value: 'no', label: 'No' }, { value: 'unknown', label: 'Unknown' }];

export function TruckTypeSelect({ value, onChange, label = 'Truck the broker wants' }: { value: EquipmentType | null; onChange: (v: EquipmentType | null) => void; label?: string }) {
  return (
    <label className="block text-sm font-medium">
      <span className="mb-1 block">{label}</span>
      <select value={value ?? ''} onChange={(e) => onChange((e.target.value || null) as EquipmentType | null)} className={fieldClass}>
        <option value="">Unknown</option>
        {EQUIPMENT_ORDER.map((e) => <option key={e} value={e}>{EQUIPMENT_LABELS[e]}</option>)}
      </select>
    </label>
  );
}

const Time = ({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) => (
  <label className="block text-sm font-medium"><span className="mb-1 block">{label}</span><input type="time" value={value} onChange={(e) => onChange(e.target.value)} className={fieldClass} /></label>
);

/** One stop. `full` adds what is only known on the call. */
export function StopFields({ stop: s, full = false }: { stop: LoadStop; full?: boolean }) {
  const { load, change } = useLoad();
  const set = (patch: Partial<LoadStop>) => change(setStop(s.id, patch));
  const same = load!.call.stops.filter((x) => x.type === s.type);
  const name = `${s.type === 'pickup' ? 'Pickup' : 'Delivery'}${same.length > 1 ? ` ${same.indexOf(s) + 1}` : ''}`;
  return (
    <fieldset className="rounded-lg border border-slate-200 p-3 dark:border-slate-700">
      <legend className="px-1 font-semibold">{name}</legend>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-6">
        {full && <Field className="col-span-2 sm:col-span-6" label="Company at the stop" value={s.facilityName} onChange={(facilityName) => set({ facilityName })} />}
        <Field className="col-span-2 sm:col-span-6" label="Street" value={s.streetAddress} onChange={(streetAddress) => set({ streetAddress })} />
        <Field className="col-span-2 sm:col-span-3" label="City" value={s.city} onChange={(city) => set({ city })} />
        <Field label="State" placeholder="TX" value={s.state} onChange={(state) => set({ state })} />
        <Field className="sm:col-span-2" label="ZIP" value={s.zip} onChange={(zip) => set({ zip })} />
        <div className="col-span-2"><DateInput label="Day" value={s.date || null} onChange={(date) => set({ date: date ?? '' })} /></div>
        <div className="sm:col-span-2"><Time label="From" value={s.startTime} onChange={(startTime) => set({ startTime })} /></div>
        <div className="sm:col-span-2"><Time label="Until" value={s.endTime} onChange={(endTime) => set({ endTime })} /></div>
        {full && (
          <>
            <Field className="col-span-2 sm:col-span-2" label={s.type === 'pickup' ? 'Pickup number' : 'Delivery number'} value={s.referenceNumber} onChange={(referenceNumber) => set({ referenceNumber })} />
            <Field className="sm:col-span-2" label="Contact" value={s.contactName} onChange={(contactName) => set({ contactName })} />
            <Field className="sm:col-span-2" label="Phone" value={s.contactPhone} onChange={(contactPhone) => set({ contactPhone })} />
            <div className="col-span-2 sm:col-span-6"><Choice label="First come, first served?" value={s.fcfs} options={[{ value: 'yes', label: 'Yes' }, { value: 'no', label: 'No, by appointment' }]} onChange={(fcfs) => set({ fcfs })} /></div>
          </>
        )}
      </div>
      {same.length > 1 && <button type="button" onClick={() => change(removeStop(s.id))} className={`mt-3 ${outlineClass}`}><X className="h-4 w-4" aria-hidden /> Remove {name.toLowerCase()}</button>}
    </fieldset>
  );
}

export function Stops({ full = false }: { full?: boolean }) {
  const { load, change } = useLoad();
  return (
    <div className="flex flex-col gap-3">
      {load!.call.stops.map((s) => <StopFields key={s.id} stop={s} full={full} />)}
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => change(addStop('pickup'))} className={outlineClass}><Plus className="h-4 w-4" aria-hidden /> Add pickup</button>
        <button type="button" onClick={() => change(addStop('delivery'))} className={outlineClass}><Plus className="h-4 w-4" aria-hidden /> Add delivery</button>
      </div>
    </div>
  );
}

/** Phone, email and MC of a broker you worked with before. Only fills what is empty. */
export function useFillBroker() {
  const { load, loads, change } = useLoad();
  return () => {
    const before = load && knownBroker(load, loads);
    if (!before) return;
    const b = before.call.broker;
    change((l) => ({ call: { ...l.call, broker: { ...l.call.broker, contactName: l.call.broker.contactName || b.contactName, phone: l.call.broker.phone || b.phone, email: l.call.broker.email || b.email, mcNumber: l.call.broker.mcNumber || b.mcNumber } } }));
  };
}

export function LoadForm({ load }: { load: LoadRecord }) {
  const { change } = useLoad();
  const fill = useFillBroker();
  const flow = load.flow!;
  const m = milesOf(load);
  const now = () => new Date().toISOString();
  const basics = load.call.loadBasics;
  return (
    <div className="flex flex-col gap-4">
      <Card title="The load">
        <div className="grid gap-3 sm:grid-cols-2">
          <NumberInput label="Rate on the board" unit="$" value={flow.postedRate ?? (flow.rateAgreedAt ? null : load.call.rate.brokerBaseRate)} onChange={(n) => change(setPostedRate(n))} />
          <div onBlur={fill}><Field label="Broker" value={load.brokerName} onChange={(v) => change(setBrokerName(v))} /></div>
          <Field label="Load number" value={load.brokerLoadNumber} onChange={(v) => change(setLoadNumber(v))} />
          <Field label="Where is the truck now?" placeholder="Dallas, TX" value={load.call.miles.currentTruckLocation} onChange={(currentTruckLocation) => change(setCall('miles', { currentTruckLocation }))} />
        </div>
        {flow.rateAgreedAt && <p className={`mt-2 ${quietClass}`}>Agreed on the call: <strong>${load.call.rate.brokerBaseRate?.toLocaleString('en-US')}</strong>. The checks use this rate.</p>}
      </Card>
      <Card title="Stops"><Stops /></Card>
      <Card title="Goods and truck">
        <div className="grid gap-3 sm:grid-cols-2">
          <TruckTypeSelect value={basics.equipmentRequired} onChange={(equipmentRequired) => change(setCall('loadBasics', { equipmentRequired }))} />
          <NumberInput label="Length needed" unit="ft" value={basics.requiredLengthFeet} onChange={(requiredLengthFeet) => change(setCall('loadBasics', { requiredLengthFeet }))} />
          <NumberInput label="Weight" unit="lbs" value={load.call.freight.totalWeightLbs} onChange={(totalWeightLbs) => change(setCall('freight', { totalWeightLbs }))} />
          <NumberInput label="Pallets" value={load.call.freight.pallets} onChange={(pallets) => change(setCall('freight', { pallets }))} />
          <Field label="Goods" value={load.call.freight.commodity} onChange={(commodity) => change(setCall('freight', { commodity }))} />
        </div>
      </Card>
      <Card title="Miles and extra money">
        <p className={`-mt-2 mb-3 ${quietClass}`}>“Work out the route” fills in the miles and tolls. What you type here wins.</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <NumberInput label="Empty miles to the pickup" value={m.empty} onChange={(empty) => change(setMiles({ empty }, now()))} />
          <NumberInput label="Loaded miles" value={m.loaded} onChange={(loaded) => change(setMiles({ loaded }, now()))} />
          <NumberInput label="Tolls" unit="$" placeholder="From the map" value={flow.tolls} onChange={(tolls) => change(setFlow({ tolls }))} />
          <NumberInput label="Other costs of this trip" unit="$" placeholder="Lumper, dispatch fee, factoring" value={flow.otherCosts} onChange={(otherCosts) => change(setFlow({ otherCosts }))} />
          <Choice label="Layover (a night of waiting)?" value={flow.layover} options={ANSWERS} onChange={(layover) => change(setFlow({ layover }))} />
          {flow.layover === 'yes' && <NumberInput label="Layover pay" unit="$ in all" value={flow.layoverPay} onChange={(layoverPay) => change(setFlow({ layoverPay }))} />}
          {load.call.stops.length > 2 && <NumberInput label="Extra stop pay" unit="$ in all" value={flow.extraStopPay} onChange={(extraStopPay) => change(setFlow({ extraStopPay }))} />}
          <NumberInput label="Driving hours left today" placeholder="Unknown, 11 is counted" value={flow.driveHoursLeft} onChange={(driveHoursLeft) => change(setFlow({ driveHoursLeft: driveHoursLeft !== null && driveHoursLeft > 11 ? 11 : driveHoursLeft }))} />
        </div>
      </Card>
    </div>
  );
}
