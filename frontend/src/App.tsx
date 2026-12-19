import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Building2,
  CheckCircle2,
  Flame,
  Package,
  Truck,
  X,
} from 'lucide-react';
import {
  type Bundle,
  type RerouteSuggestion,
  type SystemState,
  claimBundle,
  deliverBundle,
  fetchState,
  resetDemo,
  updateShelterDemand,
} from './api/client';
import { ActiveRunsPanel } from './components/ActiveRunsPanel';
import { ActivityFeed } from './components/ActivityFeed';
import { Header, type UserRole } from './components/Header';
import { HubPanel } from './components/HubPanel';
import { ReliefMap } from './components/ReliefMap';
import { RerouteModal } from './components/RerouteModal';
import { ShelterPanel } from './components/ShelterPanel';
import { RaceSimulatorDrawer } from './easterEggs/RaceSimulatorDrawer';
import { SnowfallCanvas, type SnowLevel, type WindMode } from './easterEggs/SnowfallCanvas';
import { SnowmenCompanions } from './easterEggs/SnowmenCompanions';

interface ToastNotice {
  id: number;
  tone: 'success' | 'error' | 'info';
  message: string;
}

interface RerouteState {
  bundle: Bundle;
  errorMessage: string;
  suggestions: RerouteSuggestion[];
}

function SnowRidgeFooter({
  windMode,
  lanternActive,
  onCycleWind,
  onToggleLantern,
}: {
  windMode: WindMode;
  lanternActive: boolean;
  onCycleWind: () => void;
  onToggleLantern: () => void;
}) {
  return (
    <footer className="snow-footer">
      <div className="snow-ridge-stage">
        <SnowmenCompanions
          windMode={windMode}
          lanternActive={lanternActive}
          onCycleWind={onCycleWind}
          onToggleLantern={onToggleLantern}
        />
        <svg
          viewBox="0 0 1440 80"
          preserveAspectRatio="none"
          className="snow-footer-svg"
          aria-hidden="true"
        >
          <path
            d="M0 48 C180 18, 360 68, 560 40 C760 12, 960 62, 1180 34 C1300 19, 1380 30, 1440 42 L1440 80 L0 80 Z"
            fill="var(--snow-fill-back)"
          />
          <path
            d="M0 58 C220 34, 420 74, 660 48 C900 22, 1120 68, 1320 46 C1380 39, 1416 44, 1440 50 L1440 80 L0 80 Z"
            fill="var(--snow-fill-front)"
          />
        </svg>
      </div>
      <div className="snow-footer-bar">
        <span>BlanketRun · Delhi-NCR Winter Relief Coordination</span>
        <span>|</span>
        <span>Verified Volunteer Dispatch & Real-Time Rerouting</span>
      </div>
    </footer>
  );
}

export function App() {
  const [state, setState] = useState<SystemState | null>(null);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [toast, setToast] = useState<ToastNotice | null>(null);

  const [activeTab, setActiveTab] = useState<'hubs' | 'shelters'>('hubs');
  const [role, setRole] = useState<UserRole>('volunteer');
  const [selectedHubId, setSelectedHubId] = useState<string | null>(null);
  const [selectedShelterId, setSelectedShelterId] = useState<string | null>(null);
  const [volunteerName, setVolunteerName] = useState('Aarav (Volunteer)');
  const [targetShelterId, setTargetShelterId] = useState('');

  const [busyBundleId, setBusyBundleId] = useState<string | null>(null);
  const [busyShelterId, setBusyShelterId] = useState<string | null>(null);
  const [rerouteModal, setRerouteModal] = useState<RerouteState | null>(null);
  const [rerouting, setRerouting] = useState(false);

  const [midnightMode, setMidnightMode] = useState(true);
  const [snowLevel, setSnowLevel] = useState<SnowLevel>(0);
  const [windMode, setWindMode] = useState<WindMode>('normal');
  const [lanternActive, setLanternActive] = useState(false);
  const [raceDrawerOpen, setRaceDrawerOpen] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  const weatherTapRef = useRef<{ count: number; lastTs: number }>({ count: 0, lastTs: 0 });
  const lockTapRef = useRef<{ count: number; lastTs: number }>({ count: 0, lastTs: 0 });
  const toastTimerRef = useRef<number | null>(null);

  const clearToastTimer = useCallback(() => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
  }, []);

  const showToast = useCallback(
    (tone: ToastNotice['tone'], message: string) => {
      clearToastTimer();
      setToast({ id: Date.now(), tone, message });
      toastTimerRef.current = window.setTimeout(() => {
        setToast(null);
        toastTimerRef.current = null;
      }, 5000);
    },
    [clearToastTimer],
  );

  const dismissToast = useCallback(() => {
    clearToastTimer();
    setToast(null);
  }, [clearToastTimer]);

  useEffect(() => {
    return () => {
      clearToastTimer();
    };
  }, [clearToastTimer]);

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (midnightMode) {
      document.documentElement.setAttribute('data-theme', 'midnight');
    } else {
      document.documentElement.removeAttribute('data-theme');
    }
    return () => {
      document.documentElement.removeAttribute('data-theme');
    };
  }, [midnightMode]);

  useEffect(() => {
    document.documentElement.setAttribute('data-snow-level', String(snowLevel));
    return () => {
      document.documentElement.removeAttribute('data-snow-level');
    };
  }, [snowLevel]);

  const applyState = useCallback((next: SystemState) => {
    setState(next);
    setTargetShelterId((current) => {
      if (current && next.shelters.some((s) => s.id === current)) {
        return current;
      }
      return next.shelters[0]?.id ?? '';
    });
  }, []);

  const loadState = useCallback(
    async (isInitial: boolean) => {
      if (isInitial) {
        setLoading(true);
      } else {
        setSyncing(true);
      }
      try {
        const res = await fetchState();
        if (!res.ok) {
          showToast('error', 'Unable to refresh dispatch data. Check if the server is running.');
          return;
        }
        applyState(res.data);
      } catch {
        showToast('error', 'Cannot reach the dispatch server right now. Please try again.');
      } finally {
        setLoading(false);
        setSyncing(false);
      }
    },
    [applyState, showToast],
  );

  useEffect(() => {
    void loadState(true);
  }, [loadState]);

  const handleToggleMidnight = () => {
    setMidnightMode((enabled) => !enabled);
  };

  const handleRoleChange = (nextRole: UserRole) => {
    setRole(nextRole);
    setActiveTab(nextRole === 'shelter' ? 'shelters' : 'hubs');
  };

  const handleWeatherTap = () => {
    const ts = Date.now();
    const prev = weatherTapRef.current;
    const count = ts - prev.lastTs < 2400 ? prev.count + 1 : 1;
    if (count >= 5) {
      weatherTapRef.current = { count: 0, lastTs: 0 };
      handleToggleMidnight();
    } else {
      weatherTapRef.current = { count, lastTs: ts };
    }
  };

  const handleSnowBoost = () => {
    setSnowLevel((prev) => ((prev + 1) % 4) as SnowLevel);
  };

  const handleCycleWind = () => {
    setWindMode((prev) =>
      prev === 'normal' ? 'reverse' : prev === 'reverse' ? 'swirl' : 'normal',
    );
  };

  const handleToggleLantern = () => {
    setLanternActive((prev) => !prev);
  };

  const handleLockTap = () => {
    const ts = Date.now();
    const prev = lockTapRef.current;
    const count = ts - prev.lastTs < 2000 ? prev.count + 1 : 1;
    if (count >= 3) {
      lockTapRef.current = { count: 0, lastTs: 0 };
      setRaceDrawerOpen(true);
    } else {
      lockTapRef.current = { count, lastTs: ts };
    }
  };

  const handleReset = async () => {
    setResetting(true);
    setRerouteModal(null);
    try {
      const res = await resetDemo();
      if (res.ok && res.data.state) {
        applyState(res.data.state);
        setSelectedHubId(null);
        setSelectedShelterId(null);
        showToast('success', 'Demo reset: 4 hubs, 8 ready packs, and 4 shelters restored.');
      } else {
        showToast('error', 'Could not reset demo data. Please try again.');
      }
    } catch {
      showToast('error', 'Connection error while resetting demo data.');
    } finally {
      setResetting(false);
    }
  };

  const handleClaim = async (bundle: Bundle) => {
    const actor = volunteerName.trim() || 'Aarav (Volunteer)';
    const shelter = targetShelterId || state?.shelters[0]?.id || '';
    if (!shelter) {
      showToast('error', 'Select a target shelter before claiming a pack.');
      return;
    }
    setBusyBundleId(bundle.id);
    try {
      const res = await claimBundle({
        bundleId: bundle.id,
        volunteerName: actor,
        targetShelterId: shelter,
        expectedVersion: bundle.version,
      });
      if (res.data.state) {
        applyState(res.data.state);
      }
      if (res.ok && res.data.bundle) {
        showToast(
          'success',
          res.data.reclaimed
            ? `Reclaimed ${bundle.title}. Route is now active.`
            : `Claimed ${bundle.title}. Route is now active.`,
        );
      } else {
        showToast(
          'error',
          `Could not claim ${bundle.title}: another volunteer already reserved it.`,
        );
      }
    } catch {
      showToast('error', `Network issue while claiming ${bundle.title}. Please retry.`);
    } finally {
      setBusyBundleId(null);
    }
  };

  const handleDeliver = async (bundle: Bundle) => {
    const shelterId = bundle.targetShelterId ?? targetShelterId;
    const actor = bundle.claimedBy ?? (volunteerName.trim() || 'Aarav (Volunteer)');
    if (!shelterId) {
      return;
    }
    setBusyBundleId(bundle.id);
    try {
      const res = await deliverBundle({
        bundleId: bundle.id,
        volunteerName: actor,
        targetShelterId: shelterId,
      });
      if (res.data.state) {
        applyState(res.data.state);
      }
      if (res.ok && res.data.shelter) {
        showToast(
          'success',
          `Delivered ${bundle.title} (${bundle.quantity} ${bundle.itemType}) to ${res.data.shelter.name}.`,
        );
      } else if (res.status === 409) {
        const cleanErr = (
          res.data.error ?? 'This shelter no longer needs items. Choose another shelter below.'
        ).replace(/^Transaction aborted:\s*/i, '');
        setRerouteModal({
          bundle,
          errorMessage: cleanErr,
          suggestions: res.data.rerouteSuggestions ?? [],
        });
        showToast('error', `${bundle.title} needs a reroute: shelter is now full.`);
      } else {
        showToast('error', `Could not confirm delivery for ${bundle.title}.`);
      }
    } catch {
      showToast('error', `Network issue confirming delivery for ${bundle.title}.`);
    } finally {
      setBusyBundleId(null);
    }
  };

  const handleRerouteDeliver = async (alternateShelterId: string) => {
    if (!rerouteModal) {
      return;
    }
    const bundle = rerouteModal.bundle;
    const actor = bundle.claimedBy ?? (volunteerName.trim() || 'Aarav (Volunteer)');
    setRerouting(true);
    try {
      const res = await deliverBundle({
        bundleId: bundle.id,
        volunteerName: actor,
        targetShelterId: alternateShelterId,
      });
      if (res.data.state) {
        applyState(res.data.state);
      }
      if (res.ok && res.data.shelter) {
        setRerouteModal(null);
        showToast(
          'success',
          `Rerouted and delivered ${bundle.title} to ${res.data.shelter.name}.`,
        );
      } else {
        const cleanErr = (res.data.error ?? 'Please choose another nearby shelter.').replace(
          /^Transaction aborted:\s*/i,
          '',
        );
        setRerouteModal({
          bundle,
          errorMessage: cleanErr,
          suggestions: res.data.rerouteSuggestions ?? [],
        });
      }
    } catch {
      showToast('error', `Network issue rerouting ${bundle.title}.`);
    } finally {
      setRerouting(false);
    }
  };

  const handleUpdateDemand = async (shelterId: string, nextNeeded: number) => {
    setBusyShelterId(shelterId);
    try {
      const res = await updateShelterDemand({
        shelterId,
        neededCount: nextNeeded,
        actor: volunteerName.trim() || 'Field Coordinator',
      });
      if (res.data.state) {
        applyState(res.data.state);
      }
      if (res.ok && res.data.shelter) {
        const hasInbound = state?.bundles.some(
          (b) => b.status === 'CLAIMED' && b.targetShelterId === shelterId,
        );
        if (nextNeeded === 0 && hasInbound) {
          showToast(
            'error',
            `${res.data.shelter.name} is now full. Active deliveries to this shelter need rerouting.`,
          );
        } else {
          showToast(
            'info',
            `${res.data.shelter.name} need updated to ${res.data.shelter.neededCount}.`,
          );
        }
      } else {
        showToast('error', 'Could not update shelter need. Please try again.');
      }
    } catch {
      showToast('error', 'Network issue updating shelter need.');
    } finally {
      setBusyShelterId(null);
    }
  };

  const handleSelectHubFromMap = (hubId: string) => {
    setSelectedHubId(hubId);
    setSelectedShelterId(null);
    setActiveTab('hubs');
  };

  const handleSelectShelterFromMap = (shelterId: string) => {
    setSelectedShelterId(shelterId);
    setTargetShelterId(shelterId);
    setActiveTab('shelters');
  };

  const metrics = state?.metrics;

  return (
    <div className="app-shell">
      <SnowfallCanvas
        snowLevel={snowLevel}
        midnightMode={midnightMode}
        windMode={windMode}
      />

      {toast && (
        <div className="toast-host" aria-live="polite">
          <div key={toast.id} className={`toast ${toast.tone}`} role="status">
            <div className="toast-inner">
              {toast.tone === 'success' && <CheckCircle2 size={16} strokeWidth={1.75} />}
              {toast.tone === 'error' && <AlertTriangle size={16} strokeWidth={1.75} />}
              {toast.tone === 'info' && <AlertCircle size={16} strokeWidth={1.75} />}
              <span>{toast.message}</span>
            </div>
            <button
              type="button"
              className="icon-btn"
              onClick={dismissToast}
              aria-label="Dismiss notification"
              style={{ width: 24, height: 24, flexShrink: 0 }}
            >
              <X size={13} strokeWidth={1.75} />
            </button>
          </div>
        </div>
      )}

      <main className="page-container">
        <Header
          cityTempC={state?.cityTempC ?? 5}
          midnightMode={midnightMode}
          role={role}
          syncing={syncing}
          resetting={resetting}
          onSync={() => void loadState(false)}
          onReset={() => void handleReset()}
          onWeatherTap={handleWeatherTap}
          onToggleTheme={handleToggleMidnight}
          onRoleChange={handleRoleChange}
          onLockTap={handleLockTap}
        />

        <section className="kpi-grid" aria-label="Dispatch metrics">
          <div className="kpi-card frost">
            <div className="kpi-top">
              <span className="kpi-label">Ready for Pickup</span>
              <span className="kpi-icon-wrap frost">
                <Package size={15} strokeWidth={1.75} />
              </span>
            </div>
            <div className="kpi-value-row">
              <span className="kpi-value mono">{metrics?.totalOpenBundles ?? 0}</span>
              <span className="kpi-meta">Packs waiting</span>
            </div>
          </div>

          <div className="kpi-card amber">
            <div className="kpi-top">
              <span className="kpi-label">On the Way</span>
              <span className="kpi-icon-wrap amber">
                <Truck size={15} strokeWidth={1.75} />
              </span>
            </div>
            <div className="kpi-value-row">
              <span className="kpi-value mono">{metrics?.totalClaimedBundles ?? 0}</span>
              <span className="kpi-meta">Active deliveries</span>
            </div>
          </div>

          <div className="kpi-card emerald">
            <div className="kpi-top">
              <span className="kpi-label">Items Delivered</span>
              <span className="kpi-icon-wrap emerald">
                <CheckCircle2 size={15} strokeWidth={1.75} />
              </span>
            </div>
            <div className="kpi-value-row">
              <span className="kpi-value mono">{metrics?.totalUnitsDelivered ?? 0}</span>
              <span className="kpi-meta mono">
                {metrics?.totalDeliveredBundles ?? 0} packs delivered
              </span>
            </div>
          </div>

          <div className="kpi-card crimson">
            <div className="kpi-top">
              <span className="kpi-label">Still Needed</span>
              <span className="kpi-icon-wrap crimson">
                <Flame size={15} strokeWidth={1.75} />
              </span>
            </div>
            <div className="kpi-value-row">
              <span className="kpi-value mono">{metrics?.totalUnitsNeeded ?? 0}</span>
              <span className="kpi-meta mono">
                {metrics?.conflictCount ?? 0} duplicate claims blocked
              </span>
            </div>
          </div>
        </section>

        {loading && !state ? (
          <section className="card">
            <div className="card-body">
              <div className="empty-state">
                <strong>Connecting to Delhi-NCR relief board...</strong>
                <span>Loading pickup hubs, ready packs, and shelter needs.</span>
              </div>
            </div>
          </section>
        ) : state ? (
          <>
            <div className="workspace-grid">
              <div className="col-stack">
                <ReliefMap
                  hubs={state.hubs}
                  shelters={state.shelters}
                  bundles={state.bundles}
                  now={now}
                  snowLevel={snowLevel}
                  lanternSpotlightActive={lanternActive}
                  selectedHubId={selectedHubId}
                  selectedShelterId={selectedShelterId}
                  onSnowBoost={handleSnowBoost}
                  onSelectHub={handleSelectHubFromMap}
                  onSelectShelter={handleSelectShelterFromMap}
                />
                <ActiveRunsPanel
                  bundles={state.bundles}
                  hubs={state.hubs}
                  shelters={state.shelters}
                  role={role}
                  now={now}
                  busyBundleId={busyBundleId}
                  onDeliver={(bundle) => void handleDeliver(bundle)}
                />
              </div>

              <section className="card dispatch-console-card">
                <div className="tab-bar" role="tablist" aria-label="Dispatch console tabs">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === 'hubs'}
                    className={`tab-btn ${activeTab === 'hubs' ? 'active' : ''}`}
                    onClick={() => setActiveTab('hubs')}
                  >
                    <Package size={15} strokeWidth={1.75} />
                    <span>Pickup Hubs</span>
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === 'shelters'}
                    className={`tab-btn ${activeTab === 'shelters' ? 'active amber' : ''}`}
                    onClick={() => setActiveTab('shelters')}
                  >
                    <Building2 size={15} strokeWidth={1.75} />
                    <span>Shelters & Need</span>
                  </button>
                </div>

                {activeTab === 'hubs' ? (
                  <HubPanel
                    hubs={state.hubs}
                    bundles={state.bundles}
                    shelters={state.shelters}
                    role={role}
                    selectedHubId={selectedHubId}
                    volunteerName={volunteerName}
                    targetShelterId={targetShelterId}
                    busyBundleId={busyBundleId}
                    now={now}
                    onSwitchRole={handleRoleChange}
                    onSelectHub={setSelectedHubId}
                    onVolunteerNameChange={setVolunteerName}
                    onTargetShelterChange={setTargetShelterId}
                    onClaim={(bundle) => void handleClaim(bundle)}
                  />
                ) : (
                  <ShelterPanel
                    shelters={state.shelters}
                    bundles={state.bundles}
                    role={role}
                    selectedShelterId={selectedShelterId}
                    busyShelterId={busyShelterId}
                    onSwitchRole={handleRoleChange}
                    onUpdateDemand={(shelterId, nextNeeded) =>
                      void handleUpdateDemand(shelterId, nextNeeded)
                    }
                  />
                )}
              </section>
            </div>

            <ActivityFeed events={state.events} bundles={state.bundles} />
          </>
        ) : null}
      </main>

      <SnowRidgeFooter
        windMode={windMode}
        lanternActive={lanternActive}
        onCycleWind={handleCycleWind}
        onToggleLantern={handleToggleLantern}
      />

      {rerouteModal && (
        <RerouteModal
          bundle={rerouteModal.bundle}
          errorMessage={rerouteModal.errorMessage}
          suggestions={rerouteModal.suggestions}
          busy={rerouting}
          onRerouteDeliver={(shelterId) => void handleRerouteDeliver(shelterId)}
          onClose={() => setRerouteModal(null)}
        />
      )}

      <RaceSimulatorDrawer
        open={raceDrawerOpen}
        bundles={state?.bundles ?? []}
        shelters={state?.shelters ?? []}
        onClose={() => setRaceDrawerOpen(false)}
        onStateSync={applyState}
      />
    </div>
  );
}
