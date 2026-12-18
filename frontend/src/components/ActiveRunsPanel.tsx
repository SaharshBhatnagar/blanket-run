import { AlertTriangle, ArrowRight, CheckCircle2, Clock, Truck } from 'lucide-react';
import type { Bundle, Hub, Shelter } from '../api/client';

interface ActiveRunsPanelProps {
  bundles: Bundle[];
  hubs: Hub[];
  shelters: Shelter[];
  now: number;
  busyBundleId: string | null;
  onDeliver: (bundle: Bundle) => void;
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
  const claimed = bundles.filter((b) => b.status === 'CLAIMED');
  const hubMap = new Map(hubs.map((h) => [h.id, h]));
  const shelterMap = new Map(shelters.map((s) => [s.id, s]));

  return (
    <section className="card">
      <div className="card-header">
        <div className="card-title-group">
          <Truck size={18} strokeWidth={1.75} color="var(--amber-strong)" />
          <div>
            <h2 className="card-title">Active Transit Runs</h2>
            <p className="card-subtitle">
              Live lease timers and one-click atomic delivery confirmation
            </p>
          </div>
        </div>
        <span className={`badge mono ${claimed.length > 0 ? 'amber' : 'neutral'}`}>
          {claimed.length} in transit
        </span>
      </div>

      <div className="card-body">
        {claimed.length === 0 ? (
          <div className="empty-state">
            <Truck size={20} strokeWidth={1.75} />
            <strong>No active transit leases right now</strong>
            <span>Claim an open bundle in the right console to launch a route arc.</span>
          </div>
        ) : (
          <div className="runs-list">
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
              const isBusy = busyBundleId === bundle.id;

              return (
                <div
                  key={bundle.id}
                  className={`run-item ${isFullShelter ? 'reroute' : isExpired || isShortShelter ? 'expired' : ''}`}
                >
                  <div className="run-top">
                    <div>
                      <div className="run-title">
                        <span className="mono">{bundle.id}</span>
                        <span>{bundle.title}</span>
                        <span className="badge neutral mono">v{bundle.version}</span>
                      </div>
                      <div className="run-route">
                        <span>{hub?.name ?? bundle.hubId}</span>
                        <ArrowRight size={13} strokeWidth={1.75} />
                        <strong>{shelter?.name ?? bundle.targetShelterId ?? 'Unassigned'}</strong>
                      </div>
                    </div>

                    <span
                      className={`badge mono ${isExpired ? 'crimson' : 'amber'}`}
                    >
                      <Clock size={11} strokeWidth={1.75} />
                      {isExpired ? 'EXPIRED' : formatCountdown(bundle.leaseExpiresAt, now)}
                    </span>
                  </div>

                  <div className="run-bottom">
                    <div className="bundle-meta" style={{ marginTop: 0 }}>
                      <span>
                        Carrier: <strong>{bundle.claimedBy ?? 'Volunteer'}</strong>
                      </span>
                      <span className="mono">
                        {bundle.quantity} {bundle.itemType}
                      </span>
                      {isFullShelter && (
                        <span className="badge crimson">
                          <AlertTriangle size={11} strokeWidth={1.75} />
                          Reroute Needed
                        </span>
                      )}
                      {isShortShelter && shelter && (
                        <span className="badge amber">
                          Only {shelter.neededCount} needed
                        </span>
                      )}
                    </div>

                    <button
                      type="button"
                      className={`btn btn-sm ${isFullShelter ? 'btn-crimson-outline' : 'btn-emerald'}`}
                      onClick={() => onDeliver(bundle)}
                      disabled={isBusy}
                    >
                      {isFullShelter ? (
                        <AlertTriangle size={14} strokeWidth={1.75} />
                      ) : (
                        <CheckCircle2 size={14} strokeWidth={1.75} />
                      )}
                      <span>
                        {isBusy
                          ? 'Committing...'
                          : isFullShelter
                            ? 'Confirm & Trigger Reroute'
                            : 'Confirm Delivery'}
                      </span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
