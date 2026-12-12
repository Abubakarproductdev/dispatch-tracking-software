/**
 * New Carrier Call: what to say, why, the likely answers and where each one leads.
 * Written from the research listed in PLAN_CALL_DESK_AND_LOADS.md. Short, simple sentences on purpose.
 */
import { makeScript, str, type CallField, type ScriptNode } from './engine';
import { AUTHORITY_AGES, COMM_PREFERENCES, EQUIPMENT_FIELD, FINDS_LOADS, HAUL_LENGTHS, LOADED_OPTIONS, SIZE_FIELDS, TRAILER_TYPES, TRUCK_TYPES, YES_NO } from './options';

const SECTIONS = ['Opening', 'About them', 'Authority', 'How they work', 'Our service', 'Load now', 'Onboarding', 'Documents', 'End of call'];

const followUpField: CallField = { key: 'followUpAt', label: 'When should I call?', type: 'datetime' };
const personFields: CallField[] = [
  { key: 'ownerName', label: 'Their name', type: 'text' },
  { key: 'phone', label: 'Phone', type: 'tel' },
];
const equipmentFields: CallField[] = [
  { key: 'truckType', label: 'Truck', type: 'choice', options: TRUCK_TYPES },
  { key: 'trailerType', label: 'Trailer', type: 'choice', options: TRAILER_TYPES },
  { key: 'trailerNote', label: 'Details (hotshot, conestoga, lowboy…)', type: 'text', showIf: (d) => str(d, 'trailerType') === 'other' },
];
const numberFields: CallField[] = [
  { key: 'mcNumber', label: 'MC number', type: 'text', placeholder: '123456', showIf: (d) => str(d, 'operatingScope') !== 'intrastate' },
  { key: 'dotNumber', label: 'USDOT number', type: 'text', placeholder: '1234567' },
];

const nodes: ScriptNode[] = [
  // --- Opening ---------------------------------------------------------------
  {
    id: 'open', section: 'Opening', title: 'Say hello',
    say: (d, c) => `${str(d, 'ownerName') ? `Hi, is this ${str(d, 'ownerName')}?` : 'Hi.'} This is ${c.me} with ${c.company}. We find and book loads for owner-operators and small carriers. I just have a few quick questions. Is now a good time?`,
    why: 'Say who you are and ask for time first. People hang up on a pitch, not on a question.',
    tip: 'If you hear road noise, ask if they are driving. Never keep a driver on the phone while driving.',
    fields: personFields, next: 'operating',
    answers: [
      { id: 'yes', label: 'Yes, go ahead' },
      { id: 'driving', label: 'I’m driving / busy', reply: 'No problem, drive safe. When is a good time to call you back?', next: 'callback' },
      { id: 'who', label: 'Who is this? How did you get my number?', reply: 'Fair question. Carrier phone numbers are public on the FMCSA website. If you’d rather not be called, tell me and I’ll take you off my list.' },
      { id: 'need_load', label: 'I need a load right now', reply: 'Good timing. Let me get a few details so I look for the right one.', set: { wantsLoadNow: 'yes' } },
      { id: 'no', label: 'Not interested', next: 'close_no_ask' },
      { id: 'voicemail', label: 'No answer / voicemail', next: 'end_no_answer' },
      { id: 'wrong', label: 'Wrong number / not a trucker', reply: 'Sorry about that. Have a good day.', next: 'end_not_qualified' },
    ],
  },
  // --- About them --------------------------------------------------------------
  {
    id: 'operating', section: 'About them', title: 'What kind of operator are they?',
    say: 'Are you an owner-operator, do you run a few trucks, or do you drive for a company?',
    why: 'Only someone who controls the truck and the authority can hire a dispatcher.',
    explain: 'An owner-operator owns the truck and picks the loads. A company driver drives someone else’s truck and gets loads from that company.',
    next: 'equipment',
    answers: [
      { id: 'oo', label: 'Owner-operator', set: { operatingType: 'owner_operator' } },
      { id: 'fleet', label: 'Small fleet owner', set: { operatingType: 'small_fleet' }, next: 'fleet_size' },
      { id: 'driver', label: 'Company driver', set: { operatingType: 'company_driver' }, next: 'company_driver' },
      { id: 'other', label: 'Other (office, spouse…)', set: { operatingType: 'other' }, next: 'company_driver' },
    ],
  },
  {
    id: 'fleet_size', section: 'About them', title: 'How big is the fleet?', say: 'Nice. How many trucks and drivers do you have on the road?',
    why: 'Tells us how many trucks need loads. We set up one truck first; the others can be added later.',
    fields: [{ key: 'truckCount', label: 'Trucks', type: 'number' }, { key: 'driverCount', label: 'Drivers', type: 'number' }], next: 'equipment',
  },
  {
    id: 'company_driver', section: 'About them', title: 'Who makes the decision?',
    say: 'Thanks for telling me. Who at the company decides about loads and dispatch, and what’s the best way to reach them?',
    why: 'A company driver cannot sign a dispatch agreement. Be polite and ask for the right person.',
    fields: [{ key: 'decisionMaker', label: 'Name, phone or email of the right person', type: 'text' }],
    answers: [
      { id: 'gave', label: 'Gave me a contact', reply: 'Great, thank you. I’ll reach out to them.', next: 'end_follow_up' },
      { id: 'me', label: 'It’s me, I decide', next: 'equipment' },
      { id: 'planning', label: 'I’m getting my own truck soon', reply: 'Good for you. I’ll check in later. No pressure.', next: 'follow_up' },
      { id: 'no', label: 'Won’t say / not possible', reply: 'No problem. Thanks for your time.', next: 'end_not_qualified' },
    ],
  },
  {
    id: 'equipment', section: 'About them', title: 'Truck and trailer', say: 'What kind of truck and trailer are you running?',
    why: 'This decides which loads fit. Everything else depends on it.', fields: equipmentFields, onlyMissing: true, next: 'authority',
  },
  // --- Authority -----------------------------------------------------------------
  {
    id: 'authority', section: 'Authority', title: 'Own authority or leased?',
    say: 'Are you operating under your own MC authority, or are you leased onto another company’s authority?',
    why: 'Brokers book with the company whose authority is used. If it is not theirs, that company has to agree.',
    explain: 'MC authority is the federal permission to haul other people’s freight between states. Some drivers have their own. Others run under a bigger company’s number, with that company’s name on the door.',
    answers: [
      { id: 'own', label: 'My own authority', set: { authorityOwner: 'own' }, next: 'scope' },
      { id: 'leased', label: 'Leased to another company', set: { authorityOwner: 'leased' }, next: 'leased' },
      { id: 'dont_know', label: 'I don’t know what that means', stay: true, reply: 'No problem. Whose name and MC number is on the door of your truck: your own company, or another company’s?' },
      { id: 'new', label: 'I just got my authority', set: { authorityOwner: 'own', authorityAge: 'Less than 3 months' }, reply: 'Congratulations. Some brokers only work with older authorities, so the list is shorter at first. We’ll start with the ones that accept new carriers.', next: 'scope' },
      { id: 'none', label: 'I don’t have an MC number', next: 'no_mc' },
    ],
  },
  {
    id: 'leased', section: 'Authority', title: 'Leased: can they use a dispatcher?',
    say: 'Which company are you leased to? And does your lease let you use your own dispatcher?',
    why: 'In a lease, the other company controls the freight. We can only work if they agree.',
    fields: [{ key: 'leasedToCompany', label: 'Leased to', type: 'text' }],
    answers: [
      { id: 'allowed', label: 'Yes, I can use my own', reply: 'Great. We’ll use their MC and insurance, so I’ll need their OK in writing.', next: 'scope' },
      { id: 'not_allowed', label: 'No, they give me loads', reply: 'Understood. If you ever get your own authority, I’d be glad to help.', next: 'follow_up' },
      { id: 'unsure', label: 'Not sure', reply: 'No problem. Please ask them, and I’ll call back in a few days.', next: 'follow_up' },
    ],
  },
  {
    id: 'no_mc', section: 'Authority', title: 'No MC number',
    say: 'That’s OK. Do you stay inside one state, or are you still setting up your authority?',
    why: 'Hauling freight for pay between states needs operating authority. Staying inside one state is different, and each state has its own rules.',
    answers: [
      { id: 'one_state', label: 'I only run in one state', set: { operatingScope: 'intrastate', authorityOwner: 'own' }, reply: 'Understood. Then we only look at loads that stay inside your state.', next: 'numbers' },
      { id: 'applying', label: 'I applied / waiting for it', reply: 'Good. We can start when it’s active. When do you expect it?', next: 'follow_up' },
      { id: 'leased', label: 'I run under someone else’s', set: { authorityOwner: 'leased' }, next: 'leased' },
      { id: 'nothing', label: 'I have nothing yet', reply: 'Thanks for being honest. You’ll need authority and insurance before a broker can use you. The FMCSA website explains how to apply. Call me when it’s active.', next: 'end_not_qualified' },
    ],
  },
  {
    id: 'scope', section: 'Authority', title: 'Interstate or intrastate',
    say: 'Do you cross state lines, or do you stay inside one state?',
    why: 'Decides which loads are allowed and which documents brokers ask for.',
    explain: 'Interstate means between states, like Texas to Oklahoma. Intrastate means the whole trip stays in one state, like Dallas to Houston.',
    skipIf: (d) => Boolean(str(d, 'operatingScope')), next: 'numbers',
    answers: [
      { id: 'inter', label: 'I cross state lines (interstate)', set: { operatingScope: 'interstate' } },
      { id: 'intra', label: 'One state only (intrastate)', set: { operatingScope: 'intrastate' } },
      { id: 'unsure', label: 'Not sure', stay: true, reply: 'Easy way to tell: have you picked up in one state and delivered in another?' },
    ],
  },
  {
    id: 'numbers', section: 'Authority', title: 'MC and DOT numbers',
    say: (d) => (str(d, 'operatingScope') === 'intrastate' ? 'What’s your USDOT number, if you have one?' : 'What are your MC and USDOT numbers? I’ll look you up on the FMCSA website.'),
    why: 'Brokers check these first. They are public, so nothing private is being asked.',
    tip: 'Open the FMCSA lookup on the right while they talk. Check that the name matches and the authority is active.',
    fields: numberFields, next: 'authority_age',
    skipIf: (d) => Boolean(str(d, 'dotNumber') && (str(d, 'mcNumber') || str(d, 'operatingScope') === 'intrastate')),
    answers: [
      { id: 'given', label: 'Gave the numbers' },
      { id: 'look', label: 'I don’t remember', reply: 'No problem, they’re on the door of your truck. Or tell me the company name and I’ll look it up.' },
      { id: 'refuse', label: 'I don’t want to share it', reply: 'I understand. It’s public information, and I only use it to check that your authority is active. We can come back to it.' },
    ],
  },
  {
    id: 'authority_age', section: 'Authority', title: 'How old is the authority?', say: 'How long has your authority been active?',
    why: 'Many brokers have a minimum age. Knowing it now saves calls later.',
    fields: [{ key: 'authorityAge', label: 'Authority active for', type: 'choice', options: AUTHORITY_AGES }], onlyMissing: true, next: 'lanes',
  },
  // --- How they work ----------------------------------------------------------------
  {
    id: 'lanes', section: 'How they work', title: 'States and routes', say: 'Which states do you usually run? Any lanes you like best, or places you stay away from?',
    why: 'So we only bring loads they would really take.',
    explain: 'A lane is a route you run often, like Chicago to Dallas.',
    fields: [
      { key: 'statesServed', label: 'States they run', type: 'text', placeholder: 'TX, OK, LA' },
      { key: 'preferredLanes', label: 'Favorite lanes', type: 'text', placeholder: 'Dallas to Atlanta' },
      { key: 'avoid', label: 'Places or freight to avoid', type: 'text', placeholder: 'NYC, touch freight' },
      { key: 'haulLength', label: 'Trips', type: 'multi', options: HAUL_LENGTHS },
    ],
    next: 'has_dispatcher',
  },
  {
    id: 'has_dispatcher', section: 'How they work', title: 'Do they have a dispatcher?', say: 'Do you already work with a dispatcher, or do you find your own loads?',
    why: 'Tells us what to talk about next.',
    explain: 'A dispatcher finds loads, talks to brokers, checks the paperwork and follows the load until you’re paid.',
    answers: [
      { id: 'has', label: 'I have a dispatcher', set: { hasDispatcher: 'yes' }, next: 'dispatcher_happy' },
      { id: 'self', label: 'I find my own loads', set: { hasDispatcher: 'no' }, next: 'finds_loads' },
      { id: 'company', label: 'The company I’m leased to does it', set: { hasDispatcher: 'yes', findsLoads: ['Company they are leased to'] }, next: 'dispatcher_happy' },
    ],
  },
  {
    id: 'dispatcher_happy', section: 'How they work', title: 'Happy with the dispatcher?', say: 'That’s good. How is it working out? Are you happy with the loads and the rates?',
    why: 'Never speak badly about the other dispatcher. Let them tell you what is missing.',
    fields: [{ key: 'dispatcherIssue', label: 'What would they change?', type: 'text' }],
    answers: [
      { id: 'happy', label: 'I’m happy', reply: 'Glad to hear it. Would you keep my number as a backup, for days when they have nothing for you?', next: 'backup' },
      { id: 'ok', label: 'It’s OK, not great', reply: 'What is one thing you’d change if you could?', next: 'interest' },
      { id: 'unhappy', label: 'Not happy', reply: 'Sorry to hear that. What’s going wrong: the rates, the empty miles, or not hearing back?', next: 'interest' },
      { id: 'contract', label: 'I have a contract with them', reply: 'Then please follow what it says about ending it. I don’t want to cause you a problem. I can call when you’re free.', next: 'follow_up' },
    ],
  },
  {
    id: 'backup', section: 'How they work', title: 'Keep us as a backup?', say: 'I can check in with you in about a month. No pressure. Would that be OK?',
    answers: [
      { id: 'yes', label: 'Yes, that’s fine', next: 'follow_up' },
      { id: 'tell_me', label: 'Tell me more now', next: 'interest' },
      { id: 'no', label: 'No thanks', next: 'end_not_interested' },
    ],
  },
  {
    id: 'finds_loads', section: 'How they work', title: 'How do they find loads?', say: 'How do you find your loads now? And what part of it takes most of your time?',
    why: 'Their own answer shows where we can help. Use their words later.',
    fields: [{ key: 'findsLoads', label: 'Finds loads by', type: 'multi', options: FINDS_LOADS }, { key: 'painPoint', label: 'Hardest part', type: 'text', placeholder: 'Calling brokers while driving' }],
    next: 'interest',
  },
  // --- Our service -----------------------------------------------------------------------
  {
    id: 'interest', section: 'Our service', title: 'Offer the service',
    say: 'Here’s what we do. We look for loads that fit your truck, talk to the brokers, check the paperwork, and follow the load until it’s delivered. You say yes or no to every load. Nothing is booked without your OK. Would that help you?',
    why: 'Keep it short. The important part: they always decide.',
    tip: 'Never promise a weekly income or a rate. Nobody can guarantee that.',
    answers: [
      { id: 'yes', label: 'Yes, I’m interested', set: { interest: 'High' }, next: 'needs' },
      { id: 'fees', label: 'How much do you charge?', next: 'fees' },
      { id: 'now', label: 'Can you find me a load right now?', set: { wantsLoadNow: 'yes', interest: 'High' }, next: 'now_location' },
      { id: 'think', label: 'I need to think about it', set: { interest: 'Medium' }, next: 'think' },
      { id: 'email', label: 'Send me an email', set: { interest: 'Medium' }, reply: 'Sure, I’ll send it today. When should I call to see if you have questions?', next: 'follow_up' },
      { id: 'no', label: 'Not interested', set: { interest: 'Low' }, next: 'close_no_ask' },
    ],
  },
  {
    id: 'fees', section: 'Our service', title: 'Our fee',
    say: (_d, c) => `Our fee is ${c.fee}. You pay us, not the broker, and it’s written in our agreement so there are no surprises.`,
    why: 'Say it clearly and stop talking. The dispatcher is paid by the carrier, not by the broker.',
    tip: (_d, c) => (c.fee.startsWith('[') ? 'Your fee is not set yet. Enter it in “Your details” so it shows here.' : 'This is your own fee from “Your details”.'),
    answers: [
      { id: 'ok', label: 'That’s fine', next: 'needs' },
      { id: 'high', label: 'That’s too much', reply: 'I understand. What matters is what you keep after fuel and empty miles.', next: 'trial' },
      { id: 'think', label: 'I’ll think about it', next: 'think' },
      { id: 'no', label: 'No thanks', next: 'close_no_ask' },
    ],
  },
  {
    id: 'trial', section: 'Our service', title: 'Offer a trial load', say: 'How about we try one load, and you decide after that?',
    answers: [
      { id: 'yes', label: 'Yes, let’s try one', set: { interest: 'Medium' }, next: 'needs' },
      { id: 'later', label: 'Maybe later', next: 'follow_up' },
      { id: 'no', label: 'No', next: 'close_no_ask' },
    ],
  },
  {
    id: 'think', section: 'Our service', title: 'Thinking about it', say: 'Of course. Is it the fee, the paperwork, or is it about trusting a new company?',
    why: 'A named worry can be answered. “I’ll think about it” cannot.',
    answers: [
      { id: 'fee', label: 'The fee', next: 'fees' },
      { id: 'trust', label: 'I don’t know your company', reply: 'That’s smart. You keep your own authority and your own money, you approve every load, and you can stop. I’ll send you our agreement so you can read it first.', next: 'decide' },
      { id: 'paper', label: 'Too much paperwork', reply: 'It’s a few documents, one time: insurance, W-9 and our agreement. After that we do the paperwork.', next: 'decide' },
      { id: 'time', label: 'Just need time', next: 'follow_up' },
    ],
  },
  {
    id: 'needs', section: 'Our service', title: 'What do they need?', say: 'What do you need from a dispatcher? For example, a lowest rate per mile, days at home, or freight you won’t haul?',
    why: 'These become the rules we follow when we call brokers.',
    fields: [
      { key: 'minRatePerMile', label: 'Lowest rate per mile (all miles)', type: 'number', unit: '$', hint: 'The carrier decides this' },
      { key: 'homeTime', label: 'Home base and home time', type: 'text', placeholder: 'Home in Dallas every weekend' },
      { key: 'dispatchNeeds', label: 'Other needs', type: 'textarea' },
    ],
    next: 'decide',
  },
  {
    id: 'decide', section: 'Our service', title: 'Ask for the yes', say: 'Would you like to get set up? It takes about five minutes now, then I’ll send the document list by email.',
    skipIf: (d) => str(d, 'agreed') === 'yes', next: 'ob_company',
    answers: [
      { id: 'yes', label: 'Yes, let’s do it', set: { agreed: 'yes', interest: 'High' }, next: 'ob_company' },
      { id: 'now', label: 'Yes, and I need a load now', set: { agreed: 'yes', interest: 'High', wantsLoadNow: 'yes' }, next: 'now_location' },
      { id: 'later', label: 'Yes, but later', set: { interest: 'High' }, reply: 'Sure. When is a good time to finish it?', next: 'follow_up' },
      { id: 'unsure', label: 'Still not sure', next: 'follow_up' },
      { id: 'no', label: 'No', next: 'close_no_ask' },
    ],
  },
  // --- Load now ------------------------------------------------------------------------------
  {
    id: 'now_location', section: 'Load now', title: 'Where are you right now?', say: 'Let’s see. Where exactly are you now? Are you empty, and when can you pick up?',
    why: 'Empty miles cost money, so we search close to where the truck is.',
    fields: [
      { key: 'location', label: 'City, state (or exit / address)', type: 'text', placeholder: 'Dallas, TX' },
      { key: 'loaded', label: 'Right now the truck is', type: 'choice', options: LOADED_OPTIONS },
      { key: 'availableAt', label: 'Ready to pick up', type: 'datetime' },
    ],
    next: 'now_direction',
  },
  {
    id: 'now_direction', section: 'Load now', title: 'Where do you want to go?', say: 'Where do you want to go? A city or a direction is fine, or are you open to anything?',
    fields: [{ key: 'destination', label: 'Destination or direction', type: 'text', placeholder: 'Southeast, or open' }, { key: 'haulLength', label: 'Trips', type: 'multi', options: HAUL_LENGTHS }],
    onlyMissing: true, next: 'now_truck',
  },
  { id: 'now_truck', section: 'Load now', title: 'Truck details', say: 'Let me make sure I have your truck right. What are you running?', fields: equipmentFields, onlyMissing: true, next: 'now_size' },
  { id: 'now_size', section: 'Load now', title: 'Size and weight', say: 'How long is the trailer, and how much weight can you haul?', fields: SIZE_FIELDS, onlyMissing: true, next: 'now_equipment' },
  { id: 'now_equipment', section: 'Load now', title: 'Equipment on the truck', say: 'What do you have with you: straps, chains, tarps, load bars, a pallet jack?', fields: [EQUIPMENT_FIELD], onlyMissing: true, next: 'now_numbers' },
  { id: 'now_numbers', section: 'Load now', title: 'MC and DOT', say: 'And your MC and DOT numbers? The broker will ask me first thing.', fields: numberFields, onlyMissing: true, next: 'now_setup' },
  {
    id: 'now_setup', section: 'Load now', title: 'Set up before booking',
    say: 'Thank you. I can start looking now. Before I book anything, I need your insurance, W-9 and our signed agreement, because the broker asks for them. Can we do that right now?',
    why: 'We need a written agreement before we act for a carrier, and brokers will not book without the documents.',
    answers: [
      { id: 'yes', label: 'Yes, let’s do it', set: { agreed: 'yes', interest: 'High' }, next: 'ob_company' },
      { id: 'first', label: 'Show me a load first', reply: 'I can tell you what I see on the market, but I can’t book until we’re set up. It takes about five minutes.', next: 'decide' },
      { id: 'fees', label: 'How much do you charge?', next: 'fees' },
    ],
  },
  // --- Onboarding --------------------------------------------------------------------------------
  {
    id: 'ob_company', section: 'Onboarding', title: 'Company details', say: 'Great, welcome aboard. What’s the legal name of your company, the way it’s written on your W-9 and insurance?',
    why: 'The name must match on the insurance, the W-9 and the rate confirmation.',
    fields: [{ key: 'companyName', label: 'Legal company name', type: 'text' }, { key: 'dbaName', label: 'Other name (DBA), if any', type: 'text' }, ...personFields],
    onlyMissing: true, next: 'ob_numbers',
  },
  { id: 'ob_numbers', section: 'Onboarding', title: 'MC and DOT numbers', say: 'Let me get your MC and DOT numbers.', fields: numberFields, onlyMissing: true, next: 'ob_fmcsa' },
  {
    id: 'ob_fmcsa', section: 'Onboarding', title: 'Check FMCSA now', say: 'Give me one second while I look you up.',
    why: 'An inactive authority stops everything. Better to know now.',
    tip: 'Open the FMCSA lookup on the right and choose what you really see. The app does not check this for you.',
    skipIf: (d) => Boolean(str(d, 'authorityResult')), next: 'ob_fleet',
    answers: [
      { id: 'active', label: 'Active for property', set: { authorityResult: 'active' } },
      { id: 'inactive', label: 'NOT active', set: { authorityResult: 'inactive' }, reply: 'I see your authority is not active right now. Do you know about that? It has to be active before we can book.' },
      { id: 'later', label: 'I’ll check later' },
    ],
  },
  {
    id: 'ob_fleet', section: 'Onboarding', title: 'Trucks and drivers', say: 'How many trucks and drivers do you have?', skipIf: (d) => str(d, 'operatingType') === 'owner_operator',
    fields: [{ key: 'truckCount', label: 'Trucks', type: 'number' }, { key: 'driverCount', label: 'Drivers', type: 'number' }], onlyMissing: true, next: 'ob_truck',
  },
  { id: 'ob_truck', section: 'Onboarding', title: 'Truck', say: 'Let’s set up your truck. What’s the unit number?', fields: [{ key: 'unitNumber', label: 'Truck (unit) number', type: 'text', placeholder: '101' }, ...equipmentFields], onlyMissing: true, next: 'ob_size' },
  {
    id: 'ob_size', section: 'Onboarding', title: 'Size and weight', say: 'What’s the length of the trailer, and the most weight you can haul?',
    why: 'So we never offer a load that does not fit. The carrier’s number is the one that counts.',
    explain: 'The load, truck and trailer together usually must stay under 80,000 pounds. So the most you can haul is that number minus your empty weight.',
    fields: SIZE_FIELDS, onlyMissing: true, next: 'ob_equipment',
  },
  { id: 'ob_equipment', section: 'Onboarding', title: 'Equipment', say: 'What equipment do you carry on the truck?', why: 'Brokers ask for this, mostly on flatbed and step deck.', fields: [EQUIPMENT_FIELD], onlyMissing: true, next: 'ob_special' },
  {
    id: 'ob_special', section: 'Onboarding', title: 'Special freight and limits', say: 'Do you haul hazmat or alcohol? And is there anything you can’t or won’t do?',
    fields: [
      { key: 'haulsHazmat', label: 'Hazmat', type: 'choice', options: YES_NO },
      { key: 'haulsLiquor', label: 'Alcohol', type: 'choice', options: YES_NO },
      { key: 'restrictions', label: 'Other abilities or limits', type: 'text', placeholder: 'TWIC card, team drivers, no NYC' },
    ],
    onlyMissing: true, next: 'ob_location',
  },
  {
    id: 'ob_location', section: 'Onboarding', title: 'Location and availability', say: 'Where is the truck now, and when will you be ready for a load?',
    fields: [
      { key: 'location', label: 'Truck is now in', type: 'text', placeholder: 'City, state' },
      { key: 'loaded', label: 'Right now', type: 'choice', options: LOADED_OPTIONS },
      { key: 'availableAt', label: 'Ready on', type: 'datetime' },
      { key: 'destination', label: 'Wants to go to', type: 'text' },
    ],
    onlyMissing: true, next: 'ob_pay',
  },
  {
    id: 'ob_pay', section: 'Onboarding', title: 'Factoring', say: 'Do you use a factoring company, or does the broker pay you directly?',
    why: 'Decides who gets the invoice, and if we need a Notice of Assignment or a voided check.',
    explain: 'A factoring company pays you soon after delivery for a small fee, then collects from the broker.',
    tip: 'Never write bank account numbers here or say them on the phone.',
    skipIf: (d) => Boolean(str(d, 'usesFactoring')), next: 'ob_contact',
    answers: [
      { id: 'yes', label: 'I use factoring', set: { usesFactoring: 'yes' }, next: 'ob_factoring' },
      { id: 'no', label: 'Broker pays me directly', set: { usesFactoring: 'no' } },
      { id: 'unsure', label: 'Not decided yet' },
    ],
  },
  { id: 'ob_factoring', section: 'Onboarding', title: 'Factoring company', say: 'Which factoring company do you use?', fields: [{ key: 'factoringCompany', label: 'Factoring company', type: 'text' }], onlyMissing: true, next: 'ob_contact' },
  {
    id: 'ob_contact', section: 'Onboarding', title: 'Best way to reach them', say: 'How do you like to hear about loads: call, text, WhatsApp or email? And what email should I use for the paperwork?',
    fields: [
      { key: 'commPreference', label: 'Best way', type: 'choice', options: COMM_PREFERENCES },
      { key: 'email', label: 'Email', type: 'email' },
      { key: 'phone', label: 'Phone', type: 'tel' },
    ],
    onlyMissing: true, next: 'docs',
  },
  // --- Documents ------------------------------------------------------------------------------------
  {
    id: 'docs', section: 'Documents', title: 'Ask for the documents',
    say: 'I’ll email you a short list. I need your insurance certificate, your W-9 and our agreement signed, plus anything else on the list. How soon can you send them?',
    why: 'Without these no broker will set the carrier up.',
    tip: 'Tick what you asked for. It is saved as “Requested” on the carrier, and changes to Received when you upload the file.',
    panel: 'documents', next: 'wrap_onboarding',
    answers: [
      { id: 'today', label: 'Today' },
      { id: 'days', label: 'In a few days', reply: 'No problem. I’ll check in with you.' },
      { id: 'worried', label: 'I don’t want to send private papers', reply: 'I understand. Don’t text them. Use email only, and I’ll share them only with a broker you approved.' },
      { id: 'missing', label: 'I don’t have one of them', reply: 'Which one? Your insurance agent can send the certificate. The W-9 is a free form on the IRS website.' },
    ],
  },
  {
    id: 'wrap_onboarding', section: 'End of call', title: 'Close: onboarding started',
    say: (d) => `You’re almost set. I’ll send the list${str(d, 'email') ? ` to ${str(d, 'email')}` : ''} now. When the papers are in, I’ll start bringing you loads, and you say yes or no to each one. Any questions? Thanks, and drive safe.`,
    fields: [{ ...followUpField, label: 'Check on the documents' }], end: 'onboarding_started',
  },
  // --- Endings --------------------------------------------------------------------------------------------
  {
    id: 'close_no_ask', section: 'End of call', title: 'Close politely', say: 'No problem at all. If it’s OK, may I ask what the main reason is? And can I check in once in a while?',
    why: 'One friendly question, then let them go. No pushing.', fields: [{ key: 'noReason', label: 'Reason', type: 'text' }],
    answers: [
      { id: 'later', label: 'You can check in later', next: 'follow_up' },
      { id: 'change', label: 'OK, tell me more', next: 'interest' },
      { id: 'no', label: 'No, don’t call again', set: { doNotCall: 'yes' }, reply: 'Understood. I won’t call again.', next: 'end_not_interested' },
      { id: 'bye', label: 'Just no', next: 'end_not_interested' },
    ],
  },
  { id: 'callback', section: 'End of call', title: 'Call back time', say: 'When works better for you?', fields: [followUpField], next: 'end_call_back' },
  { id: 'follow_up', section: 'End of call', title: 'Plan the follow-up', say: 'When should I call you again, and what’s the best way to reach you?', fields: [followUpField, { key: 'commPreference', label: 'Best way', type: 'choice', options: COMM_PREFERENCES }, { key: 'email', label: 'Email', type: 'email' }], next: 'end_follow_up' },
  { id: 'end_follow_up', section: 'End of call', title: 'Close: follow up', say: 'Perfect. Thanks for your time, and drive safe.', fields: [followUpField], end: 'follow_up' },
  { id: 'end_call_back', section: 'End of call', title: 'Close: call back', say: 'Great, talk to you then. Drive safe.', fields: [followUpField], end: 'call_back_later' },
  { id: 'end_not_interested', section: 'End of call', title: 'Close: not interested', say: 'Thanks for your time. I wish you good loads. Drive safe.', end: 'not_interested' },
  { id: 'end_not_qualified', section: 'End of call', title: 'Close: not a fit now', say: 'Thanks for your time. Drive safe.', end: 'not_qualified' },
  {
    id: 'end_no_answer', section: 'End of call', title: 'Leave a voicemail',
    say: (_d, c) => `Hi, this is ${c.me} with ${c.company}. We help owner-operators find and book loads. I’ll try you again. You can also reach me at ${c.myPhone}. Thanks, and drive safe.`,
    fields: [followUpField], end: 'no_answer',
  },
];

export const NEW_CARRIER_SCRIPT = makeScript('open', SECTIONS, nodes, [
  { id: 'has_dispatcher', label: '“I already have a dispatcher.”', say: 'That’s good. How is it working out? If you could change one thing, what would it be?', goTo: [{ label: 'Ask if they are happy', node: 'dispatcher_happy' }] },
  { id: 'dont_want', label: '“I don’t want a dispatcher.”', say: 'I understand, many good drivers book their own. What do you average per mile, counting empty miles? If you’re happy with it, keep doing it. If not, I can try one load for you.', goTo: [{ label: 'Offer a trial load', node: 'trial' }, { label: 'Close politely', node: 'close_no_ask' }] },
  { id: 'fees', label: '“How much do you charge?”', say: (_d, c) => `Our fee is ${c.fee}. You pay us, never the broker, and it’s in writing.`, goTo: [{ label: 'Go to the fee step', node: 'fees' }] },
  { id: 'trust', label: '“I don’t know your company.”', say: 'That’s smart, you should check. You approve every load, the money goes to you and not to us, and the agreement says how you can stop. I’ll send it so you can read it first.' },
  { id: 'burned', label: '“A dispatcher cheated me before.”', say: 'I’m sorry that happened. With us you see the real rate confirmation for every load, with the broker’s name and the full rate on it. If you don’t like how we work, you can stop.' },
  { id: 'think', label: '“I need to think about it.”', say: 'Of course. What would help you decide: the fee, the paperwork, or knowing more about us?', goTo: [{ label: 'Ask what worries them', node: 'think' }, { label: 'Plan a follow-up', node: 'follow_up' }] },
  { id: 'later', label: '“Call me later.”', say: 'Sure. What day and time works?', goTo: [{ label: 'Set the call-back time', node: 'callback' }] },
  { id: 'unhappy', label: '“My dispatcher is no good.”', say: 'Sorry to hear that. What’s the biggest problem? Please check what your agreement says about ending it first.', goTo: [{ label: 'Offer our service', node: 'interest' }] },
  { id: 'wont_share', label: '“I don’t want to give my information.”', say: 'I understand. I only need your MC number, which is public, and what you run. I’ll never ask for bank or Social Security numbers on the phone.' },
  { id: 'guarantee', label: '“How much can you make me a week?”', say: 'I can’t promise a number, and I’d be careful with anyone who does. Rates change with the area and the season. I can promise that you see every offer and you decide.' },
  { id: 'email', label: '“Just send me an email.”', say: 'Sure. What’s the best email? I’ll send it today and call you to answer questions. What day is good?', goTo: [{ label: 'Plan a follow-up', node: 'follow_up' }] },
  { id: 'load_now', label: '“Can you find me a load right now?”', say: 'Let’s see. Where are you, and when are you ready?', goTo: [{ label: 'Take the details now', node: 'now_location' }] },
]);
