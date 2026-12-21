/**
 * Who gives each trucking document, when, who signs it, and where it goes in this app.
 * Plain guidance for a new dispatcher. Pure data plus one helper.
 */
import type { DocType } from '@/types/document';
import type { LoadFields } from '@/types/loadRecord';

export type GuideOwner = 'carrier' | 'broker' | 'load';

export interface DocGuide {
  type: DocType;
  owner: GuideOwner;
  /** What it is, in one line. */
  what: string;
  from: string;
  when: string;
  signs: string;
  /** Where to upload it in this app. */
  where: string;
  /** Watch out for. */
  tip: string;
}

export const DOC_GUIDE: DocGuide[] = [
  { type: 'w9', owner: 'carrier', what: 'The carrier’s tax ID form. Brokers need it to pay.', from: 'Carrier (owner)', when: 'Once, when the carrier signs up with you; sent in every broker packet', signs: 'Carrier owner', where: 'Carriers page → the carrier → Documents', tip: 'Name and tax ID must match the MC authority exactly.' },
  { type: 'coi', owner: 'carrier', what: 'Certificate of insurance: auto liability and cargo.', from: 'The carrier’s insurance agent', when: 'At sign-up, and a new one for each broker (the broker is added as certificate holder)', signs: 'Insurance agent', where: 'Carriers page → the carrier → Documents, with the expiry date', tip: 'Check cargo limit and expiry date covers the whole trip. Ask the agent, not the driver.' },
  { type: 'carrier_packet', owner: 'broker', what: 'The broker’s setup forms: agreement, W-9, COI, MC letter, payment details.', from: 'Broker sends it; you fill it with the carrier', when: 'Before the first load with that broker', signs: 'Carrier owner (agreement pages)', where: 'Brokers page → the broker → Documents. Status in Steps → Carrier packet', tip: 'Never book until the broker says the carrier is approved.' },
  { type: 'rate_confirmation', owner: 'load', what: 'The broker’s written load terms: rate, stops, times, rules.', from: 'Broker', when: 'After the rate is agreed, before dispatch', signs: 'Carrier (or you, if the carrier authorised you in writing)', where: 'This load → Documents (RC, then signed RC)', tip: 'Check every line against what was agreed on the phone before signing.' },
  { type: 'bol', owner: 'load', what: 'Bill of lading: what was loaded, how much, where it goes.', from: 'Shipper', when: 'At pickup, before the truck leaves', signs: 'Shipper and driver (driver checks count, weight and seal first)', where: 'This load → Documents → BOL (driver sends a clear photo)', tip: 'If the count is wrong, the driver writes “shipper load and count” or the real count before signing.' },
  { type: 'scale_ticket', owner: 'load', what: 'Weight from a certified scale.', from: 'Truck stop scale (CAT scale etc.)', when: 'After loading, if the weight is close to the limit or the broker asks', signs: 'Nobody (printed ticket)', where: 'This load → Documents → Scale ticket', tip: 'Overweight on an axle? Driver goes back to the shipper to fix it. Never drive overweight.' },
  { type: 'temperature_record', owner: 'load', what: 'Reefer temperature download or pulp readings.', from: 'Driver (reefer unit)', when: 'At pickup (pre-cool), during transit if asked, and at delivery', signs: 'Driver; receiver may sign pulp readings', where: 'This load → Documents → Temperature record', tip: 'Keep it for every reefer load: it protects the carrier in a temperature claim.' },
  { type: 'lumper_receipt', owner: 'load', what: 'Receipt for paid unloading help.', from: 'Lumper company at the receiver', when: 'At delivery, when a lumper is paid', signs: 'Lumper company', where: 'This load → Documents → Lumper receipt', tip: 'Get the broker’s approval (and a Comchek code) before paying; the receipt is needed to be paid back.' },
  { type: 'detention_evidence', owner: 'load', what: 'In and out times showing how long the truck waited.', from: 'Driver (signed in/out times, ELD, tracking app)', when: 'At the stop, as it happens', signs: 'Shipper or receiver signs the times on the BOL if they will', where: 'This load → Documents → Detention evidence', tip: 'Tell the broker when free time is about to run out, not after.' },
  { type: 'layover_tonu_evidence', owner: 'load', what: 'Proof for layover or truck-ordered-not-used pay.', from: 'Broker’s message plus driver’s location', when: 'When the load is pushed to the next day or cancelled after dispatch', signs: 'Broker confirms in writing', where: 'This load → Documents → Layover / TONU evidence', tip: 'Get the amount agreed in writing (email or text) at the time.' },
  { type: 'pod', owner: 'load', what: 'Proof of delivery: the signed BOL from the receiver.', from: 'Receiver (via driver)', when: 'At delivery, before the driver leaves', signs: 'Receiver (name, date, time, any damage or shortage noted)', where: 'This load → Documents → POD', tip: 'Any exception written on it (short, damaged) must be told to the broker at once.' },
  { type: 'invoice', owner: 'load', what: 'The carrier’s bill to the broker.', from: 'You (Invoices)', when: 'After the POD is received', signs: 'Nobody', where: 'This load → Steps → Invoice', tip: 'Send with RC and POD (and lumper receipt) or the broker will not pay.' },
];

export const guideFor = (type: DocType) => DOC_GUIDE.find((g) => g.type === type);

/** The load documents this load needs, with why. Optional ones only when the load calls for them. */
export function loadDocsNeeded(load: Pick<LoadFields, 'call' | 'tracking'>): { type: DocType; required: boolean; why: string }[] {
  const c = load.call;
  const reefer = c.loadBasics.equipmentRequired === 'reefer';
  const lumper = c.lumper.expected === 'yes';
  const heavy = (c.freight.totalWeightLbs ?? 0) >= 40000;
  return [
    { type: 'rate_confirmation', required: true, why: 'Every load' },
    { type: 'rate_confirmation_signed', required: true, why: 'Every load' },
    { type: 'bol', required: true, why: 'Every load' },
    { type: 'pod', required: true, why: 'Every load: needed to get paid' },
    { type: 'temperature_record', required: reefer, why: reefer ? 'Reefer load' : 'Only for reefer loads' },
    { type: 'lumper_receipt', required: lumper, why: lumper ? 'Lumper expected' : 'Only if a lumper is paid' },
    { type: 'scale_ticket', required: false, why: heavy ? 'Heavy load: weigh it if close to the limit' : 'Only if asked or close to the weight limit' },
    { type: 'detention_evidence', required: false, why: 'Only if the truck waits past free time' },
    { type: 'layover_tonu_evidence', required: false, why: 'Only for layover or TONU' },
  ];
}
