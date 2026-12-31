import { BadgeCheck, Building2, Calculator, CloudSun, FileSignature, LineChart, MapPinned, PhoneCall, Search, Send, TrafficCone, UserCheck, type LucideIcon } from 'lucide-react';

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
}

export const CARRIER_ITEM: NavItem = { href: '/carriers', label: 'Carrier Assignment', icon: Building2 };

export interface WorkflowStep extends NavItem {
  slug: string;
  /** What the step answers, in one line. */
  about: string;
}

const step = (slug: string, label: string, icon: LucideIcon, about: string): WorkflowStep => ({ slug, href: `/workflow/${slug}`, label, icon, about });

/** My workflow, in order. The number in the menu is the place in this list. */
export const WORKFLOW_STEPS: WorkflowStep[] = [
  step('cost-per-mile', 'Cost Per Mile', Calculator, 'What one mile costs this carrier.'),
  step('market-analysis', 'Market Analysis', MapPinned, 'Is this a good place to find a load?'),
  step('find-loads', 'Find Loads', Search, 'Is this load good?'),
  step('call-broker', 'Call Broker', PhoneCall, 'Talk to the broker and agree the rate.'),
  step('driver-confirmation', 'Driver Confirmation', UserCheck, 'Does the driver take it?'),
  step('carrier-setup', 'Carrier Setup', BadgeCheck, 'Get set up with this broker.'),
  step('rate-confirmation', 'Rate Confirmation', FileSignature, 'Is everything on it as agreed?'),
  step('dispatch', 'Dispatch the Load', Send, 'Send the driver off.'),
];

/** Opened now and then. Not part of the workflow. */
export const RESEARCH_ITEMS: NavItem[] = [
  { href: '/market', label: 'Market Check', icon: LineChart },
  { href: '/traffic', label: 'Live Traffic & ETA', icon: TrafficCone },
  { href: '/weather', label: 'Route Weather', icon: CloudSun },
];

export const isActivePath = (pathname: string, href: string): boolean => pathname === href || pathname.startsWith(`${href}/`);
