import React from 'react';
import { formatSignedMoney } from '../game/rules89';
import './VictoryCelebration.css';

interface VictoryCelebrationProps {
  visible: boolean;
  delta: number;
  note: string | null;
}

const GOLDEN_SPARKLES = [
  { x: '-42%', y: '-38%', rot: '-25deg', delay: '0ms', size: 10 },
  { x: '-28%', y: '-55%', rot: '18deg', delay: '40ms', size: 8 },
  { x: '-14%', y: '-48%', rot: '45deg', delay: '80ms', size: 11 },
  { x: '0%', y: '-62%', rot: '-12deg', delay: '20ms', size: 9 },
  { x: '15%', y: '-50%', rot: '32deg', delay: '70ms', size: 11 },
  { x: '30%', y: '-56%', rot: '-40deg', delay: '50ms', size: 8 },
  { x: '44%', y: '-36%', rot: '22deg', delay: '90ms', size: 10 },
  { x: '-48%', y: '10%', rot: '60deg', delay: '60ms', size: 9 },
  { x: '48%', y: '12%', rot: '-55deg', delay: '30ms', size: 9 },
  { x: '-36%', y: '38%', rot: '35deg', delay: '100ms', size: 8 },
  { x: '-16%', y: '44%', rot: '-20deg', delay: '55ms', size: 10 },
  { x: '18%', y: '42%', rot: '28deg', delay: '85ms', size: 10 },
  { x: '38%', y: '36%', rot: '-32deg', delay: '45ms', size: 8 },
  { x: '-22%', y: '-22%', rot: '15deg', delay: '110ms', size: 7 },
  { x: '24%', y: '-24%', rot: '-18deg', delay: '120ms', size: 7 },
  { x: '0%', y: '48%', rot: '42deg', delay: '65ms', size: 9 },
];

/**
 * Lightweight < 3s golden victory celebration shown when the player wins a round.
 * Uses GPU-composited transform/opacity only and pointer-events: none so it never
 * blocks interaction with Next Round or Reaction buttons.
 */
export const VictoryCelebration: React.FC<VictoryCelebrationProps> = ({
  visible,
  delta,
  note,
}) => {
  if (!visible || delta <= 0) return null;

  return (
    <div
      className="victory-stage"
      aria-live="polite"
      data-testid="victory-celebration"
    >
      <div className="victory-burst" aria-hidden="true">
        {GOLDEN_SPARKLES.map((sp, idx) => (
          <span
            key={idx}
            className={`victory-sparkle ${idx % 2 === 0 ? 'victory-sparkle--star' : ''}`}
            style={
              {
                '--vx': sp.x,
                '--vy': sp.y,
                '--vrot': sp.rot,
                '--vdelay': sp.delay,
                width: `${sp.size}px`,
                height: `${sp.size}px`,
              } as React.CSSProperties
            }
          />
        ))}
      </div>

      <div className="victory-banner">
        <span className="victory-banner__eyebrow">
          {note || 'Round Victory'}
        </span>
        <span className="victory-banner__amount">
          {formatSignedMoney(delta)}
        </span>
      </div>
    </div>
  );
};
