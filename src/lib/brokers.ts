/**
 * Broker rules: per-carrier setup packet status and things to check.
 */
import type {
  BrokerFields,
  CarrierSetup,
  PacketItem,
  PacketStatus,
  SendChannel,
} from '@/types/broker';

export const PACKET_STATUS_LABELS: Record<PacketStatus, string> = {
  not_sent: 'Not sent',
  sent: 'Sent, waiting',
  approved: 'Approved',
  rejected: 'Rejected',
};

export const PACKET_ITEM_LABELS: Record<PacketItem, string> = {
  broker_carrier_agreement: 'Signed broker–carrier agreement',
  w9: 'W-9',
  coi: 'Certificate of Insurance (COI)',
  mc_authority: 'MC authority / DOT details',
  carrier_profile: 'Carrier profile & contacts',
  noa_or_payment: 'Factoring NOA / payment details',
  voided_check: 'Voided check (if no factoring)',
};

export const PACKET_ITEM_ORDER = Object.keys(PACKET_ITEM_LABELS) as PacketItem[];

export const CHANNEL_LABELS: Record<SendChannel, string> = {
  email: 'Email',
  portal: 'Online portal',
  fax: 'Fax',
  mail: 'Mail',
  unknown: 'Not known yet',
};

export function emptyBrokerFields(): BrokerFields {
  return {
    companyName: '',
    mcNumber: '',
    dotNumber: '',
    mainPhone: '',
    mainEmail: '',
    portalUrl: '',
    afterHoursContact: '',
    contacts: [],
    authorityResult: 'not_checked',
    authorityCheckedBy: '',
    authorityCheckedOn: null,
    paymentTermsDays: null,
    quickPay: 'unknown',
    quickPayFeePercent: null,
    quickPayDays: null,
    invoiceChannel: 'unknown',
    invoiceSendTo: '',
    invoiceInstructions: '',
    packetItems: [],
    packetOtherItems: '',
    packetChannel: 'unknown',
    packetSendTo: '',
    carrierSetups: [],
    trackingRequirements: '',
    notes: '',
  };
}

export function withBrokerDefaults(saved: Partial<BrokerFields>): BrokerFields {
  return { ...emptyBrokerFields(), ...saved };
}

export function emptyCarrierSetup(carrierId: string): CarrierSetup {
  return { carrierId, status: 'not_sent', sentOn: null, sentBy: '', sentTo: '', responseOn: null, note: '' };
}

/** This carrier's setup with the broker. A carrier that was never sent a packet is "not_sent". */
export function getCarrierSetup(broker: Pick<BrokerFields, 'carrierSetups'>, carrierId: string): CarrierSetup {
  return broker.carrierSetups.find((s) => s.carrierId === carrierId) ?? emptyCarrierSetup(carrierId);
}

export function packetStatusFor(broker: Pick<BrokerFields, 'carrierSetups'>, carrierId: string): PacketStatus {
  return getCarrierSetup(broker, carrierId).status;
}

/** Returns a new broker with one carrier's setup changed (other carriers untouched). */
export function updateCarrierSetup(
  broker: BrokerFields,
  carrierId: string,
  patch: Partial<Omit<CarrierSetup, 'carrierId'>>
): BrokerFields {
  const current = getCarrierSetup(broker, carrierId);
  const next = { ...current, ...patch };
  const others = broker.carrierSetups.filter((s) => s.carrierId !== carrierId);
  return { ...broker, carrierSetups: [...others, next] };
}

/** How many carriers are approved with this broker. */
export function approvedCount(broker: Pick<BrokerFields, 'carrierSetups'>): number {
  return broker.carrierSetups.filter((s) => s.status === 'approved').length;
}

/** Things to check before working with this broker. */
export function getBrokerWarnings(broker: BrokerFields): string[] {
  const warnings: string[] = [];
  if (broker.authorityResult === 'inactive') warnings.push('Broker authority is NOT active on FMCSA: do not book');
  if (broker.authorityResult === 'not_checked') warnings.push('Broker authority not checked on FMCSA yet');
  if (!broker.mcNumber.trim()) warnings.push('MC number missing');
  if (!broker.mainPhone.trim() && broker.contacts.every((c) => !c.phone.trim())) warnings.push('No phone number');
  if (broker.paymentTermsDays === null) warnings.push('Payment terms unknown');
  if (broker.invoiceChannel === 'unknown' || !broker.invoiceSendTo.trim()) warnings.push('Where to send invoices not entered');
  if (broker.packetItems.length === 0 && !broker.packetOtherItems.trim()) warnings.push('Setup packet requirements not entered');
  return warnings;
}
