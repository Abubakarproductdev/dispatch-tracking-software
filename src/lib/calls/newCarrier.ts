/** New Carrier Call: one short question at a time, and where each answer leads. */
import { makeScript, str, type CallField, type ScriptNode } from './engine';
import { AUTHORITY_AGES, COMM_PREFERENCES, EQUIPMENT_FIELD, FINDS_LOADS, HAUL_LENGTHS, LOADED_OPTIONS, SIZE_FIELDS, TRAILER_TYPES, TRUCK_TYPES, YES_NO } from './options';

const followUpField: CallField = { key: 'followUpAt', label: 'Call again', type: 'datetime' };
const personFields: CallField[] = [
  { key: 'ownerName', label: 'Name', type: 'text' },
  { key: 'phone', label: 'Phone', type: 'tel' },
];
const truckField: CallField = { key: 'truckType', label: 'Truck', type: 'choice', options: TRUCK_TYPES };
const trailerFields: CallField[] = [
  { key: 'trailerType', label: 'Trailer', type: 'choice', options: TRAILER_TYPES },
  { key: 'trailerNote', label: 'Which one?', type: 'text', showIf: (d) => str(d, 'trailerType') === 'other' },
];
const numberFields: CallField[] = [
  { key: 'mcNumber', label: 'MC', type: 'text', showIf: (d) => str(d, 'operatingScope') !== 'intrastate' },
  { key: 'dotNumber', label: 'DOT', type: 'text' },
];
const fleetFields: CallField[] = [
  { key: 'truckCount', label: 'Trucks', type: 'number' },
  { key: 'driverCount', label: 'Drivers', type: 'number' },
];
const placeFields: CallField[] = [
  { key: 'location', label: 'City, state', type: 'text' },
  { key: 'availableAt', label: 'Ready on', type: 'datetime' },
  { key: 'loaded', label: 'Truck is', type: 'choice', options: LOADED_OPTIONS },
];

const nodes: ScriptNode[] = [
  // --- Opening ---
  { id: 'who', title: 'Who are you calling?', say: 'Who are you calling?', fields: personFields, onlyMissing: true, next: 'open' },
  {
    id: 'open', title: 'Do you have a minute?', next: 'operating',
    say: (d, c) => `Hi${str(d, 'ownerName') ? ` ${str(d, 'ownerName')}` : ''}, this is ${c.me} from ${c.company}. We find loads for truckers. Do you have a minute?`,
    answers: [
      { id: 'yes', label: 'Yes' },
      { id: 'need_load', label: 'I need a load now', set: { wantsLoadNow: 'yes' } },
      { id: 'driving', label: 'Busy or driving', next: 'callback' },
      { id: 'who', label: 'How did you get my number?', stay: true, reply: 'It’s public on the FMCSA website. Do you have a minute?' },
      { id: 'no', label: 'Not interested', next: 'close_no_ask' },
      { id: 'voicemail', label: 'No answer', next: 'end_no_answer' },
      { id: 'wrong', label: 'Wrong number', next: 'end_not_qualified' },
    ],
  },
  // --- About them ---
  {
    id: 'operating', title: 'Owns the truck or drives for a company?', say: 'Do you own your truck, or drive for a company?', next: 'equipment',
    answers: [
      { id: 'oo', label: 'I own my truck', set: { operatingType: 'owner_operator' } },
      { id: 'fleet', label: 'I own a few trucks', set: { operatingType: 'small_fleet' }, next: 'fleet_size' },
      { id: 'driver', label: 'I drive for a company', set: { operatingType: 'company_driver' }, next: 'company_driver' },
    ],
  },
  { id: 'fleet_size', title: 'How big is the fleet?', say: 'How many trucks and drivers do you have?', fields: fleetFields, next: 'equipment' },
  {
    id: 'company_driver', title: 'Who decides about loads?', say: 'Who decides about loads at your company?',
    fields: [{ key: 'decisionMaker', label: 'Name and phone', type: 'text' }],
    answers: [
      { id: 'gave', label: 'Got the contact', next: 'follow_up' },
      { id: 'me', label: 'I decide', next: 'equipment' },
      { id: 'planning', label: 'I’m getting my own truck', next: 'follow_up' },
      { id: 'no', label: 'Won’t say', next: 'end_not_qualified' },
    ],
  },
  { id: 'equipment', title: 'Truck', say: 'What truck do you have?', fields: [truckField], onlyMissing: true, next: 'trailer' },
  { id: 'trailer', title: 'Trailer', say: 'What trailer do you pull?', fields: trailerFields, onlyMissing: true, next: 'authority' },
  // --- Authority ---
  {
    id: 'authority', title: 'Own MC number?', say: 'Do you have your own MC number?',
    answers: [
      { id: 'own', label: 'Yes, my own', set: { authorityOwner: 'own' }, next: 'scope' },
      { id: 'new', label: 'Yes, I just got it', set: { authorityOwner: 'own', authorityAge: 'Less than 3 months' }, next: 'scope' },
      { id: 'leased', label: 'I use another company’s', set: { authorityOwner: 'leased' }, next: 'leased' },
      { id: 'none', label: 'No', next: 'no_mc' },
      { id: 'dont_know', label: 'What’s an MC?', stay: true, reply: 'It’s the number on your truck door. Is it yours, or another company’s?' },
    ],
  },
  {
    id: 'leased', title: 'Can they use their own dispatcher?', say: 'Which company? And can you use your own dispatcher?',
    fields: [{ key: 'leasedToCompany', label: 'Company', type: 'text' }],
    answers: [
      { id: 'allowed', label: 'Yes', next: 'scope' },
      { id: 'not_allowed', label: 'No', next: 'follow_up' },
      { id: 'unsure', label: 'I’ll ask them', next: 'follow_up' },
    ],
  },
  {
    id: 'no_mc', title: 'No MC number', say: 'Do you stay in one state, or are you waiting for your MC?',
    answers: [
      { id: 'one_state', label: 'I stay in one state', set: { operatingScope: 'intrastate', authorityOwner: 'own' }, next: 'numbers' },
      { id: 'applying', label: 'I’m waiting for it', next: 'follow_up' },
      { id: 'nothing', label: 'I have nothing yet', next: 'end_not_qualified' },
    ],
  },
  {
    id: 'scope', title: 'Crosses state lines?', say: 'Do you cross state lines?', skipIf: (d) => Boolean(str(d, 'operatingScope')), next: 'numbers',
    answers: [
      { id: 'inter', label: 'Yes', set: { operatingScope: 'interstate' } },
      { id: 'intra', label: 'No, one state only', set: { operatingScope: 'intrastate' } },
    ],
  },
  {
    id: 'numbers', title: 'MC and DOT numbers', say: (d) => (str(d, 'operatingScope') === 'intrastate' ? 'What’s your DOT number?' : 'What are your MC and DOT numbers?'),
    fields: numberFields, onlyMissing: true, next: 'authority_age',
  },
  {
    id: 'authority_age', title: 'How old is the MC?', say: 'How long has it been active?', onlyMissing: true, next: 'lanes',
    fields: [{ key: 'authorityAge', label: 'Active for', type: 'choice', options: AUTHORITY_AGES }],
  },
  // --- How they work ---
  {
    id: 'lanes', title: 'States and routes', say: 'Where do you like to run?', next: 'has_dispatcher',
    fields: [
      { key: 'statesServed', label: 'States', type: 'text' },
      { key: 'preferredLanes', label: 'Favorite routes', type: 'text' },
      { key: 'haulLength', label: 'Trips', type: 'multi', options: HAUL_LENGTHS },
    ],
  },
  {
    id: 'has_dispatcher', title: 'Has a dispatcher?', say: 'Do you have a dispatcher now?',
    answers: [
      { id: 'self', label: 'No', set: { hasDispatcher: 'no' }, next: 'finds_loads' },
      { id: 'has', label: 'Yes', set: { hasDispatcher: 'yes' }, next: 'dispatcher_happy' },
      { id: 'company', label: 'My company does it', set: { hasDispatcher: 'yes', findsLoads: ['Company they are leased to'] }, next: 'dispatcher_happy' },
    ],
  },
  {
    id: 'dispatcher_happy', title: 'Happy with the dispatcher?', say: 'Are you happy with them?',
    answers: [
      { id: 'happy', label: 'Yes', next: 'backup' },
      { id: 'unhappy', label: 'Not really', next: 'interest' },
      { id: 'contract', label: 'I have a contract', next: 'follow_up' },
    ],
  },
  {
    id: 'backup', title: 'Keep us as a backup?', say: 'Can I check in with you next month?',
    answers: [
      { id: 'yes', label: 'Yes', next: 'follow_up' },
      { id: 'tell_me', label: 'Tell me more now', next: 'interest' },
      { id: 'no', label: 'No', next: 'end_not_interested' },
    ],
  },
  { id: 'finds_loads', title: 'How do they find loads?', say: 'How do you find loads now?', fields: [{ key: 'findsLoads', label: 'Finds loads by', type: 'multi', options: FINDS_LOADS }], next: 'pain' },
  { id: 'pain', title: 'Hardest part', say: 'What’s the hardest part?', fields: [{ key: 'painPoint', label: 'Hardest part', type: 'text' }], next: 'interest' },
  // --- Our service ---
  {
    id: 'interest', title: 'Wants our help?', say: 'We find the loads, call the brokers and do the paperwork. You say yes or no to every load. Would that help you?',
    answers: [
      { id: 'yes', label: 'Yes', set: { interest: 'High' }, next: 'needs' },
      { id: 'now', label: 'I need a load now', set: { wantsLoadNow: 'yes', interest: 'High' }, next: 'now_location' },
      { id: 'fees', label: 'How much is it?', next: 'fees' },
      { id: 'think', label: 'Let me think', set: { interest: 'Medium' }, next: 'think' },
      { id: 'email', label: 'Send me an email', set: { interest: 'Medium' }, next: 'follow_up' },
      { id: 'no', label: 'No', set: { interest: 'Low' }, next: 'close_no_ask' },
    ],
  },
  {
    id: 'fees', title: 'Is our fee OK?', say: (_d, c) => `Our fee is ${c.fee}. Is that OK?`, panel: 'fee',
    answers: [
      { id: 'ok', label: 'Yes', next: 'needs' },
      { id: 'high', label: 'Too much', next: 'trial' },
      { id: 'think', label: 'Let me think', next: 'think' },
      { id: 'no', label: 'No', next: 'close_no_ask' },
    ],
  },
  {
    id: 'trial', title: 'Try one load?', say: 'Do you want to try one load first?',
    answers: [
      { id: 'yes', label: 'Yes', set: { interest: 'Medium' }, next: 'needs' },
      { id: 'later', label: 'Later', next: 'follow_up' },
      { id: 'no', label: 'No', next: 'close_no_ask' },
    ],
  },
  {
    id: 'think', title: 'What are they unsure about?', say: 'What are you unsure about?',
    answers: [
      { id: 'fee', label: 'The fee', next: 'fees' },
      { id: 'trust', label: 'I don’t know you', next: 'trial' },
      { id: 'paper', label: 'The paperwork', next: 'decide' },
      { id: 'time', label: 'I need time', next: 'follow_up' },
    ],
  },
  {
    id: 'needs', title: 'What do they need?', say: 'What’s your lowest rate per mile? When do you want to be home?', next: 'decide',
    fields: [
      { key: 'minRatePerMile', label: 'Lowest rate per mile', type: 'number', unit: '$' },
      { key: 'homeTime', label: 'Home time', type: 'text' },
      { key: 'avoid', label: 'Places or freight to avoid', type: 'text' },
    ],
  },
  {
    id: 'decide', title: 'Set up now?', say: 'Do you want to get set up now? It takes five minutes.', skipIf: (d) => str(d, 'agreed') === 'yes', next: 'ob_company',
    answers: [
      { id: 'yes', label: 'Yes', set: { agreed: 'yes', interest: 'High' } },
      { id: 'now', label: 'Yes, and I need a load now', set: { agreed: 'yes', interest: 'High', wantsLoadNow: 'yes' }, next: 'now_location' },
      { id: 'later', label: 'Later', next: 'follow_up' },
      { id: 'no', label: 'No', next: 'close_no_ask' },
    ],
  },
  // --- Load now ---
  { id: 'now_location', title: 'Where and when', say: 'Where are you now, and when are you ready?', fields: placeFields, next: 'now_direction' },
  { id: 'now_direction', title: 'Where to?', say: 'Where do you want to go?', fields: [{ key: 'destination', label: 'Destination', type: 'text' }], onlyMissing: true, next: 'now_truck' },
  { id: 'now_truck', title: 'Truck and trailer', say: 'What truck and trailer do you have?', fields: [truckField, ...trailerFields], onlyMissing: true, next: 'now_size' },
  { id: 'now_size', title: 'Size and weight', say: 'How long is it, and how much can you haul?', fields: SIZE_FIELDS, onlyMissing: true, next: 'now_numbers' },
  { id: 'now_numbers', title: 'MC and DOT numbers', say: 'What are your MC and DOT numbers?', fields: numberFields, onlyMissing: true, next: 'now_setup' },
  {
    id: 'now_setup', title: 'Papers before booking', say: 'Before I book, I need your insurance, W-9 and our signed agreement. Can we do that now?',
    answers: [
      { id: 'yes', label: 'Yes', set: { agreed: 'yes', interest: 'High' }, next: 'ob_company' },
      { id: 'fees', label: 'How much is it?', next: 'fees' },
      { id: 'later', label: 'Later', next: 'follow_up' },
    ],
  },
  // --- Set up ---
  {
    id: 'ob_company', title: 'Company', say: 'What’s your company name, the way it’s on your W-9?', onlyMissing: true, next: 'ob_numbers',
    fields: [{ key: 'companyName', label: 'Company name', type: 'text' }, ...personFields],
  },
  { id: 'ob_numbers', title: 'MC and DOT numbers', say: 'What are your MC and DOT numbers?', fields: numberFields, onlyMissing: true, next: 'ob_fmcsa' },
  {
    id: 'ob_fmcsa', title: 'MC active on FMCSA?', say: 'Is the MC active on FMCSA?', panel: 'fmcsa', skipIf: (d) => Boolean(str(d, 'authorityResult')), next: 'ob_fleet',
    answers: [
      { id: 'active', label: 'Active', set: { authorityResult: 'active' } },
      { id: 'inactive', label: 'Not active', set: { authorityResult: 'inactive' } },
      { id: 'later', label: 'Check later' },
    ],
  },
  { id: 'ob_fleet', title: 'Trucks and drivers', say: 'How many trucks and drivers do you have?', skipIf: (d) => str(d, 'operatingType') === 'owner_operator', fields: fleetFields, onlyMissing: true, next: 'ob_truck' },
  { id: 'ob_truck', title: 'Truck', say: 'What’s your truck number?', fields: [{ key: 'unitNumber', label: 'Truck number', type: 'text' }, truckField, ...trailerFields], onlyMissing: true, next: 'ob_size' },
  { id: 'ob_size', title: 'Size and weight', say: 'How long is it, and how much can you haul?', fields: SIZE_FIELDS, onlyMissing: true, next: 'ob_equipment' },
  { id: 'ob_equipment', title: 'Equipment', say: 'What do you carry on the truck?', fields: [EQUIPMENT_FIELD], onlyMissing: true, next: 'ob_special' },
  {
    id: 'ob_special', title: 'Hazmat and alcohol', say: 'Do you haul hazmat or alcohol?', onlyMissing: true, next: 'ob_location',
    fields: [
      { key: 'haulsHazmat', label: 'Hazmat', type: 'choice', options: YES_NO },
      { key: 'haulsLiquor', label: 'Alcohol', type: 'choice', options: YES_NO },
    ],
  },
  { id: 'ob_location', title: 'Where and when', say: 'Where is the truck, and when are you ready?', fields: placeFields, onlyMissing: true, next: 'ob_pay' },
  {
    id: 'ob_pay', title: 'Uses factoring?', say: 'Do you use a factoring company?', skipIf: (d) => Boolean(str(d, 'usesFactoring')), next: 'ob_contact',
    answers: [
      { id: 'yes', label: 'Yes', set: { usesFactoring: 'yes' }, next: 'ob_factoring' },
      { id: 'no', label: 'No', set: { usesFactoring: 'no' } },
      { id: 'unsure', label: 'Not decided' },
    ],
  },
  { id: 'ob_factoring', title: 'Factoring company', say: 'Which factoring company?', fields: [{ key: 'factoringCompany', label: 'Factoring company', type: 'text' }], onlyMissing: true, next: 'ob_contact' },
  {
    id: 'ob_contact', title: 'Best way to reach them', say: 'How should I reach you?', onlyMissing: true, next: 'docs',
    fields: [
      { key: 'email', label: 'Email', type: 'email' },
      { key: 'phone', label: 'Phone', type: 'tel' },
      { key: 'commPreference', label: 'Best way', type: 'choice', options: COMM_PREFERENCES },
    ],
  },
  {
    id: 'docs', title: 'When can they send the papers?', say: 'When can you email me these?', panel: 'documents', next: 'wrap_onboarding',
    answers: [
      { id: 'today', label: 'Today' },
      { id: 'days', label: 'In a few days' },
      { id: 'missing', label: 'I don’t have all of them' },
    ],
  },
  { id: 'wrap_onboarding', title: 'Goodbye', say: 'I’ll send you the list now. Thanks, and drive safe.', fields: [followUpField], end: 'onboarding_started' },
  // --- Endings ---
  {
    id: 'close_no_ask', title: 'Check in later?', say: 'No problem. Can I check in with you later?',
    answers: [
      { id: 'later', label: 'Yes', next: 'follow_up' },
      { id: 'change', label: 'Tell me more now', next: 'interest' },
      { id: 'bye', label: 'No', next: 'end_not_interested' },
      { id: 'no', label: 'Don’t call me again', set: { doNotCall: 'yes' }, next: 'end_not_interested' },
    ],
  },
  { id: 'callback', title: 'Call back time', say: 'When should I call you back?', fields: [followUpField], end: 'call_back_later' },
  { id: 'follow_up', title: 'Next call', say: 'When should I call you again?', fields: [followUpField, { key: 'email', label: 'Email', type: 'email' }], end: 'follow_up' },
  { id: 'end_not_interested', title: 'Goodbye', say: 'Thanks for your time. Drive safe.', end: 'not_interested' },
  { id: 'end_not_qualified', title: 'Goodbye', say: 'Thanks for your time. Drive safe.', end: 'not_qualified' },
  {
    id: 'end_no_answer', title: 'Voicemail', fields: [followUpField], end: 'no_answer',
    say: (_d, c) => `Hi, this is ${c.me} from ${c.company}. We find loads for truckers.${c.myPhone ? ` Call me at ${c.myPhone}.` : ''} Thanks.`,
  },
];

export const NEW_CARRIER_SCRIPT = makeScript('who', nodes);
