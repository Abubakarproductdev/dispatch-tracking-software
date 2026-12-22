'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import { Menu, Truck, X } from 'lucide-react';
import { NAV_GROUPS, NAV_ITEMS, isActivePath } from '@/lib/navigation';

/** Left menu on desktop; a top bar with a slide-down menu on small screens. */
export function AppSidebar() {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);

  const links = (
    <nav aria-label="Main menu" className="flex flex-col gap-1 p-3">
      {NAV_GROUPS.map((group) => (
        <div key={group.id} role="group" aria-label={group.title ?? 'Start'} className="flex flex-col gap-0.5">
          {group.title && <p className="mt-3 px-3 text-xs font-medium text-slate-400">{group.title}</p>}
          {NAV_ITEMS.filter((item) => item.group === group.id).map((item) => {
            const active = isActivePath(pathname, item.href);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                aria-current={active ? 'page' : undefined}
                className={`flex items-center gap-3 rounded-lg px-3 text-sm py-2 ${item.group === 'records' ? 'font-normal' : 'font-medium'} transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-400 ${
                  active
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                {item.label}
              </Link>
            );
          })}
        </div>
      ))}
    </nav>
  );

  const brand = (
    <Link
      href="/"
      className="flex items-center gap-2 text-base font-semibold text-white"
    >
      <Truck className="h-5 w-5 text-blue-400" aria-hidden="true" />
      Dispatch Desk
    </Link>
  );

  return (
    <>
      {/* Desktop: fixed left menu */}
      <aside className="no-print sticky top-0 hidden h-screen w-56 shrink-0 flex-col border-r border-slate-800 bg-slate-900 lg:flex">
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
