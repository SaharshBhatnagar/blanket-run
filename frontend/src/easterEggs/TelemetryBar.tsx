import { Activity, LogOut } from 'lucide-react';
import type { ResponseTelemetry } from '../api/client';

interface TelemetryBarProps {
  visible: boolean;
  telemetry: ResponseTelemetry | null;
  onExit: () => void;
}

export function TelemetryBar({ visible, telemetry, onExit }: TelemetryBarProps) {
  if (!visible) {
    return null;
  }

  return (
    <aside className="telemetry-bar" aria-label="Midnight cold wave telemetry">
      <div className="telemetry-items">
        <span className="badge frost">
          <Activity size={12} strokeWidth={1.75} />
          Midnight Cold Wave
        </span>

        <span className="telemetry-item">
          <span className="telemetry-label">X-Request-Id:</span>
          <span className="telemetry-val">
            {telemetry?.requestId ? telemetry.requestId.slice(0, 18) : 'pending'}
          </span>
        </span>

        <span className="telemetry-item">
          <span className="telemetry-label">X-Store-Mode:</span>
          <span className="telemetry-val">{telemetry?.storeMode ?? 'memory'}</span>
        </span>

        <span className="telemetry-item">
          <span className="telemetry-label">X-Latency-Ms:</span>
          <span className="telemetry-val">
            {telemetry ? `${telemetry.latencyMs.toFixed(1)}ms` : '0.0ms'}
          </span>
        </span>

        {telemetry && (
          <span className="telemetry-item">
            <span className="telemetry-label">Last:</span>
            <span className="telemetry-val">
              {telemetry.method} {telemetry.statusCode}
            </span>
          </span>
        )}
      </div>

      <button
        type="button"
        className="btn btn-xs"
        onClick={onExit}
        style={{
          background: 'rgba(15, 23, 42, 0.9)',
          borderColor: 'rgba(125, 211, 252, 0.5)',
          color: '#e0f2fe',
        }}
      >
        <LogOut size={12} strokeWidth={1.75} />
        <span>Exit Night Mode</span>
      </button>
    </aside>
  );
}
