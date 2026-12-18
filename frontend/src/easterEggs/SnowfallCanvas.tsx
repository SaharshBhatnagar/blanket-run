import { useEffect, useRef } from 'react';
import type { SnowLevel } from '../components/Header';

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
  windBias: number;
  windSpread: number;
  swayAmp: number;
  minRadius: number;
  maxRadius: number;
  minAlpha: number;
  maxAlpha: number;
}

const SNOW_PROFILES: Record<SnowLevel, SnowProfile> = {
  0: {
    count: 24,
    speedMultiplier: 1.0,
    windBias: 0,
    windSpread: 0.34,
    swayAmp: 0.22,
    minRadius: 1.2,
    maxRadius: 2.4,
    minAlpha: 0.45,
    maxAlpha: 0.82,
  },
  1: {
    count: 60,
    speedMultiplier: 1.5,
    windBias: -0.18,
    windSpread: 0.48,
    swayAmp: 0.34,
    minRadius: 1.1,
    maxRadius: 2.8,
    minAlpha: 0.5,
    maxAlpha: 0.88,
  },
  2: {
    count: 115,
    speedMultiplier: 2.2,
    windBias: -0.62,
    windSpread: 0.66,
    swayAmp: 0.48,
    minRadius: 1.0,
    maxRadius: 3.3,
    minAlpha: 0.52,
    maxAlpha: 0.92,
  },
  3: {
    count: 195,
    speedMultiplier: 3.2,
    windBias: -1.35,
    windSpread: 0.95,
    swayAmp: 0.68,
    minRadius: 1.0,
    maxRadius: 3.9,
    minAlpha: 0.56,
    maxAlpha: 0.96,
  },
};

interface SnowfallCanvasProps {
  snowLevel: SnowLevel;
  midnightMode: boolean;
}

function createFlake(width: number, height: number): Flake {
  return {
    x: Math.random() * width,
    y: Math.random() * height,
    rSeed: Math.random(),
    speedSeed: 0.34 + Math.random() * 0.48,
    driftSeed: -0.5 + Math.random(),
    phase: Math.random() * Math.PI * 2,
    swayFreq: 0.008 + Math.random() * 0.014,
    alphaSeed: Math.random(),
  };
}

export function SnowfallCanvas({ snowLevel, midnightMode }: SnowfallCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const flakesRef = useRef<Flake[]>([]);
  const configRef = useRef<{ snowLevel: SnowLevel; midnightMode: boolean }>({
    snowLevel,
    midnightMode,
  });

  useEffect(() => {
    configRef.current = { snowLevel, midnightMode };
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
  }, [snowLevel, midnightMode]);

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

      const { snowLevel: level, midnightMode: isNight } = configRef.current;
      const profile = SNOW_PROFILES[level];
      const alphaScale = isNight ? 0.78 : 1.0;

      ctx.clearRect(0, 0, width, height);

      for (const flake of flakesRef.current) {
        flake.phase += flake.swayFreq * frameScale;
        const radius =
          profile.minRadius + flake.rSeed * (profile.maxRadius - profile.minRadius);
        const depthFactor = 0.72 + flake.rSeed * 0.56;
        const vy = flake.speedSeed * profile.speedMultiplier * depthFactor;
        const vx =
          (profile.windBias + flake.driftSeed * profile.windSpread) * depthFactor +
          Math.sin(flake.phase) * profile.swayAmp;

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

        ctx.beginPath();
        if (level === 3 && radius > 2.2) {
          ctx.ellipse(flake.x, flake.y, radius * 1.45, radius * 0.85, -0.32, 0, Math.PI * 2);
        } else {
          ctx.arc(flake.x, flake.y, radius, 0, Math.PI * 2);
        }
        ctx.fillStyle = `rgba(255, 255, 255, ${alpha.toFixed(2)})`;
        ctx.fill();
      }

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
