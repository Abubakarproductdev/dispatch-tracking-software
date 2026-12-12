/**
 * Broker call: load details first, then the facility, then extra charges, then the rate, then the paperwork.
 * Every detail is written straight into the load form (see brokerFields.ts).
 */
import { makeScript, str, type CallField, type ScriptNode } from './engine';
import { YES_NO } from './options';
import { US_TIME_ZONES } from '@/lib/defaults';

const SECTIONS = ['Before the call', 'Opening', 'Load', 'Pickup and delivery', 'Extra charges', 'Rate', 'Payment and paperwork', 'Confirm', 'End of call'];

const yesNo = (key: string, label: string, hint?: string): CallField => ({ key, label, hint, type: 'choice', options: YES_NO });
const LOADING = [
  { value: 'live', label: 'Live (driver waits)' },
  { value: 'drop_trailer', label: 'Drop and hook' },
  { value: 'driver_unload', label: 'Driver helps' },
  { value: 'other', label: 'Other' },
];
const stopFields = (p: 'pu' | 'de'): CallField[] => [
  { key: `${p}_facility`, label: 'Company / facility', type: 'text' },
  { key: `${p}_street`, label: 'Street address', type: 'text' },
  { key: `${p}_city`, label: 'City', type: 'text' },
  { key: `${p}_state`, label: 'State', type: 'text', placeholder: 'TX' },
  { key: `${p}_zip`, label: 'ZIP', type: 'text' },
  { key: `${p}_date`, label: 'Date', type: 'date' },
  { key: `${p}_start`, label: 'From', type: 'time' },
  { key: `${p}_end`, label: 'To', type: 'time' },
  { key: `${p}_tz`, label: 'Time zone there', type: 'choice', options: US_TIME_ZONES.map((z) => ({ value: z.value, label: z.label })) },
  yesNo(`${p}_fcfs`, 'First come, first served?'),
  { key: `${p}_method`, label: p === 'pu' ? 'Loading' : 'Unloading', type: 'choice', options: LOADING },
  { key: `${p}_ref`, label: p === 'pu' ? 'Pickup number' : 'Delivery number', type: 'text' },
  { key: `${p}_notes`, label: 'Rules at the gate / notes', type: 'text', placeholder: 'PPE, check-in, overnight parking' },
];
const open = (d: Record<string, unknown>) => ['flatbed', 'step_deck', 'other'].includes(String(d.equipment ?? ''));
const reefer = (d: Record<string, unknown>) => d.equipment === 'reefer';
const followUpField: CallField = { key: 'followUpAt', label: 'Call again on', type: 'datetime' };

const nodes: ScriptNode[] = [
  {
    id: 'prep', section: 'Before the call', title: 'Before you dial', say: (_d, c) => `${c.truck}. Minimum: ${c.minRate}.`,
    why: 'You always call for a carrier you already work with. That keeps you a dispatcher for the carrier, not a broker.',
    tip: 'Check that the truck at the top is the right one, and that the carrier wants to go there. Have the load board page open.',
    fields: [
      { key: 'b_company', label: 'Broker company', type: 'text' },
      { key: 'b_phone', label: 'Broker phone', type: 'tel' },
      { key: 'b_loadId', label: 'Load or reference number', type: 'text' },
      { key: 'truckLocation', label: 'Truck will be empty in', type: 'text', placeholder: 'City, state' },
    ],
    next: 'open',
  },
  {
    id: 'open', section: 'Opening', title: 'Say hello', say: (d, c) => `Hi, this is ${c.me}, dispatcher for ${c.carrier}. I’m calling about your load${str(d, 'b_loadId') ? ` ${str(d, 'b_loadId')}` : ''}${str(d, 'pu_city') ? ` from ${str(d, 'pu_city')}` : ''}${str(d, 'de_city') ? ` to ${str(d, 'de_city')}` : ''}. Is it still available?`,
    why: 'Say which carrier you are calling for. Ask if it is open before anything else.',
    fields: [{ key: 'b_contact', label: 'Who am I talking to?', type: 'text' }],
    answers: [
      { id: 'yes', label: 'Yes, it’s available', set: { stillAvailable: 'yes' }, next: 'basics' },
      { id: 'covered', label: 'It’s covered', next: 'covered' },
      { id: 'mc', label: 'What’s your MC?', next: 'mc' },
      { id: 'who', label: 'Are you the carrier or a dispatcher?', reply: 'I’m the dispatcher. I work for the carrier, under their authority.', next: 'mc' },
      { id: 'where', label: 'Where’s your truck?', next: 'truck_where' },
      { id: 'hold', label: 'Offers are still coming in', reply: 'OK. What rate would you book it at right now?', next: 'basics' },
      { id: 'none', label: 'No answer / voicemail', next: 'end_no_answer' },
    ],
  },
  {
    id: 'covered', section: 'Opening', title: 'Already covered', say: (_d, c) => `OK, thanks. Do you have anything else picking up near ${c.location}? And can you keep me in mind if it falls off?`,
    why: 'A covered load often leads to the next one.',
    answers: [
      { id: 'other', label: 'Yes, another load', reply: 'Great, tell me about it.', next: 'basics' },
      { id: 'backup', label: 'I’ll call you if it falls off', next: 'end_covered' },
      { id: 'no', label: 'Nothing now', next: 'end_covered' },
    ],
  },
  {
    id: 'mc', section: 'Opening', title: 'They ask for the MC', say: (_d, c) => `Sure. The carrier is ${c.carrier}, MC ${c.mc}.`,
    why: 'Brokers check authority, insurance and age first. The carrier’s MC, never one of your own.',
    answers: [
      { id: 'ok', label: 'OK, you’re good', next: 'basics' },
      { id: 'not_setup', label: 'You’re not set up with us', set: { packetRequired: 'yes' }, reply: 'No problem. Please email me the carrier packet. We’ll send it back today. Is the load open meanwhile?', next: 'basics' },
      { id: 'new', label: 'Authority is too new', reply: 'I understand. How many days do you need? Is there someone who can make an exception?', next: 'authority_new' },
      { id: 'insurance', label: 'Insurance is too low', reply: 'What amount do you need? I’ll ask the carrier.', next: 'authority_new' },
      { id: 'no', label: 'We can’t use this carrier', next: 'end_not_accepted' },
    ],
  },
  {
    id: 'authority_new', section: 'Opening', title: 'They have a minimum', say: 'So I know for next time: what exactly do you require?', fields: [{ key: 'restrictions', label: 'What they require', type: 'text', placeholder: 'Authority 180 days, $100k cargo' }],
    answers: [
      { id: 'exception', label: 'We can make an exception', next: 'basics' },
      { id: 'no', label: 'No exception', next: 'end_not_accepted' },
    ],
  },
  {
    id: 'truck_where', section: 'Opening', title: 'Where the truck is', say: (_d, c) => `The truck is ${c.location === '[truck location]' ? 'close by' : `in ${c.location}`}. Let me check the pickup time before I promise anything.`,
    tip: 'Say the real place and time. Never promise a pickup the driver cannot legally make.',
    fields: [{ key: 'truckLocation', label: 'Truck will be empty in', type: 'text' }], next: 'basics',
  },
  // --- Load ------------------------------------------------------------------------
  {
    id: 'basics', section: 'Load', title: 'What is it?', say: 'What’s the commodity, how much does it weigh, and what trailer do you need?',
    why: 'If it does not fit the truck, stop here and save everyone time.',
    fields: [
      { key: 'commodity', label: 'Commodity', type: 'text' },
      { key: 'weight', label: 'Total weight', type: 'number', unit: 'lbs' },
      { key: 'equipment', label: 'Trailer needed', type: 'choice', options: ['dry_van', 'reefer', 'flatbed', 'step_deck', 'power_only', 'box_truck', 'sprinter_van', 'other'].map((v) => ({ value: v, label: v.replace(/_/g, ' ') })) },
      { key: 'lengthNeeded', label: 'Trailer length needed', type: 'number', unit: 'ft' },
      { key: 'pallets', label: 'Pallets', type: 'number' },
      { key: 'pieces', label: 'Pieces', type: 'number' },
      yesNo('hazmat', 'Hazmat?'),
      { key: 'tempMin', label: 'Coldest temperature', type: 'number', unit: '°F', showIf: reefer },
      { key: 'tempMax', label: 'Warmest temperature', type: 'number', unit: '°F', showIf: reefer },
    ],
    answers: [
      { id: 'fits', label: 'It fits our truck', next: 'size' },
      { id: 'no_fit', label: 'It does not fit', reply: 'That won’t fit this truck.', next: 'covered' },
      { id: 'wrong_posting', label: 'Different from the posting', reply: 'OK, thanks for telling me. Let me write down the right details.', next: 'size' },
    ],
    next: 'size',
  },
  {
    id: 'size', section: 'Load', title: 'Size of the freight', say: 'What are the dimensions? And is it stackable or oversize?',
    why: 'Over 102 inches wide, or too tall for the route, needs permits and changes everything.',
    tip: 'Different sizes on one load? Add the others under “All details”.',
    fields: [
      { key: 'dimLength', label: 'Length', type: 'number', unit: 'in' },
      { key: 'dimWidth', label: 'Width', type: 'number', unit: 'in' },
      { key: 'dimHeight', label: 'Height', type: 'number', unit: 'in' },
      { key: 'dimQty', label: 'How many', type: 'number' },
      yesNo('stackable', 'Stackable?'),
      { key: 'handling', label: 'Special handling', type: 'text', placeholder: 'Fragile, high value, oversize' },
    ],
    next: 'pickup',
  },
  // --- Stops ----------------------------------------------------------------------------
  {
    id: 'pickup', section: 'Pickup and delivery', title: 'Pickup', say: 'Where exactly does it pick up? Address, date, and is it an appointment or first come, first served?',
    why: 'The exact address decides empty miles and the route. “Near Chicago” is not enough.', fields: stopFields('pu'), next: 'delivery',
    answers: [
      { id: 'got', label: 'Got the address' },
      { id: 'after', label: 'I’ll give it after booking', reply: 'I understand. I need at least the city, ZIP and the time window to check the route and the driver’s hours.' },
      { id: 'cant', label: 'We can’t make that time', reply: 'Our truck can’t be there by then. Can they move the appointment?', next: 'move_time' },
    ],
  },
  {
    id: 'delivery', section: 'Pickup and delivery', title: 'Delivery', say: 'And where does it deliver? Address, date and time? Any other stops?',
    why: 'Extra stops and tight delivery times need more money or more time.',
    tip: 'More than two stops? Add them under “All details”. Then check the Route map.', fields: stopFields('de'), next: 'miles',
    answers: [
      { id: 'got', label: 'Got the address' },
      { id: 'tight', label: 'The time is too tight', reply: 'That’s tight with the driver’s legal hours. Can the delivery move?', next: 'move_time' },
    ],
  },
  {
    id: 'move_time', section: 'Pickup and delivery', title: 'Move the appointment', say: 'What’s the latest they will take the truck?',
    tip: 'If it does not work within the driver’s legal hours, do not take it.', fields: [{ key: 'timeNote', label: 'What they said', type: 'text' }],
    answers: [
      { id: 'yes', label: 'They can move it', reply: 'Great. Let me write down the new time.', next: 'pickup' },
      { id: 'ok', label: 'It works after all', next: 'miles' },
      { id: 'no', label: 'It cannot move', next: 'covered' },
    ],
  },
  {
    id: 'miles', section: 'Pickup and delivery', title: 'Miles', say: 'How many loaded miles do you show?',
    why: 'Rate per mile depends on this. Compare their number with your own.', tip: 'Open “Route map” above to check the truck route, tolls and weather.',
    fields: [{ key: 'loadedMiles', label: 'Loaded miles', type: 'number' }, { key: 'deadhead', label: 'Empty miles to pickup', type: 'number' }], next: 'loading',
  },
  // --- Extra charges ----------------------------------------------------------------------
  {
    id: 'loading', section: 'Extra charges', title: 'Loading and unloading', say: 'Who loads and unloads? Does the driver need to touch the freight, or bring anything special?',
    fields: [
      yesNo('driverAssist', 'Driver must help?'),
      yesNo('palletJack', 'Pallet jack?'),
      yesNo('liftgate', 'Liftgate?'),
      yesNo('loadBars', 'Straps or load bars?'),
      { ...yesNo('tarps', 'Tarps?'), showIf: open },
      { ...yesNo('chains', 'Chains and binders?'), showIf: open },
      yesNo('seal', 'Sealed load?'),
    ],
    next: 'lumper',
  },
  {
    id: 'lumper', section: 'Extra charges', title: 'Lumper', say: 'Is there a lumper at delivery? Who pays, and how do we get it back?',
    explain: 'A lumper is a crew at the warehouse that unloads the truck for a fee.', why: 'Get the answer before booking. Later it is hard to collect.',
    fields: [yesNo('lumperExpected', 'Lumper expected?'), { key: 'lumperAmount', label: 'Amount, if known', type: 'number', unit: '$', showIf: (d) => d.lumperExpected === 'yes' }, { key: 'lumperNotes', label: 'Who pays and how (Comcheck, EFS, receipt)', type: 'text', showIf: (d) => d.lumperExpected === 'yes' }],
    next: 'accessorials',
  },
  {
    id: 'accessorials', section: 'Extra charges', title: 'Detention, layover, TONU', say: 'What do you pay for detention, and after how many hours? And layover and truck-ordered-not-used?',
    explain: 'Detention is pay for waiting. Layover is pay for waiting until the next day. TONU is pay when the load is cancelled after the truck was sent.',
    why: 'If it is not on the rate confirmation, it usually does not get paid.',
    fields: [
      { key: 'detentionFree', label: 'Free hours', type: 'number' },
      { key: 'detentionAmount', label: 'Detention', type: 'text', placeholder: 'e.g. $ per hour' },
      { key: 'layoverAmount', label: 'Layover', type: 'text' },
      { key: 'tonuAmount', label: 'TONU', type: 'text' },
    ],
    next: 'rate',
    answers: [
      { id: 'ok', label: 'Got the numbers', reply: 'Thanks. Please put that on the rate confirmation.' },
      { id: 'none', label: 'We don’t pay that', reply: 'I need that covered, the driver can’t wait for free. Can you add it, or put it in the rate?' },
      { id: 'later', label: 'Case by case', reply: 'Please write the rule on the rate confirmation, so we both know it.' },
    ],
  },
  // --- Rate ------------------------------------------------------------------------------------
  {
    id: 'rate', section: 'Rate', title: 'Ask for the rate', say: 'What’s the best rate you can do on this one? Is that all in?',
    why: 'Let them say the first number.', panel: 'rate',
    fields: [{ key: 'offer', label: 'Their offer', type: 'number', unit: '$' }, yesNo('allIn', 'All in (fuel included)?'), yesNo('negotiable', 'Can it move?')],
    answers: [
      { id: 'good', label: 'It works for us', next: 'terms' },
      { id: 'low', label: 'Too low, they can talk', set: { negotiable: 'yes' }, next: 'counter' },
      { id: 'ask_me', label: 'What do you need?', next: 'counter' },
      { id: 'firm', label: 'That’s all I have', set: { negotiable: 'no' }, next: 'firm' },
      { id: 'post', label: 'It changed from the posting', reply: 'The posting was higher. What changed?', next: 'counter' },
    ],
  },
  {
    id: 'counter', section: 'Rate', title: 'Give our number', say: (_d, c) => c.ask,
    why: 'Give one number and one reason, then stay quiet.', tip: 'Good reasons: empty miles, weight, a tight time, a slow area after delivery. Only use a true one.', panel: 'rate',
    fields: [{ key: 'ourAsk', label: 'We asked for', type: 'number', unit: '$' }, { key: 'brokerCounter', label: 'They answered', type: 'number', unit: '$' }],
    answers: [
      { id: 'yes', label: 'They accept our rate', reply: 'Great. Then let’s finish the details.', next: 'agreed' },
      { id: 'middle', label: 'They come up, but lower', next: 'middle' },
      { id: 'no', label: 'They won’t move', set: { negotiable: 'no' }, next: 'firm' },
      { id: 'boss', label: 'I have to ask my manager', reply: 'Sure. How long will it take? I have the truck until then.', next: 'end_negotiating' },
    ],
  },
  {
    id: 'middle', section: 'Rate', title: 'Meet in the middle', say: 'If you can meet me in the middle, I’ll take it to my carrier right now.',
    tip: 'Never go under the carrier’s minimum without asking them.', panel: 'rate', fields: [{ key: 'brokerCounter', label: 'Their new offer', type: 'number', unit: '$' }],
    answers: [
      { id: 'yes', label: 'Deal', next: 'agreed' },
      { id: 'no', label: 'No', next: 'firm' },
    ],
  },
  {
    id: 'firm', section: 'Rate', title: 'They won’t move', say: 'OK. If the rate can’t move, can you help another way? Quick pay with no fee, detention after one hour, or a later delivery?',
    panel: 'rate',
    answers: [
      { id: 'extra', label: 'Yes, they give something', reply: 'That helps. Please put it on the rate confirmation.', next: 'agreed' },
      { id: 'enough', label: 'No, but the rate is enough', next: 'agreed' },
      { id: 'ask_carrier', label: 'I’ll ask the carrier', reply: 'Let me check with my carrier and call you right back.', next: 'end_negotiating' },
      { id: 'no', label: 'No, it’s too low', next: 'walk' },
    ],
  },
  {
    id: 'walk', section: 'Rate', title: 'Say no politely', say: (_d, c) => `I can’t do it at that rate. If it opens up, please call me at ${c.myPhone}. Do you have anything else near ${c.location}?`,
    answers: [
      { id: 'back', label: 'They come back with more', next: 'rate' },
      { id: 'other', label: 'Another load', next: 'basics' },
      { id: 'no', label: 'Nothing else', next: 'end_no_rate' },
    ],
  },
  {
    id: 'agreed', section: 'Rate', title: 'Write down the agreed rate', say: 'So the rate is this total, all in. Is that right?',
    why: 'Say it out loud once. This is the number that must be on the rate confirmation.', fields: [{ key: 'offer', label: 'Agreed rate', type: 'number', unit: '$' }, yesNo('allIn', 'All in (fuel included)?')], panel: 'rate', next: 'terms',
  },
  // --- Payment and paperwork ------------------------------------------------------------------------
  {
    id: 'terms', section: 'Payment and paperwork', title: 'Payment terms', say: 'What are your payment terms? Do you have quick pay, and what does it cost?',
    explain: 'Payment terms are the days until the broker pays. Quick pay is faster, for a fee.',
    fields: [{ key: 'payDays', label: 'Pays in', type: 'number', unit: 'days' }, yesNo('quickPay', 'Quick pay?'), { key: 'quickPayFee', label: 'Quick pay fee', type: 'number', unit: '%', showIf: (d) => d.quickPay === 'yes' }], next: 'tracking',
  },
  {
    id: 'tracking', section: 'Payment and paperwork', title: 'Tracking', say: 'Do you need a tracking app? How often do you want updates, and who gets them?',
    why: 'Missed tracking is a common reason for a pay cut.',
    fields: [yesNo('trackApp', 'Tracking app?'), { key: 'trackAppName', label: 'Which app', type: 'text', placeholder: 'MacroPoint, FourKites…', showIf: (d) => d.trackApp === 'yes' }, { key: 'checkCalls', label: 'Check calls', type: 'text', placeholder: 'Every 4 hours, email to…' }], next: 'paperwork',
  },
  {
    id: 'paperwork', section: 'Payment and paperwork', title: 'Packet and documents', say: 'Are we set up with you, or do you need a carrier packet? Which documents do you need after delivery?',
    fields: [
      yesNo('packetRequired', 'Carrier packet needed?'),
      { key: 'docsNeeded', label: 'Documents they want', type: 'text', placeholder: 'Signed BOL/POD, lumper receipt' },
      { key: 'b_email', label: 'Email for paperwork', type: 'email' },
      { key: 'restrictions', label: 'Rules or limits', type: 'text', placeholder: 'No re-brokering, no team swap' },
    ],
    next: 'verify',
  },
  {
    id: 'verify', section: 'Payment and paperwork', title: 'Check the broker', say: 'What’s your company’s MC number, and the best number to reach you after hours?',
    why: 'Anyone can say they are a broker. Check it before you share documents.',
    tip: 'Look up the MC, then call back on the phone number shown by FMCSA. Warning signs: a free email address, a name that does not match, a rate far above the market, pressure to hurry, or money paid through someone else.',
    fields: [{ key: 'b_mc', label: 'Broker MC', type: 'text' }, { key: 'redFlags', label: 'Anything strange?', type: 'text' }],
    answers: [
      { id: 'ok', label: 'Checked, it matches', set: { brokerChecked: 'yes' }, next: 'recap' },
      { id: 'later', label: 'I’ll check after the call', next: 'recap' },
      { id: 'refuse', label: 'Won’t give the MC', set: { redFlags: 'Refused to give the MC number' }, reply: 'I can’t book without it. Please email me from your company address and I’ll look at it again.', next: 'end_negotiating' },
    ],
  },
  // --- Confirm ------------------------------------------------------------------------------------------
  {
    id: 'recap', section: 'Confirm', title: 'Read it back', say: 'Let me read it back to you so we have the same thing.', panel: 'recap',
    why: 'Mistakes found now cost nothing.', next: 'carrier_ok',
    answers: [
      { id: 'right', label: 'All correct' },
      { id: 'stops', label: 'Pickup or delivery changed', reply: 'OK, let me fix that. The rate may change if the miles change.', next: 'pickup' },
      { id: 'extra', label: 'They want something more', next: 'more' },
      { id: 'rate', label: 'The rate is different', next: 'rate' },
    ],
  },
  { id: 'more', section: 'Confirm', title: 'New requirement', say: 'OK, what else do you need? If it costs the driver time or money, I’ll need it in the rate.', fields: [{ key: 'restrictions', label: 'What they want', type: 'text' }], next: 'recap' },
  {
    id: 'carrier_ok', section: 'Confirm', title: 'The carrier decides', say: 'Please hold it for me for a few minutes. I’ll get my carrier’s OK and call you right back.',
    why: 'Never book without the carrier’s yes. It is their authority and their truck.',
    answers: [
      { id: 'has_ok', label: 'The carrier already said yes', next: 'close' },
      { id: 'need_ok', label: 'I have to ask the carrier', next: 'end_waiting' },
      { id: 'no_hold', label: 'They can’t hold it', reply: 'I understand. I’ll call you back in five minutes.', next: 'end_waiting' },
    ],
  },
  {
    id: 'close', section: 'End of call', title: 'Close: accepted', say: (d) => `We’ll take it. Please send the rate confirmation${str(d, 'b_email') ? ` from ${str(d, 'b_email')}` : ''} with the rate, both addresses, the times and the detention terms. I’ll check it and send it back signed. Nothing moves before that. Thank you.`,
    tip: 'This saves the load. It is still not booked: the carrier’s OK, the packet and the rate confirmation come next, on the load page.', end: 'load_accepted',
  },
  { id: 'end_waiting', section: 'End of call', title: 'Close: waiting for the carrier', say: 'Thank you. I’ll call you right back.', end: 'waiting_carrier_ok' },
  { id: 'end_negotiating', section: 'End of call', title: 'Close: still open', say: 'OK. I’ll call you back.', fields: [followUpField], end: 'negotiating' },
  { id: 'end_no_rate', section: 'End of call', title: 'Close: no deal', say: 'Thanks for your time. Let’s work on the next one.', end: 'rate_not_agreed' },
  { id: 'end_covered', section: 'End of call', title: 'Close: covered', say: (_d, c) => `No problem. My number is ${c.myPhone}. Thank you.`, end: 'load_covered' },
  { id: 'end_not_accepted', section: 'End of call', title: 'Close: carrier not accepted', say: 'I understand. Thanks for telling me. I’ll call again when that changes.', end: 'carrier_not_accepted' },
  { id: 'end_no_answer', section: 'End of call', title: 'Leave a voicemail', say: (d, c) => `Hi, this is ${c.me}, dispatcher for ${c.carrier}. I have a truck for your load${str(d, 'b_loadId') ? ` ${str(d, 'b_loadId')}` : ''}. Please call me at ${c.myPhone}. Thank you.`, fields: [followUpField], end: 'no_answer' },
];

export const BROKER_SCRIPT = makeScript('prep', SECTIONS, nodes, [
  { id: 'low', label: '“That’s the best I can do.”', say: 'I hear you. With the empty miles and the fuel, I need a little more to make it work. What can you do to help me?', goTo: [{ label: 'Give our number', node: 'counter' }, { label: 'Ask for other help', node: 'firm' }] },
  { id: 'many', label: '“I have other trucks at that price.”', say: 'I understand. Mine is close, empty and on time. If they fall through, call me first.', goTo: [{ label: 'Say no politely', node: 'walk' }] },
  { id: 'mc', label: '“What’s your MC number?”', say: (_d, c) => `The carrier is ${c.carrier}, MC ${c.mc}.`, goTo: [{ label: 'Go to the MC step', node: 'mc' }] },
  { id: 'info', label: '“Send me the carrier’s documents.”', say: 'Sure. Please send your packet from your company email, and I’ll reply with the insurance certificate, W-9 and authority.', goTo: [{ label: 'Paperwork', node: 'paperwork' }] },
  { id: 'changed', label: '“The pickup or delivery changed.”', say: 'OK, give me the new address and time. I’ll check the miles and the hours again before I say yes.', goTo: [{ label: 'Change the pickup', node: 'pickup' }, { label: 'Change the delivery', node: 'delivery' }] },
  { id: 'more', label: '“The customer also needs…”', say: 'What exactly do they need? If it adds time or cost, I need it in the rate and on the rate confirmation.', goTo: [{ label: 'Write it down', node: 'more' }] },
  { id: 'hurry', label: '“Book it now or it’s gone.”', say: 'I want to take it. I need two minutes to check the route and call my carrier.' },
  { id: 'push', label: '“Can he just drive through the night?”', say: 'Only inside his legal hours. If it doesn’t fit, we need a later appointment.', goTo: [{ label: 'Move the appointment', node: 'move_time' }] },
  { id: 'covered', label: '“It’s covered.”', say: 'OK. What else do you have in that area?', goTo: [{ label: 'Covered', node: 'covered' }] },
]);
