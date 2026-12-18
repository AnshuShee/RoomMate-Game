(function (ns) {
  'use strict';

  class AudioSystem {
    constructor() {
      this.ctx = null;
      this.masterOut = null;
      this.muted = false;
      this.noiseBuffer = null;
      this.cooldowns = new Map();

      const autoUnlock = () => {
        this.unlock();
      };
      window.addEventListener('pointerdown', autoUnlock, { passive: true });
      window.addEventListener('touchstart', autoUnlock, { passive: true });
      window.addEventListener('keydown', autoUnlock, { passive: true });
    }

    unlock() {
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return;
        this.ctx = new AudioCtx();

        // Master DynamicsCompressor limiter to prevent clipping on rapid hits
        const compressor = this.ctx.createDynamicsCompressor();
        compressor.threshold.value = -10;
        compressor.knee.value = 12;
        compressor.ratio.value = 8;
        compressor.attack.value = 0.003;
        compressor.release.value = 0.12;

        const masterGain = this.ctx.createGain();
        masterGain.gain.value = 0.85;
        compressor.connect(masterGain);
        masterGain.connect(this.ctx.destination);
        this.masterOut = compressor;

        this._buildNoiseBuffer();
      }
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
    }

    _buildNoiseBuffer() {
      if (!this.ctx) return;
      const sampleRate = this.ctx.sampleRate;
      const length = sampleRate * 1.5;
      const buffer = this.ctx.createBuffer(1, length, sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buffer;
    }

    setMuted(muted) {
      this.muted = Boolean(muted);
    }

    isMuted() {
      return this.muted;
    }

    _ready(key = null, minCooldownMs = 35) {
      if (this.muted || !this.ctx || !this.masterOut) return false;
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      if (key) {
        const now = performance.now();
        const prev = this.cooldowns.get(key) || 0;
        if (now - prev < minCooldownMs) return false;
        this.cooldowns.set(key, now);
      }
      return true;
    }

    _tone(type, freqStart, freqEnd, duration, gainVal, delay = 0) {
      if (!this._ready()) return;
      const t = this.ctx.currentTime + delay;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(Math.max(20, freqStart), t);
      if (freqEnd !== freqStart) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), t + duration);
      }
      gain.gain.setValueAtTime(Math.min(0.45, gainVal), t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + duration);
      osc.connect(gain);
      gain.connect(this.masterOut);
      osc.start(t);
      osc.stop(t + duration + 0.015);
    }

    _noise(filterType, freq, q, duration, gainVal, delay = 0, freqEnd = null) {
      if (!this._ready() || !this.noiseBuffer) return;
      const t = this.ctx.currentTime + delay;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = filterType;
      filter.frequency.setValueAtTime(Math.max(40, freq), t);
      if (freqEnd) {
        filter.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), t + duration);
      }
      filter.Q.value = q;
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(Math.min(0.45, gainVal), t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + duration);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.masterOut);
      src.start(t);
      src.stop(t + duration + 0.015);
    }

    playLightHit() {
      if (!this._ready('light', 40)) return;
      this._tone('triangle', 220, 75, 0.09, 0.24);
      this._noise('bandpass', 1200, 1.5, 0.06, 0.16);
    }

    playHeavyHit() {
      if (!this._ready('heavy', 55)) return;
      this._tone('sawtooth', 165, 42, 0.18, 0.3);
      this._noise('lowpass', 900, 1.0, 0.14, 0.26);
    }

    playBlock() {
      if (!this._ready('block', 45)) return;
      this._tone('square', 320, 140, 0.07, 0.14);
    }

    playDeflect() {
      if (!this._ready('deflect', 80)) return;
      this._tone('sine', 780, 1380, 0.14, 0.22);
      this._tone('triangle', 1040, 1660, 0.1, 0.14, 0.03);
    }

    // 1. Souvik Biswas: eerie low-freq hum + trembling warble; thunderous zap + descending choir
    playHexHum() {
      if (!this._ready('hex', 90)) return;
      this._tone('sawtooth', 145, 108, 0.34, 0.16);
      this._tone('sine', 152, 114, 0.34, 0.16);
      this._tone('triangle', 310, 220, 0.28, 0.1, 0.03);
    }

    playSouvikSuper() {
      if (!this._ready('souvikSuper', 180)) return;
      // Thunderous crackling zap
      this._noise('bandpass', 2400, 2.0, 0.28, 0.32, 0, 620);
      this._tone('sawtooth', 420, 68, 0.32, 0.24);
      // Spooky descending choir-like chord
      this._tone('sine', 523, 392, 0.55, 0.18, 0.08);
      this._tone('triangle', 392, 293, 0.55, 0.16, 0.1);
      this._tone('sine', 261, 196, 0.55, 0.18, 0.12);
    }

    // 2. Atul: metallic "shing" draw + air-cutting whoosh; war-drum thump + wind rush + heavy clang
    playSpearWhoosh() {
      if (!this._ready('spear', 60)) return;
      this._tone('sine', 1450, 2100, 0.09, 0.11); // metallic shing
      this._noise('bandpass', 950, 2.4, 0.15, 0.2, 0.02, 2600);
    }

    playAtulSuper() {
      if (!this._ready('atulSuper', 180)) return;
      this._tone('sine', 110, 42, 0.28, 0.36); // war-drum thump
      this._noise('bandpass', 700, 1.4, 0.4, 0.28, 0.05, 2200); // high-speed wind rush
    }

    playAtulImpact() {
      if (!this._ready('atulImp', 80)) return;
      this._tone('square', 680, 290, 0.2, 0.22);
      this._tone('triangle', 1120, 440, 0.22, 0.2);
    }

    // 3. Arjun: snappy meaty punch with rising combo pitch; 5-hit barrage + uppercut echo + crowd gasp
    playPunch(comboStep = 0) {
      if (!this._ready('punch', 35)) return;
      const mult = 1 + Math.min(comboStep, 4) * 0.09;
      this._tone('triangle', 200 * mult, 68, 0.1, 0.26);
      this._noise('lowpass', 1100 * mult, 1.2, 0.07, 0.2);
    }

    playArjunSuperHit(isFinal) {
      if (!this._ready(isFinal ? 'arjunFinal' : 'arjunBarrage', 35)) return;
      if (isFinal) {
        this._tone('sawtooth', 190, 45, 0.35, 0.34);
        this._tone('triangle', 320, 90, 0.3, 0.22, 0.06); // echo
        this._noise('bandpass', 950, 1.0, 0.45, 0.24, 0.08, 1750); // crowd gasp/roar burst
      } else {
        this._tone('triangle', 240, 82, 0.09, 0.24);
        this._noise('lowpass', 1300, 1.1, 0.06, 0.18);
      }
    }

    // 4. Saptak: hollow wooden bat crack + bounce tap; stadium crack + cheering crowd roar
    playBatCrack(loud = false) {
      if (!this._ready('bat', 55)) return;
      this._tone('triangle', loud ? 560 : 480, 170, 0.09, loud ? 0.34 : 0.26);
      this._noise('highpass', 1800, 1.2, 0.07, loud ? 0.3 : 0.22);
    }

    playBallBounce() {
      if (!this._ready('bounce', 60)) return;
      this._tone('sine', 420, 210, 0.05, 0.14);
    }

    playSaptakSuper() {
      if (!this._ready('saptakSuper', 180)) return;
      this.playBatCrack(true);
      this._noise('bandpass', 650, 1.1, 0.65, 0.24, 0.06, 1850); // rising cheering crowd roar
    }

    // 5. Anshu: leather kick thump + whoosh; cannon boom + rising whistle + explosion + crowd cheer
    playFootballKick() {
      if (!this._ready('kick', 55)) return;
      this._tone('sine', 195, 52, 0.14, 0.32);
      this._noise('bandpass', 800, 1.5, 0.09, 0.15, 0.02, 1600);
    }

    playAnshuSuper() {
      if (!this._ready('anshuSuper', 180)) return;
      this._tone('sine', 120, 38, 0.26, 0.36); // bass cannon boom
      this._tone('sine', 520, 1450, 0.34, 0.14, 0.04); // rising whistle-like flight sound
    }

    playAnshuImpact() {
      if (!this._ready('anshuImp', 90)) return;
      this._tone('sawtooth', 140, 36, 0.3, 0.34);
      this._noise('lowpass', 750, 0.9, 0.26, 0.28);
      this._noise('bandpass', 900, 1.0, 0.45, 0.2, 0.06, 1900); // quick crowd cheer
    }

    // 6. Rakshit: pressurized water hiss; comical bubbly gurgle + stink hiss + booming toilet-flush swirl
    playJetSpray(duration = 0.24, louder = false) {
      if (!this._ready('jet', 65)) return;
      const g = louder ? 0.32 : 0.24;
      this._noise('bandpass', 2900, 1.7, duration, g, 0, 1900);
      this._noise('highpass', 3700, 0.9, duration, g * 0.6);
    }

    playRakshitSuperStink() {
      if (!this._ready('rakshitStink', 150)) return;
      // Comical bubbly gurgle
      this._tone('sine', 240, 420, 0.1, 0.2);
      this._tone('sine', 280, 520, 0.1, 0.2, 0.11);
      this._tone('sine', 220, 460, 0.1, 0.2, 0.22);
      this._noise('bandpass', 1400, 2.2, 0.35, 0.18, 0, 900);
    }

    playFlushWave() {
      if (!this._ready('flush', 180)) return;
      this._noise('lowpass', 1650, 1.4, 0.75, 0.34, 0, 210);
      this._noise('bandpass', 620, 1.8, 0.7, 0.22, 0.05, 320);
      this._tone('sine', 150, 42, 0.6, 0.28);
    }

    playJump() {
      if (!this._ready('jump', 60)) return;
      this._tone('sine', 240, 440, 0.09, 0.1);
    }

    playSuperCue() {
      if (!this._ready('superCue', 150)) return;
      this._tone('triangle', 440, 880, 0.16, 0.22);
      this._tone('sine', 660, 1320, 0.18, 0.18, 0.05);
    }

    playSuperChime(fighterId) {
      switch (fighterId) {
        case 'souvik':
          this.playSouvikSuper();
          break;
        case 'atul':
          this.playAtulSuper();
          break;
        case 'arjun':
          this._tone('square', 330, 660, 0.14, 0.2);
          break;
        case 'saptak':
          this.playSaptakSuper();
          break;
        case 'anshu':
          this.playAnshuSuper();
          break;
        case 'rakshit':
          this.playRakshitSuperStink();
          break;
        default:
          this.playSuperCue();
      }
    }

    playRoundStart() {
      this._tone('triangle', 330, 440, 0.15, 0.18);
    }

    playFight() {
      this._tone('square', 440, 660, 0.18, 0.2);
      this._tone('triangle', 660, 880, 0.22, 0.22, 0.08);
    }

    playKO() {
      this._tone('sawtooth', 260, 65, 0.45, 0.3);
      this._tone('triangle', 520, 130, 0.45, 0.22, 0.05);
    }
  }

  ns.AudioSystem = AudioSystem;
})(window.Room6Brawl = window.Room6Brawl || {});
