import { useEffect, useState } from 'react';
import { Flame, Lock, X, Zap } from 'lucide-react';
import type {
  Bundle,
  RaceAttemptResult,
  ResponseTelemetry,
  Shelter,
  SystemState,
} from '../api/client';
import { claimBundle } from '../api/client';

interface RaceSimulatorDrawerProps {
  open: boolean;
  bundles: Bundle[];
  shelters: Shelter[];
  onClose: () => void;
  onStateSync: (state: SystemState, telemetry: ResponseTelemetry) => void;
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
  const [lastBundleLabel, setLastBundleLabel] = useState<string | null>(null);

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
    setLastBundleLabel(`${chosenBundle.id} (v${chosenBundle.version})`);

    try {
      const attempts = await Promise.all(
        RACER_NAMES.map(async (name, idx): Promise<{
          row: RaceAttemptResult;
          state?: SystemState;
          telemetry: ResponseTelemetry;
        }> => {
          const envelope = await claimBundle({
            bundleId: chosenBundle.id,
            volunteerName: `${name} (Racer ${idx + 1})`,
            targetShelterId,
            expectedVersion: chosenBundle.version,
          });
          const outcome =
            envelope.status === 200
              ? 'WON'
              : envelope.status === 409
                ? 'CONFLICT'
                : 'ERROR';
          const message =
            envelope.status === 200
              ? `Locked v${envelope.data.bundle?.version ?? chosenBundle.version + 1}`
              : envelope.data.error ?? `HTTP ${envelope.status}`;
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
            telemetry: envelope.telemetry,
          };
        }),
      );

      const orderedRows = attempts.map((a) => a.row);
      setResults(orderedRows);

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
        onStateSync(latestWithState.state, latestWithState.telemetry);
      }
    } finally {
      setRunning(false);
    }
  };

  const wonCount = results.filter((r) => r.status === 200).length;
  const conflictCount = results.filter((r) => r.status === 409).length;
  const maxLatency = Math.max(1, ...results.map((r) => r.latencyMs));

  return (
    <div className="drawer-backdrop" role="dialog" aria-modal="true" aria-labelledby="race-title">
      <div className="drawer-panel">
        <div className="drawer-header">
          <div>
            <h2 id="race-title" className="modal-title" style={{ color: 'var(--frost-ink)' }}>
              <Flame size={19} strokeWidth={1.75} />
              <span>Race Condition Arena</span>
            </h2>
            <p className="card-subtitle" style={{ marginTop: 4 }}>
              Fire 10 simultaneous POST claims to prove atomic conditional locking.
            </p>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close drawer">
            <X size={16} strokeWidth={1.75} />
          </button>
        </div>

        <div className="drawer-body">
          <div className="field">
            <label htmlFor="race-bundle-select">Target Open Bundle</label>
            <select
              id="race-bundle-select"
              className="select"
              value={selectedBundleId}
              onChange={(e) => setSelectedBundleId(e.target.value)}
              disabled={running || openBundles.length === 0}
            >
              {openBundles.length === 0 ? (
                <option value="">No open bundles available (reset demo)</option>
              ) : (
                openBundles.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.id} | {b.title} (v{b.version}, {b.quantity} {b.itemType})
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
              {running ? 'Firing 10 Concurrent Claims...' : 'Fire 10 Simultaneous Claims'}
            </span>
          </button>

          {results.length > 0 && (
            <>
              <div className="race-summary">
                <div className="race-stat emerald">
                  <span className="kpi-label">200 OK Winner</span>
                  <strong className="mono" style={{ fontSize: '1.35rem', color: 'var(--emerald-ink)' }}>
                    {wonCount}
                  </strong>
                </div>
                <div className="race-stat crimson">
                  <span className="kpi-label">409 Conflicts</span>
                  <strong className="mono" style={{ fontSize: '1.35rem', color: 'var(--crimson-ink)' }}>
                    {conflictCount}
                  </strong>
                </div>
                <div className="race-stat frost">
                  <span className="kpi-label">Peak Latency</span>
                  <strong className="mono" style={{ fontSize: '1.35rem', color: 'var(--frost-ink)' }}>
                    {maxLatency.toFixed(1)}ms
                  </strong>
                </div>
              </div>

              <div className="bundle-meta" style={{ marginTop: 0 }}>
                <Lock size={13} strokeWidth={1.75} />
                <span>
                  Target: <strong className="mono">{lastBundleLabel}</strong> via Promise.all
                </span>
              </div>

              <div className="race-table">
                {results.map((row) => {
                  const widthPct = Math.max(8, Math.round((row.latencyMs / maxLatency) * 100));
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
                        className={`badge mono ${row.status === 200 ? 'emerald' : 'crimson'}`}
                        style={{ justifyContent: 'center' }}
                      >
                        {row.status}
                      </span>
                      <span className="mono" style={{ color: 'var(--ink-secondary)' }}>
                        {row.version ? `v${row.version}` : 'lock'}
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
