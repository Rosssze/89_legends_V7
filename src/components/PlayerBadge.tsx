import React from 'react';
import type { HandEvaluation, Player } from '../types/game';
import { formatMoney, formatSignedMoney } from '../game/rules89';
import { useAnimatedScore } from '../hooks/useAnimatedNumber';
import './PlayerBadge.css';

interface PlayerBadgeProps {
  player: Player;
  isActive: boolean;
  handEval: HandEvaluation | null;
}

export const PlayerBadge: React.FC<PlayerBadgeProps> = ({
  player,
  isActive,
  handEval,
}) => {
  const initial = player.name.trim().charAt(0).toUpperCase() || 'P';
  const { displayValue: animatedScore, flash } = useAnimatedScore(player.score);

  const deltaText =
    player.lastRoundDelta === null
      ? null
      : formatSignedMoney(player.lastRoundDelta);

  return (
    <div
      className={[
        'player-badge',
        isActive ? 'player-badge--active' : '',
        player.lastOutcome ? `player-badge--${player.lastOutcome}` : '',
      ]
        .filter(Boolean)
        .join(' ')}
      data-testid={`player-badge-${player.id}`}
    >
      <div className="player-badge__avatar" aria-hidden="true">
        {initial}
      </div>

      <div className="player-badge__info">
        <div className="player-badge__name-row">
          <span className="player-badge__name">{player.name}</span>
          <span
            className={`role-chip ${
              player.role === 'banker' ? 'role-chip--banker' : 'role-chip--player'
            }`}
          >
            {player.role === 'banker' ? '莊 Banker' : 'Player'}
          </span>
          {isActive && (
            <span className="turn-pill" data-testid="your-turn-pill">
              YOUR TURN
            </span>
          )}
          {player.role === 'player' && player.bet > 0 && (
            <span className="bet-pill" data-testid="human-bet-pill">
              Bet {formatMoney(player.bet)}
            </span>
          )}
        </div>

        <div className="player-badge__meta-row">
          {handEval ? (
            <span
              className={`hand-pill ${
                handEval.isTwoFaceCards
                  ? 'hand-pill--special'
                  : handEval.isNatural89
                    ? 'hand-pill--natural'
                    : ''
              }`}
            >
              {handEval.label}
            </span>
          ) : (
            <span className="player-badge__cards">
              {player.hand.length === 0
                ? 'Ready to deal'
                : `${player.hand.length} ${player.hand.length === 1 ? 'card' : 'cards'}`}
            </span>
          )}

          {deltaText && (
            <span
              className={`delta-pill delta-pill--${player.lastOutcome ?? 'tie'}`}
            >
              {deltaText}
            </span>
          )}
        </div>
      </div>

      <div
        className={`player-badge__score-box ${
          flash ? `player-badge__score-box--${flash}` : ''
        }`}
        aria-label={`${player.name} cash ${formatMoney(player.score)}`}
      >
        <span className="player-badge__score-label">Cash</span>
        <span className="player-badge__score-value">
          {formatMoney(animatedScore)}
        </span>
      </div>
    </div>
  );
};
