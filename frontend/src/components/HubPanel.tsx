import { CheckCircle2, Clock, Package, Send, ShieldCheck } from 'lucide-react';
import type { Bundle, Hub, Shelter } from '../api/client';
import type { UserRole } from './Header';

interface HubPanelProps {
  hubs: Hub[];
  bundles: Bundle[];
  shelters: Shelter[];
  role: UserRole;
  selectedHubId: string | null;
  volunteerName: string;
  targetShelterId: string;
  busyBundleId: string | null;
  now: number;
  onSwitchRole: (role: UserRole) => void;
  onSelectHub: (hubId: string | null) => void;
  onVolunteerNameChange: (value: string) => void;
  onTargetShelterChange: (shelterId: string) => void;
  onClaim: (bundle: Bundle) => void;
}

function formatLease(leaseExpiresAt: number | null, now: number): string {
  if (!leaseExpiresAt) {
    return '00:00';
  }
  const sec = Math.max(0, Math.floor((leaseExpiresAt - now) / 1000));
  const min = Math.floor(sec / 60);
  const rem = sec % 60;
  return `${String(min).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

function compactShelterName(name: string): string {
  return name
    .replace(/\s+Rain Basera$/i, '')
    .replace(/\s+Night Shelter$/i, '')
    .replace(/\s+Footover Relief Camp$/i, ' Camp')
    .replace(/\s+Transit Camp$/i, '');
}

export function HubPanel({
  hubs,
  bundles,
  shelters,
  role,
  selectedHubId,
  volunteerName,
  targetShelterId,
  busyBundleId,
  now,
  onSwitchRole,
  onSelectHub,
  onVolunteerNameChange,
  onTargetShelterChange,
  onClaim,
}: HubPanelProps) {
  const isShelterRole = role === 'shelter';
  const hubMap = new Map(hubs.map((h) => [h.id, h]));
  const shelterMap = new Map(shelters.map((s) => [s.id, s]));

  const filteredBundles = selectedHubId
    ? bundles.filter((b) => b.hubId === selectedHubId)
    : bundles;

  const sortedBundles = [...filteredBundles].sort((a, b) => {
    const rank = { OPEN: 0, CLAIMED: 1, DELIVERED: 2 };
    if (rank[a.status] !== rank[b.status]) {
      return rank[a.status] - rank[b.status];
    }
    return a.id.localeCompare(b.id);
  });

  return (
    <div className="card-body">
      {isShelterRole && (
        <div className="role-notice amber">
          <span>Viewing as Shelter Desk.</span>
          <button
            type="button"
            className="btn btn-xs btn-frost"
            onClick={() => onSwitchRole('volunteer')}
          >
            Switch to Volunteer
          </button>
        </div>
      )}

      <div className="form-bar">
        <div className="field">
          <label htmlFor="volunteer-name-input">Volunteer Name</label>
          <input
            id="volunteer-name-input"
            className="input"
            type="text"
            value={volunteerName}
            onChange={(e) => onVolunteerNameChange(e.target.value)}
            placeholder="Aarav (Volunteer)"
            disabled={isShelterRole}
          />
        </div>
        <div className="field">
          <label htmlFor="target-shelter-select">Target Shelter</label>
          <select
            id="target-shelter-select"
            className="select"
            value={targetShelterId}
            onChange={(e) => onTargetShelterChange(e.target.value)}
            disabled={isShelterRole}
            title={
              shelterMap.get(targetShelterId)
                ? `${shelterMap.get(targetShelterId)!.name} (${shelterMap.get(targetShelterId)!.neededCount} needed, ${shelterMap.get(targetShelterId)!.nightTempC}°C)`
                : undefined
            }
          >
            {shelters.map((shelter) => (
              <option key={shelter.id} value={shelter.id}>
                {compactShelterName(shelter.name)} ({shelter.neededCount} needed, {shelter.nightTempC}°C)
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="chip-row">
        <button
          type="button"
          className={`filter-chip ${selectedHubId === null ? 'active' : ''}`}
          onClick={() => onSelectHub(null)}
        >
          All Hubs ({bundles.length})
        </button>
        {hubs.map((hub) => {
          const openCount = bundles.filter(
            (b) => b.hubId === hub.id && b.status === 'OPEN',
          ).length;
          return (
            <button
              key={hub.id}
              type="button"
              className={`filter-chip ${selectedHubId === hub.id ? 'active' : ''}`}
              onClick={() => onSelectHub(hub.id)}
            >
              {hub.name.split(' ')[0]} ({openCount})
            </button>
          );
        })}
      </div>

      <div className="bundle-list">
        {sortedBundles.map((bundle) => {
          const hub = hubMap.get(bundle.hubId);
          const targetShelter = bundle.targetShelterId
            ? shelterMap.get(bundle.targetShelterId)
            : undefined;
          const deliveredShelter = bundle.deliveredToShelterId
            ? shelterMap.get(bundle.deliveredToShelterId)
            : undefined;
          const isExpired =
            bundle.status === 'CLAIMED' &&
            bundle.leaseExpiresAt !== null &&
            bundle.leaseExpiresAt <= now;
          const needsReroute =
            bundle.status === 'CLAIMED' &&
            targetShelter !== undefined &&
            targetShelter.neededCount === 0;
          const isBusy = busyBundleId === bundle.id;

          const cardState =
            bundle.status === 'OPEN'
              ? 'open'
              : bundle.status === 'DELIVERED'
                ? 'delivered'
                : needsReroute
                  ? 'reroute'
                  : 'claimed';

          return (
            <div key={bundle.id} className={`bundle-card ${cardState}`}>
              <div className="bundle-head">
                <div>
                  <h3 className="bundle-title">{bundle.title}</h3>
                  <div className="bundle-meta">
                    <span>{hub?.name ?? bundle.hubId}</span>
                    <span className="mono">
                      {bundle.quantity} {bundle.itemType}
                    </span>
                  </div>
                </div>

                <div className="bundle-badges">
                  {bundle.status === 'OPEN' && (
                    <span className="badge frost">
                      <Package size={11} strokeWidth={1.75} />
                      READY
                    </span>
                  )}
                  {bundle.status === 'CLAIMED' && (
                    <span className={`badge ${needsReroute || isExpired ? 'crimson' : 'amber'}`}>
                      <Clock size={11} strokeWidth={1.75} />
                      {needsReroute ? 'REROUTE' : isExpired ? 'EXPIRED' : 'ON THE WAY'}
                    </span>
                  )}
                  {bundle.status === 'DELIVERED' && (
                    <span className="badge emerald">
                      <CheckCircle2 size={11} strokeWidth={1.75} />
                      DELIVERED
                    </span>
                  )}
                </div>
              </div>

              <div className="bundle-actions">
                <div className="bundle-meta" style={{ marginTop: 0 }}>
                  {bundle.status === 'OPEN' && (
                    <span>
                      Lead: <strong>{hub?.volunteerLead ?? 'Coordinator'}</strong>
                    </span>
                  )}
                  {bundle.status === 'CLAIMED' && (
                    <span>
                      Picked up by <strong>{bundle.claimedBy}</strong> for{' '}
                      <strong>{targetShelter?.name ?? bundle.targetShelterId}</strong> (
                      <span className="mono">
                        {isExpired ? 'expired' : formatLease(bundle.leaseExpiresAt, now)}
                      </span>
                      )
                    </span>
                  )}
                  {bundle.status === 'DELIVERED' && (
                    <span>
                      Delivered to{' '}
                      <strong>{deliveredShelter?.name ?? bundle.deliveredToShelterId}</strong>
                    </span>
                  )}
                </div>

                {bundle.status === 'OPEN' && (
                  <button
                    type="button"
                    className="btn btn-sm btn-frost"
                    onClick={() => onClaim(bundle)}
                    disabled={isBusy || !targetShelterId || isShelterRole}
                  >
                    <ShieldCheck size={14} strokeWidth={1.75} />
                    <span>{isBusy ? 'Claiming...' : 'Claim Pack'}</span>
                  </button>
                )}

                {bundle.status === 'CLAIMED' && isExpired && (
                  <button
                    type="button"
                    className="btn btn-sm btn-amber-outline"
                    onClick={() => onClaim(bundle)}
                    disabled={isBusy || !targetShelterId || isShelterRole}
                  >
                    <Send size={14} strokeWidth={1.75} />
                    <span>{isBusy ? 'Reclaiming...' : 'Reclaim Pack'}</span>
                  </button>
                )}

                {bundle.status === 'CLAIMED' && !isExpired && (
                  <span className="muted-status-note">
                    On the way. Confirm in Active Deliveries.
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
