import { useEffect, useRef } from 'react';

export type SnowLevel = 0 | 1 | 2 | 3;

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
    count: 32,
    speedMultiplier: 1.0,
    windBias: -0.06,
    windSpread: 0.34,
    swayAmp: 0.24,
    minRadius: 1.3,
    maxRadius: 2.9,
    minAlpha: 0.72,
    maxAlpha: 0.96,
  },
  1: {
    count: 75,
    speedMultiplier: 1.55,
    windBias: -0.26,
    windSpread: 0.5,
    swayAmp: 0.36,
    minRadius: 1.2,
    maxRadius: 3.3,
    minAlpha: 0.74,
    maxAlpha: 0.97,
  },
  2: {
    count: 135,
    speedMultiplier: 2.25,
    windBias: -0.78,
    windSpread: 0.72,
    swayAmp: 0.5,
    minRadius: 1.2,
    maxRadius: 3.7,
    minAlpha: 0.75,
    maxAlpha: 0.98,
  },
  3: {
    count: 220,
    speedMultiplier: 3.3,
    windBias: -1.65,
    windSpread: 1.05,
    swayAmp: 0.72,
    minRadius: 1.1,
    maxRadius: 4.2,
    minAlpha: 0.76,
    maxAlpha: 0.98,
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
    speedSeed: 0.36 + Math.random() * 0.52,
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
      const alphaScale = isNight ? 0.72 : 1.0;

      ctx.clearRect(0, 0, width, height);
      ctx.fillStyle = '#FFFFFF';
      ctx.shadowColor = isNight ? 'transparent' : 'rgba(15, 23, 42, 0.14)';
      ctx.shadowBlur = isNight ? 0 : 2.5;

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

        ctx.globalAlpha = Math.min(0.98, Math.max(0.25, alpha));
        ctx.beginPath();
        if (level === 3 && radius > 2.2) {
          ctx.ellipse(flake.x, flake.y, radius * 1.5, radius * 0.85, -0.34, 0, Math.PI * 2);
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
