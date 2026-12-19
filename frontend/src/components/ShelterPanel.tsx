import { useRef, useState } from 'react';
import { AlertTriangle, KeyRound, Minus, Plus, RefreshCw, ThermometerSnowflake } from 'lucide-react';
import type { Bundle, Shelter } from '../api/client';

interface ShelterPanelProps {
  shelters: Shelter[];
  bundles: Bundle[];
  now: number;
  selectedShelterId: string | null;
  busyShelterId: string | null;
  busyOtpBundleId: string | null;
  onUpdateDemand: (shelterId: string, nextNeeded: number) => void;
  onGenerateOtp: (bundle: Bundle) => void;
}

function urgencyScore(shelter: Shelter): number {
  if (shelter.neededCount <= 0) {
    return 0;
  }
  const coldFactor = Math.max(0, 10 - shelter.nightTempC) * 8;
  const needFactor = shelter.neededCount * 2;
  return Math.round(coldFactor + needFactor);
}

interface DemandStepperProps {
  shelterName: string;
  neededCount: number;
  totalCapacity: number;
  disabled: boolean;
  onCommit: (nextNeeded: number) => void;
}

function DemandStepper({
  shelterName,
  neededCount,
  totalCapacity,
  disabled,
  onCommit,
}: DemandStepperProps) {
  const [isFocused, setIsFocused] = useState(false);
  const [draft, setDraft] = useState(() => String(neededCount));
  const skipBlurCommitRef = useRef(false);

  const commitDraft = () => {
    const trimmed = draft.trim();
    if (!/^\d+$/.test(trimmed)) {
      setDraft(String(neededCount));
      return;
    }
    const parsed = Number.parseInt(trimmed, 10);
    if (!Number.isFinite(parsed)) {
      setDraft(String(neededCount));
      return;
    }
    const clamped = Math.min(totalCapacity, Math.max(0, parsed));
    setDraft(String(clamped));
    if (clamped !== neededCount) {
      onCommit(clamped);
    }
  };

  return (
    <div className="demand-stepper" role="group" aria-label={`Adjust need for ${shelterName}`}>
      <button
        type="button"
        className="demand-stepper-btn"
        aria-label="Decrease need by 1"
        onClick={() => onCommit(Math.max(0, neededCount - 1))}
        disabled={disabled || neededCount === 0}
      >
        <Minus size={12} strokeWidth={1.75} />
      </button>
      <input
        type="text"
        inputMode="numeric"
        className="demand-stepper-input mono"
        aria-label={`Exact need for ${shelterName}`}
        value={isFocused ? draft : String(neededCount)}
        disabled={disabled}
        onFocus={() => {
          skipBlurCommitRef.current = false;
          setDraft(String(neededCount));
          setIsFocused(true);
        }}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            commitDraft();
            skipBlurCommitRef.current = true;
            e.currentTarget.blur();
          } else if (e.key === 'Escape') {
            setDraft(String(neededCount));
            skipBlurCommitRef.current = true;
            e.currentTarget.blur();
          }
        }}
        onBlur={() => {
          if (skipBlurCommitRef.current) {
            skipBlurCommitRef.current = false;
            setIsFocused(false);
            return;
          }
          commitDraft();
          setIsFocused(false);
        }}
      />
      <button
        type="button"
        className="demand-stepper-btn"
        aria-label="Increase need by 1"
        onClick={() => onCommit(Math.min(totalCapacity, neededCount + 1))}
        disabled={disabled || neededCount >= totalCapacity}
      >
        <Plus size={12} strokeWidth={1.75} />
      </button>
    </div>
  );
}

export function ShelterPanel({
  shelters,
  bundles,
  now,
  selectedShelterId,
  busyShelterId,
  busyOtpBundleId,
  onUpdateDemand,
  onGenerateOtp,
}: ShelterPanelProps) {
  const sortedShelters = [...shelters].sort((a, b) => {
    const scoreDiff = urgencyScore(b) - urgencyScore(a);
    if (scoreDiff !== 0) {
      return scoreDiff;
    }
    if (a.nightTempC !== b.nightTempC) {
      return a.nightTempC - b.nightTempC;
    }
    return b.neededCount - a.neededCount;
  });

  return (
    <div className="card-body console-body">
      <div className="shelter-list">
        {sortedShelters.map((shelter) => {
          const isFull = shelter.neededCount === 0;
          const isCritical = !isFull && (shelter.nightTempC <= 4 || shelter.neededCount >= 30);
          const isBusy = busyShelterId === shelter.id;
          const incomingBundles = bundles.filter(
            (b) => b.status === 'CLAIMED' && b.targetShelterId === shelter.id,
          );
          const incomingUnits = incomingBundles.reduce((sum, b) => sum + b.quantity, 0);
          const fillRatio = Math.min(
            100,
            Math.round((shelter.neededCount / Math.max(1, shelter.totalCapacity)) * 100),
          );
          const barColor = isFull
            ? 'var(--emerald)'
            : isCritical
              ? 'var(--crimson)'
              : 'var(--amber)';

          return (
            <div
              key={shelter.id}
              className={`clean-row-card ${isFull ? 'is-full' : ''} ${selectedShelterId === shelter.id ? 'is-selected' : ''}`}
            >
              <div className="shelter-head">
                <div style={{ minWidth: 0 }}>
                  <h3 className="shelter-name">{shelter.name}</h3>
                  <div className="shelter-sub">
                    {shelter.area} · {shelter.contactPerson}
                  </div>
                </div>
                <span className={`badge mono ${shelter.nightTempC <= 4 ? 'crimson' : 'neutral'}`}>
                  <ThermometerSnowflake size={11} strokeWidth={1.75} />
                  {shelter.nightTempC}°C
                </span>
              </div>

              <div className="demand-bar-track">
                <div
                  className="demand-bar-fill"
                  style={{
                    width: `${isFull ? 100 : Math.max(6, fillRatio)}%`,
                    background: barColor,
                  }}
                />
              </div>

              <div className="shelter-stats-row">
                <span>
                  Still needed:{' '}
                  <strong className="mono">
                    {shelter.neededCount} / {shelter.totalCapacity}
                  </strong>
                </span>
                {isFull && <span className="badge emerald">Full</span>}
              </div>

              <div className="shelter-controls">
                <DemandStepper
                  shelterName={shelter.name}
                  neededCount={shelter.neededCount}
                  totalCapacity={shelter.totalCapacity}
                  disabled={isBusy}
                  onCommit={(nextNeeded) => onUpdateDemand(shelter.id, nextNeeded)}
                />
                <button
                  type="button"
                  className="btn btn-xs btn-crimson-outline"
                  onClick={() => onUpdateDemand(shelter.id, 0)}
                  disabled={isBusy || shelter.neededCount === 0}
                >
                  <AlertTriangle size={12} strokeWidth={1.75} />
                  <span>Mark Full</span>
                </button>
              </div>

              {incomingBundles.length > 0 && (
                <div className="incoming-section">
                  <div className="incoming-label">
                    Incoming ({incomingBundles.length}{' '}
                    {incomingBundles.length === 1 ? 'pack' : 'packs'} · {incomingUnits} items)
                  </div>
                  <div className="incoming-list">
                    {incomingBundles.map((bundle) => {
                      const isExpired =
                        bundle.leaseExpiresAt !== null && bundle.leaseExpiresAt <= now;
                      const isOtpBusy = busyOtpBundleId === bundle.id;

                      return (
                        <div key={bundle.id} className="incoming-item">
                          <div style={{ minWidth: 0 }}>
                            <div className="incoming-title">{bundle.title}</div>
                            <div className="subtle-caption">
                              {bundle.claimedBy ?? 'Volunteer'} · {bundle.quantity}{' '}
                              {bundle.itemType}
                            </div>
                          </div>

                          <div className="incoming-action">
                            {isFull ? (
                              <span className="badge crimson">Reroute needed</span>
                            ) : isExpired ? (
                              <span className="badge neutral">Expired</span>
                            ) : bundle.handoverOtp ? (
                              <>
                                <span className="otp-readout mono">
                                  OTP: {bundle.handoverOtp}
                                </span>
                                <button
                                  type="button"
                                  className="btn btn-xs"
                                  onClick={() => onGenerateOtp(bundle)}
                                  disabled={isOtpBusy}
                                >
                                  <RefreshCw
                                    size={11}
                                    strokeWidth={1.75}
                                    className={isOtpBusy ? 'spin' : undefined}
                                  />
                                  <span>New Code</span>
                                </button>
                              </>
                            ) : (
                              <button
                                type="button"
                                className="btn btn-xs btn-amber-outline"
                                onClick={() => onGenerateOtp(bundle)}
                                disabled={isOtpBusy}
                              >
                                <KeyRound size={12} strokeWidth={1.75} />
                                <span>{isOtpBusy ? 'Issuing...' : 'Generate OTP'}</span>
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
