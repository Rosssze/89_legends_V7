import React, { useMemo } from 'react';
import type { CardData } from '../../types/game';
import { PlayingCard } from '../PlayingCard';
import type { ParticleBudget } from './victoryConfig';

export type CardVictoryPhase =
  | 'rising'
  | 'fanning'
  | 'energy'
  | 'exploded'
  | 'settled';

interface LegendaryCardVictoryProps {
  /** Deep visual-only cloned winning cards (never live game state) */
  cards: CardData[];
  /** Current choreography phase of Level 2 */
  phase: CardVictoryPhase;
  /** Whether OS prefers-reduced-motion is active */
  reducedMotion: boolean;
  /** Adaptive particle budget for mobile/desktop */
  budget: ParticleBudget;
}

/**
 * Level 2: Legendary Card Victory
 * - 0.0–0.5s: Visual clones of winning cards rise dramatically with golden glowing outlines
 * - 0.5–1.2s: Cards move to center, rotate in 3D, and arrange into a dramatic fan with depth shadows
 * - 1.2–1.8s: Glowing circular gold & electric-blue energy field builds with floating orbs
 * - 1.8s+:    Transitions seamlessly above the 89 LEGENDS VICTORY! banner on golden explosion
 */
export const LegendaryCardVictory: React.FC<LegendaryCardVictoryProps> = ({
  cards,
  phase,
  reducedMotion,
  budget,
}) => {
  const energyOrbs = useMemo(() => {
    const count = reducedMotion ? 0 : budget.energyOrbs;
    return Array.from({ length: count }, (_, idx) => {
      const angleDeg = (360 / Math.max(1, count)) * idx;
      const radiusPx = 92 + (idx % 4) * 26;
      const size = 4 + (idx % 4) * 2;
      const isBlue = idx % 2 === 1;
      const delayMs = (idx % 7) * 85;
      return { id: idx, angleDeg, radiusPx, size, isBlue, delayMs };
    });
  }, [budget.energyOrbs, reducedMotion]);

  const displayCards = cards.slice(0, 3);
  const total = displayCards.length;
  const showEnergyField = phase === 'energy';
  const isCompactDock = phase === 'exploded' || phase === 'settled';

  return (
    <div
      className={`vc-card-stage vc-card-stage--${phase} ${
        isCompactDock ? 'vc-card-stage--docked' : ''
      }`}
      aria-hidden="true"
      data-testid="legendary-card-victory"
    >
      {/* 1.2–1.8s: Circular Gold + Electric Blue Energy Field */}
      {showEnergyField && (
        <div className="vc-energy-field" data-testid="victory-energy-field">
          <div className="vc-energy-field__halo" />
          <div className="vc-energy-field__ring vc-energy-field__ring--outer" />
          <div className="vc-energy-field__ring vc-energy-field__ring--inner" />
          {!reducedMotion &&
            energyOrbs.map((orb) => (
              <span
                key={orb.id}
                className={`vc-energy-orb ${
                  orb.isBlue ? 'vc-energy-orb--blue' : 'vc-energy-orb--gold'
                }`}
                style={
                  {
                    width: `${orb.size}px`,
                    height: `${orb.size}px`,
                    '--orb-angle': `${orb.angleDeg}deg`,
                    '--orb-radius': `${orb.radiusPx}px`,
                    '--orb-delay': `${orb.delayMs}ms`,
                  } as React.CSSProperties
                }
              />
            ))}
        </div>
      )}

      {/* Visual-only cloned winning cards in dramatic 3D fan formation */}
      <div className="vc-card-fan">
        {displayCards.map((card, index) => {
          const mid = (total - 1) / 2;
          const offset = index - mid;
          const fanAngle = offset * (total === 2 ? 12 : 14);
          const fanX = offset * (total === 2 ? 44 : 52);
          const fanY = Math.abs(offset) * 14;
          const fanZ = (total - Math.abs(offset)) * 12;

          return (
            <div
              key={card.id}
              className="vc-card-clone-slot"
              style={
                {
                  '--fan-x': `${fanX}px`,
                  '--fan-y': `${fanY}px`,
                  '--fan-z': `${fanZ}px`,
                  '--fan-rot': `${fanAngle}deg`,
                  '--card-delay': `${index * 95}ms`,
                  zIndex: index + 2,
                } as React.CSSProperties
              }
            >
              <div className="vc-card-clone-frame">
                <PlayingCard card={{ ...card, faceUp: true }} />
                <div className="vc-card-clone-sheen" />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
