import { useEffect, useState } from 'react';
import type { WindMode } from './SnowfallCanvas';

interface SnowmenCompanionsProps {
  windMode: WindMode;
  lanternActive: boolean;
  onCycleWind: () => void;
  onToggleLantern: () => void;
}

const WIND_ARIA: Record<WindMode, string> = {
  normal: 'Drift Scout snowman. Wind mode: normal rightward drift. Click to reverse wind.',
  reverse: 'Drift Scout snowman. Wind mode: reverse leftward crosswind. Click for swirling gusts.',
  swirl: 'Drift Scout snowman. Wind mode: swirling gusts. Click to return to normal drift.',
};

function CeilingRope({ height }: { height: number }) {
  return (
    <svg
      className="snowman-rope"
      viewBox={`0 0 24 ${height}`}
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <rect x="6" y="0" width="12" height="4" rx="2" fill="var(--rope-color)" />
      <circle cx="12" cy="7.5" r="3.4" stroke="var(--rope-color)" strokeWidth="2" />
      <line x1="12" y1="10.5" x2="12" y2={height} stroke="var(--rope-color)" strokeWidth="2.4" strokeLinecap="round" />
      <line
        x1="12"
        y1="11"
        x2="12"
        y2={height}
        stroke="var(--rope-highlight)"
        strokeWidth="1.2"
        strokeDasharray="4 4"
      />
    </svg>
  );
}

export function SnowmenCompanions({
  windMode,
  lanternActive,
  onCycleWind,
  onToggleLantern,
}: SnowmenCompanionsProps) {
  const [puffKey, setPuffKey] = useState(0);
  const [leftKickKey, setLeftKickKey] = useState(0);
  const [rightKickKey, setRightKickKey] = useState(0);

  useEffect(() => {
    if (windMode === 'swirl') {
      setPuffKey((k) => k + 1);
    }
  }, [windMode]);

  const handleLeftClick = () => {
    setLeftKickKey((k) => k + 1);
    onCycleWind();
  };

  const handleRightClick = () => {
    setRightKickKey((k) => k + 1);
    onToggleLantern();
  };

  const scarfMain = windMode === 'reverse' ? '#D97706' : '#0284C7';
  const scarfStripe = windMode === 'reverse' ? '#F59E0B' : '#38BDF8';

  return (
    <>
      <button
        type="button"
        className={`snowman-slot snowman-left wind-${windMode}`}
        onClick={handleLeftClick}
        aria-label={WIND_ARIA[windMode]}
      >
        <div className="snowman-pendulum pendulum-left">
          <div
            key={leftKickKey}
            className={`snowman-rig ${leftKickKey > 0 ? 'sway-kick' : ''}`}
          >
            <div className="snowman-rope-wrap rope-left">
              <CeilingRope height={68} />
            </div>
            {windMode === 'swirl' && puffKey > 0 && (
              <span key={puffKey} className="snowman-puff-ring" aria-hidden="true" />
            )}
            <svg
              className="snowman-svg"
              viewBox="0 0 112 140"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
              aria-hidden="true"
            >
              <ellipse cx="56" cy="127" rx="38" ry="7.4" fill="var(--snowman-mound)" className="snowman-ground-shadow" />

              <g className={windMode === 'reverse' ? 'snowman-arm-wave' : undefined}>
                <path
                  d="M76 84 L99 68 M91 73.5 L98 76.5 M91.5 73 L91 65"
                  stroke="var(--snowman-twig)"
                  strokeWidth="3.1"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </g>
              <path
                d="M36 84 L14 71 M22 76 L15 80.5 M21.5 75.5 L20.5 67"
                stroke="var(--snowman-twig)"
                strokeWidth="3.1"
                strokeLinecap="round"
                strokeLinejoin="round"
              />

              <circle
                cx="56"
                cy="99"
                r="27"
                fill="var(--snowman-body)"
                stroke="var(--snowman-stroke)"
                strokeWidth="1.95"
              />
              <path
                d="M71 76.5 A27 27 0 0 1 56 126 A20 27 0 0 0 71 76.5 Z"
                fill="var(--snowman-shade)"
              />
              <path
                d="M36.5 92 A22 22 0 0 1 46 77.5"
                stroke="#FFFFFF"
                strokeOpacity="0.85"
                strokeWidth="2.1"
                strokeLinecap="round"
              />
              <circle cx="56" cy="92" r="2.5" fill="#0F172A" />
              <circle cx="55.2" cy="91.2" r="0.7" fill="#FFFFFF" fillOpacity="0.7" />
              <circle cx="56" cy="103" r="2.5" fill="#0F172A" />
              <circle cx="55.2" cy="102.2" r="0.7" fill="#FFFFFF" fillOpacity="0.7" />
              <circle cx="56" cy="114" r="2.5" fill="#0F172A" />
              <circle cx="55.2" cy="113.2" r="0.7" fill="#FFFFFF" fillOpacity="0.7" />

              <circle
                cx="56"
                cy="55.5"
                r="19.5"
                fill="var(--snowman-body)"
                stroke="var(--snowman-stroke)"
                strokeWidth="1.95"
              />
              <path
                d="M66.5 39.5 A19.5 19.5 0 0 1 56 75 A14 19.5 0 0 0 66.5 39.5 Z"
                fill="var(--snowman-shade)"
              />
              <path
                d="M41.5 52 A16 16 0 0 1 48 41.5"
                stroke="#FFFFFF"
                strokeOpacity="0.8"
                strokeWidth="1.7"
                strokeLinecap="round"
              />

              <path
                d="M36.5 69.5 Q56 78 75.5 69.5 L74.2 78 Q56 86.5 37.8 78 Z"
                fill={scarfMain}
                stroke="var(--snowman-stroke)"
                strokeWidth="1.8"
                strokeLinejoin="round"
              />
              <path
                d="M40.5 74.2 Q56 80.5 71.5 74.2"
                stroke={scarfStripe}
                strokeWidth="2.1"
                strokeLinecap="round"
              />
              <g className={windMode === 'reverse' ? 'snowman-scarf-flutter' : undefined}>
                <path
                  d="M62.5 76.5 L70.5 97 L58.5 99.5 L53.5 79.2 Z"
                  fill={scarfMain}
                  stroke="var(--snowman-stroke)"
                  strokeWidth="1.8"
                  strokeLinejoin="round"
                />
                <line
                  x1="57.2"
                  y1="88.5"
                  x2="66.8"
                  y2="86.6"
                  stroke={scarfStripe}
                  strokeWidth="2.4"
                  strokeLinecap="round"
                />
                <line
                  x1="59.8"
                  y1="98.8"
                  x2="60.6"
                  y2="104.2"
                  stroke={scarfMain}
                  strokeWidth="2.1"
                  strokeLinecap="round"
                />
                <line
                  x1="64"
                  y1="98.2"
                  x2="65"
                  y2="103.6"
                  stroke={scarfMain}
                  strokeWidth="2.1"
                  strokeLinecap="round"
                />
                <line
                  x1="68"
                  y1="97.4"
                  x2="69.2"
                  y2="102.6"
                  stroke={scarfMain}
                  strokeWidth="2.1"
                  strokeLinecap="round"
                />
              </g>

              <path
                d="M37 44 C37 24, 75 24, 75 44 Z"
                fill="#0284C7"
                stroke="var(--snowman-stroke)"
                strokeWidth="1.9"
                strokeLinejoin="round"
              />
              <path
                d="M44 33 C47 28, 53 26.5, 58 27"
                stroke="#7DD3FC"
                strokeOpacity="0.6"
                strokeWidth="1.5"
                strokeLinecap="round"
              />
              <line x1="44" y1="31" x2="44" y2="40" stroke="#38BDF8" strokeWidth="1.6" strokeLinecap="round" />
              <line x1="50" y1="29" x2="50" y2="40" stroke="#38BDF8" strokeWidth="1.6" strokeLinecap="round" />
              <line x1="56" y1="28.5" x2="56" y2="40" stroke="#38BDF8" strokeWidth="1.6" strokeLinecap="round" />
              <line x1="62" y1="29" x2="62" y2="40" stroke="#38BDF8" strokeWidth="1.6" strokeLinecap="round" />
              <line x1="68" y1="31" x2="68" y2="40" stroke="#38BDF8" strokeWidth="1.6" strokeLinecap="round" />

              <rect
                x="33.5"
                y="39"
                width="45"
                height="9.2"
                rx="4.6"
                fill="#38BDF8"
                stroke="var(--snowman-stroke)"
                strokeWidth="1.85"
              />
              <line x1="41" y1="42" x2="63" y2="42" stroke="#FFFFFF" strokeOpacity="0.55" strokeWidth="1.3" strokeLinecap="round" />

              <circle
                cx="56"
                cy="23"
                r="6.2"
                fill="#FFFFFF"
                stroke="var(--snowman-stroke)"
                strokeWidth="1.85"
              />
              <path
                d="M58.5 18 A6.2 6.2 0 0 1 56 29.2 A4.8 6.2 0 0 0 58.5 18 Z"
                fill="var(--snowman-shade)"
              />

              <g className="snowman-tie-knot">
                <line x1="56" y1="0" x2="56" y2="17" stroke="var(--rope-color)" strokeWidth="2.4" strokeLinecap="round" />
                <circle cx="56" cy="17.2" r="2.7" fill="var(--rope-highlight)" stroke="var(--snowman-stroke)" strokeWidth="1.4" />
              </g>

              {windMode === 'swirl' ? (
                <g>
                  <line x1="36.5" y1="54.5" x2="75.5" y2="54.5" stroke="#0F172A" strokeWidth="2.4" />
                  <rect
                    x="40"
                    y="49.5"
                    width="14.2"
                    height="9.5"
                    rx="4.2"
                    fill="#38BDF8"
                    fillOpacity="0.92"
                    stroke="#0F172A"
                    strokeWidth="1.8"
                  />
                  <rect
                    x="57.8"
                    y="49.5"
                    width="14.2"
                    height="9.5"
                    rx="4.2"
                    fill="#38BDF8"
                    fillOpacity="0.92"
                    stroke="#0F172A"
                    strokeWidth="1.8"
                  />
                  <line x1="43" y1="52.2" x2="47.2" y2="56.2" stroke="#FFFFFF" strokeWidth="1.5" strokeLinecap="round" />
                  <line x1="60.8" y1="52.2" x2="65" y2="56.2" stroke="#FFFFFF" strokeWidth="1.5" strokeLinecap="round" />
                </g>
              ) : (
                <g>
                  <circle cx="49" cy="54" r="2.2" fill="#0F172A" />
                  <circle cx="48.3" cy="53.3" r="0.65" fill="#FFFFFF" />
                  <circle cx="63" cy="54" r="2.2" fill="#0F172A" />
                  <circle cx="62.3" cy="53.3" r="0.65" fill="#FFFFFF" />
                </g>
              )}

              <polygon
                points="56,56.8 68.5,60.2 56,63.2"
                fill="#F59E0B"
                stroke="#0F172A"
                strokeWidth="1.4"
                strokeLinejoin="round"
              />
              <line x1="60" y1="58.2" x2="60" y2="61.6" stroke="#B45309" strokeOpacity="0.55" strokeWidth="1" strokeLinecap="round" />
              <line x1="63.5" y1="59" x2="63.5" y2="61" stroke="#B45309" strokeOpacity="0.55" strokeWidth="0.95" strokeLinecap="round" />

              <circle cx="49.5" cy="65.2" r="1.05" fill="#0F172A" />
              <circle cx="53.2" cy="66.7" r="1.05" fill="#0F172A" />
              <circle cx="57.4" cy="66.9" r="1.05" fill="#0F172A" />
              <circle cx="61.2" cy="65.8" r="1.05" fill="#0F172A" />
            </svg>
          </div>
        </div>
      </button>

      <button
        type="button"
        className={`snowman-slot snowman-right ${lanternActive ? 'lantern-lit' : ''}`}
        onClick={handleRightClick}
        aria-label={
          lanternActive
            ? 'Lantern Keeper snowman. Amber shelter beacon active. Click to dim lantern.'
            : 'Lantern Keeper snowman. Lantern unlit. Click to illuminate coldest shelter beacon.'
        }
        aria-pressed={lanternActive}
      >
        <div className="snowman-pendulum pendulum-right">
          <div
            key={rightKickKey}
            className={`snowman-rig ${rightKickKey > 0 ? 'sway-kick' : ''}`}
          >
            <div className="snowman-rope-wrap rope-right">
              <CeilingRope height={76} />
            </div>
            <svg
              className="snowman-svg"
              viewBox="0 0 112 140"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
              aria-hidden="true"
            >
              <defs>
                <radialGradient id="keeper-lantern-glow" cx="50%" cy="50%" r="50%">
                  <stop offset="0%" stopColor="#FEF3C7" stopOpacity="0.95" />
                  <stop offset="40%" stopColor="#F59E0B" stopOpacity="0.55" />
                  <stop offset="100%" stopColor="#F59E0B" stopOpacity="0" />
                </radialGradient>
                <linearGradient id="keeper-lantern-core" x1="21" y1="76" x2="21" y2="98" gradientUnits="userSpaceOnUse">
                  <stop offset="0%" stopColor="#FEF3C7" />
                  <stop offset="55%" stopColor="#F59E0B" />
                  <stop offset="100%" stopColor="#D97706" />
                </linearGradient>
              </defs>

              <ellipse cx="64" cy="127" rx="35" ry="7.2" fill="var(--snowman-mound)" className="snowman-ground-shadow" />

              <path
                d="M80 79 L98 66 M90 71.5 L97 74.5 M90 71 L89.5 64"
                stroke="var(--snowman-twig)"
                strokeWidth="3"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <path
                d="M47 79 L25 68 L21 71"
                stroke="var(--snowman-twig)"
                strokeWidth="3"
                strokeLinecap="round"
                strokeLinejoin="round"
              />

              {lanternActive && (
                <circle
                  cx="21"
                  cy="88"
                  r="24"
                  fill="url(#keeper-lantern-glow)"
                  className="lantern-halo-pulse"
                />
              )}

              <g>
                <path
                  d="M17 75 C17 68.5, 25 68.5, 25 75"
                  stroke="var(--snowman-stroke)"
                  strokeWidth="1.75"
                  fill="none"
                />
                <polygon
                  points="21,74 30,79.5 30,94 21,99.5 12,94 12,79.5"
                  fill={lanternActive ? '#FEF3C7' : 'var(--lantern-glass-off)'}
                  stroke="var(--snowman-stroke)"
                  strokeWidth="1.8"
                  strokeLinejoin="round"
                />
                <polygon
                  points="21,78 26.8,81.8 26.8,91.8 21,95.5 15.2,91.8 15.2,81.8"
                  fill={lanternActive ? 'url(#keeper-lantern-core)' : 'var(--snowman-shade)'}
                />
                <line
                  x1="15.2"
                  y1="81.8"
                  x2="15.2"
                  y2="91.8"
                  stroke="#FFFFFF"
                  strokeOpacity={lanternActive ? '0.85' : '0.45'}
                  strokeWidth="1.2"
                  strokeLinecap="round"
                />
                <line
                  x1="21"
                  y1="74"
                  x2="21"
                  y2="99.5"
                  stroke="var(--snowman-stroke)"
                  strokeOpacity="0.3"
                  strokeWidth="1"
                />
                {lanternActive && (
                  <ellipse cx="21" cy="87" rx="2.8" ry="4" fill="#FFFFFF" fillOpacity="0.92" />
                )}
                <path
                  d="M14.5 75.5 L21 71.5 L27.5 75.5 L28 78.2 L14 78.2 Z"
                  fill="#0F172A"
                  stroke="var(--snowman-stroke)"
                  strokeWidth="1.2"
                  strokeLinejoin="round"
                />
                <line x1="17" y1="76.2" x2="22" y2="73.2" stroke="#475569" strokeWidth="1" strokeLinecap="round" />
                <rect x="14.5" y="96.5" width="13" height="3.6" rx="1.4" fill="#0F172A" />
                <rect x="13" y="99.5" width="16" height="2.4" rx="1.2" fill="#334155" />
              </g>

              {lanternActive && (
                <g className="lantern-embers">
                  <circle cx="16" cy="72" r="1.6" fill="#F59E0B" className="ember ember-1" />
                  <circle cx="25" cy="69" r="1.3" fill="#FCD34D" className="ember ember-2" />
                  <circle cx="20" cy="65" r="1.45" fill="#F59E0B" className="ember ember-3" />
                  <circle cx="24" cy="62" r="1.1" fill="#FEF3C7" className="ember ember-4" />
                </g>
              )}

              <circle
                cx="64"
                cy="104.5"
                r="22.5"
                fill="var(--snowman-body)"
                stroke="var(--snowman-stroke)"
                strokeWidth="1.95"
              />
              <path
                d="M76 85.5 A22.5 22.5 0 0 1 64 127 A16 22.5 0 0 0 76 85.5 Z"
                fill="var(--snowman-shade)"
              />
              <path
                d="M47 99 A18 18 0 0 1 54.5 87"
                stroke="#FFFFFF"
                strokeOpacity="0.82"
                strokeWidth="1.9"
                strokeLinecap="round"
              />
              <circle cx="64" cy="99" r="2.2" fill="#0F172A" />
              <circle cx="63.3" cy="98.3" r="0.65" fill="#FFFFFF" fillOpacity="0.7" />
              <circle cx="64" cy="110" r="2.2" fill="#0F172A" />
              <circle cx="63.3" cy="109.3" r="0.65" fill="#FFFFFF" fillOpacity="0.7" />

              <circle
                cx="64"
                cy="73.5"
                r="17.5"
                fill="var(--snowman-body)"
                stroke="var(--snowman-stroke)"
                strokeWidth="1.95"
              />
              <path
                d="M73 59 A17.5 17.5 0 0 1 64 91 A12 17.5 0 0 0 73 59 Z"
                fill="var(--snowman-shade)"
              />
              <path
                d="M51.5 69 A13.5 13.5 0 0 1 57 60.5"
                stroke="#FFFFFF"
                strokeOpacity="0.78"
                strokeWidth="1.6"
                strokeLinecap="round"
              />
              <circle cx="64" cy="72" r="2.1" fill="#0284C7" />
              <circle cx="64" cy="81" r="2.1" fill="#0284C7" />

              <circle
                cx="64"
                cy="43"
                r="15.5"
                fill="var(--snowman-body)"
                stroke="var(--snowman-stroke)"
                strokeWidth="1.95"
              />
              <path
                d="M71.5 30 A15.5 15.5 0 0 1 64 58.5 A10.5 15.5 0 0 0 71.5 30 Z"
                fill="var(--snowman-shade)"
              />
              <path
                d="M52.5 39.5 A12.5 12.5 0 0 1 58 31.5"
                stroke="#FFFFFF"
                strokeOpacity="0.78"
                strokeWidth="1.4"
                strokeLinecap="round"
              />

              <path
                d="M49 55 Q64 62 79 55 L78.2 61.5 Q64 68.5 49.8 61.5 Z"
                fill="#0369A1"
                stroke="var(--snowman-stroke)"
                strokeWidth="1.75"
                strokeLinejoin="round"
              />
              <path
                d="M52 58.8 Q64 64 76 58.8"
                stroke="#38BDF8"
                strokeWidth="1.8"
                strokeLinecap="round"
              />
              <path
                d="M71 59.5 L77 73 L69.5 74.5 L66 61.5 Z"
                fill="#0369A1"
                stroke="var(--snowman-stroke)"
                strokeWidth="1.65"
                strokeLinejoin="round"
              />
              <line x1="68.5" y1="67" x2="74.5" y2="65.8" stroke="#38BDF8" strokeWidth="1.8" strokeLinecap="round" />

              <path
                d="M47 41.5 C47 21, 81 21, 81 41.5"
                stroke="#0284C7"
                strokeWidth="4.2"
                strokeLinecap="round"
                fill="none"
              />
              <path
                d="M50 35 C52 26, 62 22.8, 70 25"
                stroke="#7DD3FC"
                strokeOpacity="0.6"
                strokeWidth="1.4"
                strokeLinecap="round"
                fill="none"
              />
              <circle
                cx="47"
                cy="42"
                r="6.6"
                fill="#38BDF8"
                stroke="var(--snowman-stroke)"
                strokeWidth="1.85"
              />
              <circle cx="47" cy="42" r="3" fill="#0284C7" />
              <circle cx="45.6" cy="40.4" r="1.1" fill="#FFFFFF" fillOpacity="0.6" />
              <circle
                cx="81"
                cy="42"
                r="6.6"
                fill="#38BDF8"
                stroke="var(--snowman-stroke)"
                strokeWidth="1.85"
              />
              <circle cx="81" cy="42" r="3" fill="#0284C7" />
              <circle cx="79.6" cy="40.4" r="1.1" fill="#FFFFFF" fillOpacity="0.6" />

              <g className="snowman-tie-knot">
                <line x1="64" y1="0" x2="64" y2="26.2" stroke="var(--rope-color)" strokeWidth="2.4" strokeLinecap="round" />
                <circle cx="64" cy="26.5" r="2.7" fill="var(--rope-highlight)" stroke="var(--snowman-stroke)" strokeWidth="1.4" />
              </g>

              <circle cx="58.6" cy="41.2" r="2" fill="#0F172A" />
              <circle cx="58" cy="40.6" r="0.6" fill="#FFFFFF" />
              <circle cx="69.4" cy="41.2" r="2" fill="#0F172A" />
              <circle cx="68.8" cy="40.6" r="0.6" fill="#FFFFFF" />

              <polygon
                points="64,43.5 53.2,46.6 64,49.4"
                fill="#F59E0B"
                stroke="#0F172A"
                strokeWidth="1.35"
                strokeLinejoin="round"
              />
              <line x1="59.8" y1="45" x2="59.8" y2="48" stroke="#B45309" strokeOpacity="0.55" strokeWidth="0.95" strokeLinecap="round" />

              <circle cx="59.5" cy="51.8" r="0.95" fill="#0F172A" />
              <circle cx="63.5" cy="52.9" r="0.95" fill="#0F172A" />
              <circle cx="67.5" cy="52" r="0.95" fill="#0F172A" />
            </svg>
          </div>
        </div>
      </button>
    </>
  );
}
