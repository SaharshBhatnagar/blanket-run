import { useEffect, useRef } from 'react';

export type SnowLevel = 0 | 1 | 2 | 3;

export type WindMode = 'normal' | 'reverse' | 'swirl';

interface Flake {
  x: number;
  y: number;
  rSeed: number;
  speedSeed: number;
  driftSeed: number;
  phase: number;
  swayFreq: number;
  alphaSeed: number;
}

interface SnowProfile {
  count: number;
  speedMultiplier: number;
  windSpread: number;
  minRadius: number;
  maxRadius: number;
  minAlpha: number;
  maxAlpha: number;
}

interface WindTarget {
  bias: number;
  swayAmp: number;
  swayFreqMult: number;
  gustAmp: number;
}

const SNOW_PROFILES: Record<SnowLevel, SnowProfile> = {
  0: {
    count: 32,
    speedMultiplier: 1.0,
    windSpread: 0.32,
    minRadius: 1.3,
    maxRadius: 2.9,
    minAlpha: 0.72,
    maxAlpha: 0.96,
  },
  1: {
    count: 75,
    speedMultiplier: 1.55,
    windSpread: 0.48,
    minRadius: 1.2,
    maxRadius: 3.3,
    minAlpha: 0.74,
    maxAlpha: 0.97,
  },
  2: {
    count: 135,
    speedMultiplier: 2.25,
    windSpread: 0.7,
    minRadius: 1.2,
    maxRadius: 3.7,
    minAlpha: 0.75,
    maxAlpha: 0.98,
  },
  3: {
    count: 220,
    speedMultiplier: 3.3,
    windSpread: 1.02,
    minRadius: 1.1,
    maxRadius: 4.2,
    minAlpha: 0.76,
    maxAlpha: 0.98,
  },
};

function getWindTarget(windMode: WindMode, snowLevel: SnowLevel): WindTarget {
  if (windMode === 'reverse') {
    return {
      bias: -(0.78 + snowLevel * 0.44),
      swayAmp: 0.28 + snowLevel * 0.1,
      swayFreqMult: 1.15,
      gustAmp: 0,
    };
  }
  if (windMode === 'swirl') {
    return {
      bias: 0.04,
      swayAmp: 1.12 + snowLevel * 0.28,
      swayFreqMult: 2.3,
      gustAmp: 0.95 + snowLevel * 0.36,
    };
  }
  return {
    bias: 0.42 + snowLevel * 0.24,
    swayAmp: 0.24 + snowLevel * 0.09,
    swayFreqMult: 1.0,
    gustAmp: 0,
  };
}

interface SnowfallCanvasProps {
  snowLevel: SnowLevel;
  midnightMode: boolean;
  windMode: WindMode;
}

function createFlake(width: number, height: number): Flake {
  return {
    x: Math.random() * width,
    y: Math.random() * height,
    rSeed: Math.random(),
    speedSeed: 0.36 + Math.random() * 0.52,
    driftSeed: -0.5 + Math.random(),
    phase: Math.random() * Math.PI * 2,
    swayFreq: 0.008 + Math.random() * 0.014,
    alphaSeed: Math.random(),
  };
}

export function SnowfallCanvas({
  snowLevel,
  midnightMode,
  windMode,
}: SnowfallCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const flakesRef = useRef<Flake[]>([]);
  const configRef = useRef<{
    snowLevel: SnowLevel;
    midnightMode: boolean;
    windMode: WindMode;
  }>({
    snowLevel,
    midnightMode,
    windMode,
  });

  useEffect(() => {
    configRef.current = { snowLevel, midnightMode, windMode };
    const targetCount = SNOW_PROFILES[snowLevel].count;
    const flakes = flakesRef.current;
    const width = window.innerWidth;
    const height = window.innerHeight;
    while (flakes.length < targetCount) {
      flakes.push(createFlake(width, height));
    }
    if (flakes.length > targetCount) {
      flakes.length = targetCount;
    }
  }, [snowLevel, midnightMode, windMode]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return;
    }

    let rafId = 0;
    let width = window.innerWidth;
    let height = window.innerHeight;
    let lastTs = performance.now();
    let globalPhase = 0;

    const initialWind = getWindTarget(
      configRef.current.windMode,
      configRef.current.snowLevel,
    );
    const currentWind: WindTarget = { ...initialWind };

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    window.addEventListener('resize', resize);

    const initialTarget = SNOW_PROFILES[configRef.current.snowLevel].count;
    flakesRef.current = Array.from({ length: initialTarget }, () =>
      createFlake(width, height),
    );

    const draw = (ts: number) => {
      const frameScale = Math.min(2.0, Math.max(0.4, (ts - lastTs) / 16.667));
      lastTs = ts;

      const {
        snowLevel: level,
        midnightMode: isNight,
        windMode: activeWind,
      } = configRef.current;
      const profile = SNOW_PROFILES[level];
      const targetWind = getWindTarget(activeWind, level);
      const ease = 1 - Math.exp(-0.055 * frameScale);

      currentWind.bias += (targetWind.bias - currentWind.bias) * ease;
      currentWind.swayAmp += (targetWind.swayAmp - currentWind.swayAmp) * ease;
      currentWind.swayFreqMult += (targetWind.swayFreqMult - currentWind.swayFreqMult) * ease;
      currentWind.gustAmp += (targetWind.gustAmp - currentWind.gustAmp) * ease;

      globalPhase += 0.022 * frameScale;
      const gust = Math.sin(globalPhase) * currentWind.gustAmp;
      const alphaScale = isNight ? 0.72 : 1.0;

      ctx.clearRect(0, 0, width, height);
      ctx.fillStyle = '#FFFFFF';
      ctx.shadowColor = isNight ? 'transparent' : 'rgba(15, 23, 42, 0.14)';
      ctx.shadowBlur = isNight ? 0 : 2.5;

      for (const flake of flakesRef.current) {
        flake.phase += flake.swayFreq * currentWind.swayFreqMult * frameScale;
        const radius =
          profile.minRadius + flake.rSeed * (profile.maxRadius - profile.minRadius);
        const depthFactor = 0.72 + flake.rSeed * 0.56;
        const vy = flake.speedSeed * profile.speedMultiplier * depthFactor;
        const vx =
          (currentWind.bias + gust + flake.driftSeed * profile.windSpread) * depthFactor +
          Math.sin(flake.phase) * currentWind.swayAmp;

        flake.y += vy * frameScale;
        flake.x += vx * frameScale;

        if (flake.y > height + 8) {
          flake.y = -8;
          flake.x = Math.random() * width;
        }
        if (flake.x > width + 8) {
          flake.x = -8;
        } else if (flake.x < -8) {
          flake.x = width + 8;
        }

        const alpha =
          (profile.minAlpha + flake.alphaSeed * (profile.maxAlpha - profile.minAlpha)) *
          alphaScale;

        ctx.globalAlpha = Math.min(0.98, Math.max(0.25, alpha));
        ctx.beginPath();
        if (level === 3 && radius > 2.2) {
          const tilt = Math.max(-0.55, Math.min(0.55, vx * 0.16));
          ctx.ellipse(flake.x, flake.y, radius * 1.5, radius * 0.85, tilt, 0, Math.PI * 2);
        } else {
          ctx.arc(flake.x, flake.y, radius, 0, Math.PI * 2);
        }
        ctx.fill();
      }

      ctx.globalAlpha = 1;
      ctx.shadowBlur = 0;

      rafId = window.requestAnimationFrame(draw);
    };

    rafId = window.requestAnimationFrame(draw);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, []);

  return <canvas ref={canvasRef} className="snowfall-canvas" aria-hidden="true" />;
}
