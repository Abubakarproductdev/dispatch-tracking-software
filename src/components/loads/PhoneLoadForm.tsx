'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowLeft, Plus, X } from 'lucide-react';
import { useYourName } from '@/components/ui/useYourName';
import { SegmentedControl } from '@/components/ui/Controls';
import { fetchRecord, fetchRecords, saveCallToLoads, saveChanges } from '@/lib/api';
import { zoneForState } from '@/lib/calls/brokerFields';
import { EQUIPMENT_LABELS, US_TIME_ZONES, createDefaultStop } from '@/lib/defaults';
import { withLoadDefaults } from '@/lib/loads';
import { addStop, blankPhoneLoad, draftFromLoad, phoneLoadErrors } from '@/lib/phoneLoad';
import type { Broker } from '@/types/broker';
import type { Carrier } from '@/types/carrier';
import type { Driver, Truck } from '@/types/fleet';
import type { AccessorialItem, AccessorialKey, EquipmentType, LoadDraft, LoadStop, YesNoUnknown } from '@/types/load';
import type { LoadRecord } from '@/types/loadRecord';

const inputClass = 'min-h-[44px] w-full rounded-lg border bg-white px-3 py-2 text-base sm:text-sm dark:bg-slate-950';
const tone = (error?: string) => (error ? 'border-red-600 dark:border-red-500' : 'border-slate-300 dark:border-slate-700');

function Field({ id, label, error, children, className = '' }: { id: string; label: string; error?: string; children: ReactNode; className?: string }) {
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1 block text-sm font-medium">{label}</label>
      {children}
      {error && <p id={`${id}-error`} className="mt-1 text-sm text-red-700 dark:text-red-400">{error}</p>}
    </div>
  );
}

function Text({ id, label, value, onChange, error, className, ...input }: { id: string; label: string; value: string; onChange: (v: string) => void; error?: string; className?: string } & Omit<React.InputHTMLAttributes<HTMLInputElement>, 'onChange' | 'value' | 'id' | 'className'>) {
  return (
    <Field id={id} label={label} error={error} className={className}>
      <input id={id} value={value} onChange={(e) => onChange(e.target.value)} aria-invalid={Boolean(error)} aria-describedby={error ? `${id}-error` : undefined} className={`${inputClass} ${tone(error)}`} {...input} />
    </Field>
  );
}

const toNumber = (text: string) => {
  const clean = text.replace(/[$,\s]/g, '');
  return clean !== '' && Number.isFinite(Number(clean)) ? Number(clean) : null;
};

/** Keeps what was typed ("2,400") while the form gets the number. */
function Num({ value, onChange, ...rest }: Omit<React.ComponentProps<typeof Text>, 'value' | 'onChange'> & { value: number | null; onChange: (v: number | null) => void }) {
  const [text, setText] = useState(value?.toString() ?? '');
  return <Text {...rest} inputMode="decimal" value={toNumber(text) === value ? text : (value?.toString() ?? '')} onChange={(t) => { setText(t); onChange(toNumber(t)); }} />;
}

function Group({ title, children }: { title: ReactNode; children: ReactNode }) {
  return (
    <section className="border-t border-slate-200 pt-5 dark:border-slate-800">
      {typeof title === 'string' ? <h2 className="mb-3 text-lg font-semibold">{title}</h2> : title}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-6">{children}</div>
    </section>
  );
}

/** "New load booked on phone", and the same form to change a saved load (with `id`). */
export function PhoneLoadForm({ id }: { id?: string }) {
  const router = useRouter();
  const [yourName, setYourName] = useYourName();
  const [draft, setDraft] = useState<LoadDraft | null>(null);
  const [driverId, setDriverId] = useState('');
  const [brokers, setBrokers] = useState<Broker[]>([]);
  const [carriers, setCarriers] = useState<Carrier[]>([]);
  const [trucks, setTrucks] = useState<Truck[]>([]);
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [listsRead, setListsRead] = useState(false);
  const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const saved = useRef(false);

  useEffect(() => {
    let left = false;
    const start: Promise<LoadDraft> = id ? fetchRecord<LoadRecord>('loads', id).then((l) => draftFromLoad(withLoadDefaults(l))) : Promise.resolve(blankPhoneLoad());
    start
      .then((d) => !left && setDraft((now) => (id ? d : (now ?? d))))
      .catch((e: Error) => !left && setProblem(e.message));
    Promise.all([fetchRecords<Broker>('brokers'), fetchRecords<Carrier>('carriers'), fetchRecords<Truck>('trucks'), fetchRecords<Driver>('drivers')])
      .then(([b, c, t, d]) => {
        if (left) return;
        setBrokers(b);
        setCarriers(c);
        setTrucks(t);
        setDrivers(d);
        setListsRead(true);
      })
      .catch(() => !left && setProblem('Your saved brokers and trucks could not be read. You can still fill this in.'));
    return () => {
      left = true;
      setBusy(false);
      // Next.js keeps this page in memory: after a save, the next load starts with an empty form.
      if (!saved.current) return;
      saved.current = false;
      setDraft(null);
      setDriverId('');
      setChecked(false);
    };
  }, [id]);

  if (!draft) return <main className="flex-1 p-6 text-sm">{problem ? <p role="alert" className="text-red-700 dark:text-red-400">{problem}</p> : 'Loading…'}</main>;

  const d = draft;
  const errors = checked ? phoneLoadErrors(d) : {};
  const back = id ? `/loads/${id}` : '/loads';
  const truck = trucks.find((t) => t.id === d.selectedTruckId);
  const carrierName = (cid: string | null) => carriers.find((c) => c.id === cid)?.companyName ?? 'no carrier';
  const carrierDrivers = drivers.filter((x) => truck?.carrierId && x.carrierId === truck.carrierId);

  const setBroker = (patch: Partial<LoadDraft['broker']>) => setDraft({ ...d, broker: { ...d.broker, ...patch } });
  const setFreight = (patch: Partial<LoadDraft['freight']>) => setDraft({ ...d, freight: { ...d.freight, ...patch } });
  const setBasics = (patch: Partial<LoadDraft['loadBasics']>) => setDraft({ ...d, loadBasics: { ...d.loadBasics, ...patch } });
  const setRate = (patch: Partial<LoadDraft['rate']>) => setDraft({ ...d, rate: { ...d.rate, ...patch } });
  const setExtra = (key: AccessorialKey, patch: Partial<AccessorialItem>) => {
    const item = { ...d.accessorials[key], ...patch };
    setDraft({ ...d, accessorials: { ...d.accessorials, [key]: { ...item, applies: item.amount.trim() ? 'yes' : item.applies === 'yes' ? 'unknown' : item.applies } } });
  };
  const setStop = (stop: LoadStop, patch: Partial<LoadStop>) => {
    const next = { ...stop, ...patch };
    // The time zone follows the state until someone picks another one.
    if (patch.state !== undefined && (!stop.timeZone || stop.timeZone === zoneForState(stop.state))) next.timeZone = zoneForState(patch.state) ?? '';
    setDraft({ ...d, stops: d.stops.map((s) => (s.id === stop.id ? next : s)) });
  };
  /** A broker that is already saved: fill in what we know, but never over something typed. */
  const pickBroker = (companyName: string) => {
    const saved = brokers.find((b) => b.companyName.trim().toLowerCase() === companyName.trim().toLowerCase());
    const contact = saved?.contacts?.[0];
    const noContact = !d.broker.contactName && !d.broker.phone && !d.broker.email;
    setBroker({ companyName, ...(saved && !d.broker.mcNumber ? { mcNumber: saved.mcNumber } : {}), ...(contact && noContact ? { contactName: contact.name, phone: contact.phone, email: contact.email } : {}) });
  };
  const pickTruck = (truckId: string) => {
    const picked = trucks.find((t) => t.id === truckId);
    const theirs = drivers.filter((x) => picked?.carrierId && x.carrierId === picked.carrierId);
    setDraft({ ...d, selectedTruckId: truckId, loadBasics: { ...d.loadBasics, equipmentRequired: picked && d.loadBasics.equipmentRequired === 'other' ? picked.equipment : d.loadBasics.equipmentRequired } });
    setDriverId(theirs.length === 1 ? theirs[0].id : '');
  };

  const save = async () => {
    setChecked(true);
    setProblem('');
    const wrong = Object.keys(phoneLoadErrors(d))[0];
    if (wrong) {
      document.getElementById(wrong)?.focus();
      return;
    }
    setBusy(true);
    try {
      const { load } = await saveCallToLoads({ ...d, dispatcherName: yourName.trim() || d.dispatcherName, stops: d.stops.map((s) => ({ ...s, state: s.state.trim().toUpperCase() })) }, 'loads');
      if (!id && driverId) await saveChanges('loads', load.id, { driverId }, 'Driver picked when the load was added');
      saved.current = true;
      router.push(`/loads/${load.id}`);
    } catch (e) {
      setProblem(`Not saved: ${e instanceof Error ? e.message : 'something went wrong. Try again.'}`);
      setBusy(false);
    }
  };

  const yesNo = (name: string, value: YesNoUnknown, onChange: (v: YesNoUnknown) => void) => (
    <div className="col-span-2">
      <p className="mb-1 text-sm font-medium">{name}</p>
      <SegmentedControl name={name} value={value} onChange={onChange} options={[{ value: 'yes', label: 'Yes' }, { value: 'no', label: 'No' }, { value: 'unknown', label: 'Not asked' }]} />
    </div>
  );

  const stopTitle = (s: LoadStop) => {
    const same = d.stops.filter((x) => x.type === s.type);
    const name = s.type === 'pickup' ? 'Pickup' : 'Delivery';
    return same.length > 1 ? `${name} ${same.indexOf(s) + 1}` : name;
  };

  return (
    <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-6 sm:px-6">
      <Link href={back} className="inline-flex min-h-[44px] items-center gap-1.5 text-sm font-semibold text-blue-700 hover:underline dark:text-blue-300">
        <ArrowLeft className="h-4 w-4" aria-hidden="true" /> {id ? 'Back to the load' : 'All loads'}
      </Link>
      <h1 className="mt-1 text-2xl font-bold">{id ? 'Change the load details' : 'New load booked on phone'}</h1>
      <p className="mt-1 text-slate-600 dark:text-slate-300">
        {id ? 'If you change the rate, a stop or the weight, the carrier must say yes again.' : 'Write down what you agreed. Leave empty what you don’t know: the steps will remind you.'}
      </p>

      <form noValidate onSubmit={(e) => { e.preventDefault(); void save(); }} className="mt-5 space-y-6">
        <Group title="Broker">
          <Text id="company" label="Company" list="saved-brokers" value={d.broker.companyName} onChange={pickBroker} error={errors.company} className="col-span-2 sm:col-span-3" autoComplete="off" />
          <datalist id="saved-brokers">{brokers.map((b) => <option key={b.id} value={b.companyName} />)}</datalist>
          <Text id="loadId" label="Load number" value={d.broker.loadId} onChange={(loadId) => setBroker({ loadId })} className="col-span-2 sm:col-span-3" autoComplete="off" />
          <Text id="contact" label="Who you talked to" value={d.broker.contactName} onChange={(contactName) => setBroker({ contactName })} className="col-span-2" autoComplete="off" />
          <Text id="phone" label="Phone" type="tel" value={d.broker.phone} onChange={(phone) => setBroker({ phone })} className="col-span-2" autoComplete="off" />
          <Text id="email" label="Email" type="email" value={d.broker.email} onChange={(email) => setBroker({ email })} className="col-span-2" autoComplete="off" />
          <Text id="mc" label="Broker’s MC number" inputMode="numeric" value={d.broker.mcNumber} onChange={(mcNumber) => setBroker({ mcNumber })} className="col-span-2" autoComplete="off" />
        </Group>

        <Group title="Pay">
          <Num id="rate" label="Rate ($)" value={d.rate.brokerBaseRate} onChange={(brokerBaseRate) => setRate({ brokerBaseRate })} error={errors.rate} className="col-span-2" />
          {yesNo('Is fuel included (all in)?', d.rate.isAllIn, (isAllIn) => setRate({ isAllIn }))}
          <Num id="miles" label="Loaded miles" value={d.miles.loadedMiles} onChange={(loadedMiles) => setDraft({ ...d, miles: { ...d.miles, loadedMiles } })} className="col-span-2" />
          <Text id="detention" label="Detention pay" placeholder="$50 per hour" value={d.accessorials.detention.amount} onChange={(amount) => setExtra('detention', { amount })} className="sm:col-span-2" />
          <Text id="freeHours" label="Free hours first" inputMode="decimal" placeholder="2" value={d.accessorials.detention.freeTimeHours ?? ''} onChange={(freeTimeHours) => setExtra('detention', { freeTimeHours })} className="sm:col-span-2" />
          <Text id="tonu" label="Pay if they cancel (TONU)" placeholder="$200" value={d.accessorials.tonu.amount} onChange={(amount) => setExtra('tonu', { amount })} className="col-span-2" />
        </Group>

        {d.stops.map((s) => (
          <Group
            key={s.id}
            title={
              <div className="mb-3 flex items-center justify-between gap-3">
                <h2 className="text-lg font-semibold">{stopTitle(s)}</h2>
                {d.stops.filter((x) => x.type === s.type).length > 1 && (
                  <button type="button" onClick={() => setDraft({ ...d, stops: d.stops.filter((x) => x.id !== s.id) })} className="inline-flex min-h-[44px] items-center gap-1 text-sm font-medium text-slate-600 hover:underline dark:text-slate-300">
                    <X className="h-4 w-4" aria-hidden="true" /> Remove this stop
                  </button>
                )}
              </div>
            }
          >
            <Text id={`${s.id}-name`} label="Place name" value={s.facilityName} onChange={(facilityName) => setStop(s, { facilityName })} className="col-span-2 sm:col-span-3" />
            <Text id={`${s.id}-street`} label="Street address" value={s.streetAddress} onChange={(streetAddress) => setStop(s, { streetAddress })} className="col-span-2 sm:col-span-3" />
            <Text id={`${s.id}-city`} label="City" value={s.city} onChange={(city) => setStop(s, { city })} error={errors[`${s.id}-city`]} className="col-span-2" />
            <Text id={`${s.id}-state`} label="State" maxLength={2} placeholder="TX" value={s.state} onChange={(state) => setStop(s, { state: state.toUpperCase() })} error={errors[`${s.id}-state`]} className="sm:col-span-2" />
            <Text id={`${s.id}-zip`} label="ZIP" inputMode="numeric" value={s.zip} onChange={(zip) => setStop(s, { zip })} className="sm:col-span-2" />
            <Text id={`${s.id}-date`} label="Date" type="date" value={s.date} onChange={(date) => setStop(s, { date })} error={errors[`${s.id}-date`]} className="col-span-2" />
            <Text id={`${s.id}-startTime`} label="Time" type="time" value={s.startTime} onChange={(startTime) => setStop(s, { startTime })} className="sm:col-span-2" />
            <Text id={`${s.id}-endTime`} label="Until" type="time" value={s.endTime} onChange={(endTime) => setStop(s, { endTime })} error={errors[`${s.id}-endTime`]} className="sm:col-span-2" />
            <Field id={`${s.id}-zone`} label="Time zone there" className="col-span-2">
              <select id={`${s.id}-zone`} value={s.timeZone} onChange={(e) => setStop(s, { timeZone: e.target.value })} className={`${inputClass} ${tone()}`}>
                <option value="">Not known</option>
                {US_TIME_ZONES.map((z) => <option key={z.value} value={z.value}>{z.label}</option>)}
              </select>
            </Field>
            <Field id={`${s.id}-appt`} label="Appointment?" className="col-span-2">
              <select id={`${s.id}-appt`} value={s.fcfs} onChange={(e) => setStop(s, { fcfs: e.target.value as 'yes' | 'no', appointmentRequired: e.target.value === 'yes' ? 'no' : 'yes' })} className={`${inputClass} ${tone()}`}>
                <option value="no">Appointment</option>
                <option value="yes">First come, first served</option>
              </select>
            </Field>
            <Text id={`${s.id}-ref`} label={s.type === 'pickup' ? 'Pickup number' : 'Delivery number'} value={s.referenceNumber} onChange={(referenceNumber) => setStop(s, { referenceNumber })} className="col-span-2" />
          </Group>
        ))}
        <div className="flex flex-wrap gap-3">
          {(['pickup', 'delivery'] as const).map((type) => (
            <button key={type} type="button" onClick={() => setDraft({ ...d, stops: addStop(d.stops, { ...createDefaultStop(type), timeZone: '' }) })} className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-slate-300 px-4 text-sm font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800">
              <Plus className="h-4 w-4" aria-hidden="true" /> Add another {type}
            </button>
          ))}
        </div>

        <Group title="Freight">
          <Text id="commodity" label="What is it?" placeholder="Paper rolls" value={d.freight.commodity} onChange={(commodity) => setFreight({ commodity })} className="col-span-2" />
          <Num id="weight" label="Weight (lbs)" value={d.freight.totalWeightLbs} onChange={(totalWeightLbs) => setFreight({ totalWeightLbs })} className="sm:col-span-2" />
          <Num id="pallets" label="Pallets" value={d.freight.pallets} onChange={(pallets) => setFreight({ pallets })} className="sm:col-span-2" />
          <Field id="trailer" label="Trailer they want" className="col-span-2">
            <select id="trailer" value={d.loadBasics.equipmentRequired} onChange={(e) => setBasics({ equipmentRequired: e.target.value as EquipmentType })} className={`${inputClass} ${tone()}`}>
              <option value="other">Other or not known</option>
              {Object.entries(EQUIPMENT_LABELS).filter(([k]) => k !== 'other').map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </Field>
          {d.loadBasics.equipmentRequired === 'reefer' && (
            <>
              <Num id="tempMin" label="Lowest temp (°F)" value={d.loadBasics.reeferTempMinF} onChange={(reeferTempMinF) => setBasics({ reeferTempMinF })} className="sm:col-span-2" />
              <Num id="tempMax" label="Highest temp (°F)" value={d.loadBasics.reeferTempMaxF} onChange={(reeferTempMaxF) => setBasics({ reeferTempMaxF })} className="sm:col-span-2" />
            </>
          )}
          {yesNo('Hazmat?', d.loadBasics.hazmat, (hazmat) => setBasics({ hazmat }))}
          {yesNo('Lumper needed?', d.lumper.expected, (expected) => setDraft({ ...d, lumper: { ...d.lumper, expected } }))}
        </Group>

        {!id && (
          <Group title="Truck and driver">
            <Field id="truck" label="Truck" className="col-span-2 sm:col-span-3">
              <select id="truck" value={d.selectedTruckId} onChange={(e) => pickTruck(e.target.value)} className={`${inputClass} ${tone()}`}>
                <option value="">Choose later</option>
                {trucks.map((t) => <option key={t.id} value={t.id}>{carrierName(t.carrierId)}, unit {t.unitNumber || '?'}</option>)}
              </select>
            </Field>
            <Field id="driver" label="Driver" className="col-span-2 sm:col-span-3">
              <select id="driver" value={driverId} disabled={!truck} onChange={(e) => setDriverId(e.target.value)} className={`${inputClass} ${tone()} disabled:opacity-60`}>
                <option value="">Choose later</option>
                {carrierDrivers.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
              </select>
            </Field>
            {listsRead && trucks.length === 0 && (
              <p className="col-span-full text-sm">No trucks saved yet. <Link href="/drivers-trucks" className="font-semibold text-blue-700 hover:underline dark:text-blue-300">Add a truck</Link></p>
            )}
          </Group>
        )}

        <div className="space-y-4 border-t border-slate-200 pt-5 dark:border-slate-800">
          <Field id="note" label="Note">
            <textarea id="note" rows={3} value={d.callNotes} onChange={(e) => setDraft({ ...d, callNotes: e.target.value })} className={`${inputClass} ${tone()}`} />
          </Field>
          <Text id="yourName" label="Your name" value={yourName} onChange={setYourName} className="sm:max-w-xs" />
          {Object.keys(errors).length > 0 && <p role="alert" className="text-sm font-medium text-red-700 dark:text-red-400">Fill in the boxes marked in red.</p>}
          {problem && <p role="alert" className="text-sm font-medium text-red-700 dark:text-red-400">{problem}</p>}
          <button type="submit" disabled={busy} className="inline-flex min-h-[48px] w-full items-center justify-center rounded-lg bg-blue-700 px-6 text-base font-semibold text-white hover:bg-blue-800 disabled:opacity-60 sm:w-auto">
            {busy ? 'Saving…' : id ? 'Save the changes' : 'Save and show me the steps'}
          </button>
        </div>
      </form>
    </main>
  );
}
