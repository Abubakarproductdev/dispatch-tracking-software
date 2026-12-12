'use client';

import React, { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import {
  Building2,
  Calculator,
  ClipboardList,
  Package,
  Info,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { LoadDraft, TruckProfile } from '@/types/load';
import type { Carrier } from '@/types/carrier';
import type { Truck } from '@/types/fleet';
import type { LoadRecord } from '@/types/loadRecord';
import { fetchRecord, fetchRecords, saveCallToLoads } from '@/lib/api';
import { toTruckProfile, withTruckDefaults } from '@/lib/fleet';
import {
  DEFAULT_TRUCK_PROFILES,
  createEmptyLoadDraft,
} from '@/lib/defaults';
import { calculateLoadRate } from '@/lib/calculations';
import { checkTruckCompatibility } from '@/lib/compatibility';
import { evaluateBookingStatus } from '@/lib/bookingStatus';
import { buildLoadCsvExport, buildLoadJsonExport, downloadTextFile } from '@/lib/export';
import {
  clearAllLocalData,
  deleteSavedLoad,
  loadCurrentDraft,
  loadDispatcherName,
  loadSavedLoads,
  loadThemePreference,
  loadTruckProfiles,
  saveCurrentDraft,
  saveDispatcherName,
  saveLoadToSavedList,
  saveThemePreference,
  saveTruckProfiles,
} from '@/lib/storage';
import { zoneForState } from '@/lib/calls/brokerFields';
import { withCarrierDefaults } from '@/lib/carrierReadiness';
import { BrokerCall } from './calls/BrokerCall';
import { RouteMapPanel } from './route/RouteMapPanel';
import { HeaderBar } from './HeaderBar';
import { TruckSelectorStrip } from './TruckSelectorStrip';
import { SectionBrokerLoad } from './sections/SectionBrokerLoad';
import { SectionFreightStops } from './sections/SectionFreightStops';
import { SectionRequirements } from './sections/SectionRequirements';
import { SectionRateAndBooking } from './sections/SectionRateAndBooking';
import { CallCompanionPanel } from './CallCompanionPanel';
import { TruckProfilesModal } from './modals/TruckProfilesModal';
import { SavedLoadsModal } from './modals/SavedLoadsModal';
import { PrintableLoadSheet } from './PrintableLoadSheet';

const TABS = [
  { id: 0, label: '1. Broker & Load', icon: Building2 },
  { id: 1, label: '2. Freight & Stops', icon: Package },
  { id: 2, label: '3. Requirements & Extra Charges', icon: ClipboardList },
  { id: 3, label: '4. Rate Calculator & Booking Check', icon: Calculator },
];

type View = 'script' | 'details' | 'route';
const VIEWS: { id: View; label: string }[] = [
  { id: 'script', label: 'Call script' },
  { id: 'route', label: 'Route map' },
  { id: 'details', label: 'All details' },
];

const emptySubscribe = () => () => {};

/**
 * Switching trucks: copy the truck's equipment/location/rate targets into the draft,
 * but only overwrite equipment and location if the dispatcher had not changed them.
 */
function applyTruckToDraft(
  prev: LoadDraft,
  prevTruck: TruckProfile | undefined,
  nextTruck: TruckProfile
): LoadDraft {
  const shouldSyncLoadEquip =
    !prevTruck || prev.loadBasics.equipmentRequired === prevTruck.equipment;

  const shouldSyncLocation =
    !prev.miles.currentTruckLocation.trim() ||
    (prevTruck && prev.miles.currentTruckLocation === prevTruck.baseLocation);

  return {
    ...prev,
    selectedTruckId: nextTruck.id,
    loadBasics: shouldSyncLoadEquip
      ? {
          ...prev.loadBasics,
          equipmentRequired: nextTruck.equipment,
          requiredLengthFeet: nextTruck.lengthFeet,
        }
      : prev.loadBasics,
    miles: shouldSyncLocation
      ? {
          ...prev.miles,
          currentTruckLocation: nextTruck.baseLocation,
        }
      : prev.miles,
    rate: {
      ...prev.rate,
      carrierMinTargetPerTotalMile: nextTruck.minTargetPerTotalMile,
      operatingCostPerMile: nextTruck.operatingCostPerMile,
    },
  };
}

export function LoadCallDeskApp() {
  const isClient = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );

  if (!isClient) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-100 text-sm font-semibold text-slate-500">
        Loading LoadCall Desk...
      </div>
    );
  }

  return <LoadCallDeskClient />;
}

function LoadCallDeskClient() {
  const [theme, setTheme] = useState<'light' | 'dark'>(() =>
    loadThemePreference()
  );
  const [trucks, setTrucks] = useState<TruckProfile[]>(() =>
    loadTruckProfiles()
  );
  const [draft, setDraft] = useState<LoadDraft>(() => {
    const loadedTrucks = loadTruckProfiles();
    const loadedDraft = loadCurrentDraft(loadedTrucks);
    const dispName = loadDispatcherName();
    return loadedDraft.dispatcherName
      ? loadedDraft
      : { ...loadedDraft, dispatcherName: dispName };
  });
  const [savedLoads, setSavedLoads] = useState<LoadDraft[]>(() =>
    loadSavedLoads()
  );
  const [activeTab, setActiveTab] = useState<number>(0);
  const [view, setView] = useState<View>('script');
  const [routeOpened, setRouteOpened] = useState(false);
  const [fromLoad, setFromLoad] = useState<string | null>(null);
  /** Which saved carrier each truck belongs to (for the MC number in the script). */
  const [carrierByTruck, setCarrierByTruck] = useState<Record<string, Carrier>>({});
  const [truckModalOpen, setTruckModalOpen] = useState(false);
  const [savedModalOpen, setSavedModalOpen] = useState(false);
  const [toastMessage, setToastMessage] = useState<string>('');
  // true when the trucks come from the Drivers & Trucks page instead of this browser
  const [trucksFromDispatchDesk, setTrucksFromDispatchDesk] = useState(false);
  const router = useRouter();

  // Use the trucks saved on the Drivers & Trucks page, if there are any.
  // Out-of-service trucks are left out so they cannot be picked for a load.
  useEffect(() => {
    let cancelled = false;
    Promise.all([fetchRecords<Truck>('trucks'), fetchRecords<Carrier>('carriers')])
      .then(([savedTrucks, carriers]) => {
        if (cancelled) return;
        const carrierNames = new Map(carriers.map((c) => [c.id, c.companyName]));
        const profiles = savedTrucks
          .map((t) => ({ ...withTruckDefaults(t), id: t.id }))
          .filter((t) => t.status !== 'out_of_service')
          // The place the carrier gave on the last call is newer than the home base.
          .map((t) => ({ ...t, baseLocation: t.availability?.location || t.baseLocation }))
          .map((t) => toTruckProfile(t, (t.carrierId && carrierNames.get(t.carrierId)) || 'No carrier set'));
        if (profiles.length === 0) return;
        setTrucks(profiles);
        setTrucksFromDispatchDesk(true);
        setCarrierByTruck(
          Object.fromEntries(
            savedTrucks.flatMap((t) => {
              const c = carriers.find((x) => x.id === t.carrierId);
              return c ? [[t.id, { ...withCarrierDefaults(c), id: c.id } as Carrier]] : [];
            })
          )
        );
        setDraft((prev) => {
          if (profiles.some((p) => p.id === prev.selectedTruckId)) return prev;
          // Replaces what the example truck filled in, never what the dispatcher typed.
          const example = loadTruckProfiles().find((t) => t.id === prev.selectedTruckId);
          return { ...applyTruckToDraft(prev, example, profiles[0]), selectedCarrierFilter: 'all' };
        });
      })
      .catch(() => {
        // Server not reachable: keep using this browser's truck profiles.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Opened from a load ("Fix it on the Call Desk"): show that load's call again.
  useEffect(() => {
    const loadId = new URLSearchParams(window.location.search).get('load');
    if (!loadId) return;
    let cancelled = false;
    fetchRecord<LoadRecord>('loads', loadId).then(
      (load) => {
        if (cancelled) return;
        setDraft({ ...load.call, id: load.callDeskDraftId, createdAt: load.createdAt, updatedAt: load.updatedAt, selectedCarrierFilter: 'all' });
        setView('details');
        setFromLoad(load.id);
      },
      () => !cancelled && setToastMessage('That load could not be opened. Your last call is shown instead.')
    );
    return () => {
      cancelled = true;
    };
  }, []);

  const openTruckProfiles = () => {
    if (trucksFromDispatchDesk) {
      router.push('/drivers-trucks');
    } else {
      setTruckModalOpen(true);
    }
  };

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? '' : prev));
    }, 3000);
  };

  // Apply dark mode class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    saveThemePreference(theme);
  }, [theme]);

  // Auto-save current draft after changes
  useEffect(() => {
    saveCurrentDraft(draft);
  }, [draft]);

  const updateDraft = (updater: (prev: LoadDraft) => LoadDraft) => {
    setDraft((prev) => {
      const next = updater(prev);
      return {
        ...next,
        updatedAt: new Date().toISOString(),
      };
    });
  };

  const activeTruck = useMemo(
    () => trucks.find((t) => t.id === draft.selectedTruckId) ?? trucks[0] ?? null,
    [trucks, draft.selectedTruckId]
  );

  const calc = useMemo(
    () =>
      calculateLoadRate({
        deadheadToPickup: draft.miles.deadheadToPickup,
        loadedMiles: draft.miles.loadedMiles,
        emptyAfterDelivery: draft.miles.emptyAfterDelivery,
        extraRepositionMiles: draft.miles.extraRepositionMiles,
        mileageConfirmed: draft.miles.mileageConfirmed,
        brokerBaseRate: draft.rate.brokerBaseRate,
        confirmedAdditionalCarrierPay: draft.rate.confirmedAdditionalCarrierPay,
        lumperReimbursement: draft.rate.lumperReimbursement,
        carrierMinTargetPerTotalMile: draft.rate.carrierMinTargetPerTotalMile,
        operatingCostPerMile: draft.rate.operatingCostPerMile,
        fixedTripExpenses: draft.rate.fixedTripExpenses,
        desiredMarginPercent: draft.rate.desiredMarginPercent,
        negotiationBufferPercent: draft.rate.negotiationBufferPercent,
        marketLowPerLoadedMile: draft.rate.marketLowPerLoadedMile,
        marketAvgPerLoadedMile: draft.rate.marketAvgPerLoadedMile,
        marketHighPerLoadedMile: draft.rate.marketHighPerLoadedMile,
        marketSource: draft.rate.marketSource,
        marketCheckedAt: draft.rate.marketCheckedAt,
      }),
    [draft.miles, draft.rate]
  );

  const compatibilityIssues = useMemo(
    () => checkTruckCompatibility(draft, activeTruck),
    [draft, activeTruck]
  );

  const bookingEval = useMemo(() => evaluateBookingStatus(draft), [draft]);

  const handleCarrierFilterChange = (carrier: string) => {
    const matching =
      carrier === 'all'
        ? trucks
        : trucks.filter((t) => t.carrierName === carrier);
    const nextTruck = matching[0] ?? activeTruck;
    updateDraft((prev) => ({
      ...prev,
      selectedCarrierFilter: carrier,
    }));
    if (nextTruck && nextTruck.id !== draft.selectedTruckId) {
      handleSelectTruck(nextTruck.id);
    }
  };

  const handleSelectTruck = (truckId: string) => {
    const nextTruck = trucks.find((t) => t.id === truckId);
    if (!nextTruck) return;

    updateDraft((prev) => {
      const prevTruck = trucks.find((t) => t.id === prev.selectedTruckId);
      return applyTruckToDraft(prev, prevTruck, nextTruck);
    });
  };

  const handleNewLoad = () => {
    const fresh = createEmptyLoadDraft(activeTruck, draft.dispatcherName);
    setDraft(fresh);
    setFromLoad(null);
    setActiveTab(0);
    showToast('Started a fresh load draft.');
  };

  const handleSaveDraftToList = () => {
    const nextList = saveLoadToSavedList(draft);
    setSavedLoads(nextList);
    showToast('Load saved to Saved Loads on this browser.');
  };

  const [savingToLoads, setSavingToLoads] = useState(false);

  /** Creates (or updates) a load on the Loads page with everything typed on this call. */
  const handleSaveToLoads = async () => {
    setSavingToLoads(true);
    try {
      const result = await saveCallToLoads(draft);
      const brokerText = result.broker
        ? result.broker.created
          ? ` New broker "${result.broker.name}" added to Brokers.`
          : ` Linked to broker "${result.broker.name}".`
        : ' No broker name entered yet.';
      const carrierText = result.carrierName ? ` Carrier: ${result.carrierName}.` : ' Carrier not linked (pick a saved truck).';
      showToast(
        `${result.updatedExisting ? 'Load updated on the Loads page.' : 'Load saved to the Loads page.'}${brokerText}${carrierText}`
      );
    } catch (error) {
      showToast(`Could not save to Loads: ${error instanceof Error ? error.message : 'unknown error'}. Your call is still here.`);
    } finally {
      setSavingToLoads(false);
    }
  };

  const handleSaveTruckProfiles = (nextProfiles: TruckProfile[]) => {
    setTrucks(nextProfiles);
    saveTruckProfiles(nextProfiles);
    showToast('Truck profiles saved.');
  };

  const handleDeleteSavedLoad = (loadId: string) => {
    const next = deleteSavedLoad(loadId);
    setSavedLoads(next);
    showToast('Saved load deleted.');
  };

  const handleClearAllData = () => {
    clearAllLocalData();
    setTrucks(DEFAULT_TRUCK_PROFILES);
    setSavedLoads([]);
    setDraft(createEmptyLoadDraft(DEFAULT_TRUCK_PROFILES[0]));
    setActiveTab(0);
    showToast('All local browser data cleared.');
  };

  const handleExportCsv = () => {
    const csv = buildLoadCsvExport(draft, calc, activeTruck);
    const idSlug = draft.broker.loadId.trim() || draft.id;
    downloadTextFile(csv, `load-${idSlug}.csv`, 'text/csv;charset=utf-8;');
    showToast('Exported CSV load summary.');
  };

  const handleExportJson = () => {
    const json = buildLoadJsonExport(draft, calc, activeTruck);
    const idSlug = draft.broker.loadId.trim() || draft.id;
    downloadTextFile(json, `load-${idSlug}.json`, 'application/json');
    showToast('Exported JSON load data.');
  };

  const handlePrintSheet = () => {
    window.print();
  };

  return (
    <div className="flex min-h-screen flex-col bg-slate-100 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      {view !== 'details' && (
        <div className="no-print px-4 pt-6 sm:px-6">
          <div className="mx-auto flex w-full max-w-[1392px] flex-wrap items-end justify-between gap-3">
            <div>
              <Link href="/call-desk" className="text-sm font-medium text-blue-700 hover:underline dark:text-blue-300">Call Desk</Link>
              <h1 className="mt-1 text-2xl font-semibold">Calling brokers</h1>
            </div>
            <button type="button" onClick={handleNewLoad} className="min-h-[40px] rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:hover:bg-slate-800">
              New broker call
            </button>
          </div>
        </div>
      )}
      {view === 'details' && <HeaderBar
        dispatcherName={draft.dispatcherName}
        onDispatcherNameChange={(name) => {
          saveDispatcherName(name);
          updateDraft((prev) => ({ ...prev, dispatcherName: name }));
        }}
        onNewLoad={handleNewLoad}
        onSaveDraftToList={handleSaveDraftToList}
        onSaveToLoads={handleSaveToLoads}
        savingToLoads={savingToLoads}
        savedLoadsCount={savedLoads.length}
        onOpenSavedLoads={() => setSavedModalOpen(true)}
        onOpenTruckProfiles={openTruckProfiles}
        onExportCsv={handleExportCsv}
        onExportJson={handleExportJson}
        onPrintSheet={handlePrintSheet}
        theme={theme}
        onToggleTheme={() =>
          setTheme((prev) => (prev === 'light' ? 'dark' : 'light'))
        }
        lastSavedAt={draft.updatedAt}
      />}

      <TruckSelectorStrip
        trucks={trucks}
        selectedCarrierFilter={draft.selectedCarrierFilter}
        selectedTruckId={draft.selectedTruckId}
        onCarrierFilterChange={handleCarrierFilterChange}
        onTruckChange={handleSelectTruck}
        onOpenTruckProfiles={openTruckProfiles}
        // The script shows these next to the question instead.
        compatibilityIssues={view === 'details' ? compatibilityIssues : null}
      />

      {toastMessage && (
        <div
          role="status"
          className="no-print fixed bottom-4 right-4 z-50 rounded-lg bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white shadow-lg dark:bg-blue-600"
        >
          {toastMessage}
        </div>
      )}

      {/* Main Content */}
      <main className="no-print mx-auto w-full max-w-[1440px] flex-1 px-4 py-4 sm:px-6">
        {fromLoad && (
          <p className="mb-4 rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-sm dark:border-blue-900 dark:bg-blue-950/40">
            You are changing a saved load. Press “Save to Loads” when done, then{' '}
            <Link href={`/loads/${fromLoad}`} className="font-semibold text-blue-700 hover:underline dark:text-blue-300">go back to the load</Link>.
          </p>
        )}
        <nav aria-label="Broker call views" className="mb-5 flex flex-wrap gap-1 border-b border-slate-300 dark:border-slate-800">
          {VIEWS.map((v) => (
            <button
              key={v.id}
              type="button"
              aria-current={view === v.id ? 'page' : undefined}
              onClick={() => {
                setView(v.id);
                if (v.id === 'route') setRouteOpened(true);
              }}
              className={`-mb-px min-h-[44px] border-b-2 px-4 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-blue-500 ${
                view === v.id
                  ? 'border-blue-600 text-blue-700 dark:text-blue-300'
                  : 'border-transparent text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
              }`}
            >
              {v.label}
            </button>
          ))}
        </nav>

        {/* Stays in place once opened, so results are not lost when switching views. */}
        {routeOpened && (
          <div hidden={view !== 'route'}>
          <RouteMapPanel
            key={`${draft.id}-${activeTruck?.id}`}
            stops={draft.stops}
            onStopChange={(id, patch) => updateDraft((prev) => ({ ...prev, stops: prev.stops.map((s) => (s.id === id ? { ...s, ...patch, ...(patch.state && zoneForState(patch.state) ? { timeZone: zoneForState(patch.state)! } : {}) } : s)) }))}
            truckId={trucksFromDispatchDesk ? (activeTruck?.id ?? null) : null}
            truckLabel={activeTruck?.truckLabel ?? ''}
            truckLocation={draft.miles.currentTruckLocation}
            freightLbs={draft.freight.totalWeightLbs}
            typedMiles={draft.miles.loadedMiles}
            hazmat={draft.loadBasics.hazmat === 'yes'}
            onMiles={({ loaded, deadhead }) =>
              updateDraft((prev) => ({
                ...prev,
                miles: { ...prev.miles, loadedMiles: loaded, deadheadToPickup: deadhead ?? prev.miles.deadheadToPickup, mileageSource: 'Route map', mileageCheckedAt: new Date().toLocaleString([], { dateStyle: 'short', timeStyle: 'short' }) },
              }))
            }
          />
          </div>
        )}

        {view === 'script' && (
          <BrokerCall
            key={draft.id}
            draft={draft}
            onUpdateDraft={updateDraft}
            onOpenDraft={setDraft}
            calc={calc}
            truck={activeTruck}
            carrier={(activeTruck && carrierByTruck[activeTruck.id]) || null}
            truckIsSaved={trucksFromDispatchDesk}
            issues={compatibilityIssues}
            onNewCall={handleNewLoad}
          />
        )}

        {view === 'details' && (
        <>
        {/* 4 Section Tabs */}
        <nav
          aria-label="Load Call Sections"
          className="mb-4 grid grid-cols-2 gap-2 lg:grid-cols-4"
        >
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`flex min-h-[44px] items-center justify-center gap-2 rounded-xl border px-3 py-2 text-xs font-bold transition-all sm:text-sm ${
                  active
                    ? 'border-blue-600 bg-blue-600 text-white shadow-sm'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="truncate">{tab.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
          {/* Active Section Work Area */}
          <div className="xl:col-span-8">
            {activeTab === 0 && (
              <SectionBrokerLoad draft={draft} onUpdateDraft={updateDraft} />
            )}
            {activeTab === 1 && (
              <SectionFreightStops
                draft={draft}
                calc={calc}
                onUpdateDraft={updateDraft}
              />
            )}
            {activeTab === 2 && (
              <SectionRequirements
                draft={draft}
                activeTruck={activeTruck}
                onUpdateDraft={updateDraft}
              />
            )}
            {activeTab === 3 && (
              <SectionRateAndBooking
                draft={draft}
                calc={calc}
                bookingEval={bookingEval}
                activeTruck={activeTruck}
                onUpdateDraft={updateDraft}
              />
            )}

            {/* Quick Prev / Next Section Navigation */}
            <div className="mt-4 flex items-center justify-between">
              <button
                type="button"
                disabled={activeTab === 0}
                onClick={() => setActiveTab((t) => Math.max(0, t - 1))}
                className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
              >
                ← Previous Section
              </button>
              <button
                type="button"
                disabled={activeTab === TABS.length - 1}
                onClick={() =>
                  setActiveTab((t) => Math.min(TABS.length - 1, t + 1))
                }
                className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-40"
              >
                Next Section →
              </button>
            </div>
          </div>

          {/* Persistent Live Call Script & Snapshot Companion */}
          <div className="xl:col-span-4">
            <div className="xl:sticky xl:top-20">
              <CallCompanionPanel
                draft={draft}
                calc={calc}
                bookingEval={bookingEval}
                activeTruck={activeTruck}
                onUpdateNotes={(notes) =>
                  updateDraft((prev) => ({ ...prev, callNotes: notes }))
                }
                onJumpToSection={setActiveTab}
              />
            </div>
          </div>
        </div>
        </>
        )}
      </main>

      {/* Local Storage Privacy Footer */}
      <footer className="no-print border-t border-slate-200 bg-white px-4 py-3 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-center gap-2">
          <Info className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
          <span>
            <strong>
              Data is saved in this browser on this device. It is not backed up to an online account.
            </strong>{' '}
            Do not store bank details, passwords, MC portal credentials, or sensitive documents.
          </span>
        </div>
      </footer>

      {/* Modals */}
      <TruckProfilesModal
        open={truckModalOpen}
        profiles={trucks}
        activeTruckId={draft.selectedTruckId}
        onClose={() => setTruckModalOpen(false)}
        onSaveProfiles={handleSaveTruckProfiles}
        onSelectTruck={handleSelectTruck}
      />

      <SavedLoadsModal
        open={savedModalOpen}
        savedLoads={savedLoads}
        currentLoadId={draft.id}
        onClose={() => setSavedModalOpen(false)}
        onSaveCurrentToList={handleSaveDraftToList}
        onLoadDraft={(loaded) => {
          setDraft(loaded);
          showToast('Loaded saved draft.');
        }}
        onDeleteSavedLoad={handleDeleteSavedLoad}
        onClearAllData={handleClearAllData}
      />

      {/* Print-only clean load sheet */}
      <PrintableLoadSheet
        draft={draft}
        calc={calc}
        bookingEval={bookingEval}
        activeTruck={activeTruck}
      />
    </div>
  );
}
