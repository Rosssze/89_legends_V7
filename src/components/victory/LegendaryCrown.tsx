import React from 'react';
import type { PlayerRole } from '../../types/game';

export type CrownPhase = 'spotlight' | 'descending' | 'settled';

interface LegendaryCrownProps {
  winnerName: string;
  winnerRole: PlayerRole;
  phase: CrownPhase;
  reducedMotion: boolean;
}

/**
 * Level 3: Legendary Crown & Spotlight Avatar Crest
 * - 0.0–0.5s: Dramatic vertical spotlight focuses on the winning player's avatar crest
 * - 0.5–1.3s: Custom metallic-gold jeweled SVG crown descends from above with subtle 3D tilt
 * - 1.3s+:    Crown settles permanently above the winner's avatar with a golden contact glint
 */
export const LegendaryCrown: React.FC<LegendaryCrownProps> = ({
  winnerName,
  winnerRole,
  phase,
  reducedMotion,
}) => {
  const initial = winnerName.trim().charAt(0).toUpperCase() || 'L';
  const showCrown = phase === 'descending' || phase === 'settled';
  const isSettled = phase === 'settled';

  return (
    <div
      className={`vc-crown-stage vc-crown-stage--${phase}`}
      data-testid="legendary-crown"
    >
      {/* Cinematic overhead spotlight cone */}
      <div className="vc-spotlight" aria-hidden="true" />

      <div className="vc-winner-crest">
        {/* Descending 3D Metallic Gold Crown */}
        {showCrown && (
          <div
            className={`vc-crown-wrap ${
              isSettled ? 'vc-crown-wrap--settled' : 'vc-crown-wrap--descending'
            } ${reducedMotion ? 'vc-crown-wrap--reduced' : ''}`}
            aria-hidden="true"
          >
            <svg
              viewBox="0 0 160 112"
              className="vc-crown-svg"
              role="presentation"
            >
              <defs>
                <linearGradient id="vcGoldMain" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#fff6cf" />
                  <stop offset="32%" stopColor="#f6cc5b" />
                  <stop offset="68%" stopColor="#d19829" />
                  <stop offset="100%" stopColor="#8c5b10" />
                </linearGradient>
                <linearGradient id="vcGoldBand" x1="0%" y1="0%" x2="0%" y2="100%">
                  <stop offset="0%" stopColor="#ffe799" />
                  <stop offset="50%" stopColor="#d99f2c" />
                  <stop offset="100%" stopColor="#7a4c0a" />
                </linearGradient>
                <linearGradient id="vcRoyalVelvet" x1="0%" y1="0%" x2="0%" y2="100%">
                  <stop offset="0%" stopColor="#7c3aed" />
                  <stop offset="100%" stopColor="#2e1065" />
                </linearGradient>
                <radialGradient id="vcSapphire" cx="35%" cy="30%" r="70%">
                  <stop offset="0%" stopColor="#e0f2fe" />
                  <stop offset="45%" stopColor="#38bdf8" />
                  <stop offset="100%" stopColor="#1d4ed8" />
                </radialGradient>
              </defs>

              {/* Royal purple interior cap */}
              <path
                d="M32 76 Q80 32 128 76 Z"
                fill="url(#vcRoyalVelvet)"
                stroke="#f5cc5c"
                strokeWidth="1.5"
              />

              {/* Crown spikes & sculpted metallic arches */}
              <path
                d="M22 80 L14 34 L48 54 L80 18 L112 54 L146 34 L138 80 Z"
                fill="url(#vcGoldMain)"
                stroke="#fff3c4"
                strokeWidth="2.2"
                strokeLinejoin="round"
              />

              {/* Inner bevel accent lines */}
              <path
                d="M28 75 L23 44 L49 60 L80 28 L111 60 L137 44 L132 75"
                fill="none"
                stroke="#8a5a10"
                strokeWidth="1.4"
                strokeOpacity="0.65"
              />

              {/* Crown tip orbs / pearls */}
              <circle cx="14" cy="30" r="6" fill="url(#vcGoldMain)" stroke="#fff6cf" strokeWidth="1.5" />
              <circle cx="80" cy="13" r="8" fill="url(#vcGoldMain)" stroke="#ffffff" strokeWidth="1.8" />
              <circle cx="146" cy="30" r="6" fill="url(#vcGoldMain)" stroke="#fff6cf" strokeWidth="1.5" />

              {/* Metallic gold base band */}
              <rect
                x="22"
                y="76"
                width="116"
                height="20"
                rx="6"
                fill="url(#vcGoldBand)"
                stroke="#fff3c4"
                strokeWidth="2"
              />
              <line
                x1="28"
                y1="82"
                x2="132"
                y2="82"
                stroke="#fff6cf"
                strokeWidth="1"
                strokeOpacity="0.55"
              />

              {/* Center electric-blue diamond jewel & flanking white/purple gems */}
              <polygon
                points="80,78 88,86 80,94 72,86"
                fill="url(#vcSapphire)"
                stroke="#ffffff"
                strokeWidth="1.2"
              />
              <circle cx="48" cy="86" r="4.8" fill="#a78bfa" stroke="#fff3c4" strokeWidth="1.1" />
              <circle cx="112" cy="86" r="4.8" fill="#a78bfa" stroke="#fff3c4" strokeWidth="1.1" />
              <circle cx="33" cy="86" r="2.8" fill="#ffffff" />
              <circle cx="127" cy="86" r="2.8" fill="#ffffff" />
            </svg>

            {/* Impact chime halo when crown settles */}
            {isSettled && !reducedMotion && <div className="vc-crown-glint" />}
          </div>
        )}

        {/* Winner's Illuminated Avatar Medallion */}
        <div className="vc-winner-avatar">
          <div className="vc-winner-avatar__ring" aria-hidden="true" />
          <span className="vc-winner-avatar__initial">{initial}</span>
          {winnerRole === 'banker' && (
            <span className="vc-winner-avatar__role">莊</span>
          )}
        </div>
      </div>
    </div>
  );
};
