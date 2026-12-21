/**
 * Centralized configuration for the 89 Legends Multi-Level Victory Celebration System.
 * Keeps animation timings, visual palette, particle budgets, trigger policy,
 * and optional audio asset overrides cleanly decoupled from game rules.
 */

export type VictoryLevel = 1 | 2 | 3;

export type VictorySoundId =
  | 'cardRising'
  | 'energyBuildup'
  | 'goldenExplosion'
  | 'victoryText'
  | 'crownAppearing'
  | 'fireworks';

export interface Level1Timing {
  totalMs: number;
  flashStartMs: number;
  burstAndTitleMs: number;
  raysAndScoreMs: number;
  settleAndContinueMs: number;
}

export interface Level2Timing {
  totalMs: number;
  cardsRiseMs: number;
  cardsFanCenterMs: number;
  energyBuildMs: number;
  explosionMs: number;
  titleAndScoreMs: number;
  settleAndContinueMs: number;
}

export interface Level3Timing {
  totalMs: number;
  spotlightAndShakeMs: number;
  crownDescendMs: number;
  crownSettleMs: number;
  explosionAndCoinsMs: number;
  titleRevealMs: number;
  fireworksAndCountMs: number;
  settleAndContinueMs: number;
}

export interface VictoryTimingConfig {
  level1: Level1Timing;
  level2: Level2Timing;
  level3: Level3Timing;
}

/**
 * Exact choreography timelines (in milliseconds) matching the 3-level specification:
 * - Level 1: ~3.0s Golden Explosion
 * - Level 2: ~4.0s Legendary Card Victory + Golden Explosion
 * - Level 3: ~4.8s Epic Jackpot + Legendary Crown
 */
export const VICTORY_TIMINGS: VictoryTimingConfig = {
  level1: {
    totalMs: 3000,
    flashStartMs: 0,
    burstAndTitleMs: 400,
    raysAndScoreMs: 1200,
    settleAndContinueMs: 2250,
  },
  level2: {
    totalMs: 4000,
    cardsRiseMs: 0,
    cardsFanCenterMs: 500,
    energyBuildMs: 1200,
    explosionMs: 1800,
    titleAndScoreMs: 2300,
    settleAndContinueMs: 3250,
  },
  level3: {
    totalMs: 4800,
    spotlightAndShakeMs: 0,
    crownDescendMs: 500,
    crownSettleMs: 1200,
    explosionAndCoinsMs: 1320,
    titleRevealMs: 2000,
    fireworksAndCountMs: 2800,
    settleAndContinueMs: 4050,
  },
};

/**
 * Approved trigger configuration (Option A — mapped to existing 89 Legends hand evaluations).
 * Modifying flags here never alters game rules or scoring payouts.
 */
export interface VictoryTriggerConfig {
  /** Default tier for any winning round */
  defaultLevel: VictoryLevel;
  /** Level 2 triggers (Special Victory) */
  enableSpecialOnNatural89: boolean;
  enableSpecialOn2xMultiplier: boolean;
  /** Level 3 triggers (Exceptional Victory) */
  enableExceptionalOnTwoFaceCards: boolean;
  enableExceptionalOn3xTrips: boolean;
  enableExceptionalOnBankerSweep: boolean;
  /** Minimum total players at table for a Banker Full-Table Sweep to qualify for Level 3 */
  minPlayersForBankerSweep: number;
}

export const VICTORY_TRIGGER_CONFIG: VictoryTriggerConfig = {
  defaultLevel: 1,
  enableSpecialOnNatural89: true,
  enableSpecialOn2xMultiplier: true,
  enableExceptionalOnTwoFaceCards: true,
  enableExceptionalOn3xTrips: true,
  enableExceptionalOnBankerSweep: true,
  minPlayersForBankerSweep: 3,
};

/**
 * Premium colour palette for the celebration system.
 */
export const VICTORY_PALETTE = {
  metallicGoldLight: '#fff3c4',
  metallicGold: '#f5cc5c',
  metallicGoldDeep: '#b88322',
  electricBlueLight: '#7dd3fc',
  electricBlue: '#2ea8ff',
  electricBlueDeep: '#1d4ed8',
  deepNavy: '#061024',
  deepNavyMid: '#0d1e42',
  royalPurpleLight: '#a78bfa',
  royalPurple: '#7c3aed',
  royalPurpleDeep: '#3b0764',
  brightWhite: '#ffffff',
} as const;

export type DevicePerformanceTier = 'high' | 'medium' | 'low';

export interface ParticleBudget {
  explosionParticles: number;
  fallingSparkles: number;
  energyOrbs: number;
  jackpotCoins: number;
  fireworkBursts: number;
  particlesPerFirework: number;
  maxDpr: number;
}

export const PARTICLE_BUDGETS: Record<DevicePerformanceTier, ParticleBudget> = {
  high: {
    explosionParticles: 56,
    fallingSparkles: 26,
    energyOrbs: 28,
    jackpotCoins: 34,
    fireworkBursts: 7,
    particlesPerFirework: 36,
    maxDpr: 2,
  },
  medium: {
    explosionParticles: 34,
    fallingSparkles: 16,
    energyOrbs: 18,
    jackpotCoins: 20,
    fireworkBursts: 5,
    particlesPerFirework: 24,
    maxDpr: 1.5,
  },
  low: {
    explosionParticles: 20,
    fallingSparkles: 10,
    energyOrbs: 12,
    jackpotCoins: 12,
    fireworkBursts: 3,
    particlesPerFirework: 16,
    maxDpr: 1,
  },
};

/**
 * Optional external audio file overrides (e.g., '/audio/victory/golden-explosion.mp3').
 * When omitted or unavailable, VictorySoundManager uses built-in studio-styled
 * procedural Web Audio synthesis with zero network latency.
 */
export const VICTORY_SOUND_ASSETS: Partial<Record<VictorySoundId, string>> = {};

/**
 * Per-sound gain calibration (0..1) before master SFX/Music scaling and limiter.
 */
export const VICTORY_SOUND_GAINS: Record<VictorySoundId, number> = {
  cardRising: 0.72,
  energyBuildup: 0.76,
  goldenExplosion: 0.88,
  victoryText: 0.84,
  crownAppearing: 0.82,
  fireworks: 0.68,
};

/**
 * Detects an appropriate device performance tier for smooth ~60 FPS mobile playback.
 */
export function detectPerformanceTier(): DevicePerformanceTier {
  if (typeof window === 'undefined') return 'medium';

  const cores = navigator.hardwareConcurrency ?? 6;
  const deviceMemory = (navigator as Navigator & { deviceMemory?: number })
    .deviceMemory;
  const isCompactMobile = window.innerWidth <= 640;

  if (cores <= 2 || (deviceMemory !== undefined && deviceMemory <= 2)) {
    return 'low';
  }
  if (isCompactMobile || cores <= 4 || (deviceMemory !== undefined && deviceMemory <= 4)) {
    return 'medium';
  }
  return 'high';
}

/**
 * Checks whether the user prefers reduced motion via OS/browser accessibility settings.
 */
export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}
