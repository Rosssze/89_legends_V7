import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  CardData,
  GameConfig,
  ReactionEvent,
  ReactionKind,
  TableState,
} from '../types/game';
import {
  CHIP_PRESETS,
  DEFAULT_BET,
  MAX_BET,
  MIN_BET,
  beginDealingPhase,
  buildInitialDealOrder,
  clampBet,
  createBettingState,
  createInitialPlayers,
  dealCardToSeat,
  evaluateHand,
  finishInitialDeal,
  formatMoney,
  performDrawThirdCard,
  performStand,
  shouldAiDrawThirdCard,
} from '../game/rules89';
import { soundEngine } from '../audio/soundEngine';
import { victorySoundManager } from '../audio/victorySoundManager';
import { PlayingCard } from './PlayingCard';
import { PlayerBadge } from './PlayerBadge';
import { OpponentSeat } from './OpponentSeat';
import { RulesModal } from './RulesModal';
import { ReactionBar, ReactionOverlay } from './ReactionOverlay';
import {
  VictoryCelebration,
  buildSoloVictoryPayload,
  type VictoryPayload,
} from './VictoryCelebration';
import { AudioControls } from './AudioControls';
import './GameTable.css';

interface GameTableProps {
  config: GameConfig;
  isMuted: boolean;
  onToggleMute: () => void;
  onReturnToWelcome: () => void;
}

const DECK_PREVIEW_CARD: CardData = {
  id: 'deck-top-back',
  suit: 'spades',
  rank: 'A',
  faceUp: false,
};

function getPlayerFanStyle(index: number, total: number): React.CSSProperties {
  if (total <= 1) return { zIndex: 1 };
  const midpoint = (total - 1) / 2;
  const offset = index - midpoint;
  const rotation = offset * (total === 2 ? 4.5 : 5.5);
  const arcY = Math.abs(offset) * Math.abs(offset) * 2.2;

  return {
    transform: `translateY(${arcY.toFixed(1)}px) rotate(${rotation.toFixed(1)}deg)`,
    zIndex: index + 1,
  };
}

function getOpponentDensityTier(oppCount: number): string {
  if (oppCount <= 1) return 'single';
  if (oppCount <= 3) return 'few';
  if (oppCount <= 6) return 'medium';
  return 'many';
}

export const GameTable: React.FC<GameTableProps> = ({
  config,
  onReturnToWelcome,
}) => {
  const [table, setTable] = useState<TableState>(() =>
    createBettingState(createInitialPlayers(config), 1, true)
  );
  const [dealSession, setDealSession] = useState(0);
  const [betSecondsLeft, setBetSecondsLeft] = useState(10);
  const [aiBetsReady, setAiBetsReady] = useState(
    () => config.humanRole !== 'banker'
  );
  const [showRules, setShowRules] = useState(false);
  const [reactions, setReactions] = useState<ReactionEvent[]>([]);
  const [selectedCardId, setSelectedCardId] = useState<string | null>(null);
  const [isActionLock, setIsActionLock] = useState(false);
  const [victoryPayload, setVictoryPayload] = useState<VictoryPayload | null>(null);

  const timersRef = useRef<number[]>([]);
  const lastShowdownRoundRef = useRef<number>(0);
  const matchSessionRef = useRef<string>(`m-${Date.now()}`);
  const seenVictoryIdsRef = useRef<Set<string>>(new Set());

  const clearScheduledTimers = useCallback(() => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
  }, []);

  const launchReaction = useCallback(
    (
      kind: ReactionKind,
      fromName: string,
      targetName: string,
      targetIsBottom: boolean
    ) => {
      soundEngine.playThrowReaction(kind);
      const ev: ReactionEvent = {
        id: `rx-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        kind,
        fromName,
        targetName,
        targetIsBottom,
      };
      setReactions((prev) => [...prev.slice(-7), ev]);
      const removeTimer = window.setTimeout(() => {
        setReactions((prev) => prev.filter((item) => item.id !== ev.id));
      }, 2350);
      timersRef.current.push(removeTimer);
    },
    []
  );

  // When the human IS the Banker and instant-opens in Solo mode, 1 AI player
  // playfully throws 1 single chosen object (never throwing all 3 at once).
  // When the human is a Player, nothing auto-throws — the player picks 1 item.
  useEffect(() => {
    if (table.phase !== 'showdown' || !table.bankerInstantOpened) return;
    const banker = table.players[table.bankerIndex];
    if (!banker || !banker.isHuman) return;

    const firstAiPlayer = table.players.find(
      (p) => !p.isHuman && p.role !== 'banker'
    );
    if (!firstAiPlayer) return;

    const kinds: ReactionKind[] = ['cake', 'poop', 'banana'];
    const t = window.setTimeout(() => {
      const kind = kinds[Math.floor(Math.random() * kinds.length)];
      launchReaction(kind, firstAiPlayer.name, banker.name, true);
    }, 650);
    timersRef.current.push(t);
  }, [
    table.phase,
    table.bankerInstantOpened,
    table.bankerIndex,
    table.players,
    launchReaction,
  ]);

  /**
   * 10-second betting countdown in Solo mode:
   * - If human is Player: auto-places $25 and starts dealing if 10s expires.
   * - If human is Banker: AI players finish placing bets (~1.2s) before Banker can Deal.
   */
  useEffect(() => {
    if (table.phase !== 'betting') return;

    if (config.humanRole === 'banker') {
      const readyTimer = window.setTimeout(() => {
        setAiBetsReady(true);
      }, 1100);
      return () => window.clearTimeout(readyTimer);
    }

    const interval = window.setInterval(() => {
      setBetSecondsLeft((prev) => {
        if (prev <= 1) {
          window.clearInterval(interval);
          // Auto-place $25 and start dealing when 10 seconds run out
          soundEngine.playChipClick();
          setTable((curr) => {
            if (curr.phase !== 'betting') return curr;
            const withAutoBet: TableState = {
              ...curr,
              players: curr.players.map((p, idx) =>
                idx === 0 ? { ...p, bet: DEFAULT_BET } : p
              ),
            };
            return {
              ...beginDealingPhase(withAutoBet),
              statusMessage: `Time's up! Auto-bet $${DEFAULT_BET} placed — dealing cards…`,
            };
          });
          setDealSession((s) => s + 1);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => window.clearInterval(interval);
  }, [table.phase, table.roundNumber, config.humanRole]);

  /**
   * Animated 2-pass dealing sequence triggered whenever the user clicks "Deal Cards".
   */
  useEffect(() => {
    if (dealSession === 0) return;

    clearScheduledTimers();
    soundEngine.playShuffle();

    const totalPlayers = Math.max(2, Math.min(10, config.totalPlayers));
    const bankerIndex = config.humanRole === 'banker' ? 0 : 1;
    const dealOrder = buildInitialDealOrder(totalPlayers, bankerIndex);

    const initialDelayMs = 220;
    const stepIntervalMs = totalPlayers <= 6 ? 105 : 90;

    dealOrder.forEach((seatIdx, step) => {
      const timerId = window.setTimeout(() => {
        soundEngine.playCardDeal();
        setTable((prev) => dealCardToSeat(prev, seatIdx).nextState);
      }, initialDelayMs + step * stepIntervalMs);

      timersRef.current.push(timerId);
    });

    const finishTimerId = window.setTimeout(() => {
      setTable((prev) => finishInitialDeal(prev));
    }, initialDelayMs + dealOrder.length * stepIntervalMs + 240);

    timersRef.current.push(finishTimerId);

    return () => clearScheduledTimers();
  }, [dealSession, config.totalPlayers, config.humanRole, clearScheduledTimers]);

  /**
   * Runs AI player & AI banker 3rd-card decisions step by step.
   */
  useEffect(() => {
    if (table.phase !== 'player_turns' && table.phase !== 'banker_turn') {
      return;
    }
    if (table.activePlayerIndex === null) return;

    const activeSeat = table.players[table.activePlayerIndex];
    if (!activeSeat || activeSeat.isHuman || activeSeat.turnDone) return;

    const activeIndex = table.activePlayerIndex;
    const delayMs = table.players.length <= 5 ? 600 : 400;

    const aiTimer = window.setTimeout(() => {
      const shouldDraw = shouldAiDrawThirdCard(
        activeSeat.hand,
        activeSeat.role === 'banker'
      );

      if (shouldDraw) {
        soundEngine.playCardDeal();
        setTable((prev) => performDrawThirdCard(prev, activeIndex));
      } else {
        soundEngine.playButtonClick();
        setTable((prev) => performStand(prev, activeIndex));
      }
    }, delayMs);

    return () => window.clearTimeout(aiTimer);
  }, [table.phase, table.activePlayerIndex, table.players]);

  /**
   * Triggers the multi-level victory celebration once per completed winning round
   * (or plays a gentle cue on loss/tie without overlapping celebration audio).
   */
  useEffect(() => {
    if (
      table.phase === 'showdown' &&
      lastShowdownRoundRef.current !== table.roundNumber
    ) {
      lastShowdownRoundRef.current = table.roundNumber;
      const payload = buildSoloVictoryPayload(table, matchSessionRef.current);

      if (payload && !seenVictoryIdsRef.current.has(payload.resultId)) {
        seenVictoryIdsRef.current.add(payload.resultId);
        const startT = window.setTimeout(() => setVictoryPayload(payload), 60);
        timersRef.current.push(startT);
      } else {
        const humanDelta = table.players[0]?.lastRoundDelta ?? 0;
        soundEngine.playShowdownCue(humanDelta >= 0);
      }
    }
  }, [table]);

  const handleSetBet = (amount: number) => {
    if (table.phase !== 'betting') return;
    const clamped = clampBet(amount);
    soundEngine.playChipClick();
    setTable((prev) => ({
      ...prev,
      players: prev.players.map((p, idx) =>
        idx === 0 ? { ...p, bet: clamped } : p
      ),
    }));
  };

  const handleDealCards = () => {
    if (table.phase !== 'betting') return;
    if (config.humanRole === 'banker' && !aiBetsReady) return;
    soundEngine.playButtonClick();
    lastShowdownRoundRef.current = 0;
    setTable((prev) => beginDealingPhase(prev));
    setDealSession((prev) => prev + 1);
  };

  const handleTopUp = () => {
    soundEngine.playChipClick();
    setTable((prev) => ({
      ...prev,
      players: prev.players.map((p, idx) =>
        idx === 0 ? { ...p, score: p.score + 1000 } : p
      ),
    }));
  };

  const triggerActionLock = () => {
    setIsActionLock(true);
    const t = window.setTimeout(() => setIsActionLock(false), 320);
    timersRef.current.push(t);
  };

  const handleDrawThirdCard = () => {
    if (table.activePlayerIndex !== 0 || isActionLock) return;
    triggerActionLock();
    soundEngine.playCardDeal();
    setTable((prev) => performDrawThirdCard(prev, 0));
  };

  const handleStand = () => {
    if (table.activePlayerIndex !== 0 || isActionLock) return;
    triggerActionLock();
    soundEngine.playButtonClick();
    setTable((prev) => performStand(prev, 0));
  };

  const handleNextRound = () => {
    soundEngine.playButtonClick();
    victorySoundManager.stopAll();
    clearScheduledTimers();
    lastShowdownRoundRef.current = 0;
    setVictoryPayload(null);
    setSelectedCardId(null);
    setIsActionLock(false);
    setBetSecondsLeft(10);
    setAiBetsReady(config.humanRole !== 'banker');
    setTable((prev) =>
      createBettingState(prev.players, prev.roundNumber + 1, false)
    );
  };

  const handleRestartGame = () => {
    soundEngine.playButtonClick();
    victorySoundManager.stopAll();
    clearScheduledTimers();
    lastShowdownRoundRef.current = 0;
    matchSessionRef.current = `m-${Date.now()}`;
    seenVictoryIdsRef.current.clear();
    setVictoryPayload(null);
    setDealSession(0);
    setSelectedCardId(null);
    setIsActionLock(false);
    setBetSecondsLeft(10);
    setAiBetsReady(config.humanRole !== 'banker');
    setTable(createBettingState(createInitialPlayers(config), 1, true));
  };

  const humanPlayer = table.players[0];
  const opponents = table.players.slice(1);
  const densityTier = getOpponentDensityTier(opponents.length);
  const isCompactOpponents = opponents.length >= 4;

  const isHumanTurn =
    (table.phase === 'player_turns' || table.phase === 'banker_turn') &&
    table.activePlayerIndex === 0;

  const humanHandEval = useMemo(() => {
    if (!humanPlayer || humanPlayer.hand.length < 2) return null;
    return evaluateHand(humanPlayer.hand);
  }, [humanPlayer]);

  const canHumanDraw =
    isHumanTurn &&
    table.deck.length > 0 &&
    !(humanHandEval?.mustRevealImmediately ?? false);

  const totalTableAction = useMemo(
    () => table.players.reduce((sum, p) => sum + p.bet, 0),
    [table.players]
  );

  return (
    <div className="casino-room">
      {/* Top Bar Controls */}
      <header className="table-header">
        <div className="table-header__brand">
          <img
            src="/logo-89-legends.png"
            alt="89 Legends logo"
            className="table-header__logo-img"
          />
          <span className="table-header__logo">89 Legends</span>
          <span className="table-header__meta">
            Round {table.roundNumber} · {table.players.length} Players
          </span>
        </div>

        <nav className="table-header__actions" aria-label="Game controls">
          <button
            id="rules-btn"
            type="button"
            className="btn-table-control"
            onClick={() => {
              soundEngine.playButtonClick();
              setShowRules(true);
            }}
          >
            <span>Rules</span>
          </button>

          <AudioControls buttonId="mute-toggle-btn" />

          <button
            id="restart-game-btn"
            type="button"
            className="btn-table-control"
            onClick={handleRestartGame}
          >
            <span aria-hidden="true">↻</span>
            <span>Restart Game</span>
          </button>

          <button
            id="back-to-menu-btn"
            type="button"
            className="btn-table-control"
            onClick={() => {
              soundEngine.playButtonClick();
              onReturnToWelcome();
            }}
          >
            <span>Menu</span>
          </button>
        </nav>
      </header>

      {/* Luxury Casino Table Frame */}
      <main className="table-frame">
        <div className="table-bumper">
          <div className={`table-felt table-felt--${densityTier}`}>
            {/* Brass Pinstripe & Debossed Watermark */}
            <div className="table-felt__inlay" aria-hidden="true">
              <span className="table-felt__watermark">89</span>
            </div>

            {/* Opponents Arc / Grid (1 to 9 other players) */}
            <section
              className={`opponents-grid opponents-grid--${densityTier}`}
              aria-label="Other players"
            >
              {opponents.map((seat, idx) => {
                const actualIndex = idx + 1;
                return (
                  <OpponentSeat
                    key={seat.id}
                    player={seat}
                    isActive={table.activePlayerIndex === actualIndex}
                    compact={isCompactOpponents}
                  />
                );
              })}
            </section>

            {/* Center Arena: 3D Deck + Status + Betting / Decision Controls */}
            <section className="center-arena" aria-label="Deck and table controls">
              <div className="deck-row">
                <button
                  id="draw-deck-btn"
                  type="button"
                  className={`deck-stack ${
                    canHumanDraw ? 'deck-stack--prompt' : ''
                  }`}
                  onClick={handleDrawThirdCard}
                  disabled={!canHumanDraw}
                  aria-label={`Deck with ${table.deck.length} cards remaining`}
                  title={
                    canHumanDraw
                      ? 'Click to draw your 3rd card'
                      : `${table.deck.length} cards remaining in deck`
                  }
                >
                  {table.deck.length > 10 && (
                    <div className="deck-stack__layer deck-stack__layer--3" />
                  )}
                  {table.deck.length > 3 && (
                    <div className="deck-stack__layer deck-stack__layer--2" />
                  )}
                  <div className="deck-stack__top">
                    <PlayingCard card={DECK_PREVIEW_CARD} />
                  </div>
                </button>

                <div className="center-hud">
                  <span className="arena-caption">
                    Deck · {table.deck.length} left · Table Bets{' '}
                    {formatMoney(totalTableAction)}
                  </span>

                  <div className="table-status" role="status" aria-live="polite">
                    {table.statusMessage}
                  </div>

                  {/* Pre-Round Betting Panel ($5 – $500) */}
                  {table.phase === 'betting' && (
                    <div className="betting-panel" data-testid="betting-panel">
                      {humanPlayer.role === 'player' && (
                        <>
                          <div className="chip-rack" role="group" aria-label="Quick bet chips">
                            {CHIP_PRESETS.map((chip) => (
                              <button
                                key={chip}
                                id={`chip-${chip}`}
                                type="button"
                                className={`casino-chip casino-chip--${chip} ${
                                  humanPlayer.bet === chip
                                    ? 'casino-chip--selected'
                                    : ''
                                }`}
                                onClick={() => handleSetBet(chip)}
                              >
                                ${chip}
                              </button>
                            ))}
                          </div>

                          <div className="bet-slider-row">
                            <button
                              id="bet-minus-btn"
                              type="button"
                              className="bet-step-btn"
                              onClick={() => handleSetBet(humanPlayer.bet - 5)}
                              disabled={humanPlayer.bet <= MIN_BET}
                              aria-label="Decrease bet by $5"
                            >
                              −$5
                            </button>

                            <input
                              id="bet-slider"
                              type="range"
                              min={MIN_BET}
                              max={MAX_BET}
                              step={5}
                              value={humanPlayer.bet}
                              onChange={(e) =>
                                handleSetBet(Number(e.target.value))
                              }
                              className="bet-slider"
                              aria-label="Bet amount from $5 to $500"
                            />

                            <button
                              id="bet-plus-btn"
                              type="button"
                              className="bet-step-btn"
                              onClick={() => handleSetBet(humanPlayer.bet + 5)}
                              disabled={humanPlayer.bet >= MAX_BET}
                              aria-label="Increase bet by $5"
                            >
                              +$5
                            </button>

                            <span
                              className="bet-current-readout"
                              data-testid="current-bet-readout"
                            >
                              {formatMoney(humanPlayer.bet)}
                            </span>
                          </div>
                        </>
                      )}

                      {humanPlayer.role === 'player' && (
                        <div className="bet-timer-pill" data-testid="bet-timer-pill">
                          ⏱ {betSecondsLeft}s left to place bet (auto-$25 at 0s)
                        </div>
                      )}

                      <div className="action-bar">
                        <button
                          id="deal-cards-btn"
                          type="button"
                          className="btn-gold btn-action"
                          disabled={
                            humanPlayer.role === 'banker' && !aiBetsReady
                          }
                          onClick={handleDealCards}
                        >
                          {humanPlayer.role === 'player'
                            ? `Deal Cards (${formatMoney(humanPlayer.bet)})`
                            : aiBetsReady
                              ? 'Deal Cards'
                              : 'Waiting for players to bet…'}
                        </button>

                        {humanPlayer.score < MIN_BET && (
                          <button
                            id="topup-btn"
                            type="button"
                            className="btn-secondary btn-action"
                            onClick={handleTopUp}
                          >
                            Top Up +$1,000
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Turn & Showdown Action Buttons */}
                  {table.phase !== 'betting' && (
                    <div className="action-bar">
                      {isHumanTurn && (
                        <>
                          {canHumanDraw && (
                            <button
                              id="draw-card-btn"
                              type="button"
                              className="btn-gold btn-action"
                              disabled={isActionLock}
                              onClick={handleDrawThirdCard}
                            >
                              Draw 3rd Card
                            </button>
                          )}
                          <button
                            id="stand-btn"
                            type="button"
                            className={
                              canHumanDraw
                                ? 'btn-secondary btn-action'
                                : 'btn-gold btn-action'
                            }
                            disabled={isActionLock}
                            onClick={handleStand}
                          >
                            {humanPlayer.role === 'banker'
                              ? 'Open Cards'
                              : 'Stand'}
                          </button>
                        </>
                      )}

                      {table.phase === 'showdown' &&
                        table.bankerInstantOpened &&
                        humanPlayer.role !== 'banker' && (
                          <ReactionBar
                            bankerName={
                              table.players[table.bankerIndex]?.name || 'Banker'
                            }
                            onThrow={(kind) =>
                              launchReaction(
                                kind,
                                humanPlayer.name,
                                table.players[table.bankerIndex]?.name ||
                                  'Banker',
                                false
                              )
                            }
                          />
                        )}

                      {table.phase === 'showdown' && (
                        <button
                          id="next-round-btn"
                          type="button"
                          className="btn-gold btn-action"
                          onClick={() => {
                            setReactions([]);
                            setVictoryPayload(null);
                            handleNextRound();
                          }}
                        >
                          Next Round →
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </section>

            {/* Premium Multi-Level Victory Celebration */}
            <VictoryCelebration
              payload={table.phase === 'showdown' ? victoryPayload : null}
              onContinue={() => setVictoryPayload(null)}
            />

            {/* Flying Cakes / Poop / Bananas Overlay */}
            <ReactionOverlay reactions={reactions} />

            {/* Human Player Area (Bottom) */}
            <section className="seat-zone seat-zone--player" aria-label="Your seat">
              <div className="card-hand card-hand--player">
                {humanPlayer.hand.length > 0 ? (
                  humanPlayer.hand.map((card, index) => (
                    <div
                      key={card.id}
                      className="card-hand__slot"
                      style={getPlayerFanStyle(index, humanPlayer.hand.length)}
                    >
                      <PlayingCard
                        card={card}
                        interactive={card.faceUp}
                        selected={selectedCardId === card.id}
                        onClick={(clicked) => {
                          soundEngine.playButtonClick();
                          setSelectedCardId((prev) =>
                            prev === clicked.id ? null : clicked.id
                          );
                        }}
                        animation={
                          index === 2 ? 'play-center' : 'deal-to-player'
                        }
                      />
                    </div>
                  ))
                ) : (
                  <div className="empty-hand-prompt">
                    {humanPlayer.role === 'player'
                      ? `Wager: ${formatMoney(humanPlayer.bet)} ($5–$500)`
                      : `Banker Seat · Covering ${formatMoney(totalTableAction)}`}
                  </div>
                )}
              </div>

              <PlayerBadge
                player={humanPlayer}
                isActive={isHumanTurn || table.phase === 'betting'}
                handEval={humanHandEval}
              />
            </section>
          </div>
        </div>
      </main>

      <footer className="table-copyright">
        <button
          id="bottom-rules-btn"
          type="button"
          className="bottom-rules-btn"
          onClick={() => {
            soundEngine.playButtonClick();
            setShowRules(true);
          }}
        >
          📖 Game Rules · 遊戲規則 · 游戏规则
        </button>
        <span>© 2026 Ross Cheung Man Sze. All rights reserved.</span>
      </footer>

      {showRules && <RulesModal onClose={() => setShowRules(false)} />}
    </div>
  );
};
