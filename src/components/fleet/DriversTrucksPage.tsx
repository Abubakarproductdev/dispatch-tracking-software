'use client';

import { useEffect, useMemo, useState } from 'react';
import { Download, Truck as TruckIcon, Users } from 'lucide-react';
import {
  EditorFrame,
  PageHeader,
  PrimaryButton,
  RecordListPanel,
  matchesSearch,
} from '@/components/records/RecordParts';
import { useRecordEditor } from '@/components/records/useRecordEditor';
import { fetchRecords, saveNewRecord } from '@/lib/api';
import { getCarrierReadiness, withCarrierDefaults } from '@/lib/carrierReadiness';
import {
  emptyDriverFields,
  emptyTruckFields,
  fromTruckProfile,
  getDriverWarnings,
  getTruckWarnings,
  truckLabel,
  withDriverDefaults,
  withTruckDefaults,
} from '@/lib/fleet';
import { loadUserSavedTruckProfiles } from '@/lib/storage';
import type { Carrier } from '@/types/carrier';
import type { Driver, DriverFields, Truck, TruckFields } from '@/types/fleet';
import { DriverForm, driverStatusPill } from './DriverForm';
import { TruckForm, truckStatusPill, type CarrierOption } from './TruckForm';

type Tab = 'trucks' | 'drivers';

export function DriversTrucksPage() {
  const [tab, setTab] = useState<Tab>('trucks');
  const [carriers, setCarriers] = useState<Carrier[]>([]);
  const [truckSearch, setTruckSearch] = useState('');
  const [driverSearch, setDriverSearch] = useState('');
  const [importMessage, setImportMessage] = useState<string | null>(null);

  useEffect(() => {
    fetchRecords<Carrier>('carriers').then(setCarriers).catch(() => setCarriers([]));
  }, []);

  const trucks = useRecordEditor<TruckFields, Truck>({
    collection: 'trucks',
    empty: emptyTruckFields,
    toFields: (r) => withTruckDefaults(r),
    validate: (f) => (f.unitNumber.trim() ? null : 'Enter a unit number, then save again.'),
    labelOf: (f) => truckLabel(f),
    noun: 'truck',
  });

  const drivers = useRecordEditor<DriverFields, Driver>({
    collection: 'drivers',
    empty: emptyDriverFields,
    toFields: (r) => withDriverDefaults(r),
    validate: (f) => (f.name.trim() ? null : 'Enter the driver’s name, then save again.'),
    labelOf: (f) => f.name,
    noun: 'driver',
  });

  const carrierName = useMemo(() => {
    const map = new Map(carriers.map((c) => [c.id, c.companyName]));
    return (id: string | null) => (id ? map.get(id) ?? 'Unknown carrier' : 'No carrier');
  }, [carriers]);

  const carrierOptions: CarrierOption[] = useMemo(
    () =>
      [...carriers]
        .sort((a, b) => a.companyName.localeCompare(b.companyName))
        .map((c) => ({ id: c.id, label: `${c.companyName} (${getCarrierReadiness(withCarrierDefaults(c)).status})` })),
    [carriers]
  );

  const truckList = trucks.records ?? [];
  const driverList = drivers.records ?? [];

  const truckItems = truckList
    .map((t) => ({ ...withTruckDefaults(t), id: t.id }))
    .filter((t) => matchesSearch(truckSearch, [t.unitNumber, t.plateNumber, carrierName(t.carrierId), t.baseLocation, truckLabel(t)]))
    .sort((a, b) => a.unitNumber.localeCompare(b.unitNumber))
    .map((t) => {
      const warnings = getTruckWarnings(t);
      return {
        id: t.id,
        title: truckLabel(t),
        subtitle: carrierName(t.carrierId),
        badge: truckStatusPill(t.status),
        detail: warnings[0],
      };
    });

  const driverItems = driverList
    .map((d) => ({ ...withDriverDefaults(d), id: d.id }))
    .filter((d) => matchesSearch(driverSearch, [d.name, d.phone, carrierName(d.carrierId), d.homeBase]))
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((d) => {
      const truck = truckList.find((t) => t.id === d.assignedTruckId) ?? null;
      const warnings = getDriverWarnings(d, truck ? { ...withTruckDefaults(truck), id: truck.id } : null);
      return {
        id: d.id,
        title: d.name,
        subtitle: `${carrierName(d.carrierId)}${truck ? ` · ${withTruckDefaults(truck).unitNumber}` : ''}`,
        badge: driverStatusPill(d.status),
        detail: warnings[0],
      };
    });

  async function importFromCallDesk() {
    const profiles = loadUserSavedTruckProfiles();
    if (profiles.length === 0) {
      setImportMessage('The Call Desk has no trucks of your own saved (only the built-in samples), so there is nothing to import.');
      return;
    }
    const byName = new Map(carriers.map((c) => [c.companyName.trim().toLowerCase(), c.id]));
    let unmatched = 0;
    try {
      for (const profile of profiles) {
        const carrierId = byName.get(profile.carrierName.trim().toLowerCase()) ?? null;
        if (!carrierId) unmatched += 1;
        await saveNewRecord('trucks', fromTruckProfile(profile, carrierId) as unknown as Record<string, unknown>, 'Imported from Call Desk');
      }
      trucks.reload();
      setImportMessage(
        `Imported ${profiles.length} truck${profiles.length === 1 ? '' : 's'}.` +
          (unmatched ? ` ${unmatched} had no matching carrier: open each one and pick its carrier.` : '')
      );
    } catch (e) {
      setImportMessage(`Import stopped: ${(e as Error).message}`);
      trucks.reload();
    }
  }

  const tabButton = (id: Tab, label: string, count: number, Icon: typeof Users) => (
    <button
      type="button"
      role="tab"
      aria-selected={tab === id}
      onClick={() => setTab(id)}
      className={`inline-flex min-h-[40px] items-center gap-2 rounded-lg px-4 text-sm font-medium ${
        tab === id ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900' : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
      }`}
    >
      <Icon className="h-4 w-4" aria-hidden="true" />
      {label}
      <span className="text-xs opacity-70">{count}</span>
    </button>
  );

  return (
    <main className="mx-auto flex w-full max-w-[1400px] flex-1 flex-col px-4 py-6 sm:px-6">
      <PageHeader
        title="Drivers & Trucks"
        description="Each truck and driver belongs to one carrier. Trucks you add here show up in the Call Desk."
        action={
          tab === 'trucks' ? (
            <PrimaryButton onClick={() => trucks.startNew()}>Add truck</PrimaryButton>
          ) : (
            <PrimaryButton onClick={() => drivers.startNew()}>Add driver</PrimaryButton>
          )
        }
      />

      <div role="tablist" aria-label="Trucks or drivers" className="mb-4 flex gap-2">
        {tabButton('trucks', 'Trucks', truckList.length, TruckIcon)}
        {tabButton('drivers', 'Drivers', driverList.length, Users)}
      </div>

      {tab === 'trucks' ? (
        <>
          {trucks.records !== null && truckList.length === 0 && (
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-blue-200 bg-blue-50 p-4 text-sm dark:border-blue-900 dark:bg-blue-950/40">
              <span>Already saved trucks in the Call Desk’s “Truck Profiles”? Bring them here.</span>
              <button
                type="button"
                onClick={importFromCallDesk}
                className="inline-flex min-h-[36px] items-center gap-2 rounded-lg border border-blue-300 bg-white px-3 font-medium text-blue-800 hover:bg-blue-100 dark:border-blue-800 dark:bg-slate-900 dark:text-blue-200"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                Import trucks from Call Desk
              </button>
            </div>
          )}
          {importMessage && (
            <p role="status" className="mb-4 text-sm font-medium text-slate-700 dark:text-slate-300">
              {importMessage}
            </p>
          )}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-[340px_minmax(0,1fr)] lg:items-start">
            <RecordListPanel
              label="Truck list"
              items={truckItems}
              totalCount={truckList.length}
              loading={trucks.records === null}
              loadError={trucks.loadError}
              selectedId={trucks.selectedId}
              onSelect={(id) => {
                const r = truckList.find((t) => t.id === id);
                if (r) trucks.open(r);
              }}
              search={truckSearch}
              onSearch={setTruckSearch}
              searchPlaceholder="Unit, plate, carrier, city"
              emptyIcon={TruckIcon}
              emptyTitle="No trucks yet"
              emptyText="Add each truck with its real size and payload."
              addLabel="Add truck"
              onAdd={() => trucks.startNew()}
            />
            <EditorFrame editor={trucks} noun="truck" files="truck" title={truckLabel(trucks.savedForm)} emptyHint={<>Pick a truck from the list, or press <strong>Add truck</strong>.</>}>
              <TruckForm value={trucks.form} onChange={trucks.setForm} carriers={carrierOptions} showValidation={trucks.showValidation} />
            </EditorFrame>
          </div>
        </>
      ) : (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[340px_minmax(0,1fr)] lg:items-start">
          <RecordListPanel
            label="Driver list"
            items={driverItems}
            totalCount={driverList.length}
            loading={drivers.records === null}
            loadError={drivers.loadError}
            selectedId={drivers.selectedId}
            onSelect={(id) => {
              const r = driverList.find((d) => d.id === id);
              if (r) drivers.open(r);
            }}
            search={driverSearch}
            onSearch={setDriverSearch}
            searchPlaceholder="Name, phone, carrier, city"
            emptyIcon={Users}
            emptyTitle="No drivers yet"
            emptyText="Add the drivers you dispatch and link each to a truck."
            addLabel="Add driver"
            onAdd={() => drivers.startNew()}
          />
          <EditorFrame editor={drivers} noun="driver" files="driver" title={drivers.savedForm.name} emptyHint={<>Pick a driver from the list, or press <strong>Add driver</strong>.</>}>
            <DriverForm value={drivers.form} onChange={drivers.setForm} carriers={carrierOptions} trucks={truckList} showValidation={drivers.showValidation} />
          </EditorFrame>
        </div>
      )}
    </main>
  );
}
