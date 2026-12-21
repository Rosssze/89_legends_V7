/**
 * Procedural Web Audio API sound effects for the casino card table.
 * Generates crisp card deals, shuffles, felt taps, and button clicks directly
 * in the browser with zero external audio file dependencies.
 */

class SoundEngine {
  private ctx: AudioContext | null = null;
  private muted = false;

  private ensureContext(): AudioContext | null {
    if (this.muted) return null;
    if (typeof window === 'undefined') return null;

    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }

    return this.ctx;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
  }

  public isMuted(): boolean {
    return this.muted;
  }

  /**
   * Short crisp paper-sliding flick when a card is dealt from the deck.
   */
  public playCardDeal(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const duration = 0.085;
    const bufferSize = Math.floor(ctx.sampleRate * duration);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);

    for (let i = 0; i < bufferSize; i++) {
      const progress = i / bufferSize;
      const envelope = Math.sin(progress * Math.PI) * Math.pow(1 - progress, 1.4);
      data[i] = (Math.random() * 2 - 1) * envelope;
    }

    const noise = ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(2400, now);
    filter.frequency.exponentialRampToValueAtTime(1100, now + duration);
    filter.Q.value = 1.4;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);

    noise.start(now);
    noise.stop(now + duration);
  }

  /**
   * Soft felt thump + paper snap when placing a card onto the table.
   */
  public playCardPlace(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;

    // Subtle low felt thump
    const osc = ctx.createOscillator();
    const oscGain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(155, now);
    osc.frequency.exponentialRampToValueAtTime(58, now + 0.075);

    oscGain.gain.setValueAtTime(0.14, now);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);

    osc.connect(oscGain);
    oscGain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.085);

    // Crisp card edge snap
    const snapDuration = 0.055;
    const bufferSize = Math.floor(ctx.sampleRate * snapDuration);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      const env = Math.pow(1 - i / bufferSize, 2.2);
      data[i] = (Math.random() * 2 - 1) * env;
    }

    const noise = ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = 1500;

    const noiseGain = ctx.createGain();
    noiseGain.gain.setValueAtTime(0.11, now);
    noiseGain.gain.exponentialRampToValueAtTime(0.001, now + snapDuration);

    noise.connect(filter);
    filter.connect(noiseGain);
    noiseGain.connect(ctx.destination);
    noise.start(now);
    noise.stop(now + snapDuration);
  }

  /**
   * Rapid riffle-shuffle flutter played when starting or restarting a game.
   */
  public playShuffle(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const clicks = 8;
    for (let i = 0; i < clicks; i++) {
      const delayMs = i * 32;
      window.setTimeout(() => {
        if (!this.muted) {
          this.playShuffleTick(0.09 + (i / clicks) * 0.04);
        }
      }, delayMs);
    }
  }

  private playShuffleTick(volume: number): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const duration = 0.032;
    const bufferSize = Math.floor(ctx.sampleRate * duration);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);

    for (let i = 0; i < bufferSize; i++) {
      const env = Math.pow(1 - i / bufferSize, 2.5);
      data[i] = (Math.random() * 2 - 1) * env;
    }

    const noise = ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 1800 + Math.random() * 700;
    filter.Q.value = 1.8;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    noise.start(now);
    noise.stop(now + duration);
  }

  /**
   * Subtle tactile casino button / chip click.
   */
  public playButtonClick(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(640, now);
    osc.frequency.exponentialRampToValueAtTime(320, now + 0.045);

    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.055);
  }

  /**
   * Warm harmonic chord chime for showdown reveal / winning a round.
   */
  public playShowdownCue(isPositive: boolean): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const notes = isPositive ? [523.25, 659.25, 783.99] : [392.0, 329.63];

    notes.forEach((freq, idx) => {
      const start = now + idx * 0.065;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, start);

      gain.gain.setValueAtTime(0.085, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.28);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.3);
    });
  }

  /**
   * Crisp clay/ceramic casino chip clink when selecting a bet chip.
   */
  public playChipClick(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    [2250, 3420].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + i * 0.012);
      gain.gain.setValueAtTime(0.055, now + i * 0.012);
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.012 + 0.055);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + i * 0.012);
      osc.stop(now + i * 0.012 + 0.06);
    });
  }

  /**
   * Multi-stage animated cartoon throw + comedic impact sound effects
   * synchronized to Cake, Poo Poo, and Banana flight (~420ms) & smash!
   */
  public playThrowReaction(kind: 'cake' | 'poop' | 'banana'): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;

    if (kind === 'cake') {
      // 1. Bouncy cartoon pie-toss whistle (0ms -> 220ms)
      const toss = ctx.createOscillator();
      const tossGain = ctx.createGain();
      toss.type = 'sine';
      toss.frequency.setValueAtTime(290, now);
      toss.frequency.exponentialRampToValueAtTime(860, now + 0.22);
      tossGain.gain.setValueAtTime(0.08, now);
      tossGain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
      toss.connect(tossGain);
      tossGain.connect(ctx.destination);
      toss.start(now);
      toss.stop(now + 0.25);

      // 2. Big wet creamy pie-in-the-face SPLAT at 420ms
      const hit = now + 0.42;
      const dur = 0.28;
      const buf = ctx.createBuffer(
        1,
        Math.floor(ctx.sampleRate * dur),
        ctx.sampleRate
      );
      const data = buf.getChannelData(0);
      for (let i = 0; i < data.length; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / data.length, 1.4);
      }
      const noise = ctx.createBufferSource();
      noise.buffer = buf;

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.Q.setValueAtTime(2.6, hit);
      filter.frequency.setValueAtTime(1400, hit);
      filter.frequency.exponentialRampToValueAtTime(190, hit + dur);

      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.32, hit);
      nGain.gain.exponentialRampToValueAtTime(0.001, hit + dur);
      noise.connect(filter);
      filter.connect(nGain);
      nGain.connect(ctx.destination);
      noise.start(hit);
      noise.stop(hit + dur);

      // Soft low splat thump + playful party toot!
      const thump = ctx.createOscillator();
      const thumpGain = ctx.createGain();
      thump.type = 'triangle';
      thump.frequency.setValueAtTime(165, hit);
      thump.frequency.exponentialRampToValueAtTime(48, hit + 0.14);
      thumpGain.gain.setValueAtTime(0.24, hit);
      thumpGain.gain.exponentialRampToValueAtTime(0.001, hit + 0.16);
      thump.connect(thumpGain);
      thumpGain.connect(ctx.destination);
      thump.start(hit);
      thump.stop(hit + 0.17);

      const toot = ctx.createOscillator();
      const tootGain = ctx.createGain();
      toot.type = 'sawtooth';
      const tootFilter = ctx.createBiquadFilter();
      tootFilter.type = 'lowpass';
      tootFilter.frequency.setValueAtTime(1200, hit + 0.12);
      toot.frequency.setValueAtTime(523, hit + 0.12);
      toot.frequency.exponentialRampToValueAtTime(659, hit + 0.24);
      tootGain.gain.setValueAtTime(0.06, hit + 0.12);
      tootGain.gain.exponentialRampToValueAtTime(0.001, hit + 0.32);
      toot.connect(tootFilter);
      tootFilter.connect(tootGain);
      tootGain.connect(ctx.destination);
      toot.start(hit + 0.12);
      toot.stop(hit + 0.34);
    } else if (kind === 'poop') {
      // 1. Heavy wobbling lob whoosh
      const lob = ctx.createOscillator();
      const lobGain = ctx.createGain();
      lob.type = 'triangle';
      lob.frequency.setValueAtTime(210, now);
      lob.frequency.exponentialRampToValueAtTime(410, now + 0.14);
      lob.frequency.exponentialRampToValueAtTime(155, now + 0.32);
      lobGain.gain.setValueAtTime(0.09, now);
      lobGain.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
      lob.connect(lobGain);
      lobGain.connect(ctx.destination);
      lob.start(now);
      lob.stop(now + 0.35);

      // 2. Comedic raspberry splat + squishy plop boing at 420ms
      const hit = now + 0.42;
      const buzz = ctx.createOscillator();
      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      const buzzFilter = ctx.createBiquadFilter();
      const buzzGain = ctx.createGain();

      buzz.type = 'sawtooth';
      buzz.frequency.setValueAtTime(128, hit);
      buzz.frequency.exponentialRampToValueAtTime(58, hit + 0.34);

      lfo.type = 'sine';
      lfo.frequency.setValueAtTime(26, hit);
      lfoGain.gain.setValueAtTime(36, hit);
      lfo.connect(lfoGain);
      lfoGain.connect(buzz.frequency);

      buzzFilter.type = 'lowpass';
      buzzFilter.frequency.setValueAtTime(620, hit);
      buzzFilter.frequency.exponentialRampToValueAtTime(190, hit + 0.34);

      buzzGain.gain.setValueAtTime(0.22, hit);
      buzzGain.gain.exponentialRampToValueAtTime(0.001, hit + 0.36);

      buzz.connect(buzzFilter);
      buzzFilter.connect(buzzGain);
      buzzGain.connect(ctx.destination);
      buzz.start(hit);
      lfo.start(hit);
      buzz.stop(hit + 0.37);
      lfo.stop(hit + 0.37);

      // Rubbery cartoon "eww" rising boing
      const boing = ctx.createOscillator();
      const boingGain = ctx.createGain();
      boing.type = 'sine';
      boing.frequency.setValueAtTime(140, hit + 0.18);
      boing.frequency.exponentialRampToValueAtTime(320, hit + 0.38);
      boingGain.gain.setValueAtTime(0.11, hit + 0.18);
      boingGain.gain.exponentialRampToValueAtTime(0.001, hit + 0.42);
      boing.connect(boingGain);
      boingGain.connect(ctx.destination);
      boing.start(hit + 0.18);
      boing.stop(hit + 0.43);
    } else {
      // 1. Frantic spinning banana boomerang warble (0ms -> 360ms)
      const spin = ctx.createOscillator();
      const spinLfo = ctx.createOscillator();
      const spinLfoGain = ctx.createGain();
      const spinGain = ctx.createGain();
      spin.type = 'sine';
      spin.frequency.setValueAtTime(480, now);
      spin.frequency.exponentialRampToValueAtTime(860, now + 0.34);
      spinLfo.frequency.setValueAtTime(18, now);
      spinLfoGain.gain.setValueAtTime(140, now);
      spinLfo.connect(spinLfoGain);
      spinLfoGain.connect(spin.frequency);
      spinGain.gain.setValueAtTime(0.075, now);
      spinGain.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
      spin.connect(spinGain);
      spinGain.connect(ctx.destination);
      spin.start(now);
      spinLfo.start(now);
      spin.stop(now + 0.37);
      spinLfo.stop(now + 0.37);

      // 2. Classic cartoon slip-whistle + hollow coconut BONK + dizzy stars at 410ms
      const hit = now + 0.41;
      const slip = ctx.createOscillator();
      const slipGain = ctx.createGain();
      slip.type = 'sine';
      slip.frequency.setValueAtTime(460, hit);
      slip.frequency.exponentialRampToValueAtTime(1620, hit + 0.12);
      slip.frequency.exponentialRampToValueAtTime(280, hit + 0.25);
      slipGain.gain.setValueAtTime(0.15, hit);
      slipGain.gain.exponentialRampToValueAtTime(0.001, hit + 0.28);
      slip.connect(slipGain);
      slipGain.connect(ctx.destination);
      slip.start(hit);
      slip.stop(hit + 0.29);

      // Hollow comic BONK knock
      const bonk = ctx.createOscillator();
      const bonkGain = ctx.createGain();
      bonk.type = 'triangle';
      bonk.frequency.setValueAtTime(340, hit);
      bonk.frequency.exponentialRampToValueAtTime(98, hit + 0.11);
      bonkGain.gain.setValueAtTime(0.28, hit);
      bonkGain.gain.exponentialRampToValueAtTime(0.001, hit + 0.14);
      bonk.connect(bonkGain);
      bonkGain.connect(ctx.destination);
      bonk.start(hit);
      bonk.stop(hit + 0.15);

      // Dizzy star chimes
      [988, 1318, 1568].forEach((freq, idx) => {
        const star = ctx.createOscillator();
        const sGain = ctx.createGain();
        const t = hit + 0.16 + idx * 0.065;
        star.type = 'sine';
        star.frequency.setValueAtTime(freq, t);
        sGain.gain.setValueAtTime(0.06, t);
        sGain.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
        star.connect(sGain);
        sGain.connect(ctx.destination);
        star.start(t);
        star.stop(t + 0.15);
      });
    }
  }
}

export const soundEngine = new SoundEngine();
