import * as THREE from 'three';
import gsap from 'gsap';
import { ROSTER } from './Roster';
import { getFighterPortrait } from './PortraitGen';
import { probeRealPortrait } from './AssetLoader';
import { AudioSystem } from './AudioSystem';
import { Particles3D } from './Particles3D';
import { Arena3D } from './Arena3D';
import { Fighter3D, type GameHooks, type Projectile3D } from './Fighter3D';
import { InputManager } from './InputManager';
import { AIController, type CpuDifficulty } from './AIController';
import { LobbyStub } from './LobbyStub';

type Mode = 'cpu-easy' | 'cpu-normal' | 'cpu-hard' | 'pvp' | 'ladder';
type GfxQuality = 'auto' | 'low' | 'high';

interface FloatingTag {
  el: HTMLDivElement;
  wx: number;
  wy: number;
  life: number;
}

export class Game {
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private arena: Arena3D;
  private particles: Particles3D;
  private audio = new AudioSystem();
  private input: InputManager;
  private lobby = new LobbyStub();

  private mode: Mode = 'cpu-normal';
  private gfxSetting: GfxQuality = 'auto';
  private p1Pick = 0;
  private p2Pick = 1;
  private selectingSlot: 1 | 2 = 1;
  private ladderOpponents: number[] = [];
  private ladderIdx = 0;

  private screen: 'title' | 'select' | 'lobby' | 'match' | 'victory' = 'title';
  private paused = false;

  private p1: Fighter3D | null = null;
  private p2: Fighter3D | null = null;
  private ai: AIController | null = null;
  private projectiles: Projectile3D[] = [];
  private floatingTags: FloatingTag[] = [];
  private p1ComboTimer = 0;
  private p2ComboTimer = 0;

  private round = 1;
  private p1Wins = 0;
  private p2Wins = 0;
  private timer = 60;
  private phase: 'vs' | 'intro' | 'fight' | 'ko' = 'vs';
  private phaseTimer = 0;
  private lastKO = 'K.O.!';

  private hitStopTimer = 0;
  private superCueTimer = 0;
  private fovPunch = 0;
  private shakeOffset = { x: 0, y: 0 };
  private cameraCinematicActive = false;
  private activeTimelines: gsap.core.Timeline[] = [];
  private p1ReadyPulsed = false;
  private p2ReadyPulsed = false;
  private winsByFighter: Record<string, number> = {};
  private lastTime = performance.now();
  private projVec = new THREE.Vector3();

  constructor() {
    const canvas = document.getElementById('three-canvas') as HTMLCanvasElement;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.25;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0b0e19);

    this.camera = new THREE.PerspectiveCamera(48, window.innerWidth / window.innerHeight, 0.1, 60);
    this.camera.position.set(0, 2.3, 8.2);

    this.arena = new Arena3D(this.scene);
    this.particles = new Particles3D(this.scene);
    this.input = new InputManager(this.audio);
    this.winsByFighter = this.loadLeaderboard();

    this.applyGraphics('auto');
    this.buildRosterUI();
    this.renderLeaderboard();
    this.bindUI();

    // Probe public/portraits/<id>.png in background
    Promise.all(ROSTER.map((f) => probeRealPortrait(f.id))).then((results) => {
      if (results.some(Boolean)) {
        this.buildRosterUI();
      }
    });

    window.addEventListener('resize', () => {
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(window.innerWidth, window.innerHeight);
    });

    requestAnimationFrame((t) => this.loop(t));
  }

  private loadLeaderboard(): Record<string, number> {
    try {
      const raw = localStorage.getItem('room6brawl3d_wins');
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  }

  private recordWin(id: string): void {
    this.winsByFighter[id] = (this.winsByFighter[id] || 0) + 1;
    try {
      localStorage.setItem('room6brawl3d_wins', JSON.stringify(this.winsByFighter));
    } catch {}
    this.renderLeaderboard();
  }

  private renderLeaderboard(): void {
    const bar = document.getElementById('leaderboard-bar');
    if (!bar) return;
    const sorted = [...ROSTER].sort((a, b) => (this.winsByFighter[b.id] || 0) - (this.winsByFighter[a.id] || 0));
    const items = sorted
      .map((f) => `<span class="lb-item">${f.shortName}: <strong>${this.winsByFighter[f.id] || 0}W</strong></span>`)
      .join('');
    bar.innerHTML = `<span class="lb-title">🏆 ROOM 6 LEADERBOARD</span><div class="lb-items">${items}</div>`;
  }

  private applyGraphics(q: GfxQuality): void {
    this.gfxSetting = q;
    const isLow = q === 'low' || (q === 'auto' && this.input.isTouchDevice);
    this.renderer.shadowMap.enabled = !isLow;
    this.renderer.setPixelRatio(isLow ? 1.0 : Math.min(window.devicePixelRatio, 2));
    this.arena.setLowGraphics(isLow);
    this.particles.lowGraphics = isLow;
  }

  private buildRosterUI(): void {
    const grid = document.getElementById('roster-grid')!;
    grid.innerHTML = '';
    ROSTER.forEach((f, idx) => {
      const card = document.createElement('div');
      card.className = 'roster-card';
      card.innerHTML = `
        <img class="card-avatar" src="${getFighterPortrait(f)}" alt="${f.name}" style="border-color:${f.cssColor}" />
        <div class="card-info">
          <div class="card-top">
            <span class="card-name" style="color:${f.cssColor}">${f.name}</span>
            <div class="card-badges"></div>
          </div>
          <div class="card-role">${f.weapon}</div>
          <div class="card-desc">Super: ${f.superName} (${f.superDmg})</div>
        </div>
      `;
      card.addEventListener('click', () => {
        this.audio.unlock();
        if (this.mode === 'ladder') {
          this.p1Pick = idx;
          this.selectingSlot = 1;
        } else if (this.selectingSlot === 1) {
          this.p1Pick = idx;
          this.selectingSlot = 2;
        } else {
          this.p2Pick = idx;
          this.selectingSlot = 1;
        }
        this.refreshSelectUI();
      });
      grid.appendChild(card);
    });
    this.refreshSelectUI();
  }

  private refreshSelectUI(): void {
    const p1 = ROSTER[this.p1Pick];
    const p2 = ROSTER[this.p2Pick];

    document.documentElement.style.setProperty('--p1-accent', p1.cssColor);
    document.documentElement.style.setProperty('--p2-accent', p2.cssColor);

    (document.getElementById('slot-p1-img') as HTMLImageElement).src = getFighterPortrait(p1);
    (document.getElementById('slot-p2-img') as HTMLImageElement).src = getFighterPortrait(p2);
    document.getElementById('slot-p1-name')!.textContent = p1.name;
    document.getElementById('slot-p1-moves')!.textContent = `${p1.weapon} • ${p1.superName}`;

    if (this.mode === 'ladder') {
      document.getElementById('slot-p2-tag')!.textContent = 'LADDER';
      document.getElementById('slot-p2-name')!.textContent = '5 Roommates';
      document.getElementById('slot-p2-moves')!.textContent = 'Back-to-back Hostel Gauntlet';
    } else {
      document.getElementById('slot-p2-tag')!.textContent = this.mode === 'pvp' ? 'P2' : 'CPU';
      document.getElementById('slot-p2-name')!.textContent = p2.name;
      document.getElementById('slot-p2-moves')!.textContent = `${p2.weapon} • ${p2.superName}`;
    }

    document.getElementById('slot-p1')!.classList.toggle('active-slot', this.selectingSlot === 1);
    document.getElementById('slot-p2')!.classList.toggle('active-slot', this.selectingSlot === 2);

    document.querySelectorAll<HTMLElement>('[data-switch-mode]').forEach((chip) => {
      const m = chip.dataset.switchMode!;
      const active = m === this.mode || (m === 'cpu-normal' && this.mode.startsWith('cpu-'));
      chip.classList.toggle('active', active);
    });

    const grid = document.getElementById('roster-grid')!;
    Array.from(grid.children).forEach((el, idx) => {
      const isP1 = idx === this.p1Pick;
      const isP2 = this.mode !== 'ladder' && idx === this.p2Pick;
      el.classList.toggle('selected-p1', isP1 && !isP2);
      el.classList.toggle('selected-p2', isP2 && !isP1);
      el.classList.toggle('selected-both', isP1 && isP2);
      const badges = el.querySelector('.card-badges')!;
      badges.innerHTML =
        (isP1 ? '<span class="pick-badge p1-tag">P1</span>' : '') +
        (isP2 ? `<span class="pick-badge p2-tag">${this.mode === 'pvp' ? 'P2' : 'CPU'}</span>` : '');
    });
  }

  private bindUI(): void {
    document.querySelectorAll<HTMLElement>('[data-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.audio.unlock();
        this.mode = btn.dataset.mode as Mode;
        this.selectingSlot = 1;
        this.showScreen('select');
        this.refreshSelectUI();
      });
    });

    document.querySelectorAll<HTMLElement>('[data-switch-mode]').forEach((chip) => {
      chip.addEventListener('click', () => {
        this.mode = chip.dataset.switchMode as Mode;
        this.refreshSelectUI();
      });
    });

    document.getElementById('btn-random-p1')!.addEventListener('click', (e) => {
      e.stopPropagation();
      this.p1Pick = Math.floor(Math.random() * ROSTER.length);
      this.refreshSelectUI();
    });
    document.getElementById('btn-random-p2')!.addEventListener('click', (e) => {
      e.stopPropagation();
      this.p2Pick = Math.floor(Math.random() * ROSTER.length);
      this.refreshSelectUI();
    });

    document.getElementById('slot-p1')!.addEventListener('click', () => { this.selectingSlot = 1; this.refreshSelectUI(); });
    document.getElementById('slot-p2')!.addEventListener('click', () => { this.selectingSlot = 2; this.refreshSelectUI(); });

    document.getElementById('btn-open-lobby')!.addEventListener('click', () => this.showScreen('lobby'));
    document.getElementById('btn-lobby-back')!.addEventListener('click', () => this.showScreen('title'));
    document.getElementById('btn-create-room')!.addEventListener('click', () => {
      document.getElementById('created-room-code')!.textContent = this.lobby.createRoom();
      document.getElementById('created-room-box')!.classList.remove('hidden');
    });
    document.getElementById('btn-join-room')!.addEventListener('click', () => {
      const code = (document.getElementById('input-room-code') as HTMLInputElement).value;
      document.getElementById('lobby-join-feedback')!.textContent = this.lobby.joinRoom(code).message;
    });

    document.getElementById('btn-select-back')!.addEventListener('click', () => this.showScreen('title'));
    document.getElementById('btn-start-match')!.addEventListener('click', () => this.startMatch());

    document.getElementById('btn-pause')!.addEventListener('click', () => this.togglePause());
    document.getElementById('btn-resume')!.addEventListener('click', () => this.togglePause(false));
    document.getElementById('btn-restart')!.addEventListener('click', () => { this.togglePause(false); this.startMatch(); });
    document.getElementById('btn-pause-select')!.addEventListener('click', () => { this.togglePause(false); this.showScreen('select'); });
    document.getElementById('btn-pause-home')!.addEventListener('click', () => { this.togglePause(false); this.showScreen('title'); });

    document.getElementById('btn-ladder-next')!.addEventListener('click', () => {
      this.ladderIdx++;
      this.p2Pick = this.ladderOpponents[this.ladderIdx];
      this.startCurrentMatch();
    });
    document.getElementById('btn-rematch')!.addEventListener('click', () => this.startMatch());
    document.getElementById('btn-victory-select')!.addEventListener('click', () => this.showScreen('select'));
    document.getElementById('btn-victory-home')!.addEventListener('click', () => this.showScreen('title'));

    document.getElementById('btn-dismiss-rotate')?.addEventListener('click', () => {
      document.getElementById('rotate-nudge')!.classList.add('dismissed');
    });

    const toggleMute = () => {
      const next = !this.audio.isMuted();
      this.audio.setMuted(next);
      document.getElementById('btn-mute')!.textContent = next ? '🔇' : '🔊';
      (document.getElementById('toggle-mute') as HTMLInputElement).checked = next;
    };
    document.getElementById('btn-mute')!.addEventListener('click', toggleMute);
    document.getElementById('toggle-mute')!.addEventListener('change', (e) => {
      const val = (e.target as HTMLInputElement).checked;
      this.audio.setMuted(val);
      document.getElementById('btn-mute')!.textContent = val ? '🔇' : '🔊';
    });

    const memeEl = document.getElementById('toggle-meme') as HTMLInputElement;
    memeEl.checked = this.audio.isMemeEnabled();
    memeEl.addEventListener('change', (e) => {
      const val = (e.target as HTMLInputElement).checked;
      this.audio.setMemeEnabled(val);
    });

    document.getElementById('select-gfx')!.addEventListener('change', (e) => {
      this.applyGraphics((e.target as HTMLSelectElement).value as GfxQuality);
    });

    window.addEventListener('keydown', (e) => {
      if (e.code === 'Escape' && this.screen === 'match') this.togglePause();
      else if (e.code === 'KeyM' || e.code === 'KeyN') toggleMute();
    });
  }

  private killAllTweens(): void {
    for (const tl of this.activeTimelines) tl.kill();
    this.activeTimelines = [];
    this.cameraCinematicActive = false;
    this.shakeOffset.x = 0;
    this.shakeOffset.y = 0;
    gsap.killTweensOf([
      '.roster-card',
      '#vs-left',
      '#vs-right',
      '.vs-bolt',
      '#announcement-banner',
      '#super-cue',
      '#p1-combo',
      '#p2-combo',
      '#p1-hp-trail',
      '#p2-hp-trail',
      '.p1-hud .shakti-bar-outer',
      '.p2-hud .shakti-bar-outer',
      '.touch-btn.act-super',
      '.victory-card',
      this.shakeOffset,
      this.camera.position,
      this.camera,
    ]);
  }

  private showScreen(name: typeof this.screen): void {
    this.screen = name;
    document.getElementById('screen-title')!.classList.toggle('hidden', name !== 'title');
    document.getElementById('screen-select')!.classList.toggle('hidden', name !== 'select');
    document.getElementById('screen-lobby')!.classList.toggle('hidden', name !== 'lobby');
    document.getElementById('screen-victory')!.classList.toggle('hidden', name !== 'victory');
    document.getElementById('hud')!.classList.toggle('hidden', name !== 'match');
    this.input.setTouchVisible(name === 'match');

    if (name === 'select') {
      gsap.fromTo(
        '.roster-card',
        { y: 18, opacity: 0 },
        { y: 0, opacity: 1, duration: 0.28, stagger: 0.04, ease: 'power2.out', overwrite: 'auto' }
      );
    } else if (name === 'victory') {
      const tl = gsap.timeline();
      tl.fromTo(
        '.victory-card',
        { scale: 0.82, opacity: 0, y: 20 },
        { scale: 1, opacity: 1, y: 0, duration: 0.35, ease: 'back.out(1.6)', overwrite: 'auto' }
      );
      this.activeTimelines.push(tl);
    }
  }

  private togglePause(force?: boolean): void {
    if (this.screen !== 'match') return;
    this.paused = typeof force === 'boolean' ? force : !this.paused;
    document.getElementById('screen-pause')!.classList.toggle('hidden', !this.paused);
  }

  private startMatch(): void {
    if (this.mode === 'ladder') {
      this.ladderOpponents = ROSTER.map((_, i) => i).filter((i) => i !== this.p1Pick);
      this.ladderIdx = 0;
      this.p2Pick = this.ladderOpponents[0];
    }
    this.startCurrentMatch();
  }

  private startCurrentMatch(): void {
    this.p1Wins = 0;
    this.p2Wins = 0;
    this.round = 1;
    this.paused = false;
    const diff: CpuDifficulty = this.mode === 'cpu-hard' ? 'hard' : this.mode === 'cpu-easy' ? 'easy' : 'normal';
    this.ai = this.mode === 'pvp' ? null : new AIController(diff);

    const ladderPill = document.getElementById('ladder-pill')!;
    ladderPill.classList.toggle('hidden', this.mode !== 'ladder');
    ladderPill.textContent = `LADDER ${this.ladderIdx + 1}/5`;

    const p1Cfg = ROSTER[this.p1Pick];
    const p2Cfg = ROSTER[this.p2Pick];
    this.arena.setRakshitActive(p1Cfg.id === 'rakshit' || p2Cfg.id === 'rakshit');

    document.documentElement.style.setProperty('--p1-accent', p1Cfg.cssColor);
    document.documentElement.style.setProperty('--p2-accent', p2Cfg.cssColor);
    (document.getElementById('p1-avatar') as HTMLImageElement).src = getFighterPortrait(p1Cfg);
    (document.getElementById('p2-avatar') as HTMLImageElement).src = getFighterPortrait(p2Cfg);

    this.showScreen('match');
    this.startRound();
  }

  private startRound(): void {
    this.killAllTweens();
    if (this.p1) this.p1.dispose();
    if (this.p2) this.p2.dispose();
    for (const p of this.projectiles) this.scene.remove(p.mesh);
    this.projectiles = [];
    this.clearFloatingTags();
    this.particles.clear();

    const p1Cfg = ROSTER[this.p1Pick];
    const p2Cfg = ROSTER[this.p2Pick];
    this.p1 = new Fighter3D(this.scene, p1Cfg, 1, -2.6);
    this.p2 = new Fighter3D(this.scene, p2Cfg, 2, 2.6);

    this.timer = 60;
    this.hitStopTimer = 0;
    this.superCueTimer = 0;
    this.p1ComboTimer = 0;
    this.p2ComboTimer = 0;
    document.getElementById('p1-combo')!.classList.add('hidden');
    document.getElementById('p2-combo')!.classList.add('hidden');
    this.arena.setSuperDim(false);

    document.getElementById('p1-name')!.textContent = p1Cfg.name.toUpperCase();
    document.getElementById('p2-name')!.textContent = this.mode === 'pvp' ? p2Cfg.name.toUpperCase() : `OPPONENT / ${p2Cfg.name.toUpperCase()}`;
    document.getElementById('round-label')!.textContent = `ROUND ${this.round} - 60s`;
    this.setNews(`${p1Cfg.name.toUpperCase()} VS ${p2Cfg.name.toUpperCase()} — FIGHT FOR THE TOP BUNK!`);

    if (this.round === 1) {
      this.phase = 'vs';
      this.phaseTimer = 0;
      this.hideBanner();
      (document.getElementById('vs-p1-img') as HTMLImageElement).src = getFighterPortrait(p1Cfg);
      (document.getElementById('vs-p2-img') as HTMLImageElement).src = getFighterPortrait(p2Cfg);
      document.getElementById('vs-p1-name')!.textContent = p1Cfg.name.toUpperCase();
      document.getElementById('vs-p2-name')!.textContent = p2Cfg.name.toUpperCase();
      document.getElementById('vs-left')!.style.borderColor = p1Cfg.cssColor;
      document.getElementById('vs-right')!.style.borderColor = p2Cfg.cssColor;
      document.getElementById('vs-banner')!.classList.remove('hidden');

      const vsTl = gsap.timeline();
      vsTl
        .fromTo('#vs-left', { x: -110, opacity: 0 }, { x: 0, opacity: 1, duration: 0.3, ease: 'power3.out' }, 0)
        .fromTo('#vs-right', { x: 110, opacity: 0 }, { x: 0, opacity: 1, duration: 0.3, ease: 'power3.out' }, 0)
        .fromTo('.vs-bolt', { scale: 2.2, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.35, ease: 'back.out(1.7)' }, 0.08);
      this.activeTimelines.push(vsTl);
    } else {
      this.phase = 'intro';
      this.phaseTimer = 0;
      this.showBanner(`ROUND ${this.round}`, 'GET READY!');
      this.audio.playRoundStartMeme();
    }
    this.syncHUD();
  }

  private showBanner(main: string, sub: string): void {
    document.getElementById('announcement-main')!.textContent = main;
    document.getElementById('announcement-sub')!.textContent = sub;
    const banner = document.getElementById('announcement-banner')!;
    banner.classList.remove('hidden');
    gsap.fromTo(
      banner,
      { scale: 1.9, opacity: 0 },
      { scale: 1, opacity: 1, duration: 0.28, ease: 'back.out(1.7)', overwrite: 'auto' }
    );
  }

  private hideBanner(): void {
    document.getElementById('announcement-banner')!.classList.add('hidden');
  }

  private setNews(text: string): void {
    document.getElementById('ticker-text')!.textContent = `ROOM 6 BREAKING NEWS: ${text}`;
  }

  private spawnFloatingTag(wx: number, wy: number, text: string, color: string): void {
    const layer = document.getElementById('floating-layer')!;
    const el = document.createElement('div');
    el.className = 'float-tag';
    el.textContent = text;
    el.style.color = color;
    layer.appendChild(el);
    this.floatingTags.push({ el, wx, wy, life: 0.75 });
    gsap.fromTo(
      el,
      { scale: 0.35, opacity: 0 },
      { scale: 1, opacity: 1, duration: 0.2, ease: 'back.out(1.7)', overwrite: 'auto' }
    );
  }

  private clearFloatingTags(): void {
    for (const t of this.floatingTags) t.el.remove();
    this.floatingTags = [];
  }

  private updateFloatingTags(dt: number): void {
    for (let i = this.floatingTags.length - 1; i >= 0; i--) {
      const t = this.floatingTags[i];
      t.life -= dt;
      t.wy += dt * 1.1;
      if (t.life <= 0) {
        t.el.remove();
        this.floatingTags.splice(i, 1);
        continue;
      }
      this.projVec.set(t.wx, t.wy, 0.4).project(this.camera);
      const sx = (this.projVec.x * 0.5 + 0.5) * window.innerWidth;
      const sy = (-this.projVec.y * 0.5 + 0.5) * window.innerHeight;
      t.el.style.left = `${sx}px`;
      t.el.style.top = `${sy}px`;
      t.el.style.opacity = String(Math.min(1, t.life / 0.3));
    }
  }

  private showCombo(playerNum: 1 | 2, count: number, moveName: string): void {
    const box = document.getElementById(playerNum === 1 ? 'p1-combo' : 'p2-combo')!;
    document.getElementById(playerNum === 1 ? 'p1-combo-num' : 'p2-combo-num')!.textContent = `${count} HIT!`;
    document.getElementById(playerNum === 1 ? 'p1-combo-move' : 'p2-combo-move')!.textContent = moveName;
    box.classList.remove('hidden');
    gsap.fromTo(
      box,
      { scale: 0.5, opacity: 0 },
      { scale: 1, opacity: 1, duration: 0.22, ease: 'back.out(1.7)', overwrite: 'auto' }
    );
    if (playerNum === 1) this.p1ComboTimer = 1.5;
    else this.p2ComboTimer = 1.5;
  }

  private createHooks(): GameHooks {
    return {
      audio: this.audio,
      particles: this.particles,
      spawnProjectile: (p) => this.projectiles.push(p),
      triggerHitStop: (d) => {
        this.hitStopTimer = Math.max(this.hitStopTimer, d);
        if (d >= 0.04 && this.gfxSetting !== 'low') {
          this.fovPunch = Math.max(this.fovPunch, d >= 0.07 ? 5.5 : 3.0);
        }
      },
      triggerShake: (m, d) => {
        if (this.gfxSetting === 'low') return;
        gsap.killTweensOf(this.shakeOffset);
        const tl = gsap.timeline();
        const steps = Math.max(3, Math.floor(d / 0.035));
        for (let i = 0; i < steps; i++) {
          tl.to(this.shakeOffset, {
            x: (Math.random() - 0.5) * m * 2,
            y: (Math.random() - 0.5) * m * 2,
            duration: 0.035,
            ease: 'none',
          });
        }
        tl.to(this.shakeOffset, { x: 0, y: 0, duration: 0.04 });
        this.activeTimelines.push(tl);
      },
      triggerSuperCue: (f) => {
        this.superCueTimer = 0.25;
        document.getElementById('super-cue-fighter')!.textContent = f.cfg.name.toUpperCase();
        document.getElementById('super-cue-title')!.textContent = `${f.cfg.superName.toUpperCase()}!`;
        const cueEl = document.getElementById('super-cue')!;
        cueEl.classList.remove('hidden');

        // GSAP SHAKTI cinematic timeline: banner slide + camera zoom + FOV punch + ease back
        const tl = gsap.timeline({
          onComplete: () => {
            this.cameraCinematicActive = false;
          },
        });
        tl.fromTo(
          cueEl,
          { xPercent: -25, opacity: 0 },
          { xPercent: 0, opacity: 1, duration: 0.22, ease: 'power3.out', overwrite: 'auto' },
          0
        );

        if (this.gfxSetting !== 'low') {
          this.cameraCinematicActive = true;
          tl.to(
            this.camera.position,
            { x: f.x * 0.72, y: 1.75, z: 5.1, duration: 0.24, ease: 'power2.out' },
            0
          )
            .to(
              this.camera,
              {
                fov: 41,
                duration: 0.24,
                ease: 'power2.out',
                onUpdate: () => this.camera.updateProjectionMatrix(),
              },
              0
            )
            .to(
              this.camera,
              {
                fov: 48,
                duration: 0.4,
                ease: 'power2.inOut',
                onUpdate: () => this.camera.updateProjectionMatrix(),
              },
              0.42
            );
        }
        this.activeTimelines.push(tl);
      },
      setArenaDim: (dim, hex) => this.arena.setSuperDim(dim, hex),
      onNews: (txt) => this.setNews(txt),
      onFloatingTag: (x, y, txt, col) => this.spawnFloatingTag(x, y, txt, col),
      onCombo: (p, c, m) => this.showCombo(p, c, m),
      onKO: (winner, loser) => this.handleKO(winner, loser),
    };
  }

  private handleKO(winner: Fighter3D, loser: Fighter3D): void {
    if (this.phase !== 'fight') return;
    loser.state = 'ko';
    this.phase = 'ko';
    this.phaseTimer = 0;
    if (winner === this.p1) this.p1Wins++;
    else this.p2Wins++;
    this.lastKO = winner.cfg.koBanner;
    this.showBanner(winner.cfg.koBanner, `${winner.cfg.shortName} WINS THE ROUND!`);
    this.audio.playKOMeme();
    this.setNews(`${winner.cfg.name.toUpperCase()} NE BOLA: KHATAM, TATA, BYE-BYE! (${winner.cfg.koBanner})`);
    this.syncHUD();
  }

  private syncHUD(): void {
    if (!this.p1 || !this.p2) return;
    document.getElementById('p1-hp-fill')!.style.width = `${this.p1.hp}%`;
    gsap.to('#p1-hp-trail', { width: `${this.p1.hp}%`, duration: 0.45, ease: 'power2.out', overwrite: 'auto' });
    document.getElementById('p1-hp-text')!.textContent = `${Math.ceil(this.p1.hp)}%`;

    document.getElementById('p2-hp-fill')!.style.width = `${this.p2.hp}%`;
    gsap.to('#p2-hp-trail', { width: `${this.p2.hp}%`, duration: 0.45, ease: 'power2.out', overwrite: 'auto' });
    document.getElementById('p2-hp-text')!.textContent = `${Math.ceil(this.p2.hp)}%`;

    const s1 = Math.floor(this.p1.superMeter);
    const s2 = Math.floor(this.p2.superMeter);
    const f1 = document.getElementById('p1-super-fill')!;
    const f2 = document.getElementById('p2-super-fill')!;
    f1.style.width = `${s1}%`;
    f2.style.width = `${s2}%`;
    f1.classList.toggle('ready', s1 >= 100);
    f2.classList.toggle('ready', s2 >= 100);
    document.getElementById('p1-super-label')!.textContent = `${s1}%`;
    document.getElementById('p2-super-label')!.textContent = `${s2}%`;

    document.querySelector('.touch-btn.act-super')?.classList.toggle('super-ready-cyan', s1 >= 100);

    if (s1 >= 100 && !this.p1ReadyPulsed) {
      this.p1ReadyPulsed = true;
      gsap.fromTo('.p1-hud .shakti-bar-outer, .touch-btn.act-super', { scale: 1 }, { scale: 1.09, duration: 0.2, yoyo: true, repeat: 3, overwrite: 'auto' });
    } else if (s1 < 100) {
      this.p1ReadyPulsed = false;
    }

    if (s2 >= 100 && !this.p2ReadyPulsed) {
      this.p2ReadyPulsed = true;
      gsap.fromTo('.p2-hud .shakti-bar-outer', { scale: 1 }, { scale: 1.09, duration: 0.2, yoyo: true, repeat: 3, overwrite: 'auto' });
    } else if (s2 < 100) {
      this.p2ReadyPulsed = false;
    }

    const timerBox = document.getElementById('match-timer')!;
    const secs = Math.ceil(this.timer);
    const secStr = `${String(secs).padStart(2, '0')}s`;
    document.getElementById('round-label')!.textContent = `ROUND ${this.round} - ${secStr}`;
    timerBox.textContent = secStr;
    timerBox.classList.toggle('low-time', secs <= 10 && this.phase === 'fight');

    const p1Pips = document.getElementById('p1-pips')!.children;
    const p2Pips = document.getElementById('p2-pips')!.children;
    for (let i = 0; i < 2; i++) {
      p1Pips[i].classList.toggle('won', i < this.p1Wins);
      p2Pips[i].classList.toggle('won', i < this.p2Wins);
    }
  }

  private updateCamera(dt: number): void {
    if (!this.p1 || !this.p2) {
      this.camera.position.lerp(new THREE.Vector3(0, 2.3, 8.2), dt * 3);
      this.camera.lookAt(0, 1.3, 0);
      return;
    }
    const midX = (this.p1.x + this.p2.x) / 2;
    const dist = Math.abs(this.p1.x - this.p2.x);
    const isSuper = this.p1.state === 'super' || this.p2.state === 'super';

    if (!this.cameraCinematicActive) {
      const targetZ = isSuper ? 5.4 : Math.min(9.4, Math.max(6.2, 5.2 + dist * 0.55));
      const targetY = isSuper ? 1.8 : 2.2;
      const superAngleOffset = isSuper ? (this.p1.state === 'super' ? -0.9 : 0.9) : 0;

      this.camera.position.x += (midX * 0.65 + superAngleOffset - this.camera.position.x) * Math.min(1, dt * 6);
      this.camera.position.y += (targetY - this.camera.position.y) * Math.min(1, dt * 6);
      this.camera.position.z += (targetZ - this.camera.position.z) * Math.min(1, dt * 6);

      // Subtle FOV punch on Heavy hits
      if (this.fovPunch > 0.05) {
        this.fovPunch *= Math.pow(0.02, dt);
      } else {
        this.fovPunch = 0;
      }
      const targetFov = 48 - this.fovPunch;
      if (Math.abs(this.camera.fov - targetFov) > 0.05) {
        this.camera.fov += (targetFov - this.camera.fov) * Math.min(1, dt * 16);
        this.camera.updateProjectionMatrix();
      }
    }

    this.camera.position.x += this.shakeOffset.x;
    this.camera.position.y += this.shakeOffset.y;
    this.camera.lookAt(midX * 0.7, 1.25, 0.2);
    if (isSuper && this.gfxSetting !== 'low') {
      this.camera.rotation.z = this.p1.state === 'super' ? -0.04 : 0.04;
    }
  }

  private loop(now: number): void {
    const rawDt = (now - this.lastTime) / 1000;
    this.lastTime = now;
    const dt = Math.min(Math.max(rawDt, 0), 0.05);

    this.arena.update(dt);
    this.particles.update(dt);
    this.updateFloatingTags(dt);

    if (this.p1ComboTimer > 0) {
      this.p1ComboTimer -= dt;
      if (this.p1ComboTimer <= 0) document.getElementById('p1-combo')!.classList.add('hidden');
    }
    if (this.p2ComboTimer > 0) {
      this.p2ComboTimer -= dt;
      if (this.p2ComboTimer <= 0) document.getElementById('p2-combo')!.classList.add('hidden');
    }

    if (this.screen === 'match' && !this.paused && this.p1 && this.p2) {
      if (this.superCueTimer > 0) {
        this.superCueTimer -= dt;
        if (this.superCueTimer <= 0) document.getElementById('super-cue')!.classList.add('hidden');
      } else if (this.hitStopTimer > 0) {
        this.hitStopTimer -= dt;
      } else {
        const simDt = this.phase === 'ko' ? dt * 0.28 : dt;
        if (this.phase === 'vs') {
          this.phaseTimer += dt;
          if (this.phaseTimer >= 1.0) {
            document.getElementById('vs-banner')!.classList.add('hidden');
            this.phase = 'intro';
            this.phaseTimer = 0;
            this.showBanner(`ROUND ${this.round}`, 'GET READY!');
            this.audio.playRoundStartMeme();
          }
        } else if (this.phase === 'intro') {
          this.phaseTimer += dt;
          if (this.phaseTimer >= 1.0 && document.getElementById('announcement-main')!.textContent !== 'FIGHT!') {
            this.showBanner('FIGHT!', '');
            this.audio.playFight();
          } else if (this.phaseTimer >= 1.7) {
            this.phase = 'fight';
            this.phaseTimer = 0;
            this.hideBanner();
          }
        } else if (this.phase === 'ko') {
          this.phaseTimer += dt;
          const hooks = this.createHooks();
          const empty = this.input.pollP2();
          this.p1.update(simDt, empty, this.p2, hooks);
          this.p2.update(simDt, empty, this.p1, hooks);
          if (this.phaseTimer >= 2.1) {
            if (this.p1Wins >= 2 || this.p2Wins >= 2) {
              const p1Won = this.p1Wins >= 2;
              const winner = p1Won ? this.p1 : this.p2;
              this.recordWin(winner.id);
              const isLadder = this.mode === 'ladder';
              const ladderDone = isLadder && p1Won && this.ladderIdx >= this.ladderOpponents.length - 1;
              const ladderNext = isLadder && p1Won && this.ladderIdx < this.ladderOpponents.length - 1;

              document.getElementById('victory-trophy')!.classList.toggle('hidden', !ladderDone);
              document.getElementById('btn-ladder-next')!.classList.toggle('hidden', !ladderNext);
              document.getElementById('victory-ko-tag')!.textContent = this.lastKO;
              (document.getElementById('victory-avatar') as HTMLImageElement).src = getFighterPortrait(winner.cfg);
              document.getElementById('victory-headline')!.textContent = ladderDone
                ? `${winner.cfg.name.toUpperCase()} IS CHAMPION!`
                : `${winner.cfg.name.toUpperCase()} WINS!`;
              document.getElementById('victory-banter')!.textContent = `"${winner.cfg.quote}"`;
              document.getElementById('victory-score')!.textContent = isLadder
                ? `Ladder Match ${this.ladderIdx + 1}/5 • ${this.p1Wins} – ${this.p2Wins}`
                : `Final Score: ${this.p1Wins} – ${this.p2Wins}`;
              this.showScreen('victory');
            } else {
              this.round++;
              this.startRound();
            }
          }
        } else {
          this.timer = Math.max(0, this.timer - dt);
          if (this.timer <= 0) {
            this.handleKO(this.p1.hp >= this.p2.hp ? this.p1 : this.p2, this.p1.hp >= this.p2.hp ? this.p2 : this.p1);
          } else {
            const hooks = this.createHooks();
            const p1In = this.input.pollP1(this.mode === 'pvp');
            const p2In = this.ai ? this.ai.update(dt, this.p2, this.p1, this.projectiles) : this.input.pollP2();
            this.p1.update(dt, p1In, this.p2, hooks);
            this.p2.update(dt, p2In, this.p1, hooks);

            const dx = this.p2.x - this.p1.x;
            if (Math.abs(dx) < 0.75 && Math.abs(this.p2.y - this.p1.y) < 1.2) {
              const push = (0.75 - Math.abs(dx)) / 2;
              const sign = dx >= 0 ? 1 : -1;
              this.p1.x -= sign * push;
              this.p2.x += sign * push;
            }

            for (let i = this.projectiles.length - 1; i >= 0; i--) {
              const p = this.projectiles[i];
              p.mesh.position.x += p.vx * dt;
              p.vy -= p.gravity * dt;
              p.mesh.position.y += p.vy * dt;
              if (p.bounces && p.mesh.position.y <= p.radius) {
                p.mesh.position.y = p.radius;
                p.vy = Math.abs(p.vy) * 0.72;
              }
              if (Math.abs(p.mesh.position.x) > 8.5 || p.mesh.position.y < -0.5) {
                this.scene.remove(p.mesh);
                this.projectiles.splice(i, 1);
                continue;
              }
              const target = p.owner === this.p1 ? this.p2 : this.p1;
              if (Math.abs(p.mesh.position.x - target.x) < 0.55 + p.radius && Math.abs(p.mesh.position.y - (target.y + 1.0)) < 0.95) {
                if (!p.isSuper && target.id === 'saptak' && target.state === 'block' && target.blockStartTimer <= 0.35) {
                  p.vx = -p.vx * 1.15;
                  p.owner = target;
                  this.audio.playDeflect();
                  this.audio.playBigHitMeme();
                  this.spawnFloatingTag(target.x, target.y + 1.9, 'DEFLECT!', '#4ade80');
                  this.setNews('SAPTAK NE BOLA: WAH KYA SHOT HAI — DEFLECT!');
                  continue;
                }
                if (p.isSuper) p.owner.applySuperDmg(target, hooks, p.dmg, Math.sign(p.vx) * p.knockback);
                else p.owner.applyHit(target, hooks, p.dmg, Math.sign(p.vx) * p.knockback, 0.25, p.isHeavy, false);
                this.scene.remove(p.mesh);
                this.projectiles.splice(i, 1);
              }
            }
            this.syncHUD();
          }
        }
      }
    }

    this.updateCamera(dt);
    this.renderer.render(this.scene, this.camera);
    requestAnimationFrame((t) => this.loop(t));
  }
}
