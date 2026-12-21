import React, { useEffect, useMemo, useRef } from 'react';
import {
  VICTORY_PALETTE,
  type ParticleBudget,
} from './victoryConfig';

interface EpicJackpotProps {
  /** 1.3s+: Expanding golden rays, shockwave, gold coins, stars, and sparkles */
  showJackpotBurst: boolean;
  /** 2.8–4.0s: Launch colorful multi-burst fireworks */
  showFireworks: boolean;
  /** 4.0s+: Fade temporary effects cleanly */
  settled: boolean;
  reducedMotion: boolean;
  budget: ParticleBudget;
}

interface FireworkParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  decay: number;
  color: string;
  twinkle: number;
}

/**
 * Level 3: Epic Jackpot & Colorful Fireworks Canvas Engine
 * - 1.3–2.0s: Golden energy rays, double shockwave, gold coins, stars & sparkles
 * - 2.8–4.0s: Colorful multi-burst fireworks (Gold, Electric Blue, Royal Purple, White)
 * - 4.0–5.0s: Smoothly fades temporary particles and halts RAF loop (0% idle CPU)
 */
export const EpicJackpot: React.FC<EpicJackpotProps> = ({
  showJackpotBurst,
  showFireworks,
  settled,
  reducedMotion,
  budget,
}) => {
  const fireworksCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const coinsAndStars = useMemo(() => {
    const count = reducedMotion ? 0 : budget.jackpotCoins;
    return Array.from({ length: count }, (_, idx) => {
      const angle = ((idx * 360) / Math.max(1, count) + (idx % 3) * 9) * (Math.PI / 180);
      const dist = 34 + (idx % 5) * 12;
      const tx = Math.cos(angle) * dist;
      const ty = Math.sin(angle) * dist * 0.78 - 8;
      const delayMs = (idx % 7) * 55;
      const kind: 'coin' | 'star' | 'spark' =
        idx % 3 === 0 ? 'coin' : idx % 3 === 1 ? 'star' : 'spark';
      return { id: idx, tx, ty, delayMs, kind };
    });
  }, [budget.jackpotCoins, reducedMotion]);

  // Multi-burst colorful fireworks canvas (active during 2.8–4.0s, stops on settle)
  useEffect(() => {
    if (!showFireworks || settled || reducedMotion) return;
    const canvas = fireworksCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, budget.maxDpr);
    const width = canvas.clientWidth || window.innerWidth;
    const height = canvas.clientHeight || window.innerHeight;
    canvas.width = Math.max(1, Math.floor(width * dpr));
    canvas.height = Math.max(1, Math.floor(height * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const palettes = [
      [VICTORY_PALETTE.metallicGold, VICTORY_PALETTE.metallicGoldLight, VICTORY_PALETTE.brightWhite],
      [VICTORY_PALETTE.electricBlue, VICTORY_PALETTE.electricBlueLight, VICTORY_PALETTE.brightWhite],
      [VICTORY_PALETTE.royalPurple, VICTORY_PALETTE.royalPurpleLight, VICTORY_PALETTE.metallicGoldLight],
    ];

    const particles: FireworkParticle[] = [];
    const burstTimers: number[] = [];

    const spawnBurst = (bx: number, by: number, paletteIdx: number) => {
      const colors = palettes[paletteIdx % palettes.length];
      const count = budget.particlesPerFirework;
      const baseSpeed = Math.min(width, height) * 0.0085;

      for (let i = 0; i < count; i++) {
        const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.18;
        const speed = baseSpeed * (0.45 + Math.random() * 1.15);
        particles.push({
          x: bx,
          y: by,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          size: 2.2 + Math.random() * 2.8,
          alpha: 1,
          decay: 0.013 + Math.random() * 0.009,
          color: colors[i % colors.length],
          twinkle: Math.random() * Math.PI * 2,
        });
      }
    };

    // Choreographed aerial positions framing the championship banner cleanly
    const burstSpecs = [
      { x: 0.22, y: 0.26, delay: 0, p: 0 },
      { x: 0.78, y: 0.24, delay: 220, p: 1 },
      { x: 0.5, y: 0.18, delay: 440, p: 2 },
      { x: 0.16, y: 0.44, delay: 680, p: 1 },
      { x: 0.84, y: 0.42, delay: 860, p: 0 },
      { x: 0.34, y: 0.22, delay: 1020, p: 2 },
      { x: 0.68, y: 0.2, delay: 1120, p: 0 },
    ].slice(0, budget.fireworkBursts);

    burstSpecs.forEach((spec) => {
      const id = window.setTimeout(() => {
        spawnBurst(width * spec.x, height * spec.y, spec.p);
      }, spec.delay);
      burstTimers.push(id);
    });

    let rafId = 0;
    let lastTime = performance.now();
    const startMs = lastTime;

    const tick = (now: number) => {
      const dt = Math.min(32, now - lastTime) / 16.667;
      lastTime = now;

      // Subtle dark fade creates silky firework trails without washing out backdrop
      ctx.globalCompositeOperation = 'destination-out';
      ctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
      ctx.fillRect(0, 0, width, height);
      ctx.globalCompositeOperation = 'lighter';

      let alive = 0;
      for (const p of particles) {
        if (p.alpha <= 0.015) continue;
        alive += 1;

        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vx *= Math.pow(0.955, dt);
        p.vy = p.vy * Math.pow(0.955, dt) + 0.08 * dt;
        p.alpha = Math.max(0, p.alpha - p.decay * dt);
        p.twinkle += 0.35 * dt;

        const flicker = 0.72 + 0.28 * Math.sin(p.twinkle);
        ctx.save();
        ctx.globalAlpha = p.alpha * flicker;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      if (alive > 0 || now - startMs < 1350) {
        rafId = window.requestAnimationFrame(tick);
      } else {
        ctx.clearRect(0, 0, width, height);
      }
    };

    rafId = window.requestAnimationFrame(tick);

    return () => {
      burstTimers.forEach((id) => window.clearTimeout(id));
      window.cancelAnimationFrame(rafId);
      ctx.clearRect(0, 0, width, height);
    };
  }, [
    showFireworks,
    settled,
    reducedMotion,
    budget.fireworkBursts,
    budget.particlesPerFirework,
    budget.maxDpr,
  ]);

  if (!showJackpotBurst) return null;

  return (
    <div
      className={`vc-jackpot ${settled ? 'vc-jackpot--settled' : ''}`}
      aria-hidden="true"
      data-testid="epic-jackpot"
    >
      {/* Expanding golden & royal energy rays */}
      <div
        className={`vc-jackpot__rays ${
          settled ? 'vc-jackpot__rays--ambient' : ''
        }`}
      />

      {/* Dramatic dual shockwave (Gold + Electric Blue) */}
      {!settled && !reducedMotion && (
        <>
          <div className="vc-jackpot__shockwave vc-jackpot__shockwave--gold" />
          <div className="vc-jackpot__shockwave vc-jackpot__shockwave--royal" />
        </>
      )}

      {/* Gold coins, stars, and sparkles burst */}
      {!settled && !reducedMotion && (
        <div className="vc-coins-layer">
          {coinsAndStars.map((item) => (
            <span
              key={item.id}
              className={`vc-jackpot-item vc-jackpot-item--${item.kind}`}
              style={
                {
                  '--coin-tx': `${item.tx.toFixed(1)}vw`,
                  '--coin-ty': `${item.ty.toFixed(1)}vh`,
                  '--coin-delay': `${item.delayMs}ms`,
                } as React.CSSProperties
              }
            >
              {item.kind === 'coin' ? '89' : ''}
            </span>
          ))}
        </div>
      )}

      {/* Colorful multi-burst fireworks canvas */}
      {showFireworks && !settled && !reducedMotion && (
        <canvas
          ref={fireworksCanvasRef}
          className="vc-fx-canvas vc-fx-canvas--fireworks"
          data-testid="victory-fireworks-canvas"
        />
      )}
    </div>
  );
};
