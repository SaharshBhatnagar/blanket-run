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
  type ResponseTelemetry,
  type SystemState,
  claimBundle,
  deliverBundle,
  fetchState,
  resetDemo,
  updateShelterDemand,
} from './api/client';
import { ActiveRunsPanel } from './components/ActiveRunsPanel';
import { ActivityFeed } from './components/ActivityFeed';
import { Header } from './components/Header';
import { HubPanel } from './components/HubPanel';
import { ReliefMap } from './components/ReliefMap';
import { RerouteModal } from './components/RerouteModal';
import { ShelterPanel } from './components/ShelterPanel';
import { RaceSimulatorDrawer } from './easterEggs/RaceSimulatorDrawer';
import { SnowfallCanvas, type SnowLevel, type WindMode } from './easterEggs/SnowfallCanvas';
import { SnowmenCompanions } from './easterEggs/SnowmenCompanions';
import { TelemetryBar } from './easterEggs/TelemetryBar';

interface BannerNotice {
  tone: 'success' | 'error' | 'info';
  message: string;
}

interface RerouteState {
  bundle: Bundle;
  errorMessage: string;
  suggestions: RerouteSuggestion[];
}

function SnowRidgeFooter({
  hasTelemetry,
  windMode,
  lanternActive,
  onCycleWind,
  onToggleLantern,
}: {
  hasTelemetry: boolean;
  windMode: WindMode;
  lanternActive: boolean;
  onCycleWind: () => void;
  onToggleLantern: () => void;
}) {
  return (
    <footer className={`snow-footer ${hasTelemetry ? 'has-telemetry' : ''}`}>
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
        <span>Conditional Optimistic Locking & Transactional Delivery</span>
      </div>
    </footer>
  );
}

export function App() {
  const [state, setState] = useState<SystemState | null>(null);
  const [telemetry, setTelemetry] = useState<ResponseTelemetry | null>(null);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [banner, setBanner] = useState<BannerNotice | null>(null);

  const [activeTab, setActiveTab] = useState<'hubs' | 'shelters'>('hubs');
  const [selectedHubId, setSelectedHubId] = useState<string | null>(null);
  const [selectedShelterId, setSelectedShelterId] = useState<string | null>(null);
  const [volunteerName, setVolunteerName] = useState('Aarav (Volunteer)');
  const [targetShelterId, setTargetShelterId] = useState('');

  const [busyBundleId, setBusyBundleId] = useState<string | null>(null);
  const [busyShelterId, setBusyShelterId] = useState<string | null>(null);
  const [rerouteModal, setRerouteModal] = useState<RerouteState | null>(null);
  const [rerouting, setRerouting] = useState(false);

  const [midnightMode, setMidnightMode] = useState(false);
  const [snowLevel, setSnowLevel] = useState<SnowLevel>(0);
  const [windMode, setWindMode] = useState<WindMode>('normal');
  const [lanternActive, setLanternActive] = useState(false);
  const [raceDrawerOpen, setRaceDrawerOpen] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  const weatherTapRef = useRef<{ count: number; lastTs: number }>({ count: 0, lastTs: 0 });
  const lockTapRef = useRef<{ count: number; lastTs: number }>({ count: 0, lastTs: 0 });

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

  const applyState = useCallback((next: SystemState, nextTelemetry: ResponseTelemetry) => {
    setState(next);
    setTelemetry(nextTelemetry);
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
      setLoadError(null);
      try {
        const res = await fetchState();
        if (!res.ok) {
          setLoadError(`API responded with HTTP ${res.status}. Verify backend is running.`);
          return;
        }
        applyState(res.data, res.telemetry);
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Unable to reach dispatch API.';
        setLoadError(`${message}. Verify backend server is running and reachable.`);
      } finally {
        setLoading(false);
        setSyncing(false);
      }
    },
    [applyState],
  );

  useEffect(() => {
    void loadState(true);
  }, [loadState]);

  const handleWeatherTap = () => {
    const ts = Date.now();
    const prev = weatherTapRef.current;
    const count = ts - prev.lastTs < 2400 ? prev.count + 1 : 1;
    if (count >= 5) {
      weatherTapRef.current = { count: 0, lastTs: 0 };
      setMidnightMode((enabled) => {
        const next = !enabled;
        setBanner({
          tone: 'info',
          message: next
            ? 'Midnight Cold Wave mode active. Live header telemetry enabled below.'
            : 'Returned to daylight glacial dispatch view.',
        });
        return next;
      });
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
        applyState(res.data.state, res.telemetry);
        setSelectedHubId(null);
        setSelectedShelterId(null);
        setBanner({
          tone: 'success',
          message: 'Seed data restored: 4 Delhi-NCR hubs, 8 open bundles, and 4 active shelters.',
        });
      } else {
        setBanner({ tone: 'error', message: `Reset failed with HTTP ${res.status}.` });
      }
    } catch (err) {
      setBanner({
        tone: 'error',
        message: err instanceof Error ? err.message : 'Failed to reset demo.',
      });
    } finally {
      setResetting(false);
    }
  };

  const handleClaim = async (bundle: Bundle) => {
    const actor = volunteerName.trim() || 'Aarav (Volunteer)';
    const shelter = targetShelterId || state?.shelters[0]?.id || '';
    if (!shelter) {
      setBanner({ tone: 'error', message: 'Select a target shelter before claiming a bundle.' });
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
        applyState(res.data.state, res.telemetry);
      } else {
        setTelemetry(res.telemetry);
      }
      if (res.ok && res.data.bundle) {
        setBanner({
          tone: 'success',
          message: res.data.reclaimed
            ? `Reclaimed expired lease on ${bundle.id} as v${res.data.bundle.version}.`
            : `Claimed ${bundle.id} atomically as v${res.data.bundle.version}. Route arc active.`,
        });
      } else {
        setBanner({
          tone: 'error',
          message: res.data.error ?? `Claim rejected with HTTP ${res.status}.`,
        });
      }
    } catch (err) {
      setBanner({
        tone: 'error',
        message: err instanceof Error ? err.message : 'Network error claiming bundle.',
      });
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
        applyState(res.data.state, res.telemetry);
      } else {
        setTelemetry(res.telemetry);
      }
      if (res.ok && res.data.shelter) {
        setBanner({
          tone: 'success',
          message: `Delivered ${bundle.id} (${bundle.quantity} ${bundle.itemType}) to ${res.data.shelter.name}.`,
        });
      } else if (res.status === 409) {
        setRerouteModal({
          bundle,
          errorMessage: res.data.error ?? 'Delivery transaction aborted due to shelter capacity change.',
          suggestions: res.data.rerouteSuggestions ?? [],
        });
        setBanner({
          tone: 'error',
          message: res.data.error ?? 'Delivery aborted with HTTP 409.',
        });
      } else {
        setBanner({
          tone: 'error',
          message: res.data.error ?? `Delivery failed with HTTP ${res.status}.`,
        });
      }
    } catch (err) {
      setBanner({
        tone: 'error',
        message: err instanceof Error ? err.message : 'Network error delivering bundle.',
      });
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
        applyState(res.data.state, res.telemetry);
      } else {
        setTelemetry(res.telemetry);
      }
      if (res.ok && res.data.shelter) {
        setRerouteModal(null);
        setBanner({
          tone: 'success',
          message: `Rerouted and delivered ${bundle.id} to ${res.data.shelter.name}. Remaining need: ${res.data.shelter.neededCount}.`,
        });
      } else {
        setRerouteModal({
          bundle,
          errorMessage: res.data.error ?? 'Reroute delivery aborted.',
          suggestions: res.data.rerouteSuggestions ?? [],
        });
      }
    } catch (err) {
      setBanner({
        tone: 'error',
        message: err instanceof Error ? err.message : 'Network error rerouting bundle.',
      });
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
        applyState(res.data.state, res.telemetry);
      } else {
        setTelemetry(res.telemetry);
      }
      if (res.ok && res.data.shelter) {
        const hasInbound = state?.bundles.some(
          (b) => b.status === 'CLAIMED' && b.targetShelterId === shelterId,
        );
        if (nextNeeded === 0 && hasInbound) {
          setBanner({
            tone: 'error',
            message: `${res.data.shelter.name} marked full (0 needed). Active inbound arcs switched to Crimson Reroute Alert.`,
          });
        } else {
          setBanner({
            tone: 'info',
            message: `${res.data.shelter.name} unmet demand set to ${res.data.shelter.neededCount}.`,
          });
        }
      } else {
        setBanner({
          tone: 'error',
          message: res.data.error ?? `Demand update failed with HTTP ${res.status}.`,
        });
      }
    } catch (err) {
      setBanner({
        tone: 'error',
        message: err instanceof Error ? err.message : 'Network error updating demand.',
      });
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

      <main className={`page-container ${midnightMode ? 'has-telemetry' : ''}`}>
        <Header
          cityTempC={state?.cityTempC ?? 5}
          storeMode={telemetry?.storeMode ?? 'memory'}
          midnightMode={midnightMode}
          syncing={syncing}
          resetting={resetting}
          onSync={() => void loadState(false)}
          onReset={() => void handleReset()}
          onWeatherTap={handleWeatherTap}
          onLockTap={handleLockTap}
        />

        {loadError && (
          <div className="banner error" role="alert">
            <div className="banner-inner">
              <AlertCircle size={16} strokeWidth={1.75} />
              <span>{loadError}</span>
            </div>
            <button
              type="button"
              className="btn btn-xs"
              onClick={() => void loadState(false)}
            >
              Retry
            </button>
          </div>
        )}

        {banner && (
          <div className={`banner ${banner.tone}`} role="status">
            <div className="banner-inner">
              {banner.tone === 'success' && <CheckCircle2 size={16} strokeWidth={1.75} />}
              {banner.tone === 'error' && <AlertTriangle size={16} strokeWidth={1.75} />}
              {banner.tone === 'info' && <AlertCircle size={16} strokeWidth={1.75} />}
              <span>{banner.message}</span>
            </div>
            <button
              type="button"
              className="icon-btn"
              onClick={() => setBanner(null)}
              aria-label="Dismiss notification"
              style={{ width: 24, height: 24 }}
            >
              <X size={13} strokeWidth={1.75} />
            </button>
          </div>
        )}

        <section className="kpi-grid" aria-label="Dispatch metrics">
          <div className="kpi-card frost">
            <div className="kpi-top">
              <span className="kpi-label">Open Bundles</span>
              <span className="kpi-icon-wrap frost">
                <Package size={15} strokeWidth={1.75} />
              </span>
            </div>
            <div className="kpi-value-row">
              <span className="kpi-value mono">{metrics?.totalOpenBundles ?? 0}</span>
              <span className="kpi-meta">Ready to claim</span>
            </div>
          </div>

          <div className="kpi-card amber">
            <div className="kpi-top">
              <span className="kpi-label">In-Transit Leases</span>
              <span className="kpi-icon-wrap amber">
                <Truck size={15} strokeWidth={1.75} />
              </span>
            </div>
            <div className="kpi-value-row">
              <span className="kpi-value mono">{metrics?.totalClaimedBundles ?? 0}</span>
              <span className="kpi-meta">Active route arcs</span>
            </div>
          </div>

          <div className="kpi-card emerald">
            <div className="kpi-top">
              <span className="kpi-label">Units Delivered</span>
              <span className="kpi-icon-wrap emerald">
                <CheckCircle2 size={15} strokeWidth={1.75} />
              </span>
            </div>
            <div className="kpi-value-row">
              <span className="kpi-value mono">{metrics?.totalUnitsDelivered ?? 0}</span>
              <span className="kpi-meta mono">
                {metrics?.totalDeliveredBundles ?? 0} bundles closed
              </span>
            </div>
          </div>

          <div className="kpi-card crimson">
            <div className="kpi-top">
              <span className="kpi-label">Unmet Need / 409s Blocked</span>
              <span className="kpi-icon-wrap crimson">
                <Flame size={15} strokeWidth={1.75} />
              </span>
            </div>
            <div className="kpi-value-row">
              <span className="kpi-value mono">{metrics?.totalUnitsNeeded ?? 0}</span>
              <span className="kpi-meta mono">
                {metrics?.conflictCount ?? 0} conflicts blocked
              </span>
            </div>
          </div>
        </section>

        {loading && !state ? (
          <section className="card">
            <div className="card-body">
              <div className="empty-state">
                <strong>Connecting to Delhi-NCR dispatch backend...</strong>
                <span>Loading collection hubs, active bundles, and shelter demand.</span>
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
                    <span>Collection Hubs & Claims</span>
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === 'shelters'}
                    className={`tab-btn ${activeTab === 'shelters' ? 'active amber' : ''}`}
                    onClick={() => setActiveTab('shelters')}
                  >
                    <Building2 size={15} strokeWidth={1.75} />
                    <span>Shelters & Demand</span>
                  </button>
                </div>

                {activeTab === 'hubs' ? (
                  <HubPanel
                    hubs={state.hubs}
                    bundles={state.bundles}
                    shelters={state.shelters}
                    selectedHubId={selectedHubId}
                    volunteerName={volunteerName}
                    targetShelterId={targetShelterId}
                    busyBundleId={busyBundleId}
                    now={now}
                    onSelectHub={setSelectedHubId}
                    onVolunteerNameChange={setVolunteerName}
                    onTargetShelterChange={setTargetShelterId}
                    onClaim={(bundle) => void handleClaim(bundle)}
                    onDeliver={(bundle) => void handleDeliver(bundle)}
                  />
                ) : (
                  <ShelterPanel
                    shelters={state.shelters}
                    bundles={state.bundles}
                    selectedShelterId={selectedShelterId}
                    busyShelterId={busyShelterId}
                    onUpdateDemand={(shelterId, nextNeeded) =>
                      void handleUpdateDemand(shelterId, nextNeeded)
                    }
                  />
                )}
              </section>
            </div>

            <ActivityFeed events={state.events} />
          </>
        ) : null}
      </main>

      <SnowRidgeFooter
        hasTelemetry={midnightMode}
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

      <TelemetryBar
        visible={midnightMode}
        telemetry={telemetry}
        onExit={() => setMidnightMode(false)}
      />
    </div>
  );
}
