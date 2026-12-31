/** What is known about a carrier, part by part, and what is still missing. Nothing is ever guessed. Pure. */
import { todayLocal } from '@/lib/carrierReadiness';
import { docState, isUsable } from '@/lib/documents';
import { EQUIPMENT_LABELS } from '@/lib/fleet';
import type { CarrierFields } from '@/types/carrier';
import type { DocType, DocumentFields } from '@/types/document';
import type { DriverFields, DriverPreferences, TruckFields } from '@/types/fleet';

export type PartId = 'company' | 'truck' | 'driver' | 'documents' | 'cost';
export interface PartSummary {
  id: PartId;
  title: string;
  /** The most important answer, or "Unknown". */
  answer: string;
  missing: string[];
}

type Docs = Pick<DocumentFields, 'ownerType' | 'type' | 'status' | 'expiresOn'>[];

const number = (n: number) => n.toLocaleString('en-US');
/** Pairs of [what it is, is it known]; gives the unknown ones. */
const unknown = (...parts: [string, unknown][]) => parts.filter(([, v]) => v === null || v === undefined || v === '' || v === 'unknown' || v === false).map(([name]) => name);

/** "53 ft Dry van · 44,000 lbs". What is unknown is left out. */
export function truckText(t: Pick<TruckFields, 'equipment' | 'lengthFeet' | 'maxPayloadLbs'>): string {
  return [`${t.lengthFeet ? `${t.lengthFeet} ft ` : ''}${EQUIPMENT_LABELS[t.equipment]}`, t.maxPayloadLbs && `${number(t.maxPayloadLbs)} lbs`].filter(Boolean).join(' · ');
}

export const truckMissing = (t: TruckFields): string[] => [
  ...unknown(['length', t.equipment === 'power_only' || t.lengthFeet], ['weight capacity', t.maxPayloadLbs], ['height on the road', t.roadHeightIn], ['pallet jack', t.gear['Pallet jack'] ?? 'unknown'], ['liftgate', t.gear.Liftgate ?? 'unknown'])
    // Open trailers and tractors are not asked about these two.
    .filter((m) => !((m === 'pallet jack' || m === 'liftgate') && ['flatbed', 'step_deck', 'power_only'].includes(t.equipment))),
  ...(t.equipment === 'reefer' ? unknown(['temperature range', t.reeferTempMinF !== null && t.reeferTempMaxF !== null]) : []),
];

export const hasPreferences = (p: DriverPreferences): boolean =>
  p.destinations.length > 0 || p.avoid.length > 0 || p.lanes.length > 0 || p.tripStyle !== 'unknown' || p.homeBy !== null || p.maxDaysOut !== null || p.minRatePerMile !== null;

export const driverMissing = (d: DriverFields): string[] =>
  unknown(['name', d.name.trim()], ['phone', d.phone.trim()], ['favorite places or lanes', d.preferences.destinations.length > 0 || d.preferences.lanes.length > 0], ['tri-haul or normal', d.preferences.tripStyle], ['time to be home', d.preferences.homeBy || d.preferences.maxDaysOut]);

/** The papers brokers ask for before the first load. */
export function neededPapers(carrier: Pick<CarrierFields, 'usesFactoring'>): DocType[] {
  return ['w9', 'coi', 'mc_certificate', carrier.usesFactoring === 'yes' ? 'noa' : 'voided_check'];
}

export type PaperState = 'have' | 'expired' | 'asked' | 'missing';
export function paperState(carrier: Pick<CarrierFields, 'documents'>, docs: Docs, type: DocType, today = todayLocal()): PaperState {
  const mine = docs.filter((d) => d.ownerType === 'carrier' && d.type === type);
  const inDate = mine.filter((d) => !d.expiresOn || d.expiresOn >= today);
  if (isUsable(docState(inDate, type))) return 'have';
  if (mine.some((d) => d.expiresOn && d.expiresOn < today)) return 'expired';
  return carrier.documents[type as keyof CarrierFields['documents']]?.status === 'requested' ? 'asked' : 'missing';
}

const PAPER_NAMES: Partial<Record<DocType, string>> = { w9: 'W-9', coi: 'insurance (COI)', mc_certificate: 'MC letter', noa: 'NOA', voided_check: 'voided check' };

export function carrierSummary(carrier: CarrierFields, trucks: TruckFields[], drivers: DriverFields[], docs: Docs, today = todayLocal()): PartSummary[] {
  const papers = neededPapers(carrier).map((type) => ({ type, state: paperState(carrier, docs, type, today) }));
  const have = papers.filter((p) => p.state === 'have').length;
  const driver = drivers[0];
  return [
    { id: 'company', title: 'Company', answer: [carrier.ownerName, carrier.phone || carrier.email].filter((x) => x.trim()).join(' · ') || 'Unknown', missing: unknown(['name', carrier.companyName.trim()], ['phone', carrier.phone.trim()], ['email', carrier.email.trim()], ['MC number', carrier.mcNumber.trim()], ['DOT number', carrier.dotNumber.trim()]) },
    { id: 'truck', title: trucks.length > 1 ? `Trucks (${trucks.length})` : 'Truck', answer: trucks[0] ? truckText(trucks[0]) : 'Unknown', missing: trucks[0] ? truckMissing(trucks[0]) : ['truck type and size'] },
    { id: 'driver', title: drivers.length > 1 ? `Drivers (${drivers.length})` : 'Driver', answer: driver ? driver.name.trim() || 'No name yet' : 'Unknown', missing: driver ? driverMissing(driver) : ['name and preferences'] },
    { id: 'documents', title: 'Documents', answer: `${have} of ${papers.length} papers`, missing: papers.filter((p) => p.state !== 'have').map((p) => `${PAPER_NAMES[p.type]}${p.state === 'expired' ? ' expired' : ''}`) },
    { id: 'cost', title: 'Cost per mile', answer: carrier.costPerMile ? `$${carrier.costPerMile.perMile.toFixed(2)}` : 'Unknown', missing: carrier.costPerMile ? [] : ['work it out in Step 1, or type it'] },
  ];
}

/** Which record is really selected. A deleted one is dropped, and the only truck or driver there is needs no picking. */
export interface ActiveIds { carrierId: string | null; truckId: string | null; driverId: string | null; loadId: string | null }
type Owned = { id: string; carrierId?: string | null };
export function resolveActive(saved: ActiveIds, data: { carriers: { id: string }[]; trucks: Owned[]; drivers: Owned[]; loads: { id: string }[] }): ActiveIds {
  const there = (list: { id: string }[], id: string | null) => (id && list.some((x) => x.id === id) ? id : null);
  const carrierId = there(data.carriers, saved.carrierId);
  const own = (list: Owned[], id: string | null) => {
    const mine = carrierId ? list.filter((x) => x.carrierId === carrierId) : [];
    return there(mine, id) ?? (mine.length === 1 ? mine[0].id : null);
  };
  return { carrierId, truckId: own(data.trucks, saved.truckId), driverId: own(data.drivers, saved.driverId), loadId: there(data.loads, saved.loadId) };
}
