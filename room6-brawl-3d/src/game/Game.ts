import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import gsap from 'gsap';
import { ROSTER } from './Roster';
import { getFighterPortrait } from './PortraitGen';
import { preloadAllFighters, probeRealPortrait } from './AssetLoader';
import { AudioSystem } from './AudioSystem';
import { Particles3D } from './Particles3D';
import { PhysicsWorld } from './PhysicsWorld';
import { Arena3D, type ArenaId } from './Arena3D';
import { Fighter3D, MAX_HP, type GameHooks, type Projectile3D } from './Fighter3D';
import { InputManager } from './InputManager';
import { AIController, type CpuDifficulty } from './AIController';
import { OnlineManager, type NetPacket, type RemoteInputPacket } from './OnlineManager';

type Mode = 'cpu-easy' | 'cpu-normal' | 'cpu-hard' | 'pvp' | 'ladder' | 'practice' | 'online';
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
  private physics: PhysicsWorld;
  private audio = new AudioSystem();
  private input: InputManager;
  private online = new OnlineManager();
  private p1Ready = false;
  private p2Ready = false;
  private remoteInput: RemoteInputPacket = { left: false, right: false, jump: false, crouch: false, light: false, heavy: false, grab: false, super: false };
  private prevRemoteInput: RemoteInputPacket = { left: false, right: false, jump: false, crouch: false, light: false, heavy: false, grab: false, super: false };
  private lastSentInputStr = '';
  private netSendTimer = 0;
  private p1Rematch = false;
  private p2Rematch = false;
  private pendingUrlRoom = '';
  private remoteProjMeshes = new Map<number, THREE.Mesh>();

  private mode: Mode = 'cpu-normal';
  private gfxSetting: GfxQuality = 'auto';
  private autoLowTriggered = false;
  private fpsSamples = 0;
  private fpsAccumDt = 0;
  private tabHidden = false;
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
  private timer = 75;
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
  private practiceAutoSuper = true;
  private practiceHealTimer = 0;
  private winsByFighter: Record<string, number> = {};
  private lastTime = performance.now();
  private projVec = new THREE.Vector3();
  private idleCamPos = new THREE.Vector3(0, 2.3, 8.2);
  private cachedHooks!: GameHooks;
  private hudRefs: {
    p1HpFill: HTMLElement | null;
    p2HpFill: HTMLElement | null;
    p1SuperFill: HTMLElement | null;
    p2SuperFill: HTMLElement | null;
    p1Sub: HTMLElement | null;
    p2Sub: HTMLElement | null;
    touchSuper: Element | null;
    timerBox: HTMLElement | null;
    roundLabel: HTMLElement | null;
    p1Pips: HTMLElement | null;
    p2Pips: HTMLElement | null;
  } | null = null;
  private lastHud = {
    p1HpPct: -1,
    p2HpPct: -1,
    p1HpText: -1,
    p2HpText: -1,
    s1: -1,
    s2: -1,
    secs: -1,
    round: -1,
    p1Wins: -1,
    p2Wins: -1,
    phase: '',
    isPractice: false,
  };

  constructor() {
    const canvas = document.getElementById('three-canvas') as HTMLCanvasElement;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.85;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0b0e19);

    // Subtle 360° room bounce IBL (keeps dark outfits & skin tones crisp without muddying colors!)
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environment = roomEnv;
    this.scene.environmentIntensity = 0.30;
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(48, window.innerWidth / window.innerHeight, 0.1, 180);
    this.camera.position.set(0, 2.3, 8.2);

    this.arena = new Arena3D(this.scene);
    this.particles = new Particles3D(this.scene);
    this.physics = new PhysicsWorld(this.scene);
    this.physics.init();
    this.input = new InputManager(this.audio);
    this.cachedHooks = this.createHooks();
    this.hudRefs = {
      p1HpFill: document.getElementById('p1-hp-fill'),
      p2HpFill: document.getElementById('p2-hp-fill'),
      p1SuperFill: document.getElementById('p1-super-fill'),
      p2SuperFill: document.getElementById('p2-super-fill'),
      p1Sub: document.getElementById('p1-subtitle'),
      p2Sub: document.getElementById('p2-subtitle'),
      touchSuper: document.querySelector('.touch-btn.act-super'),
      timerBox: document.getElementById('match-timer'),
      roundLabel: document.getElementById('round-label'),
      p1Pips: document.getElementById('p1-pips'),
      p2Pips: document.getElementById('p2-pips'),
    };
    this.winsByFighter = this.loadLeaderboard();

    this.applyGraphics('auto');
    this.buildRosterUI();
    this.renderLeaderboard();
    this.bindUI();
    this.bindStartupAndLegal();
    this.bindOnline();

    // Probe public/portraits/<id>.png in background
    Promise.all(ROSTER.map((f) => probeRealPortrait(f.id))).then((results) => {
      if (results.some(Boolean)) {
        this.buildRosterUI();
      }
    });

    // Run splash boot preload (1.2–1.8s minimum + real GLB caching)
    void this.runBootSequence();

    const syncViewport = () => {
      const vw = window.visualViewport?.width ?? window.innerWidth;
      const vh = window.visualViewport?.height ?? window.innerHeight;
      this.camera.aspect = vw / Math.max(1, vh);
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(vw, vh, false);
    };
    window.addEventListener('resize', syncViewport);
    window.addEventListener('orientationchange', () => window.setTimeout(syncViewport, 120));
    window.visualViewport?.addEventListener('resize', syncViewport);
    document.addEventListener('visibilitychange', () => {
      this.tabHidden = document.hidden;
      if (!this.tabHidden) this.lastTime = performance.now();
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

  private bindOnline(): void {
    const fb = document.getElementById('lobby-join-feedback')!;
    const retryBtn = document.getElementById('btn-retry-room');
    const pingBadge = document.getElementById('online-ping-badge');
    const updateShareUi = (code: string) => {
      document.getElementById('created-room-code')!.textContent = code;
      const wa = document.getElementById('btn-whatsapp-share') as HTMLAnchorElement | null;
      if (wa) wa.href = this.online.getWhatsAppUrl(code);
    };

    this.online.onCodeChanged = (code) => updateShareUi(code);
    this.online.onPing = (ms) => {
      if (!pingBadge) return;
      pingBadge.textContent = `${ms} ms`;
      pingBadge.style.color = ms < 90 ? '#4ade80' : ms < 180 ? '#facc15' : '#f87171';
    };
    this.online.onStatus = (msg, isErr) => {
      fb.textContent = msg;
      fb.classList.toggle('err', Boolean(isErr));
      if (retryBtn) retryBtn.classList.toggle('hidden', !isErr || !this.online.lastJoinCode);
    };
    this.online.onConnected = (role) => {
      this.mode = 'online';
      this.p1Ready = false;
      this.p2Ready = false;
      this.p1Rematch = false;
      this.p2Rematch = false;
      if (retryBtn) retryBtn.classList.add('hidden');
      if (pingBadge) pingBadge.classList.remove('hidden');
      this.showScreen('select');
      this.refreshSelectUI();
      const myPick = role === 'host' ? this.p1Pick : this.p2Pick;
      this.online.send({
        kind: 'SELECT_SYNC',
        pickIdx: myPick,
        ready: false,
        arenaId: role === 'host' ? this.arena.getArena() : undefined,
        lighting: role === 'host' ? this.arena.getLightingPreset() : undefined,
      });
    };
    this.online.onDisconnected = () => {
      if (pingBadge) pingBadge.classList.add('hidden');
      if (this.screen === 'match' || this.screen === 'select') {
        this.paused = true;
        this.showBanner('OPPONENT DISCONNECTED', 'Returning to main menu...');
        setTimeout(() => {
          this.paused = false;
          this.online.destroy();
          this.hideBanner();
          this.showScreen('title');
        }, 1800);
      }
    };
    this.online.onPacket = (pkt) => this.handleNetPacket(pkt);
  }

  private handleNetPacket(pkt: NetPacket): void {
    if (pkt.kind === 'SELECT_SYNC') {
      if (pkt.arenaId && pkt.arenaId !== this.arena.getArena()) {
        void this.selectArena(pkt.arenaId, false);
      }
      if (pkt.lighting && pkt.lighting !== this.arena.getLightingPreset()) {
        this.arena.setLightingPreset(pkt.lighting);
        const lightSel = document.getElementById('select-lighting') as HTMLSelectElement | null;
        if (lightSel) lightSel.value = pkt.lighting;
      }
      if (this.online.role === 'host') {
        this.p2Pick = pkt.pickIdx;
        this.p2Ready = pkt.ready;
      } else {
        this.p1Pick = pkt.pickIdx;
        this.p1Ready = pkt.ready;
      }
      this.refreshSelectUI();
      if (this.p1Ready && this.p2Ready && this.screen === 'select') {
        this.startMatch();
      }
    } else if (pkt.kind === 'INPUT' && this.online.role === 'host') {
      this.remoteInput = pkt.input;
    } else if (pkt.kind === 'STATE' && this.online.role === 'guest' && this.p1 && this.p2) {
      this.p1.applyRemoteSnapshot(pkt.p1, 0.066);
      this.p2.applyRemoteSnapshot(pkt.p2, 0.066);
      if (pkt.p1.state !== 'super' && pkt.p2.state !== 'super') {
        this.p1.clearFreeze();
        this.p2.clearFreeze();
        this.arena.setSuperDim(false);
      }
      this.timer = pkt.timer;
      this.round = pkt.round;
      this.phase = pkt.phase;
      this.p1Wins = pkt.p1Wins;
      this.p2Wins = pkt.p2Wins;
      this.syncRemoteProjectiles(pkt.projectiles);
      this.syncHUD();
    } else if (pkt.kind === 'EVENT') {
      const ev = pkt.payload || {};
      if (pkt.event === 'REMATCH_REQ') {
        if (this.online.role === 'host') this.p2Rematch = true;
        else this.p1Rematch = true;
        const rematchBtn = document.getElementById('btn-rematch');
        if (rematchBtn) {
          rematchBtn.textContent = (this.online.role === 'host' ? this.p1Rematch : this.p2Rematch)
            ? 'STARTING...'
            : 'OPPONENT WANTS REMATCH!';
        }
        if (this.p1Rematch && this.p2Rematch && this.online.role === 'host') {
          this.p1Rematch = false;
          this.p2Rematch = false;
          this.online.send({ kind: 'EVENT', event: 'REMATCH' });
          this.startMatch();
        }
        return;
      }
      if (pkt.event === 'REMATCH') {
        this.p1Rematch = false;
        this.p2Rematch = false;
        const rematchBtn = document.getElementById('btn-rematch');
        if (rematchBtn) rematchBtn.textContent = 'Rematch';
        this.startMatch();
        return;
      }
      if (this.online.role !== 'guest') return;
      if (pkt.event === 'HIT' && ev.x !== undefined && ev.y !== undefined && ev.text) {
        this.spawnFloatingTag(ev.x, ev.y, ev.text, ev.color || '#fde047');
        if (ev.playerNum && ev.combo && ev.combo >= 2 && ev.moveName) {
          this.showCombo(ev.playerNum, ev.combo, ev.moveName);
        }
      } else if (pkt.event === 'SHAKTI' && ev.playerNum && this.p1 && this.p2) {
        const f = ev.playerNum === 1 ? this.p1 : this.p2;
        this.playSuperCueFX(f);
      } else if (pkt.event === 'SUPER_START' && ev.playerNum && this.p1 && this.p2) {
        const attacker = ev.playerNum === 1 ? this.p1 : this.p2;
        const defender = ev.playerNum === 1 ? this.p2 : this.p1;
        defender.freezeForSuper(ev.freezeDuration || 1.0);
        this.arena.setSuperDim(true);
        this.audio.playSuperCue(attacker.id);
        this.playSuperCueFX(attacker);
      } else if (pkt.event === 'KO' && this.p1 && this.p2) {
        const winner = ev.winnerNum === 1 ? this.p1 : this.p2;
        this.showBanner(winner.cfg.koBanner, `${winner.cfg.shortName} WINS THE ROUND!`);
        setTimeout(() => {
          if (this.p1Wins >= 2 || this.p2Wins >= 2) this.showVictoryScreen();
        }, 1800);
      } else if (pkt.event === 'ROUND_START') {
        this.round = ev.round || this.round;
        this.startRound();
      }
    }
  }

  private syncRemoteProjectiles(snaps: { type: string; x: number; y: number; radius: number; color: number }[]): void {
    for (const [idx, mesh] of this.remoteProjMeshes.entries()) {
      if (idx >= snaps.length) {
        this.scene.remove(mesh);
        this.remoteProjMeshes.delete(idx);
      }
    }
    snaps.forEach((s, idx) => {
      let mesh = this.remoteProjMeshes.get(idx);
      if (!mesh) {
        const geo = s.type === 'jet_spray' ? new THREE.BoxGeometry(1.1, 0.2, 0.2) : new THREE.SphereGeometry(s.radius, 10, 10);
        mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: s.color }));
        this.scene.add(mesh);
        this.remoteProjMeshes.set(idx, mesh);
      }
      mesh.position.set(s.x, s.y, 0.4);
    });
  }

  private buildGuestInput(): ReturnType<InputManager['pollP2']> {
    const r = this.remoteInput;
    const p = this.prevRemoteInput;
    const comboGrab = r.light && r.heavy && (!p.light || !p.heavy);
    const res = {
      ...r,
      justJump: r.jump && !p.jump,
      justGrab: (r.grab && !p.grab) || comboGrab,
      justLight: !comboGrab && r.light && !p.light,
      justHeavy: !comboGrab && r.heavy && !p.heavy,
      justSuper: r.super && !p.super,
    };
    this.prevRemoteInput = { ...r };
    return res;
  }

  private showVictoryScreen(): void {
    if (!this.p1 || !this.p2) return;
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
  }

  private isLowEndDevice(): boolean {
    const cores = navigator.hardwareConcurrency ?? 8;
    const mem = (navigator as unknown as { deviceMemory?: number }).deviceMemory ?? 8;
    return this.input.isTouchDevice || cores <= 4 || mem <= 4;
  }

  private applyGraphics(q: GfxQuality): void {
    this.gfxSetting = q;
    if (q !== 'auto') this.autoLowTriggered = false;
    const isLow = q === 'low' || (q === 'auto' && (this.isLowEndDevice() || this.autoLowTriggered));
    this.renderer.shadowMap.enabled = !isLow;
    const targetDpr = isLow
      ? 1.0
      : q === 'high'
      ? Math.min(window.devicePixelRatio, 2)
      : Math.min(window.devicePixelRatio, 1.75);
    this.renderer.setPixelRatio(targetDpr);
    this.arena.setLowGraphics(isLow);
    this.particles.lowGraphics = isLow;
    this.physics.setLowGraphics(isLow);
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
        if (this.mode === 'online') {
          if (this.online.role === 'host') {
            this.p1Pick = idx;
            this.online.send({ kind: 'SELECT_SYNC', pickIdx: this.p1Pick, ready: this.p1Ready });
          } else if (this.online.role === 'guest') {
            this.p2Pick = idx;
            this.online.send({ kind: 'SELECT_SYNC', pickIdx: this.p2Pick, ready: this.p2Ready });
          }
        } else if (this.mode === 'ladder') {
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
      document.getElementById('slot-p2-tag')!.textContent = this.mode === 'pvp' || this.mode === 'online' ? 'P2' : 'CPU';
      document.getElementById('slot-p2-name')!.textContent = p2.name;
      document.getElementById('slot-p2-moves')!.textContent = `${p2.weapon} • ${p2.superName}`;
    }

    const isOnline = this.mode === 'online';
    document.getElementById('p1-ready-pill')!.classList.toggle('hidden', !(isOnline && this.p1Ready));
    document.getElementById('p2-ready-pill')!.classList.toggle('hidden', !(isOnline && this.p2Ready));
    const startBtn = document.getElementById('btn-start-match')!;
    if (isOnline) {
      const myReady = this.online.role === 'host' ? this.p1Ready : this.p2Ready;
      startBtn.textContent = myReady ? 'READY! ✓' : 'READY →';
    } else {
      startBtn.textContent = 'FIGHT! →';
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
    document.getElementById('btn-lobby-back')!.addEventListener('click', () => {
      this.online.destroy();
      document.getElementById('created-room-box')!.classList.add('hidden');
      this.showScreen('title');
    });
    document.getElementById('btn-create-room')!.addEventListener('click', () => {
      const code = this.online.createRoom();
      document.getElementById('created-room-code')!.textContent = code;
      const wa = document.getElementById('btn-whatsapp-share') as HTMLAnchorElement | null;
      if (wa) wa.href = this.online.getWhatsAppUrl(code);
      document.getElementById('created-room-box')!.classList.remove('hidden');
    });
    document.getElementById('btn-cancel-room')?.addEventListener('click', () => {
      this.online.destroy();
      document.getElementById('created-room-box')!.classList.add('hidden');
      document.getElementById('lobby-join-feedback')!.textContent = 'Ready to host or join.';
      document.getElementById('lobby-join-feedback')!.classList.remove('err');
    });
    document.getElementById('btn-copy-code')!.addEventListener('click', () => {
      const code = document.getElementById('created-room-code')!.textContent || '';
      navigator.clipboard?.writeText(code).catch(() => {});
      const btn = document.getElementById('btn-copy-code')!;
      btn.textContent = 'COPIED!';
      setTimeout(() => (btn.textContent = 'COPY CODE'), 1200);
    });
    document.getElementById('btn-copy-link')?.addEventListener('click', () => {
      const code = document.getElementById('created-room-code')!.textContent || '';
      navigator.clipboard?.writeText(this.online.getInviteUrl(code)).catch(() => {});
      const btn = document.getElementById('btn-copy-link')!;
      btn.textContent = 'LINK COPIED!';
      setTimeout(() => (btn.textContent = 'COPY INVITE LINK'), 1400);
    });
    const roomInput = document.getElementById('input-room-code') as HTMLInputElement;
    roomInput.addEventListener('input', () => {
      roomInput.value = roomInput.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
    });
    document.getElementById('btn-join-room')!.addEventListener('click', () => {
      this.online.joinRoom(roomInput.value);
    });
    document.getElementById('btn-retry-room')?.addEventListener('click', () => {
      const code = roomInput.value || this.online.lastJoinCode;
      if (code) this.online.joinRoom(code);
    });

    document.getElementById('btn-select-back')!.addEventListener('click', () => {
      if (this.mode === 'online') this.online.destroy();
      this.showScreen('title');
    });
    document.getElementById('btn-start-match')!.addEventListener('click', () => {
      if (this.mode === 'online') {
        if (this.online.role === 'host') {
          this.p1Ready = !this.p1Ready;
          this.online.send({ kind: 'SELECT_SYNC', pickIdx: this.p1Pick, ready: this.p1Ready });
        } else if (this.online.role === 'guest') {
          this.p2Ready = !this.p2Ready;
          this.online.send({ kind: 'SELECT_SYNC', pickIdx: this.p2Pick, ready: this.p2Ready });
        }
        this.refreshSelectUI();
        if (this.p1Ready && this.p2Ready) this.startMatch();
        return;
      }
      this.startMatch();
    });

    document.getElementById('btn-pause')!.addEventListener('click', () => this.togglePause());
    document.getElementById('btn-resume')!.addEventListener('click', () => this.togglePause(false));
    document.getElementById('btn-restart')!.addEventListener('click', () => { this.togglePause(false); this.startMatch(); });
    document.getElementById('btn-pause-select')!.addEventListener('click', () => { this.togglePause(false); this.showScreen('select'); });
    document.getElementById('btn-pause-home')!.addEventListener('click', () => {
      this.togglePause(false);
      if (this.mode === 'online') this.online.destroy();
      this.showScreen('title');
    });

    document.getElementById('btn-ladder-next')!.addEventListener('click', () => {
      this.ladderIdx++;
      this.p2Pick = this.ladderOpponents[this.ladderIdx];
      this.startCurrentMatch();
    });
    document.getElementById('btn-rematch')!.addEventListener('click', () => {
      if (this.mode === 'online') {
        if (this.online.role === 'host') this.p1Rematch = true;
        else this.p2Rematch = true;
        this.online.send({ kind: 'EVENT', event: 'REMATCH_REQ' });
        const rematchBtn = document.getElementById('btn-rematch')!;
        if (this.p1Rematch && this.p2Rematch) {
          this.p1Rematch = false;
          this.p2Rematch = false;
          if (this.online.role === 'host') this.online.send({ kind: 'EVENT', event: 'REMATCH' });
          rematchBtn.textContent = 'Rematch';
          this.startMatch();
        } else {
          rematchBtn.textContent = 'Waiting for opponent...';
        }
        return;
      }
      this.startMatch();
    });
    document.getElementById('btn-victory-select')!.addEventListener('click', () => {
      this.p1Ready = false;
      this.p2Ready = false;
      this.showScreen('select');
      this.refreshSelectUI();
    });
    document.getElementById('btn-victory-home')!.addEventListener('click', () => {
      if (this.mode === 'online') this.online.destroy();
      this.showScreen('title');
    });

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

    const practiceSuperEl = document.getElementById('toggle-practice-super') as HTMLInputElement | null;
    if (practiceSuperEl) {
      practiceSuperEl.checked = this.practiceAutoSuper;
      practiceSuperEl.addEventListener('change', (e) => {
        this.practiceAutoSuper = (e.target as HTMLInputElement).checked;
      });
    }

    document.getElementById('select-gfx')!.addEventListener('change', (e) => {
      this.applyGraphics((e.target as HTMLSelectElement).value as GfxQuality);
    });

    const arenaSel = document.getElementById('select-arena') as HTMLSelectElement | null;
    try {
      const savedArena = localStorage.getItem('room6brawl_arena');
      if (savedArena === 'geonosis' || savedArena === 'hell') {
        if (arenaSel) arenaSel.value = savedArena;
        if (savedArena === 'geonosis') void this.selectArena('geonosis', false);
      }
    } catch {}
    arenaSel?.addEventListener('change', (e) => {
      const a: ArenaId = (e.target as HTMLSelectElement).value === 'geonosis' ? 'geonosis' : 'hell';
      void this.selectArena(a, true);
    });
    document.querySelectorAll<HTMLElement>('[data-arena]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const a: ArenaId = btn.dataset.arena === 'geonosis' ? 'geonosis' : 'hell';
        void this.selectArena(a, true);
      });
    });

    const lightSel = document.getElementById('select-lighting') as HTMLSelectElement | null;
    if (lightSel) {
      try {
        const saved = localStorage.getItem('room6brawl_lighting');
        if (saved === 'night' || saved === 'daylight') {
          lightSel.value = saved;
          this.arena.setLightingPreset(saved);
        }
      } catch {}
      lightSel.addEventListener('change', (e) => {
        const preset = (e.target as HTMLSelectElement).value === 'night' ? 'night' : 'daylight';
        this.arena.setLightingPreset(preset);
        if (this.mode === 'online' && this.online.role === 'host') {
          this.online.send({
            kind: 'SELECT_SYNC',
            pickIdx: this.p1Pick,
            ready: this.p1Ready,
            arenaId: this.arena.getArena(),
            lighting: preset,
          });
        }
        try {
          localStorage.setItem('room6brawl_lighting', preset);
        } catch {}
      });
    }

    window.addEventListener('keydown', (e) => {
      const legalModal = document.getElementById('modal-legal');
      const discModal = document.getElementById('modal-disclaimer');
      if (e.code === 'Escape') {
        if (legalModal && !legalModal.classList.contains('hidden')) {
          legalModal.classList.add('hidden');
          return;
        }
        if (this.screen === 'match') this.togglePause();
      } else if ((e.code === 'Enter' || e.code === 'Space') && discModal && !discModal.classList.contains('hidden') && (!legalModal || legalModal.classList.contains('hidden'))) {
        e.preventDefault();
        (document.getElementById('btn-disclaimer-accept') as HTMLButtonElement | null)?.click();
      } else if (e.code === 'KeyM' || e.code === 'KeyN') {
        toggleMute();
      }
    });
  }

  private async selectArena(id: ArenaId, syncNet: boolean): Promise<void> {
    const statusEl = document.getElementById('arena-load-status');
    const arenaSel = document.getElementById('select-arena') as HTMLSelectElement | null;
    const startBtn = document.getElementById('btn-start-match') as HTMLButtonElement | null;
    if (startBtn && id === 'geonosis') startBtn.disabled = true;

    await this.arena.setArena(id, (msg) => {
      if (statusEl) {
        statusEl.textContent = msg;
        statusEl.classList.toggle('hidden', !msg);
      }
    });

    if (startBtn) startBtn.disabled = false;
    const actual = this.arena.getArena();
    if (arenaSel) arenaSel.value = actual;
    document.querySelectorAll<HTMLElement>('[data-arena]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.arena === actual);
    });
    try {
      localStorage.setItem('room6brawl_arena', actual);
    } catch {}
    if (syncNet && this.mode === 'online' && this.online.role === 'host') {
      this.online.send({ kind: 'SELECT_SYNC', pickIdx: this.p1Pick, ready: this.p1Ready, arenaId: actual });
    }
  }

  private bindStartupAndLegal(): void {
    const discModal = document.getElementById('modal-disclaimer');
    const legalModal = document.getElementById('modal-legal');
    const muteStartEl = document.getElementById('disc-mute-start') as HTMLInputElement | null;

    const openLegal = (sec?: string) => {
      if (!legalModal) return;
      legalModal.style.zIndex = '100';
      legalModal.classList.remove('hidden');
      gsap.fromTo('.legal-card', { y: 14, opacity: 0 }, { y: 0, opacity: 1, duration: 0.25, ease: 'power2.out', overwrite: 'auto' });
      if (sec) {
        const target = document.getElementById(`legal-sec-${sec}`);
        target?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    };

    const okBtn = document.getElementById('btn-disclaimer-accept') as HTMLButtonElement | null;
    const acceptDisclaimer = () => {
      if (!discModal || discModal.classList.contains('hidden')) return;
      if (okBtn?.disabled) return;
      if (muteStartEl?.checked) {
        this.audio.setMuted(true);
        const muteCb = document.getElementById('toggle-mute') as HTMLInputElement | null;
        if (muteCb) muteCb.checked = true;
        const muteBtn = document.getElementById('btn-mute');
        if (muteBtn) muteBtn.textContent = '🔇';
      } else {
        this.audio.unlock();
      }
      try {
        localStorage.setItem('room6brawl_accepted_v1', 'true');
      } catch {}
      gsap.to('.disclaimer-card', {
        y: -10,
        opacity: 0,
        duration: 0.3,
        ease: 'power2.in',
        onComplete: () => {
          discModal.classList.add('hidden');
          gsap.set('.disclaimer-card', { clearProps: 'transform,opacity' });
          if (this.pendingUrlRoom) {
            const roomInput = document.getElementById('input-room-code') as HTMLInputElement | null;
            if (roomInput) roomInput.value = this.pendingUrlRoom;
            this.showScreen('lobby');
            this.online.joinRoom(this.pendingUrlRoom);
            this.pendingUrlRoom = '';
          } else {
            this.showScreen('title');
            gsap.fromTo('.title-card', { y: 14, opacity: 0 }, { y: 0, opacity: 1, duration: 0.28, ease: 'power2.out', overwrite: 'auto' });
          }
        },
      });
    };

    okBtn?.addEventListener('click', acceptDisclaimer);
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && legalModal && !legalModal.classList.contains('hidden')) {
        legalModal.classList.add('hidden');
        return;
      }
      if (
        (e.key === 'Enter' || e.key === ' ') &&
        discModal &&
        !discModal.classList.contains('hidden') &&
        (!legalModal || legalModal.classList.contains('hidden')) &&
        !okBtn?.disabled
      ) {
        e.preventDefault();
        acceptDisclaimer();
      }
    });

    document.getElementById('btn-disclaimer-legal')?.addEventListener('click', () => openLegal('privacy'));
    document.getElementById('btn-legal-close')?.addEventListener('click', () => legalModal?.classList.add('hidden'));
    legalModal?.addEventListener('click', (e) => {
      if (e.target === legalModal) legalModal.classList.add('hidden');
    });
    document.querySelectorAll<HTMLElement>('[data-open-legal]').forEach((btn) => {
      btn.addEventListener('click', () => openLegal(btn.dataset.openLegal));
    });
  }

  private async runBootSequence(): Promise<void> {
    const bootEl = document.getElementById('screen-boot');
    const fillEl = document.getElementById('boot-progress-fill');
    const statusEl = document.getElementById('boot-status');
    const startedAt = performance.now();

    await Promise.all([
      this.arena.whenReady(),
      preloadAllFighters((pct, label) => {
        if (fillEl) fillEl.style.width = `${Math.min(96, pct)}%`;
        if (statusEl) statusEl.textContent = label;
      }),
    ]);
    if (fillEl) fillEl.style.width = '100%';
    if (statusEl) statusEl.textContent = 'Hell Arena Ready!';

    const elapsed = performance.now() - startedAt;
    const minSplashMs = 1250;
    if (elapsed < minSplashMs) {
      await new Promise((r) => setTimeout(r, minSplashMs - elapsed));
    }

    if (bootEl) {
      gsap.to(bootEl, {
        opacity: 0,
        duration: 0.32,
        ease: 'power2.out',
        onComplete: () => bootEl.classList.add('hidden'),
      });
    }

    // Check for ?room=XXXX invite link to auto-open lobby & connect after accepting notice!
    const urlRoom = new URLSearchParams(window.location.search).get('room')?.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (urlRoom && /^[A-Z0-9]{4}$/.test(urlRoom)) {
      this.pendingUrlRoom = urlRoom;
    }

    // Always show the Entertainment Disclaimer gate on every page load so players must click OK first
    const okBtn = document.getElementById('btn-disclaimer-accept') as HTMLButtonElement | null;
    if (okBtn) {
      okBtn.disabled = true;
      okBtn.style.opacity = '0.5';
      okBtn.style.cursor = 'not-allowed';
      window.setTimeout(() => {
        okBtn.disabled = false;
        okBtn.style.opacity = '1';
        okBtn.style.cursor = 'pointer';
      }, 1200);
    }
    document.getElementById('modal-disclaimer')?.classList.remove('hidden');
    gsap.fromTo('.disclaimer-card', { scale: 0.94, opacity: 0, y: 14 }, { scale: 1, opacity: 1, y: 0, duration: 0.3, ease: 'back.out(1.4)', overwrite: 'auto' });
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
      '.p1-hud .super-thin-outer',
      '.p2-hud .super-thin-outer',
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
    this.ai = this.mode === 'pvp' || this.mode === 'practice' || this.mode === 'online' ? null : new AIController(diff);

    const ladderPill = document.getElementById('ladder-pill')!;
    ladderPill.classList.toggle('hidden', this.mode !== 'ladder');
    ladderPill.textContent = `LADDER ${this.ladderIdx + 1}/5`;

    const p1Cfg = ROSTER[this.p1Pick];
    const p2Cfg = ROSTER[this.p2Pick];
    this.arena.setRakshitActive(p1Cfg.id === 'rakshit' || p2Cfg.id === 'rakshit');

    document.documentElement.style.setProperty('--p1-accent', p1Cfg.cssColor);
    document.documentElement.style.setProperty('--p2-accent', p2Cfg.cssColor);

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
    this.physics.setFighterMass(1, this.p1.meta.weight);
    this.physics.setFighterMass(2, this.p2.meta.weight);
    this.p1.setIntroMode(true);
    this.p2.setIntroMode(true);

    this.timer = 75;
    this.lastHud.p1HpPct = -1;
    this.lastHud.p2HpPct = -1;
    this.lastHud.s1 = -1;
    this.lastHud.s2 = -1;
    this.lastHud.secs = -1;
    this.lastHud.round = -1;
    this.lastHud.p1Wins = -1;
    this.lastHud.p2Wins = -1;
    this.hitStopTimer = 0;
    this.superCueTimer = 0;
    this.p1ComboTimer = 0;
    this.p2ComboTimer = 0;
    this.practiceHealTimer = 0;
    document.getElementById('p1-combo')!.classList.add('hidden');
    document.getElementById('p2-combo')!.classList.add('hidden');
    this.arena.setSuperDim(false);

    if (this.mode === 'practice' && this.practiceAutoSuper) {
      this.p1.superMeter = 100;
      this.p2.superMeter = 100;
    }

    document.getElementById('p1-name')!.textContent = p1Cfg.shortName;
    document.getElementById('p2-name')!.textContent = p2Cfg.shortName;
    const p2Badge = document.getElementById('p2-badge');
    if (p2Badge) p2Badge.textContent = this.mode === 'pvp' || this.mode === 'online' ? 'P2' : this.mode === 'practice' ? 'DUMMY' : 'BOT';
    document.getElementById('round-label')!.textContent = this.mode === 'practice' ? 'PRACTICE' : `ROUND ${this.round}`;
    const arenaTitle = this.arena.getArena() === 'geonosis' ? 'GEONOSIS ARENA' : 'HELL ARENA';
    this.setNews(`${p1Cfg.name.toUpperCase()} VS ${p2Cfg.name.toUpperCase()} — LIVE AT ${arenaTitle}!`);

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
      const vsLines = [
        'For Entertainment Purposes Only — Leave the Beef in the Arena.',
        'Fictional Hostel Parody • No Real Roommates Were Harmed.',
        'Friendly Arcade Brawler • All Moves & Powers Are Pure Comedy.',
      ];
      const vsLineEl = document.getElementById('vs-disclaimer-line');
      if (vsLineEl) vsLineEl.textContent = vsLines[Math.floor(Math.random() * vsLines.length)];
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
    const el = document.getElementById('ticker-text');
    if (el) el.textContent = `ROOM 6 BREAKING NEWS: ${text}`;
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
      physics: this.physics,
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
        this.playSuperCueFX(f);
      },
      onSuperStart: (attacker, freezeDur) => {
        if (this.mode === 'online' && this.online.role === 'host') {
          this.online.send({
            kind: 'EVENT',
            event: 'SUPER_START',
            payload: { playerNum: attacker.playerNum, attackerId: attacker.id, freezeDuration: freezeDur },
          });
        }
      },
      setArenaDim: (dim, hex) => this.arena.setSuperDim(dim, hex),
      onNews: (txt) => this.setNews(txt),
      onFloatingTag: (x, y, txt, col) => {
        this.spawnFloatingTag(x, y, txt, col);
        if (this.mode === 'online' && this.online.role === 'host') {
          this.online.send({ kind: 'EVENT', event: 'HIT', payload: { x, y, text: txt, color: col } });
        }
      },
      onCombo: (p, c, m) => {
        this.showCombo(p, c, m);
        if (this.mode === 'online' && this.online.role === 'host') {
          this.online.send({ kind: 'EVENT', event: 'HIT', payload: { playerNum: p, combo: c, moveName: m, text: '' } });
        }
      },
      onImpactFlash: (color, isSuper) => {
        if (this.gfxSetting === 'low') return;
        const flashEl = document.getElementById('impact-flash');
        if (!flashEl) return;
        flashEl.style.background = `radial-gradient(circle at 50% 50%, rgba(255,255,255,${isSuper ? 0.72 : 0.42}) 0%, ${color}44 45%, rgba(0,0,0,0) 78%)`;
        gsap.fromTo(
          flashEl,
          { opacity: isSuper ? 0.95 : 0.65 },
          { opacity: 0, duration: isSuper ? 0.28 : 0.16, ease: 'power2.out', overwrite: 'auto' }
        );
      },
      onKO: (winner, loser) => this.handleKO(winner, loser),
    };
  }

  private playSuperCueFX(f: Fighter3D): void {
    this.superCueTimer = 0.28;
    document.getElementById('super-cue-fighter')!.textContent = f.cfg.name.toUpperCase();
    document.getElementById('super-cue-title')!.textContent = `${f.meta.superMove.title}!`;
    const cueEl = document.getElementById('super-cue')!;
    cueEl.classList.remove('hidden');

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
      tl.to(this.camera.position, { x: f.x * 0.72, y: 1.75, z: 5.1, duration: 0.24, ease: 'power2.out' }, 0)
        .to(
          this.camera,
          { fov: 41, duration: 0.24, ease: 'power2.out', onUpdate: () => this.camera.updateProjectionMatrix() },
          0
        )
        .to(
          this.camera,
          { fov: 48, duration: 0.4, ease: 'power2.inOut', onUpdate: () => this.camera.updateProjectionMatrix() },
          0.42
        );
    }
    this.activeTimelines.push(tl);
  }

  private handleKO(winner: Fighter3D, loser: Fighter3D): void {
    if (this.mode === 'practice') {
      loser.clearFreeze();
      loser.hp = MAX_HP;
      loser.state = 'idle';
      return;
    }
    if (this.phase !== 'fight') return;
    loser.clearFreeze();
    winner.invincible = false;
    loser.state = 'ko';
    this.phase = 'ko';
    this.phaseTimer = 0;
    if (winner === this.p1) this.p1Wins++;
    else this.p2Wins++;
    this.lastKO = winner.cfg.koBanner;
    winner.setVictoryPose();
    this.showBanner(winner.cfg.koBanner, `${winner.cfg.shortName} WINS THE ROUND!`);
    this.audio.playKOMeme();
    if (this.mode === 'online' && this.online.role === 'host') {
      this.online.send({ kind: 'EVENT', event: 'KO', payload: { winnerNum: winner.playerNum } });
    }
    this.setNews(`${winner.cfg.name.toUpperCase()} NE BOLA: KHATAM, TATA, BYE-BYE! (${winner.cfg.koBanner})`);
    this.syncHUD();
  }

  private syncHUD(): void {
    if (!this.p1 || !this.p2 || !this.hudRefs) return;
    const h = this.hudRefs;
    const p1HpPct = Math.max(0, Math.min(100, (this.p1.hp / this.p1.maxHp) * 100));
    const p2HpPct = Math.max(0, Math.min(100, (this.p2.hp / this.p2.maxHp) * 100));
    const p1HpInt = Math.ceil(this.p1.hp);
    const p2HpInt = Math.ceil(this.p2.hp);

    if (p1HpPct !== this.lastHud.p1HpPct) {
      this.lastHud.p1HpPct = p1HpPct;
      if (h.p1HpFill) h.p1HpFill.style.width = `${p1HpPct}%`;
      gsap.to('#p1-hp-trail', { width: `${p1HpPct}%`, duration: 0.42, ease: 'power2.out', overwrite: 'auto' });
    }
    if (p2HpPct !== this.lastHud.p2HpPct) {
      this.lastHud.p2HpPct = p2HpPct;
      if (h.p2HpFill) h.p2HpFill.style.width = `${p2HpPct}%`;
      gsap.to('#p2-hp-trail', { width: `${p2HpPct}%`, duration: 0.42, ease: 'power2.out', overwrite: 'auto' });
    }

    const s1 = Math.floor(this.p1.superMeter);
    const s2 = Math.floor(this.p2.superMeter);
    if (s1 !== this.lastHud.s1) {
      this.lastHud.s1 = s1;
      if (h.p1SuperFill) {
        h.p1SuperFill.style.width = `${s1}%`;
        h.p1SuperFill.classList.toggle('ready', s1 >= 100);
      }
      h.touchSuper?.classList.toggle('super-ready-cyan', s1 >= 100);
      if (s1 >= 100 && !this.p1ReadyPulsed) {
        this.p1ReadyPulsed = true;
        gsap.fromTo('.p1-hud .super-thin-outer, .touch-btn.act-super', { scale: 1 }, { scale: 1.09, duration: 0.2, yoyo: true, repeat: 3, overwrite: 'auto' });
      } else if (s1 < 100) {
        this.p1ReadyPulsed = false;
      }
    }
    if (s2 !== this.lastHud.s2) {
      this.lastHud.s2 = s2;
      if (h.p2SuperFill) {
        h.p2SuperFill.style.width = `${s2}%`;
        h.p2SuperFill.classList.toggle('ready', s2 >= 100);
      }
      if (s2 >= 100 && !this.p2ReadyPulsed) {
        this.p2ReadyPulsed = true;
        gsap.fromTo('.p2-hud .super-thin-outer', { scale: 1 }, { scale: 1.09, duration: 0.2, yoyo: true, repeat: 3, overwrite: 'auto' });
      } else if (s2 < 100) {
        this.p2ReadyPulsed = false;
      }
    }

    if (p1HpInt !== this.lastHud.p1HpText || s1 === this.lastHud.s1) {
      if (h.p1Sub && p1HpInt !== this.lastHud.p1HpText) {
        this.lastHud.p1HpText = p1HpInt;
        h.p1Sub.textContent = `${p1HpInt}/${this.p1.maxHp} HP • ${s1 >= 100 ? 'SUPER READY' : `SUPER ${s1}%`}`;
      } else if (h.p1Sub) {
        const expected = `${p1HpInt}/${this.p1.maxHp} HP • ${s1 >= 100 ? 'SUPER READY' : `SUPER ${s1}%`}`;
        if (h.p1Sub.textContent !== expected) h.p1Sub.textContent = expected;
      }
    }
    if (p2HpInt !== this.lastHud.p2HpText || s2 === this.lastHud.s2) {
      if (h.p2Sub) {
        const expected = `${p2HpInt}/${this.p2.maxHp} HP • ${s2 >= 100 ? 'SUPER READY' : `SUPER ${s2}%`}`;
        if (h.p2Sub.textContent !== expected) {
          this.lastHud.p2HpText = p2HpInt;
          h.p2Sub.textContent = expected;
        }
      }
    }

    const isPractice = this.mode === 'practice';
    const secs = Math.ceil(this.timer);
    if (
      isPractice !== this.lastHud.isPractice ||
      secs !== this.lastHud.secs ||
      this.round !== this.lastHud.round ||
      this.phase !== this.lastHud.phase
    ) {
      this.lastHud.isPractice = isPractice;
      this.lastHud.secs = secs;
      this.lastHud.round = this.round;
      this.lastHud.phase = this.phase;
      if (h.timerBox && h.roundLabel) {
        if (isPractice) {
          h.timerBox.textContent = '∞';
          h.timerBox.classList.add('infinite');
          h.timerBox.classList.remove('low-time');
          h.roundLabel.textContent = 'PRACTICE';
        } else {
          h.timerBox.textContent = String(secs).padStart(2, '0');
          h.timerBox.classList.remove('infinite');
          h.timerBox.classList.toggle('low-time', secs <= 10 && this.phase === 'fight');
          h.roundLabel.textContent = `ROUND ${this.round}`;
        }
      }
    }

    if (this.p1Wins !== this.lastHud.p1Wins || this.p2Wins !== this.lastHud.p2Wins) {
      this.lastHud.p1Wins = this.p1Wins;
      this.lastHud.p2Wins = this.p2Wins;
      if (h.p1Pips && h.p2Pips) {
        for (let i = 0; i < 2; i++) {
          h.p1Pips.children[i]?.classList.toggle('won', i < this.p1Wins);
          h.p2Pips.children[i]?.classList.toggle('won', i < this.p2Wins);
        }
      }
    }
  }

  private updateCamera(dt: number): void {
    if (!this.p1 || !this.p2) {
      this.camera.position.lerp(this.idleCamPos, dt * 3);
      this.camera.lookAt(0, 1.3, 0);
      return;
    }
    const midX = (this.p1.x + this.p2.x) / 2;
    const dist = Math.abs(this.p1.x - this.p2.x);
    const isSuper = this.p1.state === 'super' || this.p2.state === 'super';

    if (!this.cameraCinematicActive) {
      const isKO = this.phase === 'ko';
      const targetZ = isSuper
        ? 5.4
        : isKO
        ? Math.min(11.5, Math.max(9.6, 7.6 + dist * 0.72))
        : Math.min(9.6, Math.max(6.4, 5.4 + dist * 0.58));
      const targetY = isSuper ? 1.8 : isKO ? 2.45 : 2.2;
      const superAngleOffset = isSuper ? (this.p1.state === 'super' ? -0.9 : 0.9) : 0;
      const targetCamX = isKO ? midX : midX * 0.65 + superAngleOffset;

      this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, targetCamX, isKO ? 4.5 : 6, dt);
      this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, targetY, 6, dt);
      this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, targetZ, isKO ? 4.5 : 6, dt);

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
    const lookX = this.phase === 'intro' ? this.camera.position.x : this.phase === 'ko' ? midX : midX * 0.7;
    this.camera.lookAt(lookX, 1.25, 0.2);
    if (isSuper && this.gfxSetting !== 'low') {
      this.camera.rotation.z = this.p1.state === 'super' ? -0.04 : 0.04;
    }
  }

  private loop(now: number): void {
    if (this.tabHidden) {
      this.lastTime = now;
      requestAnimationFrame((t) => this.loop(t));
      return;
    }
    const rawDt = (now - this.lastTime) / 1000;
    this.lastTime = now;
    const dt = Math.min(Math.max(rawDt, 0), 0.05);

    // Adaptive FPS scaler in AUTO mode: drops to low-graphics if sustained FPS dips below 38 fps
    if (this.gfxSetting === 'auto' && !this.autoLowTriggered && this.screen === 'match' && !this.paused && rawDt > 0 && rawDt < 0.25) {
      this.fpsSamples++;
      this.fpsAccumDt += rawDt;
      if (this.fpsSamples >= 90) {
        const avgFps = this.fpsSamples / this.fpsAccumDt;
        this.fpsSamples = 0;
        this.fpsAccumDt = 0;
        if (avgFps < 38) {
          this.autoLowTriggered = true;
          this.applyGraphics('auto');
        }
      }
    }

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
          this.p1.updateIntro(dt, this.cachedHooks);
          this.p2.updateIntro(dt, this.cachedHooks);
          if (this.phaseTimer >= 1.0) {
            document.getElementById('vs-banner')!.classList.add('hidden');
            this.phase = 'intro';
            this.phaseTimer = 0;
            this.showBanner(`ROUND ${this.round}`, this.p1.meta.introLabel.toUpperCase());
            this.audio.playRoundStartMeme();
            // 2.5s GSAP pre-match camera pan: P1 pose -> P2 pose -> main side camera!
            if (this.gfxSetting !== 'low') {
              this.cameraCinematicActive = true;
              const panTl = gsap.timeline({
                onComplete: () => {
                  this.cameraCinematicActive = false;
                },
              });
              panTl
                .to(this.camera.position, { x: this.p1.x * 0.85, y: 1.55, z: 4.3, duration: 0.72, ease: 'power2.inOut' }, 0)
                .to(this.camera.position, { x: this.p2.x * 0.85, y: 1.55, z: 4.3, duration: 0.78, ease: 'power2.inOut' }, 1.02)
                .to(this.camera.position, { x: 0, y: 2.2, z: 8.2, duration: 0.62, ease: 'power2.out' }, 1.92);
              this.activeTimelines.push(panTl);
            }
          }
        } else if (this.phase === 'intro') {
          this.phaseTimer += dt;
          this.p1.updateIntro(dt, this.cachedHooks);
          this.p2.updateIntro(dt, this.cachedHooks);
          if (this.phaseTimer >= 1.02 && this.phaseTimer < 1.92 && document.getElementById('announcement-sub')!.textContent !== this.p2.meta.introLabel.toUpperCase()) {
            this.showBanner(this.p2.cfg.shortName, this.p2.meta.introLabel.toUpperCase());
          } else if (this.phaseTimer >= 1.95 && document.getElementById('announcement-main')!.textContent !== 'FIGHT!') {
            this.showBanner('FIGHT!', '');
            this.audio.playFight();
          } else if (this.phaseTimer >= 2.55) {
            this.p1.setIntroMode(false);
            this.p2.setIntroMode(false);
            this.cameraCinematicActive = false;
            this.phase = 'fight';
            this.phaseTimer = 0;
            this.hideBanner();
          }
        } else if (this.phase === 'ko') {
          this.phaseTimer += dt;
          const hooks = this.cachedHooks;
          const empty = this.input.pollP2();
          this.p1.update(simDt, empty, this.p2, hooks);
          this.p2.update(simDt, empty, this.p1, hooks);
          if (this.phaseTimer >= 2.1) {
            if (this.p1Wins >= 2 || this.p2Wins >= 2) {
              this.showVictoryScreen();
            } else {
              this.round++;
              if (this.mode === 'online' && this.online.role === 'host') {
                this.online.send({ kind: 'EVENT', event: 'ROUND_START', payload: { round: this.round } });
              }
              this.startRound();
            }
          }
        } else {
          const superActive = this.p1.state === 'super' || this.p2.state === 'super';
          if (this.mode !== 'practice' && !superActive) {
            this.timer = Math.max(0, this.timer - dt);
          } else if (this.mode === 'practice') {
            // Practice mode: auto-refill HP after 1.8s of no hits, optional 100% Super
            if (this.p2.hp < MAX_HP || this.p1.hp < MAX_HP) {
              if (this.p2.state === 'hitstun' || this.p1.state === 'hitstun') {
                this.practiceHealTimer = 0;
              } else {
                this.practiceHealTimer += dt;
                if (this.practiceHealTimer >= 1.8) {
                  this.p1.hp = MAX_HP;
                  this.p2.hp = MAX_HP;
                  this.p2.state = 'idle';
                }
              }
            }
            if (this.practiceAutoSuper && this.p1.canAct && this.p1.superMeter < 100) {
              this.p1.superMeter = 100;
            }
          }
          if (this.mode !== 'practice' && this.timer <= 0) {
            this.handleKO(this.p1.hp >= this.p2.hp ? this.p1 : this.p2, this.p1.hp >= this.p2.hp ? this.p2 : this.p1);
          } else if (this.mode === 'online' && this.online.role === 'guest') {
            // Guest (P2) sends compact input packets on change or at ~25Hz heartbeat
            const gIn = this.input.pollP1(false);
            const pkt: RemoteInputPacket = {
              left: gIn.left,
              right: gIn.right,
              jump: gIn.jump,
              crouch: gIn.crouch,
              light: gIn.light,
              heavy: gIn.heavy,
              grab: gIn.grab,
              super: gIn.super,
            };
            const str = JSON.stringify(pkt);
            this.netSendTimer += dt;
            if (str !== this.lastSentInputStr || this.netSendTimer >= 0.04) {
              this.lastSentInputStr = str;
              this.netSendTimer = 0;
              this.online.send({ kind: 'INPUT', input: pkt });
            }
          } else {
            const hooks = this.cachedHooks;
            const p1In = this.input.pollP1(this.mode === 'pvp');
            const p2In =
              this.mode === 'online'
                ? this.buildGuestInput()
                : this.mode === 'practice'
                ? this.input.pollP2()
                : this.ai
                ? this.ai.update(dt, this.p2, this.p1, this.projectiles)
                : this.input.pollP2();
            this.p1.update(dt, p1In, this.p2, hooks);
            this.p2.update(dt, p2In, this.p1, hooks);

            // Custom physics: solid mass-weighted fighter pushbox collision + tumbling 3D debris
            this.physics.resolvePairCollision(this.p1, this.p2, 0.92);
            this.physics.step(dt);

            for (let i = this.projectiles.length - 1; i >= 0; i--) {
              const p = this.projectiles[i];
              p.mesh.position.x += p.vx * dt;
              p.vy -= p.gravity * dt;
              p.mesh.position.y += p.vy * dt;
              // Natural aerodynamic drag on football shots
              if (p.type === 'anshu_football') {
                p.vx *= Math.pow(0.92, dt);
              }
              if (p.spin) {
                // Physics-matched rolling spin (omega = v / r) so balls rotate naturally with speed!
                const omega = Math.abs(p.vx) / Math.max(0.12, p.radius);
                p.mesh.rotation.z -= Math.sign(p.vx || 1) * omega * dt * 0.55;
                p.mesh.rotation.x += dt * (p.isSuper ? 6.5 : 3.2);
              }
              if (p.bounces && p.mesh.position.y <= p.radius) {
                p.mesh.position.y = p.radius;
                p.vy = Math.abs(p.vy) * 0.68;
                p.vx *= 0.94; // Realistic turf friction on each bounce
                p.mesh.scale.set(1.18, 0.82, 1.18); // Subtle bounce squash!
                this.particles.burst(p.mesh.position.x, 0.08, 0.4, 0xd6d3d1, 5, 2.4);
              } else if (p.bounces && (Math.abs(p.mesh.scale.x - 1) > 0.01)) {
                p.mesh.scale.x = THREE.MathUtils.damp(p.mesh.scale.x, 1, 18, dt);
                p.mesh.scale.y = THREE.MathUtils.damp(p.mesh.scale.y, 1, 18, dt);
                p.mesh.scale.z = THREE.MathUtils.damp(p.mesh.scale.z, 1, 18, dt);
              }
              if (this.gfxSetting !== 'low' && Math.random() < (p.isSuper ? 0.85 : 0.45)) {
                this.particles.spawnStreaks(
                  p.mesh.position.x,
                  p.mesh.position.y,
                  0.4,
                  p.color,
                  -Math.sign(p.vx || 1),
                  p.isSuper ? 2 : 1,
                  p.isSuper ? 4.2 : 2.5
                );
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
                  this.particles.spawnBlockEffect(p.mesh.position.x, p.mesh.position.y, 0.4, Math.sign(p.vx));
                  this.spawnFloatingTag(target.x, target.y + 1.9, 'DEFLECT!', '#4ade80');
                  this.setNews('SAPTAK NE BOLA: WAH KYA SHOT HAI — DEFLECT!');
                  continue;
                }
                if (p.isSuper) p.owner.applySuperDmg(target, hooks, p.dmg, Math.sign(p.vx) * p.knockback);
                else p.owner.applyHit(target, hooks, p.dmg, Math.sign(p.vx) * p.knockback, 0.28, p.isHeavy, false, p.isHeavy ? 2.6 : 0, Boolean(p.wallBounce), false, p.slipperyDur || 0);
                this.scene.remove(p.mesh);
                this.projectiles.splice(i, 1);
              }
            }
            this.syncHUD();
            // Host (P1) broadcasts compact state correction snapshots at ~15Hz (inputs/events fire immediately!)
            if (this.mode === 'online' && this.online.role === 'host') {
              this.netSendTimer += dt;
              if (this.netSendTimer >= 0.066) {
                this.netSendTimer = 0;
                this.online.send({
                  kind: 'STATE',
                  p1: {
                    x: this.p1.x, y: this.p1.y, vx: this.p1.vx, vy: this.p1.vy,
                    facing: this.p1.facing, state: this.p1.state, stateTimer: this.p1.stateTimer,
                    hp: this.p1.hp, superMeter: this.p1.superMeter,
                  },
                  p2: {
                    x: this.p2.x, y: this.p2.y, vx: this.p2.vx, vy: this.p2.vy,
                    facing: this.p2.facing, state: this.p2.state, stateTimer: this.p2.stateTimer,
                    hp: this.p2.hp, superMeter: this.p2.superMeter,
                  },
                  projectiles: this.projectiles.map((pr) => ({
                    type: pr.type, x: pr.mesh.position.x, y: pr.mesh.position.y, radius: pr.radius, color: pr.color,
                  })),
                  timer: this.timer,
                  round: this.round,
                  phase: this.phase,
                  p1Wins: this.p1Wins,
                  p2Wins: this.p2Wins,
                });
              }
            }
          }
        }
      }
    }

    this.updateCamera(dt);
    this.renderer.render(this.scene, this.camera);
    requestAnimationFrame((t) => this.loop(t));
  }
}
