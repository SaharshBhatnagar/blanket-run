import { useState } from 'react';
import { ChevronDown, ChevronUp, Package, Send, ShieldCheck } from 'lucide-react';
import type { Bundle, Hub, Shelter } from '../api/client';

interface HubPanelProps {
  hubs: Hub[];
  bundles: Bundle[];
  shelters: Shelter[];
  selectedHubId: string | null;
  volunteerName: string;
  targetShelterId: string;
  busyBundleId: string | null;
  now: number;
  onSelectHub: (hubId: string | null) => void;
  onVolunteerNameChange: (value: string) => void;
  onTargetShelterChange: (shelterId: string) => void;
  onClaim: (bundle: Bundle) => void;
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
  selectedHubId,
  volunteerName,
  targetShelterId,
  busyBundleId,
  now,
  onSelectHub,
  onVolunteerNameChange,
  onTargetShelterChange,
  onClaim,
}: HubPanelProps) {
  const [showDelivered, setShowDelivered] = useState(false);

  const hubMap = new Map(hubs.map((h) => [h.id, h]));
  const shelterMap = new Map(shelters.map((s) => [s.id, s]));

  const filteredBundles = selectedHubId
    ? bundles.filter((b) => b.hubId === selectedHubId)
    : bundles;

  const readyOrExpired = filteredBundles
    .filter((b) => {
      if (b.status === 'OPEN') {
        return true;
      }
      return (
        b.status === 'CLAIMED' &&
        b.leaseExpiresAt !== null &&
        b.leaseExpiresAt <= now
      );
    })
    .sort((a, b) => {
      if (a.status !== b.status) {
        return a.status === 'OPEN' ? -1 : 1;
      }
      return a.id.localeCompare(b.id);
    });

  const deliveredBundles = filteredBundles.filter((b) => b.status === 'DELIVERED');

  return (
    <div className="card-body console-body">
      <div className="form-bar">
        <div className="field">
          <label htmlFor="volunteer-name-input">Volunteer</label>
          <input
            id="volunteer-name-input"
            className="input"
            type="text"
            value={volunteerName}
            onChange={(e) => onVolunteerNameChange(e.target.value)}
            placeholder="Aarav (Volunteer)"
          />
        </div>
        <div className="field">
          <label htmlFor="target-shelter-select">Drop-off Shelter</label>
          <select
            id="target-shelter-select"
            className="select"
            value={targetShelterId}
            onChange={(e) => onTargetShelterChange(e.target.value)}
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
          All Hubs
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
        {readyOrExpired.length === 0 ? (
          <div className="empty-state">
            <Package size={18} strokeWidth={1.75} />
            <strong>No packs waiting at this hub</strong>
            <span>Check On the Way for active drops or pick another hub.</span>
          </div>
        ) : (
          readyOrExpired.map((bundle) => {
            const hub = hubMap.get(bundle.hubId);
            const isExpired = bundle.status === 'CLAIMED';
            const isBusy = busyBundleId === bundle.id;

            return (
              <div
                key={bundle.id}
                className={`clean-row-card ${isExpired ? 'is-expired' : ''}`}
              >
                <div className="bundle-head">
                  <div style={{ minWidth: 0 }}>
                    <h3 className="bundle-title">{bundle.title}</h3>
                    <div className="bundle-meta">
                      <span>{hub?.name ?? bundle.hubId}</span>
                      <span className="meta-sep">·</span>
                      <span className="mono">
                        {bundle.quantity} {bundle.itemType}
                      </span>
                    </div>
                  </div>

                  {isExpired && (
                    <span className="badge crimson">Expired</span>
                  )}
                </div>

                <div className="bundle-actions">
                  <span className="subtle-caption">
                    {isExpired
                      ? `Previous hold by ${bundle.claimedBy ?? 'volunteer'} expired`
                      : `Lead: ${hub?.volunteerLead ?? 'Coordinator'}`}
                  </span>

                  <button
                    type="button"
                    className={`btn btn-sm ${isExpired ? 'btn-amber-outline' : 'btn-frost'}`}
                    onClick={() => onClaim(bundle)}
                    disabled={isBusy || !targetShelterId}
                  >
                    {isExpired ? (
                      <Send size={13} strokeWidth={1.75} />
                    ) : (
                      <ShieldCheck size={13} strokeWidth={1.75} />
                    )}
                    <span>
                      {isBusy
                        ? isExpired
                          ? 'Reclaiming...'
                          : 'Claiming...'
                        : isExpired
                          ? 'Reclaim Pack'
                          : 'Claim Pack'}
                    </span>
                  </button>
                </div>
              </div>
            );
          })
        )}

        {deliveredBundles.length > 0 && (
          <div className="collapsible-section">
            <button
              type="button"
              className="collapsible-toggle"
              onClick={() => setShowDelivered((prev) => !prev)}
              aria-expanded={showDelivered}
            >
              <span>
                {showDelivered ? 'Hide' : 'Show'} delivered ({deliveredBundles.length})
              </span>
              {showDelivered ? (
                <ChevronUp size={14} strokeWidth={1.75} />
              ) : (
                <ChevronDown size={14} strokeWidth={1.75} />
              )}
            </button>

            {showDelivered && (
              <div className="delivered-list">
                {deliveredBundles.map((bundle) => {
                  const deliveredShelter = bundle.deliveredToShelterId
                    ? shelterMap.get(bundle.deliveredToShelterId)
                    : undefined;
                  return (
                    <div key={bundle.id} className="delivered-row">
                      <div style={{ minWidth: 0 }}>
                        <div className="delivered-title">{bundle.title}</div>
                        <div className="subtle-caption">
                          {bundle.quantity} {bundle.itemType} to{' '}
                          {deliveredShelter?.name ?? bundle.deliveredToShelterId}
                        </div>
                      </div>
                      <span className="badge emerald">Delivered</span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
