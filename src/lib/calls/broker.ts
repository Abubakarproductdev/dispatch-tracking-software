/**
 * Broker call: load, pickup and delivery, extra charges, rate, paperwork.
 * Every detail is written straight into the load form (see brokerFields.ts).
 */
import { makeScript, str, type CallField, type ScriptNode } from './engine';
import { YES_NO } from './options';

const yesNo = (key: string, label: string): CallField => ({ key, label, type: 'choice', options: YES_NO });
const LOADING = [
  { value: 'live', label: 'Live' },
  { value: 'drop_trailer', label: 'Drop and hook' },
  { value: 'driver_unload', label: 'Driver helps' },
];
const TRAILERS = [
  { value: 'dry_van', label: 'Dry van' },
  { value: 'reefer', label: 'Reefer' },
  { value: 'flatbed', label: 'Flatbed' },
  { value: 'step_deck', label: 'Step deck' },
  { value: 'power_only', label: 'Power only' },
  { value: 'box_truck', label: 'Box truck' },
  { value: 'sprinter_van', label: 'Sprinter van' },
  { value: 'other', label: 'Other' },
];
const placeFields = (p: 'pu' | 'de'): CallField[] => [
  { key: `${p}_facility`, label: 'Company', type: 'text' },
  { key: `${p}_street`, label: 'Street', type: 'text' },
  { key: `${p}_city`, label: 'City', type: 'text' },
  { key: `${p}_state`, label: 'State', type: 'text' },
  { key: `${p}_zip`, label: 'ZIP', type: 'text' },
];
const timeFields = (p: 'pu' | 'de'): CallField[] => [
  { key: `${p}_date`, label: 'Date', type: 'date' },
  { key: `${p}_ref`, label: p === 'pu' ? 'Pickup number' : 'Delivery number', type: 'text' },
  { key: `${p}_start`, label: 'From', type: 'time' },
  { key: `${p}_end`, label: 'To', type: 'time' },
  yesNo(`${p}_fcfs`, 'First come, first served'),
  { key: `${p}_method`, label: p === 'pu' ? 'Loading' : 'Unloading', type: 'choice', options: LOADING },
];
const open = (d: Record<string, unknown>) => ['flatbed', 'step_deck', 'other'].includes(String(d.equipment ?? ''));
const reefer = (d: Record<string, unknown>) => d.equipment === 'reefer';
const followUpField: CallField = { key: 'followUpAt', label: 'Call again', type: 'datetime' };

const nodes: ScriptNode[] = [
  // --- Opening ---
  {
    id: 'prep', title: 'Broker and load', say: 'Which broker and load?', next: 'open',
    fields: [
      { key: 'b_company', label: 'Broker', type: 'text' },
      { key: 'b_phone', label: 'Phone', type: 'tel' },
      { key: 'b_loadId', label: 'Load number', type: 'text' },
      { key: 'truckLocation', label: 'Truck is in', type: 'text' },
    ],
  },
  {
    id: 'open', title: 'Still available?', say: (d, c) => `Hi, this is ${c.me}, dispatcher for ${c.carrier}. Is your load${str(d, 'b_loadId') ? ` ${str(d, 'b_loadId')}` : ''} still available?`,
    answers: [
      { id: 'yes', label: 'Yes', set: { stillAvailable: 'yes' }, next: 'basics' },
      { id: 'covered', label: 'It’s covered', next: 'covered' },
      { id: 'mc', label: 'What’s your MC?', next: 'mc' },
      { id: 'where', label: 'Where’s your truck?', next: 'truck_where' },
      { id: 'none', label: 'No answer', next: 'end_no_answer' },
    ],
  },
  {
    id: 'covered', title: 'Another load?', say: (_d, c) => `Do you have another load${c.location ? ` near ${c.location}` : ''}?`,
    answers: [
      { id: 'other', label: 'Yes', next: 'basics' },
      { id: 'no', label: 'No', next: 'end_covered' },
    ],
  },
  {
    id: 'mc', title: 'Is the carrier OK for them?', say: (_d, c) => `The carrier is ${c.carrier}, MC ${c.mc}. Is that OK?`,
    answers: [
      { id: 'ok', label: 'Yes', next: 'basics' },
      { id: 'not_setup', label: 'You need our packet', set: { packetRequired: 'yes' }, next: 'basics' },
      { id: 'new', label: 'MC is too new', next: 'authority_new' },
      { id: 'insurance', label: 'Insurance is too low', next: 'authority_new' },
      { id: 'no', label: 'No', next: 'end_not_accepted' },
    ],
  },
  {
    id: 'authority_new', title: 'Can they make an exception?', say: 'What do you need? Can you make an exception?', fields: [{ key: 'restrictions', label: 'What they need', type: 'text' }],
    answers: [
      { id: 'exception', label: 'Yes', next: 'basics' },
      { id: 'no', label: 'No', next: 'end_not_accepted' },
    ],
  },
  { id: 'truck_where', title: 'Where the truck is', say: 'Where is the truck now?', fields: [{ key: 'truckLocation', label: 'Truck is in', type: 'text' }], next: 'basics' },
  // --- Load ---
  {
    id: 'basics', title: 'What is it?', say: 'What’s the freight, the weight and the trailer?', next: 'size',
    fields: [
      { key: 'commodity', label: 'Freight', type: 'text' },
      { key: 'weight', label: 'Weight', type: 'number', unit: 'lbs' },
      { key: 'equipment', label: 'Trailer', type: 'choice', options: TRAILERS },
    ],
    answers: [
      { id: 'fits', label: 'Fits our truck' },
      { id: 'no_fit', label: 'Doesn’t fit', next: 'covered' },
    ],
  },
  {
    id: 'size', title: 'How much is it?', say: 'How many pallets or pieces? Is it hazmat?', next: 'dims',
    fields: [
      { key: 'pallets', label: 'Pallets', type: 'number' },
      { key: 'pieces', label: 'Pieces', type: 'number' },
      { key: 'lengthNeeded', label: 'Trailer length', type: 'number', unit: 'ft' },
      { key: 'tempMin', label: 'Coldest', type: 'number', unit: '°F', showIf: reefer },
      { key: 'tempMax', label: 'Warmest', type: 'number', unit: '°F', showIf: reefer },
      yesNo('hazmat', 'Hazmat'),
    ],
  },
  {
    id: 'dims', title: 'Dimensions', say: 'What are the dimensions?', next: 'pickup',
    fields: [
      { key: 'dimLength', label: 'Length', type: 'number', unit: 'in' },
      { key: 'dimWidth', label: 'Width', type: 'number', unit: 'in' },
      { key: 'dimHeight', label: 'Height', type: 'number', unit: 'in' },
      { key: 'dimQty', label: 'How many', type: 'number' },
      { key: 'handling', label: 'Special handling', type: 'text' },
      yesNo('stackable', 'Stackable'),
    ],
  },
  // --- Stops ---
  { id: 'pickup', title: 'Pickup address', say: 'What’s the pickup address?', fields: placeFields('pu'), next: 'pickup_time' },
  {
    id: 'pickup_time', title: 'Pickup time', say: 'When is the pickup?', fields: timeFields('pu'), next: 'delivery',
    answers: [
      { id: 'ok', label: 'Works for us' },
      { id: 'cant', label: 'Doesn’t work', next: 'move_pickup' },
    ],
  },
  {
    id: 'move_pickup', title: 'Can they move the pickup?', say: 'Can you move the pickup?',
    answers: [
      { id: 'yes', label: 'Yes', next: 'pickup_time' },
      { id: 'no', label: 'No', next: 'covered' },
    ],
  },
  { id: 'delivery', title: 'Delivery address', say: 'What’s the delivery address?', fields: placeFields('de'), next: 'delivery_time' },
  {
    id: 'delivery_time', title: 'Delivery time', say: 'When is the delivery?', fields: timeFields('de'), next: 'miles',
    answers: [
      { id: 'ok', label: 'Works for us' },
      { id: 'tight', label: 'Too tight', next: 'move_delivery' },
    ],
  },
  {
    id: 'move_delivery', title: 'Can they move the delivery?', say: 'Can you move the delivery?',
    answers: [
      { id: 'yes', label: 'Yes', next: 'delivery_time' },
      { id: 'no', label: 'No', next: 'covered' },
    ],
  },
  {
    id: 'miles', title: 'Miles', say: 'How many miles is it?', panel: 'miles', next: 'loading',
    fields: [{ key: 'loadedMiles', label: 'Loaded miles', type: 'number' }, { key: 'deadhead', label: 'Empty miles to pickup', type: 'number' }],
  },
  // --- Extra charges ---
  {
    id: 'loading', title: 'What the driver needs', say: 'What does the driver need to do or bring?', next: 'lumper',
    fields: [
      yesNo('driverAssist', 'Help load or unload'),
      yesNo('palletJack', 'Pallet jack'),
      yesNo('liftgate', 'Liftgate'),
      yesNo('loadBars', 'Straps or load bars'),
      { ...yesNo('tarps', 'Tarps'), showIf: open },
      { ...yesNo('chains', 'Chains and binders'), showIf: open },
      yesNo('seal', 'Seal'),
    ],
  },
  {
    id: 'lumper', title: 'Lumper?', say: 'Is there a lumper?', next: 'accessorials',
    fields: [
      yesNo('lumperExpected', 'Lumper'),
      { key: 'lumperAmount', label: 'Amount', type: 'number', unit: '$', showIf: (d) => d.lumperExpected === 'yes' },
      { key: 'lumperNotes', label: 'Who pays', type: 'text', showIf: (d) => d.lumperExpected === 'yes' },
    ],
  },
  {
    id: 'accessorials', title: 'Detention, layover, TONU', say: 'What do you pay for detention, layover and TONU?', next: 'rate',
    fields: [
      { key: 'detentionAmount', label: 'Detention', type: 'text' },
      { key: 'detentionFree', label: 'Free hours', type: 'number' },
      { key: 'layoverAmount', label: 'Layover', type: 'text' },
      { key: 'tonuAmount', label: 'TONU', type: 'text' },
    ],
  },
  // --- Rate ---
  {
    id: 'rate', title: 'Their rate', say: 'What’s your best rate, all in?', panel: 'rate', fields: [{ key: 'offer', label: 'Their offer', type: 'number', unit: '$' }],
    answers: [
      { id: 'good', label: 'Works for us', next: 'agreed' },
      { id: 'low', label: 'Too low', set: { negotiable: 'yes' }, next: 'counter' },
      { id: 'ask_me', label: 'What do you need?', next: 'counter' },
      { id: 'firm', label: 'It’s final', set: { negotiable: 'no' }, next: 'firm' },
    ],
  },
  {
    id: 'counter', title: 'Our number', say: (_d, c) => c.ask, panel: 'rate',
    fields: [{ key: 'ourAsk', label: 'We asked', type: 'number', unit: '$' }, { key: 'brokerCounter', label: 'They answered', type: 'number', unit: '$' }],
    answers: [
      { id: 'yes', label: 'Yes', next: 'agreed' },
      { id: 'middle', label: 'A bit more, not all', next: 'middle' },
      { id: 'no', label: 'No', set: { negotiable: 'no' }, next: 'firm' },
      { id: 'boss', label: 'I’ll ask my manager', next: 'end_negotiating' },
    ],
  },
  {
    id: 'middle', title: 'Meet in the middle?', say: 'Can you meet me in the middle?', panel: 'rate', fields: [{ key: 'brokerCounter', label: 'New offer', type: 'number', unit: '$' }],
    answers: [
      { id: 'yes', label: 'Yes', next: 'agreed' },
      { id: 'no', label: 'No', next: 'firm' },
    ],
  },
  {
    id: 'firm', title: 'Other help?', say: 'Can you add free quick pay or more detention?', panel: 'rate',
    answers: [
      { id: 'extra', label: 'Yes', next: 'agreed' },
      { id: 'enough', label: 'No, but we take it', next: 'agreed' },
      { id: 'ask_carrier', label: 'I’ll ask the carrier', next: 'end_negotiating' },
      { id: 'no', label: 'No, too low', next: 'walk' },
    ],
  },
  {
    id: 'walk', title: 'Too low', say: 'I can’t do it at that rate. Do you have another load?',
    answers: [
      { id: 'other', label: 'Yes', next: 'basics' },
      { id: 'no', label: 'No', next: 'end_no_rate' },
      { id: 'back', label: 'They offer more', next: 'rate' },
    ],
  },
  { id: 'agreed', title: 'Agreed rate', say: 'So what’s the final rate?', panel: 'rate', fields: [{ key: 'offer', label: 'Agreed rate', type: 'number', unit: '$' }, yesNo('allIn', 'Fuel included')], next: 'terms' },
  // --- Payment and paperwork ---
  {
    id: 'terms', title: 'Payment', say: 'In how many days do you pay? Do you have quick pay?', next: 'tracking',
    fields: [{ key: 'payDays', label: 'Days', type: 'number' }, yesNo('quickPay', 'Quick pay'), { key: 'quickPayFee', label: 'Quick pay fee', type: 'number', unit: '%', showIf: (d) => d.quickPay === 'yes' }],
  },
  {
    id: 'tracking', title: 'Tracking', say: 'Do you need a tracking app or check calls?', next: 'paperwork',
    fields: [yesNo('trackApp', 'Tracking app'), { key: 'trackAppName', label: 'Which app', type: 'text', showIf: (d) => d.trackApp === 'yes' }, { key: 'checkCalls', label: 'Check calls', type: 'text' }],
  },
  {
    id: 'paperwork', title: 'Paperwork', say: 'What’s your name and email? What papers do you need?', next: 'verify',
    fields: [
      { key: 'b_contact', label: 'Name', type: 'text' },
      { key: 'b_email', label: 'Email', type: 'email' },
      { key: 'docsNeeded', label: 'Papers they want', type: 'text' },
      yesNo('packetRequired', 'Carrier packet'),
    ],
  },
  {
    id: 'verify', title: 'Broker checked?', say: 'What’s your MC number?', panel: 'fmcsa', fields: [{ key: 'b_mc', label: 'Broker MC', type: 'text' }],
    answers: [
      { id: 'ok', label: 'Checked, it matches', set: { brokerChecked: 'yes' }, next: 'recap' },
      { id: 'later', label: 'Check later', next: 'recap' },
      { id: 'refuse', label: 'Won’t give it', set: { redFlags: 'Refused to give the MC number' }, next: 'end_negotiating' },
    ],
  },
  // --- Confirm ---
  {
    id: 'recap', title: 'All correct?', say: 'Let me read it back. Is it all correct?', panel: 'recap', next: 'carrier_ok',
    answers: [
      { id: 'right', label: 'Yes' },
      { id: 'stops', label: 'Address or time changed', next: 'pickup' },
      { id: 'rate', label: 'Rate changed', next: 'rate' },
      { id: 'extra', label: 'They need more', next: 'more' },
    ],
  },
  { id: 'more', title: 'What else do they need?', say: 'What else do you need?', fields: [{ key: 'restrictions', label: 'What they need', type: 'text' }], next: 'recap' },
  {
    id: 'carrier_ok', title: 'Did the carrier say yes?', say: 'Did your carrier say yes to this load?',
    answers: [
      { id: 'has_ok', label: 'Yes', next: 'close' },
      { id: 'need_ok', label: 'Not yet', next: 'end_waiting' },
    ],
  },
  { id: 'close', title: 'Goodbye', say: 'We’ll take it. Please send me the rate confirmation.', end: 'load_accepted' },
  { id: 'end_waiting', title: 'Goodbye', say: 'Please hold it. I’ll ask my carrier and call you right back.', end: 'waiting_carrier_ok' },
  { id: 'end_negotiating', title: 'Goodbye', say: 'OK. When should I call you back?', fields: [followUpField], end: 'negotiating' },
  { id: 'end_no_rate', title: 'Goodbye', say: 'OK. Thanks for your time.', end: 'rate_not_agreed' },
  { id: 'end_covered', title: 'Goodbye', say: (_d, c) => `Call me${c.myPhone ? ` at ${c.myPhone}` : ''} if it opens up. Thank you.`, end: 'load_covered' },
  { id: 'end_not_accepted', title: 'Goodbye', say: 'I understand. Thank you.', end: 'carrier_not_accepted' },
  {
    id: 'end_no_answer', title: 'Voicemail', fields: [followUpField], end: 'no_answer',
    say: (d, c) => `Hi, this is ${c.me}, dispatcher for ${c.carrier}. I have a truck for your load${str(d, 'b_loadId') ? ` ${str(d, 'b_loadId')}` : ''}.${c.myPhone ? ` Call me at ${c.myPhone}.` : ''} Thank you.`,
  },
];

export const BROKER_SCRIPT = makeScript('prep', nodes);
