import { ScrollText } from 'lucide-react';
import type { DispatchEvent, EventType } from '../api/client';

interface ActivityFeedProps {
  events: DispatchEvent[];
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
  if (type === 'DEMAND_UPDATE') {
    return 'DEMAND';
  }
  if (type === 'REROUTE_ABORT') {
    return 'REROUTE ABORT';
  }
  return type;
}

export function ActivityFeed({ events }: ActivityFeedProps) {
  return (
    <section className="card">
      <div className="card-header">
        <div className="card-title-group">
          <ScrollText size={18} strokeWidth={1.75} color="var(--frost-strong)" />
          <div>
            <h2 className="card-title">Atomic Event Ledger</h2>
            <p className="card-subtitle">
              Chronological audit log of claims, 409 conflicts, demand shifts, and deliveries
            </p>
          </div>
        </div>
        <span className="badge neutral mono">
          {events.length} {events.length === 1 ? 'event' : 'events'}
        </span>
      </div>

      {events.length === 0 ? (
        <div className="card-body">
          <div className="empty-state">
            <span>No dispatch events recorded yet.</span>
          </div>
        </div>
      ) : (
        <div className="ledger-list">
          {events.map((event) => {
            const tone = eventBadgeTone(event.type, event.statusCode);
            return (
              <div key={event.id} className="ledger-row">
                <span className="ledger-time mono">{formatTime(event.timestamp)}</span>
                <span className={`badge mono ${tone}`}>{event.statusCode}</span>
                <span className={`badge ${tone}`}>{eventLabel(event.type)}</span>
                <span className="ledger-msg">{event.message}</span>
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
