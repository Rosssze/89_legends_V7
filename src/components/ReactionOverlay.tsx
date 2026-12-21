import React, { useState } from 'react';
import type { ReactionEvent, ReactionKind } from '../types/game';
import { soundEngine } from '../audio/soundEngine';
import cakePhoto from '../assets/reactions/cake.webp?inline';
import poopPhoto from '../assets/reactions/poop.webp?inline';
import bananaPhoto from '../assets/reactions/banana.webp?inline';
import './ReactionOverlay.css';

interface ReactionBarProps {
  bankerName: string;
  onThrow: (kind: ReactionKind) => void;
}

const REACTION_META: Record<
  ReactionKind,
  { imageUrl: string; label: string; splatText: string }
> = {
  cake: {
    imageUrl: cakePhoto,
    label: 'Cake',
    splatText: 'SPLAT!',
  },
  poop: {
    imageUrl: poopPhoto,
    label: 'Poo Poo',
    splatText: 'EWW!',
  },
  banana: {
    imageUrl: bananaPhoto,
    label: 'Banana',
    splatText: 'BONK!',
  },
};

// 8 radial impact burst vectors (dx, dy, rotation) for juicy splatter/sparkles
const BURST_VECTORS: Array<{ dx: string; dy: string; rot: string; delay: string }> = [
  { dx: '-76px', dy: '-54px', rot: '-35deg', delay: '0ms' },
  { dx: '0px', dy: '-82px', rot: '15deg', delay: '25ms' },
  { dx: '76px', dy: '-54px', rot: '40deg', delay: '10ms' },
  { dx: '92px', dy: '4px', rot: '75deg', delay: '35ms' },
  { dx: '68px', dy: '62px', rot: '120deg', delay: '20ms' },
  { dx: '0px', dy: '78px', rot: '180deg', delay: '40ms' },
  { dx: '-68px', dy: '62px', rot: '-120deg', delay: '15ms' },
  { dx: '-92px', dy: '4px', rot: '-75deg', delay: '30ms' },
];

/**
 * Playful animated reaction selector shown to Players whenever the Banker
 * instant-opens on Natural 8/9 or Two Face Cards (JJ/QQ/KK/JQ/JK/QK).
 * Players pick 1 specific character (Cake, Poo Poo, or Banana) and click Throw
 * so only their chosen object flies at the Banker with animations & sounds.
 */
export const ReactionBar: React.FC<ReactionBarProps> = ({
  bankerName,
  onThrow,
}) => {
  const [selectedKind, setSelectedKind] = useState<ReactionKind | null>(null);
  const [coolingDown, setCoolingDown] = useState(false);

  const handleSelect = (kind: ReactionKind) => {
    soundEngine.playButtonClick();
    setSelectedKind(kind);
  };

  const handleThrowSelected = () => {
    if (!selectedKind || coolingDown) return;
    onThrow(selectedKind);
    setCoolingDown(true);
    window.setTimeout(() => setCoolingDown(false), 650);
  };

  const selectedMeta = selectedKind ? REACTION_META[selectedKind] : null;

  return (
    <div
      className="reaction-bar"
      role="group"
      aria-label={`Select an object to throw at Banker ${bankerName}`}
      data-testid="reaction-bar"
    >
      <span className="reaction-bar__label">Pick 1 to throw:</span>

      <div className="reaction-bar__buttons">
        {(Object.keys(REACTION_META) as ReactionKind[]).map((kind) => {
          const item = REACTION_META[kind];
          const isSelected = selectedKind === kind;
          return (
            <button
              key={kind}
              id={`select-${kind}-btn`}
              type="button"
              className={`reaction-btn reaction-btn--${kind} ${
                isSelected ? 'reaction-btn--selected' : ''
              }`}
              aria-pressed={isSelected}
              onClick={() => handleSelect(kind)}
              title={`Select ${item.label}`}
            >
              <img
                src={item.imageUrl}
                alt={item.label}
                className={`reaction-btn__photo reaction-btn__photo--${kind}`}
              />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      <button
        id="throw-selected-reaction-btn"
        type="button"
        className="reaction-throw-btn"
        disabled={!selectedKind || coolingDown}
        onClick={handleThrowSelected}
        title={
          selectedMeta
            ? `Throw ${selectedMeta.label} at ${bankerName}`
            : 'Select Cake, Poo Poo, or Banana first'
        }
      >
        {selectedMeta ? `Throw ${selectedMeta.label}!` : 'Select 1 item'}
      </button>
    </div>
  );
};

interface ReactionOverlayProps {
  reactions: ReactionEvent[];
}

/**
 * Renders animated flying Cake, Poo Poo, or Banana arcing across the casino
 * felt onto the Banker with distinct trajectories, shockwave rings, radial
 * splatter/stink/star particles, and squash-and-stretch comic impact!
 */
export const ReactionOverlay: React.FC<ReactionOverlayProps> = ({
  reactions,
}) => {
  if (reactions.length === 0) return null;

  return (
    <div className="reaction-stage" aria-live="polite">
      {reactions.map((ev, index) => {
        const meta = REACTION_META[ev.kind];
        const offsetPx = ((index % 5) - 2) * 26;
        return (
          <div
            key={ev.id}
            className={`reaction-flight reaction-flight--${ev.kind} ${
              ev.targetIsBottom
                ? 'reaction-flight--to-bottom'
                : 'reaction-flight--to-top'
            }`}
            style={{ '--spread-x': `${offsetPx}px` } as React.CSSProperties}
          >
            {/* 1. Flying Animated Character Projectile */}
            <div className={`reaction-projectile reaction-projectile--${ev.kind}`}>
              <img
                src={meta.imageUrl}
                alt={meta.label}
                className="reaction-projectile__img"
              />
            </div>

            {/* 2. Impact Zone: Shockwave Ring + Radial Particles + Squashed Character */}
            <div className={`reaction-impact reaction-impact--${ev.kind}`}>
              <div className={`reaction-ring reaction-ring--${ev.kind}`} />

              <div className="reaction-particles" aria-hidden="true">
                {BURST_VECTORS.map((v, pIdx) => (
                  <span
                    key={pIdx}
                    className={`reaction-particle reaction-particle--${ev.kind} reaction-particle--v${pIdx % 3}`}
                    style={
                      {
                        '--dx': v.dx,
                        '--dy': v.dy,
                        '--rot': v.rot,
                        '--p-delay': v.delay,
                      } as React.CSSProperties
                    }
                  />
                ))}
              </div>

              <div className={`reaction-splat reaction-splat--${ev.kind}`}>
                <img
                  src={meta.imageUrl}
                  alt={meta.label}
                  className={`reaction-splat__img reaction-splat__img--${ev.kind}`}
                />
                <span className="reaction-splat__word">{meta.splatText}</span>
                <span className="reaction-splat__from">
                  {ev.fromName} → {ev.targetName}
                </span>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
};
