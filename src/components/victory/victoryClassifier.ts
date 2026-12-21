/**
 * Pure victory classification and payload builder for 89 Legends.
 * Strictly separated from rules89.ts and server/gameEngine.mjs — reads settled
 * round outcomes only and produces deep visual clones of cards so live game
 * state is never mutated.
 */

import type { CardData, Player, PlayerRole, TableState } from '../../types/game';
import type {
  MultiplayerRoundResult,
  MultiplayerRoomState,
} from '../../types/multiplayer';
import { evaluateHand } from '../../game/rules89';
import {
  VICTORY_TRIGGER_CONFIG,
  type VictoryLevel,
  type VictoryTriggerConfig,
} from './victoryConfig';

export interface VictoryViewerSummary {
  isWinner: boolean;
  delta: number;
  score: number;
  note: string | null;
}

export interface VictoryPayload {
  /** Authoritative round-settlement identifier used to prevent duplicate replays */
  resultId: string;
  /** Celebration level: 1 (Normal), 2 (Special), 3 (Exceptional) */
  level: VictoryLevel;
  /** Authoritative winner identity */
  winnerId: string;
  winnerName: string;
  winnerRole: PlayerRole;
  /** Round winnings delta (> 0) */
  roundDelta: number;
  /** Authoritative post-round bankroll / score */
  finalScore: number;
  /** Winning hand label (e.g. "Two Face · 2× Pair", "Natural 9") */
  handLabel: string | null;
  /** Brief highlight explaining why this celebration tier triggered */
  tierReason: string | null;
  /** Visual-only cloned cards (always faceUp: true); never references live state */
  winningCards: CardData[];
  /** Optional local viewer result summary when in multiplayer */
  viewerSummary?: VictoryViewerSummary;
}

export interface VictoryClassificationInput {
  isTwoFaceCards: boolean;
  isNatural89: boolean;
  multiplier: number;
  bankerFullSweep: boolean;
}

export interface VictoryClassificationResult {
  level: VictoryLevel;
  tierReason: string | null;
}

/**
 * Purely classifies an already-confirmed victory into Level 1, 2, or 3
 * using only existing 89 Legends hand attributes.
 */
export function classifyVictoryLevel(
  input: VictoryClassificationInput,
  config: VictoryTriggerConfig = VICTORY_TRIGGER_CONFIG
): VictoryClassificationResult {
  // Level 3: Exceptional Victory
  if (config.enableExceptionalOnTwoFaceCards && input.isTwoFaceCards) {
    return {
      level: 3,
      tierReason:
        input.multiplier >= 2
          ? `Two Face · ${input.multiplier}× Royal Hand`
          : 'Two Face · Unbeatable Hand',
    };
  }
  if (config.enableExceptionalOn3xTrips && input.multiplier >= 3) {
    return {
      level: 3,
      tierReason: '3× Three of a Kind',
    };
  }
  if (config.enableExceptionalOnBankerSweep && input.bankerFullSweep) {
    return {
      level: 3,
      tierReason: 'Banker Full Table Sweep',
    };
  }

  // Level 2: Special Victory
  if (config.enableSpecialOnNatural89 && input.isNatural89) {
    return {
      level: 2,
      tierReason:
        input.multiplier >= 2
          ? `Natural 8/9 · ${input.multiplier}× Bonus`
          : 'Natural 8/9 Victory',
    };
  }
  if (config.enableSpecialOn2xMultiplier && input.multiplier >= 2) {
    return {
      level: 2,
      tierReason: '2× Multiplier Victory',
    };
  }

  // Level 1: Normal Victory (default)
  return {
    level: config.defaultLevel,
    tierReason: null,
  };
}

/**
 * Creates safe, decoupled visual clones of cards for celebration animations.
 */
export function cloneCardsForCelebration(cards: readonly CardData[]): CardData[] {
  return cards.map((card, index) => ({
    id: `victory-clone-${index}-${card.id}`,
    rank: card.rank,
    suit: card.suit,
    faceUp: true,
  }));
}

/**
 * Selects the single highest-earning winner in a solo round, or null if no one won.
 */
function pickTopWinner(players: readonly Player[]): Player | null {
  const winners = players.filter((p) => (p.lastRoundDelta ?? 0) > 0);
  if (winners.length === 0) return null;

  return [...winners].sort((a, b) => {
    const deltaDiff = (b.lastRoundDelta ?? 0) - (a.lastRoundDelta ?? 0);
    if (deltaDiff !== 0) return deltaDiff;

    const evalA = a.hand.length >= 2 ? evaluateHand(a.hand) : null;
    const evalB = b.hand.length >= 2 ? evaluateHand(b.hand) : null;
    const scoreA =
      (evalA?.isTwoFaceCards ? 100 : 0) +
      (evalA?.multiplier ?? 1) * 15 +
      (evalA?.isNatural89 ? 10 : 0) +
      (evalA?.points ?? 0);
    const scoreB =
      (evalB?.isTwoFaceCards ? 100 : 0) +
      (evalB?.multiplier ?? 1) * 15 +
      (evalB?.isNatural89 ? 10 : 0) +
      (evalB?.points ?? 0);
    if (scoreB !== scoreA) return scoreB - scoreA;

    if (a.isHuman !== b.isHuman) return a.isHuman ? -1 : 1;
    if (a.role !== b.role) return a.role === 'banker' ? -1 : 1;
    return 0;
  })[0];
}

/**
 * Builds a VictoryPayload for Solo mode once the table enters `showdown`.
 * In Solo mode, celebrates when the human player wins the round (or falls back
 * if an explicit override level is requested for QA/preview).
 */
export function buildSoloVictoryPayload(
  table: TableState,
  sessionKey: string,
  overrideLevel?: VictoryLevel
): VictoryPayload | null {
  if (table.phase !== 'showdown') return null;

  const human = table.players[0];
  if (!human || (human.lastRoundDelta ?? 0) <= 0) {
    return null;
  }

  const humanEval = human.hand.length >= 2 ? evaluateHand(human.hand) : null;
  const nonBankers = table.players.filter((p) => p.role !== 'banker');
  const bankerFullSweep =
    human.role === 'banker' &&
    table.players.length >= VICTORY_TRIGGER_CONFIG.minPlayersForBankerSweep &&
    nonBankers.length >= 2 &&
    nonBankers.every((p) => p.lastOutcome === 'loss');

  const classification = overrideLevel
    ? { level: overrideLevel, tierReason: `Preview Level ${overrideLevel}` }
    : classifyVictoryLevel({
        isTwoFaceCards: humanEval?.isTwoFaceCards ?? false,
        isNatural89: humanEval?.isNatural89 ?? false,
        multiplier: humanEval?.multiplier ?? 1,
        bankerFullSweep,
      });

  return {
    resultId: `solo-${sessionKey}-r${table.roundNumber}`,
    level: classification.level,
    winnerId: human.id,
    winnerName: human.name,
    winnerRole: human.role,
    roundDelta: human.lastRoundDelta ?? 0,
    finalScore: human.score,
    handLabel: humanEval?.label ?? human.lastResultNote,
    tierReason: classification.tierReason ?? human.lastResultNote,
    winningCards: cloneCardsForCelebration(human.hand),
    viewerSummary: {
      isWinner: true,
      delta: human.lastRoundDelta ?? 0,
      score: human.score,
      note: human.lastResultNote,
    },
  };
}

/**
 * Builds a VictoryPayload strictly from server-confirmed multiplayer settlement data.
 * Ensures all clients in the room see the exact same authoritative winner, name,
 * score, and visual cloned cards.
 */
export function buildMultiplayerVictoryPayload(
  room: MultiplayerRoomState,
  viewerId: string,
  overrideLevel?: VictoryLevel
): VictoryPayload | null {
  if (room.phase !== 'showdown') return null;

  const serverResult: MultiplayerRoundResult | null | undefined = room.roundResult;
  const viewer = room.players.find((p) => p.id === viewerId) ?? null;

  if (serverResult) {
    const classification = overrideLevel
      ? { level: overrideLevel, tierReason: `Preview Level ${overrideLevel}` }
      : classifyVictoryLevel({
          isTwoFaceCards: serverResult.isTwoFaceCards,
          isNatural89: serverResult.isNatural89,
          multiplier: serverResult.multiplier,
          bankerFullSweep: serverResult.bankerFullSweep,
        });

    return {
      resultId: serverResult.resultId,
      level: classification.level,
      winnerId: serverResult.winnerId,
      winnerName: serverResult.winnerName,
      winnerRole: serverResult.winnerRole,
      roundDelta: serverResult.roundDelta,
      finalScore: serverResult.finalScore,
      handLabel: serverResult.handLabel,
      tierReason: classification.tierReason ?? serverResult.resultNote,
      winningCards: cloneCardsForCelebration(serverResult.winningCards),
      viewerSummary: viewer
        ? {
            isWinner: viewer.id === serverResult.winnerId,
            delta: viewer.lastRoundDelta ?? 0,
            score: viewer.score,
            note: viewer.lastResultNote,
          }
        : undefined,
    };
  }

  // Safe fallback if connected to an older server without `roundResult` metadata
  const mappedPlayers: Player[] = room.players.map((mp) => ({
    id: mp.id,
    name: mp.name,
    role: mp.role,
    score: mp.score,
    bet: mp.bet,
    hand: mp.hand,
    isHuman: mp.id === viewerId,
    revealed: mp.revealed,
    turnDone: mp.turnDone,
    lastRoundDelta: mp.lastRoundDelta,
    lastOutcome: mp.lastOutcome,
    lastResultNote: mp.lastResultNote,
  }));

  const topWinner = pickTopWinner(mappedPlayers);
  if (!topWinner || (topWinner.lastRoundDelta ?? 0) <= 0) return null;

  const winnerEval =
    topWinner.hand.length >= 2 ? evaluateHand(topWinner.hand) : null;
  const nonBankers = mappedPlayers.filter((p) => p.role !== 'banker');
  const bankerFullSweep =
    topWinner.role === 'banker' &&
    mappedPlayers.length >= VICTORY_TRIGGER_CONFIG.minPlayersForBankerSweep &&
    nonBankers.length >= 2 &&
    nonBankers.every((p) => p.lastOutcome === 'loss');

  const classification = overrideLevel
    ? { level: overrideLevel, tierReason: `Preview Level ${overrideLevel}` }
    : classifyVictoryLevel({
        isTwoFaceCards: winnerEval?.isTwoFaceCards ?? false,
        isNatural89: winnerEval?.isNatural89 ?? false,
        multiplier: winnerEval?.multiplier ?? 1,
        bankerFullSweep,
      });

  return {
    resultId: `${room.code}-r${room.roundNumber}-${topWinner.id}-${topWinner.score}`,
    level: classification.level,
    winnerId: topWinner.id,
    winnerName: topWinner.name,
    winnerRole: topWinner.role,
    roundDelta: topWinner.lastRoundDelta ?? 0,
    finalScore: topWinner.score,
    handLabel: winnerEval?.label ?? topWinner.lastResultNote,
    tierReason: classification.tierReason ?? topWinner.lastResultNote,
    winningCards: cloneCardsForCelebration(topWinner.hand),
    viewerSummary: viewer
      ? {
          isWinner: viewer.id === topWinner.id,
          delta: viewer.lastRoundDelta ?? 0,
          score: viewer.score,
          note: viewer.lastResultNote,
        }
      : undefined,
  };
}
