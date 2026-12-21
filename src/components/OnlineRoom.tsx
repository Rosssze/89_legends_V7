import React, { useEffect, useMemo, useRef, useState } from 'react';
import type {
  CardData,
  Player,
  ReactionEvent,
  ReactionKind,
} from '../types/game';
import type {
  MultiplayerPlayer,
  MultiplayerRoomState,
} from '../types/multiplayer';
import {
  CHIP_PRESETS,
  MAX_BET,
  MIN_BET,
  clampBet,
  evaluateHand,
  formatMoney,
} from '../game/rules89';
import { getSocket } from '../network/socketClient';
import { soundEngine } from '../audio/soundEngine';
import { victorySoundManager } from '../audio/victorySoundManager';
import { PlayingCard } from './PlayingCard';
import { PlayerBadge } from './PlayerBadge';
import { OpponentSeat } from './OpponentSeat';
import { RulesModal } from './RulesModal';
import { ReactionBar, ReactionOverlay } from './ReactionOverlay';
import {
  VictoryCelebration,
  buildMultiplayerVictoryPayload,
  type VictoryPayload,
} from './VictoryCelebration';
import { AudioControls } from './AudioControls';
import './GameTable.css';
import './OnlineRoom.css';

interface OnlineRoomProps {
  initialRoom: MultiplayerRoomState;
  mySocketId: string;
  isMuted: boolean;
  onToggleMute: () => void;
  onLeaveRoom: () => void;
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

function toSeatPlayer(mp: MultiplayerPlayer, isMe: boolean): Player {
  return {
    id: mp.id,
    name: mp.name,
    role: mp.role,
    score: mp.score,
    bet: mp.bet,
    hand: mp.hand,
    isHuman: isMe,
    revealed: mp.revealed,
    turnDone: mp.turnDone,
    lastRoundDelta: mp.lastRoundDelta,
    lastOutcome: mp.lastOutcome,
    lastResultNote: mp.lastResultNote,
  };
}

const SEEN_VICTORY_STORAGE_KEY = '89_legends_seen_victory_ids';

function loadSeenVictoryIds(): Set<string> {
  if (typeof window === 'undefined') return new Set();
  try {
    const raw = window.sessionStorage.getItem(SEEN_VICTORY_STORAGE_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed.map(String)) : new Set();
  } catch {
    return new Set();
  }
}

function saveSeenVictoryIds(ids: Set<string>): void {
  if (typeof window === 'undefined') return;
  try {
    const trimmed = Array.from(ids).slice(-35);
    window.sessionStorage.setItem(
      SEEN_VICTORY_STORAGE_KEY,
      JSON.stringify(trimmed)
    );
  } catch {
    // Ignore sessionStorage restrictions
  }
}

export const OnlineRoom: React.FC<OnlineRoomProps> = ({
  initialRoom,
  mySocketId,
  onLeaveRoom,
}) => {
  const [room, setRoom] = useState<MultiplayerRoomState>(initialRoom);
  const [showRules, setShowRules] = useState(false);
  const [copied, setCopied] = useState(false);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [reactions, setReactions] = useState<ReactionEvent[]>([]);
  const [selectedCardId, setSelectedCardId] = useState<string | null>(null);
  const [isActionLock, setIsActionLock] = useState(false);
  const [victoryPayload, setVictoryPayload] = useState<VictoryPayload | null>(null);

  const seenVictoryIdsRef = useRef<Set<string>>(loadSeenVictoryIds());
  const suppressNextShowdownCueRef = useRef<boolean>(false);

  useEffect(() => {
    if (room.phase !== 'betting' || !room.betDeadline) return;
    const interval = window.setInterval(() => {
      setNowMs(Date.now());
    }, 250);
    return () => window.clearInterval(interval);
  }, [room.phase, room.betDeadline]);

  const betSecondsLeft = useMemo(() => {
    if (room.phase !== 'betting' || !room.betDeadline) return null;
    return Math.min(10, Math.max(0, Math.ceil((room.betDeadline - nowMs) / 1000)));
  }, [room.phase, room.betDeadline, nowMs]);

  useEffect(() => {
    const socket = getSocket();

    const maybeTriggerServerVictory = (
      nextRoom: MultiplayerRoomState,
      isReconnectSnapshot: boolean
    ) => {
      if (nextRoom.phase !== 'showdown') {
        suppressNextShowdownCueRef.current = false;
        setVictoryPayload(null);
        victorySoundManager.stopAll();
        return;
      }

      const payload = buildMultiplayerVictoryPayload(nextRoom, mySocketId);
      if (!payload) {
        suppressNextShowdownCueRef.current = false;
        return;
      }

      // Prevent duplicate playback or unexpected restart on reconnect / repeated room_state
      if (seenVictoryIdsRef.current.has(payload.resultId)) {
        suppressNextShowdownCueRef.current = true;
        return;
      }

      // If reconnecting into an already-settled showdown, mark seen without unexpectedly restarting
      if (isReconnectSnapshot) {
        seenVictoryIdsRef.current.add(payload.resultId);
        saveSeenVictoryIds(seenVictoryIdsRef.current);
        return;
      }

      seenVictoryIdsRef.current.add(payload.resultId);
      saveSeenVictoryIds(seenVictoryIdsRef.current);
      suppressNextShowdownCueRef.current = true;
      setVictoryPayload(payload);
    };

    const handleRoomState = (nextRoom: MultiplayerRoomState) => {
      if (nextRoom.betDeadline) {
        setNowMs(Date.now());
      }
      setRoom(nextRoom);
      maybeTriggerServerVictory(nextRoom, false);

      if (nextRoom.phase !== 'showdown') {
        setReactions([]);
      }
      if (nextRoom.phase === 'betting') {
        setSelectedCardId(null);
        setIsActionLock(false);
      }
    };

    const handleSfx = (payload: { type: string }) => {
      if (payload.type === 'shuffle') soundEngine.playShuffle();
      else if (payload.type === 'deal') soundEngine.playCardDeal();
      else if (payload.type === 'click') soundEngine.playButtonClick();
      else if (payload.type === 'showdown') {
        if (!suppressNextShowdownCueRef.current) {
          soundEngine.playShowdownCue(false);
        }
      }
    };

    const handleReaction = (payload: {
      id: string;
      kind: ReactionKind;
      fromName: string;
      bankerId: string;
      bankerName: string;
    }) => {
      soundEngine.playThrowReaction(payload.kind);
      const ev: ReactionEvent = {
        id: payload.id,
        kind: payload.kind,
        fromName: payload.fromName,
        targetName: payload.bankerName,
        targetIsBottom: payload.bankerId === mySocketId,
      };
      setReactions((prev) => [...prev.slice(-7), ev]);
      window.setTimeout(() => {
        setReactions((prev) => prev.filter((item) => item.id !== ev.id));
      }, 2350);
    };

    const attemptRejoin = () => {
      socket.emit(
        'rejoin_room',
        { code: initialRoom.code, clientId: mySocketId },
        (res: { ok: boolean; room?: MultiplayerRoomState }) => {
          if (res?.ok && res.room) {
            if (res.room.betDeadline) {
              setNowMs(Date.now());
            }
            setRoom(res.room);
            maybeTriggerServerVictory(res.room, true);
          }
        }
      );
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        if (socket.disconnected) {
          socket.connect();
        } else {
          attemptRejoin();
        }
      }
    };

    socket.on('room_state', handleRoomState);
    socket.on('sfx', handleSfx);
    socket.on('reaction_event', handleReaction);
    socket.on('connect', attemptRejoin);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      socket.off('room_state', handleRoomState);
      socket.off('sfx', handleSfx);
      socket.off('reaction_event', handleReaction);
      socket.off('connect', attemptRejoin);
      document.removeEventListener('visibilitychange', handleVisibility);
      victorySoundManager.stopAll();
    };
  }, [initialRoom.code, mySocketId]);

  const inviteUrl = useMemo(() => {
    if (typeof window === 'undefined') return '';
    const url = new URL(window.location.href);
    url.searchParams.set('room', room.code);
    return url.toString();
  }, [room.code]);

  const handleCopyInvite = async () => {
    soundEngine.playButtonClick();
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(inviteUrl);
      } else {
        const ta = document.createElement('textarea');
        ta.value = inviteUrl;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      window.prompt('Copy this invite link for your friends:', inviteUrl);
    }
  };

  const handleLeave = () => {
    soundEngine.playButtonClick();
    victorySoundManager.stopAll();
    setVictoryPayload(null);
    getSocket().emit('leave_room');
    onLeaveRoom();
  };

  const me = room.players.find((p) => p.id === mySocketId) ?? room.players[0];
  const isHost = room.hostId === mySocketId;
  const isBanker = me?.role === 'banker';
  const canControlRound = isHost || isBanker;

  const opponents = room.players.filter((p) => p.id !== me?.id);
  const densityTier = getOpponentDensityTier(opponents.length);
  const isCompactOpponents = opponents.length >= 4;

  const isMyTurn =
    (room.phase === 'player_turns' || room.phase === 'banker_turn') &&
    room.activePlayerId === me?.id;

  const myHandEval = useMemo(() => {
    if (!me || me.hand.length < 2) return null;
    return evaluateHand(me.hand);
  }, [me]);

  const canIDraw =
    isMyTurn &&
    room.deckCount > 0 &&
    !(myHandEval?.mustRevealImmediately ?? false);

  const totalTableAction = useMemo(
    () => room.players.reduce((sum, p) => sum + p.bet, 0),
    [room.players]
  );

  const allBetsLocked = useMemo(
    () => room.players.every((p) => p.role === 'banker' || p.betLocked),
    [room.players]
  );

  // ================= LOBBY WAITING ROOM =================
  if (room.phase === 'lobby') {
    return (
      <div className="casino-room">
        <header className="table-header">
          <div className="table-header__brand">
            <img
              src="/logo-89-legends.png"
              alt="89 Legends logo"
              className="table-header__logo-img"
            />
            <span className="table-header__logo">89 Legends</span>
            <span className="table-header__meta">
              Online Room · {room.code}
            </span>
          </div>

          <nav className="table-header__actions" aria-label="Lobby controls">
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
              id="leave-room-btn"
              type="button"
              className="btn-table-control"
              onClick={handleLeave}
            >
              <span>Leave</span>
            </button>
          </nav>
        </header>

        <main className="table-frame">
          <div className="table-bumper">
            <div className="lobby-felt">
              <section className="lobby-card" aria-labelledby="lobby-code-title">
                <p className="lobby-card__eyebrow">Private Online Table</p>
                <div className="lobby-code-row">
                  <h1 id="lobby-code-title" className="lobby-code" data-testid="room-code">
                    {room.code}
                  </h1>
                  <button
                    id="copy-invite-btn"
                    type="button"
                    className="btn-table-control lobby-copy-btn"
                    onClick={handleCopyInvite}
                  >
                    {copied ? '✓ Invite Copied!' : 'Copy Invite Link'}
                  </button>
                </div>

                <p className="lobby-hint">
                  Send the Room Code or Invite Link to up to 9 friends. Everyone
                  joins this exact live table.
                </p>

                <div className="lobby-roster-head">
                  <span>Seats ({room.players.length} / 10)</span>
                  {isHost && room.players.length < 10 && (
                    <button
                      id="add-bot-btn"
                      type="button"
                      className="btn-table-control lobby-small-btn"
                      onClick={() => {
                        soundEngine.playButtonClick();
                        getSocket().emit('add_bot');
                      }}
                    >
                      + Add AI Bot
                    </button>
                  )}
                </div>

                <ul className="lobby-roster" data-testid="lobby-roster">
                  {room.players.map((p) => (
                    <li key={p.id} className="lobby-seat">
                      <div className="lobby-seat__left">
                        <span className="lobby-seat__name">
                          {p.name}
                          {p.id === mySocketId ? ' (You)' : ''}
                        </span>
                        {p.isHost && <span className="tag-chip">Host</span>}
                        {p.role === 'banker' && (
                          <span className="role-chip role-chip--banker">
                            莊 Banker
                          </span>
                        )}
                        {p.connected === false && (
                          <span className="tag-chip">Reconnecting…</span>
                        )}
                      </div>

                      <div className="lobby-seat__right">
                        {isHost && p.role !== 'banker' && (
                          <button
                            type="button"
                            className="lobby-mini-action"
                            onClick={() => {
                              soundEngine.playButtonClick();
                              getSocket().emit('set_banker', { targetId: p.id });
                            }}
                          >
                            Make Banker
                          </button>
                        )}
                        {isHost && p.isBot && (
                          <button
                            type="button"
                            className="lobby-mini-action lobby-mini-action--danger"
                            onClick={() => {
                              soundEngine.playButtonClick();
                              getSocket().emit('remove_bot', { botId: p.id });
                            }}
                          >
                            Remove
                          </button>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>

                <div className="lobby-footer">
                  {isHost ? (
                    <button
                      id="start-online-match-btn"
                      type="button"
                      className="btn-gold lobby-start-btn"
                      disabled={room.players.length < 2}
                      onClick={() => {
                        soundEngine.playButtonClick();
                        getSocket().emit('start_match');
                      }}
                    >
                      {room.players.length < 2
                        ? 'Need at least 2 players (or add a Bot)'
                        : `Start Match (${room.players.length} Players)`}
                    </button>
                  ) : (
                    <div className="lobby-waiting-banner">
                      Waiting for Host to start the match…
                    </div>
                  )}
                </div>
              </section>
            </div>
          </div>
        </main>

        <footer className="table-copyright">
          © 2026 Ross Cheung Man Sze. All rights reserved.
        </footer>

        {showRules && <RulesModal onClose={() => setShowRules(false)} />}
      </div>
    );
  }

  // ================= LIVE MULTIPLAYER TABLE =================
  const mySeatPlayer = me ? toSeatPlayer(me, true) : null;

  return (
    <div className="casino-room">
      <header className="table-header">
        <div className="table-header__brand">
          <img
            src="/logo-89-legends.png"
            alt="89 Legends logo"
            className="table-header__logo-img"
          />
          <span className="table-header__logo">89 Legends</span>
          <span className="table-header__meta">
            Room {room.code} · Round {room.roundNumber} · {room.players.length}P
          </span>
        </div>

        <nav className="table-header__actions" aria-label="Multiplayer controls">
          <button
            id="copy-invite-header-btn"
            type="button"
            className="btn-table-control"
            onClick={handleCopyInvite}
            title={`Copy invite link for room ${room.code}`}
          >
            {copied ? (
              <span>
                ✓<span className="btn-label"> Copied</span>
              </span>
            ) : (
              <span>
                <span className="btn-label">Invite (</span>
                {room.code}
                <span className="btn-label">)</span>
              </span>
            )}
          </button>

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

          {isHost && (
            <button
              id="restart-game-btn"
              type="button"
              className="btn-table-control"
              title="Restart Game"
              aria-label="Restart Game"
              onClick={() => {
                soundEngine.playButtonClick();
                getSocket().emit('restart_game');
              }}
            >
              <span aria-hidden="true">↻</span>
              <span className="btn-label">Restart</span>
            </button>
          )}

          <button
            id="leave-room-btn"
            type="button"
            className="btn-table-control"
            onClick={handleLeave}
          >
            <span>Leave</span>
          </button>
        </nav>
      </header>

      <main className="table-frame">
        <div className="table-bumper">
          <div className={`table-felt table-felt--${densityTier}`}>
            <div className="table-felt__inlay" aria-hidden="true">
              <span className="table-felt__watermark">89</span>
            </div>

            {/* Other Players */}
            <section
              className={`opponents-grid opponents-grid--${densityTier}`}
              aria-label="Other players"
            >
              {opponents.map((seat) => (
                <OpponentSeat
                  key={seat.id}
                  player={toSeatPlayer(seat, false)}
                  isActive={room.activePlayerId === seat.id}
                  compact={isCompactOpponents}
                />
              ))}
            </section>

            {/* Center Arena */}
            <section className="center-arena" aria-label="Deck and table controls">
              <div className="deck-row">
                <button
                  id="draw-deck-btn"
                  type="button"
                  className={`deck-stack ${canIDraw ? 'deck-stack--prompt' : ''}`}
                  onClick={() => canIDraw && getSocket().emit('draw_card')}
                  disabled={!canIDraw}
                  aria-label={`Deck with ${room.deckCount} cards remaining`}
                >
                  {room.deckCount > 10 && (
                    <div className="deck-stack__layer deck-stack__layer--3" />
                  )}
                  {room.deckCount > 3 && (
                    <div className="deck-stack__layer deck-stack__layer--2" />
                  )}
                  <div className="deck-stack__top">
                    <PlayingCard card={DECK_PREVIEW_CARD} />
                  </div>
                </button>

                <div className="center-hud">
                  <span className="arena-caption">
                    Deck · {room.deckCount} left · Table Bets{' '}
                    {formatMoney(totalTableAction)}
                  </span>

                  <div className="table-status" role="status" aria-live="polite">
                    {room.statusMessage}
                  </div>

                  {/* Multiplayer Betting Panel */}
                  {room.phase === 'betting' && me && (
                    <div className="betting-panel" data-testid="betting-panel">
                      {me.role === 'player' && (
                        <>
                          <div className="chip-rack">
                            {CHIP_PRESETS.map((chip) => (
                              <button
                                key={chip}
                                id={`chip-${chip}`}
                                type="button"
                                className={`casino-chip casino-chip--${chip} ${
                                  me.bet === chip ? 'casino-chip--selected' : ''
                                }`}
                                onClick={() => {
                                  soundEngine.playChipClick();
                                  getSocket().emit('set_bet', { amount: chip });
                                }}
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
                              disabled={me.bet <= MIN_BET}
                              onClick={() => {
                                soundEngine.playChipClick();
                                getSocket().emit('set_bet', {
                                  amount: clampBet(me.bet - 5),
                                });
                              }}
                            >
                              −$5
                            </button>

                            <input
                              id="bet-slider"
                              type="range"
                              min={MIN_BET}
                              max={MAX_BET}
                              step={5}
                              value={me.bet}
                              onChange={(e) =>
                                getSocket().emit('set_bet', {
                                  amount: clampBet(Number(e.target.value)),
                                })
                              }
                              className="bet-slider"
                            />

                            <button
                              id="bet-plus-btn"
                              type="button"
                              className="bet-step-btn"
                              disabled={me.bet >= MAX_BET}
                              onClick={() => {
                                soundEngine.playChipClick();
                                getSocket().emit('set_bet', {
                                  amount: clampBet(me.bet + 5),
                                });
                              }}
                            >
                              +$5
                            </button>

                            <span className="bet-current-readout">
                              {formatMoney(me.bet)}
                            </span>
                          </div>
                        </>
                      )}

                      {betSecondsLeft !== null && !allBetsLocked && (
                        <div className="bet-timer-pill" data-testid="bet-timer-pill">
                          ⏱ {betSecondsLeft}s left to place bet (auto-$25 at 0s)
                        </div>
                      )}

                      <div className="action-bar">
                        {me.role === 'player' && (
                          <button
                            id="lock-bet-btn"
                            type="button"
                            className={
                              me.betLocked
                                ? 'btn-secondary btn-action'
                                : 'btn-gold btn-action'
                            }
                            onClick={() => {
                              soundEngine.playChipClick();
                              getSocket().emit('lock_bet', { amount: me.bet });
                            }}
                          >
                            {me.betLocked
                              ? `✓ Bet Locked (${formatMoney(me.bet)})`
                              : `Lock Bet (${formatMoney(me.bet)})`}
                          </button>
                        )}

                        {canControlRound && (
                          <button
                            id="deal-cards-btn"
                            type="button"
                            className="btn-gold btn-action"
                            disabled={!allBetsLocked}
                            onClick={() => {
                              if (!allBetsLocked) return;
                              soundEngine.playButtonClick();
                              getSocket().emit('deal_round');
                            }}
                          >
                            {allBetsLocked
                              ? 'Deal Cards'
                              : `Waiting for bets${
                                  betSecondsLeft !== null ? ` (${betSecondsLeft}s)` : '…'
                                }`}
                          </button>
                        )}

                        {me.score < MIN_BET && (
                          <button
                            id="topup-btn"
                            type="button"
                            className="btn-secondary btn-action"
                            onClick={() => {
                              soundEngine.playChipClick();
                              getSocket().emit('top_up');
                            }}
                          >
                            Top Up +$1,000
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Active Turn & Showdown Controls */}
                  {room.phase !== 'betting' && (
                    <div className="action-bar">
                      {isMyTurn && (
                        <>
                          {canIDraw && (
                            <button
                              id="draw-card-btn"
                              type="button"
                              className="btn-gold btn-action"
                              disabled={isActionLock}
                              onClick={() => {
                                if (isActionLock) return;
                                setIsActionLock(true);
                                window.setTimeout(() => setIsActionLock(false), 320);
                                getSocket().emit('draw_card');
                              }}
                            >
                              Draw 3rd Card
                            </button>
                          )}
                          <button
                            id="stand-btn"
                            type="button"
                            className={
                              canIDraw
                                ? 'btn-secondary btn-action'
                                : 'btn-gold btn-action'
                            }
                            disabled={isActionLock}
                            onClick={() => {
                              if (isActionLock) return;
                              setIsActionLock(true);
                              window.setTimeout(() => setIsActionLock(false), 320);
                              getSocket().emit('stand');
                            }}
                          >
                            {isBanker ? 'Open Cards' : 'Stand'}
                          </button>
                        </>
                      )}

                      {room.phase === 'showdown' &&
                        room.bankerInstantOpened &&
                        !isBanker && (
                          <ReactionBar
                            bankerName={
                              room.players[room.bankerIndex]?.name || 'Banker'
                            }
                            onThrow={(kind) =>
                              getSocket().emit('throw_reaction', { kind })
                            }
                          />
                        )}

                      {room.phase === 'showdown' && canControlRound && (
                        <button
                          id="next-round-btn"
                          type="button"
                          className="btn-gold btn-action"
                          onClick={() => {
                            soundEngine.playButtonClick();
                            getSocket().emit('next_round');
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

            {/* Premium Multi-Level Victory Celebration (Server-Confirmed) */}
            <VictoryCelebration
              payload={room.phase === 'showdown' ? victoryPayload : null}
              onContinue={() => setVictoryPayload(null)}
            />

            {/* Flying Cakes / Poop / Bananas Overlay */}
            <ReactionOverlay reactions={reactions} />

            {/* Your Seat (Bottom) */}
            {mySeatPlayer && (
              <section className="seat-zone seat-zone--player" aria-label="Your seat">
                <div className="card-hand card-hand--player">
                  {mySeatPlayer.hand.length > 0 ? (
                    mySeatPlayer.hand.map((card, index) => (
                      <div
                        key={card.id}
                        className="card-hand__slot"
                        style={getPlayerFanStyle(index, mySeatPlayer.hand.length)}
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
                      {mySeatPlayer.role === 'player'
                        ? `Your Wager: ${formatMoney(mySeatPlayer.bet)} ${
                            me?.betLocked ? '· Locked ✓' : '· Ready to lock'
                          }`
                        : `Banker Seat · Covering ${formatMoney(totalTableAction)}`}
                    </div>
                  )}
                </div>

              <PlayerBadge
                player={mySeatPlayer}
                isActive={isMyTurn || room.phase === 'betting'}
                handEval={myHandEval}
              />
            </section>
            )}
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
