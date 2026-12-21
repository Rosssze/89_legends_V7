/**
 * VictorySoundManager — Synchronized multi-level audio engine for 89 Legends.
 *
 * Implements all six required victory sound effects with Web Audio API
 * multi-layered procedural synthesis AND optional drop-in external asset
 * overrides via VICTORY_SOUND_ASSETS:
 *   1. cardRising      — Soft magical whoosh (0.3–0.5s)
 *   2. energyBuildup   — Rising electronic energy swell (0.5–0.8s)
 *   3. goldenExplosion — Deep cinematic sub-bass impact + gold shimmer
 *   4. victoryText     — Triumphant orchestral/chime musical sting (1–2s)
 *   5. crownAppearing  — Royal bell & crystalline chime (Level 3 only)
 *   6. fireworks       — Sparkling burst pops & crackle (Level 3)
 *
 * Safety & polish:
 * - Shares SoundEngine's user-gesture unlocked AudioContext (autoplay compliant)
 * - Routes through a DynamicsCompressorNode to prevent clipping / excessive volume
 * - Respects global mute AND separate SFX / Music volume & toggle preferences
 * - Prevents duplicate sound playback per celebration resultId
 * - Tracks and cleans up all scheduled timers and audio nodes on skip or unmount
 */

import { soundEngine } from './soundEngine';
import {
  VICTORY_SOUND_ASSETS,
  VICTORY_SOUND_GAINS,
  VICTORY_TIMINGS,
  type VictoryLevel,
  type VictorySoundId,
} from '../components/victory/victoryConfig';

interface PlaySoundOptions {
  /** Override variant intensity (e.g. grander fanfare for Level 3) */
  level?: VictoryLevel;
  /** Volume multiplier (0..1) */
  gainScale?: number;
  /** Bypass short throttle window (used for intentionally staggered fireworks) */
  allowOverlap?: boolean;
}

class VictorySoundManager {
  private compressor: DynamicsCompressorNode | null = null;
  private sfxBus: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private busContext: AudioContext | null = null;

  private activeTimers = new Set<number>();
  private activeSources = new Set<AudioScheduledSourceNode>();
  private activeNodes = new Set<AudioNode>();

  private lastPlayedAt = new Map<VictorySoundId, number>();
  private activeSessionId: string | null = null;
  private playedSessionIds = new Set<string>();
  private decodedAssets = new Map<VictorySoundId, AudioBuffer>();
  private pendingAssetLoads = new Map<VictorySoundId, Promise<AudioBuffer | null>>();

  constructor() {
    soundEngine.subscribe(() => {
      this.syncBusGains();
    });
  }

  private ensureBuses(): {
    ctx: AudioContext;
    sfxBus: GainNode;
    musicBus: GainNode;
  } | null {
    if (!soundEngine.isUserGestureUnlocked()) {
      return null;
    }

    const ctx = soundEngine.getSharedContext(true);
    if (!ctx) return null;

    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }

    if (this.busContext !== ctx || !this.compressor || !this.sfxBus || !this.musicBus) {
      this.compressor = ctx.createDynamicsCompressor();
      this.compressor.threshold.setValueAtTime(-14, ctx.currentTime);
      this.compressor.knee.setValueAtTime(14, ctx.currentTime);
      this.compressor.ratio.setValueAtTime(6, ctx.currentTime);
      this.compressor.attack.setValueAtTime(0.004, ctx.currentTime);
      this.compressor.release.setValueAtTime(0.16, ctx.currentTime);
      this.compressor.connect(ctx.destination);

      this.sfxBus = ctx.createGain();
      this.sfxBus.connect(this.compressor);

      this.musicBus = ctx.createGain();
      this.musicBus.connect(this.compressor);

      this.busContext = ctx;
      this.syncBusGains();
    }

    return { ctx, sfxBus: this.sfxBus, musicBus: this.musicBus };
  }

  private syncBusGains(): void {
    if (!this.busContext || !this.sfxBus || !this.musicBus) return;
    const prefs = soundEngine.getPreferences();
    const now = this.busContext.currentTime;
    const sfxTarget = prefs.muted || !prefs.sfxEnabled ? 0 : prefs.sfxVolume;
    const musicTarget = prefs.muted || !prefs.musicEnabled ? 0 : prefs.musicVolume;

    this.sfxBus.gain.setTargetAtTime(sfxTarget, now, 0.015);
    this.musicBus.gain.setTargetAtTime(musicTarget, now, 0.015);
  }

  private trackSource(source: AudioScheduledSourceNode, extraNodes: AudioNode[]): void {
    this.activeSources.add(source);
    extraNodes.forEach((n) => this.activeNodes.add(n));
    source.onended = () => {
      this.activeSources.delete(source);
      try {
        source.disconnect();
      } catch {
        // Already disconnected
      }
      extraNodes.forEach((n) => {
        this.activeNodes.delete(n);
        try {
          n.disconnect();
        } catch {
          // Already disconnected
        }
      });
    };
  }

  private createNoiseBuffer(
    ctx: AudioContext,
    durationSec: number,
    shaper?: (progress: number) => number
  ): AudioBuffer {
    const length = Math.max(1, Math.floor(ctx.sampleRate * durationSec));
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      const progress = i / length;
      const env = shaper ? shaper(progress) : 1;
      data[i] = (Math.random() * 2 - 1) * env;
    }
    return buffer;
  }

  /**
   * Preloads any configured external audio assets defined in VICTORY_SOUND_ASSETS.
   */
  public preloadConfiguredAssets(): void {
    const ctx = soundEngine.getSharedContext(false);
    if (!ctx) return;

    (Object.entries(VICTORY_SOUND_ASSETS) as [VictorySoundId, string | undefined][]).forEach(
      ([id, url]) => {
        if (!url || this.decodedAssets.has(id) || this.pendingAssetLoads.has(id)) {
          return;
        }
        const task = fetch(url)
          .then((res) => (res.ok ? res.arrayBuffer() : null))
          .then((buf) => (buf ? ctx.decodeAudioData(buf) : null))
          .then((decoded) => {
            if (decoded) {
              this.decodedAssets.set(id, decoded);
            }
            this.pendingAssetLoads.delete(id);
            return decoded;
          })
          .catch(() => {
            this.pendingAssetLoads.delete(id);
            return null;
          });
        this.pendingAssetLoads.set(id, task);
      }
    );
  }

  private getTargetBus(
    id: VictorySoundId,
    buses: { sfxBus: GainNode; musicBus: GainNode }
  ): GainNode | null {
    const prefs = soundEngine.getPreferences();
    if (prefs.muted) return null;

    // Musical fanfare sting routes to the Music bus; tactile/impact effects route to SFX bus
    if (id === 'victoryText') {
      if (!prefs.musicEnabled || prefs.musicVolume <= 0) return null;
      return buses.musicBus;
    }

    if (!prefs.sfxEnabled || prefs.sfxVolume <= 0) return null;
    return buses.sfxBus;
  }

  /**
   * Plays one of the 6 victory sound effects immediately (respecting mute,
   * separate SFX/Music controls, autoplay policy, and anti-duplicate throttle).
   */
  public playSound(id: VictorySoundId, options: PlaySoundOptions = {}): void {
    const nowPerf = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const last = this.lastPlayedAt.get(id) ?? 0;
    if (!options.allowOverlap && nowPerf - last < 90) {
      return;
    }

    const buses = this.ensureBuses();
    if (!buses) return;

    const targetBus = this.getTargetBus(id, buses);
    if (!targetBus) return;

    this.lastPlayedAt.set(id, nowPerf);
    const baseGain = VICTORY_SOUND_GAINS[id] * (options.gainScale ?? 1);

    // Use external studio asset if configured & decoded
    const customBuffer = this.decodedAssets.get(id);
    if (customBuffer) {
      const { ctx } = buses;
      const src = ctx.createBufferSource();
      src.buffer = customBuffer;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(baseGain, ctx.currentTime);
      src.connect(gain);
      gain.connect(targetBus);
      this.trackSource(src, [gain]);
      src.start(ctx.currentTime);
      return;
    }

    const { ctx } = buses;
    switch (id) {
      case 'cardRising':
        this.synthCardRising(ctx, targetBus, baseGain);
        break;
      case 'energyBuildup':
        this.synthEnergyBuildup(ctx, targetBus, baseGain);
        break;
      case 'goldenExplosion':
        this.synthGoldenExplosion(ctx, targetBus, baseGain, options.level ?? 1);
        break;
      case 'victoryText':
        this.synthVictoryText(ctx, targetBus, baseGain, options.level ?? 1);
        break;
      case 'crownAppearing':
        this.synthCrownAppearing(ctx, targetBus, baseGain);
        break;
      case 'fireworks':
        this.synthFireworkBurst(ctx, targetBus, baseGain);
        break;
    }
  }

  /**
   * Schedules the full synchronized sound sequence for a victory level.
   * Deduplicates strictly by `resultId` so reconnects or re-renders never
   * double-play celebration audio.
   */
  public playCelebrationSequence(
    resultId: string,
    level: VictoryLevel,
    options?: { allowReplay?: boolean }
  ): void {
    if (!options?.allowReplay && this.playedSessionIds.has(resultId)) {
      return;
    }

    this.stopAll();
    this.syncBusGains();
    this.activeSessionId = resultId;
    this.playedSessionIds.add(resultId);
    // Keep bounded history
    if (this.playedSessionIds.size > 40) {
      const oldest = this.playedSessionIds.values().next().value;
      if (oldest) this.playedSessionIds.delete(oldest);
    }

    const schedule = (delayMs: number, fn: () => void) => {
      const timerId = window.setTimeout(() => {
        this.activeTimers.delete(timerId);
        if (this.activeSessionId !== resultId) return;
        fn();
      }, delayMs);
      this.activeTimers.add(timerId);
    };

    if (level === 1) {
      const t = VICTORY_TIMINGS.level1;
      schedule(Math.max(0, t.burstAndTitleMs - 60), () =>
        this.playSound('goldenExplosion', { level: 1, gainScale: 0.9 })
      );
      schedule(t.burstAndTitleMs + 90, () =>
        this.playSound('victoryText', { level: 1, gainScale: 0.92 })
      );
      return;
    }

    if (level === 2) {
      const t = VICTORY_TIMINGS.level2;
      schedule(t.cardsRiseMs + 40, () =>
        this.playSound('cardRising', { level: 2 })
      );
      schedule(t.energyBuildMs - 40, () =>
        this.playSound('energyBuildup', { level: 2 })
      );
      schedule(t.explosionMs, () =>
        this.playSound('goldenExplosion', { level: 2, gainScale: 1.0 })
      );
      schedule(t.titleAndScoreMs, () =>
        this.playSound('victoryText', { level: 2, gainScale: 0.98 })
      );
      return;
    }

    // Level 3: Epic Jackpot + Legendary Crown
    const t = VICTORY_TIMINGS.level3;
    schedule(t.crownDescendMs - 40, () =>
      this.playSound('cardRising', { level: 3, gainScale: 0.75 })
    );
    schedule(t.crownSettleMs - 60, () =>
      this.playSound('crownAppearing', { level: 3 })
    );
    schedule(t.explosionAndCoinsMs - 380, () =>
      this.playSound('energyBuildup', { level: 3, gainScale: 0.85 })
    );
    schedule(t.explosionAndCoinsMs, () =>
      this.playSound('goldenExplosion', { level: 3, gainScale: 1.0 })
    );
    schedule(t.titleRevealMs, () =>
      this.playSound('victoryText', { level: 3, gainScale: 1.0 })
    );
    // Synchronized multi-burst fireworks
    schedule(t.fireworksAndCountMs + 60, () =>
      this.playSound('fireworks', { level: 3, gainScale: 0.95, allowOverlap: true })
    );
    schedule(t.fireworksAndCountMs + 440, () =>
      this.playSound('fireworks', { level: 3, gainScale: 0.88, allowOverlap: true })
    );
    schedule(t.fireworksAndCountMs + 840, () =>
      this.playSound('fireworks', { level: 3, gainScale: 0.92, allowOverlap: true })
    );
  }

  /**
   * Immediately cancels all scheduled celebration cues and smoothly silences
   * any active audio nodes with zero audible clicks or pops.
   */
  public stopAll(): void {
    this.activeSessionId = null;

    this.activeTimers.forEach((id) => window.clearTimeout(id));
    this.activeTimers.clear();

    const ctx = this.busContext;
    const hadActiveSources = this.activeSources.size > 0;
    if (ctx && hadActiveSources) {
      const now = ctx.currentTime;
      const stopAt = now + 0.04;
      this.activeSources.forEach((src) => {
        try {
          src.stop(stopAt);
        } catch {
          // Source already stopped
        }
      });

      // Brief fade-and-restore on buses only when actively playing audio is cut short
      if (this.sfxBus && this.musicBus) {
        this.sfxBus.gain.cancelScheduledValues(now);
        this.musicBus.gain.cancelScheduledValues(now);
        this.sfxBus.gain.setTargetAtTime(0.0001, now, 0.012);
        this.musicBus.gain.setTargetAtTime(0.0001, now, 0.012);

        const restoreTimer = window.setTimeout(() => {
          this.activeTimers.delete(restoreTimer);
          this.syncBusGains();
        }, 65);
        this.activeTimers.add(restoreTimer);
      }
    }

    this.activeSources.clear();
    this.activeNodes.clear();
  }

  /**
   * Resets deduplication history (primarily for testing or room switches).
   */
  public resetSessionHistory(): void {
    this.playedSessionIds.clear();
  }

  // =========================================================================
  // SOUND 1: CARD RISING — Soft magical whoosh (~0.42s)
  // =========================================================================
  private synthCardRising(
    ctx: AudioContext,
    dest: AudioNode,
    volume: number
  ): void {
    const now = ctx.currentTime;
    const dur = 0.44;

    // Velvety airy sweep
    const noise = ctx.createBufferSource();
    noise.buffer = this.createNoiseBuffer(
      ctx,
      dur,
      (p) => Math.sin(p * Math.PI) * Math.pow(1 - p * 0.4, 1.2)
    );
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.setValueAtTime(2.4, now);
    filter.frequency.setValueAtTime(360, now);
    filter.frequency.exponentialRampToValueAtTime(2400, now + dur * 0.65);
    filter.frequency.exponentialRampToValueAtTime(1150, now + dur);

    const noiseGain = ctx.createGain();
    noiseGain.gain.setValueAtTime(0.001, now);
    noiseGain.gain.linearRampToValueAtTime(0.2 * volume, now + 0.14);
    noiseGain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    noise.connect(filter);
    filter.connect(noiseGain);
    noiseGain.connect(dest);
    this.trackSource(noise, [filter, noiseGain]);
    noise.start(now);
    noise.stop(now + dur + 0.02);

    // Delicate rising magical harmonic glissando
    [587.33, 880, 1174.66].forEach((freq, idx) => {
      const start = now + idx * 0.055;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq * 0.88, start);
      osc.frequency.exponentialRampToValueAtTime(freq * 1.12, start + 0.26);

      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.065 * volume, start + 0.05);
      gain.gain.exponentialRampToValueAtTime(0.0008, start + 0.3);

      osc.connect(gain);
      gain.connect(dest);
      this.trackSource(osc, [gain]);
      osc.start(start);
      osc.stop(start + 0.32);
    });
  }

  // =========================================================================
  // SOUND 2: ENERGY BUILDUP — Rising electronic energy swell (~0.68s)
  // =========================================================================
  private synthEnergyBuildup(
    ctx: AudioContext,
    dest: AudioNode,
    volume: number
  ): void {
    const now = ctx.currentTime;
    const dur = 0.68;

    // Detuned dual-saw electronic riser through sweeping resonant filter
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.setValueAtTime(5.5, now);
    filter.frequency.setValueAtTime(220, now);
    filter.frequency.exponentialRampToValueAtTime(3800, now + dur);

    const busGain = ctx.createGain();
    busGain.gain.setValueAtTime(0.002, now);
    busGain.gain.exponentialRampToValueAtTime(0.16 * volume, now + dur * 0.9);
    busGain.gain.exponentialRampToValueAtTime(0.001, now + dur + 0.04);

    filter.connect(busGain);
    busGain.connect(dest);

    [-6, 6].forEach((detuneCents) => {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.detune.setValueAtTime(detuneCents, now);
      osc.frequency.setValueAtTime(146.83, now);
      osc.frequency.exponentialRampToValueAtTime(587.33, now + dur);
      osc.connect(filter);
      this.trackSource(osc, detuneCents > 0 ? [filter, busGain] : []);
      osc.start(now);
      osc.stop(now + dur + 0.05);
    });

    // High-energy electric shimmer layer
    const shimmer = ctx.createOscillator();
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    const shimmerGain = ctx.createGain();

    shimmer.type = 'triangle';
    shimmer.frequency.setValueAtTime(440, now);
    shimmer.frequency.exponentialRampToValueAtTime(1760, now + dur);

    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(14, now);
    lfo.frequency.linearRampToValueAtTime(28, now + dur);
    lfoGain.gain.setValueAtTime(35, now);

    shimmerGain.gain.setValueAtTime(0.001, now);
    shimmerGain.gain.linearRampToValueAtTime(0.08 * volume, now + dur * 0.88);
    shimmerGain.gain.exponentialRampToValueAtTime(0.0008, now + dur + 0.03);

    lfo.connect(lfoGain);
    lfoGain.connect(shimmer.frequency);
    shimmer.connect(shimmerGain);
    shimmerGain.connect(dest);

    this.trackSource(shimmer, [shimmerGain]);
    this.trackSource(lfo, [lfoGain]);
    shimmer.start(now);
    lfo.start(now);
    shimmer.stop(now + dur + 0.04);
    lfo.stop(now + dur + 0.04);
  }

  // =========================================================================
  // SOUND 3: GOLDEN EXPLOSION — Deep cinematic impact + golden shimmer
  // =========================================================================
  private synthGoldenExplosion(
    ctx: AudioContext,
    dest: AudioNode,
    volume: number,
    level: VictoryLevel
  ): void {
    const now = ctx.currentTime;
    const scale = level === 3 ? 1.12 : level === 2 ? 1.04 : 0.94;

    // 1. Deep cinematic sub-bass impact drop (115Hz -> 32Hz)
    const sub = ctx.createOscillator();
    const subGain = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(118, now);
    sub.frequency.exponentialRampToValueAtTime(34, now + 0.52);

    subGain.gain.setValueAtTime(0.42 * volume * scale, now);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.65);

    sub.connect(subGain);
    subGain.connect(dest);
    this.trackSource(sub, [subGain]);
    sub.start(now);
    sub.stop(now + 0.68);

    // 2. Mid-low punch transient
    const punch = ctx.createOscillator();
    const punchGain = ctx.createGain();
    punch.type = 'triangle';
    punch.frequency.setValueAtTime(240, now);
    punch.frequency.exponentialRampToValueAtTime(62, now + 0.16);
    punchGain.gain.setValueAtTime(0.24 * volume * scale, now);
    punchGain.gain.exponentialRampToValueAtTime(0.001, now + 0.19);
    punch.connect(punchGain);
    punchGain.connect(dest);
    this.trackSource(punch, [punchGain]);
    punch.start(now);
    punch.stop(now + 0.21);

    // 3. Golden shockwave crash + sparkling metallic tail
    const crashDur = 0.85;
    const crash = ctx.createBufferSource();
    crash.buffer = this.createNoiseBuffer(
      ctx,
      crashDur,
      (p) => Math.pow(1 - p, 1.85)
    );
    const crashFilter = ctx.createBiquadFilter();
    crashFilter.type = 'bandpass';
    crashFilter.frequency.setValueAtTime(3200, now);
    crashFilter.frequency.exponentialRampToValueAtTime(750, now + crashDur);
    crashFilter.Q.setValueAtTime(0.9, now);

    const crashGain = ctx.createGain();
    crashGain.gain.setValueAtTime(0.28 * volume * scale, now);
    crashGain.gain.exponentialRampToValueAtTime(0.001, now + crashDur);

    crash.connect(crashFilter);
    crashFilter.connect(crashGain);
    crashGain.connect(dest);
    this.trackSource(crash, [crashFilter, crashGain]);
    crash.start(now);
    crash.stop(now + crashDur + 0.02);

    // 4. Metallic gold harmonic bloom
    [587.33, 880, 1174.66, 1760].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const start = now + 0.015 + i * 0.025;
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.055 * volume, start);
      gain.gain.exponentialRampToValueAtTime(0.0008, start + 0.62);
      osc.connect(gain);
      gain.connect(dest);
      this.trackSource(osc, [gain]);
      osc.start(start);
      osc.stop(start + 0.65);
    });
  }

  // =========================================================================
  // SOUND 4: VICTORY TEXT — Triumphant musical sting (1.4s – 1.9s)
  // =========================================================================
  private synthVictoryText(
    ctx: AudioContext,
    dest: AudioNode,
    volume: number,
    level: VictoryLevel
  ): void {
    const now = ctx.currentTime;

    // Heroic D-major fanfare arpeggio resolving into a lush golden chord
    const motif =
      level === 3
        ? [
            { freq: 293.66, t: 0.0, dur: 0.45, g: 0.14 }, // D4
            { freq: 440.0, t: 0.08, dur: 0.45, g: 0.14 }, // A4
            { freq: 587.33, t: 0.16, dur: 0.5, g: 0.16 }, // D5
            { freq: 739.99, t: 0.28, dur: 0.55, g: 0.16 }, // F#5
            { freq: 880.0, t: 0.4, dur: 1.35, g: 0.17 }, // A5
            { freq: 1174.66, t: 0.52, dur: 1.35, g: 0.15 }, // D6
            { freq: 1479.98, t: 0.52, dur: 1.25, g: 0.09 }, // F#6 shimmer
          ]
        : level === 2
          ? [
              { freq: 293.66, t: 0.0, dur: 0.4, g: 0.13 },
              { freq: 440.0, t: 0.09, dur: 0.45, g: 0.14 },
              { freq: 587.33, t: 0.18, dur: 1.15, g: 0.16 },
              { freq: 739.99, t: 0.28, dur: 1.1, g: 0.14 },
              { freq: 880.0, t: 0.38, dur: 1.15, g: 0.15 },
            ]
          : [
              { freq: 392.0, t: 0.0, dur: 0.35, g: 0.12 }, // G4
              { freq: 493.88, t: 0.09, dur: 0.4, g: 0.13 }, // B4
              { freq: 587.33, t: 0.18, dur: 0.95, g: 0.15 }, // D5
              { freq: 783.99, t: 0.28, dur: 1.05, g: 0.16 }, // G5
            ];

    motif.forEach((note) => {
      const start = now + note.t;

      // Warm brassy body (filtered sawtooth)
      const brass = ctx.createOscillator();
      const brassFilter = ctx.createBiquadFilter();
      const brassGain = ctx.createGain();
      brass.type = 'sawtooth';
      brass.frequency.setValueAtTime(note.freq, start);

      brassFilter.type = 'lowpass';
      brassFilter.frequency.setValueAtTime(note.freq * 3.8, start);
      brassFilter.frequency.exponentialRampToValueAtTime(
        Math.max(420, note.freq * 1.6),
        start + note.dur
      );

      brassGain.gain.setValueAtTime(0.001, start);
      brassGain.gain.linearRampToValueAtTime(note.g * 0.55 * volume, start + 0.035);
      brassGain.gain.exponentialRampToValueAtTime(0.0008, start + note.dur);

      brass.connect(brassFilter);
      brassFilter.connect(brassGain);
      brassGain.connect(dest);
      this.trackSource(brass, [brassFilter, brassGain]);
      brass.start(start);
      brass.stop(start + note.dur + 0.04);

      // Pure crystal bell overtone
      const chime = ctx.createOscillator();
      const chimeGain = ctx.createGain();
      chime.type = 'triangle';
      chime.frequency.setValueAtTime(note.freq * 2, start);
      chimeGain.gain.setValueAtTime(0.001, start);
      chimeGain.gain.linearRampToValueAtTime(note.g * 0.42 * volume, start + 0.015);
      chimeGain.gain.exponentialRampToValueAtTime(0.0006, start + note.dur * 0.85);

      chime.connect(chimeGain);
      chimeGain.connect(dest);
      this.trackSource(chime, [chimeGain]);
      chime.start(start);
      chime.stop(start + note.dur + 0.02);
    });
  }

  // =========================================================================
  // SOUND 5: CROWN APPEARING — Royal bell / elegant chime (Level 3 only)
  // =========================================================================
  private synthCrownAppearing(
    ctx: AudioContext,
    dest: AudioNode,
    volume: number
  ): void {
    const now = ctx.currentTime;
    const fundamental = 880; // A5 royal bell
    // Classic bell partial ratios
    const partials = [
      { ratio: 1.0, amp: 0.18, decay: 1.15 },
      { ratio: 2.0, amp: 0.11, decay: 0.85 },
      { ratio: 2.756, amp: 0.075, decay: 0.65 },
      { ratio: 4.07, amp: 0.045, decay: 0.48 },
      { ratio: 5.404, amp: 0.03, decay: 0.34 },
    ];

    partials.forEach((partial) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(fundamental * partial.ratio, now);

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(partial.amp * volume, now + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0006, now + partial.decay);

      osc.connect(gain);
      gain.connect(dest);
      this.trackSource(osc, [gain]);
      osc.start(now);
      osc.stop(now + partial.decay + 0.03);
    });

    // Secondary sparkling royal fifth answer chime
    const answerStart = now + 0.14;
    [1318.51, 1760].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const start = answerStart + idx * 0.08;
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.085 * volume, start + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0006, start + 0.72);
      osc.connect(gain);
      gain.connect(dest);
      this.trackSource(osc, [gain]);
      osc.start(start);
      osc.stop(start + 0.75);
    });
  }

  // =========================================================================
  // SOUND 6: FIREWORKS — Crisp launch pop + sparkling crackle burst (Level 3)
  // =========================================================================
  private synthFireworkBurst(
    ctx: AudioContext,
    dest: AudioNode,
    volume: number
  ): void {
    const now = ctx.currentTime;

    // 1. Crisp aerial shell pop
    const popDur = 0.22;
    const pop = ctx.createBufferSource();
    pop.buffer = this.createNoiseBuffer(ctx, popDur, (p) => Math.pow(1 - p, 2.8));
    const popFilter = ctx.createBiquadFilter();
    popFilter.type = 'bandpass';
    popFilter.frequency.setValueAtTime(1100 + Math.random() * 500, now);
    popFilter.Q.setValueAtTime(1.1, now);

    const popGain = ctx.createGain();
    popGain.gain.setValueAtTime(0.25 * volume, now);
    popGain.gain.exponentialRampToValueAtTime(0.001, now + popDur);

    pop.connect(popFilter);
    popFilter.connect(popGain);
    popGain.connect(dest);
    this.trackSource(pop, [popFilter, popGain]);
    pop.start(now);
    pop.stop(now + popDur + 0.02);

    // 2. Soft low aerial thump
    const thump = ctx.createOscillator();
    const thumpGain = ctx.createGain();
    thump.type = 'sine';
    thump.frequency.setValueAtTime(135, now);
    thump.frequency.exponentialRampToValueAtTime(48, now + 0.14);
    thumpGain.gain.setValueAtTime(0.16 * volume, now);
    thumpGain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    thump.connect(thumpGain);
    thumpGain.connect(dest);
    this.trackSource(thump, [thumpGain]);
    thump.start(now);
    thump.stop(now + 0.18);

    // 3. Cascading sparkling crackle grains
    const sparkleCount = 6;
    for (let i = 0; i < sparkleCount; i++) {
      const start = now + 0.07 + i * 0.065 + Math.random() * 0.03;
      const grainDur = 0.055;
      const crackle = ctx.createBufferSource();
      crackle.buffer = this.createNoiseBuffer(
        ctx,
        grainDur,
        (p) => Math.pow(1 - p, 2.2)
      );
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(3400 + Math.random() * 2200, start);

      const g = ctx.createGain();
      g.gain.setValueAtTime((0.095 - i * 0.008) * volume, start);
      g.gain.exponentialRampToValueAtTime(0.0008, start + grainDur);

      crackle.connect(hp);
      hp.connect(g);
      g.connect(dest);
      this.trackSource(crackle, [hp, g]);
      crackle.start(start);
      crackle.stop(start + grainDur + 0.01);
    }
  }
}

export const victorySoundManager = new VictorySoundManager();
