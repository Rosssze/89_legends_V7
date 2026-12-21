import React, { useEffect, useMemo, useRef } from 'react';
import {
  VICTORY_PALETTE,
  type ParticleBudget,
} from './victoryConfig';

interface GoldenExplosionProps {
  /** Whether the explosion sequence has triggered */
  active: boolean;
  /** Whether rotating golden light rays and falling sparkles should be shown */
  showRaysAndSparkles: boolean;
  /** True once temporary particles should fade out */
  settled: boolean;
  /** Whether OS prefers-reduced-motion is active */
  reducedMotion: boolean;
  /** Adaptive particle budget for current device */
  budget: ParticleBudget;
  /** Intensity variant (Level 1 standard vs Level 2/3 heightened) */
  intensity?: 'normal' | 'high';
}

interface BurstParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  decay: number;
  color: string;
  shape: 'circle' | 'diamond' | 'streak';
  rotation: number;
  vr: number;
}

/**
 * Reusable Golden Explosion visual engine (Level 1 hero & Level 2 climax):
 * - Bright golden flash & expanding circular shockwave
 * - Canvas-accelerated outward metallic-gold particle explosion (60 FPS, auto-stops RAF)
 * - Rotating cinematic golden light rays
 * - Gently falling golden sparkles
 */
export const GoldenExplosion: React.FC<GoldenExplosionProps> = ({
  active,
  showRaysAndSparkles,
  settled,
  reducedMotion,
  budget,
  intensity = 'normal',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const fallingSparkles = useMemo(() => {
    const count = reducedMotion ? 0 : budget.fallingSparkles;
    return Array.from({ length: count }, (_, idx) => {
      // Deterministic pleasing distribution across viewport width
      const seed = (idx * 37 + 13) % 100;
      const leftPct = 6 + ((seed * 88) / 100);
      const delayMs = (idx % 9) * 140;
      const durationMs = 1550 + (idx % 5) * 240;
      const size = 5 + (idx % 4) * 2;
      const isDiamond = idx % 3 === 0;
      return { id: idx, leftPct, delayMs, durationMs, size, isDiamond };
    });
  }, [budget.fallingSparkles, reducedMotion]);

  // GPU-friendly HTML5 canvas burst for crisp 60 FPS outward golden particles
  useEffect(() => {
    if (!active || settled || reducedMotion) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, budget.maxDpr);
    const width = canvas.clientWidth || window.innerWidth;
    const height = canvas.clientHeight || window.innerHeight;
    canvas.width = Math.max(1, Math.floor(width * dpr));
    canvas.height = Math.max(1, Math.floor(height * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const cx = width * 0.5;
    const cy = height * 0.45;
    const count = Math.round(
      budget.explosionParticles * (intensity === 'high' ? 1.2 : 1)
    );
    const colors = [
      VICTORY_PALETTE.metallicGoldLight,
      VICTORY_PALETTE.metallicGold,
      VICTORY_PALETTE.metallicGoldDeep,
      VICTORY_PALETTE.brightWhite,
      VICTORY_PALETTE.electricBlueLight,
    ];

    const particles: BurstParticle[] = Array.from({ length: count }, (_, i) => {
      const angle =
        (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.24;
      const speedBase = Math.min(width, height) * 0.0095;
      const speed =
        speedBase * (0.55 + Math.random() * 1.45) * (intensity === 'high' ? 1.15 : 1);
      const shapeRoll = i % 5;
      return {
        x: cx,
        y: cy,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 0.8,
        size: 2.5 + Math.random() * 4.8,
        alpha: 1,
        decay: 0.011 + Math.random() * 0.011,
        color: colors[i % colors.length],
        shape:
          shapeRoll === 0 ? 'diamond' : shapeRoll === 1 ? 'streak' : 'circle',
        rotation: angle,
        vr: (Math.random() - 0.5) * 0.14,
      };
    });

    let rafId = 0;
    let lastTime = performance.now();

    const frame = (now: number) => {
      const dt = Math.min(32, now - lastTime) / 16.667;
      lastTime = now;

      ctx.clearRect(0, 0, width, height);
      let alive = 0;

      for (const p of particles) {
        if (p.alpha <= 0.01) continue;
        alive += 1;

        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vx *= Math.pow(0.965, dt);
        p.vy = p.vy * Math.pow(0.965, dt) + 0.095 * dt;
        p.rotation += p.vr * dt;
        p.alpha = Math.max(0, p.alpha - p.decay * dt);

        ctx.save();
        ctx.globalAlpha = p.alpha;
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rotation);
        ctx.fillStyle = p.color;

        if (p.shape === 'diamond') {
          ctx.beginPath();
          ctx.moveTo(0, -p.size * 1.3);
          ctx.lineTo(p.size * 0.75, 0);
          ctx.lineTo(0, p.size * 1.3);
          ctx.lineTo(-p.size * 0.75, 0);
          ctx.closePath();
          ctx.fill();
        } else if (p.shape === 'streak') {
          ctx.fillRect(-p.size * 1.6, -p.size * 0.35, p.size * 3.2, p.size * 0.7);
        } else {
          ctx.beginPath();
          ctx.arc(0, 0, p.size * 0.7, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      if (alive > 0) {
        rafId = window.requestAnimationFrame(frame);
      } else {
        ctx.clearRect(0, 0, width, height);
      }
    };

    rafId = window.requestAnimationFrame(frame);
    return () => {
      window.cancelAnimationFrame(rafId);
      ctx.clearRect(0, 0, width, height);
    };
  }, [active, settled, reducedMotion, budget.explosionParticles, budget.maxDpr, intensity]);

  if (!active) return null;

  return (
    <div
      className={`vc-explosion ${settled ? 'vc-explosion--settled' : ''}`}
      aria-hidden="true"
      data-testid="golden-explosion"
    >
      {/* 0.0–0.4s: Bright golden flash */}
      {!settled && !reducedMotion && <div className="vc-explosion__flash" />}

      {/* 0.0–0.4s+: Expanding circular golden shockwaves */}
      {!settled && !reducedMotion && (
        <>
          <div className="vc-explosion__shockwave vc-explosion__shockwave--primary" />
          <div className="vc-explosion__shockwave vc-explosion__shockwave--secondary" />
        </>
      )}

      {/* 1.2s+: Rotating golden cinematic light rays */}
      {showRaysAndSparkles && (
        <div
          className={`vc-explosion__rays ${
            settled ? 'vc-explosion__rays--ambient' : ''
          }`}
        />
      )}

      {/* Outward golden particle burst canvas */}
      {!settled && !reducedMotion && (
        <canvas ref={canvasRef} className="vc-fx-canvas" />
      )}

      {/* Falling golden sparkles */}
      {showRaysAndSparkles && !settled && !reducedMotion && (
        <div className="vc-sparkles-layer">
          {fallingSparkles.map((sp) => (
            <span
              key={sp.id}
              className={`vc-falling-sparkle ${
                sp.isDiamond ? 'vc-falling-sparkle--diamond' : ''
              }`}
              style={
                {
                  left: `${sp.leftPct.toFixed(1)}%`,
                  width: `${sp.size}px`,
                  height: `${sp.size}px`,
                  '--sparkle-delay': `${sp.delayMs}ms`,
                  '--sparkle-dur': `${sp.durationMs}ms`,
                } as React.CSSProperties
              }
            />
          ))}
        </div>
      )}
    </div>
  );
};
