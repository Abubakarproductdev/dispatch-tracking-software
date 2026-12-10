import type { DbRecord } from '@/lib/db';
import type { AuthorityResult, YesNoUnknown } from '@/types/carrier';

export interface BrokerContact {
  id: string;
  name: string;
  /** e.g. "Dispatch / load planner", "Carrier setup", "Accounts payable", "After hours" */
  role: string;
  phone: string;
  email: string;
}

export type PacketStatus = 'not_sent' | 'sent' | 'approved' | 'rejected';

/** Things a broker may ask for in its carrier setup packet. Each broker is different. */
export type PacketItem =
  | 'broker_carrier_agreement'
  | 'w9'
  | 'coi'
  | 'mc_authority'
  | 'carrier_profile'
  | 'noa_or_payment'
  | 'voided_check';

export type SendChannel = 'email' | 'portal' | 'fax' | 'mail' | 'unknown';

/** One carrier's setup with this broker. */
export interface CarrierSetup {
  carrierId: string;
  status: PacketStatus;
  /** Local dates YYYY-MM-DD. */
  sentOn: string | null;
  sentBy: string;
  /** Portal name or email address it was sent to. */
  sentTo: string;
  responseOn: string | null;
  note: string;
}

export interface BrokerFields {
  companyName: string;
  mcNumber: string;
  dotNumber: string;
  mainPhone: string;
  mainEmail: string;
  portalUrl: string;
  afterHoursContact: string;
  contacts: BrokerContact[];

  authorityResult: AuthorityResult;
  authorityCheckedBy: string;
  authorityCheckedOn: string | null;

  /** Days until the broker pays after receiving the invoice (e.g. 30). */
  paymentTermsDays: number | null;
  quickPay: YesNoUnknown;
  quickPayFeePercent: number | null;
  quickPayDays: number | null;
  invoiceChannel: SendChannel;
  /** Email address, portal name or mailing address for invoices. */
  invoiceSendTo: string;
  invoiceInstructions: string;

  packetItems: PacketItem[];
  packetOtherItems: string;
  packetChannel: SendChannel;
  packetSendTo: string;
  carrierSetups: CarrierSetup[];

  trackingRequirements: string;
  notes: string;
}

export type Broker = DbRecord & BrokerFields;
