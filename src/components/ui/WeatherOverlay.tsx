import { useEffect, useRef } from 'react';
import { useAuth } from '../../hooks/useAuth';

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
}

export function WeatherOverlay() {
  const { weatherEffect, theme } = useAuth();
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (weatherEffect === 'none' || weatherEffect === 'aurora') return;
    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) return;

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animId = 0;
    let width = (canvas.width = window.innerWidth);
    let height = (canvas.height = window.innerHeight);

    const onResize = () => {
      if (!canvas) return;
      width = canvas.width = window.innerWidth;
      height = canvas.height = window.innerHeight;
    };
    window.addEventListener('resize', onResize);

    const count = weatherEffect === 'snow' ? 60 : 85;
    const particles: Particle[] = Array.from({ length: count }).map(() => ({
      x: Math.random() * width,
      y: Math.random() * height,
      vx: weatherEffect === 'snow' ? (Math.random() - 0.5) * 0.7 : -1.2,
      vy: weatherEffect === 'snow' ? 0.8 + Math.random() * 1.4 : 8 + Math.random() * 6,
      size: weatherEffect === 'snow' ? 1.5 + Math.random() * 2.5 : 10 + Math.random() * 12,
      alpha: weatherEffect === 'snow' ? 0.3 + Math.random() * 0.45 : 0.22 + Math.random() * 0.3,
    }));

    const render = () => {
      ctx.clearRect(0, 0, width, height);

      for (const p of particles) {
        p.x += p.vx;
        p.y += p.vy;

        if (weatherEffect === 'snow') {
          p.vx += (Math.random() - 0.5) * 0.04;
          p.vx = Math.max(-0.9, Math.min(0.9, p.vx));
        }

        if (p.y > height + 20) {
          p.y = -20;
          p.x = Math.random() * width;
        }
        if (p.x > width + 20) p.x = -20;
        if (p.x < -20) p.x = width + 20;

        if (weatherEffect === 'snow') {
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
          ctx.fillStyle =
            theme === 'dark'
              ? `rgba(255, 255, 255, ${p.alpha})`
              : `rgba(113, 113, 122, ${p.alpha * 0.8})`;
          ctx.fill();
        } else {
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(p.x - 2.5, p.y + p.size);
          ctx.strokeStyle =
            theme === 'dark'
              ? `rgba(125, 211, 252, ${p.alpha})`
              : `rgba(37, 99, 235, ${p.alpha * 0.75})`;
          ctx.lineWidth = 1.1;
          ctx.stroke();
        }
      }

      animId = window.requestAnimationFrame(render);
    };

    animId = window.requestAnimationFrame(render);
    return () => {
      window.cancelAnimationFrame(animId);
      window.removeEventListener('resize', onResize);
    };
  }, [weatherEffect, theme]);

  if (weatherEffect === 'none') return null;

  if (weatherEffect === 'aurora') {
    return (
      <div
        aria-hidden="true"
        className="fixed inset-0 pointer-events-none z-0 overflow-hidden"
      >
        <div className="absolute -top-32 left-1/4 w-[520px] h-[520px] rounded-full bg-rose-500/[0.08] blur-[120px] animate-pulse" />
        <div className="absolute bottom-0 right-1/5 w-[480px] h-[480px] rounded-full bg-sky-500/[0.07] blur-[130px]" />
      </div>
    );
  }

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="fixed inset-0 pointer-events-none z-40"
    />
  );
}
