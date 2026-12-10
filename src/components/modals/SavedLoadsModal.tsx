'use client';

import React, { useState } from 'react';
import { FolderOpen, Info, Save, Trash2, X } from 'lucide-react';
import type { LoadDraft } from '@/types/load';
import { formatCurrency } from '@/lib/calculations';
import { EQUIPMENT_LABELS } from '@/lib/defaults';

interface SavedLoadsModalProps {
  open: boolean;
  savedLoads: LoadDraft[];
  currentLoadId: string;
  onClose: () => void;
  onSaveCurrentToList: () => void;
  onLoadDraft: (draft: LoadDraft) => void;
  onDeleteSavedLoad: (loadId: string) => void;
  onClearAllData: () => void;
}

export function SavedLoadsModal({
  open,
  savedLoads,
  currentLoadId,
  onClose,
  onSaveCurrentToList,
  onLoadDraft,
  onDeleteSavedLoad,
  onClearAllData,
}: SavedLoadsModalProps) {
  const [confirmClear, setConfirmClear] = useState(false);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Saved Loads and Local Storage"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
    >
      <div className="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <FolderOpen className="h-5 w-5 text-blue-600" />
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Saved Loads &amp; Local Data
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Manage saved load drafts and call notes on this device.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          <div className="mb-4 rounded-xl border border-blue-200 bg-blue-50/70 p-3 text-xs text-blue-950 dark:border-blue-900/60 dark:bg-blue-950/30 dark:text-blue-200">
            <div className="flex items-start gap-2">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" />
              <div className="space-y-1">
                <p className="font-bold">
                  Data is saved in this browser on this device. It is not backed up to an online account.
                </p>
                <p className="opacity-85">
                  Do not store bank account numbers, passwords, full insurance documents, W-9 attachments, or private carrier portal credentials.
                </p>
              </div>
            </div>
          </div>

          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={onSaveCurrentToList}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700"
            >
              <Save className="h-3.5 w-3.5" />
              Save Current Draft to List
            </button>

            {!confirmClear ? (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-100 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Clear all local data
              </button>
            ) : (
              <div className="flex items-center gap-2 rounded-lg border border-red-300 bg-red-50 px-3 py-1.5 dark:border-red-800 dark:bg-red-950/60">
                <span className="text-xs font-semibold text-red-800 dark:text-red-200">
                  Erase all drafts &amp; custom trucks?
                </span>
                <button
                  type="button"
                  onClick={() => {
                    onClearAllData();
                    setConfirmClear(false);
                    onClose();
                  }}
                  className="rounded-md bg-red-600 px-2.5 py-1 text-xs font-bold text-white hover:bg-red-700"
                >
                  Yes, clear all
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  Cancel
                </button>
              </div>
            )}
          </div>

          {savedLoads.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 py-10 text-center text-xs text-slate-500 dark:border-slate-700 dark:text-slate-400">
              No saved loads yet. Click &ldquo;Save Load&rdquo; in the top bar or &ldquo;Save Current Draft to List&rdquo; above to keep a snapshot.
            </div>
          ) : (
            <div className="space-y-2.5">
              {savedLoads.map((item) => {
                const origin = item.stops.find((s) => s.type === 'pickup');
                const dest = [...item.stops]
                  .reverse()
                  .find((s) => s.type === 'delivery');
                const lane = `${
                  origin?.city ? `${origin.city}, ${origin.state}` : 'Origin ?'
                } → ${dest?.city ? `${dest.city}, ${dest.state}` : 'Dest ?'}`;
                const isCurrent = item.id === currentLoadId;

                return (
                  <div
                    key={item.id}
                    className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3.5 ${
                      isCurrent
                        ? 'border-blue-400 bg-blue-50/40 dark:border-blue-700 dark:bg-blue-950/25'
                        : 'border-slate-200 bg-slate-50/60 dark:border-slate-800 dark:bg-slate-950/40'
                    }`}
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-slate-900 dark:text-white">
                          {item.broker.companyName || 'Unnamed Broker'}
                        </span>
                        {item.broker.loadId && (
                          <span className="rounded-md bg-slate-200 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                            #{item.broker.loadId}
                          </span>
                        )}
                        {item.bookingChecklist.manuallyMarkedBooked && (
                          <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                            Manually Booked
                          </span>
                        )}
                        {isCurrent && (
                          <span className="rounded-full bg-blue-600 px-2 py-0.5 text-[10px] font-bold text-white">
                            Open
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-slate-600 dark:text-slate-300">
                        {lane} • {EQUIPMENT_LABELS[item.loadBasics.equipmentRequired]} •{' '}
                        {item.rate.brokerBaseRate !== null
                          ? formatCurrency(item.rate.brokerBaseRate)
                          : 'No rate'}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        Updated: {new Date(item.updatedAt).toLocaleString()}
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          onLoadDraft(item);
                          onClose();
                        }}
                        className="rounded-lg border border-blue-200 bg-white px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-50 dark:border-blue-800 dark:bg-slate-900 dark:text-blue-300"
                      >
                        Load Draft
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteSavedLoad(item.id)}
                        aria-label="Delete saved load"
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
