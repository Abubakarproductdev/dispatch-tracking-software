/** Turns the answers of a carrier call into carrier and truck fields. Only answered things are changed. */
import { documentRequirement, emptyCarrierFields } from '@/lib/carrierReadiness';
import { emptyTruckFields } from '@/lib/fleet';
import { normalizeMc } from '@/lib/loads';
import type { CallData } from '@/types/call';
import type { Carrier, CarrierDocumentType, CarrierFields } from '@/types/carrier';
import type { Truck, TruckAvailability, TruckFields } from '@/types/fleet';
import type { EquipmentType } from '@/types/load';
import { hasValue, list, str } from './engine';

const num = (d: CallData, key: string): number | null => {
  const t = str(d, key).trim().replace(/,/g, '');
  const n = Number(t);
  return t && Number.isFinite(n) ? n : null;
};

const addNote = (notes: string, line: string): string => [notes.trim(), line].filter(Boolean).join('\n');

export interface CallStamp {
  by: string;
  /** UTC time of the call. */
  at: string;
  /** Local date YYYY-MM-DD. */
  today: string;
}

/** The documents to ask for, split into "always" and "depends". */
export const ALWAYS_DOCS: CarrierDocumentType[] = ['dispatch_agreement', 'coi', 'w9'];
export const DEPENDS_DOCS: { type: CarrierDocumentType; when: string }[] = [
  { type: 'mc_certificate', when: 'Carriers with their own MC (interstate)' },
  { type: 'noa', when: 'Only if they use factoring' },
  { type: 'voided_check', when: 'Only if the broker pays them directly' },
  { type: 'boc3', when: 'If a broker asks. Interstate carriers file it with FMCSA' },
  { type: 'dot_registration', when: 'If a broker asks (MCS-150 copy)' },
  { type: 'hazmat_permit', when: 'Only if they haul hazmat' },
  { type: 'liquor_permit', when: 'Only if they haul alcohol' },
  { type: 'drivers_license', when: 'Only if a broker or insurer really needs it. Private ID: email only' },
];

/** The documents this carrier needs, from the same rules the carrier page uses. */
export function suggestedDocs(d: CallData): CarrierDocumentType[] {
  const fields = applyToCarrier(emptyCarrierFields(), d, { by: '', at: '', today: '' });
  return [...ALWAYS_DOCS, ...DEPENDS_DOCS.map((x) => x.type)].filter((t) => ALWAYS_DOCS.includes(t) || documentRequirement(fields, t) === 'required');
}

export function applyToCarrier(carrier: CarrierFields, d: CallData, stamp: CallStamp): CarrierFields {
  const c: CarrierFields = structuredClone(carrier);
  for (const key of ['companyName', 'dbaName', 'ownerName', 'phone', 'email', 'dotNumber', 'mcNumber', 'factoringCompany'] as const) {
    if (str(d, key).trim()) c[key] = str(d, key).trim();
  }
  const scope = str(d, 'operatingScope');
  if (scope === 'interstate' || scope === 'intrastate') c.operatingScope = scope;
  const factoring = str(d, 'usesFactoring');
  if (factoring === 'yes' || factoring === 'no') c.usesFactoring = factoring;
  if (str(d, 'haulsHazmat')) c.haulsHazmat = str(d, 'haulsHazmat') === 'yes';
  if (str(d, 'haulsLiquor')) c.haulsLiquor = str(d, 'haulsLiquor') === 'yes';

  const checked = str(d, 'authorityResult');
  if (checked === 'active' || checked === 'inactive') {
    c.authorityResult = checked;
    c.authorityCheckedBy = stamp.by;
    c.authorityCheckedOn = stamp.today;
  }

  const p = c.profile;
  for (const key of ['leasedToCompany', 'authorityAge', 'truckCount', 'driverCount', 'statesServed', 'preferredLanes', 'avoid'] as const) {
    if (str(d, key).trim()) p[key] = str(d, key).trim();
  }
  const oper = str(d, 'operatingType');
  if (oper) p.operatingType = oper as typeof p.operatingType;
  const owner = str(d, 'authorityOwner');
  if (owner === 'own' || owner === 'leased') p.authorityOwner = owner;
  if (str(d, 'commPreference')) p.commPreference = str(d, 'commPreference') as typeof p.commPreference;
  if (list(d, 'haulLength').length) p.haulLength = list(d, 'haulLength');
  if (list(d, 'findsLoads').length) p.findsLoads = list(d, 'findsLoads');
  const needs = [str(d, 'homeTime') && `Home time: ${str(d, 'homeTime')}`, str(d, 'dispatchNeeds')].filter(Boolean).join('\n');
  if (needs) p.dispatchNeeds = needs;

  for (const type of list(d, 'docsRequested') as CarrierDocumentType[]) {
    const doc = c.documents[type];
    if (doc && doc.status === 'missing') c.documents[type] = { ...doc, status: 'requested', note: doc.note || `Asked for on ${stamp.today}` };
  }

  // Changes reported on a check-in call
  const change = str(d, 'changeType');
  if (change === 'insurance' && c.documents.coi.status !== 'missing') c.documents.coi.status = 'needs_replacement';
  if (change === 'authority') {
    c.authorityResult = 'not_checked';
    c.authorityNote = addNote(c.authorityNote, `${stamp.today}: carrier said it changed. Check FMCSA again.`);
  }
  const extra = [
    str(d, 'changeNote') && `Changed: ${str(d, 'changeNote')}`,
    str(d, 'helpNeeded') && `Needs help with: ${str(d, 'helpNeeded')}`,
    str(d, 'painPoint') && `Hardest part of finding loads: ${str(d, 'painPoint')}`,
  ].filter(Boolean);
  if (extra.length) c.notes = addNote(c.notes, `${stamp.today}: ${extra.join('. ')}`);
  return c;
}

const EQUIPMENT: EquipmentType[] = ['dry_van', 'reefer', 'flatbed', 'step_deck', 'power_only', 'box_truck', 'sprinter_van', 'other'];

export function applyToTruck(truck: TruckFields, d: CallData, stamp: CallStamp): TruckFields {
  const t: TruckFields = structuredClone(truck);
  for (const key of ['unitNumber', 'truckType', 'trailerNote', 'restrictions'] as const) {
    if (str(d, key).trim()) t[key] = str(d, key).trim();
  }
  const trailer = str(d, 'trailerType') as EquipmentType;
  if (EQUIPMENT.includes(trailer)) t.equipment = trailer;
  for (const key of ['lengthFeet', 'interiorWidthIn', 'interiorHeightIn', 'maxPayloadLbs', 'palletSpaces', 'reeferTempMinF', 'reeferTempMaxF'] as const) {
    const n = num(d, key);
    if (n !== null) t[key] = n;
  }
  const rate = num(d, 'minRatePerMile');
  if (rate !== null) t.minTargetPerTotalMile = rate;
  if (str(d, 'homeTime')) t.returnHomeNote = str(d, 'homeTime');
  if (str(d, 'preferredLanes')) t.maxRadiusOrLanes = str(d, 'preferredLanes');

  const gear = list(d, 'equipmentList');
  if (gear.length) {
    t.equipmentList = gear;
    t.hasLiftgate = gear.includes('Liftgate');
    t.hasPalletJack = gear.includes('Pallet jack');
    t.hasStrapsOrLoadBars = gear.includes('Straps') || gear.includes('Load bars');
    t.hasTarpsAndChains = gear.includes('Tarps') && gear.includes('Chains');
    t.securementTools = gear.join(', ');
  }

  const availabilityKeys = ['location', 'loaded', 'availableAt', 'destination', 'driveHoursLeft', 'dutyHoursLeft', 'cycleHoursLeft', 'isAvailable', 'loadNotes'];
  if (availabilityKeys.some((k) => hasValue(d[k]))) {
    const loaded = str(d, 'loaded');
    const note = [str(d, 'isAvailable') === 'no' && `Not available${str(d, 'notAvailableReason') ? `: ${str(d, 'notAvailableReason')}` : ''}`, str(d, 'loadNotes')].filter(Boolean).join('. ');
    t.availability = {
      location: str(d, 'location'),
      loaded: loaded === 'empty' || loaded === 'loaded' ? loaded : 'unknown',
      availableAt: str(d, 'availableAt') || null,
      destination: str(d, 'destination'),
      haulLength: list(d, 'haulLength'),
      driveHoursLeft: num(d, 'driveHoursLeft'),
      dutyHoursLeft: num(d, 'dutyHoursLeft'),
      cycleHoursLeft: num(d, 'cycleHoursLeft'),
      note,
      updatedAt: stamp.at,
      updatedBy: stamp.by,
    } satisfies TruckAvailability;
  }
  const free = str(d, 'isAvailable');
  if (free === 'yes') t.status = 'available';
  if (free === 'soon') t.status = 'on_load';
  if (free === 'no' && /shop|repair/i.test(str(d, 'notAvailableReason'))) t.status = 'out_of_service';
  return t;
}

/** Was anything said about the truck? */
export const mentionsTruck = (d: CallData): boolean =>
  ['unitNumber', 'truckType', 'trailerType', 'lengthFeet', 'maxPayloadLbs', 'equipmentList', 'location', 'availableAt'].some((k) => hasValue(d[k]));

/** An already saved carrier with the same MC or DOT number, so no carrier is saved twice. */
export function findSameCarrier<C extends Pick<CarrierFields, 'mcNumber' | 'dotNumber'>>(carriers: C[], d: CallData): C | null {
  const mc = normalizeMc(str(d, 'mcNumber'));
  const dot = normalizeMc(str(d, 'dotNumber'));
  return carriers.find((c) => (dot && normalizeMc(c.dotNumber ?? '') === dot) || (mc && normalizeMc(c.mcNumber ?? '') === mc)) ?? null;
}

/** What we already know, so a check-in call never asks it again from zero. */
export function dataFromProfile(carrier: Carrier, truck: Truck | null): CallData {
  const d: CallData = {
    ownerName: carrier.ownerName,
    companyName: carrier.companyName,
    phone: carrier.phone,
    email: carrier.email,
    mcNumber: carrier.mcNumber,
    dotNumber: carrier.dotNumber,
    preferredLanes: carrier.profile.preferredLanes,
    avoid: carrier.profile.avoid,
    haulLength: carrier.profile.haulLength,
  };
  if (truck) {
    d.trailerType = truck.equipment;
    if (truck.minTargetPerTotalMile !== null) d.minRatePerMile = String(truck.minTargetPerTotalMile);
  }
  return Object.fromEntries(Object.entries(d).filter(([, v]) => hasValue(v)));
}

export const newTruckFor = (carrierId: string): TruckFields => ({ ...emptyTruckFields(), carrierId, equipment: 'other' });
