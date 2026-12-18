import { Database, Lock, RefreshCw, RotateCcw, Snowflake } from 'lucide-react';

interface HeaderProps {
  cityTempC: number;
  storeMode: string;
  midnightMode: boolean;
  syncing: boolean;
  resetting: boolean;
  onSync: () => void;
  onReset: () => void;
  onWeatherTap: () => void;
  onLockTap: () => void;
}

function BlanketRunLogo() {
  return (
    <svg
      width="42"
      height="42"
      viewBox="0 0 48 48"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <defs>
        <clipPath id="br-left-half">
          <rect x="0" y="0" width="24" height="48" />
        </clipPath>
        <clipPath id="br-right-half">
          <rect x="24" y="0" width="24" height="48" />
        </clipPath>
        <linearGradient id="br-frost-bg" x1="6" y1="4" x2="24" y2="44" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#0284C7" />
          <stop offset="100%" stopColor="#38BDF8" />
        </linearGradient>
        <linearGradient id="br-amber-bg" x1="24" y1="4" x2="42" y2="44" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#D97706" />
          <stop offset="100%" stopColor="#F59E0B" />
        </linearGradient>
      </defs>
      <path
        d="M24 3L42 13.5V34.5L24 45L6 34.5V13.5L24 3Z"
        fill="url(#br-frost-bg)"
        clipPath="url(#br-left-half)"
      />
      <path
        d="M24 3L42 13.5V34.5L24 45L6 34.5V13.5L24 3Z"
        fill="url(#br-amber-bg)"
        clipPath="url(#br-right-half)"
      />
      <path
        d="M24 3L42 13.5V34.5L24 45L6 34.5V13.5L24 3Z"
        stroke="rgba(255,255,255,0.65)"
        strokeWidth="1.5"
      />
      <line x1="24" y1="8" x2="24" y2="40" stroke="rgba(255,255,255,0.45)" strokeWidth="1.2" />
      <g clipPath="url(#br-left-half)" stroke="#FFFFFF" strokeWidth="2.1" strokeLinecap="round">
        <line x1="24" y1="13" x2="24" y2="35" />
        <line x1="14.5" y1="18.5" x2="24" y2="24" />
        <line x1="14.5" y1="29.5" x2="24" y2="24" />
        <line x1="18.5" y1="16" x2="21.5" y2="19.5" />
        <line x1="18.5" y1="32" x2="21.5" y2="28.5" />
        <line x1="14.5" y1="24" x2="18.5" y2="24" />
      </g>
      <g clipPath="url(#br-right-half)">
        <path
          d="M24 13.5C27.2 16.4 31.8 20.4 31.8 26.2C31.8 30.8 28.4 34.2 24 34.2V13.5Z"
          fill="#FFFFFF"
          fillOpacity="0.96"
        />
        <path
          d="M24 21C25.8 22.8 28 24.9 28 27.6C28 29.8 26.3 31.5 24 31.5V21Z"
          fill="#D97706"
          fillOpacity="0.55"
        />
      </g>
    </svg>
  );
}

export function Header({
  cityTempC,
  storeMode,
  midnightMode,
  syncing,
  resetting,
  onSync,
  onReset,
  onWeatherTap,
  onLockTap,
}: HeaderProps) {
  const isDynamo = storeMode.toLowerCase().includes('dynamo');

  return (
    <header className="top-header">
      <div className="brand-group">
        <BlanketRunLogo />
        <div>
          <h1 className="brand-title">BlanketRun</h1>
          <p className="brand-subtitle">Delhi-NCR Winter Relief Atomic Dispatch</p>
        </div>
      </div>

      <div className="header-controls">
        <button
          type="button"
          className={`status-pill clickable ${midnightMode ? 'amber' : 'frost'}`}
          onClick={onWeatherTap}
          title="Cold Wave Telemetry"
        >
          <Snowflake size={14} strokeWidth={1.75} />
          <span className="mono">{cityTempC}°C</span>
          <span>Cold Wave · Delhi NCR</span>
        </button>

        <button
          type="button"
          className="status-pill clickable emerald"
          onClick={onLockTap}
          title="Optimistic Concurrency Guard"
        >
          <Lock size={14} strokeWidth={1.75} />
          <span>Atomic Lock</span>
        </button>

        <span className={`status-pill ${isDynamo ? 'amber' : 'frost'}`}>
          <span className="pill-dot" />
          <Database size={13} strokeWidth={1.75} />
          <span>{isDynamo ? 'DynamoDB' : 'Memory Store'}</span>
        </span>

        <button
          type="button"
          className="btn btn-sm"
          onClick={onSync}
          disabled={syncing || resetting}
        >
          <RefreshCw size={14} strokeWidth={1.75} className={syncing ? 'spin' : undefined} />
          <span>Sync</span>
        </button>

        <button
          type="button"
          className="btn btn-sm btn-amber-outline"
          onClick={onReset}
          disabled={resetting || syncing}
        >
          <RotateCcw size={14} strokeWidth={1.75} className={resetting ? 'spin' : undefined} />
          <span>Reset Demo</span>
        </button>
      </div>
    </header>
  );
}
