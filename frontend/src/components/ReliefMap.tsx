import { useState } from 'react';
import { Navigation } from 'lucide-react';
import type { Bundle, Hub, Shelter } from '../api/client';
import type { SnowLevel } from '../easterEggs/SnowfallCanvas';

interface ReliefMapProps {
  hubs: Hub[];
  shelters: Shelter[];
  bundles: Bundle[];
  now: number;
  snowLevel: SnowLevel;
  lanternSpotlightActive: boolean;
  selectedHubId: string | null;
  selectedShelterId: string | null;
  onSnowBoost: () => void;
  onSelectHub: (hubId: string) => void;
  onSelectShelter: (shelterId: string) => void;
}

interface NodeCoord {
  x: number;
  y: number;
  labelSide: 'above' | 'below';
  shortName: string;
}

interface Rect {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

const CRYSTAL_ANGLES = [0, 60, 120, 180, 240, 300];

function FrostCrystalIcon() {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 28 28"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="fc-arm-cobalt" x1="14" y1="2" x2="14" y2="26" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#38BDF8" />
          <stop offset="52%" stopColor="#2563EB" />
          <stop offset="100%" stopColor="#1D4ED8" />
        </linearGradient>
      </defs>
      {CRYSTAL_ANGLES.map((angle) => (
        <g key={angle} transform={`rotate(${angle} 14 14)`}>
          <polygon
            points="14,2.2 16.4,6.4 15.2,11.6 14,13.6 12.8,11.6 11.6,6.4"
            fill="url(#fc-arm-cobalt)"
            stroke="#0F172A"
            strokeWidth="0.65"
            strokeLinejoin="round"
          />
          <polygon
            points="14,2.2 15.5,5.2 14,7.6 12.5,5.2"
            fill="#FFFFFF"
            stroke="#0F172A"
            strokeWidth="0.5"
            strokeLinejoin="round"
          />
          <line
            x1="14"
            y1="7.6"
            x2="11.2"
            y2="9.4"
            stroke="#38BDF8"
            strokeWidth="1.05"
            strokeLinecap="round"
          />
          <line
            x1="14"
            y1="7.6"
            x2="16.8"
            y2="9.4"
            stroke="#2563EB"
            strokeWidth="1.05"
            strokeLinecap="round"
          />
        </g>
      ))}
      <polygon
        points="14,10.2 17.3,12.1 17.3,15.9 14,17.8 10.7,15.9 10.7,12.1"
        fill="#38BDF8"
        stroke="#0F172A"
        strokeWidth="0.65"
        strokeLinejoin="round"
      />
      <polygon points="14,11.8 15.9,14 14,16.2 12.1,14" fill="#FFFFFF" />
    </svg>
  );
}

const HUB_COORDS: Record<string, NodeCoord> = {
  'hub-cp': {
    x: 145,
    y: 208,
    labelSide: 'below',
    shortName: 'Connaught Place',
  },
  'hub-ggn-cyber': {
    x: 118,
    y: 326,
    labelSide: 'below',
    shortName: 'Gurugram Cyberhub',
  },
  'hub-noida-62': {
    x: 518,
    y: 224,
    labelSide: 'below',
    shortName: 'Noida Sec 62',
  },
  'hub-gn-gate': {
    x: 560,
    y: 328,
    labelSide: 'below',
    shortName: 'Greater Noida Gate',
  },
};

const SHELTER_COORDS: Record<string, NodeCoord> = {
  'sh-kashmere-gate': {
    x: 230,
    y: 92,
    labelSide: 'above',
    shortName: 'Kashmere Gate',
  },
  'sh-yamuna-pushta': {
    x: 378,
    y: 138,
    labelSide: 'above',
    shortName: 'Yamuna Pushta',
  },
  'sh-anand-vihar': {
    x: 548,
    y: 92,
    labelSide: 'above',
    shortName: 'Anand Vihar',
  },
  'sh-aiims-camp': {
    x: 320,
    y: 296,
    labelSide: 'below',
    shortName: 'AIIMS Camp',
  },
};

const CORRIDOR_CONTROLS: Record<string, { x: number; y: number }> = {
  'hub-gn-gate->sh-yamuna-pushta': { x: 378, y: 256 },
  'hub-ggn-cyber->sh-yamuna-pushta': { x: 264, y: 238 },
  'hub-gn-gate->sh-kashmere-gate': { x: 372, y: 214 },
  'hub-ggn-cyber->sh-anand-vihar': { x: 326, y: 174 },
  'hub-cp->sh-anand-vihar': { x: 356, y: 74 },
  'hub-noida-62->sh-kashmere-gate': { x: 394, y: 82 },
  'hub-noida-62->sh-aiims-camp': { x: 432, y: 288 },
  'hub-gn-gate->sh-anand-vihar': { x: 634, y: 210 },
  'hub-ggn-cyber->sh-kashmere-gate': { x: 66, y: 168 },
};

const BACKBONE_LINKS: Array<[string, string]> = [
  ['hub-cp', 'sh-kashmere-gate'],
  ['hub-cp', 'sh-yamuna-pushta'],
  ['hub-cp', 'sh-aiims-camp'],
  ['hub-ggn-cyber', 'hub-cp'],
  ['hub-ggn-cyber', 'sh-aiims-camp'],
  ['hub-noida-62', 'sh-yamuna-pushta'],
  ['hub-noida-62', 'sh-anand-vihar'],
  ['hub-noida-62', 'hub-gn-gate'],
  ['hub-gn-gate', 'sh-aiims-camp'],
  ['sh-kashmere-gate', 'sh-yamuna-pushta'],
  ['sh-yamuna-pushta', 'sh-anand-vihar'],
];

const CANDIDATE_T = [0.5, 0.4, 0.6, 0.34, 0.66, 0.28, 0.72, 0.45, 0.55];

function getCoord(id: string): NodeCoord | undefined {
  return HUB_COORDS[id] ?? SHELTER_COORDS[id];
}

function formatLeaseTimer(leaseExpiresAt: number | null, now: number): string {
  if (!leaseExpiresAt) {
    return '00:00';
  }
  const diffSec = Math.max(0, Math.floor((leaseExpiresAt - now) / 1000));
  const mins = Math.floor(diffSec / 60);
  const secs = diffSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function shelterTone(shelter: Shelter): 'full' | 'critical' | 'urgent' | 'normal' {
  if (shelter.neededCount === 0) {
    return 'full';
  }
  if (shelter.nightTempC <= 4 || shelter.neededCount >= 30) {
    return 'critical';
  }
  if (shelter.nightTempC <= 5 || shelter.neededCount >= 20) {
    return 'urgent';
  }
  return 'normal';
}

function toneHex(tone: 'full' | 'critical' | 'urgent' | 'normal'): string {
  if (tone === 'full') {
    return '#10B981';
  }
  if (tone === 'critical') {
    return '#F43F5E';
  }
  if (tone === 'urgent') {
    return '#F59E0B';
  }
  return '#38BDF8';
}

function bezierPoint(
  p0: { x: number; y: number },
  c: { x: number; y: number },
  p1: { x: number; y: number },
  t: number,
): { x: number; y: number } {
  const inv = 1 - t;
  return {
    x: inv * inv * p0.x + 2 * inv * t * c.x + t * t * p1.x,
    y: inv * inv * p0.y + 2 * inv * t * c.y + t * t * p1.y,
  };
}

function overlapArea(a: Rect, b: Rect): number {
  const dx = Math.min(a.x2, b.x2) - Math.max(a.x1, b.x1);
  const dy = Math.min(a.y2, b.y2) - Math.max(a.y1, b.y1);
  if (dx <= 0 || dy <= 0) {
    return 0;
  }
  return dx * dy;
}

function buildStaticObstacles(): Rect[] {
  const rects: Rect[] = [];
  const allCoords = [...Object.values(HUB_COORDS), ...Object.values(SHELTER_COORDS)];
  for (const coord of allCoords) {
    rects.push({
      x1: coord.x - 19,
      y1: coord.y - 19,
      x2: coord.x + 19,
      y2: coord.y + 19,
    });
    const labelY = coord.labelSide === 'above' ? coord.y - 52 : coord.y + 20;
    rects.push({
      x1: coord.x - 66,
      y1: labelY - 2,
      x2: coord.x + 66,
      y2: labelY + 33,
    });
  }
  return rects;
}

export function ReliefMap({
  hubs,
  shelters,
  bundles,
  now,
  snowLevel,
  lanternSpotlightActive,
  selectedHubId,
  selectedShelterId,
  onSnowBoost,
  onSelectHub,
  onSelectShelter,
}: ReliefMapProps) {
  const [spinSteps, setSpinSteps] = useState(0);
  const [hoveredCrystal, setHoveredCrystal] = useState(false);

  const handleCrystalClick = () => {
    setSpinSteps((prev) => prev + 1);
    onSnowBoost();
  };

  const spotlightShelterId = lanternSpotlightActive
    ? [...shelters]
        .filter((s) => s.neededCount > 0)
        .sort((a, b) => {
          if (a.nightTempC !== b.nightTempC) {
            return a.nightTempC - b.nightTempC;
          }
          return b.neededCount - a.neededCount;
        })[0]?.id ?? null
    : null;

  const activeBundles = bundles.filter(
    (bundle) => bundle.status === 'CLAIMED' && bundle.targetShelterId,
  );
  const shelterMap = new Map(shelters.map((s) => [s.id, s]));

  const corridorGroups = new Map<string, Bundle[]>();
  for (const bundle of activeBundles) {
    if (!bundle.targetShelterId) {
      continue;
    }
    const key = `${bundle.hubId}->${bundle.targetShelterId}`;
    const existing = corridorGroups.get(key);
    if (existing) {
      existing.push(bundle);
    } else {
      corridorGroups.set(key, [bundle]);
    }
  }

  const obstacles: Rect[] = buildStaticObstacles();

  const arcDescriptors = Array.from(corridorGroups.entries())
    .map(([key, group]) => {
      const sample = group[0];
      if (!sample || !sample.targetShelterId) {
        return null;
      }
      const from = getCoord(sample.hubId);
      const to = getCoord(sample.targetShelterId);
      const targetShelter = shelterMap.get(sample.targetShelterId);
      if (!from || !to || !targetShelter) {
        return null;
      }

      const presetControl = CORRIDOR_CONTROLS[key];
      const dx = to.x - from.x;
      const dy = to.y - from.y;
      const dist = Math.hypot(dx, dy) || 1;
      const nx = -dy / dist;
      const ny = dx / dist;
      const control = presetControl ?? {
        x: (from.x + to.x) / 2 + nx * 28,
        y: (from.y + to.y) / 2 + ny * 28,
      };
      const pathD = `M ${from.x} ${from.y} Q ${control.x.toFixed(1)} ${control.y.toFixed(1)} ${to.x} ${to.y}`;

      const needsReroute = targetShelter.neededCount === 0;
      const isShort =
        !needsReroute && group.some((b) => targetShelter.neededCount < b.quantity);
      const activeTimers = group
        .filter((b) => b.leaseExpiresAt !== null && b.leaseExpiresAt > now)
        .sort((a, b) => (a.leaseExpiresAt ?? 0) - (b.leaseExpiresAt ?? 0));
      const allExpired = activeTimers.length === 0;
      const timerLabel = allExpired
        ? 'EXPIRED'
        : formatLeaseTimer(activeTimers[0]!.leaseExpiresAt, now);

      const pillText = needsReroute
        ? group.length === 1
          ? 'REROUTE NEEDED'
          : `${group.length} PACKS · REROUTE`
        : group.length === 1
          ? timerLabel
          : `${group.length} packs · ${timerLabel}`;
      const pillWidth = Math.max(58, Math.ceil(pillText.length * 6.2 + 20));
      const pillHalfW = pillWidth / 2;

      let bestAnchor = bezierPoint(from, control, to, 0.5);
      let bestScore = Number.NEGATIVE_INFINITY;

      for (const t of CANDIDATE_T) {
        const pt = bezierPoint(from, control, to, t);
        const rect: Rect = {
          x1: pt.x - pillHalfW - 3,
          y1: pt.y - 12,
          x2: pt.x + pillHalfW + 3,
          y2: pt.y + 12,
        };
        let penalty = 0;
        for (const obs of obstacles) {
          penalty += overlapArea(rect, obs);
        }
        if (rect.x1 < 10) {
          penalty += (10 - rect.x1) * 40;
        }
        if (rect.x2 > 670) {
          penalty += (rect.x2 - 670) * 40;
        }
        if (rect.y1 < 10) {
          penalty += (10 - rect.y1) * 40;
        }
        if (rect.y2 > 410) {
          penalty += (rect.y2 - 410) * 40;
        }
        const score = -penalty - Math.abs(t - 0.5) * 20;
        if (score > bestScore) {
          bestScore = score;
          bestAnchor = pt;
        }
      }

      obstacles.push({
        x1: bestAnchor.x - pillHalfW - 4,
        y1: bestAnchor.y - 13,
        x2: bestAnchor.x + pillHalfW + 4,
        y2: bestAnchor.y + 13,
      });

      const color = needsReroute
        ? '#F43F5E'
        : allExpired || isShort
          ? '#F59E0B'
          : '#0284C7';

      return {
        key,
        pathD,
        anchor: bestAnchor,
        pillWidth,
        pillText,
        color,
        needsReroute,
        packCount: group.length,
        duration: needsReroute ? '1.8s' : '3.2s',
      };
    })
    .filter((item): item is NonNullable<typeof item> => item !== null);

  return (
    <section className="card">
      <div className="card-header">
        <div className="card-title-group">
          <Navigation size={18} strokeWidth={1.75} color="var(--frost-strong)" />
          <div>
            <h2 className="card-title">Delhi-NCR Relief Corridor</h2>
            <p className="card-subtitle">
              Click any hub or shelter to focus dispatch controls
            </p>
          </div>
        </div>
        <div className="map-legend">
          <span className="legend-item">
            <span className="legend-dot" style={{ background: '#0284C7' }} />
            Hub
          </span>
          <span className="legend-item">
            <span className="legend-dot" style={{ background: '#F59E0B' }} />
            Urgent
          </span>
          <span className="legend-item">
            <span className="legend-dot" style={{ background: '#F43F5E' }} />
            Critical / Reroute
          </span>
          <span className="legend-item">
            <span className="legend-dot" style={{ background: '#10B981' }} />
            Full
          </span>
        </div>
      </div>

      <div className="card-body">
        <div className="map-frame">
          <button
            type="button"
            className={`map-crystal-trigger level-${snowLevel}`}
            onClick={handleCrystalClick}
            onMouseEnter={() => setHoveredCrystal(true)}
            onMouseLeave={() => setHoveredCrystal(false)}
            aria-label="Cycle snowfall intensity"
          >
            <span
              className="map-crystal-rotor"
              style={{
                transform: `rotate(${spinSteps * 60 + (hoveredCrystal ? 30 : 0)}deg)`,
              }}
            >
              <FrostCrystalIcon />
            </span>
          </button>
          <svg
            viewBox="0 0 680 420"
            className="relief-map-svg"
            role="img"
            aria-label="Delhi NCR winter relief hub and shelter corridor map"
          >
            <defs>
              <pattern
                id="ncr-grid"
                width="34"
                height="34"
                patternUnits="userSpaceOnUse"
              >
                <path
                  d="M 34 0 L 0 0 0 34"
                  fill="none"
                  stroke="var(--map-grid)"
                  strokeWidth="1"
                />
              </pattern>
              <filter id="arc-glow" x="-25%" y="-25%" width="150%" height="150%">
                <feGaussianBlur stdDeviation="3.2" result="blur" />
                <feMerge>
                  <feMergeNode in="blur" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
            </defs>

            <rect x="0" y="0" width="680" height="420" rx="10" fill="url(#ncr-grid)" />

            <path
              d="M 305 12 C 318 82, 342 126, 354 185 C 366 244, 392 292, 438 410"
              fill="none"
              stroke="var(--map-river)"
              strokeWidth="22"
              strokeLinecap="round"
            />
            <path
              d="M 305 12 C 318 82, 342 126, 354 185 C 366 244, 392 292, 438 410"
              fill="none"
              stroke="var(--map-river-bank)"
              strokeWidth="1.5"
              strokeDasharray="6 6"
              strokeLinecap="round"
            />
            <text
              x="362"
              y="228"
              fill="var(--frost-ink)"
              fontSize="9.5"
              fontWeight="600"
              fontFamily="var(--font-mono)"
              letterSpacing="0.14em"
              opacity="0.72"
              transform="rotate(77 362 228)"
            >
              YAMUNA
            </text>

            {BACKBONE_LINKS.map(([fromId, toId]) => {
              const a = getCoord(fromId);
              const b = getCoord(toId);
              if (!a || !b) {
                return null;
              }
              return (
                <line
                  key={`${fromId}-${toId}`}
                  x1={a.x}
                  y1={a.y}
                  x2={b.x}
                  y2={b.y}
                  stroke="var(--map-corridor)"
                  strokeWidth="1.25"
                  strokeDasharray="4 6"
                />
              );
            })}

            {arcDescriptors.map(({ key, pathD, anchor, pillWidth, pillText, color, needsReroute, duration }) => (
              <g key={key}>
                <path
                  d={pathD}
                  fill="none"
                  stroke={color}
                  strokeWidth={needsReroute ? 5 : 4}
                  strokeOpacity="0.28"
                  filter="url(#arc-glow)"
                />
                <path
                  d={pathD}
                  fill="none"
                  stroke={color}
                  strokeWidth="2.4"
                  strokeLinecap="round"
                  strokeDasharray="8 6"
                  className="map-arc-flow"
                />
                <circle r="4.8" fill={color} stroke="#FFFFFF" strokeWidth="1.4">
                  <animateMotion dur={duration} repeatCount="indefinite" path={pathD} />
                </circle>
                <g transform={`translate(${anchor.x.toFixed(1)}, ${anchor.y.toFixed(1)})`}>
                  <rect
                    x={-pillWidth / 2}
                    y="-10"
                    width={pillWidth}
                    height="20"
                    rx="10"
                    fill={needsReroute ? '#E11D48' : 'var(--map-label-bg)'}
                    stroke={color}
                    strokeWidth="1.4"
                  />
                  <text
                    x="0"
                    y="3.5"
                    textAnchor="middle"
                    fontSize="8.8"
                    fontWeight="700"
                    fontFamily="var(--font-mono)"
                    fill={needsReroute ? '#FFFFFF' : 'var(--ink-primary)'}
                  >
                    {pillText}
                  </text>
                </g>
              </g>
            ))}

            {hubs.map((hub) => {
              const coord = HUB_COORDS[hub.id];
              if (!coord) {
                return null;
              }
              const openCount = bundles.filter(
                (b) => b.hubId === hub.id && b.status === 'OPEN',
              ).length;
              const isSelected = selectedHubId === hub.id;
              const labelY = coord.labelSide === 'above' ? coord.y - 42 : coord.y + 20;

              return (
                <g
                  key={hub.id}
                  className="map-node-hit"
                  onClick={() => onSelectHub(hub.id)}
                >
                  {isSelected && (
                    <circle
                      cx={coord.x}
                      cy={coord.y}
                      r="20"
                      fill="rgba(56, 189, 248, 0.16)"
                      stroke="#0284C7"
                      strokeWidth="1.8"
                    />
                  )}
                  <circle
                    cx={coord.x}
                    cy={coord.y}
                    r="13"
                    fill="var(--surface)"
                    stroke="#0284C7"
                    strokeWidth="2.4"
                  />
                  <rect
                    x={coord.x - 4.5}
                    y={coord.y - 4.5}
                    width="9"
                    height="9"
                    rx="2"
                    fill="#0284C7"
                  />
                  <g transform={`translate(${coord.x}, ${labelY})`}>
                    <rect
                      x="-64"
                      y="0"
                      width="128"
                      height="31"
                      rx="8"
                      fill="var(--map-label-bg)"
                      stroke={isSelected ? '#0284C7' : 'var(--map-label-border)'}
                      strokeWidth={isSelected ? '1.6' : '1.1'}
                    />
                    <text
                      x="0"
                      y="13"
                      textAnchor="middle"
                      fontSize="9.8"
                      fontWeight="700"
                      fontFamily="var(--font-sans)"
                      fill="var(--ink-primary)"
                    >
                      {coord.shortName}
                    </text>
                    <text
                      x="0"
                      y="24.5"
                      textAnchor="middle"
                      fontSize="8.4"
                      fontWeight="600"
                      fontFamily="var(--font-mono)"
                      fill="var(--frost-ink)"
                    >
                      {openCount} ready pack{openCount === 1 ? '' : 's'}
                    </text>
                  </g>
                </g>
              );
            })}

            {shelters.map((shelter) => {
              const coord = SHELTER_COORDS[shelter.id];
              if (!coord) {
                return null;
              }
              const tone = shelterTone(shelter);
              const color = toneHex(tone);
              const isSelected = selectedShelterId === shelter.id;
              const incomingZero =
                shelter.neededCount === 0 &&
                activeBundles.some((b) => b.targetShelterId === shelter.id);
              const isSpotlight = spotlightShelterId === shelter.id;
              const ringColor = incomingZero ? '#F43F5E' : color;
              const labelY = coord.labelSide === 'above' ? coord.y - 52 : coord.y + 21;

              return (
                <g
                  key={shelter.id}
                  className="map-node-hit"
                  onClick={() => onSelectShelter(shelter.id)}
                >
                  {isSpotlight && (
                    <>
                      <circle
                        cx={coord.x}
                        cy={coord.y}
                        r="28"
                        fill="rgba(245, 158, 11, 0.16)"
                      />
                      <circle
                        cx={coord.x}
                        cy={coord.y}
                        r="18"
                        fill="none"
                        stroke="#F59E0B"
                        strokeWidth="2.4"
                        className="map-beacon-ring"
                      />
                      <circle
                        cx={coord.x}
                        cy={coord.y}
                        r="18"
                        fill="none"
                        stroke="#FBBF24"
                        strokeWidth="2"
                        className="map-beacon-ring map-beacon-ring-delay"
                      />
                    </>
                  )}
                  {(tone === 'critical' || tone === 'urgent' || incomingZero) && (
                    <circle
                      cx={coord.x}
                      cy={coord.y}
                      r="16"
                      fill="none"
                      stroke={ringColor}
                      strokeWidth="2"
                      className="map-pulse-ring"
                    />
                  )}
                  {isSelected && (
                    <circle
                      cx={coord.x}
                      cy={coord.y}
                      r="21"
                      fill="rgba(245, 158, 11, 0.14)"
                      stroke={ringColor}
                      strokeWidth="1.8"
                    />
                  )}
                  <circle
                    cx={coord.x}
                    cy={coord.y}
                    r="13.5"
                    fill="var(--surface)"
                    stroke={ringColor}
                    strokeWidth="2.6"
                  />
                  <path
                    d={`M ${coord.x} ${coord.y - 6} L ${coord.x + 6} ${coord.y + 4.5} L ${coord.x - 6} ${coord.y + 4.5} Z`}
                    fill={ringColor}
                  />
                  <g transform={`translate(${coord.x}, ${labelY})`}>
                    <rect
                      x="-64"
                      y="0"
                      width="128"
                      height="31"
                      rx="8"
                      fill="var(--map-label-bg)"
                      stroke={isSelected || incomingZero ? ringColor : 'var(--map-label-border)'}
                      strokeWidth={isSelected || incomingZero ? '1.6' : '1.1'}
                    />
                    <text
                      x="0"
                      y="13"
                      textAnchor="middle"
                      fontSize="9.8"
                      fontWeight="700"
                      fontFamily="var(--font-sans)"
                      fill="var(--ink-primary)"
                    >
                      {coord.shortName}
                    </text>
                    <text
                      x="0"
                      y="24.5"
                      textAnchor="middle"
                      fontSize="8.4"
                      fontWeight="600"
                      fontFamily="var(--font-mono)"
                      fill={
                        incomingZero
                          ? '#E11D48'
                          : tone === 'full'
                            ? 'var(--emerald-ink)'
                            : tone === 'critical'
                              ? 'var(--crimson-ink)'
                              : 'var(--amber-ink)'
                      }
                    >
                      {shelter.nightTempC}°C | {shelter.neededCount === 0 ? 'FULL (0)' : `${shelter.neededCount} needed`}
                    </text>
                  </g>
                </g>
              );
            })}
          </svg>
        </div>

        <div className="map-footer-note">
          <span>
            Active routes: <strong className="mono">{arcDescriptors.length}</strong>
          </span>
          <span>
            {arcDescriptors.some((a) => a.needsReroute)
              ? 'Alert: A shelter on an active route is now full.'
              : 'All active routes match live shelter needs.'}
          </span>
        </div>
      </div>
    </section>
  );
}
