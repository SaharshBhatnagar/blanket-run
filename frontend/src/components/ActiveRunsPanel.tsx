import { useState } from 'react';
import { AlertTriangle, ArrowRight, CheckCircle2, Clock, Truck } from 'lucide-react';
import type { Bundle, Hub, Shelter } from '../api/client';

interface ActiveRunsPanelProps {
  bundles: Bundle[];
  hubs: Hub[];
  shelters: Shelter[];
  now: number;
  busyBundleId: string | null;
  onDeliver: (bundle: Bundle, otp?: string) => Promise<boolean>;
}

function formatCountdown(leaseExpiresAt: number | null, now: number): string {
  if (!leaseExpiresAt) {
    return '00:00';
  }
  const sec = Math.max(0, Math.floor((leaseExpiresAt - now) / 1000));
  const min = Math.floor(sec / 60);
  const rem = sec % 60;
  return `${String(min).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export function ActiveRunsPanel({
  bundles,
  hubs,
  shelters,
  now,
  busyBundleId,
  onDeliver,
}: ActiveRunsPanelProps) {
  const [otpInputs, setOtpInputs] = useState<Record<string, string>>({});

  const claimed = bundles.filter((b) => b.status === 'CLAIMED');
  const hubMap = new Map(hubs.map((h) => [h.id, h]));
  const shelterMap = new Map(shelters.map((s) => [s.id, s]));

  const updateOtpInput = (bundleId: string, raw: string) => {
    const digits = raw.replace(/\D/g, '').slice(0, 4);
    setOtpInputs((prev) => ({ ...prev, [bundleId]: digits }));
  };

  const handleConfirm = async (bundle: Bundle, otp?: string) => {
    const ok = await onDeliver(bundle, otp);
    if (ok) {
      setOtpInputs((prev) => {
        const next = { ...prev };
        delete next[bundle.id];
        return next;
      });
    }
  };

  return (
    <div className="card-body console-body">
      {claimed.length === 0 ? (
        <div className="empty-state">
          <Truck size={18} strokeWidth={1.75} />
          <strong>No packs on the way</strong>
          <span>Claim a pack in Pick Up to start a delivery route.</span>
        </div>
      ) : (
        <div className="bundle-list">
          {claimed.map((bundle) => {
            const hub = hubMap.get(bundle.hubId);
            const shelter = bundle.targetShelterId
              ? shelterMap.get(bundle.targetShelterId)
              : undefined;
            const isExpired =
              bundle.leaseExpiresAt !== null && bundle.leaseExpiresAt <= now;
            const isFullShelter = shelter ? shelter.neededCount === 0 : false;
            const isShortShelter =
              shelter ? shelter.neededCount > 0 && shelter.neededCount < bundle.quantity : false;
            const hasServerOtp = Boolean(bundle.handoverOtp);
            const enteredOtp = otpInputs[bundle.id] ?? '';
            const isBusy = busyBundleId === bundle.id;

            return (
              <div
                key={bundle.id}
                className={`clean-row-card ${isFullShelter ? 'is-reroute' : isExpired ? 'is-expired' : ''}`}
              >
                <div className="run-top">
                  <div style={{ minWidth: 0 }}>
                    <div className="bundle-title">{bundle.title}</div>
                    <div className="run-route">
                      <span>{hub?.name ?? bundle.hubId}</span>
                      <ArrowRight size={12} strokeWidth={1.75} />
                      <strong>{shelter?.name ?? bundle.targetShelterId ?? 'Unassigned'}</strong>
                    </div>
                  </div>

                  <span
                    className={`badge mono ${isExpired ? 'crimson' : 'neutral'}`}
                  >
                    <Clock size={11} strokeWidth={1.75} />
                    {isExpired ? 'Expired' : formatCountdown(bundle.leaseExpiresAt, now)}
                  </span>
                </div>

                <div className="bundle-meta" style={{ marginTop: 0 }}>
                  <span>{bundle.claimedBy ?? 'Volunteer'}</span>
                  <span className="meta-sep">·</span>
                  <span className="mono">
                    {bundle.quantity} {bundle.itemType}
                  </span>
                  {isFullShelter && (
                    <span className="badge crimson">Reroute needed</span>
                  )}
                  {isShortShelter && shelter && (
                    <span className="badge frost">
                      Covers remaining {shelter.neededCount}
                    </span>
                  )}
                </div>

                <div className="run-action-row">
                  {isFullShelter ? (
                    <button
                      type="button"
                      className="btn btn-sm btn-crimson-outline"
                      onClick={() => void handleConfirm(bundle)}
                      disabled={isBusy}
                    >
                      <AlertTriangle size={13} strokeWidth={1.75} />
                      <span>{isBusy ? 'Checking...' : 'Confirm & Reroute'}</span>
                    </button>
                  ) : isExpired ? (
                    <span className="subtle-caption">
                      Pickup timer expired. Reclaim this pack in Pick Up.
                    </span>
                  ) : !hasServerOtp ? (
                    <>
                      <span className="subtle-caption">Waiting for shelter desk OTP</span>
                      <button
                        type="button"
                        className="btn btn-sm btn-emerald"
                        disabled
                      >
                        <CheckCircle2 size={13} strokeWidth={1.75} />
                        <span>Confirm Delivery</span>
                      </button>
                    </>
                  ) : (
                    <>
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={4}
                        className="input otp-input mono"
                        placeholder="4-digit OTP"
                        aria-label={`4-digit handover OTP for ${bundle.title}`}
                        value={enteredOtp}
                        onChange={(e) => updateOtpInput(bundle.id, e.target.value)}
                      />
                      <button
                        type="button"
                        className="btn btn-sm btn-emerald"
                        onClick={() => void handleConfirm(bundle, enteredOtp)}
                        disabled={isBusy || enteredOtp.length !== 4}
                      >
                        <CheckCircle2 size={13} strokeWidth={1.75} />
                        <span>{isBusy ? 'Confirming...' : 'Confirm Delivery'}</span>
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
