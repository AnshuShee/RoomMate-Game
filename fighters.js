(function (ns) {
  'use strict';

  const ROSTER = [
    {
      id: 'souvik',
      name: 'Souvik Biswas',
      shortName: 'SOUVIK',
      icon: '💀',
      victoryLine: 'The skull never lies.',
      color: '#a855f7',
      accent: '#e9d5ff',
      skin: '#d9a077',
      weapon: 'Glowing Skull',
      lightName: 'Skull Tap',
      lightDmg: 8,
      heavyName: 'Dark Hex Orb',
      heavyDmg: 16,
      passiveName: '+3% Super on Heavy Hit',
      superName: 'Black Magic Curse',
      superDmg: 42,
      koBanner: 'CURSED!',
      speed: 295,
      reachBonus: 0,
    },
    {
      id: 'atul',
      name: 'Atul',
      shortName: 'ATUL',
      icon: '🔱',
      victoryLine: 'Ancient range wins again.',
      color: '#f59e0b',
      accent: '#fef3c7',
      skin: '#c68652',
      weapon: 'Indian Bhala',
      lightName: 'Spear Jab',
      lightDmg: 9,
      heavyName: 'Spinning Sweep',
      heavyDmg: 17,
      passiveName: 'Extended Melee Reach',
      superName: 'Bhala Impale',
      superDmg: 41,
      koBanner: 'PIERCED!',
      speed: 300,
      reachBonus: 36,
    },
    {
      id: 'arjun',
      name: 'Arjun',
      shortName: 'ARJUN',
      icon: '🥊',
      victoryLine: 'No gloves needed.',
      color: '#ef4444',
      accent: '#fecaca',
      skin: '#d19264',
      weapon: 'Bare Knuckles',
      lightName: 'Jab-Cross',
      lightDmg: 10,
      heavyName: 'Bare-Knuckle Hook',
      heavyDmg: 18,
      passiveName: '3-Hit Combo Speed Boost',
      superName: 'Champion Flurry',
      superDmg: 44,
      koBanner: 'KNOCKED OUT!',
      speed: 325,
      reachBonus: 0,
    },
    {
      id: 'saptak',
      name: 'Saptak',
      shortName: 'SAPTAK',
      icon: '🏏',
      victoryLine: 'Straight out of the hostel.',
      color: '#22c55e',
      accent: '#dcfce7',
      skin: '#d99e73',
      weapon: 'Cricket Bat & Ball',
      lightName: 'Bat Swing',
      lightDmg: 9,
      heavyName: 'Fast Bouncer',
      heavyDmg: 16,
      passiveName: 'Timed Block Deflects Projectiles',
      superName: 'Helicopter Six',
      superDmg: 40,
      koBanner: 'CLEAN BOWLED!',
      speed: 305,
      reachBonus: 14,
    },
    {
      id: 'anshu',
      name: 'Anshu',
      shortName: 'ANSHU',
      icon: '⚽',
      victoryLine: 'Top bins, no keeper.',
      color: '#38bdf8',
      accent: '#e0f2fe',
      skin: '#d4956a',
      weapon: 'Football',
      lightName: 'Toe-Poke Shot',
      lightDmg: 8,
      heavyName: 'Bicycle Kick',
      heavyDmg: 17,
      passiveName: 'Curving Long-Range Shot Arc',
      superName: 'Top-Bins Rocket',
      superDmg: 40,
      koBanner: 'GOOOAL!',
      speed: 320,
      reachBonus: 8,
    },
    {
      id: 'rakshit',
      name: 'Rakshit',
      shortName: 'RAKSHIT',
      icon: '🚿',
      victoryLine: 'Washroom break is over... for you.',
      color: '#14b8a6',
      accent: '#ccfbf1',
      skin: '#cf9066',
      weapon: 'Plunger & Jet Spray',
      lightName: 'Door Slam',
      lightDmg: 9,
      heavyName: 'High-Pressure Jet Spray',
      heavyDmg: 16,
      passiveName: 'Stall Power (Still/Block = Super)',
      superName: '2-Hour Flush',
      superDmg: 45,
      koBanner: 'FLUSHED!',
      speed: 280,
      reachBonus: 6,
    },
  ];

  const GRAVITY = 1950;
  const JUMP_VEL = -760;
  const FLOOR_Y = 595;
  const STAGE_LEFT = 80;
  const STAGE_RIGHT = 1200;

  class Fighter {
    constructor(config, playerNum, startX) {
      this.cfg = config;
      this.id = config.id;
      this.playerNum = playerNum;
      this.x = startX;
      this.y = FLOOR_Y;
      this.vx = 0;
      this.vy = 0;
      this.facing = playerNum === 1 ? 1 : -1;

      this.width = 56;
      this.height = 126;

      this.hp = 100;
      this.maxHp = 100;
      this.superMeter = 0;

      this.state = 'idle'; // idle, walk, jump, block, light, heavy, super, hitstun, ko
      this.stateTimer = 0;
      this.stateDuration = 0;
      this.attackHitApplied = false;
      this.superPhase = 0;
      this.superHitsDone = 0;

      this.blockStartTimer = 0;
      this.comboCount = 0;
      this.comboWindow = 0;
      this.comboDisplayCount = 0;
      this.comboDisplayTimer = 0;
      this.speedBoostTimer = 0;
      this.animTime = 0;
      this.hitWhiteFrames = 0;
      this.wasGrounded = true;
    }

    get isGrounded() {
      return this.y >= FLOOR_Y - 0.5;
    }

    get isAttacking() {
      return this.state === 'light' || this.state === 'heavy' || this.state === 'super';
    }

    get canAct() {
      return this.state === 'idle' || this.state === 'walk' || this.state === 'jump' || this.state === 'block';
    }

    addSuper(amount) {
      this.superMeter = Math.min(100, this.superMeter + amount);
    }

    getHurtbox() {
      return {
        x: this.x - this.width / 2,
        y: this.y - this.height,
        w: this.width,
        h: this.height,
      };
    }

    update(dt, input, opponent, game) {
      this.animTime += dt;
      if (this.comboWindow > 0) {
        this.comboWindow -= dt;
        if (this.comboWindow <= 0) this.comboCount = 0;
      }
      if (this.comboDisplayTimer > 0) {
        this.comboDisplayTimer -= dt;
        if (this.comboDisplayTimer <= 0) this.comboDisplayCount = 0;
      }
      if (this.speedBoostTimer > 0) this.speedBoostTimer -= dt;

      // Auto-face opponent when able
      if (this.canAct && opponent) {
        this.facing = opponent.x >= this.x ? 1 : -1;
      }

      // Rakshit Passive: Stall Power (standing still or blocking builds Super)
      if (this.id === 'rakshit' && this.state !== 'ko' && this.state !== 'hitstun') {
        if (this.state === 'block' || (this.state === 'idle' && Math.abs(this.vx) < 5)) {
          this.addSuper(dt * 5.2);
        }
      }

      // State transitions
      if (this.state === 'ko') {
        this.vx *= 0.88;
        this._applyPhysics(dt, game);
        return;
      }

      if (this.state === 'hitstun') {
        this.stateTimer += dt;
        this.vx *= 0.9;
        if (this.isGrounded && Math.abs(this.vx) > 130 && Math.random() < 0.4) {
          game.particles.burst(this.x, FLOOR_Y - 2, '#d6d3d1', 2, 70, 'circle');
        }
        if (this.stateTimer >= this.stateDuration) {
          this.state = this.isGrounded ? 'idle' : 'jump';
          this.stateTimer = 0;
        }
        this._applyPhysics(dt, game);
        return;
      }

      if (this.state === 'light' || this.state === 'heavy') {
        this._updateAttackState(dt, opponent, game);
        this._applyPhysics(dt, game);
        return;
      }

      if (this.state === 'super') {
        this._updateSuperState(dt, opponent, game);
        this._applyPhysics(dt, game);
        return;
      }

      // Actionable states: idle, walk, jump, block
      if (input.justSuper && this.superMeter >= 100 && this.isGrounded) {
        this._startSuper(game);
        return;
      }

      if (input.justHeavy) {
        this._startHeavy(game);
        return;
      }

      if (input.justLight) {
        this._startLight(game);
        return;
      }

      // Blocking
      if (input.block && this.isGrounded) {
        if (this.state !== 'block') {
          this.blockStartTimer = 0;
        }
        this.blockStartTimer += dt;
        this.state = 'block';
        this.vx = 0;
        this._applyPhysics(dt, game);
        return;
      }

      // Movement
      const moveSpeed = this.cfg.speed * (this.speedBoostTimer > 0 ? 1.35 : 1);
      if (input.left && !input.right) {
        this.vx = -moveSpeed;
      } else if (input.right && !input.left) {
        this.vx = moveSpeed;
      } else {
        this.vx = 0;
      }

      if (input.justJump && this.isGrounded) {
        this.vy = JUMP_VEL;
        this.state = 'jump';
        game.audio.playJump();
      } else if (this.isGrounded) {
        this.state = Math.abs(this.vx) > 5 ? 'walk' : 'idle';
      } else {
        this.state = 'jump';
      }

      this._applyPhysics(dt, game);
    }

    _applyPhysics(dt, game) {
      const wasGrounded = this.isGrounded;
      this.x += this.vx * dt;
      this.vy += GRAVITY * dt;
      this.y += this.vy * dt;

      if (this.y >= FLOOR_Y) {
        this.y = FLOOR_Y;
        this.vy = 0;
        if (!wasGrounded && game && game.particles) {
          game.particles.burst(this.x, FLOOR_Y - 2, '#d6d3d1', 6, 120, 'circle');
        }
      }

      if (this.x < STAGE_LEFT) this.x = STAGE_LEFT;
      if (this.x > STAGE_RIGHT) this.x = STAGE_RIGHT;
    }

    _startLight(game) {
      this.state = 'light';
      this.stateTimer = 0;
      this.attackHitApplied = false;
      this.vx *= 0.25;

      if (this.id === 'arjun') {
        this.stateDuration = 0.22; // fastest jab-cross
      } else if (this.id === 'atul') {
        this.stateDuration = 0.27;
        game.audio.playSpearWhoosh();
      } else if (this.id === 'saptak') {
        this.stateDuration = 0.28;
        game.audio.playBatCrack();
      } else if (this.id === 'anshu') {
        this.stateDuration = 0.28;
        game.audio.playFootballKick();
      } else {
        this.stateDuration = 0.27;
      }
    }

    _startHeavy(game) {
      this.state = 'heavy';
      this.stateTimer = 0;
      this.attackHitApplied = false;
      this.vx = 0;

      if (this.id === 'souvik') {
        this.stateDuration = 0.44;
        game.audio.playHexHum();
      } else if (this.id === 'atul') {
        this.stateDuration = 0.46;
        game.audio.playSpearWhoosh();
      } else if (this.id === 'arjun') {
        this.stateDuration = 0.42;
      } else if (this.id === 'saptak') {
        this.stateDuration = 0.44;
        game.audio.playBatCrack();
      } else if (this.id === 'anshu') {
        this.stateDuration = 0.52;
        if (this.isGrounded) {
          this.vy = -440; // Jumping Bicycle Kick!
          this.vx = this.facing * 220;
        }
        game.audio.playFootballKick();
      } else if (this.id === 'rakshit') {
        this.stateDuration = 0.46;
        game.audio.playJetSpray(0.25);
      }
    }

    _updateAttackState(dt, opponent, game) {
      this.stateTimer += dt;
      const progress = this.stateTimer / this.stateDuration;

      // Active hit/spawn window
      if (!this.attackHitApplied && progress >= 0.35) {
        this.attackHitApplied = true;

        if (this.state === 'light') {
          if (this.id === 'anshu') {
            // Anshu's Toe-Poke Shot: melee hit OR curving long-range shot
            const dist = Math.abs(opponent.x - this.x);
            if (dist < 105) {
              this._tryMeleeHit(opponent, game, this.cfg.lightDmg, 85, 220, 0.2, false);
            } else {
              game.spawnProjectile({
                owner: this,
                type: 'anshu_curve',
                x: this.x + this.facing * 38,
                y: this.y - 32,
                vx: this.facing * 590,
                vy: -210,
                gravity: 620,
                radius: 13,
                dmg: this.cfg.lightDmg,
                knockback: 180,
                color: '#38bdf8',
              });
            }
          } else {
            const reach = 92 + this.cfg.reachBonus;
            this._tryMeleeHit(opponent, game, this.cfg.lightDmg, reach, 190, 0.2, false);
          }
        } else if (this.state === 'heavy') {
          if (this.id === 'souvik') {
            // Dark Hex Orb projectile
            game.spawnProjectile({
              owner: this,
              type: 'hex_orb',
              x: this.x + this.facing * 44,
              y: this.y - 72,
              vx: this.facing * 540,
              vy: 0,
              gravity: 0,
              radius: 18,
              dmg: this.cfg.heavyDmg,
              knockback: 310,
              color: '#a855f7',
              isHeavy: true,
            });
          } else if (this.id === 'saptak') {
            // Fast Bouncer bouncing cricket ball
            game.spawnProjectile({
              owner: this,
              type: 'cricket_bouncer',
              x: this.x + this.facing * 42,
              y: this.y - 76,
              vx: this.facing * 630,
              vy: 230,
              gravity: 980,
              bounces: true,
              radius: 11,
              dmg: this.cfg.heavyDmg,
              knockback: 280,
              color: '#dc2626',
              isHeavy: true,
            });
          } else if (this.id === 'rakshit') {
            // High-Pressure Jet Spray: fast cyan-white stream rectangle + splash droplets
            game.spawnProjectile({
              owner: this,
              type: 'jet_spray',
              x: this.x + this.facing * 46,
              y: this.y - 68,
              vx: this.facing * 780,
              vy: 0,
              gravity: 0,
              radius: 16,
              streamW: 72,
              streamH: 14,
              dmg: this.cfg.heavyDmg,
              knockback: 230,
              color: '#67e8f9',
              isHeavy: true,
            });
            game.particles.burst(this.x + this.facing * 46, this.y - 68, '#cffafe', 8, 220, 'circle');
          } else {
            // Melee Heavy (Atul Spinning Sweep, Arjun Bare-Knuckle Hook, Anshu Bicycle Kick)
            const reach = 104 + this.cfg.reachBonus;
            this._tryMeleeHit(opponent, game, this.cfg.heavyDmg, reach, 340, 0.34, true);
          }
        }
      }

      if (this.stateTimer >= this.stateDuration) {
        this.state = this.isGrounded ? 'idle' : 'jump';
        this.stateTimer = 0;
      }
    }

    _tryMeleeHit(opponent, game, dmg, reach, knockback, hitstun, isHeavy) {
      if (!opponent || opponent.state === 'ko') return false;
      const hb = {
        x: this.facing === 1 ? this.x : this.x - reach,
        y: this.y - 115,
        w: reach,
        h: 95,
      };
      const ob = opponent.getHurtbox();
      if (ns.rectsOverlap(hb, ob)) {
        this.applyHitTo(opponent, game, dmg, knockback * this.facing, hitstun, isHeavy);
        return true;
      }
      return false;
    }

    applyHitTo(opponent, game, dmg, knockbackX, hitstun, isHeavy) {
      const blocked = opponent.state === 'block';
      const finalDmg = blocked ? Math.max(1, Math.round(dmg * 0.3)) : dmg;

      opponent.hp = Math.max(0, opponent.hp - finalDmg);
      opponent.vx = blocked ? knockbackX * 0.35 : knockbackX;
      opponent.hitWhiteFrames = 2;

      if (!blocked) {
        opponent.state = 'hitstun';
        opponent.stateTimer = 0;
        opponent.stateDuration = hitstun;
        this.comboDisplayCount += 1;
        this.comboDisplayTimer = 1.5;

        if (isHeavy) {
          game.audio.playHeavyHit();
          game.triggerShake(7, 0.16);
          game.triggerHitStop(0.045);
        } else {
          if (this.id === 'arjun') {
            game.audio.playPunch(this.comboCount);
            game.spawnRing(opponent.x, opponent.y - 72, '#fca5a5');
          } else {
            game.audio.playLightHit();
          }
          game.triggerShake(3, 0.08);
        }
        if (this.id === 'arjun' && isHeavy) {
          game.audio.playPunch(this.comboCount + 1);
          game.spawnRing(opponent.x, opponent.y - 75, '#ef4444');
        }
        if (this.id === 'rakshit' && isHeavy) {
          game.audio.playJetSpray(0.26, true);
        }
        game.spawnFloatingText(opponent.x, opponent.y - 128, `-${finalDmg}`, isHeavy ? '#fb923c' : '#fde047');
        game.particles.burst(opponent.x, opponent.y - 70, this.cfg.color, isHeavy ? 14 : 7, 260, 'square');
      } else {
        game.audio.playBlock();
        game.spawnFloatingText(opponent.x, opponent.y - 128, 'BLOCKED!', '#93c5fd');
        game.particles.burst(opponent.x, opponent.y - 70, '#e2e8f0', 6, 160, 'circle');
      }

      // Super meter gain
      this.addSuper(isHeavy ? 15 : 9);
      opponent.addSuper(blocked ? 6 : 10);

      // Souvik Passive: +3% bonus Super Meter on heavy hits
      if (this.id === 'souvik' && isHeavy && !blocked) {
        this.addSuper(3);
      }

      // Arjun Passive: brief speed boost after landing a 3-hit combo
      if (this.id === 'arjun' && !blocked) {
        this.comboCount += 1;
        this.comboWindow = 1.6;
        if (this.comboCount >= 3) {
          this.speedBoostTimer = 3.0;
          this.comboCount = 0;
          game.particles.burst(this.x, this.y - 60, '#facc15', 10, 220, 'circle');
        }
      }

      if (opponent.hp <= 0) {
        game.handleKO(this, opponent, false);
      }
    }

    _startSuper(game) {
      this.superMeter = 0;
      this.state = 'super';
      this.stateTimer = 0;
      this.superPhase = 0;
      this.superHitsDone = 0;
      this.vx = 0;
      game.triggerSuperCue(this);
      game.audio.playSuperChime(this.id);

      if (this.id === 'souvik') {
        this.stateDuration = 1.05;
        game.triggerTint('rgba(88, 28, 135, 0.55)', 0.95);
      } else if (this.id === 'atul') {
        this.stateDuration = 0.85;
        game.triggerTint('rgba(245, 158, 11, 0.4)', 0.45);
      } else if (this.id === 'arjun') {
        this.stateDuration = 1.0;
      } else if (this.id === 'saptak') {
        this.stateDuration = 0.72;
        game.triggerTint('rgba(250, 204, 21, 0.3)', 0.45);
      } else if (this.id === 'anshu') {
        this.stateDuration = 0.8;
      } else if (this.id === 'rakshit') {
        this.stateDuration = 1.35;
        game.triggerTint('rgba(22, 163, 74, 0.32)', 0.7);
      }
    }

    _updateSuperState(dt, opponent, game) {
      this.stateTimer += dt;

      if (this.id === 'souvik') {
        // Black Magic Curse: purple lightning pillar + floating runes on rival
        if (this.superPhase === 0 && this.stateTimer >= 0.42) {
          this.superPhase = 1;
          game.particles.burst(opponent.x, opponent.y - 90, '#c084fc', 24, 340, 'square');
          game.spawnRing(opponent.x, FLOOR_Y - 6, '#a855f7');
          game.triggerShake(12, 0.3);
          game.audio.playHexHum();
          this._applySuperDamage(opponent, game, this.cfg.superDmg, 280 * this.facing, 0.5);
        }
      } else if (this.id === 'atul') {
        // Bhala Impale: high-speed forward spear dash
        if (this.stateTimer >= 0.2 && this.stateTimer <= 0.65) {
          this.vx = this.facing * 920;
          if (this.superPhase === 0 && Math.abs(opponent.x - this.x) < 125 && Math.abs(opponent.y - this.y) < 95) {
            this.superPhase = 1;
            game.audio.playAtulImpact();
            game.spawnRing(opponent.x, opponent.y - 75, '#f59e0b');
            game.triggerShake(11, 0.25);
            this._applySuperDamage(opponent, game, this.cfg.superDmg, 560 * this.facing, 0.55);
          }
        } else {
          this.vx = 0;
        }
      } else if (this.id === 'arjun') {
        // Champion Flurry: rapid 5-hit boxing barrage + uppercut (total 44 dmg)
        const hitTimes = [0.16, 0.3, 0.44, 0.58, 0.76];
        if (this.superHitsDone < hitTimes.length && this.stateTimer >= hitTimes[this.superHitsDone]) {
          this.vx = this.facing * 180;
          const isFinal = this.superHitsDone === 4;
          const dmg = isFinal ? 16 : 7; // 7*4 + 16 = 44 dmg
          this.superHitsDone++;
          if (Math.abs(opponent.x - this.x) < 135) {
            game.audio.playArjunSuperHit(isFinal);
            game.spawnRing(opponent.x, opponent.y - 75, isFinal ? '#facc15' : '#ef4444');
            this._applySuperDamage(
              opponent,
              game,
              dmg,
              (isFinal ? 480 : 90) * this.facing,
              isFinal ? 0.55 : 0.22,
              isFinal
            );
            if (isFinal) game.triggerShake(14, 0.28);
          }
        } else {
          this.vx *= 0.85;
        }
      } else if (this.id === 'saptak') {
        // Helicopter Six: flaming cricket ball with golden trail
        if (this.superPhase === 0 && this.stateTimer >= 0.28) {
          this.superPhase = 1;
          game.audio.playBatCrack();
          game.spawnProjectile({
            owner: this,
            type: 'helicopter_six',
            x: this.x + this.facing * 48,
            y: this.y - 72,
            vx: this.facing * 920,
            vy: 0,
            gravity: 0,
            radius: 17,
            dmg: this.cfg.superDmg,
            knockback: 480,
            color: '#facc15',
            isSuper: true,
          });
        }
      } else if (this.id === 'anshu') {
        // Top-Bins Rocket: brief dribble then supersonic flaming football
        if (this.stateTimer < 0.32) {
          this.vx = this.facing * 140;
        } else if (this.superPhase === 0) {
          this.vx = 0;
          this.superPhase = 1;
          game.audio.playFootballKick();
          game.spawnProjectile({
            owner: this,
            type: 'top_bins_rocket',
            x: this.x + this.facing * 48,
            y: this.y - 54,
            vx: this.facing * 980,
            vy: -35,
            gravity: 0,
            radius: 20,
            dmg: this.cfg.superDmg,
            knockback: 500,
            color: '#fb923c',
            isSuper: true,
          });
        }
      } else if (this.id === 'rakshit') {
        // 2-Hour Flush: stink vortex -> wide turbo jet spray beam -> giant comical flush wave
        if (this.superPhase === 0 && this.stateTimer >= 0.25) {
          this.superPhase = 1;
          game.audio.playJetSpray(0.55);
          game.particles.burst(this.x, this.y - 70, '#4ade80', 18, 220, 'circle');
          if (Math.abs(opponent.x - this.x) < 420 && (opponent.x - this.x) * this.facing > -30) {
            this._applySuperDamage(opponent, game, 22, 320 * this.facing, 0.35, false);
          }
        } else if (this.superPhase === 1 && this.stateTimer >= 0.78) {
          this.superPhase = 2;
          game.audio.playFlushWave();
          game.triggerShake(12, 0.32);
          game.particles.burst(opponent.x, FLOOR_Y - 25, '#38bdf8', 24, 320, 'circle');
          if (Math.abs(opponent.x - this.x) < 560) {
            this._applySuperDamage(opponent, game, 23, 520 * this.facing, 0.55, true);
          }
        }
      }

      if (this.stateTimer >= this.stateDuration) {
        this.state = 'idle';
        this.stateTimer = 0;
        this.vx = 0;
      }
    }

    _applySuperDamage(opponent, game, dmg, knockbackX, hitstun, allowKO = true) {
      if (!opponent || opponent.state === 'ko') return;
      // Supers pierce most of block (still 25% reduced if blocking, but always hits hard)
      const blocked = opponent.state === 'block';
      const finalDmg = blocked ? Math.round(dmg * 0.75) : dmg;
      opponent.hp = Math.max(0, opponent.hp - finalDmg);
      opponent.vx = knockbackX;
      opponent.hitWhiteFrames = 2;
      opponent.state = 'hitstun';
      opponent.stateTimer = 0;
      opponent.stateDuration = hitstun;
      this.comboDisplayCount += 1;
      this.comboDisplayTimer = 1.5;

      game.audio.playHeavyHit();
      game.triggerHitStop(0.08);
      game.triggerShake(11, 0.22);
      game.spawnFloatingText(opponent.x, opponent.y - 134, `SUPER! -${finalDmg}`, '#facc15');
      game.particles.burst(opponent.x, opponent.y - 75, this.cfg.color, 18, 320, 'square');

      if (opponent.hp <= 0 && allowKO) {
        game.handleKO(this, opponent, true);
      }
    }

    draw(ctx, opponent) {
      // Soft oval ground shadow at FLOOR_Y (scales smaller when jumping)
      const airHeight = Math.max(0, FLOOR_Y - this.y);
      const shadowScale = Math.max(0.35, 1 - airHeight / 260);
      ctx.save();
      ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
      ctx.beginPath();
      ctx.ellipse(this.x, FLOOR_Y + 4, 30 * shadowScale, 8 * shadowScale, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      ctx.save();
      ctx.translate(this.x, this.y);

      // KO lie-down
      if (this.state === 'ko') {
        ctx.rotate(-this.facing * (Math.PI / 2));
        ctx.translate(-35 * this.facing, -20);
      }

      ctx.scale(this.facing, 1);

      // Bicycle kick flip for Anshu
      if (this.id === 'anshu' && this.state === 'heavy') {
        ctx.translate(0, -64);
        ctx.rotate(-this.stateTimer * 9);
        ctx.translate(0, 64);
      }

      // Idle breathing + Walk bob + Arjun stance weave
      const breathe = this.state === 'idle' ? Math.sin(this.animTime * 3.5) * 2 : 0;
      const bob = (this.state === 'walk' ? Math.sin(this.animTime * 16) * 4 : 0) + breathe;
      const legSwing = this.state === 'walk' ? Math.sin(this.animTime * 16) * 14 : 0;
      const weaveX = this.id === 'arjun' && this.state === 'idle' ? Math.sin(this.animTime * 5) * 4 : 0;
      ctx.translate(weaveX, 0);

      // 2-frame white flash on hit (zero ctx.filter overhead)
      const isWhiteFlash = this.hitWhiteFrames > 0;
      if (isWhiteFlash) this.hitWhiteFrames--;

      const outline = isWhiteFlash ? '#ffffff' : '#090d16';

      // Articulated Legs + Shoes with bold dark outlines
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      const drawLeg = (hipX, footX) => {
        const kneeX = (hipX + footX) / 2 + 4;
        const kneeY = -24 + bob * 0.5;
        ctx.strokeStyle = outline;
        ctx.lineWidth = 15;
        ctx.beginPath();
        ctx.moveTo(hipX, -45 + bob);
        ctx.lineTo(kneeX, kneeY);
        ctx.lineTo(footX, -5);
        ctx.stroke();

        ctx.strokeStyle = isWhiteFlash ? '#ffffff' : '#1e293b';
        ctx.lineWidth = 9;
        ctx.stroke();

        // Shoe
        ctx.fillStyle = isWhiteFlash ? '#ffffff' : '#0f172a';
        ctx.strokeStyle = outline;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.roundRect(footX - 6, -8, 16, 8, 3);
        ctx.fill();
        ctx.stroke();
      };

      drawLeg(-9, -12 - legSwing);
      drawLeg(9, 12 + legSwing);

      // Back arm
      ctx.strokeStyle = outline;
      ctx.lineWidth = 12;
      ctx.beginPath();
      ctx.moveTo(-12, -84 + bob);
      ctx.lineTo(-18, -62 + bob);
      ctx.stroke();
      ctx.strokeStyle = isWhiteFlash ? '#ffffff' : this.cfg.skin;
      ctx.lineWidth = 7;
      ctx.stroke();

      // Torso with bold dark outline & outfit accent stripe
      ctx.fillStyle = isWhiteFlash ? '#ffffff' : this.cfg.color;
      ctx.strokeStyle = outline;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(-20, -93 + bob, 40, 50, 7);
      ctx.fill();
      ctx.stroke();

      if (!isWhiteFlash) {
        ctx.fillStyle = this.cfg.accent;
        ctx.fillRect(-16, -88 + bob, 32, 6);
      }

      // Head with bold dark outline
      ctx.fillStyle = isWhiteFlash ? '#ffffff' : this.cfg.skin;
      ctx.strokeStyle = outline;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, -109 + bob, 16, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Hair silhouette
      ctx.fillStyle = isWhiteFlash ? '#ffffff' : '#0f172a';
      ctx.beginPath();
      ctx.arc(0, -113 + bob, 16.5, Math.PI * 0.92, Math.PI * 2.08);
      ctx.fill();

      // Eyes
      ctx.fillStyle = isWhiteFlash ? '#ffffff' : '#0f172a';
      ctx.fillRect(5, -112 + bob, 4, 4);

      // Arms & Fighter-Specific Props
      this._drawWeaponAndArm(ctx, bob, outline, isWhiteFlash);

      // Block shield visual
      if (this.state === 'block') {
        ctx.strokeStyle = '#93c5fd';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(16, -68 + bob, 32, -Math.PI * 0.45, Math.PI * 0.45);
        ctx.stroke();
      }

      ctx.restore();

      // Combo counter near attacker (fades out after 1.5s)
      if (this.comboDisplayCount >= 2 && this.comboDisplayTimer > 0) {
        ctx.save();
        ctx.globalAlpha = Math.min(1, this.comboDisplayTimer / 0.4);
        ctx.fillStyle = '#facc15';
        ctx.strokeStyle = '#000';
        ctx.lineWidth = 4;
        ctx.font = '900 22px system-ui, sans-serif';
        ctx.textAlign = 'center';
        const label = `${this.comboDisplayCount} HIT!`;
        ctx.strokeText(label, this.x, this.y - 148);
        ctx.fillText(label, this.x, this.y - 148);
        ctx.restore();
      }

      // World-space Super Visuals (Souvik lightning pillar / Rakshit beam & flush wave)
      if (this.state === 'super') {
        this._drawSuperVFX(ctx, opponent);
      }
    }

    _drawWeaponAndArm(ctx, bob, outline = '#090d16', isWhiteFlash = false) {
      const punchExt = this.state === 'light' || this.state === 'heavy' ? 26 : 0;

      // Front articulated arm with dark outline
      ctx.strokeStyle = outline;
      ctx.lineWidth = 13;
      ctx.beginPath();
      ctx.moveTo(6, -84 + bob);
      ctx.lineTo(16 + punchExt * 0.4, -77 + bob);
      ctx.lineTo(24 + punchExt, -72 + bob);
      ctx.stroke();

      ctx.strokeStyle = isWhiteFlash ? '#ffffff' : this.cfg.skin;
      ctx.lineWidth = 8;
      ctx.stroke();

      if (this.id === 'souvik') {
        // Glowing skull hovering & pulsing with purple aura
        const hoverY = Math.sin(this.animTime * 6) * 4;
        const pulseR = 14 + Math.sin(this.animTime * 8) * 3;
        const sx = 28 + punchExt;
        const sy = (this.state === 'super' ? -130 : -74 + bob) + hoverY;
        ctx.fillStyle = 'rgba(168, 85, 247, 0.45)';
        ctx.beginPath();
        ctx.arc(sx, sy, pulseR, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#f3e8ff';
        ctx.beginPath();
        ctx.arc(sx, sy, 8, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#581c87';
        ctx.fillRect(sx - 4, sy - 2, 2, 3);
        ctx.fillRect(sx + 2, sy - 2, 2, 3);
      } else if (this.id === 'atul') {
        // Old-style Indian Bhala (long spear) with tip gleam & jab smear arc
        const sx = 12 + punchExt;
        ctx.save();
        if (this.state === 'heavy') {
          ctx.translate(10, -72 + bob);
          ctx.rotate(this.stateTimer * 18);
          ctx.translate(-10, 72 - bob);
        }
        ctx.strokeStyle = '#92400e';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(sx - 34, -64 + bob);
        ctx.lineTo(sx + 68, -78 + bob);
        ctx.stroke();
        ctx.fillStyle = '#e2e8f0';
        ctx.beginPath();
        ctx.moveTo(sx + 84, -80 + bob);
        ctx.lineTo(sx + 66, -85 + bob);
        ctx.lineTo(sx + 66, -73 + bob);
        ctx.closePath();
        ctx.fill();

        // Saffron cloth tassel below spearhead
        ctx.fillStyle = '#f59e0b';
        ctx.beginPath();
        ctx.moveTo(sx + 64, -77 + bob);
        ctx.lineTo(sx + 56, -64 + bob);
        ctx.lineTo(sx + 67, -66 + bob);
        ctx.closePath();
        ctx.fill();

        if (this.state === 'light' || this.state === 'heavy') {
          ctx.fillStyle = '#fef08a';
          ctx.beginPath();
          ctx.arc(sx + 74, -79 + bob, 5, 0, Math.PI * 2);
          ctx.fill();
        }
        if (this.state === 'light' && this.stateTimer > 0.06) {
          ctx.strokeStyle = 'rgba(254, 240, 138, 0.75)';
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.moveTo(sx + 25, -80 + bob);
          ctx.lineTo(sx + 102, -80 + bob);
          ctx.stroke();
        }
        ctx.restore();
      } else if (this.id === 'arjun') {
        // Taped boxing fists + afterimage barrage during Champion Flurry
        ctx.fillStyle = '#f8fafc';
        ctx.beginPath();
        ctx.arc(24 + punchExt, -72 + bob, 8, 0, Math.PI * 2);
        ctx.fill();
        if (this.speedBoostTimer > 0) {
          ctx.strokeStyle = '#facc15';
          ctx.lineWidth = 2;
          ctx.stroke();
        }
        if (this.state === 'super') {
          ctx.fillStyle = 'rgba(239, 68, 68, 0.55)';
          for (let f = 0; f < 3; f++) {
            const fx = 34 + ((this.animTime * 260 + f * 24) % 58);
            const fy = -84 + f * 14;
            ctx.beginPath();
            ctx.arc(fx, fy, 7, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      } else if (this.id === 'saptak') {
        // Cricket bat with curved motion trail & Helicopter Six overhead spin
        ctx.save();
        ctx.translate(22 + punchExt * 0.4, -72 + bob);
        let batAngle = -0.45;
        if (this.state === 'light') batAngle = 0.9;
        else if (this.state === 'super' && this.stateTimer < 0.35) batAngle = this.stateTimer * 28;
        ctx.rotate(batAngle);
        ctx.fillStyle = '#eab308';
        ctx.fillRect(-4, -36, 9, 34);
        ctx.fillStyle = '#1e293b';
        ctx.fillRect(-2, -52, 4, 16);
        ctx.restore();
        if (this.state === 'light' || (this.state === 'super' && this.stateTimer < 0.35)) {
          ctx.strokeStyle = 'rgba(250, 204, 21, 0.65)';
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.arc(22, -72 + bob, 38, -1.1, 0.9);
          ctx.stroke();
        }
        // Red seam cricket ball in off-hand
        ctx.fillStyle = '#dc2626';
        ctx.beginPath();
        ctx.arc(-18, -62 + bob, 6, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#fef2f2';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(-22, -62 + bob);
        ctx.lineTo(-14, -62 + bob);
        ctx.stroke();
      } else if (this.id === 'anshu') {
        // Football at feet when idle + glowing charge ring on Super wind-up
        if (this.state === 'super' && this.stateTimer < 0.34) {
          ctx.strokeStyle = '#fb923c';
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.arc(26, -16, 18 + Math.sin(this.animTime * 30) * 4, 0, Math.PI * 2);
          ctx.stroke();
        }
        if (this.state === 'heavy') {
          ctx.strokeStyle = 'rgba(56, 189, 248, 0.65)';
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.arc(0, -64, 46, 0, Math.PI * 1.4);
          ctx.stroke();
        }
        if (this.state === 'idle' || this.state === 'walk') {
          ctx.fillStyle = '#f8fafc';
          ctx.beginPath();
          ctx.arc(26, -10, 10, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#0f172a';
          ctx.beginPath();
          ctx.arc(26, -10, 4, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (this.id === 'rakshit') {
        // Chrome handheld jet spray + coiled hose
        ctx.strokeStyle = '#94a3b8';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(10, -56 + bob, 9, 0, Math.PI * 1.5);
        ctx.stroke();
        ctx.fillStyle = '#e2e8f0';
        ctx.fillRect(20 + punchExt * 0.5, -78 + bob, 14, 7);
        ctx.fillStyle = '#991b1b';
        ctx.fillRect(18 + punchExt * 0.5, -73 + bob, 6, 10);
      }
    }

    _drawSuperVFX(ctx, opponent) {
      if (this.id === 'souvik' && opponent) {
        const ox = opponent.x;
        ctx.save();
        // Glowing purple ritual rings on floor beneath opponent
        ctx.strokeStyle = '#c084fc';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.ellipse(ox, FLOOR_Y - 2, 54, 14, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.ellipse(ox, FLOOR_Y - 2, 34, 8, 0, 0, Math.PI * 2);
        ctx.stroke();

        if (this.superPhase === 1) {
          ctx.fillStyle = 'rgba(168, 85, 247, 0.42)';
          ctx.fillRect(ox - 28, 0, 56, FLOOR_Y);
          ctx.strokeStyle = '#f3e8ff';
          ctx.lineWidth = 6;
          ctx.beginPath();
          ctx.moveTo(ox, 0);
          for (let y = 60; y < FLOOR_Y; y += 75) {
            ctx.lineTo(ox + (y % 150 === 60 ? 18 : -18), y);
          }
          ctx.lineTo(ox, FLOOR_Y);
          ctx.stroke();
          ctx.fillStyle = '#e9d5ff';
          ctx.font = 'bold 20px sans-serif';
          ctx.fillText('ᛟ ᚦ ᚱ', ox - 24, opponent.y - 140 - this.stateTimer * 30);
        }
        ctx.restore();
      } else if (this.id === 'atul') {
        ctx.save();
        if (this.stateTimer >= 0.2 && this.stateTimer <= 0.65) {
          ctx.strokeStyle = 'rgba(251, 191, 36, 0.75)';
          ctx.lineWidth = 3;
          for (let i = 0; i < 4; i++) {
            const ly = this.y - 40 - i * 24;
            ctx.beginPath();
            ctx.moveTo(this.x - this.facing * 20, ly);
            ctx.lineTo(this.x - this.facing * 120, ly);
            ctx.stroke();
          }
        }
        if (this.superPhase === 1) {
          ctx.fillStyle = 'rgba(249, 115, 22, 0.55)';
          ctx.beginPath();
          ctx.moveTo(this.x + this.facing * 80, this.y - 75);
          ctx.lineTo(this.x + this.facing * 145, this.y - 115);
          ctx.lineTo(this.x + this.facing * 145, this.y - 35);
          ctx.closePath();
          ctx.fill();
        }
        ctx.restore();
      } else if (this.id === 'arjun' && this.superHitsDone >= 5) {
        ctx.save();
        ctx.strokeStyle = 'rgba(250, 204, 21, 0.75)';
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.moveTo(this.x + this.facing * 45, FLOOR_Y - 30);
        ctx.lineTo(this.x + this.facing * 55, FLOOR_Y - 210);
        ctx.stroke();
        ctx.restore();
      } else if (this.id === 'rakshit') {
        if (opponent && this.stateTimer < 0.78) {
          ctx.save();
          ctx.strokeStyle = 'rgba(74, 222, 128, 0.65)';
          ctx.lineWidth = 4;
          for (let r = 0; r < 3; r++) {
            ctx.beginPath();
            ctx.ellipse(
              opponent.x,
              opponent.y - 55 - r * 24,
              36 + Math.sin(this.animTime * 12 + r) * 8,
              10,
              0,
              0,
              Math.PI * 2
            );
            ctx.stroke();
          }
          ctx.restore();
        }
        if (this.superPhase === 1) {
          const beamX = this.facing === 1 ? this.x + 30 : this.x - 450;
          ctx.fillStyle = 'rgba(103, 232, 249, 0.72)';
          ctx.fillRect(beamX, this.y - 84, 420, 32);
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(beamX, this.y - 74 + Math.sin(this.animTime * 45) * 3, 420, 12);
        } else if (this.superPhase === 2) {
          const waveProg = (this.stateTimer - 0.78) / 0.57;
          const waveX = this.x + this.facing * waveProg * 540;
          ctx.fillStyle = 'rgba(56, 189, 248, 0.78)';
          ctx.beginPath();
          ctx.arc(waveX, FLOOR_Y - 12, 72, Math.PI, 0);
          ctx.fill();
          ctx.fillStyle = '#e0f2fe';
          ctx.beginPath();
          ctx.arc(waveX + this.facing * 22, FLOOR_Y - 62, 24, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  }

  ns.ROSTER = ROSTER;
  ns.Fighter = Fighter;
  ns.FLOOR_Y = FLOOR_Y;
  ns.rectsOverlap = function (a, b) {
    return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  };
})(window.Room6Brawl = window.Room6Brawl || {});
