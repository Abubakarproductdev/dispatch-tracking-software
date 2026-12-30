/**
 * Server side of the Call Desk "Save to Loads" button.
 * Finds or creates the broker, links the truck's carrier, and creates (or updates) the load.
 */
import { createRecord, listRecords, updateRecord } from '@/lib/db';
import { withBrokerDefaults } from '@/lib/brokers';
import { brokerFromCall, findMatchingBroker, loadFromCall } from '@/lib/loads';
import { truckLabel, withTruckDefaults } from '@/lib/fleet';
import type { Broker } from '@/types/broker';
import type { Carrier } from '@/types/carrier';
import type { Truck } from '@/types/fleet';
import type { LoadDraft } from '@/types/load';
import type { LoadRecord } from '@/types/loadRecord';

export interface SaveFromCallDeskResult {
  load: LoadRecord;
  /** true when this call was saved before and the same load was updated. */
  updatedExisting: boolean;
  broker: { id: string; name: string; created: boolean } | null;
  carrierName: string;
  truckLabel: string;
}

/** Broker: match by MC (or name), otherwise create it. */
export async function findOrCreateBroker(draft: LoadDraft, source = 'Call Desk'): Promise<SaveFromCallDeskResult['broker']> {
  let broker: SaveFromCallDeskResult['broker'] = null;
  if (draft.broker.companyName.trim() || draft.broker.mcNumber.trim()) {
    const brokers = (await listRecords('brokers')).map((b) => ({ ...withBrokerDefaults(b as Broker), id: b.id }));
    const match = findMatchingBroker(brokers, draft.broker);
    if (match) {
      broker = { id: match.id, name: match.companyName, created: false };
    } else if (draft.broker.companyName.trim()) {
      const created = await createRecord('brokers', { ...brokerFromCall(draft.broker) }, `Created from ${source}`);
      broker = { id: created.id, name: draft.broker.companyName.trim(), created: true };
    }
  }
  return broker;
}

export async function saveLoadFromCallDesk(draft: LoadDraft, source = 'Call Desk'): Promise<SaveFromCallDeskResult> {
  // 1. Broker
  const broker = await findOrCreateBroker(draft, source);

  // 2. Truck → carrier (only trucks saved on the Drivers & Trucks page have a carrier link).
  const [truck] = (await listRecords('trucks', { id: draft.selectedTruckId })) as (Truck | undefined)[];
  let carrierId: string | null = null;
  let carrierName = '';
  let label = '';
  if (truck) {
    const fields = withTruckDefaults(truck);
    label = truckLabel(fields);
    carrierId = fields.carrierId || null;
    if (carrierId) {
      const [carrier] = (await listRecords('carriers', { id: carrierId })) as (Carrier | undefined)[];
      carrierName = carrier?.companyName ?? '';
    }
  }

  // 3. The load. Saving the same call again updates the same load instead of making a copy.
  const [existing] = (await listRecords('loads', { callDeskDraftId: draft.id })) as (LoadRecord | undefined)[];
  const fields = loadFromCall(draft, {
    brokerId: broker?.id ?? null,
    carrierId,
    carrierName,
    truckId: truck ? truck.id : null,
    truckLabel: label,
    stage: existing?.stage,
  });

  let load: LoadRecord;
  if (existing?.stage === 'paid') {
    throw new LoadClosedError(existing.brokerLoadNumber);
  }
  if (existing) {
    // Only the call details are refreshed. Work done on the Load page (stage, ticks, notes,
    // driver, carrier OK, RC check, and a truck picked there) is kept. If the call changed a
    // key term, the carrier OK and RC check stop counting until they are done again.
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { stage, checks, timeline, stageBeforeException, driverId, carrierApproval, rcCheck, driverSheet, routeCheck, tracking, tasks, hos, routePlan, bookingOverrides, closing, plan, ...fromCall } = fields;
    const keepAssignment = Boolean(existing.truckId);
    const update = keepAssignment
      ? { ...fromCall, truckId: existing.truckId, truckLabel: existing.truckLabel, carrierId: existing.carrierId, carrierName: existing.carrierName }
      : fromCall;
    load = (await updateRecord('loads', existing.id, { ...update }, `Updated from ${source}`)) as LoadRecord;
  } else {
    load = (await createRecord('loads', { ...fields }, `Saved from ${source}`)) as LoadRecord;
  }

  return { load, updatedExisting: Boolean(existing), broker, carrierName: load.carrierName, truckLabel: load.truckLabel };
}

/** Light check that the body looks like a Call Desk draft before saving it. */
export function isLoadDraft(value: unknown): value is LoadDraft {
  if (typeof value !== 'object' || value === null) return false;
  const d = value as Partial<LoadDraft>;
  return (
    typeof d.id === 'string' &&
    typeof d.broker === 'object' && d.broker !== null &&
    typeof d.broker.companyName === 'string' &&
    typeof d.broker.mcNumber === 'string' &&
    typeof d.broker.loadId === 'string' &&
    Array.isArray(d.stops) &&
    typeof d.freight === 'object' &&
    typeof d.rate === 'object' &&
    typeof d.selectedTruckId === 'string' &&
    typeof d.dispatcherName === 'string'
  );
}

/** A paid (closed) load cannot be changed from the Call Desk. Reopen it on the Load page first. */
export class LoadClosedError extends Error {
  constructor(loadNumber: string) {
    super(`Load ${loadNumber || ''} is paid and closed. Reopen it on the Load page (with a reason) before changing it.`.replace('  ', ' '));
  }
}
