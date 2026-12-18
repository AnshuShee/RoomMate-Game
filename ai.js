(function (ns) {
  'use strict';

  class AIController {
    constructor(difficulty = 'normal') {
      this.difficulty = difficulty; // 'easy' | 'normal'
      this.decisionTimer = 0;
      this.currentIntent = 'idle'; // 'approach', 'retreat', 'block', 'idle'
      this.prevActions = { jump: false, light: false, heavy: false, super: false };
    }

    update(dt, aiFighter, playerFighter, projectiles) {
      const state = {
        left: false,
        right: false,
        jump: false,
        block: false,
        light: false,
        heavy: false,
        super: false,
        justJump: false,
        justLight: false,
        justHeavy: false,
        justSuper: false,
      };

      if (!aiFighter || !playerFighter || aiFighter.state === 'ko') {
        return state;
      }

      const isNormal = this.difficulty === 'normal';
      const dist = Math.abs(playerFighter.x - aiFighter.x);
      const dirToPlayer = playerFighter.x >= aiFighter.x ? 1 : -1;

      // Check incoming projectile threat
      const incomingProj = projectiles.find(
        (p) =>
          p.owner !== aiFighter &&
          Math.abs(p.x - aiFighter.x) < 220 &&
          (aiFighter.x - p.x) * p.vx > 0
      );

      this.decisionTimer -= dt;
      if (this.decisionTimer <= 0) {
        this.decisionTimer = isNormal ? 0.14 + Math.random() * 0.12 : 0.35 + Math.random() * 0.25;

        if (incomingProj && Math.random() < (isNormal ? 0.65 : 0.22)) {
          this.currentIntent = Math.random() < 0.65 ? 'block' : 'jump';
        } else if (playerFighter.isAttacking && dist < 135 && Math.random() < (isNormal ? 0.55 : 0.18)) {
          this.currentIntent = 'block';
        } else if (dist > 145) {
          this.currentIntent = Math.random() < 0.82 ? 'approach' : 'idle';
        } else if (dist < 65 && Math.random() < (isNormal ? 0.28 : 0.15)) {
          this.currentIntent = 'retreat';
        } else {
          this.currentIntent = 'fight';
        }
      }

      // Movement / Block based on intent
      if (this.currentIntent === 'approach') {
        if (dirToPlayer === 1) state.right = true;
        else state.left = true;
      } else if (this.currentIntent === 'retreat') {
        if (dirToPlayer === 1) state.left = true;
        else state.right = true;
      } else if (this.currentIntent === 'block') {
        state.block = true;
      } else if (this.currentIntent === 'jump') {
        state.jump = true;
        this.currentIntent = 'approach';
      }

      // Attacks
      if (aiFighter.canAct) {
        if (aiFighter.superMeter >= 100 && dist < 480 && Math.random() < (isNormal ? 0.35 : 0.15)) {
          state.super = true;
        } else if (dist <= 115 + aiFighter.cfg.reachBonus) {
          const atkRoll = Math.random();
          if (atkRoll < (isNormal ? 0.14 : 0.06)) {
            state.light = true;
          } else if (atkRoll < (isNormal ? 0.22 : 0.09)) {
            state.heavy = true;
          }
        } else if (
          dist > 180 &&
          ['souvik', 'saptak', 'anshu', 'rakshit'].includes(aiFighter.id) &&
          Math.random() < (isNormal ? 0.05 : 0.02)
        ) {
          if (aiFighter.id === 'anshu') state.light = true;
          else state.heavy = true;
        }
      }

      state.justJump = state.jump && !this.prevActions.jump;
      state.justLight = state.light && !this.prevActions.light;
      state.justHeavy = state.heavy && !this.prevActions.heavy;
      state.justSuper = state.super && !this.prevActions.super;

      this.prevActions.jump = state.jump;
      this.prevActions.light = state.light;
      this.prevActions.heavy = state.heavy;
      this.prevActions.super = state.super;

      return state;
    }
  }

  ns.AIController = AIController;
})(window.Room6Brawl = window.Room6Brawl || {});
