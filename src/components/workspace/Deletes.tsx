'use client';

/** Delete a carrier, truck, driver or load, from any page. Its files go with it. */
import { DeleteButton } from '@/components/ui/DeleteButton';
import { fetchRecords } from '@/lib/api';
import { truckText } from '@/lib/carrierSummary';
import { loadName } from '@/lib/loads';
import type { Carrier } from '@/types/carrier';
import type { DocumentRecord } from '@/types/document';
import type { Driver, Truck } from '@/types/fleet';
import type { LoadRecord } from '@/types/loadRecord';
import { useWorkspace } from './Workspace';

export const carrierName = (c: Carrier) => c.companyName.trim() || 'Carrier without a name';
export const truckName = (t: Truck) => [t.unitNumber.trim(), truckText(t)].filter(Boolean).join(', ');
export const driverName = (d: Driver) => d.name.trim() || 'Driver without a name';

const WHY = 'Deleted by the dispatcher';
const count = (n: number, one: string) => (n === 0 ? '' : `${n} ${one}${n === 1 ? '' : 's'}`);

async function deleteFilesOf(ids: string[]) {
  const files = (await fetchRecords<DocumentRecord>('documents')).filter((d) => ids.includes(d.ownerId));
  for (const f of files) {
    const res = await fetch(`/api/files/${f.id}?reason=${encodeURIComponent('Deleted with its owner')}`, { method: 'DELETE' });
    if (!res.ok && res.status !== 404) throw new Error(`the file ${f.fileName} could not be deleted.`);
  }
}

interface Look {
  icon?: boolean;
  /** Told which owners are gone, so a page can drop their files from its own list. */
  onDeleted?: (ids: string[]) => void;
}

export function DeleteCarrier({ carrier, icon, onDeleted }: Look & { carrier: Carrier }) {
  const w = useWorkspace();
  const trucks = w.trucks.filter((t) => t.carrierId === carrier.id);
  const drivers = w.drivers.filter((d) => d.carrierId === carrier.id);
  const goes = ['Its details', count(trucks.length, 'truck'), count(drivers.length, 'driver')].filter(Boolean).join(', ');
  return (
    <DeleteButton
      key={carrier.id}
      icon={icon}
      what={`carrier ${carrier.companyName.trim() || 'without a name'}`}
      also={`${goes} and all files are deleted. Its loads stay.`}
      onDelete={async () => {
        const ids = [carrier.id, ...trucks.map((t) => t.id), ...drivers.map((d) => d.id)];
        await deleteFilesOf(ids);
        for (const d of drivers) await w.remove('drivers', d.id, 'Deleted with its carrier');
        for (const t of trucks) await w.remove('trucks', t.id, 'Deleted with its carrier');
        await w.remove('carriers', carrier.id, WHY);
        onDeleted?.(ids);
      }}
    />
  );
}

function DeleteOne({ list, id, what, also, icon, onDeleted }: Look & { list: 'trucks' | 'drivers' | 'loads'; id: string; what: string; also: string }) {
  const w = useWorkspace();
  return (
    <DeleteButton
      key={id}
      icon={icon}
      what={what}
      also={also}
      onDelete={async () => {
        await deleteFilesOf([id]);
        await w.remove(list, id, WHY);
        onDeleted?.([id]);
      }}
    />
  );
}
export const DeleteTruck = ({ truck, ...look }: Look & { truck: Truck }) => <DeleteOne {...look} list="trucks" id={truck.id} what={`truck ${truckName(truck)}`} also="The truck and its files are deleted." />;
export const DeleteDriver = ({ driver, ...look }: Look & { driver: Driver }) => <DeleteOne {...look} list="drivers" id={driver.id} what={`driver ${driver.name.trim() || 'without a name'}`} also="The driver and the driver’s files are deleted." />;
export const DeleteLoad = ({ load, ...look }: Look & { load: LoadRecord }) => <DeleteOne {...look} list="loads" id={load.id} what={`load ${loadName(load)}`} also="The load and its files are deleted, in every step." />;

/** The saved cost per mile and the costs typed in Step 1. */
export function DeleteCost({ carrier }: { carrier: Carrier }) {
  const w = useWorkspace();
  if (!carrier.costPerMile && !carrier.costSheet) return null;
  return <DeleteButton key={carrier.id} what={`the costs of ${carrierName(carrier)}`} also="The cost per mile and the costs typed in Step 1 are deleted. The carrier stays." onDelete={async () => w.edit('carriers', carrier.id, { costPerMile: null, costSheet: null })} />;
}
