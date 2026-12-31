/**
 * Carrier readiness rules: decides Ready / Not ready / Blocked and explains why.
 * This is an operations check, not a legal-compliance certificate.
 */
import type {
  CarrierDocument,
  CarrierDocumentType,
  CarrierFields,
  CarrierProfile,
} from '@/types/carrier';

export type CarrierStatus = 'Ready' | 'Not ready' | 'Blocked';

export interface CarrierReadiness {
  status: CarrierStatus;
  /** Why the carrier is Blocked or Not ready. Empty when Ready. */
  reasons: string[];
  /** Things to watch even when Ready (e.g. COI expiring soon). */
  warnings: string[];
}

export type DocumentRequirement = 'required' | 'optional' | 'not_applicable';

export const DOCUMENT_LABELS: Record<CarrierDocumentType, string> = {
  mc_certificate: 'MC letter',
  coi: 'Certificate of Insurance (COI)',
  w9: 'W-9 form',
  voided_check: 'Voided check (carrier bank details)',
  noa: 'Notice of Assignment (NOA, factoring)',
  dispatch_agreement: 'Carrier–dispatch agreement',
  boc3: 'BOC-3 (process agent filing)',
  hazmat_permit: 'Hazmat permit',
  liquor_permit: 'Liquor permit',
  dot_registration: 'DOT letter',
  drivers_license: 'Driver’s license',
};

export const DOCUMENT_ORDER: CarrierDocumentType[] = [
  'mc_certificate',
  'coi',
  'w9',
  'voided_check',
  'noa',
  'dispatch_agreement',
  'boc3',
  'hazmat_permit',
  'liquor_permit',
  'dot_registration',
  'drivers_license',
];

/** Documents whose expiry date matters. */
export const EXPIRING_DOCUMENTS: CarrierDocumentType[] = ['coi', 'hazmat_permit', 'liquor_permit'];

const SOON_DAYS = 30;
const AUTHORITY_RECHECK_DAYS = 30;

/** Which documents this carrier needs, based on its answers. */
export function documentRequirement(
  carrier: CarrierFields,
  type: CarrierDocumentType
): DocumentRequirement {
  switch (type) {
    case 'mc_certificate':
      // Only carriers crossing state lines for hire have MC authority.
      return carrier.operatingScope === 'intrastate' ? 'not_applicable' : 'required';
    case 'coi':
    case 'w9':
    case 'dot_registration':
      return 'required';
    case 'voided_check':
      // Broker pays the carrier directly only when there is no factoring company.
      return carrier.usesFactoring === 'yes' ? 'not_applicable' : carrier.usesFactoring === 'no' ? 'required' : 'optional';
    case 'noa':
      return carrier.usesFactoring === 'yes' ? 'required' : carrier.usesFactoring === 'no' ? 'not_applicable' : 'optional';
    case 'boc3':
    case 'dispatch_agreement':
    case 'drivers_license':
      return 'optional';
    case 'hazmat_permit':
      return carrier.haulsHazmat ? 'required' : 'not_applicable';
    case 'liquor_permit':
      return carrier.haulsLiquor ? 'required' : 'not_applicable';
  }
}

export function isDocumentOnFile(doc: CarrierDocument | undefined): boolean {
  return doc?.status === 'received' || doc?.status === 'checked';
}

/** Whole days from `today` to `date` (both YYYY-MM-DD). Negative = in the past. */
export function daysUntil(date: string, today: string): number {
  const ms = Date.parse(`${date}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`);
  return Math.round(ms / 86_400_000);
}

/** Today's date on this computer as YYYY-MM-DD. */
export function todayLocal(): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}

export function getCarrierReadiness(
  carrier: CarrierFields,
  today: string = todayLocal()
): CarrierReadiness {
  const blockers: string[] = [];
  const missing: string[] = [];
  const warnings: string[] = [];

  // --- Things that BLOCK the carrier ---
  if (carrier.manuallyBlocked) {
    blockers.push(`Blocked by dispatcher: ${carrier.blockReason.trim() || 'no reason written'}`);
  }
  if (carrier.authorityResult === 'inactive') {
    blockers.push('Authority is NOT active on FMCSA');
  }
  const coi = carrier.documents.coi;
  if (isDocumentOnFile(coi) && coi.expiresOn && daysUntil(coi.expiresOn, today) < 0) {
    blockers.push(`COI expired on ${coi.expiresOn}`);
  }

  // --- Missing information (Not ready) ---
  if (!carrier.companyName.trim()) missing.push('Company name missing');
  if (!carrier.dotNumber.trim()) missing.push('DOT number missing');
  if (carrier.operatingScope === 'unknown') {
    missing.push('Interstate or intrastate not answered');
  }
  if (carrier.operatingScope !== 'intrastate' && !carrier.mcNumber.trim()) {
    missing.push('MC number missing');
  }
  if (carrier.authorityResult === 'not_checked') {
    missing.push('Authority not checked on FMCSA yet');
  }
  if (carrier.usesFactoring === 'unknown') {
    missing.push('Factoring (yes/no) not answered');
  }
  if (carrier.usesFactoring === 'yes' && !carrier.factoringCompany.trim()) {
    missing.push('Factoring company name missing');
  }

  for (const type of DOCUMENT_ORDER) {
    if (documentRequirement(carrier, type) !== 'required') continue;
    const doc = carrier.documents[type];
    const label = shortLabel(type);
    if (doc?.status === 'needs_replacement') {
      missing.push(`${label} needs replacement`);
    } else if (doc?.status === 'requested') {
      missing.push(`${label} requested, not received yet`);
    } else if (!isDocumentOnFile(doc)) {
      missing.push(`${label} missing`);
    } else if (EXPIRING_DOCUMENTS.includes(type) && !doc.expiresOn) {
      missing.push(`${label} expiry date not entered`);
    }
  }

  // --- Warnings (still allowed) ---
  for (const type of EXPIRING_DOCUMENTS) {
    const doc = carrier.documents[type];
    if (!isDocumentOnFile(doc) || !doc.expiresOn) continue;
    const days = daysUntil(doc.expiresOn, today);
    if (days >= 0 && days <= SOON_DAYS) {
      warnings.push(
        days === 0
          ? `${shortLabel(type)} expires today`
          : `${shortLabel(type)} expires in ${days} day${days === 1 ? '' : 's'} (${doc.expiresOn})`
      );
    }
  }
  if (carrier.authorityResult === 'active' && carrier.authorityCheckedOn) {
    const age = -daysUntil(carrier.authorityCheckedOn, today);
    if (age > AUTHORITY_RECHECK_DAYS) {
      warnings.push(`Authority last checked ${age} days ago; check FMCSA again`);
    }
  }
  if (carrier.authorityResult === 'active' && !carrier.authorityCheckedOn) {
    warnings.push('Authority check date not entered');
  }

  if (blockers.length > 0) {
    return { status: 'Blocked', reasons: [...blockers, ...missing], warnings };
  }
  if (missing.length > 0) {
    return { status: 'Not ready', reasons: missing, warnings };
  }
  return { status: 'Ready', reasons: [], warnings };
}

function shortLabel(type: CarrierDocumentType): string {
  const short: Record<CarrierDocumentType, string> = {
    mc_certificate: 'MC letter',
    coi: 'COI',
    w9: 'W-9',
    voided_check: 'Voided check',
    noa: 'NOA',
    dispatch_agreement: 'Dispatch agreement',
    boc3: 'BOC-3',
    hazmat_permit: 'Hazmat permit',
    liquor_permit: 'Liquor permit',
    dot_registration: 'DOT letter',
    drivers_license: 'Driver’s license',
  };
  return short[type];
}

/** One-line summary for lists, e.g. "Not ready: COI missing". */
export function readinessSummary(readiness: CarrierReadiness): string {
  if (readiness.status === 'Ready') return 'Ready';
  const [first, ...rest] = readiness.reasons;
  return `${readiness.status}: ${first}${rest.length ? ` (+${rest.length} more)` : ''}`;
}

export function emptyCarrierProfile(): CarrierProfile {
  return {
    operatingType: 'unknown',
    authorityOwner: 'unknown',
    leasedToCompany: '',
    authorityAge: '',
    truckCount: '',
    driverCount: '',
    statesServed: '',
    preferredLanes: '',
    haulLength: [],
    avoid: '',
    findsLoads: [],
    dispatchNeeds: '',
    commPreference: 'unknown',
    relationship: 'unknown',
  };
}

export function emptyCarrierFields(): CarrierFields {
  const documents = Object.fromEntries(
    DOCUMENT_ORDER.map((type) => [type, { status: 'missing', expiresOn: null, note: '' }])
  ) as CarrierFields['documents'];

  return {
    companyName: '',
    dbaName: '',
    ownerName: '',
    phone: '',
    email: '',
    address: '',
    afterHoursContact: '',
    dotNumber: '',
    mcNumber: '',
    operatingScope: 'unknown',
    authorityResult: 'not_checked',
    authorityCheckedBy: '',
    authorityCheckedOn: null,
    authorityNote: '',
    usesFactoring: 'unknown',
    factoringCompany: '',
    factoringContact: '',
    haulsHazmat: false,
    haulsLiquor: false,
    profile: emptyCarrierProfile(),
    insurance: { agentName: '', agentPhone: '', autoLiability: null, cargo: null },
    costPerMile: null,
    costSheet: null,
    documents,
    manuallyBlocked: false,
    blockReason: '',
    notes: '',
  };
}

/** Fills in any field missing from an older saved record, so the form never breaks. */
export function withCarrierDefaults(saved: Partial<CarrierFields>): CarrierFields {
  const base = emptyCarrierFields();
  return {
    ...base,
    ...saved,
    profile: { ...base.profile, ...(saved.profile ?? {}) },
    insurance: { ...base.insurance, ...(saved.insurance ?? {}) },
    // Older numbers did not say whether tolls are in them.
    costPerMile: saved.costPerMile ? { ...saved.costPerMile, tollsIncluded: saved.costPerMile.tollsIncluded ?? 'unknown' } : null,
    costSheet: saved.costSheet ?? null,
    documents: { ...base.documents, ...(saved.documents ?? {}) },
  };
}
