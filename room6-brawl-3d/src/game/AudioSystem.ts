import type { FighterId } from './Roster';

/**
 * Synthesized Web Audio API SFX Engine (zero external MP3 dependencies).
 * Safely unlocks on first user gesture (Android/iOS/desktop), limits clipping via
 * DynamicsCompressorNode, and uses per-sound cooldowns for crisp rapid combos.
 */
export class AudioSystem {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private readyFightBuffer: AudioBuffer | null = null;
  private readyFightData: ArrayBuffer | null = null;
  private readyFightLoading = false;
  private readyFightEl: HTMLAudioElement | null = null;
  private muted = false;
  private memeEnabled = false;
  private cooldowns = new Map<string, number>();

  constructor() {
    try {
      this.muted = localStorage.getItem('room6brawl3d_muted') === '1';
    } catch {
      this.muted = false;
    }
  }

  private ensureContext(): AudioContext | null {
    if (this.muted) return null;
    if (!this.ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -10;
      comp.knee.value = 18;
      comp.ratio.value = 6;
      comp.attack.value = 0.003;
      comp.release.value = 0.14;
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.72;
      this.masterGain.connect(comp);
      comp.connect(this.ctx.destination);
      this.noiseBuffer = this.createNoiseBuffer(this.ctx);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const len = ctx.sampleRate * 1.5;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buf;
  }

  private canPlay(key: string, minGapMs: number): boolean {
    const now = performance.now();
    const last = this.cooldowns.get(key) ?? 0;
    if (now - last < minGapMs) return false;
    this.cooldowns.set(key, now);
    return true;
  }

  public unlock(): void {
    if (this.muted) return;
    this.ensureContext();
    void this.preloadReadyFight();
  }

  private async preloadReadyFight(): Promise<void> {
    if (this.readyFightBuffer || this.readyFightLoading) return;
    this.readyFightLoading = true;
    try {
      const url = './audio/freesound_community-ready-fight-37973.mp3';
      if (!this.readyFightEl) {
        this.readyFightEl = new Audio(url);
        this.readyFightEl.preload = 'auto';
        this.readyFightEl.volume = 0.85;
      }
      if (!this.readyFightData) {
        const res = await fetch(url);
        if (res.ok) {
          this.readyFightData = await res.arrayBuffer();
        }
      }
      if (this.readyFightData && this.ctx && !this.readyFightBuffer) {
        const copy = this.readyFightData.slice(0);
        this.readyFightBuffer = await this.ctx.decodeAudioData(copy);
      }
    } catch {
      // Fallback synth handles missing/blocked audio silently
    } finally {
      this.readyFightLoading = false;
    }
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    try {
      localStorage.setItem('room6brawl3d_muted', muted ? '1' : '0');
    } catch {}
    if (!muted) this.ensureContext();
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMemeEnabled(enabled: boolean): void {
    this.memeEnabled = enabled;
  }

  public isMemeEnabled(): boolean {
    return this.memeEnabled;
  }

  // Optional meme hooks kept silent (SFX-only mode)
  public playShaktiMeme(_id: FighterId): void {}
  public playRoundStartMeme(): void {
    this.playRoundStart();
  }
  public playKOMeme(): void {
    this.playKO();
  }
  public playBigHitMeme(): void {}
  public playStallReadyMeme(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain || !this.canPlay('stall', 600)) return;
    const t = ctx.currentTime;
    this.tone(ctx, 'sine', 520, 780, 0.14, 0.22, t);
    this.tone(ctx, 'triangle', 780, 1040, 0.16, 0.18, t + 0.08);
  }

  private tone(
    ctx: AudioContext,
    type: OscillatorType,
    startFreq: number,
    endFreq: number,
    dur: number,
    vol: number,
    startTime = ctx.currentTime
  ): void {
    if (!this.masterGain) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, startFreq), startTime);
    if (endFreq !== startFreq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), startTime + dur);
    }
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(vol, startTime + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + dur);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(startTime);
    osc.stop(startTime + dur + 0.02);
  }

  private noise(
    ctx: AudioContext,
    filterType: BiquadFilterType,
    freqStart: number,
    freqEnd: number,
    q: number,
    dur: number,
    vol: number,
    startTime = ctx.currentTime
  ): void {
    if (!this.masterGain || !this.noiseBuffer) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.Q.value = q;
    filter.frequency.setValueAtTime(Math.max(40, freqStart), startTime);
    if (freqEnd !== freqStart) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), startTime + dur);
    }
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(vol, startTime + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + dur);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(startTime);
    src.stop(startTime + dur + 0.02);
  }

  private crowdBurst(ctx: AudioContext, dur: number, vol: number, startTime = ctx.currentTime): void {
    this.noise(ctx, 'bandpass', 520, 1400, 1.4, dur * 0.55, vol, startTime);
    this.noise(ctx, 'bandpass', 1400, 720, 1.2, dur * 0.6, vol * 0.85, startTime + dur * 0.35);
  }

  public playLightHit(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.canPlay('lightHit', 45)) return;
    const pitchVar = 0.94 + Math.random() * 0.16;
    this.tone(ctx, 'triangle', 220 * pitchVar, 68, 0.11, 0.42);
    this.noise(ctx, 'bandpass', 1600 * pitchVar, 650, 1.2, 0.075, 0.28);
  }

  public playHeavyHit(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.canPlay('heavyHit', 55)) return;
    const pitchVar = 0.95 + Math.random() * 0.12;
    this.tone(ctx, 'sine', 160 * pitchVar, 38, 0.22, 0.62);
    this.tone(ctx, 'triangle', 280 * pitchVar, 72, 0.14, 0.36);
    this.noise(ctx, 'lowpass', 2400, 320, 1.0, 0.14, 0.42);
  }

  public playBlock(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.canPlay('block', 55)) return;
    this.tone(ctx, 'square', 380, 180, 0.08, 0.18);
    this.noise(ctx, 'bandpass', 1200, 500, 2.2, 0.07, 0.24);
  }

  public playDeflect(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.canPlay('deflect', 80)) return;
    const t = ctx.currentTime;
    this.tone(ctx, 'sine', 620, 1680, 0.18, 0.32, t);
    this.tone(ctx, 'triangle', 1240, 2400, 0.14, 0.2, t + 0.02);
    this.noise(ctx, 'highpass', 2600, 4200, 1.0, 0.09, 0.22, t);
  }

  public playGrab(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.canPlay('grab', 80)) return;
    const t = ctx.currentTime;
    this.noise(ctx, 'bandpass', 500, 1100, 1.5, 0.09, 0.24, t);
    this.tone(ctx, 'sine', 140, 48, 0.18, 0.48, t + 0.04);
  }

  public playJump(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.canPlay('jump', 90)) return;
    this.tone(ctx, 'sine', 170, 390, 0.12, 0.16);
    this.noise(ctx, 'bandpass', 600, 1500, 1.8, 0.1, 0.1);
  }

  // Souvik: eerie low-frequency warble hex hum
  public playHexHum(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.canPlay('hexHum', 120)) return;
    const t = ctx.currentTime;
    this.tone(ctx, 'sawtooth', 98, 72, 0.36, 0.22, t);
    this.tone(ctx, 'sine', 196, 152, 0.36, 0.28, t);
    this.tone(ctx, 'triangle', 294, 415, 0.24, 0.14, t + 0.04);
    this.noise(ctx, 'bandpass', 900, 320, 4.0, 0.28, 0.16, t);
  }

  // Atul: sharp metallic shing + air-cutting spear whoosh
  public playSpearWhoosh(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.canPlay('spearWhoosh', 90)) return;
    const t = ctx.currentTime;
    this.tone(ctx, 'sine', 2400, 3400, 0.11, 0.14, t);
    this.tone(ctx, 'triangle', 1650, 2200, 0.13, 0.1, t);
    this.noise(ctx, 'bandpass', 2200, 480, 2.2, 0.19, 0.32, t);
  }

  // Saptak: hollow wooden willow bat crack
  public playBatCrack(loud = false): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.canPlay('batCrack', 90)) return;
    const t = ctx.currentTime;
    const v = loud ? 1.35 : 1.0;
    this.tone(ctx, 'triangle', 580, 190, 0.075, 0.45 * v, t);
    this.tone(ctx, 'sine', 1250, 320, 0.045, 0.26 * v, t);
    this.noise(ctx, 'bandpass', 1800, 900, 3.0, 0.06, 0.38 * v, t);
    if (loud) this.crowdBurst(ctx, 0.9, 0.28, t + 0.08);
  }

  // Anshu: punchy leather football kick thump
  public playFootballKick(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.canPlay('kick', 90)) return;
    const t = ctx.currentTime;
    this.tone(ctx, 'sine', 175, 52, 0.15, 0.54, t);
    this.noise(ctx, 'bandpass', 850, 340, 1.4, 0.09, 0.28, t);
  }

  // Rakshit: high-pressure water jet spray hiss
  public playJetSpray(dur = 0.24, louder = false): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.canPlay('jetSpray', 120)) return;
    const t = ctx.currentTime;
    const v = louder ? 0.42 : 0.28;
    this.noise(ctx, 'bandpass', 2600, 1800, 1.2, dur, v, t);
    this.noise(ctx, 'highpass', 4200, 3600, 0.9, dur, v * 0.55, t);
    this.tone(ctx, 'sine', 180, 140, dur * 0.8, louder ? 0.14 : 0.07, t);
  }

  // Rakshit: comical bubbling + booming toilet flush swirl
  public playFlushWave(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.canPlay('flushWave', 250)) return;
    const t = ctx.currentTime;
    this.noise(ctx, 'lowpass', 2200, 260, 1.8, 0.72, 0.48, t);
    this.noise(ctx, 'bandpass', 380, 1450, 2.6, 0.55, 0.34, t + 0.05);
    this.tone(ctx, 'sine', 190, 62, 0.55, 0.3, t);
    this.tone(ctx, 'sine', 420, 240, 0.14, 0.18, t + 0.08);
    this.tone(ctx, 'sine', 520, 300, 0.14, 0.16, t + 0.2);
  }

  // Distinct signature SHAKTI / Superpower activation cue for all 6 roommates!
  public playSuperCue(id: FighterId): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.canPlay('superCue', 200)) return;
    const t = ctx.currentTime;

    // Universal dramatic power-up sub drop + bright chime
    this.tone(ctx, 'sine', 135, 34, 0.38, 0.65, t);
    this.tone(ctx, 'triangle', 440, 880, 0.22, 0.26, t);

    if (id === 'souvik') {
      // Eerie minor chord + crackling purple thunder zap
      this.tone(ctx, 'sawtooth', 146.8, 138.6, 0.7, 0.18, t + 0.06);
      this.tone(ctx, 'sawtooth', 174.6, 164.8, 0.7, 0.15, t + 0.06);
      this.tone(ctx, 'sawtooth', 220.0, 196.0, 0.7, 0.15, t + 0.06);
      this.noise(ctx, 'highpass', 3200, 620, 1.4, 0.34, 0.42, t + 0.28);
      this.tone(ctx, 'sine', 120, 32, 0.42, 0.55, t + 0.32);
    } else if (id === 'atul') {
      // Deep desi war-drum boom + soaring metallic bhala draw
      this.tone(ctx, 'sine', 125, 42, 0.36, 0.68, t + 0.04);
      this.tone(ctx, 'sine', 142, 46, 0.32, 0.56, t + 0.22);
      this.tone(ctx, 'triangle', 2200, 3800, 0.22, 0.2, t + 0.06);
      this.noise(ctx, 'bandpass', 2400, 420, 2.0, 0.45, 0.36, t + 0.14);
    } else if (id === 'arjun') {
      // Boxing bell DING + rising brass punch hype
      this.tone(ctx, 'sine', 1480, 1460, 0.42, 0.32, t + 0.02);
      this.tone(ctx, 'triangle', 2960, 2940, 0.28, 0.18, t + 0.02);
      this.tone(ctx, 'sawtooth', 220, 440, 0.24, 0.16, t + 0.08);
      this.crowdBurst(ctx, 0.8, 0.24, t + 0.18);
    } else if (id === 'saptak') {
      // Stadium helicopter bat crack + crowd cheer
      this.playBatCrack(true);
      this.tone(ctx, 'triangle', 523, 784, 0.24, 0.22, t + 0.12);
    } else if (id === 'anshu') {
      // Bass cannon kick + rising whistle + stadium cheer
      this.tone(ctx, 'sine', 190, 42, 0.38, 0.68, t + 0.06);
      this.tone(ctx, 'sine', 420, 1280, 0.32, 0.22, t + 0.18);
      this.crowdBurst(ctx, 0.85, 0.26, t + 0.28);
    } else if (id === 'rakshit') {
      // Comical bubbly gurgle + turbo pressurized jet warning hiss
      this.tone(ctx, 'sine', 280, 560, 0.1, 0.22, t + 0.04);
      this.tone(ctx, 'sine', 360, 680, 0.1, 0.22, t + 0.14);
      this.tone(ctx, 'sine', 240, 480, 0.1, 0.22, t + 0.24);
      this.playJetSpray(0.42, true);
    }
  }

  public playRoundStart(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.canPlay('roundStart', 600)) return;
    if (this.readyFightBuffer && this.masterGain) {
      const src = ctx.createBufferSource();
      src.buffer = this.readyFightBuffer;
      const g = ctx.createGain();
      g.gain.value = 0.95;
      src.connect(g);
      g.connect(this.masterGain);
      src.start(ctx.currentTime);
      return;
    }
    if (this.readyFightEl) {
      this.readyFightEl.currentTime = 0;
      this.readyFightEl.play().catch(() => {
        const t = ctx.currentTime;
        this.tone(ctx, 'triangle', 330, 330, 0.14, 0.24, t);
        this.tone(ctx, 'triangle', 440, 440, 0.18, 0.26, t + 0.14);
      });
      void this.preloadReadyFight();
      return;
    }
    void this.preloadReadyFight();
    const t = ctx.currentTime;
    this.tone(ctx, 'triangle', 330, 330, 0.14, 0.24, t);
    this.tone(ctx, 'triangle', 440, 440, 0.18, 0.26, t + 0.14);
  }

  public playFight(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.canPlay('fight', 200)) return;
    const t = ctx.currentTime;
    this.tone(ctx, 'sine', 150, 48, 0.28, 0.56, t);
    this.tone(ctx, 'sawtooth', 440, 660, 0.22, 0.22, t);
    this.tone(ctx, 'triangle', 880, 880, 0.24, 0.2, t + 0.05);
  }

  public playKO(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.canPlay('ko', 300)) return;
    const t = ctx.currentTime;
    this.tone(ctx, 'sine', 140, 30, 0.65, 0.72, t);
    this.noise(ctx, 'lowpass', 1800, 180, 1.0, 0.45, 0.44, t);
    this.crowdBurst(ctx, 1.0, 0.28, t + 0.12);
  }
}
