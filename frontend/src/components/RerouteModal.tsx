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
              <span>409 Transactional Abort: Reroute Required</span>
            </h2>
            <p className="card-subtitle" style={{ marginTop: 4, color: 'var(--crimson-ink)' }}>
              Bundle <strong className="mono">{bundle.id}</strong> ({bundle.quantity}{' '}
              {bundle.itemType}) stayed safely locked to {bundle.claimedBy}.
            </p>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close modal">
            <X size={16} strokeWidth={1.75} />
          </button>
        </div>

        <div className="modal-body">
          <div className="banner error" style={{ boxShadow: 'none' }}>
            <span>{errorMessage}</span>
          </div>

          <div style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--ink-secondary)' }}>
            Ranked Alternate Shelters (Atomic Reroute Targets)
          </div>

          {suggestions.length === 0 ? (
            <div className="empty-state">
              <span>No alternate shelters currently report unmet need.</span>
              <span>Increase a shelter demand counter and retry delivery.</span>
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
                        {suggestion.canFitFullBundle ? 'Full Fit' : 'Partial Fit'}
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
                      <span className="mono">Score {suggestion.urgencyScore}</span>
                    </div>
                  </div>

                  <button
                    type="button"
                    className={`btn btn-sm ${idx === 0 ? 'btn-emerald' : 'btn-frost'}`}
                    onClick={() => onRerouteDeliver(suggestion.shelterId)}
                    disabled={busy || !suggestion.canFitFullBundle}
                    title={
                      suggestion.canFitFullBundle
                        ? 'Commit atomic delivery to this shelter'
                        : 'Shelter unmet need is lower than bundle size'
                    }
                  >
                    <span>{busy ? 'Routing...' : 'Reroute & Deliver Now'}</span>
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
