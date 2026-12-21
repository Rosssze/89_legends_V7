import React from 'react';
import type { Player } from '../types/game';
import {
  evaluateHand,
  formatMoney,
  formatSignedMoney,
} from '../game/rules89';
import { useAnimatedScore } from '../hooks/useAnimatedNumber';
import { PlayingCard } from './PlayingCard';
import './OpponentSeat.css';

interface OpponentSeatProps {
  player: Player;
  isActive: boolean;
  compact: boolean;
}

export const OpponentSeat: React.FC<OpponentSeatProps> = ({
  player,
  isActive,
  compact,
}) => {
  const showEval = player.revealed && player.hand.length >= 2;
  const handEval = showEval ? evaluateHand(player.hand) : null;
  const { displayValue: animatedScore, flash } = useAnimatedScore(player.score);

  const deltaText =
    player.lastRoundDelta === null
      ? null
      : formatSignedMoney(player.lastRoundDelta);

  return (
    <div
      className={[
        'opp-seat',
        compact ? 'opp-seat--compact' : '',
        isActive ? 'opp-seat--active' : '',
        player.role === 'banker' ? 'opp-seat--banker' : '',
        player.lastOutcome ? `opp-seat--${player.lastOutcome}` : '',
      ]
        .filter(Boolean)
        .join(' ')}
      data-testid={`opponent-seat-${player.id}`}
    >
      {/* Header Row: Name, Role Tag, Money Balance */}
      <div className="opp-seat__header">
        <div className="opp-seat__identity">
          <span className="opp-seat__name">{player.name}</span>
          {player.role === 'banker' && (
            <span className="role-chip role-chip--banker" title="Banker / 莊家">
              莊 Banker
            </span>
          )}
        </div>
        <span
          className={`opp-seat__score ${
            flash ? `opp-seat__score--${flash}` : ''
          }`}
          title="Bankroll"
        >
          {formatMoney(animatedScore)}
        </span>
      </div>

      {/* Opponent Cards */}
      <div className="opp-seat__cards">
        {player.hand.length > 0 ? (
          player.hand.map((card, index) => (
            <div
              key={index}
              className="opp-seat__card-slot"
              style={{ zIndex: index + 1 }}
            >
              <PlayingCard card={card} animation="deal-to-opponent" />
            </div>
          ))
        ) : (
          <span className="opp-seat__bet-waiting">
            {player.role === 'banker' ? 'Banker' : `Bet ${formatMoney(player.bet)}`}
          </span>
        )}
      </div>

      {/* Live Hand Label, Bet Chip, or Showdown Outcome */}
      <div className="opp-seat__footer">
        {player.role === 'player' && player.bet > 0 && (
          <span className="bet-pill" title="Current wager">
            {formatMoney(player.bet)}
          </span>
        )}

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
          <span className="opp-seat__status">
            {isActive
              ? 'Deciding…'
              : player.hand.length === 0
                ? 'Ready'
                : player.hand.length === 3
                  ? '3 cards'
                  : player.turnDone
                    ? 'Ready'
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
  );
};
