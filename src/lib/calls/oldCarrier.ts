/** Old Carrier Call: a quick check-in with a carrier we already work with. Uses the saved profile. */
import { makeScript, str, type CallField, type ScriptNode } from './engine';
import { LOADED_OPTIONS } from './options';

const followUpField: CallField = { key: 'followUpAt', label: 'Call again', type: 'datetime' };

const askIssue = (issue: string): string => {
  if (issue.startsWith('Accident')) return 'Is everyone OK? If anyone is hurt, call 911 first. Where are you?';
  if (issue.startsWith('Payment')) return 'Which load is not paid?';
  if (issue.startsWith('Running late')) return 'Don’t rush, and take your break. What happened, and where are you?';
  return 'What happened, and where are you?';
};

const nodes: ScriptNode[] = [
  {
    id: 'open', title: 'Do you have a minute?', say: (d, c) => `Hi${str(d, 'ownerName') ? ` ${str(d, 'ownerName')}` : ''}, it’s ${c.me}. Do you have a minute?`,
    answers: [
      { id: 'yes', label: 'Yes', next: 'current' },
      { id: 'driving', label: 'Busy or driving', next: 'callback' },
      { id: 'none', label: 'No answer', next: 'end_no_answer' },
    ],
  },
  {
    id: 'current', title: 'Any problem now?', say: (_d, c) => (c.currentLoad ? `How is the load ${c.currentLoad}? Any problems?` : 'How is everything? Any problems?'),
    answers: [
      { id: 'fine', label: 'All good', next: 'available' },
      { id: 'delay', label: 'Running late', set: { issue: 'Running late' }, next: 'issue' },
      { id: 'waiting', label: 'Waiting at the dock', set: { issue: 'Waiting at the dock (possible detention)' }, next: 'issue' },
      { id: 'breakdown', label: 'Breakdown', set: { issue: 'Truck or trailer breakdown' }, next: 'issue' },
      { id: 'accident', label: 'Accident', set: { issue: 'Accident' }, next: 'issue' },
      { id: 'freight', label: 'Freight or paperwork', set: { issue: 'Freight or paperwork problem' }, next: 'issue' },
      { id: 'pay', label: 'Not paid', set: { issue: 'Payment question' }, next: 'issue' },
    ],
  },
  {
    id: 'issue', title: 'The problem', say: (d) => askIssue(str(d, 'issue')),
    fields: [{ key: 'issueDetail', label: 'What happened', type: 'text' }, { key: 'location', label: 'Where', type: 'text' }],
    answers: [
      { id: 'stop', label: 'Fix this first', next: 'end_issue' },
      { id: 'continue', label: 'Ask about the next load', next: 'available' },
    ],
  },
  {
    id: 'available', title: 'Ready for another load?', say: 'Are you ready for another load?',
    answers: [
      { id: 'now', label: 'Yes, now', set: { isAvailable: 'yes', loaded: 'empty' }, next: 'location' },
      { id: 'soon', label: 'After this one', set: { isAvailable: 'soon', loaded: 'loaded' }, next: 'location' },
      { id: 'home', label: 'No, home time', set: { isAvailable: 'no', notAvailableReason: 'Home time' }, next: 'not_available' },
      { id: 'repair', label: 'No, truck in the shop', set: { isAvailable: 'no', notAvailableReason: 'Truck in the shop' }, next: 'not_available' },
      { id: 'other', label: 'No, working with someone else', set: { isAvailable: 'no', notAvailableReason: 'Working with someone else' }, next: 'not_available' },
    ],
  },
  { id: 'not_available', title: 'Ready again', say: 'When will you be ready again?', fields: [{ key: 'availableAt', label: 'Ready on', type: 'datetime' }], next: 'changes' },
  {
    id: 'location', title: 'Where and when', say: (d) => (str(d, 'loaded') === 'loaded' ? 'Where and when will you be empty?' : 'Where are you, and when are you ready?'),
    fields: [
      { key: 'location', label: 'City, state', type: 'text' },
      { key: 'availableAt', label: 'Ready on', type: 'datetime' },
      { key: 'loaded', label: 'Truck is', type: 'choice', options: LOADED_OPTIONS },
    ],
    next: 'hours',
  },
  {
    id: 'hours', title: 'Driving hours', say: 'How many hours do you have left on your ELD?',
    fields: [
      { key: 'driveHoursLeft', label: 'Driving', type: 'number' },
      { key: 'dutyHoursLeft', label: '14-hour window', type: 'number' },
      { key: 'cycleHoursLeft', label: 'Week (60/70)', type: 'number' },
    ],
    answers: [
      { id: 'enough', label: 'Enough hours', next: 'destination' },
      { id: 'low', label: 'Needs a break first', next: 'after_break' },
      { id: 'unknown', label: 'Doesn’t know', next: 'destination' },
    ],
  },
  { id: 'after_break', title: 'After the break', say: 'When will you be ready after your break?', fields: [{ key: 'availableAt', label: 'Ready on', type: 'datetime' }], next: 'destination' },
  { id: 'destination', title: 'Where to next?', say: 'Where do you want to go next?', fields: [{ key: 'destination', label: 'Destination', type: 'text' }], next: 'needs' },
  {
    id: 'needs', title: 'Lowest rate', say: 'Is your lowest rate still the same? Anything to avoid?', next: 'changes',
    fields: [{ key: 'minRatePerMile', label: 'Lowest rate per mile', type: 'number', unit: '$' }, { key: 'avoid', label: 'Places or freight to avoid', type: 'text' }],
  },
  {
    id: 'changes', title: 'Any changes?', say: 'Did anything change: truck, insurance or MC?', next: 'help',
    answers: [
      { id: 'no', label: 'No' },
      { id: 'truck', label: 'Truck or trailer', set: { changeType: 'truck' }, next: 'change_detail' },
      { id: 'insurance', label: 'Insurance', set: { changeType: 'insurance' }, next: 'change_detail' },
      { id: 'authority', label: 'MC or company', set: { changeType: 'authority' }, next: 'change_detail' },
    ],
  },
  { id: 'change_detail', title: 'What changed?', say: 'What changed?', fields: [{ key: 'changeNote', label: 'What changed', type: 'text' }], next: 'help' },
  { id: 'help', title: 'Needs help with', say: 'Do you need help with anything?', fields: [{ key: 'helpNeeded', label: 'Help needed', type: 'text' }], next: 'pick_end' },
  {
    id: 'pick_end', title: 'What happens next', say: 'What will you do next?',
    answers: [
      { id: 'look', label: 'Look for a load', next: 'end_available' },
      { id: 'wait', label: 'Check in later', next: 'end_not_available' },
      { id: 'follow', label: 'Call back', next: 'callback' },
    ],
  },
  { id: 'callback', title: 'Call back time', say: 'When should I call you back?', fields: [followUpField], end: 'follow_up' },
  { id: 'end_available', title: 'Goodbye', say: 'I’ll look for a load and call you before I book. Drive safe.', end: 'available' },
  { id: 'end_not_available', title: 'Goodbye', say: 'OK, I’ll check in with you. Drive safe.', fields: [followUpField], end: 'not_available' },
  { id: 'end_issue', title: 'Goodbye', say: 'I’ll call the broker now and call you right back. Stay safe.', end: 'issue_reported' },
  {
    id: 'end_no_answer', title: 'Voicemail', fields: [followUpField], end: 'no_answer',
    say: (d, c) => `Hi${str(d, 'ownerName') ? ` ${str(d, 'ownerName')}` : ''}, it’s ${c.me}. Call me when you’re stopped.${c.myPhone ? ` My number is ${c.myPhone}.` : ''}`,
  },
];

export const OLD_CARRIER_SCRIPT = makeScript('open', nodes);
