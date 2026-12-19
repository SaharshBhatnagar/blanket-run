import { ScrollText, X } from 'lucide-react';
import type { Bundle, DispatchEvent, EventType } from '../api/client';

interface ActivityFeedProps {
  open: boolean;
  events: DispatchEvent[];
  bundles: Bundle[];
  onClose: () => void;
}

function formatTime(ts: number): string {
  return new Date(ts).toLocaleTimeString('en-IN', {
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function eventBadgeTone(type: EventType, statusCode: number): string {
  if (statusCode === 409 || type === 'CONFLICT' || type === 'REROUTE_ABORT') {
    return 'crimson';
  }
  if (type === 'DELIVER' || type === 'CLAIM') {
    return 'emerald';
  }
  if (type === 'RECLAIM' || type === 'DEMAND_UPDATE' || type === 'OTP_GENERATED') {
    return 'amber';
  }
  return 'frost';
}

function eventLabel(type: EventType): string {
  switch (type) {
    case 'CLAIM':
      return 'CLAIMED';
    case 'DELIVER':
      return 'DELIVERED';
    case 'CONFLICT':
      return 'BLOCKED';
    case 'REROUTE':
      return 'REROUTED';
    case 'REROUTE_ABORT':
      return 'REROUTE';
    case 'OTP_GENERATED':
      return 'CODE ISSUED';
    case 'RECLAIM':
      return 'RECLAIMED';
    case 'DEMAND_UPDATE':
      return 'DEMAND';
    case 'RESET':
      return 'RESET';
  }
}

function sanitizeEventMessage(raw: string, bundleTitleMap: Map<string, string>): string {
  return raw
    .replace(/\s*\[v\d+\]/gi, '')
    .replace(/Optimistic lock conflict on\s+/gi, 'Duplicate claim blocked on ')
    .replace(/Transaction aborted:\s*/gi, '')
    .replace(/Delivery aborted for\s+/gi, 'Delivery paused for ')
    .replace(/:\s*expected version v\d+,\s*current is v\d+\./gi, ' because another volunteer claimed it first.')
    .replace(/\bbnd-\d+\b/gi, (match) => bundleTitleMap.get(match) ?? 'a relief pack')
    .replace(/\s*\(marked full\)/gi, ' (marked full)')
    .replace(/\s{2,}/g, ' ')
    .replace(/\s+\./g, '.')
    .trim();
}

export function ActivityFeed({ open, events, bundles, onClose }: ActivityFeedProps) {
  if (!open) {
    return null;
  }

  const bundleTitleMap = new Map(bundles.map((b) => [b.id, b.title]));

  return (
    <div
      className="drawer-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="activity-drawer-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="drawer-panel activity-drawer-panel">
        <div className="drawer-header">
          <div>
            <h2
              id="activity-drawer-title"
              className="modal-title"
              style={{ color: 'var(--ink-primary)' }}
            >
              <ScrollText size={18} strokeWidth={1.75} color="var(--frost-strong)" />
              <span>Live Activity</span>
            </h2>
            <p className="card-subtitle" style={{ marginTop: 4 }}>
              Recent pickups, codes, reroutes, blocked duplicates, and deliveries
            </p>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close activity drawer">
            <X size={16} strokeWidth={1.75} />
          </button>
        </div>

        <div className="activity-drawer-body">
          {events.length === 0 ? (
            <div className="empty-state" style={{ margin: 16 }}>
              <span>No activity recorded yet.</span>
            </div>
          ) : (
            <div className="ledger-list">
              {events.map((event) => {
                const tone = eventBadgeTone(event.type, event.statusCode);
                return (
                  <div key={event.id} className="activity-item">
                    <div className="activity-item-top">
                      <span className={`badge ${tone}`}>{eventLabel(event.type)}</span>
                      <span className="ledger-time mono">{formatTime(event.timestamp)}</span>
                    </div>
                    <div className="ledger-msg">
                      {sanitizeEventMessage(event.message, bundleTitleMap)}
                    </div>
                    <div className="activity-actor">{event.actor}</div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
