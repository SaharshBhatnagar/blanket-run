import { useEffect, useRef } from 'react';

interface Flake {
  x: number;
  y: number;
  r: number;
  speedY: number;
  driftX: number;
  phase: number;
  alpha: number;
}

interface SnowfallCanvasProps {
  active: boolean;
}

export function SnowfallCanvas({ active }: SnowfallCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!active) {
      return;
    }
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

    const flakeCount = Math.min(72, Math.max(36, Math.floor(width / 22)));
    const flakes: Flake[] = Array.from({ length: flakeCount }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      r: 0.9 + Math.random() * 2.1,
      speedY: 0.35 + Math.random() * 0.85,
      driftX: -0.22 + Math.random() * 0.44,
      phase: Math.random() * Math.PI * 2,
      alpha: 0.18 + Math.random() * 0.48,
    }));

    const draw = () => {
      ctx.clearRect(0, 0, width, height);
      for (const flake of flakes) {
        flake.phase += 0.012;
        flake.y += flake.speedY;
        flake.x += flake.driftX + Math.sin(flake.phase) * 0.25;

        if (flake.y > height + 6) {
          flake.y = -6;
          flake.x = Math.random() * width;
        }
        if (flake.x > width + 6) {
          flake.x = -6;
        } else if (flake.x < -6) {
          flake.x = width + 6;
        }

        ctx.beginPath();
        ctx.arc(flake.x, flake.y, flake.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(186, 230, 253, ${flake.alpha.toFixed(2)})`;
        ctx.fill();
      }
      rafId = window.requestAnimationFrame(draw);
    };

    rafId = window.requestAnimationFrame(draw);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, [active]);

  if (!active) {
    return null;
  }

  return <canvas ref={canvasRef} className="snowfall-canvas" aria-hidden="true" />;
}
