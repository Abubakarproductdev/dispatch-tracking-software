/**
 * Copy-ready messages for each moment of a load, built from what is on the load.
 * Unknown values stay as [brackets] for the dispatcher to fill: nothing is guessed. Pure.
 */
import type { DriverSheet } from '@/lib/driverSheet';
import type { LoadFields } from '@/types/loadRecord';

export type MessageId =
  | 'booked' | 'pickup_instructions' | 'arrival_30' | 'pickup_checkin' | 'bol_confirm'
  | 'loaded' | 'in_transit' | 'delivery_approaching' | 'delivered';

export interface ReadyMessage {
  id: MessageId;
  title: string;
  to: 'Driver' | 'Broker';
  /** When to send it. */
  when: string;
  text: string;
}

/** What the dispatcher typed for this update (location / ETA / time), used in the messages. */
export interface MessageInputs {
  location: string;
  eta: string;
}

const fill = (v: string | null | undefined, placeholder: string) => (v && v.trim() && v.trim() !== 'Unknown' ? v.trim() : `[${placeholder}]`);

export function buildMessages(
  load: Pick<LoadFields, 'brokerLoadNumber' | 'call' | 'tracking'>,
  sheet: DriverSheet,
  input: MessageInputs
): ReadyMessage[] {
  const c = load.call;
  const pu = sheet.stops.find((s) => s.kind === 'Pickup');
  const del = [...sheet.stops].reverse().find((s) => s.kind === 'Delivery');
  const num = fill(sheet.loadNumber, 'load #');
  const driver = sheet.driver.name === 'Unknown' ? '' : ` ${sheet.driver.name.split(' ')[0]}`;
  const loc = fill(input.location, 'location');
  const eta = fill(input.eta, 'ETA');
  const bol = load.tracking?.bol;
  const pieces = bol?.loadedPallets ?? bol?.bolPallets ?? c.freight.pallets;
  const seal = bol?.noSeal ? 'no seal' : bol?.sealNumber ? `seal ${bol.sealNumber}` : '[seal #]';
  const weather = sheet.weather?.warnings.length ? `\nWeather on the route: ${sheet.weather.warnings.slice(0, 2).join(' | ')}. Drive to conditions; stop safely and call me if it gets bad.` : '';
  const hours = '\nPlan your stops within your legal hours. If you cannot make the time legally, call me and I will fix it with the broker.';

  return [
    {
      id: 'booked', title: 'Load booked', to: 'Driver', when: 'Right after booking',
      text: `Hi${driver}, you are booked on load ${num}.\nPickup: ${fill(pu?.facility, 'shipper')}, ${fill(pu?.address, 'pickup address')}, ${fill(pu?.time, 'pickup time')}.\nDelivery: ${fill(del?.facility, 'receiver')}, ${fill(del?.address, 'delivery address')}, ${fill(del?.time, 'delivery time')}.\nFreight: ${sheet.freight.commodity}, ${sheet.freight.weight}. Full dispatch sheet coming next. Please reply "got it".`,
    },
    {
      id: 'pickup_instructions', title: 'Pickup instructions', to: 'Driver', when: 'With the dispatch sheet',
      text: `Pickup for load ${num}:\n${fill(pu?.facility, 'shipper')}\n${fill(pu?.address, 'address')}\nTime: ${fill(pu?.time, 'time')} · ${fill(pu?.appointment, 'appointment')}\nPickup #: ${fill(pu?.reference, 'pickup #')}\nContact: ${fill(pu?.contact, 'contact')}${pu?.notes ? `\nNotes: ${pu.notes}` : ''}${sheet.rules.length ? `\nRules: ${sheet.rules.join('; ')}` : ''}\nCheck count, condition and seal BEFORE you sign the BOL. Send me a clear BOL photo.${weather}${hours}`,
    },
    {
      id: 'arrival_30', title: '30 minutes from pickup', to: 'Broker', when: 'When the driver calls in about 30 minutes out',
      text: `Load ${num}: driver is about 30 minutes from pickup at ${fill(pu?.facility, 'shipper')}. Current location ${loc}, ETA ${eta}.`,
    },
    {
      id: 'pickup_checkin', title: 'Pickup check-in', to: 'Driver', when: 'When the driver arrives at the shipper',
      text: `When you check in, give them pickup # ${fill(pu?.reference, 'pickup #')} and load ${num}. Text me your check-in time. If they make you wait more than ${c.accessorials.detention.freeTimeHours ?? 2} hours, tell me right away (detention).`,
    },
    {
      id: 'bol_confirm', title: 'BOL confirmation', to: 'Driver', when: 'Before the driver leaves the shipper',
      text: `Before you leave, send me a clear photo of the signed BOL. Please confirm: ${c.freight.pallets ?? '[#]'} pallets / ${c.freight.pieces ?? '[#]'} pieces, ${c.freight.totalWeightLbs ? `${c.freight.totalWeightLbs.toLocaleString('en-US')} lbs` : '[weight] lbs'}, seal number. If anything does not match, do not sign clean: write the real count on the BOL and call me.`,
    },
    {
      id: 'loaded', title: 'Loaded', to: 'Broker', when: 'When the driver leaves the shipper',
      text: `Load ${num} is loaded and rolling. BOL ${fill(bol?.bolNumber, 'BOL #')}, ${pieces ?? '[#]'} pallets, ${seal}. ETA to ${fill(del?.facility, 'receiver')}: ${eta}. BOL photo attached.`,
    },
    {
      id: 'in_transit', title: 'In transit update', to: 'Broker', when: 'At every check call',
      text: `Load ${num} update: truck is near ${loc}, on schedule for delivery. ETA ${eta}.`,
    },
    {
      id: 'delivery_approaching', title: 'Delivery approaching', to: 'Broker', when: 'About 30–60 minutes from the receiver',
      text: `Load ${num}: driver is close to delivery at ${fill(del?.facility, 'receiver')}. Location ${loc}, ETA ${eta}.`,
    },
    {
      id: 'delivered', title: 'Delivered', to: 'Broker', when: 'When the POD is signed',
      text: `Load ${num} delivered at ${fill(del?.facility, 'receiver')} at ${eta === '[ETA]' ? '[time]' : eta}. POD attached${c.lumper.expected === 'yes' ? ', lumper receipt attached' : ''}. [Clean delivery / exceptions noted on POD: ...]`,
    },
  ];
}

export type BrokerNews = 'position' | 'near' | 'arrived' | 'loaded' | 'late' | 'delivered';
export const BROKER_NEWS: { id: BrokerNews; label: string }[] = [
  { id: 'position', label: 'Position' },
  { id: 'near', label: '15 min away' },
  { id: 'arrived', label: 'Arrived' },
  { id: 'loaded', label: 'Loaded' },
  { id: 'late', label: 'Running late' },
  { id: 'delivered', label: 'Delivered' },
];

/** Is the truck still on its way to the pickup? Then "arrived" and "ETA" mean the shipper. */
export const beforeLoading = (load: Pick<LoadFields, 'tracking'>) => !load.tracking?.updates.some((u) => ['loaded', 'in_transit', 'at_delivery', 'delivered'].includes(u.status));

/** What fits the last thing the driver reported. */
export function newsFor(load: Pick<LoadFields, 'tracking'>): BrokerNews {
  switch (load.tracking?.updates.at(-1)?.status) {
    case 'at_pickup':
    case 'at_delivery':
      return 'arrived';
    case 'loaded':
      return 'loaded';
    case 'delivered':
      return 'delivered';
    default:
      return 'position';
  }
}

/** The task that a call about this news finishes. */
export function newsTask(news: BrokerNews, load: Pick<LoadFields, 'tracking'>): string {
  const pickup = beforeLoading(load);
  if (news === 'arrived') return pickup ? 'pre.told_arrived' : 'del.told_arrived';
  if (news === 'near') return pickup ? 'pre.near' : 'go.broker';
  if (news === 'late') return pickup ? 'pre.late' : 'go.delay';
  if (news === 'loaded') return 'post.broker';
  if (news === 'delivered') return 'del.broker';
  return pickup ? 'pre.eta' : 'go.broker';
}

/** Two short lines to read out or send. Only says what the dispatcher typed; the rest stays in [brackets]. */
export function brokerUpdateText(news: BrokerNews, load: Pick<LoadFields, 'brokerLoadNumber' | 'call' | 'tracking'>, input: MessageInputs): string {
  const stops = load.call.stops;
  const target = beforeLoading(load) ? stops.find((s) => s.type === 'pickup') : [...stops].reverse().find((s) => s.type === 'delivery');
  const last = [...stops].reverse().find((s) => s.type === 'delivery');
  const place = (s: typeof target, other: string) => fill([s?.city, s?.state].filter((v) => v?.trim()).join(', '), other);
  const num = `Load ${fill(load.brokerLoadNumber, 'load #')}`;
  const to = place(target, 'city');
  const at = fill(input.location, 'location');
  const eta = fill(input.eta, 'ETA');
  switch (news) {
    case 'near':
      return `${num}: the driver is about 15 minutes from the ${beforeLoading(load) ? 'pickup' : 'delivery'} in ${to}. Now near ${at}.`;
    case 'arrived':
      return `${num}: the driver has arrived in ${to}. Checked in at ${fill(input.eta, 'time')}.`;
    case 'loaded':
      return `${num}: loaded and on the way. ETA ${place(last, 'delivery city')}: ${eta}. BOL to follow.`;
    case 'late':
      return `${num}: the driver is running late. Now near ${at}. New ETA ${to}: ${eta}. Reason: [reason]. Can you ask if they will still take the truck?`;
    case 'delivered':
      return `${num}: delivered in ${place(last, 'delivery city')} at ${fill(input.eta, 'time')}. POD to follow.`;
    default:
      return `${num}: the truck is near ${at}. ETA ${to}: ${eta}.`;
  }
}
