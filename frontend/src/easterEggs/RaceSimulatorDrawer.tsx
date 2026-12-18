import { useEffect, useState } from 'react';
import { Flame, ShieldCheck, X, Zap } from 'lucide-react';
import type {
  Bundle,
  RaceAttemptResult,
  Shelter,
  SystemState,
} from '../api/client';
import { claimBundle } from '../api/client';

interface RaceSimulatorDrawerProps {
  open: boolean;
  bundles: Bundle[];
  shelters: Shelter[];
  onClose: () => void;
  onStateSync: (state: SystemState) => void;
}

const RACER_NAMES = [
  'Aarav',
  'Diya',
  'Kabir',
  'Meera',
  'Rohan',
  'Ananya',
  'Vikram',
  'Ishita',
  'Nikhil',
  'Sanya',
];

export function RaceSimulatorDrawer({
  open,
  bundles,
  shelters,
  onClose,
  onStateSync,
}: RaceSimulatorDrawerProps) {
  const openBundles = bundles.filter((b) => b.status === 'OPEN');
  const [selectedBundleId, setSelectedBundleId] = useState<string>('');
  const [targetShelterId, setTargetShelterId] = useState<string>('');
  const [running, setRunning] = useState(false);
  const [results, setResults] = useState<RaceAttemptResult[]>([]);
  const [lastPackTitle, setLastPackTitle] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      return;
    }
    if (!selectedBundleId || !openBundles.some((b) => b.id === selectedBundleId)) {
      const next = openBundles[0]?.id ?? '';
      setSelectedBundleId(next);
    }
    if (!targetShelterId || !shelters.some((s) => s.id === targetShelterId)) {
      setTargetShelterId(shelters[0]?.id ?? '');
    }
  }, [open, openBundles, shelters, selectedBundleId, targetShelterId]);

  if (!open) {
    return null;
  }

  const chosenBundle = openBundles.find((b) => b.id === selectedBundleId) ?? null;

  const fireSimultaneousClaims = async () => {
    if (!chosenBundle || !targetShelterId || running) {
      return;
    }
    setRunning(true);
    setResults([]);
    setLastPackTitle(chosenBundle.title);

    try {
      const attempts = await Promise.all(
        RACER_NAMES.map(async (name, idx): Promise<{
          row: RaceAttemptResult;
          state?: SystemState;
        }> => {
          const envelope = await claimBundle({
            bundleId: chosenBundle.id,
            volunteerName: `${name} (Volunteer ${idx + 1})`,
            targetShelterId,
            expectedVersion: chosenBundle.version,
          });
          const outcome =
            envelope.status === 200
              ? 'WON'
              : envelope.status === 409
                ? 'CONFLICT'
                : 'ERROR';
          const message = envelope.status === 200 ? 'Reserved' : 'Protected';
          return {
            row: {
              attemptIndex: idx + 1,
              volunteerName: name,
              status: envelope.status,
              latencyMs: envelope.telemetry.latencyMs,
              requestId: envelope.telemetry.requestId,
              version: envelope.data.bundle?.version ?? null,
              outcome,
              message,
            },
            state: envelope.data.state,
          };
        }),
      );

      setResults(attempts.map((a) => a.row));

      const latestWithState = attempts
        .filter((a): a is typeof a & { state: SystemState } => a.state !== undefined)
        .sort((a, b) => {
          if (b.state.metrics.conflictCount !== a.state.metrics.conflictCount) {
            return b.state.metrics.conflictCount - a.state.metrics.conflictCount;
          }
          if (b.state.events.length !== a.state.events.length) {
            return b.state.events.length - a.state.events.length;
          }
          return b.state.serverTime - a.state.serverTime;
        })[0];
      if (latestWithState) {
        onStateSync(latestWithState.state);
      }
    } finally {
      setRunning(false);
    }
  };

  const wonCount = results.filter((r) => r.status === 200).length;
  const blockedCount = results.filter((r) => r.status === 409).length;
  const peakLatency =
    results.length > 0 ? Math.max(...results.map((r) => r.latencyMs)) : 0;
  const barScale = Math.max(0.1, peakLatency);

  return (
    <div className="drawer-backdrop" role="dialog" aria-modal="true" aria-labelledby="race-title">
      <div className="drawer-panel">
        <div className="drawer-header">
          <div>
            <h2 id="race-title" className="modal-title" style={{ color: 'var(--frost-ink)' }}>
              <Flame size={19} strokeWidth={1.75} />
              <span>Simultaneous Claim Test</span>
            </h2>
            <p className="card-subtitle" style={{ marginTop: 4 }}>
              Simulate 10 volunteers claiming the same pack at once to verify duplicate protection.
            </p>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close drawer">
            <X size={16} strokeWidth={1.75} />
          </button>
        </div>

        <div className="drawer-body">
          <div className="field">
            <label htmlFor="race-bundle-select">Pack to Test</label>
            <select
              id="race-bundle-select"
              className="select"
              value={selectedBundleId}
              onChange={(e) => setSelectedBundleId(e.target.value)}
              disabled={running || openBundles.length === 0}
            >
              {openBundles.length === 0 ? (
                <option value="">No packs ready right now</option>
              ) : (
                openBundles.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.title} ({b.quantity} {b.itemType})
                  </option>
                ))
              )}
            </select>
          </div>

          <div className="field">
            <label htmlFor="race-shelter-select">Destination Shelter</label>
            <select
              id="race-shelter-select"
              className="select"
              value={targetShelterId}
              onChange={(e) => setTargetShelterId(e.target.value)}
              disabled={running}
            >
              {shelters.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.neededCount} needed)
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            className="btn btn-frost"
            onClick={fireSimultaneousClaims}
            disabled={running || !chosenBundle || !targetShelterId}
            style={{ width: '100%', padding: '11px 14px' }}
          >
            <Zap size={15} strokeWidth={1.75} />
            <span>
              {running ? 'Testing 10 Simultaneous Claims...' : 'Simulate 10 Volunteers Claiming'}
            </span>
          </button>

          {openBundles.length === 0 && (
            <div className="empty-state" style={{ padding: '12px 14px' }}>
              <span>Click Reset Demo in the header to restore ready packs for a new test.</span>
            </div>
          )}

          {results.length > 0 && (
            <>
              <div className="race-summary">
                <div className="race-stat emerald">
                  <span className="kpi-label">Claimed</span>
                  <strong className="mono" style={{ fontSize: '1.35rem', color: 'var(--emerald-ink)' }}>
                    {wonCount}
                  </strong>
                </div>
                <div className="race-stat crimson">
                  <span className="kpi-label">Duplicates Blocked</span>
                  <strong className="mono" style={{ fontSize: '1.35rem', color: 'var(--crimson-ink)' }}>
                    {blockedCount}
                  </strong>
                </div>
                <div className="race-stat frost">
                  <span className="kpi-label">Peak Time</span>
                  <strong className="mono" style={{ fontSize: '1.35rem', color: 'var(--frost-ink)' }}>
                    {peakLatency.toFixed(1)}ms
                  </strong>
                </div>
              </div>

              <div className="bundle-meta" style={{ marginTop: 0 }}>
                <ShieldCheck size={13} strokeWidth={1.75} />
                <span>
                  Pack tested: <strong>{lastPackTitle}</strong>
                </span>
              </div>

              <div className="race-table">
                {results.map((row) => {
                  const widthPct = Math.max(8, Math.round((row.latencyMs / barScale) * 100));
                  const barColor =
                    row.status === 200 ? 'var(--emerald)' : 'var(--crimson)';
                  return (
                    <div
                      key={row.attemptIndex}
                      className={`race-row ${row.status === 200 ? 'won' : 'conflict'}`}
                    >
                      <span className="mono">#{String(row.attemptIndex).padStart(2, '0')}</span>
                      <span style={{ fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {row.volunteerName}
                      </span>
                      <span
                        className={`badge ${row.status === 200 ? 'emerald' : 'crimson'}`}
                        style={{ justifyContent: 'center' }}
                      >
                        {row.status === 200 ? 'CLAIMED' : 'BLOCKED'}
                      </span>
                      <span style={{ color: 'var(--ink-secondary)', fontWeight: 600 }}>
                        {row.status === 200 ? 'Reserved' : 'Protected'}
                      </span>
                      <div
                        className="race-latency-cell"
                        style={{ display: 'flex', alignItems: 'center', gap: 8 }}
                      >
                        <div className="latency-track">
                          <div
                            className="latency-fill"
                            style={{ width: `${widthPct}%`, background: barColor }}
                          />
                        </div>
                        <span className="mono" style={{ minWidth: 46, textAlign: 'right' }}>
                          {row.latencyMs.toFixed(1)}ms
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
