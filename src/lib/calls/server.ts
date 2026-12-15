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
import { coldCarryOver } from './coldCall';
import { str } from './engine';
import { NEW_CARRIER_SHEET } from './newCarrier';
import { carryOver } from './sheet';
import { OUTCOME_LABELS, finishProblems, openFollowUps, samePhone } from './outcomes';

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
  } else if (input.kind === 'new_carrier' || input.kind === 'cold_call') {
    const untouched = open.find((c) => c.path.length === 0 && Object.keys(c.data).length === 0 && !c.notes);
    if (untouched) return untouched;
  } else {
    const same = open.find((c) => c.carrierId === input.carrierId && c.truckId === (input.truckId ?? null));
    if (same) return same;
  }

  const fields: CallFields = {
    kind: input.kind,
    status: 'in_progress',
    title: input.kind === 'broker' ? 'Broker call' : input.kind === 'cold_call' ? 'Cold call' : 'New carrier call',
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
    if (input.kind === 'cold_call') Object.assign(fields, coldCarryOver(before.data, before.path));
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
  if (call.kind === 'new_carrier' || call.kind === 'cold_call') {
    const who = str(data, 'companyName') || str(data, 'ownerName') || str(data, 'phone');
    const [label, empty] = call.kind === 'cold_call' ? ['Cold call', 'Cold call'] : ['New carrier', 'New carrier call'];
    update.title = who ? `${label}: ${who}` : empty;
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

type Links = Partial<CallFields>;

/** A company found by its number keeps its saved name: one typed quickly on a cold call does not replace it. */
function answersFor(call: CallRecord, same: Carrier | null): CallRecord['data'] {
  const keepName = call.kind === 'cold_call' && same && same.id !== call.carrierId && same.companyName.trim();
  return keepName ? { ...call.data, companyName: same.companyName } : call.data;
}

/** Saves what they told us as a carrier and a truck, or adds it to the ones we already have. */
async function saveCarrier(call: CallRecord, stamp: CallStamp, why: string, saved: string[], links: Links): Promise<void> {
  const carriers = (await listRecords('carriers')) as Carrier[];
  const same = carriers.find((c) => c.id === call.carrierId) ?? findSameCarrier(carriers, call.data);
  const carrier = applyToCarrier(same ? withCarrierDefaults(same) : emptyCarrierFields(), answersFor(call, same), stamp);
  const stand = carrier.profile.relationship;
  if (call.kind === 'cold_call') {
    if (stand === 'unknown' || stand === 'inactive') carrier.profile.relationship = 'lead';
  } else if (stand !== 'active') carrier.profile.relationship = 'onboarding';
  const record = same ? await updateRecord('carriers', same.id, { ...carrier }, why) : await createRecord('carriers', { ...carrier }, why);
  links.carrierId = record.id;
  saved.push(same ? `Updated carrier “${carrier.companyName}” (it was already saved).` : `Saved carrier “${carrier.companyName}”.`);

  if (mentionsTruck(call.data)) {
    const unit = str(call.data, 'unitNumber').trim().toLowerCase();
    const trucks = (await listRecords('trucks', { carrierId: record.id })) as Truck[];
    const known = trucks.find((t) => t.id === call.truckId) ?? trucks.find((t) => unit && t.unitNumber?.trim().toLowerCase() === unit) ?? (!unit && trucks.length === 1 ? trucks[0] : undefined);
    const truck = applyToTruck(known ? withTruckDefaults(known) : newTruckFor(record.id), call.data, stamp);
    const t = known ? await updateRecord('trucks', known.id, { ...truck }, why) : await createRecord('trucks', { ...truck }, why);
    links.truckId = t.id;
    saved.push(`${known ? 'Updated' : 'Saved'} the truck${truck.unitNumber ? ` (unit ${truck.unitNumber})` : ''}.`);
  }
}

/** A cold call: anyone who may still work with us goes to Carriers. A "no" only changes a carrier we already have. */
async function saveColdCall(call: CallRecord, stamp: CallStamp, why: string, saved: string[], links: Links): Promise<void> {
  if (call.outcome === 'interested' || call.outcome === 'call_back_later') {
    if (str(call.data, 'companyName').trim()) await saveCarrier(call, stamp, why, saved, links);
    else saved.push('Saved the call. Add the company name next time to save the carrier too.');
    return;
  }
  if (call.outcome !== 'not_interested') return;
  const carriers = (await listRecords('carriers')) as Carrier[];
  const same = carriers.find((c) => c.id === call.carrierId) ?? findSameCarrier(carriers, call.data);
  if (!same) return;
  const before = withCarrierDefaults(same);
  const carrier = applyToCarrier(before, answersFor(call, same), stamp);
  if (['unknown', 'lead'].includes(carrier.profile.relationship)) carrier.profile.relationship = 'inactive';
  links.carrierId = same.id;
  await updateRecord('carriers', same.id, { ...carrier }, why);
  saved.push(`Updated carrier “${carrier.companyName}”.`);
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
  const links: Links = {};

  if (call.kind === 'new_carrier' && outcome === 'onboarding_started') await saveCarrier(call, stamp, why, saved, links);
  if (call.kind === 'cold_call') await saveColdCall(call, stamp, why, saved, links);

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
  if (stop) {
    // They asked us to stop: no other call-back to the same number stays on the list.
    const all = (await listRecords('calls')) as CallRecord[];
    for (const c of openFollowUps(all).filter((c) => c.kind !== 'broker' && c.id !== id && samePhone(c.data?.phone, call.data.phone))) {
      await updateRecord('calls', c.id, { followUpDone: true }, `Asked us not to call again (by ${stamp.by})`);
    }
  }
  if (saved.length === 0) saved.push('Saved the call and your notes.');
  return { call: done, saved };
}
