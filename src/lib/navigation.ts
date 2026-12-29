import {
  Building2,
  CloudSun,
  LineChart,
  Contact,
  Handshake,
  LayoutDashboard,
  Package,
  Phone,
  PhoneOutgoing,
  Receipt,
  TrafficCone,
  TriangleAlert,
  LifeBuoy,
  Truck,
  UsersRound,
  Wallet,
  type LucideIcon,
} from 'lucide-react';

export type NavGroup = 'top' | 'loads' | 'tools' | 'records';
/** The parts of the menu, in order. */
export const NAV_GROUPS: { id: NavGroup; title: string | null }[] = [
  { id: 'top', title: null },
  { id: 'loads', title: 'Loads' },
  { id: 'tools', title: 'Calls and tools' },
  { id: 'records', title: 'Records' },
];

/** One item in the left menu. `planStep` points to the step in SIMPLE_PLAN.md that builds this page. */
export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  planStep: number;
  summary: string;
  /** Where it sits in the menu. */
  group: NavGroup;
}

export const NAV_ITEMS: NavItem[] = [
  {
    href: '/',
    label: 'Dashboard',
    icon: LayoutDashboard,
    group: 'top',
    planStep: 14,
    summary:
      "Today's work in one place: loads waiting for carrier OK, pickups due soon, loads with no update, missing PODs, unpaid invoices and expiring documents.",
  },
  {
    href: '/call-desk',
    label: 'Call Desk',
    icon: Phone,
    group: 'tools',
    planStep: 0,
    summary: 'Guided calls with carriers and brokers.',
  },
  {
    href: '/cold-call',
    label: 'Cold Call',
    icon: PhoneOutgoing,
    group: 'tools',
    planStep: 0,
    summary: 'A short script for calling a carrier for the first time.',
  },
  {
    href: '/loads/book',
    label: 'Book loads',
    icon: Handshake,
    group: 'loads',
    planStep: 7,
    summary: 'Loads you are looking at: route, time, rate, broker check and the call that ends in Book or Don’t book.',
  },
  {
    href: '/loads/move',
    label: 'Move loads',
    icon: Truck,
    group: 'loads',
    planStep: 7,
    summary: 'Booked loads: packet, rate confirmation, pickup, tracking, delivery and POD.',
  },
  {
    href: '/loads/paid',
    label: 'Get paid',
    icon: Wallet,
    group: 'loads',
    planStep: 7,
    summary: 'Delivered loads: invoice, papers, payment and closing.',
  },
  {
    href: '/loads',
    label: 'All loads',
    icon: Package,
    group: 'loads',
    planStep: 7,
    summary: 'Every load, also the finished ones and those not booked.',
  },
  {
    href: '/market',
    label: 'Market Check',
    icon: LineChart,
    group: 'tools',
    planStep: 0,
    summary: 'Rate per mile, trip costs and profit for an offer, next to the rates of loads you booked before on similar lanes.',
  },
  {
    href: '/traffic',
    label: 'Live Traffic & ETA',
    icon: TrafficCone,
    group: 'tools',
    planStep: 0,
    summary: 'From where the truck is now to the pickup: truck route, live traffic, closed roads, tolls and arrival time.',
  },
  {
    href: '/weather',
    label: 'Route Weather',
    icon: CloudSun,
    group: 'tools',
    planStep: 0,
    summary: 'Weather from Xweather and Tomorrow.io at each city of your chosen route, for the hour the truck is there.',
  },
  {
    href: '/carriers',
    label: 'Carriers',
    icon: Building2,
    group: 'records',
    planStep: 3,
    summary:
      'Carrier companies with MC/DOT numbers, COI, W-9 and voided check or NOA, plus a Ready / Not ready / Blocked status.',
  },
  {
    href: '/drivers-trucks',
    label: 'Drivers & Trucks',
    icon: UsersRound,
    group: 'records',
    planStep: 4,
    summary:
      'Drivers (CDL, endorsements, availability) and trucks (reefer, dry van, flatbed, power only, box truck) for each carrier.',
  },
  {
    href: '/brokers',
    label: 'Brokers',
    icon: Contact,
    group: 'records',
    planStep: 5,
    summary:
      'Broker contacts, payment terms and the carrier-packet status for each carrier.',
  },
  {
    href: '/problems',
    label: 'Problems',
    icon: TriangleAlert,
    group: 'records',
    planStep: 11,
    summary:
      'Lumper, detention, layover, TONU, breakdowns, theft, shortages and more, each with a step list and a sample broker message.',
  },
  {
    href: '/problems/solver',
    label: 'Problem solver',
    icon: LifeBuoy,
    group: 'records',
    planStep: 11,
    summary: 'Twenty step-by-step playbooks: what to do now, who to call, what to say, what proof to keep.',
  },
  {
    href: '/invoices',
    label: 'Invoices',
    icon: Receipt,
    group: 'records',
    planStep: 13,
    summary:
      'Invoices paid to the factoring company or the carrier, with POD/BOL checks, due dates and short-pay tracking.',
  },
];

export function getNavItem(href: string): NavItem {
  const item = NAV_ITEMS.find((n) => n.href === href);
  if (!item) throw new Error(`No menu item for ${href}`);
  return item;
}

export function isActivePath(pathname: string, href: string): boolean {
  if (href === '/') return pathname === '/';
  if (pathname === href) return true;
  // A page with its own menu item (e.g. /problems/solver) does not also light up its parent.
  if (NAV_ITEMS.some((i) => i.href !== href && i.href.startsWith(`${href}/`) && (pathname === i.href || pathname.startsWith(`${i.href}/`)))) return false;
  return pathname.startsWith(`${href}/`);
}
