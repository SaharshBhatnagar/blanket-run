import { AlertTriangle, ArrowRight, ThermometerSnowflake, X } from 'lucide-react';
import type { Bundle, RerouteSuggestion } from '../api/client';

interface RerouteModalProps {
  bundle: Bundle;
  errorMessage: string;
  suggestions: RerouteSuggestion[];
  busy: boolean;
  onRerouteDeliver: (shelterId: string) => void;
  onClose: () => void;
}

function cleanMessage(raw: string): string {
  return raw.replace(/^Transaction aborted:\s*/i, '').trim();
}

export function RerouteModal({
  bundle,
  errorMessage,
  suggestions,
  busy,
  onRerouteDeliver,
  onClose,
}: RerouteModalProps) {
  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="reroute-title">
      <div className="modal-card">
        <div className="modal-header">
          <div>
            <h2 id="reroute-title" className="modal-title">
              <AlertTriangle size={19} strokeWidth={1.75} />
              <span>Shelter Full: Reroute Needed</span>
            </h2>
            <p className="card-subtitle" style={{ marginTop: 4, color: 'var(--crimson-ink)' }}>
              {bundle.title} ({bundle.quantity} {bundle.itemType}) is still reserved for{' '}
              {bundle.claimedBy}.
            </p>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close modal">
            <X size={16} strokeWidth={1.75} />
          </button>
        </div>

        <div className="modal-body">
          <div className="banner-inline">
            <span>{cleanMessage(errorMessage)}</span>
          </div>

          <div style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--ink-secondary)' }}>
            Suggested Nearby Shelters
          </div>

          {suggestions.length === 0 ? (
            <div className="empty-state">
              <span>No nearby shelters currently need items.</span>
              <span>Update a shelter need count and try again.</span>
            </div>
          ) : (
            <div className="suggestion-list">
              {suggestions.map((suggestion, idx) => (
                <div
                  key={suggestion.shelterId}
                  className={`suggestion-card ${idx === 0 ? 'top' : ''}`}
                >
                  <div style={{ minWidth: 0 }}>
                    <div className="run-title">
                      <span>{suggestion.name}</span>
                      {idx === 0 && <span className="badge amber">Best Match</span>}
                      <span
                        className={`badge mono ${suggestion.canFitFullBundle ? 'emerald' : 'neutral'}`}
                      >
                        {suggestion.canFitFullBundle ? 'Can take all' : 'Needs fewer'}
                      </span>
                    </div>
                    <div className="bundle-meta">
                      <span>{suggestion.area}</span>
                      <span className="mono">
                        <ThermometerSnowflake
                          size={11}
                          strokeWidth={1.75}
                          style={{ verticalAlign: '-1px', marginRight: 2 }}
                        />
                        {suggestion.nightTempC}°C
                      </span>
                      <span className="mono">{suggestion.neededCount} needed</span>
                      <span className="mono">Priority {suggestion.urgencyScore}</span>
                    </div>
                  </div>

                  <button
                    type="button"
                    className={`btn btn-sm ${idx === 0 ? 'btn-emerald' : 'btn-frost'}`}
                    onClick={() => onRerouteDeliver(suggestion.shelterId)}
                    disabled={busy || !suggestion.canFitFullBundle}
                    title={
                      suggestion.canFitFullBundle
                        ? 'Deliver this pack to the selected shelter'
                        : 'This shelter needs fewer items than the pack holds'
                    }
                  >
                    <span>{busy ? 'Routing...' : 'Reroute & Deliver'}</span>
                    <ArrowRight size={14} strokeWidth={1.75} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
