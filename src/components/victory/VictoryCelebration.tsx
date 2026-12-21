import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { formatMoney, formatSignedMoney } from '../../game/rules89';
import { soundEngine } from '../../audio/soundEngine';
import { victorySoundManager } from '../../audio/victorySoundManager';
import type { VictoryPayload } from './victoryClassifier';
import {
  PARTICLE_BUDGETS,
  VICTORY_TIMINGS,
  detectPerformanceTier,
  prefersReducedMotion,
} from './victoryConfig';
import { GoldenExplosion } from './GoldenExplosion';
import {
  LegendaryCardVictory,
  type CardVictoryPhase,
} from './LegendaryCardVictory';
import { LegendaryCrown, type CrownPhase } from './LegendaryCrown';
import { EpicJackpot } from './EpicJackpot';
import './VictoryCelebration.css';

export interface VictoryCelebrationProps {
  /** Server-confirmed or solo round victory payload; null hides the overlay */
  payload: VictoryPayload | null;
  /** Called locally when the player clicks Continue (dismisses overlay, never blocks server) */
  onContinue: () => void;
  /** Optional callback when the player clicks Skip during the intro sequence */
  onSkip?: () => void;
  /** Optional override for QA/preview replays of the same resultId */
  allowAudioReplay?: boolean;
}

type CelebrationStage =
  // Level 1
  | 'l1-flash'
  | 'l1-title'
  | 'l1-score'
  // Level 2
  | 'l2-rise'
  | 'l2-fan'
  | 'l2-energy'
  | 'l2-explode'
  | 'l2-title'
  // Level 3
  | 'l3-spotlight'
  | 'l3-crown-descend'
  | 'l3-crown-settled'
  | 'l3-jackpot'
  | 'l3-title'
  | 'l3-fireworks'
  // Final settled stage for all levels (keeps banner & crown visible until Continue)
  | 'settled';

function getInitialStage(level: 1 | 2 | 3, reduced: boolean): CelebrationStage {
  if (reduced) return 'settled';
  if (level === 1) return 'l1-flash';
  if (level === 2) return 'l2-rise';
  return 'l3-spotlight';
}

/**
 * Smooth upward numeric counter synchronized to the score reveal milestone.
 */
function useVictoryCountUp(
  startValue: number,
  endValue: number,
  active: boolean,
  durationMs: number,
  snapImmediately: boolean
): number {
  const [value, setValue] = useState<number>(
    snapImmediately ? endValue : startValue
  );

  useEffect(() => {
    if (!active) {
      setValue(startValue);
      return;
    }
    if (snapImmediately || durationMs <= 0 || startValue === endValue) {
      setValue(endValue);
      return;
    }

    const startTime = performance.now();
    const diff = endValue - startValue;
    let rafId = 0;

    const tick = (now: number) => {
      const progress = Math.min(1, (now - startTime) / durationMs);
      const eased = 1 - Math.pow(1 - progress, 3);
      setValue(Math.round(startValue + diff * eased));

      if (progress < 1) {
        rafId = window.requestAnimationFrame(tick);
      } else {
        setValue(endValue);
      }
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [startValue, endValue, active, durationMs, snapImmediately]);

  return value;
}

/**
 * Master orchestrator for the 89 Legends Premium Multi-Level Victory Celebration System.
 *
 * - Level 1: Golden Explosion (~3.0s)
 * - Level 2: Legendary Card Victory + Golden Explosion (~4.0s)
 * - Level 3: Epic Jackpot + Legendary Crown (~4.8s)
 *
 * Strictly visual/local: never mutates game state or live card objects,
 * supports local Skip, and keeps the final banner visible until Continue.
 */
export const VictoryCelebration: React.FC<VictoryCelebrationProps> = ({
  payload,
  onContinue,
  onSkip,
  allowAudioReplay = false,
}) => {
  const reducedMotion = useMemo(() => prefersReducedMotion(), []);
  const perfTier = useMemo(() => detectPerformanceTier(), []);
  const budget = PARTICLE_BUDGETS[perfTier];

  const [stage, setStage] = useState<CelebrationStage>(() =>
    payload ? getInitialStage(payload.level, reducedMotion) : 'settled'
  );
  const [isShaking, setIsShaking] = useState(false);
  const [skipped, setSkipped] = useState(false);

  const timersRef = useRef<number[]>([]);
  const continueBtnRef = useRef<HTMLButtonElement | null>(null);

  const clearTimers = useCallback(() => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
  }, []);

  const triggerShake = useCallback(
    (durationMs = 360) => {
      if (reducedMotion) return;
      setIsShaking(true);
      const id = window.setTimeout(() => setIsShaking(false), durationMs);
      timersRef.current.push(id);
    },
    [reducedMotion]
  );

  // Schedule animation stages and synchronized audio whenever a new payload arrives
  useEffect(() => {
    clearTimers();
    setIsShaking(false);

    if (!payload) {
      victorySoundManager.stopAll();
      return;
    }

    setSkipped(false);
    setStage(getInitialStage(payload.level, reducedMotion));

    // Trigger synchronized audio sequence (deduplicated by resultId)
    victorySoundManager.playCelebrationSequence(payload.resultId, payload.level, {
      allowReplay: allowAudioReplay,
    });

    if (reducedMotion) {
      return () => {
        clearTimers();
        victorySoundManager.stopAll();
      };
    }

    const schedule = (delayMs: number, fn: () => void) => {
      const id = window.setTimeout(fn, delayMs);
      timersRef.current.push(id);
    };

    if (payload.level === 1) {
      const t = VICTORY_TIMINGS.level1;
      schedule(t.burstAndTitleMs, () => setStage('l1-title'));
      schedule(t.raysAndScoreMs, () => setStage('l1-score'));
      schedule(t.settleAndContinueMs, () => setStage('settled'));
    } else if (payload.level === 2) {
      const t = VICTORY_TIMINGS.level2;
      schedule(t.cardsFanCenterMs, () => setStage('l2-fan'));
      schedule(t.energyBuildMs, () => setStage('l2-energy'));
      schedule(t.explosionMs, () => {
        setStage('l2-explode');
        triggerShake(380);
      });
      schedule(t.titleAndScoreMs, () => setStage('l2-title'));
      schedule(t.settleAndContinueMs, () => setStage('settled'));
    } else {
      const t = VICTORY_TIMINGS.level3;
      triggerShake(420);
      schedule(t.crownDescendMs, () => setStage('l3-crown-descend'));
      schedule(t.crownSettleMs, () => setStage('l3-crown-settled'));
      schedule(t.explosionAndCoinsMs, () => {
        setStage('l3-jackpot');
        triggerShake(360);
      });
      schedule(t.titleRevealMs, () => setStage('l3-title'));
      schedule(t.fireworksAndCountMs, () => setStage('l3-fireworks'));
      schedule(t.settleAndContinueMs, () => setStage('settled'));
    }

    return () => {
      clearTimers();
      victorySoundManager.stopAll();
    };
  }, [payload, reducedMotion, allowAudioReplay, clearTimers, triggerShake]);

  const handleSkip = useCallback(() => {
    soundEngine.notifyUserGesture();
    soundEngine.playButtonClick();
    clearTimers();
    setIsShaking(false);
    setSkipped(true);
    setStage('settled');
    victorySoundManager.stopAll();
    onSkip?.();
  }, [clearTimers, onSkip]);

  const handleContinue = useCallback(() => {
    soundEngine.notifyUserGesture();
    soundEngine.playButtonClick();
    clearTimers();
    victorySoundManager.stopAll();
    onContinue();
  }, [clearTimers, onContinue]);

  // Keyboard support: Escape skips active animation or continues when settled
  useEffect(() => {
    if (!payload) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (stage !== 'settled') {
          handleSkip();
        } else {
          handleContinue();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [payload, stage, handleSkip, handleContinue]);

  // Focus Continue button once revealed for keyboard/accessibility polish
  useEffect(() => {
    if (payload && stage === 'settled') {
      const focusTimer = window.setTimeout(() => {
        continueBtnRef.current?.focus({ preventScroll: true });
      }, 60);
      return () => window.clearTimeout(focusTimer);
    }
  }, [payload, stage]);

  const isSettled = stage === 'settled';
  const showScoreSection =
    isSettled ||
    stage === 'l1-score' ||
    stage === 'l2-title' ||
    stage === 'l3-fireworks';

  const countDurationMs =
    payload?.level === 3 ? 1050 : payload?.level === 2 ? 780 : 680;
  const startBankroll = payload
    ? Math.max(0, payload.finalScore - payload.roundDelta)
    : 0;

  const animatedDelta = useVictoryCountUp(
    0,
    payload?.roundDelta ?? 0,
    Boolean(payload && showScoreSection),
    countDurationMs,
    skipped || reducedMotion
  );

  const animatedFinalScore = useVictoryCountUp(
    startBankroll,
    payload?.finalScore ?? 0,
    Boolean(payload && showScoreSection),
    countDurationMs,
    skipped || reducedMotion
  );

  if (!payload) return null;

  const { level } = payload;

  // Derive visual layer visibility for each level
  const showGoldenExplosion =
    level === 1 ||
    (level === 2 &&
      (stage === 'l2-explode' || stage === 'l2-title' || stage === 'settled'));

  const showRaysAndSparkles =
    (level === 1 && (stage === 'l1-score' || stage === 'settled')) ||
    (level === 2 && (stage === 'l2-title' || stage === 'settled'));

  const cardVictoryPhase: CardVictoryPhase =
    stage === 'l2-rise'
      ? 'rising'
      : stage === 'l2-fan'
        ? 'fanning'
        : stage === 'l2-energy'
          ? 'energy'
          : stage === 'l2-explode' || stage === 'l2-title'
            ? 'exploded'
            : 'settled';

  const crownPhase: CrownPhase =
    stage === 'l3-spotlight'
      ? 'spotlight'
      : stage === 'l3-crown-descend'
        ? 'descending'
        : 'settled';

  const showJackpotBurst =
    level === 3 &&
    (stage === 'l3-jackpot' ||
      stage === 'l3-title' ||
      stage === 'l3-fireworks' ||
      stage === 'settled');

  const showFireworks =
    level === 3 && (stage === 'l3-fireworks' || stage === 'settled');

  const showBanner =
    isSettled ||
    (level === 1 && (stage === 'l1-title' || stage === 'l1-score')) ||
    (level === 2 && stage === 'l2-title') ||
    (level === 3 && (stage === 'l3-title' || stage === 'l3-fireworks'));

  const showChampionshipFrame =
    level === 3 && (stage === 'l3-fireworks' || stage === 'settled');

  return (
    <div
      className={[
        'vc-overlay',
        `vc-overlay--level-${level}`,
        isSettled ? 'vc-overlay--settled' : 'vc-overlay--playing',
        isShaking ? 'vc-overlay--shake' : '',
        reducedMotion ? 'vc-overlay--reduced' : '',
      ]
        .filter(Boolean)
        .join(' ')}
      role="dialog"
      aria-modal="true"
      aria-live="polite"
      aria-label={`${payload.winnerName} won ${formatSignedMoney(payload.roundDelta)}`}
      data-testid="victory-celebration"
      data-victory-level={level}
      data-victory-stage={stage}
      data-result-id={payload.resultId}
    >
      {/* Cinematic Dimmed Backdrop */}
      <div className="vc-backdrop" aria-hidden="true" />

      {/* Local Skip Control (visible while cinematic choreography is running) */}
      {!isSettled && (
        <button
          type="button"
          className="vc-skip-btn"
          onClick={handleSkip}
          data-testid="victory-skip-btn"
        >
          <span>Skip</span>
          <span aria-hidden="true">⏭</span>
        </button>
      )}

      {/* Level 1 & Level 2 Golden Explosion Layer */}
      {showGoldenExplosion && (
        <GoldenExplosion
          active={showGoldenExplosion}
          showRaysAndSparkles={showRaysAndSparkles}
          settled={isSettled}
          reducedMotion={reducedMotion}
          budget={budget}
          intensity={level === 2 ? 'high' : 'normal'}
        />
      )}

      {/* Level 3 Epic Jackpot Rays, Coins & Fireworks Layer */}
      {level === 3 && (
        <EpicJackpot
          showJackpotBurst={showJackpotBurst}
          showFireworks={showFireworks}
          settled={isSettled}
          reducedMotion={reducedMotion}
          budget={budget}
        />
      )}

      {/* Main Centered Celebration Stage */}
      <div className="vc-stage">
        {/* Level 2: Rising & 3D Fanned Visual Clones of Winning Cards */}
        {level === 2 && payload.winningCards.length > 0 && (
          <LegendaryCardVictory
            cards={payload.winningCards}
            phase={cardVictoryPhase}
            reducedMotion={reducedMotion}
            budget={budget}
          />
        )}

        {/* Level 3: Spotlight + Descending Metallic Gold Crown over Winner Avatar */}
        {level === 3 && (
          <LegendaryCrown
            winnerName={payload.winnerName}
            winnerRole={payload.winnerRole}
            phase={crownPhase}
            reducedMotion={reducedMotion}
          />
        )}

        {/* Persistent Victory Banner (Title, Winner Name, Dynamic Score, Continue) */}
        {showBanner && (
          <div
            className={[
              'vc-banner',
              `vc-banner--level-${level}`,
              showChampionshipFrame ? 'vc-banner--championship' : '',
              isSettled ? 'vc-banner--settled' : '',
            ]
              .filter(Boolean)
              .join(' ')}
            data-testid="victory-banner"
          >
            {/* Eyebrow / Brand Crest */}
            {level === 2 && (
              <div className="vc-banner__brand" data-testid="victory-brand-title">
                89 LEGENDS
              </div>
            )}

            {level === 3 && (
              <div className="vc-banner__eyebrow vc-banner__eyebrow--legendary">
                ✦ 89 LEGENDS CHAMPIONSHIP ✦
              </div>
            )}

            {level === 1 && payload.tierReason && (
              <div className="vc-banner__eyebrow">{payload.tierReason}</div>
            )}

            {/* Hero Victory Headline */}
            <h2
              className={`vc-headline vc-headline--level-${level}`}
              data-testid="victory-headline"
            >
              {level === 3 ? 'LEGENDARY WINNER!' : 'VICTORY!'}
            </h2>

            {/* Authoritative Winner Identity & Winning Hand Badge */}
            <div className="vc-winner-meta">
              <span className="vc-winner-name" data-testid="victory-winner-name">
                {payload.winnerName}
              </span>
              {payload.winnerRole === 'banker' && (
                <span className="vc-role-tag">莊 Banker</span>
              )}
              {(payload.handLabel || payload.tierReason) && (
                <span className="vc-hand-tag">
                  {payload.handLabel ?? payload.tierReason}
                </span>
              )}
            </div>

            {/* Dynamic Animated Payout & Authoritative Final Score */}
            {showScoreSection && (
              <div className="vc-score-panel" data-testid="victory-score-panel">
                <div className="vc-score-item">
                  <span className="vc-score-item__label">Round Win</span>
                  <span
                    className="vc-score-item__delta"
                    data-testid="victory-round-delta"
                  >
                    {formatSignedMoney(animatedDelta)}
                  </span>
                </div>
                <div className="vc-score-divider" aria-hidden="true" />
                <div className="vc-score-item">
                  <span className="vc-score-item__label">Final Cash</span>
                  <span
                    className="vc-score-item__total"
                    data-testid="victory-final-score"
                  >
                    {formatMoney(animatedFinalScore)}
                  </span>
                </div>
              </div>
            )}

            {/* Personal Result Pill (Multiplayer: when viewer is not the top winner) */}
            {showScoreSection &&
              payload.viewerSummary &&
              !payload.viewerSummary.isWinner && (
                <div
                  className="vc-viewer-summary"
                  data-testid="victory-viewer-summary"
                >
                  <span>Your Result:</span>
                  <strong
                    className={
                      payload.viewerSummary.delta > 0
                        ? 'vc-viewer-summary--win'
                        : payload.viewerSummary.delta < 0
                          ? 'vc-viewer-summary--loss'
                          : 'vc-viewer-summary--tie'
                    }
                  >
                    {formatSignedMoney(payload.viewerSummary.delta)}
                  </strong>
                  <span className="vc-viewer-summary__bankroll">
                    ({formatMoney(payload.viewerSummary.score)})
                  </span>
                </div>
              )}

            {/* Continue Button (Revealed after celebration settles; stays visible until clicked) */}
            {isSettled && (
              <div className="vc-actions">
                <button
                  ref={continueBtnRef}
                  type="button"
                  className="vc-continue-btn"
                  onClick={handleContinue}
                  data-testid="victory-continue-btn"
                >
                  Continue
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
