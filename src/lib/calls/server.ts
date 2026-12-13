/** Server side of the Call Desk calls: start, autosave, finish. */
import { createRecord, getRecord, listRecords, updateRecord } from '@/lib/db';
import { withBrokerDefaults } from '@/lib/brokers';
import { emptyCarrierFields, withCarrierDefaults } from '@/lib/carrierReadiness';
import { withTruckDefaults } from '@/lib/fleet';
import { routeSummary, withLoadDefaults } from '@/lib/loads';
import { findOrCreateBroker, isLoadDraft, saveLoadFromCallDesk } from '@/lib/saveFromCallDesk';
import type { Broker } from '@/types/broker';
import type { CallFields, CallKind, CallRecord } from '@/types/call';
import type { Carrier } from '@/types/carrier';
import type { Truck } from '@/types/fleet';
import type { LoadRecord } from '@/types/loadRecord';
import { applyToCarrier, applyToTruck, dataFromProfile, findSameCarrier, mentionsTruck, newTruckFor, type CallStamp } from './carrierFromCall';
import { str } from './engine';
import { NEW_CARRIER_SHEET } from './newCarrier';
import { carryOver } from './sheet';
import { OUTCOME_LABELS, finishProblems } from './outcomes';

/** Something the dispatcher has to fix. Shown as it is. */
export class CallError extends Error {}

export interface StartCall {
  kind: CallKind;
  carrierId?: string | null;
  truckId?: string | null;
  followUpOf?: string | null;
  draftId?: string | null;
  dispatcher?: string;
}

export async function startCall(input: StartCall): Promise<CallRecord> {
  const now = new Date().toISOString();
  const open = (await listRecords('calls', { kind: input.kind, status: 'in_progress' })) as CallRecord[];

  // Opening the page again continues the same call instead of starting a copy.
  if (input.kind === 'broker') {
    const same = open.find((c) => c.draftId && c.draftId === input.draftId);
    if (same) return same;
  } else if (input.followUpOf) {
    const same = open.find((c) => c.followUpOf === input.followUpOf);
    if (same) return same;
  } else if (input.kind === 'new_carrier') {
    const untouched = open.find((c) => c.path.length === 0 && Object.keys(c.data).length === 0 && !c.notes);
    if (untouched) return untouched;
  } else {
    const same = open.find((c) => c.carrierId === input.carrierId && c.truckId === (input.truckId ?? null));
    if (same) return same;
  }

  const fields: CallFields = {
    kind: input.kind,
    status: 'in_progress',
    title: input.kind === 'broker' ? 'Broker call' : 'New carrier call',
    carrierId: input.carrierId ?? null,
    truckId: input.truckId ?? null,
    brokerId: null,
    loadId: null,
    draftId: input.draftId ?? null,
    draft: null,
    dispatcher: input.dispatcher?.trim() ?? '',
    data: {},
    path: [],
    currentNode: null,
    outcome: null,
    followUpAt: null,
    followUpOf: input.followUpOf ?? null,
    followUpDone: false,
    notes: '',
    startedAt: now,
    endedAt: null,
  };

  if (input.followUpOf) {
    const [before] = (await listRecords('calls', { id: input.followUpOf })) as (CallRecord | undefined)[];
    if (!before) throw new CallError('The earlier call was deleted. Start a new call.');
    fields.carrierId = before.carrierId;
    fields.truckId = before.truckId;
    // Carry the answers over so nothing is asked twice; only the old call-back time is dropped.
    fields.data = { ...before.data };
    delete fields.data.followUpAt;
    fields.title = before.title;
    if (input.kind === 'new_carrier') fields.path = carryOver(NEW_CARRIER_SHEET, before.path);
  }
  if (input.kind === 'old_carrier') {
    if (!fields.carrierId) throw new CallError('Pick the carrier first.');
    const carrier = await getRecord('carriers', fields.carrierId);
    const truck = fields.truckId ? await getRecord('trucks', fields.truckId) : null;
    const profile = { ...withCarrierDefaults(carrier as Carrier), id: carrier.id } as Carrier;
    fields.data = dataFromProfile(profile, truck ? ({ ...withTruckDefaults(truck as Truck), id: truck.id } as Truck) : null);
    fields.title = `Check-in: ${profile.companyName}`;
  }
  return (await createRecord('calls', { ...fields }, `Call started${fields.dispatcher ? ` (by ${fields.dispatcher})` : ''}`)) as CallRecord;
}

const SAVEABLE = ['data', 'path', 'currentNode', 'notes', 'dispatcher', 'draft', 'outcome', 'followUpAt'] as const;

/** Autosave during the call. Not written to the change log, the finished call is. */
export async function autosaveCall(id: string, fields: Record<string, unknown>): Promise<CallRecord> {
  const call = (await getRecord('calls', id)) as CallRecord;
  if (call.status === 'done') throw new CallError('This call is already finished.');
  const update: Record<string, unknown> = {};
  for (const key of SAVEABLE) if (key in fields) update[key] = fields[key];
  if ('data' in update && (typeof update.data !== 'object' || update.data === null || Array.isArray(update.data))) throw new CallError('The answers could not be read.');
  if ('path' in update && !Array.isArray(update.path)) throw new CallError('The call steps could not be read.');
  if (update.draft && !isLoadDraft(update.draft)) throw new CallError('The load details could not be read.');
  const data = (update.data ?? call.data) as CallRecord['data'];
  if (call.kind === 'new_carrier') {
    const who = str(data, 'companyName') || str(data, 'ownerName') || str(data, 'phone');
    update.title = who ? `New carrier: ${who}` : 'New carrier call';
  }
  if (call.kind === 'broker') {
    const broker = (update.draft as CallRecord['draft'] | undefined)?.broker ?? call.draft?.broker;
    update.title = broker?.companyName.trim() ? `Broker: ${broker.companyName.trim()}${broker.loadId.trim() ? ` #${broker.loadId.trim()}` : ''}` : 'Broker call';
  }
  return (await updateRecord('calls', id, update, null, { quiet: true })) as CallRecord;
}

export interface FinishResult {
  call: CallRecord;
  /** What was saved, in plain words. */
  saved: string[];
}

export async function finishCall(id: string, fields: Record<string, unknown>, today: string): Promise<FinishResult> {
  const call = await autosaveCall(id, fields);
  const problems = finishProblems(call);
  if (problems.length) throw new CallError(problems.join(' '));
  if (!call.dispatcher.trim()) throw new CallError('Enter your name first, so the log shows who made the call.');

  const outcome = call.outcome!;
  const stamp: CallStamp = { by: call.dispatcher.trim(), at: new Date().toISOString(), today };
  const why = `${OUTCOME_LABELS[outcome]} on a call (by ${stamp.by})`;
  const saved: string[] = [];
  const links: Partial<CallFields> = {};

  if (call.kind === 'new_carrier' && outcome === 'onboarding_started') {
    const carriers = (await listRecords('carriers')) as Carrier[];
    const same = findSameCarrier(carriers, call.data);
    const start = same ? withCarrierDefaults(same) : emptyCarrierFields();
    const carrier = applyToCarrier(start, call.data, stamp);
    if (carrier.profile.relationship === 'unknown') carrier.profile.relationship = 'onboarding';
    const record = same ? await updateRecord('carriers', same.id, { ...carrier }, why) : await createRecord('carriers', { ...carrier }, why);
    links.carrierId = record.id;
    saved.push(same ? `Updated carrier “${carrier.companyName}” (same MC or DOT number was already saved).` : `Saved carrier “${carrier.companyName}”.`);

    if (mentionsTruck(call.data)) {
      const unit = str(call.data, 'unitNumber').trim().toLowerCase();
      const trucks = (await listRecords('trucks', { carrierId: record.id })) as Truck[];
      const known = trucks.find((t) => unit && t.unitNumber?.trim().toLowerCase() === unit) ?? (!unit && trucks.length === 1 ? trucks[0] : undefined);
      const truck = applyToTruck(known ? withTruckDefaults(known) : newTruckFor(record.id), call.data, stamp);
      const t = known ? await updateRecord('trucks', known.id, { ...truck }, why) : await createRecord('trucks', { ...truck }, why);
      links.truckId = t.id;
      saved.push(`${known ? 'Updated' : 'Saved'} the truck${truck.unitNumber ? ` (unit ${truck.unitNumber})` : ''}.`);
    }
  }

  if (call.kind === 'old_carrier' && call.carrierId && outcome !== 'no_answer') {
    const carrier = withCarrierDefaults((await getRecord('carriers', call.carrierId)) as Carrier);
    const next = applyToCarrier(carrier, call.data, stamp);
    if (outcome === 'available') next.profile.relationship = 'active';
    if (str(call.data, 'notAvailableReason') === 'Working with someone else') next.profile.relationship = 'inactive';
    if (JSON.stringify(next) !== JSON.stringify(carrier)) {
      await updateRecord('carriers', call.carrierId, { ...next }, why);
      saved.push('Updated the carrier’s profile.');
    }
    if (call.truckId) {
      const truck = withTruckDefaults((await getRecord('trucks', call.truckId)) as Truck);
      const nextTruck = applyToTruck(truck, call.data, stamp);
      if (JSON.stringify(nextTruck) !== JSON.stringify(truck)) {
        await updateRecord('trucks', call.truckId, { ...nextTruck }, why);
        saved.push('Updated where the truck is and when it is free.');
      }
    }
  }

  if (call.kind === 'broker' && call.draft) {
    const draft = { ...call.draft, dispatcherName: call.draft.dispatcherName || stamp.by };
    if (outcome === 'load_accepted' || outcome === 'waiting_carrier_ok') {
      const result = await saveLoadFromCallDesk(draft);
      links.loadId = result.load.id;
      links.brokerId = result.broker?.id ?? null;
      links.carrierId = result.load.carrierId;
      links.truckId = result.load.truckId;
      const load = withLoadDefaults(result.load as LoadRecord);
      const text = [`Broker call: ${OUTCOME_LABELS[outcome]}.`, str(call.data, 'redFlags') && `Watch out: ${str(call.data, 'redFlags')}`, call.notes].filter(Boolean).join('\n');
      await updateRecord('loads', load.id, { timeline: [...load.timeline, { id: crypto.randomUUID(), at: stamp.at, by: stamp.by, kind: 'call', text }] }, null);
      saved.push(`${result.updatedExisting ? 'Updated' : 'Saved'} the load: ${routeSummary(draft)}.`);
      if (result.broker?.created) saved.push(`Saved broker “${result.broker.name}”.`);
    } else if (outcome !== 'no_answer') {
      const broker = await findOrCreateBroker(draft);
      links.brokerId = broker?.id ?? null;
      if (broker?.created) saved.push(`Saved broker “${broker.name}”.`);
    }
    if (links.brokerId && draft.terms) {
      // Only fill what is still empty: typed-in broker terms are never replaced by a call.
      const broker = withBrokerDefaults((await getRecord('brokers', links.brokerId)) as Broker);
      const fill: Partial<Broker> = {};
      if (broker.paymentTermsDays === null && draft.terms.paymentTermsDays !== null) fill.paymentTermsDays = draft.terms.paymentTermsDays;
      if (broker.quickPay === 'unknown' && draft.terms.quickPay !== 'unknown') fill.quickPay = draft.terms.quickPay;
      if (broker.quickPayFeePercent === null && draft.terms.quickPayFeePercent !== null) fill.quickPayFeePercent = draft.terms.quickPayFeePercent;
      if (Object.keys(fill).length) {
        await updateRecord('brokers', links.brokerId, { ...fill }, `Payment terms from a call (by ${stamp.by})`);
        saved.push('Added the payment terms to the broker.');
      }
    }
  }

  const stop = str(call.data, 'doNotCall') === 'yes';
  const done = (await updateRecord(
    'calls',
    id,
    { ...links, status: 'done', endedAt: stamp.at, followUpAt: stop ? null : call.followUpAt },
    `Call finished: ${OUTCOME_LABELS[outcome]} (by ${stamp.by})`
  )) as CallRecord;
  if (call.followUpOf) {
    const [before] = (await listRecords('calls', { id: call.followUpOf })) as (CallRecord | undefined)[];
    if (before && !before.followUpDone) await updateRecord('calls', before.id, { followUpDone: true }, `Called back (by ${stamp.by})`);
  }
  if (saved.length === 0) saved.push('Saved the call and your notes.');
  return { call: done, saved };
}
