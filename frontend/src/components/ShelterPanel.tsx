import { AlertTriangle, CheckCircle2, Minus, Plus, ThermometerSnowflake } from 'lucide-react';
import type { Bundle, Shelter } from '../api/client';
import type { UserRole } from './Header';

interface ShelterPanelProps {
  shelters: Shelter[];
  bundles: Bundle[];
  role: UserRole;
  selectedShelterId: string | null;
  busyShelterId: string | null;
  onSwitchRole: (role: UserRole) => void;
  onUpdateDemand: (shelterId: string, nextNeeded: number) => void;
}

function urgencyScore(shelter: Shelter): number {
  if (shelter.neededCount <= 0) {
    return 0;
  }
  const coldFactor = Math.max(0, 10 - shelter.nightTempC) * 8;
  const needFactor = shelter.neededCount * 2;
  return Math.round(coldFactor + needFactor);
}

export function ShelterPanel({
  shelters,
  bundles,
  role,
  selectedShelterId,
  busyShelterId,
  onSwitchRole,
  onUpdateDemand,
}: ShelterPanelProps) {
  const isVolunteerRole = role === 'volunteer';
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
    <div className="card-body">
      {isVolunteerRole && (
        <div className="role-notice frost">
          <span>Viewing as Volunteer.</span>
          <button
            type="button"
            className="btn btn-xs btn-amber-outline"
            onClick={() => onSwitchRole('shelter')}
          >
            Switch to Shelter Desk
          </button>
        </div>
      )}

      <div className="shelter-list">
        {sortedShelters.map((shelter) => {
          const score = urgencyScore(shelter);
          const isFull = shelter.neededCount === 0;
          const isCritical = !isFull && (shelter.nightTempC <= 4 || shelter.neededCount >= 30);
          const isUrgent = !isFull && !isCritical;
          const isBusy = busyShelterId === shelter.id;
          const incomingBundles = bundles.filter(
            (b) => b.status === 'CLAIMED' && b.targetShelterId === shelter.id,
          );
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
              className={`shelter-card ${isFull ? 'full' : isCritical ? 'critical' : isUrgent ? 'urgent' : ''} ${selectedShelterId === shelter.id ? 'selected' : ''}`}
            >
              <div className="shelter-head">
                <div>
                  <h3 className="shelter-name">{shelter.name}</h3>
                  <div className="shelter-sub">
                    {shelter.area} · Desk: <strong>{shelter.contactPerson}</strong>
                  </div>
                </div>
                <div className="bundle-badges">
                  <span
                    className={`badge mono ${shelter.nightTempC <= 4 ? 'crimson' : 'frost'}`}
                  >
                    <ThermometerSnowflake size={11} strokeWidth={1.75} />
                    {shelter.nightTempC}°C
                  </span>
                  {isFull ? (
                    <span className="badge emerald">
                      <CheckCircle2 size={11} strokeWidth={1.75} />
                      FULL
                    </span>
                  ) : (
                    <span className={`badge mono ${isCritical ? 'crimson' : 'amber'}`}>
                      Priority {score}
                    </span>
                  )}
                </div>
              </div>

              <div className="demand-bar-track">
                <div
                  className="demand-bar-fill"
                  style={{ width: `${isFull ? 100 : Math.max(6, fillRatio)}%`, background: barColor }}
                />
              </div>

              <div className="shelter-stats-row">
                <span>
                  Still needed:{' '}
                  <strong className="mono">
                    {shelter.neededCount} / {shelter.totalCapacity}
                  </strong>
                </span>
                {incomingBundles.length > 0 && (
                  <span className={`badge ${isFull ? 'crimson' : 'frost'}`}>
                    {isFull && <AlertTriangle size={11} strokeWidth={1.75} />}
                    {incomingBundles.length} pack{incomingBundles.length === 1 ? '' : 's'} on the way
                  </span>
                )}
              </div>

              {!isVolunteerRole && (
                <div className="shelter-controls">
                  <button
                    type="button"
                    className="btn btn-xs"
                    onClick={() =>
                      onUpdateDemand(shelter.id, Math.max(0, shelter.neededCount - 10))
                    }
                    disabled={isBusy || shelter.neededCount === 0}
                  >
                    <Minus size={12} strokeWidth={1.75} />
                    <span>10</span>
                  </button>
                  <button
                    type="button"
                    className="btn btn-xs"
                    onClick={() =>
                      onUpdateDemand(
                        shelter.id,
                        Math.min(shelter.totalCapacity, shelter.neededCount + 10),
                      )
                    }
                    disabled={isBusy || shelter.neededCount >= shelter.totalCapacity}
                  >
                    <Plus size={12} strokeWidth={1.75} />
                    <span>10</span>
                  </button>
                  <button
                    type="button"
                    className="btn btn-xs btn-crimson-outline"
                    onClick={() => onUpdateDemand(shelter.id, 0)}
                    disabled={isBusy || shelter.neededCount === 0}
                  >
                    <AlertTriangle size={12} strokeWidth={1.75} />
                    <span>Mark Full (No Need)</span>
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
