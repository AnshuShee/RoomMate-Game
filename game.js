(function (ns) {
  'use strict';

  const POOL_SIZE = 180;

  class ParticlePool {
    constructor() {
      this.pool = [];
      for (let i = 0; i < POOL_SIZE; i++) {
        this.pool.push({
          active: false,
          x: 0,
          y: 0,
          vx: 0,
          vy: 0,
          size: 4,
          life: 0,
          maxLife: 0.4,
          color: '#fff',
          shape: 'circle',
        });
      }
      this.lowGraphics = false;
    }

    clear() {
      for (let i = 0; i < POOL_SIZE; i++) {
        this.pool[i].active = false;
      }
    }

    burst(x, y, color, count, speed, shape = 'circle') {
      const actualCount = this.lowGraphics ? Math.max(2, Math.floor(count * 0.3)) : count;
      let spawned = 0;
      for (let i = 0; i < POOL_SIZE && spawned < actualCount; i++) {
        const p = this.pool[i];
        if (!p.active) {
          const angle = Math.random() * Math.PI * 2;
          const spd = (0.35 + Math.random() * 0.65) * speed;
          p.active = true;
          p.x = x;
          p.y = y;
          p.vx = Math.cos(angle) * spd;
          p.vy = Math.sin(angle) * spd - 60;
          p.size = 3 + Math.random() * 5;
          p.maxLife = 0.25 + Math.random() * 0.25;
          p.life = p.maxLife;
          p.color = color;
          p.shape = shape;
          spawned++;
        }
      }
    }

    update(dt) {
      for (let i = 0; i < POOL_SIZE; i++) {
        const p = this.pool[i];
        if (!p.active) continue;
        p.life -= dt;
        if (p.life <= 0) {
          p.active = false;
          continue;
        }
        p.vy += 450 * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
      }
    }

    draw(ctx) {
      for (let i = 0; i < POOL_SIZE; i++) {
        const p = this.pool[i];
        if (!p.active) continue;
        const alpha = Math.max(0, p.life / p.maxLife);
        ctx.globalAlpha = alpha;
        ctx.fillStyle = p.color;
        if (p.shape === 'square') {
          ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
        } else {
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size * 0.6, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.globalAlpha = 1;
    }
  }

  class Game {
    constructor() {
      this.canvas = document.getElementById('game-canvas');
      this.ctx = this.canvas.getContext('2d');

      this.audio = new ns.AudioSystem();
      this.input = new ns.InputManager(this.audio);
      this.arena = new ns.DormArena();
      this.particles = new ParticlePool();

      this.mode = 'ai-normal'; // 'ai-easy' | 'ai-normal' | 'pvp' | 'ladder'
      this.p1PickIdx = 0;
      this.p2PickIdx = 1;
      this.selectingSlot = 1;
      this.ladderOpponents = [];
      this.ladderIndex = 0;
      this.winsByFighter = this._loadLeaderboard();

      this.lowGraphics = false;
      this.paused = false;
      this.screen = 'title'; // 'title' | 'select' | 'match' | 'victory'

      this.p1 = null;
      this.p2 = null;
      this.ai = null;
      this.projectiles = [];
      this.floatingTexts = [];
      this.rings = [];

      this.round = 1;
      this.p1Wins = 0;
      this.p2Wins = 0;
      this.timer = 99;
      this.roundPhase = 'intro'; // 'vs' | 'intro' | 'fight' | 'ko' | 'over'
      this.phaseTimer = 0;
      this.lastKOBanner = 'K.O.!';

      this.hitStopTimer = 0;
      this.superCueTimer = 0;
      this.shakeMag = 0;
      this.shakeTimer = 0;
      this.tintColor = null;
      this.tintTimer = 0;
      this.p1SuperReadyNotified = false;
      this.p2SuperReadyNotified = false;
      this.victoryAnimFighter = null;
      this.victoryAnimTime = 0;

      this.lastTime = performance.now();

      this._cacheUI();
      this._buildRosterUI();
      this._bindUI();
      this._loop(this.lastTime);
    }

    _loadLeaderboard() {
      try {
        const raw = localStorage.getItem('room6brawl_wins');
        return raw ? JSON.parse(raw) : {};
      } catch {
        return {};
      }
    }

    _recordWin(fighterId) {
      this.winsByFighter[fighterId] = (this.winsByFighter[fighterId] || 0) + 1;
      try {
        localStorage.setItem('room6brawl_wins', JSON.stringify(this.winsByFighter));
      } catch {
        // ignore storage quota/privacy errors
      }
      this._renderLeaderboard();
    }

    _cacheUI() {
      this.ui = {
        hud: document.getElementById('hud'),
        screenTitle: document.getElementById('screen-title'),
        screenSelect: document.getElementById('screen-select'),
        screenPause: document.getElementById('screen-pause'),
        screenVictory: document.getElementById('screen-victory'),
        selectModeLabel: document.getElementById('select-mode-label'),
        slotP1: document.getElementById('slot-p1'),
        slotP2: document.getElementById('slot-p2'),
        slotP2Tag: document.getElementById('slot-p2-tag'),
        slotP1Name: document.getElementById('slot-p1-name'),
        slotP2Name: document.getElementById('slot-p2-name'),
        slotP1Moves: document.getElementById('slot-p1-moves'),
        slotP2Moves: document.getElementById('slot-p2-moves'),
        rosterGrid: document.getElementById('roster-grid'),
        p1Name: document.getElementById('p1-name'),
        p2Name: document.getElementById('p2-name'),
        p1HpText: document.getElementById('p1-hp-text'),
        p2HpText: document.getElementById('p2-hp-text'),
        p1HpFill: document.getElementById('p1-hp-fill'),
        p2HpFill: document.getElementById('p2-hp-fill'),
        p1HpTrail: document.getElementById('p1-hp-trail'),
        p2HpTrail: document.getElementById('p2-hp-trail'),
        p1Pips: document.getElementById('p1-pips').children,
        p2Pips: document.getElementById('p2-pips').children,
        p1Passive: document.getElementById('p1-passive-badge'),
        p2Passive: document.getElementById('p2-passive-badge'),
        p1SuperFill: document.getElementById('p1-super-fill'),
        p2SuperFill: document.getElementById('p2-super-fill'),
        p1SuperLabel: document.getElementById('p1-super-label'),
        p2SuperLabel: document.getElementById('p2-super-label'),
        p1SuperOuter: document.querySelector('.p1-super .super-bar-outer'),
        p2SuperOuter: document.querySelector('.p2-super .super-bar-outer'),
        touchSuperBtn: document.querySelector('.touch-btn.act-super'),
        ladderBadge: document.getElementById('ladder-badge'),
        vsCard: document.getElementById('vs-card'),
        vsP1: document.getElementById('vs-p1'),
        vsP2: document.getElementById('vs-p2'),
        vsP1Icon: document.getElementById('vs-p1-icon'),
        vsP2Icon: document.getElementById('vs-p2-icon'),
        vsP1Name: document.getElementById('vs-p1-name'),
        vsP2Name: document.getElementById('vs-p2-name'),
        vsP1Weapon: document.getElementById('vs-p1-weapon'),
        vsP2Weapon: document.getElementById('vs-p2-weapon'),
        leaderboardBar: document.getElementById('leaderboard-bar'),
        roundLabel: document.getElementById('round-label'),
        timerBox: document.getElementById('match-timer'),
        annBanner: document.getElementById('announcement-banner'),
        annMain: document.getElementById('announcement-main'),
        annSub: document.getElementById('announcement-sub'),
        superCue: document.getElementById('super-cue'),
        superCueFighter: document.getElementById('super-cue-fighter'),
        superCueTitle: document.getElementById('super-cue-title'),
        btnMute: document.getElementById('btn-mute'),
        toggleLowGfx: document.getElementById('toggle-low-gfx'),
        toggleMute: document.getElementById('toggle-mute'),
        victoryTrophy: document.getElementById('victory-trophy'),
        victoryKoTag: document.getElementById('victory-ko-tag'),
        victoryCanvas: document.getElementById('victory-canvas'),
        victoryWinner: document.getElementById('victory-winner'),
        victoryBanter: document.getElementById('victory-banter'),
        victoryScore: document.getElementById('victory-score'),
        btnLadderNext: document.getElementById('btn-ladder-next'),
      };
    }

    _buildRosterUI() {
      const grid = this.ui.rosterGrid;
      grid.innerHTML = '';
      ns.ROSTER.forEach((f, idx) => {
        const card = document.createElement('div');
        card.className = 'roster-card';
        card.dataset.index = idx;
        card.innerHTML = `
          <div class="card-top">
            <span class="card-name" style="color:${f.color}">${f.name}</span>
            <div class="card-badges"></div>
          </div>
          <div class="card-body">
            <canvas class="card-preview" width="64" height="72" style="border-color:${f.color}"></canvas>
            <div class="card-meta">
              <div class="card-role">${f.weapon}</div>
              <div class="card-desc">
                <strong>L:</strong> ${f.lightName} (${f.lightDmg}) • <strong>H:</strong> ${f.heavyName} (${f.heavyDmg})<br/>
                <strong>Passive:</strong> ${f.passiveName}<br/>
                <strong>Super:</strong> ${f.superName} (${f.superDmg})
              </div>
            </div>
          </div>
        `;
        const previewCanvas = card.querySelector('.card-preview');
        if (previewCanvas) {
          const pctx = previewCanvas.getContext('2d');
          const previewFighter = new ns.Fighter(f, 1, 0);
          pctx.save();
          pctx.translate(28, 66);
          pctx.scale(0.45, 0.45);
          previewFighter.x = 0;
          previewFighter.y = 0;
          previewFighter.draw(pctx, null);
          pctx.restore();
        }
        card.addEventListener('click', () => {
          this.audio.unlock();
          if (this.mode === 'ladder') {
            this.p1PickIdx = idx;
            this.selectingSlot = 1;
          } else if (this.selectingSlot === 1) {
            this.p1PickIdx = idx;
            this.selectingSlot = 2;
          } else {
            this.p2PickIdx = idx;
            this.selectingSlot = 1;
          }
          this._refreshSelectUI();
        });
        grid.appendChild(card);
      });
      this._refreshSelectUI();
      this._renderLeaderboard();
    }

    _renderLeaderboard() {
      if (!this.ui.leaderboardBar) return;
      const sorted = [...ns.ROSTER].sort(
        (a, b) => (this.winsByFighter[b.id] || 0) - (this.winsByFighter[a.id] || 0)
      );
      const itemsHtml = sorted
        .map((f) => {
          const wins = this.winsByFighter[f.id] || 0;
          return `<span class="lb-item">${f.icon} ${f.shortName}: <strong>${wins}W</strong></span>`;
        })
        .join('');
      this.ui.leaderboardBar.innerHTML = `<span class="lb-title">🏆 ROOM 6 LEADERBOARD</span><div class="lb-items">${itemsHtml}</div>`;
    }

    _refreshSelectUI() {
      const p1Cfg = ns.ROSTER[this.p1PickIdx];
      const p2Cfg = ns.ROSTER[this.p2PickIdx];

      this.ui.slotP1Name.textContent = p1Cfg.name;
      this.ui.slotP1Moves.textContent = `${p1Cfg.weapon} • Super: ${p1Cfg.superName}`;
      this.ui.slotP2Name.textContent = p2Cfg.name;
      this.ui.slotP2Moves.textContent = `${p2Cfg.weapon} • Super: ${p2Cfg.superName}`;

      this.ui.slotP1.classList.toggle('active-slot', this.selectingSlot === 1);
      this.ui.slotP2.classList.toggle('active-slot', this.selectingSlot === 2);

      const modeText =
        this.mode === 'ai-easy'
          ? 'P1 vs AI (Easy)'
          : this.mode === 'ai-normal'
          ? 'P1 vs AI (Normal)'
          : this.mode === 'ladder'
          ? 'Hostel Ladder (5 Matches)'
          : 'P1 vs P2 (Local)';
      this.ui.selectModeLabel.textContent = modeText;
      this.ui.slotP2Tag.textContent = this.mode === 'pvp' ? 'P2' : this.mode === 'ladder' ? 'LADDER' : 'AI';
      if (this.mode === 'ladder') {
        this.ui.slotP2Name.textContent = 'All 5 Roommates';
        this.ui.slotP2Moves.textContent = 'Back-to-back Gauntlet';
      }

      Array.from(this.ui.rosterGrid.children).forEach((card, idx) => {
        const isP1 = idx === this.p1PickIdx;
        const isP2 = this.mode !== 'ladder' && idx === this.p2PickIdx;
        card.classList.toggle('selected-p1', isP1 && !isP2);
        card.classList.toggle('selected-p2', isP2 && !isP1);
        card.classList.toggle('selected-both', isP1 && isP2);

        const badges = card.querySelector('.card-badges');
        badges.innerHTML = '';
        if (isP1) {
          badges.innerHTML += '<span class="pick-badge p1-tag">P1</span>';
        }
        if (isP2) {
          badges.innerHTML += `<span class="pick-badge p2-tag">${this.mode === 'pvp' ? 'P2' : 'AI'}</span>`;
        }
      });
    }

    _bindUI() {
      document.querySelectorAll('[data-mode]').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.audio.unlock();
          this.mode = btn.dataset.mode;
          this.selectingSlot = 1;
          this._showScreen('select');
          this._refreshSelectUI();
        });
      });

      this.ui.slotP1.addEventListener('click', () => {
        this.selectingSlot = 1;
        this._refreshSelectUI();
      });
      this.ui.slotP2.addEventListener('click', () => {
        this.selectingSlot = 2;
        this._refreshSelectUI();
      });

      document.getElementById('btn-select-back').addEventListener('click', () => {
        this._showScreen('title');
      });

      document.getElementById('btn-start-match').addEventListener('click', () => {
        this.audio.unlock();
        this.startMatch();
      });

      // Pause & Audio controls
      document.getElementById('btn-pause').addEventListener('click', () => this.togglePause());
      document.getElementById('btn-resume').addEventListener('click', () => this.togglePause(false));
      document.getElementById('btn-restart').addEventListener('click', () => {
        this.togglePause(false);
        this.startMatch();
      });
      document.getElementById('btn-pause-select').addEventListener('click', () => {
        this.togglePause(false);
        this._showScreen('select');
      });
      document.getElementById('btn-pause-home').addEventListener('click', () => {
        this.togglePause(false);
        this._showScreen('title');
      });

      this.ui.btnMute.addEventListener('click', () => this._setMuted(!this.audio.isMuted()));
      this.ui.toggleMute.addEventListener('change', (e) => this._setMuted(e.target.checked));
      this.ui.toggleLowGfx.addEventListener('change', (e) => {
        this.lowGraphics = e.target.checked;
        this.particles.lowGraphics = this.lowGraphics;
      });

      // Victory screen
      document.getElementById('btn-ladder-next').addEventListener('click', () => {
        this.ladderIndex++;
        this.p2PickIdx = this.ladderOpponents[this.ladderIndex];
        this._startCurrentMatch();
      });
      document.getElementById('btn-rematch').addEventListener('click', () => this.startMatch());
      document.getElementById('btn-victory-select').addEventListener('click', () => this._showScreen('select'));
      document.getElementById('btn-victory-home').addEventListener('click', () => this._showScreen('title'));

      // Portrait rotate nudge dismiss
      const dismissBtn = document.getElementById('btn-dismiss-rotate');
      if (dismissBtn) {
        dismissBtn.addEventListener('click', () => {
          document.getElementById('rotate-nudge').classList.add('dismissed');
        });
      }

      // Keyboard shortcuts for Pause (Esc/P) and Mute (M)
      window.addEventListener('keydown', (e) => {
        if ((e.code === 'Escape' || e.code === 'KeyP') && this.screen === 'match') {
          this.togglePause();
        } else if (e.code === 'KeyM') {
          this._setMuted(!this.audio.isMuted());
        }
      });
    }

    _setMuted(muted) {
      this.audio.setMuted(muted);
      this.ui.btnMute.textContent = muted ? '🔇' : '🔊';
      this.ui.toggleMute.checked = muted;
    }

    _showScreen(name) {
      this.screen = name;
      this.ui.screenTitle.classList.toggle('hidden', name !== 'title');
      this.ui.screenSelect.classList.toggle('hidden', name !== 'select');
      this.ui.screenVictory.classList.toggle('hidden', name !== 'victory');
      this.ui.hud.classList.toggle('hidden', name !== 'match');
      this.input.setTouchVisible(name === 'match');
    }

    togglePause(force) {
      if (this.screen !== 'match') return;
      this.paused = typeof force === 'boolean' ? force : !this.paused;
      this.ui.screenPause.classList.toggle('hidden', !this.paused);
    }

    startMatch() {
      if (this.mode === 'ladder') {
        this.ladderOpponents = ns.ROSTER.map((_, i) => i).filter((i) => i !== this.p1PickIdx);
        this.ladderIndex = 0;
        this.p2PickIdx = this.ladderOpponents[0];
      }
      this._startCurrentMatch();
    }

    _startCurrentMatch() {
      this.p1Wins = 0;
      this.p2Wins = 0;
      this.round = 1;
      this.paused = false;
      this.ui.screenPause.classList.add('hidden');
      this.ai = this.mode === 'pvp' ? null : new ns.AIController(this.mode === 'ai-easy' ? 'easy' : 'normal');

      if (this.ui.ladderBadge) {
        this.ui.ladderBadge.classList.toggle('hidden', this.mode !== 'ladder');
        this.ui.ladderBadge.textContent = `LADDER ${this.ladderIndex + 1}/5`;
      }

      const p1Cfg = ns.ROSTER[this.p1PickIdx];
      const p2Cfg = ns.ROSTER[this.p2PickIdx];
      this.arena.setRakshitActive(p1Cfg.id === 'rakshit' || p2Cfg.id === 'rakshit');

      this._showScreen('match');
      this._startRound();
    }

    _startRound() {
      const p1Cfg = ns.ROSTER[this.p1PickIdx];
      const p2Cfg = ns.ROSTER[this.p2PickIdx];

      // Preserve super meter across rounds or reset? Resetting HP to 100, keeping 0 super or partial; standard arcade resets HP to 100
      const p1PrevSuper = this.p1 && this.round > 1 ? Math.min(50, this.p1.superMeter) : 0;
      const p2PrevSuper = this.p2 && this.round > 1 ? Math.min(50, this.p2.superMeter) : 0;

      this.p1 = new ns.Fighter(p1Cfg, 1, 320);
      this.p2 = new ns.Fighter(p2Cfg, 2, 960);
      this.p1.superMeter = p1PrevSuper;
      this.p2.superMeter = p2PrevSuper;

      this.projectiles = [];
      this.floatingTexts = [];
      this.rings = [];
      this.particles.clear();
      this.timer = 99;
      this.hitStopTimer = 0;
      this.superCueTimer = 0;
      if (this.ui.superCue) this.ui.superCue.classList.add('hidden');
      this.p1SuperReadyNotified = this.p1.superMeter >= 100;
      this.p2SuperReadyNotified = this.p2.superMeter >= 100;

      this.ui.p1Name.textContent = p1Cfg.shortName;
      this.ui.p2Name.textContent = p2Cfg.shortName;
      this.ui.roundLabel.textContent = `ROUND ${this.round}`;

      if (this.round === 1) {
        // 1-second VS flash card before ROUND 1
        this.roundPhase = 'vs';
        this.phaseTimer = 0;
        this._hideAnnouncement();
        this.ui.vsP1.style.borderColor = p1Cfg.color;
        this.ui.vsP2.style.borderColor = p2Cfg.color;
        this.ui.vsP1Icon.textContent = p1Cfg.icon;
        this.ui.vsP2Icon.textContent = p2Cfg.icon;
        this.ui.vsP1Name.textContent = p1Cfg.name.toUpperCase();
        this.ui.vsP2Name.textContent = p2Cfg.name.toUpperCase();
        this.ui.vsP1Weapon.textContent = p1Cfg.weapon;
        this.ui.vsP2Weapon.textContent = p2Cfg.weapon;
        this.ui.vsCard.classList.remove('hidden');
      } else {
        this.roundPhase = 'intro';
        this.phaseTimer = 0;
        this._showAnnouncement(`ROUND ${this.round}`, 'GET READY!');
        this.audio.playRoundStart();
      }
      this._syncHUD();
    }

    _showAnnouncement(main, sub = '') {
      this.ui.annMain.textContent = main;
      this.ui.annSub.textContent = sub;
      this.ui.annBanner.classList.remove('hidden');
    }

    _hideAnnouncement() {
      this.ui.annBanner.classList.add('hidden');
    }

    triggerHitStop(duration) {
      if (duration <= 0) return;
      this.hitStopTimer = Math.max(this.hitStopTimer, duration);
    }

    triggerSuperCue(fighter) {
      this.superCueTimer = 0.25;
      this.audio.playSuperCue();
      if (this.ui.superCue) {
        this.ui.superCueFighter.textContent = fighter.cfg.name.toUpperCase();
        this.ui.superCueTitle.textContent = `${fighter.cfg.superName.toUpperCase()}!`;
        this.ui.superCue.classList.remove('hidden');
      }
    }

    spawnRing(x, y, color = '#facc15') {
      if (this.lowGraphics) return;
      this.rings.push({ x, y, r: 10, maxR: 62, color, life: 0.22, maxLife: 0.22 });
    }

    spawnFloatingText(x, y, text, color = '#fde047') {
      this.floatingTexts.push({
        x,
        y,
        text,
        color,
        life: 0.75,
        maxLife: 0.75,
      });
    }

    triggerShake(mag, duration) {
      if (this.lowGraphics) return;
      this.shakeMag = Math.max(this.shakeMag, mag);
      this.shakeTimer = Math.max(this.shakeTimer, duration);
    }

    triggerTint(color, duration) {
      if (this.lowGraphics) return;
      this.tintColor = color;
      this.tintTimer = duration;
    }

    spawnProjectile(proj) {
      this.projectiles.push(proj);
    }

    handleKO(winner, loser, viaSuper) {
      if (this.roundPhase !== 'fight') return;
      loser.state = 'ko';
      this.roundPhase = 'ko';
      this.phaseTimer = 0;

      if (winner === this.p1) this.p1Wins++;
      else this.p2Wins++;

      const banner = viaSuper ? winner.cfg.koBanner : winner.cfg.koBanner;
      this.lastKOBanner = banner;
      this._showAnnouncement(banner, `${winner.cfg.shortName} TAKES THE ROUND!`);
      this.audio.playKO();
      this.triggerShake(14, 0.35);
      this._syncHUD();
    }

    _handleTimeUp() {
      if (this.roundPhase !== 'fight') return;
      this.roundPhase = 'ko';
      this.phaseTimer = 0;

      if (this.p1.hp >= this.p2.hp) {
        this.p1Wins++;
        this.lastKOBanner = 'TIME UP!';
        this._showAnnouncement('TIME UP!', `${this.p1.cfg.shortName} WINS ON HP!`);
      } else {
        this.p2Wins++;
        this.lastKOBanner = 'TIME UP!';
        this._showAnnouncement('TIME UP!', `${this.p2.cfg.shortName} WINS ON HP!`);
      }
      this.audio.playKO();
      this._syncHUD();
    }

    _update(dt) {
      this.arena.update(dt);
      this.particles.update(dt);

      if (this.shakeTimer > 0) this.shakeTimer -= dt;
      if (this.tintTimer > 0) this.tintTimer -= dt;
      this._updateFloatingTexts(dt);
      this._updateRings(dt);

      if (this.screen === 'victory' && this.victoryAnimFighter) {
        this.victoryAnimTime += dt;
        this._drawVictoryCharacter();
      }

      if (this.screen !== 'match' || this.paused) return;

      if (this.superCueTimer > 0) {
        this.superCueTimer -= dt;
        if (this.superCueTimer <= 0 && this.ui.superCue) {
          this.ui.superCue.classList.add('hidden');
        }
        return;
      }

      if (this.hitStopTimer > 0) {
        this.hitStopTimer -= dt;
        return;
      }

      if (this.roundPhase === 'vs') {
        this.phaseTimer += dt;
        if (this.phaseTimer >= 1.0) {
          this.ui.vsCard.classList.add('hidden');
          this.roundPhase = 'intro';
          this.phaseTimer = 0;
          this._showAnnouncement(`ROUND ${this.round}`, 'GET READY!');
          this.audio.playRoundStart();
        }
        return;
      }

      if (this.roundPhase === 'intro') {
        this.phaseTimer += dt;
        if (this.phaseTimer >= 1.1 && this.phaseTimer < 1.8) {
          if (this.ui.annMain.textContent !== 'FIGHT!') {
            this._showAnnouncement('FIGHT!', '');
            this.audio.playFight();
          }
        } else if (this.phaseTimer >= 1.8) {
          this.roundPhase = 'fight';
          this.phaseTimer = 0;
          this._hideAnnouncement();
        }
        return;
      }

      if (this.roundPhase === 'ko') {
        this.phaseTimer += dt;
        this.p1.update(dt, { left: false, right: false, jump: false, block: false }, this.p2, this);
        this.p2.update(dt, { left: false, right: false, jump: false, block: false }, this.p1, this);
        if (this.phaseTimer >= 2.2) {
          if (this.p1Wins >= 2 || this.p2Wins >= 2) {
            this._endMatch();
          } else {
            this.round++;
            this._startRound();
          }
        }
        return;
      }

      // Active Fight Phase
      this.timer = Math.max(0, this.timer - dt);
      if (this.timer <= 0) {
        this._handleTimeUp();
        return;
      }

      const p1In = this.input.pollP1();
      const p2In = this.ai ? this.ai.update(dt, this.p2, this.p1, this.projectiles) : this.input.pollP2();

      this.p1.update(dt, p1In, this.p2, this);
      this.p2.update(dt, p2In, this.p1, this);

      // Prevent fighters from overlapping completely
      const minSep = 48;
      const dx = this.p2.x - this.p1.x;
      if (Math.abs(dx) < minSep && Math.abs(this.p2.y - this.p1.y) < 90) {
        const push = (minSep - Math.abs(dx)) / 2;
        const sign = dx >= 0 ? 1 : -1;
        this.p1.x = Math.max(80, this.p1.x - sign * push);
        this.p2.x = Math.min(1200, this.p2.x + sign * push);
      }

      this._updateProjectiles(dt);
      this._syncHUD();
    }

    _updateProjectiles(dt) {
      for (let i = this.projectiles.length - 1; i >= 0; i--) {
        const p = this.projectiles[i];
        p.x += p.vx * dt;
        p.vy += (p.gravity || 0) * dt;
        p.y += p.vy * dt;

        // Bouncing cricket ball with floor dust puff & bounce sound
        if (p.bounces && p.y >= ns.FLOOR_Y - p.radius) {
          p.y = ns.FLOOR_Y - p.radius;
          p.vy = -Math.abs(p.vy) * 0.72;
          this.audio.playBallBounce();
          this.particles.burst(p.x, ns.FLOOR_Y - 2, '#d6d3d1', 4, 90, 'circle');
        }

        // Trail particles
        if (p.isSuper && Math.random() < 0.7) {
          this.particles.burst(p.x, p.y, p.color, 2, 90, 'circle');
        } else if (p.type === 'hex_orb' && Math.random() < 0.4) {
          this.particles.burst(p.x, p.y, '#c084fc', 1, 60, 'square');
        }

        // Offscreen removal
        if (p.x < -60 || p.x > 1340 || p.y > ns.FLOOR_Y + 40) {
          this.projectiles.splice(i, 1);
          continue;
        }

        const target = p.owner === this.p1 ? this.p2 : this.p1;
        if (!target || target.state === 'ko') continue;

        const hb = target.getHurtbox();
        const pb = {
          x: p.x - p.radius,
          y: p.y - p.radius,
          w: p.radius * 2,
          h: p.radius * 2,
        };

        if (ns.rectsOverlap(pb, hb)) {
          // Saptak Passive: well-timed block deflects non-super projectiles back!
          if (!p.isSuper && target.id === 'saptak' && target.state === 'block' && target.blockStartTimer <= 0.35) {
            p.vx = -p.vx * 1.15;
            p.owner = target;
            this.audio.playDeflect();
            this.spawnFloatingText(p.x, p.y - 30, 'DEFLECT!', '#4ade80');
            this.particles.burst(p.x, p.y, '#4ade80', 10, 220, 'square');
            continue;
          }

          if (p.isSuper) {
            p.owner._applySuperDamage(target, this, p.dmg, Math.sign(p.vx) * p.knockback, 0.52);
            if (p.type === 'top_bins_rocket') {
              this.audio.playAnshuImpact();
            }
            this.spawnRing(p.x, p.y, p.color);
            this.triggerShake(13, 0.28);
            this.particles.burst(p.x, p.y, p.type === 'helicopter_six' ? '#facc15' : '#fb923c', 24, 350, 'circle');
          } else {
            if (p.type === 'jet_spray') {
              this.particles.burst(p.x, p.y, '#cffafe', 10, 200, 'circle');
            }
            p.owner.applyHitTo(target, this, p.dmg, Math.sign(p.vx) * p.knockback, 0.26, Boolean(p.isHeavy));
          }
          this.projectiles.splice(i, 1);
        }
      }
    }

    _updateRings(dt) {
      for (let i = this.rings.length - 1; i >= 0; i--) {
        const r = this.rings[i];
        r.life -= dt;
        r.r += ((r.maxR - 10) / r.maxLife) * dt;
        if (r.life <= 0) this.rings.splice(i, 1);
      }
    }

    _drawRings(ctx) {
      for (const r of this.rings) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, r.life / r.maxLife);
        ctx.strokeStyle = r.color;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(r.x, r.y, r.r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }

    _updateFloatingTexts(dt) {
      for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
        const ft = this.floatingTexts[i];
        ft.life -= dt;
        ft.y -= 48 * dt;
        if (ft.life <= 0) {
          this.floatingTexts.splice(i, 1);
        }
      }
    }

    _drawFloatingTexts(ctx) {
      ctx.save();
      ctx.font = '900 20px system-ui, sans-serif';
      ctx.textAlign = 'center';
      for (const ft of this.floatingTexts) {
        ctx.globalAlpha = Math.max(0, ft.life / ft.maxLife);
        ctx.strokeStyle = '#000';
        ctx.lineWidth = 4;
        ctx.strokeText(ft.text, ft.x, ft.y);
        ctx.fillStyle = ft.color;
        ctx.fillText(ft.text, ft.x, ft.y);
      }
      ctx.restore();
    }

    _drawVictoryCharacter() {
      const vc = this.ui.victoryCanvas;
      if (!vc || !this.victoryAnimFighter) return;
      const vctx = vc.getContext('2d');
      vctx.clearRect(0, 0, vc.width, vc.height);
      vctx.save();
      // Draw mini celebration bounce of the winning fighter
      const bounce = Math.abs(Math.sin(this.victoryAnimTime * 5.5)) * 12;
      this.victoryAnimFighter.x = vc.width / 2;
      this.victoryAnimFighter.y = vc.height - 14 - bounce;
      this.victoryAnimFighter.facing = 1;
      this.victoryAnimFighter.state = 'idle';
      this.victoryAnimFighter.animTime = this.victoryAnimTime;
      this.victoryAnimFighter.draw(vctx, null);
      vctx.restore();
    }

    _endMatch() {
      const p1Won = this.p1Wins >= 2;
      const winner = p1Won ? this.p1 : this.p2;
      this._recordWin(winner.id);

      const isLadder = this.mode === 'ladder';
      const ladderComplete = isLadder && p1Won && this.ladderIndex >= this.ladderOpponents.length - 1;
      const ladderContinue = isLadder && p1Won && this.ladderIndex < this.ladderOpponents.length - 1;

      this.ui.victoryTrophy.classList.toggle('hidden', !ladderComplete);
      this.ui.btnLadderNext.classList.toggle('hidden', !ladderContinue);
      this.ui.victoryKoTag.textContent = this.lastKOBanner;
      this.ui.victoryWinner.textContent = ladderComplete
        ? `${winner.cfg.name.toUpperCase()} IS CHAMPION!`
        : `${winner.cfg.name.toUpperCase()} WINS!`;
      this.ui.victoryBanter.textContent = `"${winner.cfg.victoryLine}"`;
      this.ui.victoryScore.textContent = isLadder
        ? `Ladder Match ${this.ladderIndex + 1}/5 • ${this.p1Wins} – ${this.p2Wins}`
        : `${this.p1Wins} – ${this.p2Wins}`;

      this.victoryAnimFighter = new ns.Fighter(winner.cfg, 1, 70);
      this.victoryAnimTime = 0;
      this._drawVictoryCharacter();
      this._showScreen('victory');
    }

    _syncHUD() {
      if (!this.p1 || !this.p2) return;
      const p1Pct = `${Math.max(0, this.p1.hp)}%`;
      const p2Pct = `${Math.max(0, this.p2.hp)}%`;

      this.ui.p1HpFill.style.width = p1Pct;
      this.ui.p1HpTrail.style.width = p1Pct;
      this.ui.p1HpText.textContent = Math.ceil(this.p1.hp);

      this.ui.p2HpFill.style.width = p2Pct;
      this.ui.p2HpTrail.style.width = p2Pct;
      this.ui.p2HpText.textContent = Math.ceil(this.p2.hp);

      const s1 = Math.floor(this.p1.superMeter);
      const s2 = Math.floor(this.p2.superMeter);
      this.ui.p1SuperFill.style.width = `${s1}%`;
      this.ui.p2SuperFill.style.width = `${s2}%`;
      this.ui.p1SuperFill.classList.toggle('ready', s1 >= 100);
      this.ui.p2SuperFill.classList.toggle('ready', s2 >= 100);
      this.ui.p1SuperLabel.textContent = s1 >= 100 ? 'SUPER READY! [H]' : `SUPER ${s1}%`;
      this.ui.p2SuperLabel.textContent = s2 >= 100 ? 'SUPER READY! [L]' : `SUPER ${s2}%`;

      if (s1 >= 100 && !this.p1SuperReadyNotified) {
        this.p1SuperReadyNotified = true;
        this._triggerSuperPulse(this.ui.p1SuperOuter);
        this._triggerSuperPulse(this.ui.touchSuperBtn);
      } else if (s1 < 100) {
        this.p1SuperReadyNotified = false;
      }

      if (s2 >= 100 && !this.p2SuperReadyNotified) {
        this.p2SuperReadyNotified = true;
        this._triggerSuperPulse(this.ui.p2SuperOuter);
      } else if (s2 < 100) {
        this.p2SuperReadyNotified = false;
      }

      this.ui.timerBox.textContent = String(Math.ceil(this.timer)).padStart(2, '0');

      for (let i = 0; i < 2; i++) {
        this.ui.p1Pips[i].classList.toggle('won', i < this.p1Wins);
        this.ui.p2Pips[i].classList.toggle('won', i < this.p2Wins);
      }

      this.ui.p1Passive.textContent = this.p1.speedBoostTimer > 0 ? '⚡ SPEED BOOST' : '';
      this.ui.p2Passive.textContent = this.p2.speedBoostTimer > 0 ? '⚡ SPEED BOOST' : '';
    }

    _draw() {
      const ctx = this.ctx;
      ctx.save();

      if (this.shakeTimer > 0 && !this.lowGraphics) {
        const sx = (Math.random() - 0.5) * this.shakeMag * 2;
        const sy = (Math.random() - 0.5) * this.shakeMag * 2;
        ctx.translate(sx, sy);
      }

      // Draw offscreen-cached 2.5D dorm arena + dynamic fan/motes/occupied sign
      this.arena.draw(ctx, this.lowGraphics);

      // Superpower radial spotlight (dims background around action)
      if (
        this.screen === 'match' &&
        !this.lowGraphics &&
        this.p1 &&
        this.p2 &&
        (this.p1.state === 'super' || this.p2.state === 'super')
      ) {
        const focusX = (this.p1.x + this.p2.x) / 2;
        const focusY = (this.p1.y + this.p2.y) / 2 - 60;
        const spot = ctx.createRadialGradient(focusX, focusY, 110, focusX, focusY, 560);
        spot.addColorStop(0, 'rgba(0, 0, 0, 0)');
        spot.addColorStop(1, 'rgba(5, 6, 14, 0.72)');
        ctx.fillStyle = spot;
        ctx.fillRect(0, 0, 1280, 720);
      }

      // Tint flash (Souvik / Atul / Saptak / Rakshit supers)
      if (this.tintTimer > 0 && this.tintColor && !this.lowGraphics) {
        ctx.fillStyle = this.tintColor;
        ctx.fillRect(0, 0, 1280, 720);
      }

      if (this.screen === 'match' && this.p1 && this.p2) {
        this.p1.draw(ctx, this.p2);
        this.p2.draw(ctx, this.p1);
        this._drawProjectiles(ctx);
        this._drawRings(ctx);
        this.particles.draw(ctx);
        this._drawFloatingTexts(ctx);
      }

      ctx.restore();
    }

    _triggerSuperPulse(el) {
      if (!el) return;
      el.classList.remove('super-pulse');
      void el.offsetWidth;
      el.classList.add('super-pulse');
      setTimeout(() => el.classList.remove('super-pulse'), 1050);
    }

    _drawProjectiles(ctx) {
      const now = performance.now() * 0.015;
      for (const p of this.projectiles) {
        if (p.type === 'jet_spray') {
          // Trembling cyan-white pressurized water stream rectangle
          const jitter = Math.sin(now * 3) * 2;
          ctx.fillStyle = '#67e8f9';
          ctx.fillRect(p.x - p.streamW / 2, p.y - p.streamH / 2 + jitter, p.streamW, p.streamH);
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(p.x - p.streamW / 2 + 4, p.y - 3 + jitter, p.streamW - 8, 6);
        } else if (p.type === 'hex_orb') {
          // Swirling hex orb
          ctx.fillStyle = 'rgba(168, 85, 247, 0.35)';
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.radius * 1.45, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#c084fc';
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#f3e8ff';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.radius * 0.65, now, now + Math.PI * 1.2);
          ctx.stroke();
        } else if (p.type === 'cricket_bouncer' || p.type === 'helicopter_six') {
          const dir = Math.sign(p.vx) || 1;
          if (p.type === 'helicopter_six') {
            // Golden-orange flame tail
            ctx.fillStyle = 'rgba(251, 146, 60, 0.55)';
            ctx.beginPath();
            ctx.moveTo(p.x, p.y - p.radius);
            ctx.lineTo(p.x - dir * 56, p.y);
            ctx.lineTo(p.x, p.y + p.radius);
            ctx.closePath();
            ctx.fill();
          } else {
            // Subtle red streak
            ctx.strokeStyle = 'rgba(220, 38, 38, 0.45)';
            ctx.lineWidth = 4;
            ctx.beginPath();
            ctx.moveTo(p.x, p.y);
            ctx.lineTo(p.x - dir * 24, p.y);
            ctx.stroke();
          }
          ctx.fillStyle = p.isSuper ? '#facc15' : '#dc2626';
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#fff';
          ctx.lineWidth = 2;
          ctx.stroke();
        } else {
          // Spinning pentagon-pattern football + fiery shock rings for Top-Bins Rocket
          const dir = Math.sign(p.vx) || 1;
          if (p.isSuper) {
            ctx.strokeStyle = 'rgba(251, 146, 60, 0.7)';
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.ellipse(p.x - dir * 24, p.y, 6, p.radius * 1.1, 0, 0, Math.PI * 2);
            ctx.stroke();
          }
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(now * dir);
          ctx.fillStyle = p.isSuper ? '#fb923c' : '#f8fafc';
          ctx.beginPath();
          ctx.arc(0, 0, p.radius, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#0f172a';
          ctx.beginPath();
          ctx.arc(0, 0, p.radius * 0.38, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillRect(-p.radius * 0.7, -2, p.radius * 1.4, 3);
          ctx.restore();
        }
      }
    }

    _loop(now) {
      const rawDt = (now - this.lastTime) / 1000;
      this.lastTime = now;
      const dt = Math.min(Math.max(rawDt, 0), 0.05);

      this._update(dt);
      this._draw();

      requestAnimationFrame((t) => this._loop(t));
    }
  }

  window.addEventListener('DOMContentLoaded', () => {
    ns.game = new Game();
  });
})(window.Room6Brawl = window.Room6Brawl || {});
