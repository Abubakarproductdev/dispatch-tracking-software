'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  Download,
  FilePlus2,
  FolderOpen,
  Moon,
  Printer,
  Sun,
  Truck,
  ChevronDown,
  Save,
  ListPlus,
} from 'lucide-react';

interface HeaderBarProps {
  dispatcherName: string;
  onDispatcherNameChange: (name: string) => void;
  onNewLoad: () => void;
  onSaveDraftToList: () => void;
  onSaveToLoads: () => void;
  savingToLoads: boolean;
  savedLoadsCount: number;
  onOpenSavedLoads: () => void;
  onOpenTruckProfiles: () => void;
  onExportCsv: () => void;
  onExportJson: () => void;
  onPrintSheet: () => void;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  lastSavedAt: string;
}

export function HeaderBar({
  dispatcherName,
  onDispatcherNameChange,
  onNewLoad,
  onSaveDraftToList,
  onSaveToLoads,
  savingToLoads,
  savedLoadsCount,
  onOpenSavedLoads,
  onOpenTruckProfiles,
  onExportCsv,
  onExportJson,
  onPrintSheet,
  theme,
  onToggleTheme,
  lastSavedAt,
}: HeaderBarProps) {
  const [clockText, setClockText] = useState<string>('');
  const [exportOpen, setExportOpen] = useState(false);
  const exportRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const update = () => {
      setClockText(
        new Date().toLocaleString('en-US', {
          month: 'short',
          day: 'numeric',
          hour: 'numeric',
          minute: '2-digit',
        })
      );
    };
    update();
    const id = setInterval(update, 30000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (exportRef.current && !exportRef.current.contains(e.target as Node)) {
        setExportOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const savedLabel = lastSavedAt
    ? `Auto-saved ${new Date(lastSavedAt).toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
      })}`
    : 'Auto-save ready';

  return (
    <header className="no-print sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-sm dark:border-slate-800 dark:bg-slate-900/95">
      <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-600 text-white shadow-xs">
            <Truck className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-base font-bold tracking-tight text-slate-900 sm:text-lg dark:text-white">
                LoadCall Desk
              </h1>
              <span className="hidden rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600 sm:inline-block dark:bg-slate-800 dark:text-slate-300">
                Front-End Only
              </span>
            </div>
            <div className="flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
              {clockText && <span>{clockText}</span>}
              {clockText && <span>•</span>}
              <span>{savedLabel}</span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="hidden items-center gap-1.5 lg:flex">
            <label
              htmlFor="dispatcher-name-input"
              className="text-xs font-medium text-slate-500 dark:text-slate-400"
            >
              Dispatcher:
            </label>
            <input
              id="dispatcher-name-input"
              type="text"
              value={dispatcherName}
              onChange={(e) => onDispatcherNameChange(e.target.value)}
              placeholder="Your name"
              className="w-32 rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>

          <button
            type="button"
            onClick={onNewLoad}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            <FilePlus2 className="h-3.5 w-3.5" />
            <span>New Load</span>
          </button>

          <button
            type="button"
            onClick={onSaveDraftToList}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-100 dark:border-blue-800 dark:bg-blue-950/60 dark:text-blue-300 dark:hover:bg-blue-900/60"
          >
            <Save className="h-3.5 w-3.5" />
            <span>Save Load</span>
          </button>

          <button
            type="button"
            onClick={onSaveToLoads}
            disabled={savingToLoads}
            title="Create a load on the Loads page with everything typed on this call"
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-800 disabled:cursor-wait disabled:opacity-60"
          >
            <ListPlus className="h-3.5 w-3.5" />
            <span>{savingToLoads ? 'Saving…' : 'Save to Loads'}</span>
          </button>

          <button
            type="button"
            onClick={onOpenSavedLoads}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            <FolderOpen className="h-3.5 w-3.5" />
            <span>Saved Loads</span>
            <span className="rounded-full bg-slate-200 px-1.5 py-0.2 text-[10px] font-bold text-slate-700 dark:bg-slate-700 dark:text-slate-200">
              {savedLoadsCount}
            </span>
          </button>

          <button
            type="button"
            onClick={onOpenTruckProfiles}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            <Truck className="h-3.5 w-3.5" />
            <span>Truck Profiles</span>
          </button>

          <div className="relative" ref={exportRef}>
            <button
              type="button"
              onClick={() => setExportOpen((p) => !p)}
              aria-expanded={exportOpen}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export</span>
              <ChevronDown className="h-3.5 w-3.5" />
            </button>
            {exportOpen && (
              <div className="absolute right-0 mt-1.5 w-48 rounded-lg border border-slate-200 bg-white py-1 shadow-lg dark:border-slate-700 dark:bg-slate-900">
                <button
                  type="button"
                  onClick={() => {
                    onPrintSheet();
                    setExportOpen(false);
                  }}
                  className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <Printer className="h-3.5 w-3.5" />
                  Print Clean Load Sheet
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onExportCsv();
                    setExportOpen(false);
                  }}
                  className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <Download className="h-3.5 w-3.5" />
                  Export Summary (CSV)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onExportJson();
                    setExportOpen(false);
                  }}
                  className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <Download className="h-3.5 w-3.5" />
                  Export Full Data (JSON)
                </button>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={`Switch to ${theme === 'light' ? 'dark' : 'light'} mode`}
            className="inline-flex min-h-[36px] w-9 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            {theme === 'light' ? (
              <Moon className="h-4 w-4" />
            ) : (
              <Sun className="h-4 w-4" />
            )}
          </button>
        </div>
      </div>
    </header>
  );
}
