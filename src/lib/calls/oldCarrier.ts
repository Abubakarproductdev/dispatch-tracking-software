/** Old Carrier Call: a quick check-in with a carrier we already work with. Uses the saved profile. */
import { makeScript, str, type CallField, type ScriptNode } from './engine';
import { HAUL_LENGTHS, LOADED_OPTIONS } from './options';

const SECTIONS = ['Opening', 'Current load', 'Availability', 'Next load', 'Changes', 'End of call'];
const followUpField: CallField = { key: 'followUpAt', label: 'Call again on', type: 'datetime' };

const nodes: ScriptNode[] = [
  {
    id: 'open', section: 'Opening', title: 'Say hello', say: (d, c) => `Hi ${str(d, 'ownerName') || 'there'}, it’s ${c.me} with ${c.company}. Is now a good time? It’ll take a minute.`,
    tip: 'If they are driving, call back when they stop.',
    answers: [
      { id: 'yes', label: 'Yes', next: 'current' },
      { id: 'driving', label: 'Driving / busy', reply: 'OK, drive safe. When do you stop next?', next: 'callback' },
      { id: 'none', label: 'No answer / voicemail', next: 'end_no_answer' },
    ],
  },
  {
    id: 'current', section: 'Current load', title: 'Any problem now?',
    say: (_d, c) => (c.currentLoad ? `How is it going with the load ${c.currentLoad}? Any problems?` : 'How is everything going? Any problems with the truck or the last load?'),
    why: 'A problem found early is cheaper. Ask about it before talking about the next load.',
    answers: [
      { id: 'fine', label: 'All good', next: 'available' },
      { id: 'delay', label: 'Running late', set: { issue: 'Running late' }, reply: 'Thanks for telling me. I’ll tell the broker. Don’t rush, and don’t skip your break.', next: 'issue' },
      { id: 'waiting', label: 'Waiting at the dock', set: { issue: 'Waiting at the dock (possible detention)' }, reply: 'What time did you check in? Get the in and out times written on the BOL. I’ll tell the broker now.', next: 'issue' },
      { id: 'breakdown', label: 'Breakdown', set: { issue: 'Truck or trailer breakdown' }, reply: 'Are you safe and off the road? Where are you exactly?', next: 'issue' },
      { id: 'accident', label: 'Accident or injury', set: { issue: 'Accident' }, reply: 'Is everyone OK? If anyone is hurt, hang up and call 911 first. Then call your insurance. I’ll call the broker.', next: 'issue' },
      { id: 'freight', label: 'Freight or paperwork problem', set: { issue: 'Freight or paperwork problem' }, reply: 'Please send me a photo, and don’t sign anything that’s wrong.', next: 'issue' },
      { id: 'pay', label: 'Waiting for money', set: { issue: 'Payment question' }, reply: 'Which load is it? I’ll check the invoice and call you back today.', next: 'issue' },
    ],
  },
  {
    id: 'issue', section: 'Current load', title: 'Write down the problem', say: 'Tell me what happened, where you are, and what you need from me.',
    tip: 'After the call, open Problems for the full step list and the message to the broker.',
    fields: [{ key: 'issue', label: 'Problem', type: 'text' }, { key: 'issueDetail', label: 'Details', type: 'textarea' }, { key: 'location', label: 'Where is the truck?', type: 'text' }],
    answers: [
      { id: 'continue', label: 'Continue: ask about the next load', next: 'available' },
      { id: 'stop', label: 'Stop here and fix this first', next: 'end_issue' },
    ],
  },
  {
    id: 'available', section: 'Availability', title: 'Ready for another load?', say: 'Are you available for another load?',
    answers: [
      { id: 'now', label: 'Yes, now', set: { isAvailable: 'yes', loaded: 'empty' }, next: 'location' },
      { id: 'soon', label: 'Yes, after this one', set: { isAvailable: 'soon', loaded: 'loaded' }, next: 'location' },
      { id: 'home', label: 'No, home time', set: { isAvailable: 'no', notAvailableReason: 'Home time' }, reply: 'Enjoy your time at home.', next: 'not_available' },
      { id: 'repair', label: 'No, truck in the shop', set: { isAvailable: 'no', notAvailableReason: 'Truck in the shop' }, reply: 'Sorry to hear that. When will it be ready?', next: 'not_available' },
      { id: 'other', label: 'No, working with someone else', set: { isAvailable: 'no', notAvailableReason: 'Working with someone else' }, reply: 'Thanks for telling me. Is there something we could have done better?', next: 'not_available' },
    ],
  },
  {
    id: 'not_available', section: 'Availability', title: 'Not available', say: 'When do you want to run again, and when should I check with you?',
    fields: [{ key: 'notAvailableReason', label: 'Reason', type: 'text' }, { key: 'availableAt', label: 'Ready again on', type: 'datetime' }, followUpField], next: 'changes',
  },
  {
    id: 'location', section: 'Availability', title: 'Where and when', say: (d) => (str(d, 'loaded') === 'loaded' ? 'Where will you be empty, and what time?' : 'Where are you now, and when can you pick up?'),
    why: 'We search close to the truck to keep empty miles low.',
    fields: [
      { key: 'location', label: 'City, state', type: 'text', placeholder: 'Dallas, TX' },
      { key: 'loaded', label: 'Right now', type: 'choice', options: LOADED_OPTIONS },
      { key: 'availableAt', label: 'Ready to pick up', type: 'datetime' },
    ],
    next: 'hours',
  },
  {
    id: 'hours', section: 'Availability', title: 'Driving hours', say: 'What does your ELD show? How many driving hours and on-duty hours do you have left today, and on your week?',
    why: 'So we never book a pickup the driver cannot legally make.',
    explain: 'Federal limits for property drivers: 11 hours driving inside a 14-hour window after 10 hours off, a 30-minute break after 8 hours of driving, and 60 hours in 7 days or 70 in 8.',
    tip: 'Write only what the driver reads from the ELD. A GPS location does not show legal hours.',
    fields: [
      { key: 'driveHoursLeft', label: 'Driving left', type: 'number', unit: 'h' },
      { key: 'dutyHoursLeft', label: '14-hour window left', type: 'number', unit: 'h' },
      { key: 'cycleHoursLeft', label: '60/70-hour left', type: 'number', unit: 'h' },
    ],
    answers: [
      { id: 'enough', label: 'Plenty of hours', next: 'destination' },
      { id: 'low', label: 'Almost out of hours', reply: 'OK. Take your full break. I’ll look for a pickup after it.', next: 'after_break' },
      { id: 'unknown', label: 'I’ll check and tell you', reply: 'Please text it to me. I won’t book a pickup time until I know.', next: 'destination' },
    ],
  },
  { id: 'after_break', section: 'Availability', title: 'After the break', say: 'What time will you be ready after your break?', fields: [{ key: 'availableAt', label: 'Ready after the break', type: 'datetime' }], next: 'destination' },
  {
    id: 'destination', section: 'Next load', title: 'Where to next?', say: (d) => `Where do you want to go next?${str(d, 'preferredLanes') ? ` Last time you liked ${str(d, 'preferredLanes')}. Is that still good?` : ''}`,
    fields: [
      { key: 'destination', label: 'Destination or direction', type: 'text', placeholder: 'Home to Dallas, or open' },
      { key: 'preferredLanes', label: 'Favorite lanes', type: 'text' },
      { key: 'haulLength', label: 'Trips', type: 'multi', options: HAUL_LENGTHS },
    ],
    next: 'needs',
  },
  {
    id: 'needs', section: 'Next load', title: 'Anything special this time?', say: 'Is your lowest rate still the same? Anything you don’t want this time?',
    fields: [{ key: 'minRatePerMile', label: 'Lowest rate per mile', type: 'number', unit: '$', hint: 'The carrier decides this' }, { key: 'avoid', label: 'Places or freight to avoid', type: 'text' }, { key: 'loadNotes', label: 'Notes for this load', type: 'text' }],
    next: 'changes',
  },
  {
    id: 'changes', section: 'Changes', title: 'Any changes?', say: 'Has anything changed: your truck, trailer, equipment, insurance or authority?',
    why: 'An old insurance certificate or a changed trailer can stop a booking at the last minute.',
    next: 'help',
    answers: [
      { id: 'no', label: 'No changes' },
      { id: 'truck', label: 'Truck, trailer or equipment', set: { changeType: 'truck' }, next: 'change_detail' },
      { id: 'insurance', label: 'Insurance', set: { changeType: 'insurance' }, reply: 'Please have your agent send me the new certificate. Brokers need it before the next load.', next: 'change_detail' },
      { id: 'authority', label: 'Authority or company', set: { changeType: 'authority' }, reply: 'Thanks. I need to check FMCSA again before I book the next load.', next: 'change_detail' },
    ],
  },
  { id: 'change_detail', section: 'Changes', title: 'What changed?', say: 'What exactly changed?', fields: [{ key: 'changeNote', label: 'What changed', type: 'textarea' }], next: 'help' },
  {
    id: 'help', section: 'Changes', title: 'Anything else?', say: 'Is there anything else you need help with?', fields: [{ key: 'helpNeeded', label: 'Help needed', type: 'text' }],
    next: 'pick_end',
    answers: [
      { id: 'no', label: 'No, all good' },
      { id: 'yes', label: 'Yes (write it down)', reply: 'OK, I’ll look into it and call you back.' },
    ],
  },
  {
    id: 'pick_end', section: 'End of call', title: 'What happens next', say: 'OK, let me tell you what I’ll do.',
    answers: [
      { id: 'look', label: 'I’ll look for a load', next: 'end_available' },
      { id: 'wait', label: 'Nothing now, I’ll check in later', next: 'end_not_available' },
      { id: 'follow', label: 'I need to call back about something', next: 'callback' },
    ],
  },
  { id: 'callback', section: 'End of call', title: 'Call back time', say: 'When should I call?', fields: [followUpField], next: 'end_follow_up' },
  { id: 'end_available', section: 'End of call', title: 'Close: looking for a load', say: (d) => `I’ll look for loads from ${str(d, 'location') || 'your area'}${str(d, 'destination') ? `, going to ${str(d, 'destination')}` : ''}. I’ll call you before I book anything. Drive safe.`, end: 'available' },
  { id: 'end_not_available', section: 'End of call', title: 'Close: not available', say: 'No problem. I’ll check in with you. Drive safe.', fields: [followUpField], end: 'not_available' },
  { id: 'end_issue', section: 'End of call', title: 'Close: fix the problem', say: 'I’m calling the broker now and I’ll call you right back. Stay safe.', end: 'issue_reported' },
  { id: 'end_follow_up', section: 'End of call', title: 'Close: follow up', say: 'Great, talk to you then. Drive safe.', fields: [followUpField], end: 'follow_up' },
  { id: 'end_no_answer', section: 'End of call', title: 'Leave a voicemail', say: (d, c) => `Hi ${str(d, 'ownerName') || 'there'}, it’s ${c.me}. Call me when you’re stopped and tell me where you are and when you’ll be empty. My number is ${c.myPhone}. Drive safe.`, fields: [followUpField], end: 'no_answer' },
];

export const OLD_CARRIER_SCRIPT = makeScript('open', SECTIONS, nodes, [
  { id: 'low_rates', label: '“Your rates are too low.”', say: 'I hear you. What’s the lowest you’d take for this area? I’ll show you what brokers offer, and you decide on each one.', goTo: [{ label: 'Update the lowest rate', node: 'needs' }] },
  { id: 'too_slow', label: '“You don’t call me enough.”', say: 'You’re right to tell me. How often do you want to hear from me, and is text better?' },
  { id: 'push', label: '“I can make it if I skip my break.”', say: 'No, please take your break. I’ll call the broker and move the appointment. No load is worth it.' },
  { id: 'fee', label: '“I want to pay a lower fee.”', say: 'Let’s talk about it. Can I look at our agreement and call you back today?', goTo: [{ label: 'Plan a call back', node: 'callback' }] },
  { id: 'stop', label: '“I want to stop working with you.”', say: 'I’m sorry to hear that. What went wrong? I’ll check the agreement and confirm by email. We’ll finish any load you already have.' },
  { id: 'money', label: '“I haven’t been paid.”', say: 'Which load? I’ll check the invoice and the broker’s terms today and call you back.', goTo: [{ label: 'Write it down', node: 'issue' }] },
]);
