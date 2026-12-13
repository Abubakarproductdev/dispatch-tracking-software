/** New Carrier Call: all main questions on one page, in the order they are asked. */
import { suggestedDocs } from './carrierFromCall';
import { str, type CallField } from './engine';
import { AUTHORITY_AGES, COMM_PREFERENCES, EQUIPMENT_FIELD, FINDS_LOADS, HAUL_LENGTHS, INSIDE_FIELDS, LOADED_OPTIONS, SIZE_FIELDS, TRAILER_TYPES, TRUCK_TYPES, YES_NO } from './options';
import type { SheetQuestion, SheetReply } from './sheet';
import type { CallData } from '@/types/call';

const callAgain: CallField = { key: 'followUpAt', label: 'Call again', type: 'datetime' };
const company: CallField = { key: 'companyName', label: 'Company name', type: 'text' };

/** Always on top of the page. */
export const PERSON_FIELDS: CallField[] = [
  { key: 'ownerName', label: 'Name', type: 'text' },
  { key: 'phone', label: 'Phone', type: 'tel' },
];

/** "Not interested" is asked about once more, politely. */
const checkInLater = (id: string): SheetQuestion => ({
  id, title: 'Check in later', say: 'Can I check in with you later?',
  replies: [
    { id: 'yes', label: 'Yes', say: 'When should I call you?', fields: [callAgain], result: 'follow_up' },
    { id: 'no', label: 'No', say: 'Thanks for your time. Drive safe.', result: 'not_interested' },
    { id: 'never', label: 'Don’t call me again', say: 'Sure, I won’t call again. Drive safe.', set: { doNotCall: 'yes' }, result: 'not_interested' },
  ],
});

/** How the list of papers goes to them: the way they like to be reached, or the one they pick after "Phone call". */
export function sendVia(d: CallData): 'text' | 'whatsapp' | 'email' | '' {
  const way = str(d, 'commPreference');
  const via = way === 'text' || way === 'whatsapp' || way === 'email' ? way : str(d, 'docsVia');
  return via === 'text' || via === 'whatsapp' || via === 'email' ? via : '';
}

const SEND_WORDS = { text: 'I’ll text you the list.', whatsapp: 'I’ll send you the list on WhatsApp.', email: 'I’ll email you the list.', '': 'How should I send you the list?' };

const askedForPapers = (d: CallData): CallData => ({ docsRequested: d.docsRequested ?? suggestedDocs(d) });
const papers = (id: string, label: string, more: Partial<SheetReply> = {}): SheetReply => ({ id, label, set: askedForPapers, result: 'onboarding_started', ...more });

const crossesStates: CallField = {
  key: 'operatingScope', label: 'Crosses state lines', type: 'choice',
  options: [{ value: 'interstate', label: 'Yes' }, { value: 'intrastate', label: 'No' }],
};

export const NEW_CARRIER_SHEET: SheetQuestion[] = [
  {
    id: 'open', title: 'Has a minute',
    say: (d, c) => `Hi${str(d, 'ownerName') ? ` ${str(d, 'ownerName')}` : ''}, this is ${c.me} from ${c.company}. We find loads for truckers. Do you have a minute?`,
    replies: [
      { id: 'yes', label: 'Yes' },
      { id: 'need_load', label: 'I need a load now', say: 'Great. I need a few details, then I’ll look for one.', set: { wantsLoadNow: 'yes' } },
      { id: 'driving', label: 'Busy or driving', say: 'No problem. When should I call you back?', fields: [callAgain], result: 'call_back_later' },
      { id: 'who', label: 'How did you get my number?', say: 'It’s public on the FMCSA website. Do you have a minute?' },
      { id: 'no', label: 'Not interested', say: 'No problem.', ask: [checkInLater('open_later')] },
      {
        id: 'voicemail', label: 'No answer', fields: [callAgain], result: 'no_answer',
        say: (_d, c) => `Hi, this is ${c.me} from ${c.company}. We find loads for truckers.${c.myPhone ? ` Call me at ${c.myPhone}.` : ''} Thanks.`,
      },
      { id: 'wrong', label: 'Wrong number', say: 'Sorry about that. Have a good day.', result: 'not_qualified' },
    ],
  },
  {
    id: 'has_truck', title: 'Has a truck', say: 'Do you have a truck?',
    replies: [
      { id: 'yes', label: 'Yes' },
      {
        id: 'no', label: 'No',
        ask: [{
          id: 'truck_soon', title: 'Getting one soon', say: 'Are you getting one soon?',
          replies: [
            { id: 'yes', label: 'Yes', say: 'Good luck. When should I call you again?', fields: [callAgain], result: 'follow_up' },
            { id: 'no', label: 'No', say: 'OK. Call us when you have one. Drive safe.', result: 'not_qualified' },
          ],
        }],
      },
    ],
  },
  {
    id: 'has_dispatcher', title: 'Has a dispatcher', say: 'Do you have a dispatcher?',
    replies: [
      {
        id: 'no', label: 'No', set: { hasDispatcher: 'no' },
        ask: [{ id: 'finds_loads', title: 'Finds loads by', say: 'How do you find loads now? What’s the hardest part?', fields: [{ key: 'findsLoads', label: 'Finds loads by', type: 'multi', options: FINDS_LOADS }, { key: 'painPoint', label: 'Hardest part', type: 'text' }] }],
      },
      {
        id: 'yes', label: 'Yes', set: { hasDispatcher: 'yes' },
        ask: [{
          id: 'dispatcher_happy', title: 'Happy with them', say: 'Are you happy with them?',
          replies: [
            { id: 'yes', label: 'Yes', say: 'Good to hear. Can I check in with you next month?', fields: [callAgain], result: 'follow_up' },
            { id: 'no', label: 'Not really', say: 'What would you like to be better?', fields: [{ key: 'painPoint', label: 'What to do better', type: 'text' }] },
            { id: 'contract', label: 'I have a contract', say: 'When does it end? I’ll call you then.', fields: [callAgain], result: 'follow_up' },
          ],
        }],
      },
    ],
  },
  {
    id: 'operating', title: 'Owner-operator', say: 'Are you an owner-operator?',
    replies: [
      { id: 'owner', label: 'Yes', set: { operatingType: 'owner_operator' } },
      {
        id: 'fleet', label: 'I own a few trucks', say: 'How many trucks and drivers do you have?', set: { operatingType: 'small_fleet' },
        fields: [{ key: 'truckCount', label: 'Trucks', type: 'number' }, { key: 'driverCount', label: 'Drivers', type: 'number' }],
      },
      {
        id: 'driver', label: 'I drive for a company', say: 'Who decides about loads there?', set: { operatingType: 'company_driver' },
        fields: [{ key: 'decisionMaker', label: 'Name and phone', type: 'text' }, callAgain], result: 'follow_up',
      },
    ],
  },
  {
    id: 'truck', title: 'Truck', say: 'What kind of truck do you have?',
    fields: [
      { key: 'truckType', label: 'Truck', type: 'choice', options: TRUCK_TYPES },
      { key: 'trailerType', label: 'Trailer', type: 'choice', options: TRAILER_TYPES },
      { key: 'trailerNote', label: 'Which one?', type: 'text', showIf: (d) => str(d, 'trailerType') === 'other' },
    ],
  },
  { id: 'size', title: 'Dimensions', say: 'What are the dimensions, and how much can you haul?', fields: [...SIZE_FIELDS.slice(0, 1), ...INSIDE_FIELDS, ...SIZE_FIELDS.slice(1)] },
  {
    id: 'equipment', title: 'Equipment', say: 'What equipment is on the truck?',
    fields: [
      EQUIPMENT_FIELD,
      { key: 'haulsHazmat', label: 'Hauls hazmat', type: 'choice', options: YES_NO },
      { key: 'haulsLiquor', label: 'Hauls alcohol', type: 'choice', options: YES_NO },
    ],
  },
  {
    id: 'mc_age', title: 'MC at least 3 months old', say: 'Is your MC at least 3 months old?',
    replies: [
      { id: 'yes', label: 'Yes', say: 'How old is it?', set: { authorityOwner: 'own' }, fields: [{ key: 'authorityAge', label: 'MC age', type: 'choice', options: AUTHORITY_AGES.slice(1) }] },
      { id: 'new', label: 'No, it’s newer', say: 'That’s OK. Some brokers want an older MC, so I’ll ask them first.', set: { authorityOwner: 'own', authorityAge: AUTHORITY_AGES[0].value } },
      {
        id: 'leased', label: 'I use another company’s MC', set: { authorityOwner: 'leased' }, say: 'Which company?', fields: [{ key: 'leasedToCompany', label: 'Company', type: 'text' }],
        ask: [{
          id: 'leased_ok', title: 'Can use own dispatcher', say: 'Do they let you use your own dispatcher?',
          replies: [
            { id: 'yes', label: 'Yes' },
            { id: 'ask', label: 'I’ll ask them', say: 'When should I call you again?', fields: [callAgain], result: 'follow_up' },
            { id: 'no', label: 'No', say: 'OK. Call me if that changes. Drive safe.', result: 'not_qualified' },
          ],
        }],
      },
      {
        id: 'none', label: 'I don’t have an MC',
        ask: [{
          id: 'no_mc', title: 'No MC', say: 'Are you waiting for one, or do you stay in one state?',
          replies: [
            { id: 'waiting', label: 'Waiting for it', say: 'When should I call you again?', fields: [callAgain], result: 'follow_up' },
            { id: 'one_state', label: 'I stay in one state', set: { authorityOwner: 'own' } },
            { id: 'nothing', label: 'Neither', say: 'You need one to haul other people’s freight across state lines. Call me when you have it.', result: 'not_qualified' },
          ],
        }],
      },
      { id: 'what', label: 'What’s an MC?', say: 'It’s your permission to haul freight for others across state lines. It’s often on the truck door.' },
    ],
  },
  {
    id: 'dot', title: 'DOT number', say: 'Do you have a DOT number? Do you cross state lines?',
    fields: [crossesStates],
    replies: [
      { id: 'yes', label: 'Yes, I have a DOT number', set: { hasDot: 'yes' } },
      {
        id: 'no', label: 'No DOT number', set: { hasDot: 'no' },
        say: (d) => (str(d, 'operatingScope') === 'intrastate' ? 'Some states need one even if you stay inside them. Please check your state’s rule.' : 'You need one to cross state lines. I can’t book a load without it.'),
      },
    ],
  },
  {
    id: 'lanes', title: 'Where they run', say: 'Where do you like to run?',
    fields: [
      { key: 'statesServed', label: 'States', type: 'text' },
      { key: 'preferredLanes', label: 'Favorite routes', type: 'text' },
      { key: 'haulLength', label: 'Trips', type: 'multi', options: HAUL_LENGTHS },
      { key: 'avoid', label: 'Places or freight to avoid', type: 'text' },
    ],
  },
  {
    id: 'needs', title: 'Rate and home time', say: 'What’s your lowest rate per mile? When do you want to be home?',
    fields: [{ key: 'minRatePerMile', label: 'Lowest rate per mile', type: 'number', unit: '$' }, { key: 'homeTime', label: 'Home time', type: 'text' }],
  },
  {
    id: 'place', title: 'Truck now', say: 'Where is the truck now, and when is it ready?',
    fields: [
      { key: 'location', label: 'City, state', type: 'text' },
      { key: 'availableAt', label: 'Ready on', type: 'datetime' },
      { key: 'destination', label: 'Wants to go to', type: 'text' },
      { key: 'loaded', label: 'Truck is', type: 'choice', options: LOADED_OPTIONS },
    ],
  },
  {
    id: 'interest', title: 'Wants our help', say: 'We find the loads, call the brokers and do the paperwork. You say yes or no to every load. Would that help you?',
    replies: [
      { id: 'yes', label: 'Yes', set: { interest: 'High' }, result: 'interested' },
      { id: 'think', label: 'Let me think', say: 'Sure. When should I call you again?', set: { interest: 'Medium' }, fields: [callAgain], result: 'follow_up' },
      { id: 'trust', label: 'I don’t know you', say: 'That’s fair. Do you want to try one load first? You can say no to any load.', set: { interest: 'Medium' } },
      { id: 'no', label: 'No', say: 'No problem.', set: { interest: 'Low' }, ask: [checkInLater('interest_later')] },
    ],
  },
  {
    id: 'fees', title: 'Our fee', say: (_d, c) => `Our fee is ${c.fee}. Is that OK?`, panel: 'fee',
    replies: [
      { id: 'ok', label: 'Yes' },
      {
        id: 'high', label: 'Too much',
        ask: [{
          id: 'trial', title: 'Try one load', say: 'Do you want to try one load first?',
          replies: [
            { id: 'yes', label: 'Yes' },
            { id: 'later', label: 'Later', say: 'When should I call you again?', fields: [callAgain], result: 'follow_up' },
            { id: 'no', label: 'No', say: 'Thanks for your time. Drive safe.', result: 'not_interested' },
          ],
        }],
      },
    ],
  },
  {
    id: 'factoring', title: 'Factoring', say: 'Do you use a factoring company?',
    replies: [
      { id: 'yes', label: 'Yes', say: 'Which one?', set: { usesFactoring: 'yes' }, fields: [{ key: 'factoringCompany', label: 'Factoring company', type: 'text' }] },
      { id: 'no', label: 'No', set: { usesFactoring: 'no' } },
      { id: 'what', label: 'What’s that?', say: 'They pay you right away for a small fee, then collect from the broker.' },
    ],
  },
  {
    id: 'contact', title: 'Best way to reach them', say: 'How should I reach you?',
    fields: [
      { key: 'commPreference', label: 'Best way', type: 'choice', options: COMM_PREFERENCES },
      { key: 'phone', label: 'Phone', type: 'tel', showIf: (d) => ['call', 'text', 'whatsapp'].includes(str(d, 'commPreference')) },
      { key: 'email', label: 'Email', type: 'email', showIf: (d) => str(d, 'commPreference') === 'email' },
    ],
  },
  {
    id: 'docs', title: 'Papers', panel: 'documents',
    say: (d) => `${SEND_WORDS[sendVia(d)]} When can you send me these papers?`,
    fields: [
      { key: 'docsVia', label: 'Send the list by', type: 'choice', options: COMM_PREFERENCES.slice(1), showIf: (d) => ['', 'call'].includes(str(d, 'commPreference')) },
      { key: 'email', label: 'Email', type: 'email', showIf: (d) => sendVia(d) === 'email' && str(d, 'commPreference') !== 'email' },
    ],
    replies: [
      papers('today', 'Today'),
      papers('days', 'In a few days', { say: 'OK. I’ll check with you then.', fields: [callAgain] }),
      papers('missing', 'I don’t have all of them', { say: 'Send me what you have. Which ones are missing?', fields: [{ key: 'docsMissing', label: 'Missing', type: 'text' }] }),
    ],
  },
  {
    id: 'numbers', title: 'Company and numbers', say: 'What’s your company name? And your MC and DOT numbers?', panel: 'fmcsa',
    fields: [
      company,
      { key: 'mcNumber', label: 'MC number', type: 'text', showIf: (d) => str(d, 'operatingScope') !== 'intrastate' },
      { key: 'dotNumber', label: 'DOT number', type: 'text' },
      { key: 'unitNumber', label: 'Truck number', type: 'text' },
      { key: 'authorityResult', label: 'Active on FMCSA', type: 'choice', options: [{ value: 'active', label: 'Yes' }, { value: 'inactive', label: 'No' }] },
    ],
  },
];
