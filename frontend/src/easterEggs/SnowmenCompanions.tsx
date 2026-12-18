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

export function SnowmenCompanions({
  windMode,
  lanternActive,
  onCycleWind,
  onToggleLantern,
}: SnowmenCompanionsProps) {
  const [puffKey, setPuffKey] = useState(0);

  useEffect(() => {
    if (windMode === 'swirl') {
      setPuffKey((k) => k + 1);
    }
  }, [windMode]);

  const scarfMain = windMode === 'reverse' ? '#D97706' : '#0284C7';
  const scarfStripe = windMode === 'reverse' ? '#F59E0B' : '#38BDF8';

  return (
    <>
      <button
        type="button"
        className={`snowman-slot snowman-left wind-${windMode}`}
        onClick={onCycleWind}
        aria-label={WIND_ARIA[windMode]}
      >
        {windMode === 'swirl' && puffKey > 0 && (
          <span key={puffKey} className="snowman-puff-ring" aria-hidden="true" />
        )}
        <svg
          width="84"
          height="104"
          viewBox="0 0 92 112"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          aria-hidden="true"
        >
          <ellipse cx="46" cy="102" rx="34" ry="7" fill="var(--snowman-mound)" />
          <g className={windMode === 'reverse' ? 'snowman-arm-wave' : undefined}>
            <path
              d="M62 66 L80 54 M73 59 L78 62 M74 58 L74 52"
              stroke="var(--snowman-twig)"
              strokeWidth="2.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </g>
          <path
            d="M30 66 L14 57 M20 60 L15 64 M19 60 L18 53"
            stroke="var(--snowman-twig)"
            strokeWidth="2.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle
            cx="46"
            cy="79"
            r="22"
            fill="var(--snowman-body)"
            stroke="var(--snowman-stroke)"
            strokeWidth="2.2"
          />
          <path
            d="M57 60 A22 22 0 0 1 46 101 A16 22 0 0 0 57 60 Z"
            fill="var(--snowman-shade)"
          />
          <circle cx="46" cy="74" r="2.1" fill="#0F172A" />
          <circle cx="46" cy="83" r="2.1" fill="#0F172A" />
          <circle cx="46" cy="92" r="2.1" fill="#0F172A" />

          <circle
            cx="46"
            cy="44"
            r="16"
            fill="var(--snowman-body)"
            stroke="var(--snowman-stroke)"
            strokeWidth="2.2"
          />
          <path
            d="M54 31 A16 16 0 0 1 46 60 A11 16 0 0 0 54 31 Z"
            fill="var(--snowman-shade)"
          />

          <path
            d="M30 56 Q46 63 62 56 L61 63 Q46 70 31 63 Z"
            fill={scarfMain}
            stroke="var(--snowman-stroke)"
            strokeWidth="1.9"
            strokeLinejoin="round"
          />
          <path
            d="M33 60 Q46 65.5 59 60"
            stroke={scarfStripe}
            strokeWidth="2"
            strokeLinecap="round"
          />
          <g className={windMode === 'reverse' ? 'snowman-scarf-flutter' : undefined}>
            <path
              d="M52 62 L58 78 L49 80 L45 64 Z"
              fill={scarfMain}
              stroke="var(--snowman-stroke)"
              strokeWidth="1.9"
              strokeLinejoin="round"
            />
            <line
              x1="48"
              y1="72"
              x2="55.5"
              y2="70.5"
              stroke={scarfStripe}
              strokeWidth="2.2"
              strokeLinecap="round"
            />
            <line
              x1="50"
              y1="79.5"
              x2="50.5"
              y2="83.5"
              stroke={scarfMain}
              strokeWidth="2"
              strokeLinecap="round"
            />
            <line
              x1="54.5"
              y1="78.8"
              x2="55.5"
              y2="83"
              stroke={scarfMain}
              strokeWidth="2"
              strokeLinecap="round"
            />
          </g>

          <path
            d="M31 35 C31 19, 61 19, 61 35 Z"
            fill="#0284C7"
            stroke="var(--snowman-stroke)"
            strokeWidth="2.1"
            strokeLinejoin="round"
          />
          <line x1="39" y1="24" x2="39" y2="31" stroke="#38BDF8" strokeWidth="1.7" strokeLinecap="round" />
          <line x1="46" y1="22" x2="46" y2="31" stroke="#38BDF8" strokeWidth="1.7" strokeLinecap="round" />
          <line x1="53" y1="24" x2="53" y2="31" stroke="#38BDF8" strokeWidth="1.7" strokeLinecap="round" />
          <rect
            x="28"
            y="30.5"
            width="36"
            height="7.5"
            rx="3.75"
            fill="#38BDF8"
            stroke="var(--snowman-stroke)"
            strokeWidth="2"
          />
          <circle
            cx="46"
            cy="18"
            r="5.2"
            fill="#FFFFFF"
            stroke="var(--snowman-stroke)"
            strokeWidth="1.9"
          />

          {windMode === 'swirl' ? (
            <g>
              <line x1="31" y1="43" x2="61" y2="43" stroke="#0F172A" strokeWidth="2.2" />
              <rect
                x="33.5"
                y="39"
                width="11"
                height="7.5"
                rx="3.4"
                fill="#38BDF8"
                fillOpacity="0.9"
                stroke="#0F172A"
                strokeWidth="1.8"
              />
              <rect
                x="47.5"
                y="39"
                width="11"
                height="7.5"
                rx="3.4"
                fill="#38BDF8"
                fillOpacity="0.9"
                stroke="#0F172A"
                strokeWidth="1.8"
              />
              <line x1="36.2" y1="41.2" x2="39.5" y2="44.2" stroke="#FFFFFF" strokeWidth="1.4" strokeLinecap="round" />
              <line x1="50.2" y1="41.2" x2="53.5" y2="44.2" stroke="#FFFFFF" strokeWidth="1.4" strokeLinecap="round" />
            </g>
          ) : (
            <g>
              <circle cx="40.5" cy="42.5" r="2" fill="#0F172A" />
              <circle cx="51.5" cy="42.5" r="2" fill="#0F172A" />
            </g>
          )}

          <polygon
            points="46,45 55.5,47.8 46,50.5"
            fill="#F59E0B"
            stroke="#0F172A"
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
        </svg>
      </button>

      <button
        type="button"
        className={`snowman-slot snowman-right ${lanternActive ? 'lantern-lit' : ''}`}
        onClick={onToggleLantern}
        aria-label={
          lanternActive
            ? 'Lantern Keeper snowman. Amber shelter beacon active. Click to dim lantern.'
            : 'Lantern Keeper snowman. Lantern unlit. Click to illuminate coldest shelter beacon.'
        }
        aria-pressed={lanternActive}
      >
        <svg
          width="88"
          height="104"
          viewBox="0 0 96 112"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          aria-hidden="true"
        >
          <defs>
            <radialGradient id="keeper-lantern-glow" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#FDE68A" stopOpacity="0.92" />
              <stop offset="45%" stopColor="#F59E0B" stopOpacity="0.48" />
              <stop offset="100%" stopColor="#F59E0B" stopOpacity="0" />
            </radialGradient>
          </defs>

          <ellipse cx="53" cy="102" rx="31" ry="6.8" fill="var(--snowman-mound)" />

          <path
            d="M68 64 L82 54 M76 58 L81 61"
            stroke="var(--snowman-twig)"
            strokeWidth="2.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M38 64 L20 55 L17 58"
            stroke="var(--snowman-twig)"
            strokeWidth="2.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {lanternActive && (
            <circle
              cx="17"
              cy="73"
              r="20"
              fill="url(#keeper-lantern-glow)"
              className="lantern-halo-pulse"
            />
          )}

          <g>
            <path
              d="M14 64 C14 58.5, 20 58.5, 20 64"
              stroke="var(--snowman-stroke)"
              strokeWidth="1.6"
              fill="none"
            />
            <polygon
              points="17,63 23.5,67 23.5,77 17,81 10.5,77 10.5,67"
              fill={lanternActive ? '#FEF3C7' : 'var(--lantern-glass-off)'}
              stroke="var(--snowman-stroke)"
              strokeWidth="1.8"
              strokeLinejoin="round"
            />
            <polygon
              points="17,66.2 21,69 21,75 17,77.8 13,75 13,69"
              fill={lanternActive ? '#F59E0B' : 'var(--snowman-shade)'}
            />
            {lanternActive && <circle cx="17" cy="72" r="2.6" fill="#FFFFFF" />}
            <rect
              x="12"
              y="62.2"
              width="10"
              height="3.2"
              rx="1.2"
              fill="#0F172A"
            />
            <rect
              x="12.5"
              y="79.8"
              width="9"
              height="3"
              rx="1.2"
              fill="#0F172A"
            />
          </g>

          {lanternActive && (
            <g className="lantern-embers">
              <circle cx="13" cy="61" r="1.5" fill="#F59E0B" className="ember ember-1" />
              <circle cx="20" cy="58" r="1.2" fill="#FCD34D" className="ember ember-2" />
              <circle cx="16" cy="55" r="1.35" fill="#F59E0B" className="ember ember-3" />
            </g>
          )}

          <circle
            cx="53"
            cy="83"
            r="19.5"
            fill="var(--snowman-body)"
            stroke="var(--snowman-stroke)"
            strokeWidth="2.2"
          />
          <path
            d="M62 66 A19.5 19.5 0 0 1 53 102.5 A13 19.5 0 0 0 62 66 Z"
            fill="var(--snowman-shade)"
          />
          <circle cx="53" cy="81" r="1.9" fill="#0F172A" />
          <circle cx="53" cy="89.5" r="1.9" fill="#0F172A" />

          <circle
            cx="53"
            cy="58"
            r="15"
            fill="var(--snowman-body)"
            stroke="var(--snowman-stroke)"
            strokeWidth="2.2"
          />
          <path
            d="M60 45 A15 15 0 0 1 53 73 A10 15 0 0 0 60 45 Z"
            fill="var(--snowman-shade)"
          />
          <circle cx="53" cy="56" r="1.9" fill="#0284C7" />
          <circle cx="53" cy="64" r="1.9" fill="#0284C7" />

          <circle
            cx="53"
            cy="33"
            r="13.5"
            fill="var(--snowman-body)"
            stroke="var(--snowman-stroke)"
            strokeWidth="2.2"
          />
          <path
            d="M59 21 A13.5 13.5 0 0 1 53 46.5 A9 13.5 0 0 0 59 21 Z"
            fill="var(--snowman-shade)"
          />

          <path
            d="M38.5 32 C38.5 14, 67.5 14, 67.5 32"
            stroke="#0284C7"
            strokeWidth="3.6"
            strokeLinecap="round"
            fill="none"
          />
          <circle
            cx="38"
            cy="32"
            r="5.6"
            fill="#38BDF8"
            stroke="var(--snowman-stroke)"
            strokeWidth="1.9"
          />
          <circle
            cx="68"
            cy="32"
            r="5.6"
            fill="#38BDF8"
            stroke="var(--snowman-stroke)"
            strokeWidth="1.9"
          />
          <circle cx="38" cy="32" r="2.2" fill="#0284C7" />
          <circle cx="68" cy="32" r="2.2" fill="#0284C7" />

          <circle cx="48.5" cy="31.5" r="1.8" fill="#0F172A" />
          <circle cx="57.5" cy="31.5" r="1.8" fill="#0F172A" />
          <polygon
            points="53,33.5 44.8,36.2 53,38.4"
            fill="#F59E0B"
            stroke="#0F172A"
            strokeWidth="1.35"
            strokeLinejoin="round"
          />
          <path
            d="M49 41.2 Q53 43.4 57 41.2"
            stroke="#0F172A"
            strokeWidth="1.5"
            strokeLinecap="round"
            fill="none"
          />
        </svg>
      </button>
    </>
  );
}
