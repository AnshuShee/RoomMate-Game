import type { Fighter3D, FighterInput, Projectile3D } from './Fighter3D';

export type CpuDifficulty = 'easy' | 'normal' | 'hard';

export class AIController {
  private timer = 0;
  private intent: 'approach' | 'retreat' | 'block' | 'jump' | 'idle' = 'idle';
  private prev = { jump: false, light: false, heavy: false, grab: false, super: false };

  constructor(public difficulty: CpuDifficulty = 'normal') {}

  update(dt: number, ai: Fighter3D, player: Fighter3D, projectiles: Projectile3D[]): FighterInput {
    const s: FighterInput = {
      left: false, right: false, jump: false, crouch: false,
      light: false, heavy: false, grab: false, super: false,
      justJump: false, justLight: false, justHeavy: false, justGrab: false, justSuper: false,
    };

    if (ai.state === 'ko') return s;

    const dist = Math.abs(player.x - ai.x);
    const dir = player.x >= ai.x ? 1 : -1;
    const rate = this.difficulty === 'hard' ? 1.0 : this.difficulty === 'normal' ? 0.65 : 0.3;

    const incomingProj = projectiles.some(
      (p) => p.owner !== ai && Math.abs(p.mesh.position.x - ai.x) < 3.2 && (ai.x - p.mesh.position.x) * p.vx > 0
    );

    this.timer -= dt;
    if (this.timer <= 0) {
      this.timer = this.difficulty === 'hard' ? 0.11 : this.difficulty === 'normal' ? 0.2 : 0.4;
      const lowHp = ai.hp < ai.maxHp * 0.35;
      if (incomingProj && Math.random() < 0.78 * rate) {
        this.intent = Math.random() < 0.65 ? 'block' : 'jump';
      } else if ((player.state === 'light' || player.state === 'heavy') && dist < 2.3 && Math.random() < 0.62 * rate) {
        this.intent = 'block';
      } else if (dist > 2.1) {
        this.intent = 'approach';
      } else if (dist < 1.0 && Math.random() < (lowHp ? 0.42 : 0.25)) {
        this.intent = 'retreat';
      } else {
        this.intent = 'idle';
      }
    }

    if (this.intent === 'approach') {
      if (dir === 1) s.right = true;
      else s.left = true;
    } else if (this.intent === 'retreat' || this.intent === 'block') {
      // Holding back blocks in FightKaro style!
      if (dir === 1) s.left = true;
      else s.right = true;
    } else if (this.intent === 'jump') {
      s.jump = true;
      this.intent = 'approach';
    }

    if (ai.canAct) {
      if (ai.superMeter >= 100 && dist < 6.0 && Math.random() < 0.4 * rate) {
        s.super = true;
      } else if (dist < 1.4 && player.state === 'block' && Math.random() < 0.25 * rate) {
        s.grab = true;
      } else if (dist <= 1.85 + ai.cfg.reachBonus) {
        const roll = Math.random();
        if (roll < 0.16 * rate) s.light = true;
        else if (roll < 0.26 * rate) s.heavy = true;
      } else if (dist > 2.6 && ['souvik', 'saptak', 'anshu', 'rakshit'].includes(ai.id) && Math.random() < 0.05 * rate) {
        if (ai.id === 'anshu') s.light = true;
        else s.heavy = true;
      }
    }

    s.justJump = s.jump && !this.prev.jump;
    s.justLight = s.light && !this.prev.light;
    s.justHeavy = s.heavy && !this.prev.heavy;
    s.justGrab = s.grab && !this.prev.grab;
    s.justSuper = s.super && !this.prev.super;
    this.prev = { jump: s.jump, light: s.light, heavy: s.heavy, grab: s.grab, super: s.super };
    return s;
  }
}
