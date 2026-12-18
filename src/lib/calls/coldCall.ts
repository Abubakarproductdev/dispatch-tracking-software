/**
 * Cold call: a short script for calling a carrier for the first time.
 * COLD_SCRIPT is what we ask, in order. COLD_REPLIES is what drivers say at any moment, with an answer.
 * Anything that is not listed here gets no advice on purpose: the dispatcher handles it.
 */
import type { CallData, CallOutcome, CallStep } from '@/types/call';
import { str, type CallField } from './engine';
import { AUTHORITY_AGES, COMM_PREFERENCES, TRAILER_TYPES } from './options';
import { activeQuestions, carryOver, pickedReply, type SheetQuestion, type SheetReply } from './sheet';

const callAgain: CallField = { key: 'followUpAt', label: 'Call again', type: 'datetime' };

/** Always on top of the page. Often known before the call. */
export const COLD_PERSON: CallField[] = [
  { key: 'ownerName', label: 'Name', type: 'text' },
  { key: 'companyName', label: 'Company', type: 'text' },
  { key: 'phone', label: 'Phone', type: 'tel' },
];

const back = (id: string, label: string, say: string, more: Partial<SheetReply> = {}): SheetReply => ({ id, label, say, fields: [callAgain], result: 'call_back_later', ...more });
const goodbye = (id: string, label: string, more: Partial<SheetReply> = {}): SheetReply => ({ id, label, say: 'No problem. Thanks for your time. Drive safe.', result: 'not_interested', ...more });

/** After the first question, the call goes on in this order. */
const REST = ['cold_hard', 'cold_truck', 'cold_mc', 'cold_lanes', 'cold_rate', 'cold_place', 'cold_close', 'cold_details'];
const AFTER_HARD = REST.slice(1);

const hasDispatcher: CallData = { hasDispatcher: 'yes', findsLoads: ['Dispatcher'] };
const problem = (id: string, label: string, say: string, painPoint?: string): SheetReply => ({ id, label, say, set: { dispatcherProblem: label, ...(painPoint ? { painPoint } : {}) } });
/** With `goOn`, the rest of the call follows right here, in the same conversation. */
const happyWithThem = (id: string, goOn = false): SheetQuestion => ({
  id, title: 'Happy with the dispatcher', say: 'Good. Does your dispatcher keep you loaded, and get you the rates you want?',
  replies: [
    back('yes', 'Yes', 'Glad to hear it. Can I check in with you next month?'),
    {
      id: 'no', label: 'Not really', say: 'Sorry to hear that.',
      ask: [{
        id: `${id}_problem`, title: 'Problem with the dispatcher', say: 'What’s the main problem?',
        replies: [
          problem('rates', 'Low rates', 'We ask the broker for more before we book. You see the rate first, and you say yes or no.', 'Low rates'),
          problem('loads', 'Not enough loads', 'We start looking for your next load before you unload, so you don’t sit empty.', 'Empty miles'),
          problem('reach', 'Hard to reach them', 'With us you always know who your dispatcher is, and you can call them.'),
          problem('forced', 'They push loads I don’t want', 'With us you say yes or no to every load. You pick your routes and your home time.'),
          { id: 'other', label: 'Another problem', fields: [{ key: 'dispatcherProblem', label: 'What problem', type: 'text' }] },
        ],
      }],
      ...(goOn ? { then: AFTER_HARD, covers: ['cold_hard'] } : {}),
    },
    back('contract', 'I have a contract', 'OK. When does it end? I’ll call you then.'),
  ],
});

const hard = (id: string, label: string, say: string): SheetReply => ({ id, label, say, set: { painPoint: label } });

export const COLD_SCRIPT: SheetQuestion[] = [
  {
    id: 'cold_open', title: 'Opening',
    say: (_d, c) => `Hi, my name is ${c.me}. I am calling from ${c.company}. I have questions regarding your trucking business. Can I have a minute with you?`,
    replies: [
      { id: 'yes', label: 'Yes', say: 'Thank you. We provide dispatch services.' },
      back('driving', 'Driving or busy', 'No problem, drive safe. What time should I call you?'),
      { id: 'who', label: 'Who is this?', say: (_d, c) => `${c.me} with ${c.company}. We find loads for truckers and talk to the brokers for them. Can I have a minute with you?` },
      back('other_person', 'Someone else answered', 'When is a good time to reach the owner?', { fields: [{ key: 'decisionMaker', label: 'Owner’s name and phone', type: 'text' }, callAgain] }),
      { id: 'no_answer', label: 'No answer', fields: [callAgain], result: 'no_answer' },
      {
        id: 'voicemail', label: 'Voicemail', fields: [callAgain], result: 'no_answer',
        say: (_d, c) => `Hi, this is ${c.me} with ${c.company}. We find loads for owner-operators and do the broker paperwork.${c.myPhone ? ` Call me at ${c.myPhone}. Again, ${c.myPhone}.` : ''} Drive safe.`,
      },
      { id: 'wrong', label: 'Wrong number', say: 'Sorry about that. Have a good day.', result: 'not_qualified' },
    ],
  },
  {
    id: 'cold_finds', title: 'Dispatching',
    say: 'Are you dispatching yourself, or working with a dispatcher?',
    replies: [
      {
        id: 'self', label: 'Myself', say: 'Makes sense. How many hours a week does that take you?', set: { findsLoads: ['Load boards (DAT, Truckstop…)'], hasDispatcher: 'no' },
        fields: [{ key: 'hoursOnLoads', label: 'Hours a week', type: 'number' }], then: REST,
      },
      { id: 'brokers', label: 'I have my own brokers', say: 'Good, keep them. We can fill the empty days and the way back.', set: { findsLoads: ['Direct brokers'], hasDispatcher: 'no' }, then: REST },
      { id: 'dispatcher', label: 'With a dispatcher', set: hasDispatcher, ask: [happyWithThem('cold_happy', true)] },
      {
        id: 'leased', label: 'I’m leased to a company', set: { authorityOwner: 'leased', findsLoads: ['Company they are leased to'] },
        ask: [{
          id: 'cold_leased', title: 'Can use own dispatcher', say: 'Do they let you use your own dispatcher?',
          replies: [
            { id: 'yes', label: 'Yes', then: REST },
            back('ask', 'I’ll ask them', 'Great. When should I call you again?'),
            { id: 'no', label: 'No', say: 'OK. If you get your own MC, call me. Drive safe.', result: 'not_qualified' },
          ],
        }],
      },
      { id: 'nothing', label: 'I have no loads now', say: 'OK, let’s see what your truck needs.', then: REST },
      {
        id: 'no_truck', label: 'I have no truck now',
        ask: [{
          id: 'cold_truck_soon', title: 'Getting a truck', say: 'Are you getting one soon?',
          replies: [
            back('yes', 'Yes', 'Good luck with it. When should I call you again?'),
            { id: 'no', label: 'No', say: 'OK. Call me if that changes. Take care.', result: 'not_qualified' },
          ],
        }],
      },
    ],
  },
  {
    id: 'cold_hard', title: 'Hardest part', say: 'What’s the hardest part for you right now?',
    replies: [
      hard('rates', 'Low rates', 'We ask the broker for more before we book. You see the price first.'),
      hard('time', 'It takes too much time', 'That’s the part we take. You drive, we make the calls.'),
      hard('paper', 'Broker paperwork', 'We fill in the broker papers for you. You check them and sign.'),
      hard('empty', 'Empty miles', 'We start looking for the next load before you unload.'),
      hard('home', 'Getting home', 'You tell us your home days, and we plan around them.'),
      hard('paid', 'Getting paid', 'We check the broker before you haul, and help with the invoice after.'),
      { id: 'good', label: 'Nothing, it’s all good', say: 'Good to hear. Then we can be your backup for slow weeks.' },
    ],
  },
  {
    id: 'cold_truck', title: 'Truck', say: 'What kind of trailer do you pull, and how much can you haul? How many trucks do you have?',
    fields: [
      { key: 'trailerType', label: 'Trailer', type: 'choice', options: TRAILER_TYPES },
      { key: 'trailerNote', label: 'Which one?', type: 'text', showIf: (d) => str(d, 'trailerType') === 'other' },
      { key: 'lengthFeet', label: 'Length', type: 'number', unit: 'ft', showIf: (d) => str(d, 'trailerType') !== 'power_only' },
      { key: 'maxPayloadLbs', label: 'Most weight', type: 'number', unit: 'lbs' },
      { key: 'truckCount', label: 'Trucks', type: 'number' },
    ],
  },
  {
    id: 'cold_mc', title: 'MC', say: 'Do you have your own MC? How old is it?',
    replies: [
      {
        id: 'own', label: 'Yes', set: { authorityOwner: 'own' }, fields: [{ key: 'authorityAge', label: 'MC age', type: 'choice', options: AUTHORITY_AGES }],
        say: (d) => (str(d, 'authorityAge') === AUTHORITY_AGES[0].value ? 'Congratulations. Some brokers want an older MC, so we start with the ones that take new ones.' : ''),
      },
      { id: 'leased', label: 'I use another company’s MC', say: 'Which company?', set: { authorityOwner: 'leased' }, fields: [{ key: 'leasedToCompany', label: 'Company', type: 'text' }] },
      back('waiting', 'I’m waiting for it', 'Congratulations. When should I call you again?'),
      {
        id: 'none', label: 'No',
        ask: [{
          id: 'cold_one_state', title: 'Stays in one state', say: 'Do you stay in one state?',
          replies: [
            { id: 'yes', label: 'Yes', set: { operatingScope: 'intrastate' } },
            { id: 'no', label: 'No', say: 'You need an MC to haul for others across state lines. Call me when you have it. Drive safe.', result: 'not_qualified' },
          ],
        }],
      },
    ],
  },
  {
    id: 'cold_lanes', title: 'Where they run', say: 'Where do you like to run? When do you want to be home?',
    fields: [
      { key: 'preferredLanes', label: 'Likes to run', type: 'text' },
      { key: 'homeTime', label: 'Home time', type: 'text' },
      { key: 'avoid', label: 'Stays away from', type: 'text' },
    ],
  },
  { id: 'cold_rate', title: 'Lowest rate', say: 'What’s the lowest rate per mile you would take?', fields: [{ key: 'minRatePerMile', label: 'Lowest rate per mile', type: 'number', unit: '$' }] },
  {
    id: 'cold_place', title: 'Truck now', say: 'Where is the truck now, and when is it empty?',
    fields: [{ key: 'location', label: 'City, state', type: 'text' }, { key: 'availableAt', label: 'Empty on', type: 'datetime' }],
  },
  {
    id: 'cold_close', title: 'Wants to try', say: 'How about we try one load? We look for the route you told me, and you say yes or no. Sound fair?',
    replies: [
      { id: 'yes', label: 'Yes', say: 'Great. When can I call you to get you set up?', fields: [callAgain], result: 'interested' },
      back('think', 'Let me think', 'Sure. What do you want to think about? When should I call you?', { fields: [{ key: 'concern', label: 'Thinking about', type: 'text' }, callAgain] }),
      back('ask', 'I have to ask someone', 'Good idea. When can I talk to both of you?', { fields: [{ key: 'decisionMaker', label: 'Who?', type: 'text' }, callAgain] }),
      back('later', 'Not now', 'OK. When should I call you again?'),
      goodbye('no', 'No'),
    ],
  },
  {
    id: 'cold_details', title: 'Details', say: 'What’s the best way to reach you? And what are your email, MC and DOT number?',
    fields: [
      { key: 'commPreference', label: 'Best way', type: 'choice', options: COMM_PREFERENCES },
      { key: 'email', label: 'Email', type: 'email' },
      { key: 'mcNumber', label: 'MC number', type: 'text' },
      { key: 'dotNumber', label: 'DOT number', type: 'text' },
    ],
  },
];

/** One thing a driver can say at any moment, and the answer to it. */
const theySay = (id: string, label: string, reply: Partial<SheetReply>, panel?: SheetQuestion['panel']): SheetQuestion => ({
  id: `say_${id}`, title: 'They said', say: label, panel, replies: [{ id: 'said', label, ...reply }],
});

export const COLD_REPLIES: SheetQuestion[] = [
  theySay('not_interested', 'I’m not interested', {
    ask: [{
      id: 'cold_why_not', title: 'Why not', say: 'That’s fair, I called you out of the blue. Is it a bad time, or do you already have someone?',
      replies: [
        back('time', 'Bad time', 'No problem. When should I call you?'),
        back('have', 'I have someone', 'Good. Can I check in with you next month?'),
        goodbye('no', 'Just no'),
      ],
    }],
  }),
  theySay('fee', 'How much do you charge?', { say: (_d, c) => `Our fee is ${c.fee}. What did your last load pay per mile?` }, 'fee'),
  theySay('expensive', 'That’s too much', { say: 'I understand. What counts is what you keep after the fee. Try one load and see if it’s worth it.' }),
  theySay('dispatcher', 'I already have a dispatcher', { set: hasDispatcher, ask: [happyWithThem('say_happy')] }),
  theySay('driving', 'I have to go', { say: 'No problem, drive safe. What time should I call you?', fields: [callAgain], result: 'call_back_later' }),
  theySay('send', 'Just send me an email', {
    say: 'Sure. What do you want to know most: the loads, the rates or the fee? When can I call you about it?',
    fields: [{ key: 'email', label: 'Email', type: 'email' }, { key: 'concern', label: 'Wants to know', type: 'text' }, callAgain], result: 'call_back_later',
  }),
  theySay('number', 'How did you get my number?', { say: 'It’s on the public FMCSA website, with your company’s details.' }),
  theySay('broker', 'Are you a broker?', { say: 'No, we’re a dispatch service. We work for you, not for the broker. The load is booked under your MC.' }),
  theySay('trust', 'Is this a scam?', { say: 'I get it, there are bad ones out there. You see the load, the rate and the broker’s name before you say yes.' }),
  theySay('bad_past', 'My last dispatcher was bad', { say: 'Sorry to hear that. What went wrong?', fields: [{ key: 'dispatcherProblem', label: 'What went wrong', type: 'text' }] }),
  theySay('forced', 'Do I have to take every load?', { say: 'No. You say yes or no to every load. You pick your routes, your home time and your lowest rate.' }),
  theySay('contract', 'Do I have to sign something?', { say: 'Yes, an agreement that says we can book loads for you. I’ll send it first, so you can read it.' }),
  theySay('what_rates', 'What rates can you get me?', { say: 'It changes by route and by day, so I won’t promise a number. What do you need per mile?' }),
  theySay('load_now', 'Do you have a load for me now?', { say: 'I look for one as soon as you’re set up with us. Where is the truck, and where do you want to go?', set: { wantsLoadNow: 'yes' } }),
  theySay('where', 'Where are you calling from?', { say: (_d, c) => `I’m in ${c.place}. We work with truckers in the U.S.` }, 'place'),
  theySay('stop', 'Don’t call me again', { say: 'Sorry to bother you. I won’t call again. Drive safe.', set: { doNotCall: 'yes' }, result: 'not_interested' }),
];

/** Everything together, for the rules that change, count and list answers. */
export const COLD_SHEET: SheetQuestion[] = [...COLD_SCRIPT, ...COLD_REPLIES];

/** The result that the last thing they said points to. */
export function coldOutcome(path: CallStep[]): CallOutcome | null {
  const active = new Map(activeQuestions(COLD_SHEET, path).map((q) => [q.id, q]));
  for (const step of path.toReversed()) {
    const q = active.get(step.nodeId);
    const result = q && pickedReply(q, path)?.result;
    if (result) return result;
  }
  return null;
}

/** When calling someone again: keep what they told us, but not the goodbye, the interruptions or where the truck was then. */
export function coldCarryOver(data: CallData, path: CallStep[]): { data: CallData; path: CallStep[] } {
  const own = new Set(COLD_SCRIPT.flatMap((q) => activeQuestions([q], path)).map((q) => q.id));
  const old = ['followUpAt', 'location', 'availableAt', 'wantsLoadNow', 'concern'];
  return {
    data: Object.fromEntries(Object.entries(data).filter(([k]) => !old.includes(k))),
    path: carryOver(COLD_SCRIPT, path).filter((s) => own.has(s.nodeId)),
  };
}
