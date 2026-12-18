import { ScrollText } from 'lucide-react';
import type { Bundle, DispatchEvent, EventType } from '../api/client';

interface ActivityFeedProps {
  events: DispatchEvent[];
  bundles: Bundle[];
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
  if (type === 'RECLAIM' || type === 'DEMAND_UPDATE') {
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
    case 'REROUTE_ABORT':
      return 'REROUTE';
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

export function ActivityFeed({ events, bundles }: ActivityFeedProps) {
  const bundleTitleMap = new Map(bundles.map((b) => [b.id, b.title]));

  return (
    <section className="card">
      <div className="card-header">
        <div className="card-title-group">
          <ScrollText size={18} strokeWidth={1.75} color="var(--frost-strong)" />
          <div>
            <h2 className="card-title">Live Activity</h2>
            <p className="card-subtitle">
              Recent pickups, blocked duplicates, demand updates, and deliveries
            </p>
          </div>
        </div>
        <span className="badge neutral mono">
          {events.length} {events.length === 1 ? 'update' : 'updates'}
        </span>
      </div>

      {events.length === 0 ? (
        <div className="card-body">
          <div className="empty-state">
            <span>No activity recorded yet.</span>
          </div>
        </div>
      ) : (
        <div className="ledger-list">
          {events.map((event) => {
            const tone = eventBadgeTone(event.type, event.statusCode);
            return (
              <div key={event.id} className="ledger-row">
                <span className="ledger-time mono">{formatTime(event.timestamp)}</span>
                <span className={`badge ${tone}`}>{eventLabel(event.type)}</span>
                <span className="ledger-msg">
                  {sanitizeEventMessage(event.message, bundleTitleMap)}
                </span>
                <span className="ledger-actor" title={event.actor}>
                  {event.actor}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
