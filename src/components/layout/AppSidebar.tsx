'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import { Menu, Truck, X } from 'lucide-react';
import { CARRIER_ITEM, RESEARCH_ITEMS, WORKFLOW_STEPS, isActivePath, type NavItem } from '@/lib/navigation';

/** Left menu on desktop; a top bar with a slide-down menu on small screens. */
export function AppSidebar() {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);

  const link = (item: NavItem, number?: number) => {
    const active = isActivePath(pathname, item.href);
    const Icon = item.icon;
    return (
      <Link
        key={item.href}
        href={item.href}
        onClick={() => setMobileOpen(false)}
        aria-current={active ? 'page' : undefined}
        className={`flex min-h-[40px] items-center gap-3 rounded-lg px-3 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-400 ${active ? 'bg-blue-600 text-white' : 'text-slate-300 hover:bg-slate-800 hover:text-white'}`}
      >
        {number === undefined ? <Icon className="h-5 w-5 shrink-0" aria-hidden="true" /> : <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold tabular-nums ${active ? 'bg-white text-blue-700' : 'bg-slate-700 text-white'}`}>{number}</span>}
        {item.label}
      </Link>
    );
  };

  const links = (
    <nav aria-label="Main menu" className="flex min-h-full flex-col gap-1 p-3">
      {link(CARRIER_ITEM)}
      <div role="group" aria-label="My workflow" className="mt-4 flex flex-col gap-0.5">
        <p className="mb-1 px-3 text-sm font-semibold text-white">My workflow</p>
        {WORKFLOW_STEPS.map((s, i) => link(s, i + 1))}
      </div>
      <div role="group" aria-label="Research tools" className="mt-6 flex flex-col gap-0.5 border-t border-slate-700 pt-4 lg:mt-auto">
        <p className="px-3 text-sm font-semibold text-white">Research tools</p>
        <p className="mb-1 px-3 text-xs text-slate-400">Open when you need them</p>
        {RESEARCH_ITEMS.map((item) => link(item))}
      </div>
    </nav>
  );

  const brand = (
    <Link
      href="/carriers"
      className="flex items-center gap-2 text-base font-semibold text-white"
    >
      <Truck className="h-5 w-5 text-blue-400" aria-hidden="true" />
      Dispatch Desk
    </Link>
  );

  return (
    <>
      {/* Desktop: fixed left menu */}
      <aside className="no-print sticky top-0 hidden h-screen w-60 shrink-0 flex-col border-r border-slate-800 bg-slate-900 lg:flex">
        <div className="flex h-14 items-center border-b border-slate-800 px-5">
          {brand}
        </div>
        <div className="flex-1 overflow-y-auto">{links}</div>
      </aside>

      {/* Phone / tablet: top bar */}
      <div className="no-print border-b border-slate-800 bg-slate-900 lg:hidden">
        <div className="flex h-14 items-center justify-between px-4">
          {brand}
          <button
            type="button"
            onClick={() => setMobileOpen((open) => !open)}
            aria-expanded={mobileOpen}
            aria-label={mobileOpen ? 'Close menu' : 'Open menu'}
            className="flex h-11 w-11 items-center justify-center rounded-lg text-slate-300 hover:bg-slate-800 hover:text-white focus-visible:outline-2 focus-visible:outline-blue-400"
          >
            {mobileOpen ? (
              <X className="h-5 w-5" aria-hidden="true" />
            ) : (
              <Menu className="h-5 w-5" aria-hidden="true" />
            )}
          </button>
        </div>
        {mobileOpen && (
          <div className="border-t border-slate-800">{links}</div>
        )}
      </div>
    </>
  );
}
