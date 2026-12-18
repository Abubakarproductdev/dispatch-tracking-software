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

const hasDispatcher: CallData = { hasDispatcher: 'yes', findsLoads: ['Dispatcher'] };
const hard = (id: string, label: string, say: string): SheetReply => ({ id, label, say, set: { painPoint: label } });

/** Asked only after they agree to try us. */
const details = (id: string): SheetQuestion => ({
  id, title: 'Details', say: 'What trailer do you have, what’s your MC and DOT, and where is the truck now?',
  fields: [
    { key: 'trailerType', label: 'Trailer', type: 'choice', options: TRAILER_TYPES },
    { key: 'trailerNote', label: 'Which one?', type: 'text', showIf: (d) => str(d, 'trailerType') === 'other' },
    { key: 'lengthFeet', label: 'Length', type: 'number', unit: 'ft', showIf: (d) => str(d, 'trailerType') !== 'power_only' },
    { key: 'maxPayloadLbs', label: 'Most weight', type: 'number', unit: 'lbs' },
    { key: 'truckCount', label: 'Trucks', type: 'number' },
    { key: 'mcNumber', label: 'MC number', type: 'text' },
    { key: 'dotNumber', label: 'DOT number', type: 'text' },
    { key: 'authorityAge', label: 'MC age', type: 'choice', options: AUTHORITY_AGES },
    { key: 'preferredLanes', label: 'Likes to run', type: 'text' },
    { key: 'homeTime', label: 'Home time', type: 'text' },
    { key: 'minRatePerMile', label: 'Lowest rate per mile', type: 'number', unit: '$' },
    { key: 'location', label: 'Truck is in (city, state)', type: 'text' },
    { key: 'availableAt', label: 'Empty on', type: 'datetime' },
    { key: 'email', label: 'Email', type: 'email' },
    { key: 'commPreference', label: 'Best way to reach', type: 'choice', options: COMM_PREFERENCES },
  ],
});

/** The ask. A yes opens the details. */
const close = (id: string): SheetQuestion => ({
  id, title: 'Wants to try', say: 'How about we try one load? You say yes or no to every load. Sound fair?',
  replies: [
    { id: 'yes', label: 'Yes', say: 'Great. Let me take a few details.', ask: [details(`${id}_details`)], result: 'interested' },
    back('think', 'Let me think', 'Sure. When should I call you back?', { fields: [{ key: 'concern', label: 'Thinking about', type: 'text' }, callAgain] }),
    goodbye('no', 'No'),
  ],
});

export const COLD_SCRIPT: SheetQuestion[] = [
  {
    id: 'cold_open', title: 'Opening',
    say: (_d, c) => `Hi, my name is ${c.me} from ${c.company}. I’m calling about your trucking business. Can I have a minute?`,
    replies: [
      { id: 'yes', label: 'Yes', say: 'Thank you. We are a professional dispatch service company.' },
      back('driving', 'Busy', 'No problem. What time should I call you?'),
      { id: 'no_answer', label: 'No answer', fields: [callAgain], result: 'no_answer' },
      {
        id: 'voicemail', label: 'Voicemail', fields: [callAgain], result: 'no_answer',
        say: (_d, c) => `Hi, this is ${c.me} from ${c.company}, a dispatch service company.${c.myPhone ? ` Call me at ${c.myPhone}. Again, ${c.myPhone}.` : ''} Drive safe.`,
      },
      { id: 'wrong', label: 'Wrong number', say: 'Sorry about that. Have a good day.', result: 'not_qualified' },
    ],
  },
  {
    id: 'cold_finds', title: 'Dispatching',
    say: 'Are you dispatching yourself, or working with a dispatcher?',
    replies: [
      {
        id: 'self', label: 'Myself', set: { findsLoads: ['Load boards (DAT, Truckstop…)'], hasDispatcher: 'no' },
        ask: [
          {
            id: 'cold_self_hard', title: 'Hardest part', say: 'That’s a lot of work. What’s the hardest part for you?',
            replies: [
              hard('rates', 'Low rates', 'We ask the broker for more before we book. You see the rate first.'),
              hard('time', 'Finding loads takes too long', 'That’s the part we take. You drive, we make the calls.'),
              hard('paper', 'Broker paperwork', 'We fill in the broker papers for you. You check them and sign.'),
              hard('empty', 'Empty miles', 'We start looking for the next load before you unload.'),
              { id: 'good', label: 'Nothing, it’s all good', say: 'Good to hear. Then we can help in the slow weeks.' },
            ],
          },
          close('cold_self_close'),
        ],
      },
      {
        id: 'dispatcher', label: 'With a dispatcher', set: hasDispatcher,
        ask: [{
          id: 'cold_happy', title: 'Happy with the dispatcher', say: 'Good. Does your dispatcher keep you loaded, and get you the rates you want?',
          replies: [
            back('yes', 'Yes', 'Glad to hear it. Can I check in with you next month?'),
            {
              id: 'no', label: 'Not really',
              ask: [
                {
                  id: 'cold_problem', title: 'Problem with the dispatcher', say: 'Sorry to hear that. What’s the main problem?',
                  replies: [
                    { ...hard('rates', 'Low rates', 'We ask the broker for more before we book. You see the rate first, and you say yes or no.'), set: { painPoint: 'Low rates', dispatcherProblem: 'Low rates' } },
                    { ...hard('loads', 'Not enough loads', 'We start looking for your next load before you unload, so you don’t sit empty.'), set: { painPoint: 'Empty miles', dispatcherProblem: 'Not enough loads' } },
                    { id: 'forced', label: 'They push loads I don’t want', say: 'With us you say yes or no to every load.', set: { dispatcherProblem: 'Pushes loads they don’t want' } },
                    { id: 'other', label: 'Another problem', fields: [{ key: 'dispatcherProblem', label: 'What problem', type: 'text' }] },
                  ],
                },
                close('cold_disp_close'),
              ],
            },
            back('contract', 'I have a contract', 'OK. When does it end? I’ll call you then.'),
          ],
        }],
      },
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
  theySay('dispatcher', 'I already have a dispatcher', { set: hasDispatcher, say: 'OK. Does your dispatcher keep you loaded, and get you the rates you want?' }),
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
