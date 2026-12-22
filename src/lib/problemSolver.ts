/**
 * Problem solver: fixed, step-by-step playbooks (no AI). Each situation says what happened,
 * what to do right now, who to call, what to say, what evidence to keep, and what comes next.
 */
import type { ProblemType } from '@/types/problem';

export type SolverIcon = 'clock' | 'wrench' | 'siren' | 'snow' | 'roadblock' | 'bed' | 'door' | 'box' | 'phone' | 'scale' | 'truck' | 'x' | 'hourglass' | 'users' | 'damage' | 'missing' | 'ban' | 'thermo' | 'calendar';

export interface Situation {
  id: string;
  title: string;
  icon: SolverIcon;
  /** Safety or legal: shown first, in red. */
  urgent: boolean;
  happened: string;
  now: string[];
  contact: string[];
  say: string;
  evidence: string[];
  next: string[];
  /** Log it as this problem type on the Problems page. */
  logAs: ProblemType;
}

export const SITUATIONS: Situation[] = [
  {
    id: 'driver_late', title: 'Driver running late', icon: 'clock', urgent: false, logAs: 'running_late',
    happened: 'The driver will not make the appointment time.',
    now: ['Get the real ETA and the reason (traffic, weather, hours, late leaving last stop).', 'Check the new ETA fits the driver’s legal hours.', 'Call the broker BEFORE the appointment time, not after.'],
    contact: ['Broker (ask them to call the facility)', 'Facility, only if the broker says so'],
    say: 'Hi, load {load}: the driver is running late because of ___. New ETA is ___. Can you ask the facility to keep the appointment or give a new time? I will update you at ___.',
    evidence: ['Time you warned the broker', 'Driver’s location and ETA at that time'],
    next: ['Get the new appointment in writing.', 'Update the ETA under Track the driver.', 'If the facility refuses, see “Missed appointment”.'],
  },
  {
    id: 'breakdown', title: 'Truck breakdown', icon: 'wrench', urgent: true, logAs: 'breakdown',
    happened: 'The truck or trailer broke down on the road.',
    now: ['Driver safety first: hazard lights and triangles, off the road if possible.', 'Find out what broke and exact location (mile marker, exit).', 'Carrier arranges roadside repair or tow (their account).', 'Reefer: check the unit is still running and the temperature.'],
    contact: ['Carrier owner', 'Broker (within 30 minutes)', 'Roadside service, by the carrier'],
    say: 'Hi, load {load}: the truck broke down at ___ (___). The driver is safe and the freight is secure. Repair ETA ___. We will send updates every ___ hours. If the repair takes too long we can discuss recovery.',
    evidence: ['Photos of the problem and location', 'Repair order / tow receipt', 'Times: breakdown, repair start, back on road'],
    next: ['Agree a new delivery time with the broker in writing.', 'If the repair is long, the broker may send a recovery truck.', 'Keep receipts for the carrier.'],
  },
  {
    id: 'accident', title: 'Accident', icon: 'siren', urgent: true, logAs: 'accident',
    happened: 'The truck was in a crash or hit something.',
    now: ['Is anyone hurt? The driver calls 911 first.', 'Driver stays at the scene, sets triangles, does not admit fault.', 'Driver takes photos of everything, gets police report number and other driver’s details.', 'Carrier calls their insurance company.', 'A drug and alcohol test may be required: the carrier handles this.'],
    contact: ['911 (driver)', 'Carrier owner', 'Carrier’s insurance', 'Broker'],
    say: 'Hi, load {load}: our truck was involved in an accident at ___. The driver is ___ (safe / being checked). Police report # ___. Freight condition: ___. We will update you as soon as we know if the truck can continue.',
    evidence: ['Photos of all vehicles, damage, road, freight', 'Police report number', 'Other party’s name, insurance, plate', 'Witness names and phones'],
    next: ['Do not move freight to another truck until the broker and insurance agree.', 'Write down everything in the problem log.', 'Plan recovery with the broker.'],
  },
  {
    id: 'dangerous_weather', title: 'Dangerous weather', icon: 'snow', urgent: true, logAs: 'dangerous_weather',
    happened: 'Snow, ice, high wind, storms or fog make driving unsafe.',
    now: ['The driver decides when it is unsafe. Tell them to stop in a safe, legal place.', 'Check the state 511 / DOT site for chain laws and closures.', 'Never push the driver to keep a time in bad weather.'],
    contact: ['Driver', 'Broker (new ETA)', 'Carrier owner'],
    say: 'Hi, load {load}: the driver has stopped safely near ___ because of ___. We will move when it is safe and legal. New ETA ___.',
    evidence: ['Route weather check (save it on the Route and weather tab)', 'Where and when the truck stopped', 'Weather alert names'],
    next: ['Re-check the route weather before moving.', 'Agree a new appointment in writing.', 'Ask the broker about layover if it is a full day.'],
  },
  {
    id: 'road_closure', title: 'Road closed (driver reports)', icon: 'roadblock', urgent: false, logAs: 'road_closure',
    happened: 'The driver sees a closed road or is turned back by police.',
    now: ['Ask exactly where, which road, and if a detour is posted.', 'Check the state 511 / DOT site for the closure and detours.', 'Plan a truck-legal detour: bridges, weight limits, no-truck roads.', 'Check hours still work for the longer route.'],
    contact: ['Driver', 'Broker'],
    say: 'Hi, load {load}: ___ is closed near ___. We are taking a detour; new ETA ___.',
    evidence: ['Driver’s report and time', 'Screenshot of the 511 notice'],
    next: ['Update the ETA under Track the driver.', 'Tell the broker if the appointment must move.'],
  },
  {
    id: 'out_of_hours', title: 'Driver out of hours', icon: 'bed', urgent: true, logAs: 'hos',
    happened: 'The driver does not have enough legal hours (HOS) to reach the stop on time.',
    now: ['The driver must stop and take the required break. Never ask them to drive past their hours or edit the log.', 'Work out when they can legally drive again.', 'Find the earliest legal arrival time.'],
    contact: ['Broker', 'Carrier owner'],
    say: 'Hi, load {load}: the driver must take their legal break and can arrive at ___ at the earliest. Can we move the appointment to ___?',
    evidence: ['Hours left from the ELD (Driver’s hours on the load)', 'Time you told the broker'],
    next: ['Get the new appointment in writing.', 'Ask about layover if it adds a day.', 'Plan hours better on the next load.'],
  },
  {
    id: 'pickup_closed', title: 'Pickup facility closed', icon: 'door', urgent: false, logAs: 'facility_closed',
    happened: 'The driver arrives and the shipper is closed or will not load.',
    now: ['Driver takes a photo of the closed gate with the time.', 'Check the address and hours on the RC are the ones the driver went to.', 'Call the broker right away.'],
    contact: ['Broker', 'Shipper (number on the RC)'],
    say: 'Hi, load {load}: the driver is at ___ for the ___ appointment and the facility is closed. Photo attached. Please advise; if it cannot load today we will need layover or TONU in writing.',
    evidence: ['Photo of the closed facility with time', 'Arrival time', 'RC showing the hours'],
    next: ['Get a new time, layover or TONU in writing.', 'Log it on the Problems page.'],
  },
  {
    id: 'load_not_ready', title: 'Load not ready', icon: 'box', urgent: false, logAs: 'load_not_ready',
    happened: 'The shipper says the freight is not ready yet.',
    now: ['Driver writes down the check-in time.', 'Ask the shipper when it will be ready.', 'Tell the broker at once; the detention clock starts from the appointment.'],
    contact: ['Broker', 'Shipper'],
    say: 'Hi, load {load}: driver checked in at ___ for the ___ appointment. Shipper says it is not ready until ___. Please confirm detention after free time in writing.',
    evidence: ['Check-in time', 'Shipper’s ready time', 'Signed in/out times on the BOL'],
    next: ['If it rolls to tomorrow, ask for layover in writing.', 'Record arrival and departure under Track the driver.'],
  },
  {
    id: 'broker_silent', title: 'Broker not answering', icon: 'phone', urgent: false, logAs: 'broker_silent',
    happened: 'You cannot reach the broker when you need an answer.',
    now: ['Call the main number and after-hours line on the RC.', 'Send an email with the load number in the subject.', 'Do not let the driver do anything risky while waiting (unload without approval, pay a lumper).'],
    contact: ['Broker agent', 'Broker after-hours / main line', 'Broker carrier-sales team'],
    say: 'Hi, load {load}: I need an answer on ___ by ___. The driver is at ___. Please call me at ___.',
    evidence: ['Times of each call and message', 'Copies of the emails'],
    next: ['Keep trying every 15–30 minutes.', 'Write down every try in Calls and messages.'],
  },
  {
    id: 'weight_wrong', title: 'Wrong weight on the load', icon: 'scale', urgent: false, logAs: 'weight_differs',
    happened: 'The BOL weight is different from the RC.',
    now: ['Driver checks the BOL weight and piece count before signing.', 'If close to the truck’s limit, weigh at a certified scale.', 'Tell the broker the real weight.'],
    contact: ['Broker', 'Shipper (through the driver)'],
    say: 'Hi, load {load}: the RC says ___ lbs but the BOL shows ___ lbs. Please confirm this is fine and update the RC.',
    evidence: ['BOL photo', 'Scale ticket'],
    next: ['Get a revised RC if the weight changed.', 'If it is over the legal limit, see “Overweight”.'],
  },
  {
    id: 'overweight', title: 'Overweight', icon: 'scale', urgent: true, logAs: 'overweight',
    happened: 'The truck is over the legal gross or axle weight.',
    now: ['Do not drive overweight. Go back to the shipper to re-work or remove freight.', 'Slide the tandems if it is only an axle problem (driver decides).', 'Get a new scale ticket after fixing it.'],
    contact: ['Shipper', 'Broker', 'Carrier owner'],
    say: 'Hi, load {load}: the truck scaled at ___ lbs (axle ___), over the legal limit. The driver is going back to the shipper to fix it. Scale ticket attached.',
    evidence: ['Scale ticket before and after', 'Times'],
    next: ['Ask for detention while freight is re-worked.', 'Get a revised RC if the weight changes.'],
  },
  {
    id: 'trailer_mismatch', title: 'Trailer does not match', icon: 'truck', urgent: true, logAs: 'trailer_mismatch',
    happened: 'The trailer type, length, temperature or equipment does not fit the load.',
    now: ['Do not load freight the trailer cannot carry safely or legally.', 'Find out exactly what does not match.', 'Tell the broker right away.'],
    contact: ['Broker', 'Carrier owner'],
    say: 'Hi, load {load}: our trailer is ___ but the load needs ___. Can it still go? Please confirm in writing, or we will release the load.',
    evidence: ['Photos of the trailer', 'The RC equipment line'],
    next: ['If it cannot go, cancel in writing.', 'Fix the truck details so it does not happen again.'],
  },
  {
    id: 'cancellation', title: 'Load cancelled', icon: 'x', urgent: false, logAs: 'broker_cancels',
    happened: 'The broker or the carrier cancels the load.',
    now: ['Get the cancellation in writing with the time.', 'If the truck was already dispatched or at the shipper, ask for TONU.', 'Tell the driver to stop.'],
    contact: ['Broker', 'Driver', 'Carrier owner'],
    say: 'Hi, load {load}: we got your cancellation at ___. The truck was already ___ (dispatched / at the shipper). Please confirm TONU of $___ in writing.',
    evidence: ['Cancellation message', 'Driver location and time when cancelled'],
    next: ['Change the stage to Cancelled or TONU under Details.', 'Find the truck a new load.'],
  },
  {
    id: 'detention', title: 'Detention', icon: 'hourglass', urgent: false, logAs: 'detention',
    happened: 'The truck waits past the free time at a stop.',
    now: ['Record arrival time under Track the driver.', 'Tell the broker BEFORE free time runs out.', 'Driver gets in/out times written on the BOL.'],
    contact: ['Broker'],
    say: 'Hi, load {load}: driver checked in at ___ for the ___ appointment, still waiting. Free time ends at ___. Please confirm detention at $___/hour in writing.',
    evidence: ['Arrival and departure times', 'Signed in/out times on the BOL', 'Your message to the broker before free time ended'],
    next: ['Get a revised RC with detention.', 'Upload the detention evidence on the Documents tab.', 'Bill it on the invoice.'],
  },
  {
    id: 'lumper', title: 'Lumper dispute', icon: 'users', urgent: false, logAs: 'lumper',
    happened: 'The receiver wants a lumper paid, or the amount is disputed.',
    now: ['Driver does not pay until the broker approves.', 'Ask the broker how it is paid (Comchek, broker pays, reimbursed).', 'Get the approval in writing.'],
    contact: ['Broker', 'Receiver'],
    say: 'Hi, load {load}: the receiver needs a lumper, $___. Please send a Comchek or confirm in writing that you will reimburse it.',
    evidence: ['Lumper receipt', 'Broker’s written approval'],
    next: ['Upload the receipt.', 'Put it on its own invoice line.'],
  },
  {
    id: 'damage', title: 'Damaged goods', icon: 'damage', urgent: false, logAs: 'damage',
    happened: 'Freight is damaged at pickup or delivery.',
    now: ['Driver takes photos before anything is moved.', 'Damage is written on the BOL / POD before signing.', 'Tell the broker at once.'],
    contact: ['Broker', 'Carrier owner (cargo insurance)'],
    say: 'Hi, load {load}: ___ pieces were found damaged at ___. Photos attached, noted on the POD. Please advise.',
    evidence: ['Photos', 'POD with the damage written on it', 'Seal number and condition'],
    next: ['Carrier informs their cargo insurance if a claim may follow.', 'Do not agree to pay for damage on the phone.'],
  },
  {
    id: 'shortage', title: 'Missing goods (shortage)', icon: 'missing', urgent: false, logAs: 'shortage',
    happened: 'The receiver counts fewer pieces than the BOL.',
    now: ['Driver checks the count with the receiver.', 'Shortage is written on the POD before signing.', 'Check the seal number matched and was intact.'],
    contact: ['Broker', 'Carrier owner'],
    say: 'Hi, load {load}: receiver counted ___ pieces, BOL says ___. Seal ___ was intact. Noted on the POD. Please advise.',
    evidence: ['BOL from pickup', 'POD with the shortage', 'Seal photo'],
    next: ['Log it on the Problems page with the counts.', 'Carrier informs cargo insurance if needed.'],
  },
  {
    id: 'refused', title: 'Delivery refused', icon: 'ban', urgent: true, logAs: 'receiver_refuses',
    happened: 'The receiver will not take the freight.',
    now: ['Driver does not leave until the broker says what to do.', 'Get the reason written on the BOL.', 'Tell the broker at once.'],
    contact: ['Broker', 'Receiver'],
    say: 'Hi, load {load}: the receiver refused delivery because ___. Driver is on site. Please tell us where to take the freight and confirm extra pay in writing.',
    evidence: ['BOL with the refusal reason', 'Photos', 'Time of refusal'],
    next: ['Get new delivery instructions and pay in writing (revised RC).', 'The load cannot close until it is sorted.'],
  },
  {
    id: 'reefer', title: 'Reefer problem', icon: 'thermo', urgent: true, logAs: 'reefer_temp',
    happened: 'The reefer is off temperature or not working.',
    now: ['Driver checks the set point and mode match the RC.', 'Try a restart or pre-trip; find the nearest reefer repair.', 'Tell the broker at once.'],
    contact: ['Broker', 'Carrier owner', 'Reefer repair shop'],
    say: 'Hi, load {load}: the reefer is reading ___ °F (set ___ °F). We are ___ (fixing / going to a repair shop at ___). Please advise.',
    evidence: ['Temperature download', 'Photos of the display', 'Repair receipt'],
    next: ['Upload the temperature record.', 'If the freight may be lost, the broker decides next steps.'],
  },
  {
    id: 'missed', title: 'Missed appointment', icon: 'calendar', urgent: false, logAs: 'missed_appointment',
    happened: 'The truck arrived after the appointment and the facility will not take it.',
    now: ['Ask the facility for the next open time.', 'Tell the broker at once with the reason.', 'Check the driver’s hours for the new time.'],
    contact: ['Broker', 'Facility'],
    say: 'Hi, load {load}: we missed the ___ appointment because ___. Next open time is ___. Please confirm the new appointment.',
    evidence: ['Arrival time', 'Reason (weather, breakdown, hours)', 'Messages with the broker'],
    next: ['Record the new appointment.', 'Ask about layover if it is the next day.'],
  },
];

export const situationText = (s: Situation, loadNumber: string) => s.say.replaceAll('{load}', loadNumber || '___');
