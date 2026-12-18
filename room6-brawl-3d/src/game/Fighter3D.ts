import * as THREE from 'three';
import type { FighterConfig, FighterId } from './Roster';
import type { AudioSystem } from './AudioSystem';
import type { Particles3D } from './Particles3D';
import { loadFighterCutouts, type FighterCutoutSet } from './AssetLoader';
import type { FighterSnapshot } from './OnlineManager';

export interface FighterInput {
  left: boolean;
  right: boolean;
  jump: boolean;
  crouch: boolean;
  light: boolean;
  heavy: boolean;
  grab: boolean;
  super: boolean;
  justJump: boolean;
  justLight: boolean;
  justHeavy: boolean;
  justGrab: boolean;
  justSuper: boolean;
}

export interface Projectile3D {
  mesh: THREE.Mesh;
  owner: Fighter3D;
  type: 'hex_orb' | 'cricket_bouncer' | 'helicopter_six' | 'anshu_curve' | 'top_bins_rocket' | 'jet_spray';
  vx: number;
  vy: number;
  gravity: number;
  bounces: boolean;
  radius: number;
  dmg: number;
  knockback: number;
  isHeavy: boolean;
  isSuper: boolean;
  color: number;
}

export interface GameHooks {
  audio: AudioSystem;
  particles: Particles3D;
  spawnProjectile: (p: Projectile3D) => void;
  triggerHitStop: (dur: number) => void;
  triggerShake: (mag: number, dur: number) => void;
  triggerSuperCue: (f: Fighter3D) => void;
  setArenaDim: (dim: boolean, hex?: number) => void;
  onNews: (text: string) => void;
  onFloatingTag: (x: number, y: number, text: string, color: string) => void;
  onCombo: (playerNum: 1 | 2, count: number, moveName: string) => void;
  onKO: (winner: Fighter3D, loser: Fighter3D) => void;
}

export type FighterState =
  | 'idle'
  | 'walk'
  | 'jump'
  | 'crouch'
  | 'block'
  | 'light'
  | 'heavy'
  | 'grab'
  | 'super'
  | 'hitstun'
  | 'ko';

interface Afterimage {
  mesh: THREE.Mesh;
  life: number;
}

const GRAVITY = 24;
const JUMP_VEL = 9.4;
const STAGE_MIN_X = -6.8;
const STAGE_MAX_X = 6.8;

export class Fighter3D {
  public readonly cfg: FighterConfig;
  public readonly id: FighterId;
  public readonly playerNum: 1 | 2;
  public readonly group = new THREE.Group();

  public x: number;
  public y = 0;
  public vx = 0;
  public vy = 0;
  public facing: 1 | -1;

  public hp = 100;
  public superMeter = 0;
  public state: FighterState = 'idle';
  public stateTimer = 0;
  public stateDuration = 0;
  public blockStartTimer = 0;
  public speedBoostTimer = 0;

  private attackHitApplied = false;
  private superPhase = 0;
  private superHitsDone = 0;
  private comboCount = 0;
  private comboWindow = 0;
  private displayCombo = 0;
  private animTime = 0;
  private hitWhiteFrames = 0;
  private landSquashTimer = 0;
  private afterimageCooldown = 0;

  private spriteMesh!: THREE.Mesh;
  private spriteMat!: THREE.MeshStandardMaterial;
  private shadowMesh!: THREE.Mesh;
  private shieldMesh!: THREE.Mesh;
  private handRigGroup = new THREE.Group();
  private propPivot = new THREE.Group();
  private offHandPivot = new THREE.Group();
  private cutouts: FighterCutoutSet | null = null;
  private afterimages: Afterimage[] = [];
  private vfxGroup = new THREE.Group();
  private scene: THREE.Scene;
  private disposed = false;

  constructor(scene: THREE.Scene, cfg: FighterConfig, playerNum: 1 | 2, startX: number) {
    this.scene = scene;
    this.cfg = cfg;
    this.id = cfg.id;
    this.playerNum = playerNum;
    this.x = startX;
    this.facing = playerNum === 1 ? 1 : -1;

    this.buildBillboard();
    this.group.position.set(this.x, 0, 0.4);
    scene.add(this.group);
    scene.add(this.vfxGroup);

    loadFighterCutouts(this.cfg).then((set) => {
      if (this.disposed) return;
      this.cutouts = set;
      this.spriteMat.map = set.idle;
      this.spriteMat.needsUpdate = true;
    });
  }

  dispose(): void {
    this.disposed = true;
    this.scene.remove(this.group);
    this.scene.remove(this.vfxGroup);
    for (const a of this.afterimages) this.scene.remove(a.mesh);
    this.afterimages = [];
  }

  private buildBillboard(): void {
    // Soft ground contact shadow blob
    this.shadowMesh = new THREE.Mesh(
      new THREE.CircleGeometry(0.55, 16),
      new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.46, depthWrite: false })
    );
    this.shadowMesh.rotation.x = -Math.PI / 2;
    this.shadowMesh.position.y = 0.02;
    this.group.add(this.shadowMesh);

    // 2.5D Cutout Plane lit by the 3D hostel room
    this.spriteMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      alphaTest: 0.15,
      transparent: true,
      side: THREE.DoubleSide,
      roughness: 0.68,
      metalness: 0.04,
    });
    this.spriteMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 2.08), this.spriteMat);
    this.spriteMesh.position.y = 1.04;
    this.spriteMesh.castShadow = true;
    this.group.add(this.spriteMesh);

    // Block energy arc
    this.shieldMesh = new THREE.Mesh(
      new THREE.RingGeometry(0.65, 0.78, 18),
      new THREE.MeshBasicMaterial({ color: 0x93c5fd, transparent: true, opacity: 0.55, side: THREE.DoubleSide })
    );
    this.shieldMesh.position.set(0.3, 1.05, 0.15);
    this.shieldMesh.visible = false;
    this.group.add(this.shieldMesh);

    // Separate 3D Hand / Prop Rig Layer (independent of 2.5D body plane)
    this.handRigGroup.position.set(0, 1.05, 0.14);
    this.handRigGroup.add(this.propPivot, this.offHandPivot);
    this.group.add(this.handRigGroup);
    this.buildPropRig();
  }

  private buildPropRig(): void {
    if (this.id === 'souvik') {
      const aura = new THREE.Mesh(
        new THREE.SphereGeometry(0.2, 10, 10),
        new THREE.MeshBasicMaterial({ color: 0xa855f7, transparent: true, opacity: 0.35 })
      );
      const skull = new THREE.Mesh(
        new THREE.SphereGeometry(0.13, 10, 10),
        new THREE.MeshStandardMaterial({ color: 0xf3e8ff, emissive: 0x581c87, emissiveIntensity: 0.4 })
      );
      this.propPivot.add(aura, skull);
    } else if (this.id === 'atul') {
      const shaft = new THREE.Mesh(
        new THREE.CylinderGeometry(0.025, 0.025, 1.85, 6),
        new THREE.MeshStandardMaterial({ color: 0x92400e })
      );
      shaft.rotation.z = Math.PI / 2;
      shaft.position.x = 0.2;
      const tip = new THREE.Mesh(
        new THREE.ConeGeometry(0.075, 0.24, 6),
        new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.8, roughness: 0.2 })
      );
      tip.rotation.z = -Math.PI / 2;
      tip.position.x = 1.15;
      const tassel = new THREE.Mesh(
        new THREE.ConeGeometry(0.06, 0.18, 6),
        new THREE.MeshBasicMaterial({ color: 0xf97316 })
      );
      tassel.position.set(0.95, -0.09, 0);
      this.propPivot.add(shaft, tip, tassel);
    } else if (this.id === 'arjun') {
      const fistMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.5 });
      const rFist = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 10), fistMat);
      const lFist = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 10), fistMat);
      this.propPivot.add(rFist);
      this.offHandPivot.add(lFist);
    } else if (this.id === 'saptak') {
      const bat = new THREE.Mesh(
        new THREE.BoxGeometry(0.11, 0.88, 0.05),
        new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.5 })
      );
      bat.position.y = 0.35;
      const handle = new THREE.Mesh(
        new THREE.CylinderGeometry(0.03, 0.03, 0.28, 6),
        new THREE.MeshStandardMaterial({ color: 0x1e293b })
      );
      handle.position.y = -0.15;
      this.propPivot.add(bat, handle);

      const ball = new THREE.Mesh(
        new THREE.SphereGeometry(0.075, 8, 8),
        new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.4 })
      );
      this.offHandPivot.add(ball);
    } else if (this.id === 'anshu') {
      const ball = new THREE.Mesh(
        new THREE.SphereGeometry(0.16, 10, 10),
        new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.5 })
      );
      this.propPivot.add(ball);
    } else if (this.id === 'rakshit') {
      const nozzle = new THREE.Mesh(
        new THREE.CylinderGeometry(0.04, 0.04, 0.26, 8),
        new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.85, roughness: 0.18 })
      );
      nozzle.rotation.z = Math.PI / 2;
      const hose = new THREE.Mesh(
        new THREE.TorusGeometry(0.11, 0.018, 6, 12),
        new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.6 })
      );
      hose.position.set(-0.08, -0.1, 0);
      this.propPivot.add(nozzle, hose);
    }
  }

  get isGrounded(): boolean {
    return this.y <= 0.001;
  }

  get canAct(): boolean {
    return this.state === 'idle' || this.state === 'walk' || this.state === 'jump' || this.state === 'crouch' || this.state === 'block';
  }

  addSuper(amount: number): void {
    this.superMeter = Math.min(100, this.superMeter + amount);
  }

  applyRemoteSnapshot(snap: FighterSnapshot, dt: number): void {
    this.animTime += dt;
    const lerpT = Math.min(1, dt * 18);
    this.x += (snap.x - this.x) * lerpT;
    this.y += (snap.y - this.y) * lerpT;
    this.vx = snap.vx;
    this.vy = snap.vy;
    this.facing = snap.facing;
    if (snap.hp < this.hp) {
      this.hitWhiteFrames = 2;
    }
    this.hp = snap.hp;
    this.superMeter = snap.superMeter;
    this.state = snap.state;
    this.stateTimer = snap.stateTimer;
    this.group.position.set(this.x, this.y, 0.4);
    const s = Math.max(0.35, 1 - this.y / 3.5);
    this.shadowMesh.scale.setScalar(s);
    this.shadowMesh.position.y = -this.y + 0.02;
    this.animateBillboard();
  }

  private spawnAfterimage(color: number): void {
    if (!this.spriteMat.map) return;
    const mat = new THREE.MeshBasicMaterial({
      map: this.spriteMat.map,
      color,
      transparent: true,
      opacity: 0.45,
      alphaTest: 0.15,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const ghost = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 2.08), mat);
    ghost.position.set(this.x, this.y + 1.04, 0.35);
    ghost.scale.x = this.facing;
    ghost.rotation.z = this.spriteMesh.rotation.z;
    this.scene.add(ghost);
    this.afterimages.push({ mesh: ghost, life: 0.22 });
  }

  update(dt: number, input: FighterInput, opponent: Fighter3D, hooks: GameHooks): void {
    this.animTime += dt;
    if (this.landSquashTimer > 0) this.landSquashTimer = Math.max(0, this.landSquashTimer - dt);
    if (this.afterimageCooldown > 0) this.afterimageCooldown -= dt;

    // Update afterimage trails
    for (let i = this.afterimages.length - 1; i >= 0; i--) {
      const a = this.afterimages[i];
      a.life -= dt;
      if (a.life <= 0) {
        this.scene.remove(a.mesh);
        this.afterimages.splice(i, 1);
      } else {
        (a.mesh.material as THREE.MeshBasicMaterial).opacity = (a.life / 0.22) * 0.45;
      }
    }

    if (this.comboWindow > 0) {
      this.comboWindow -= dt;
      if (this.comboWindow <= 0) {
        this.comboCount = 0;
        this.displayCombo = 0;
      }
    }
    if (this.speedBoostTimer > 0) this.speedBoostTimer -= dt;

    // 2-frame white emissive hit-flash
    if (this.hitWhiteFrames > 0) {
      this.spriteMat.emissive.setHex(0xffffff);
      this.spriteMat.emissiveIntensity = 1.4;
      this.hitWhiteFrames--;
    } else {
      this.spriteMat.emissive.setHex(0x000000);
      this.spriteMat.emissiveIntensity = 0;
    }

    if (this.canAct) {
      this.facing = opponent.x >= this.x ? 1 : -1;
    }

    // Rakshit Passive: Stall Power
    if (this.id === 'rakshit' && this.state !== 'ko' && this.state !== 'hitstun') {
      if (this.state === 'block' || (this.state === 'idle' && Math.abs(this.vx) < 0.1)) {
        const prev = this.superMeter;
        this.addSuper(dt * 5.2);
        if (prev < 100 && this.superMeter >= 100) {
          hooks.audio.playStallReadyMeme();
          hooks.onNews('RAKSHIT: RUKO ZARA, SABAR KARO! (STALL POWER FULL!)');
        }
      }
    }

    if (this.state === 'ko') {
      this.vx *= 0.88;
      this.applyPhysics(dt, hooks);
      this.animateBillboard();
      return;
    }

    if (this.state === 'hitstun') {
      this.stateTimer += dt;
      this.vx *= 0.88;
      if (this.stateTimer >= this.stateDuration) {
        this.state = this.isGrounded ? 'idle' : 'jump';
        this.stateTimer = 0;
      }
      this.applyPhysics(dt, hooks);
      this.animateBillboard();
      return;
    }

    if (this.state === 'light' || this.state === 'heavy' || this.state === 'grab') {
      this.updateAttackState(dt, opponent, hooks);
      this.applyPhysics(dt, hooks);
      this.animateBillboard();
      return;
    }

    if (this.state === 'super') {
      if (this.afterimageCooldown <= 0) {
        this.spawnAfterimage(this.cfg.color);
        this.afterimageCooldown = 0.07;
      }
      this.updateSuperState(dt, opponent, hooks);
      this.applyPhysics(dt, hooks);
      this.animateBillboard();
      return;
    }

    // Actionable states
    if (input.justSuper && this.superMeter >= 100 && this.isGrounded) {
      this.startSuper(hooks);
      return;
    }

    if (input.justGrab && this.isGrounded) {
      this.state = 'grab';
      this.stateTimer = 0;
      this.stateDuration = 0.36;
      this.attackHitApplied = false;
      this.vx = 0;
      return;
    }

    if (input.justHeavy) {
      this.startHeavy(hooks);
      return;
    }

    if (input.justLight) {
      this.startLight(hooks);
      return;
    }

    // Hold Back to Block when opponent is attacking
    const holdingBack = (this.facing === 1 && input.left && !input.right) || (this.facing === -1 && input.right && !input.left);
    const opponentAttacking =
      opponent.state === 'light' ||
      opponent.state === 'heavy' ||
      opponent.state === 'super' ||
      opponent.state === 'grab';
    if (holdingBack && opponentAttacking && Math.abs(opponent.x - this.x) < 4.5 && this.isGrounded) {
      if (this.state !== 'block') this.blockStartTimer = 0;
      this.blockStartTimer += dt;
      this.state = 'block';
      this.vx = -this.facing * this.cfg.speed * 0.4;
      this.applyPhysics(dt, hooks);
      this.animateBillboard();
      return;
    }

    if (input.crouch && this.isGrounded) {
      this.state = 'crouch';
      this.vx = 0;
      this.applyPhysics(dt, hooks);
      this.animateBillboard();
      return;
    }

    const spd = this.cfg.speed * (this.speedBoostTimer > 0 ? 1.35 : 1);
    if (input.left && !input.right) this.vx = -spd;
    else if (input.right && !input.left) this.vx = spd;
    else this.vx = 0;

    if (input.justJump && this.isGrounded) {
      this.vy = JUMP_VEL;
      this.state = 'jump';
      hooks.audio.playJump();
    } else if (this.isGrounded) {
      this.state = Math.abs(this.vx) > 0.1 ? 'walk' : 'idle';
    } else {
      this.state = 'jump';
    }

    this.applyPhysics(dt, hooks);
    this.animateBillboard();
  }

  private applyPhysics(dt: number, hooks: GameHooks): void {
    const wasGrounded = this.isGrounded;
    this.x += this.vx * dt;
    this.vy -= GRAVITY * dt;
    this.y += this.vy * dt;
    if (this.y <= 0) {
      this.y = 0;
      this.vy = 0;
      if (!wasGrounded) {
        this.landSquashTimer = 0.14;
        hooks.particles.burst(this.x, 0.08, 0.4, 0xd6d3d1, 5, 2.5);
      }
    }
    this.x = Math.max(STAGE_MIN_X, Math.min(STAGE_MAX_X, this.x));
    this.group.position.set(this.x, this.y, 0.4);

    const s = Math.max(0.35, 1 - this.y / 3.5);
    this.shadowMesh.scale.setScalar(s);
    this.shadowMesh.position.y = -this.y + 0.02;
  }

  private easePhase(t: number): number {
    const c = Math.max(0, Math.min(1, t));
    if (this.id === 'souvik') {
      return c * c * (3 - 2 * c); // Smooth mystical float
    }
    if (this.id === 'saptak') {
      return 1 - Math.pow(1 - c, 3); // Rotational whip
    }
    if (this.id === 'anshu') {
      return Math.sin(c * Math.PI * 0.5); // Bouncy athletic arc
    }
    if (this.id === 'rakshit') {
      return Math.min(1, c * 1.15); // Pressurized snap
    }
    return c; // Snappy linear for Atul & Arjun
  }

  private animateBillboard(): void {
    // Pose swap texture across all 6 optional pose PNGs
    if (this.cutouts) {
      let tex = this.cutouts.idle;
      if (this.state === 'super') tex = this.cutouts.super;
      else if (this.state === 'light') tex = this.cutouts.light;
      else if (this.state === 'heavy' || this.state === 'grab') tex = this.cutouts.heavy;
      else if (this.state === 'block' || this.state === 'crouch') tex = this.cutouts.block;
      else if (this.state === 'hitstun' || this.state === 'ko') tex = this.cutouts.hit;
      if (this.spriteMat.map !== tex) {
        this.spriteMat.map = tex;
        this.spriteMat.needsUpdate = true;
      }
    }

    let scaleX = 1;
    let scaleY = 1;
    let rotZ = 0;
    let rotY = 0;
    let offsetY = 1.04;
    let offsetX = 0;

    this.shieldMesh.visible = this.state === 'block';
    this.shieldMesh.position.x = this.facing * 0.42;

    if (this.state === 'ko') {
      rotZ = -this.facing * (Math.PI / 2);
      offsetY = 0.38;
    } else if (this.state === 'crouch') {
      scaleY = 0.72;
      scaleX = 1.1;
      offsetY = 0.75;
    } else if (this.state === 'hitstun') {
      rotZ = this.facing * 0.22;
      offsetY = 1.04 + Math.sin(this.animTime * 28) * 0.04;
    } else if (this.state === 'light' || this.state === 'heavy' || this.state === 'grab') {
      const prog = this.stateDuration > 0 ? this.stateTimer / this.stateDuration : 0.5;
      // 3-phase timing: Anticipation (0..0.28) -> Active (0.28..0.72) -> Recovery (0.72..1.0)
      if (prog < 0.28) {
        const e = this.easePhase(prog / 0.28);
        rotZ = this.facing * 0.14 * e;
        offsetX = -this.facing * 0.12 * e;
      } else if (prog < 0.72) {
        const e = this.easePhase((prog - 0.28) / 0.44);
        if (this.id === 'arjun' && this.state === 'light') {
          rotY = this.facing * 0.35 * Math.sin(e * Math.PI); // Torso twist on jab-cross
          offsetX = this.facing * 0.22 * e;
        } else if (this.id === 'saptak' && this.state === 'light') {
          rotZ = -this.facing * 0.18 * e;
          rotY = -this.facing * 0.28 * e;
        } else if (this.id === 'anshu' && this.state === 'heavy') {
          rotZ = -this.facing * this.stateTimer * 11; // Airborne bicycle-kick flip
        } else if (this.id === 'rakshit' && this.state === 'heavy') {
          offsetX = -this.facing * 0.06 + Math.sin(this.animTime * 65) * 0.03; // Water pressure micro-recoil
        } else {
          rotZ = -this.facing * 0.18 * e;
          offsetX = this.facing * 0.28 * e;
          scaleX = 1.06;
        }
      } else {
        const rec = 1 - this.easePhase((prog - 0.72) / 0.28);
        rotZ = -this.facing * 0.12 * rec;
        offsetX = this.facing * 0.14 * rec;
      }
    } else if (this.state === 'super') {
      const prog = this.stateDuration > 0 ? this.stateTimer / this.stateDuration : 0.5;
      if (this.id === 'souvik') {
        if (prog < 0.42) {
          rotZ = this.facing * 0.24; // Dramatic backward lean raising skull
        } else {
          rotZ = -this.facing * 0.18; // Slams hand straight downward
        }
      } else if (this.id === 'atul') {
        if (prog < 0.2) {
          scaleY = 0.82; // Low crouched wind-up
          rotZ = this.facing * 0.16;
        } else if (prog < 0.65) {
          rotZ = -this.facing * 0.26; // High-speed horizontal lunge
          scaleX = 1.14;
        } else {
          rotZ = this.facing * 0.08; // Recoil stop
        }
      } else if (this.id === 'arjun') {
        if (prog < 0.7) {
          offsetY = 1.04 - Math.abs(Math.sin(this.animTime * 24)) * 0.08;
          rotY = Math.sin(this.animTime * 28) * 0.35; // Bobbing flurry
        } else {
          scaleY = 1.15; // Deep dip -> leaping uppercut
          rotZ = -this.facing * 0.18;
        }
      } else if (this.id === 'saptak') {
        rotY = this.facing * prog * Math.PI * 2; // Full body rotational torque
        scaleX = 1.08;
      } else if (this.id === 'anshu') {
        if (prog < 0.2) {
          offsetX = -this.facing * 0.2; // Quick step-back hop
          offsetY = 1.14;
        } else if (prog < 0.35) {
          rotZ = this.facing * 0.24; // Deep kicking-leg wind-up
        } else {
          rotZ = -this.facing * 0.28; // Forceful follow-through leaning forward
          offsetX = this.facing * 0.25;
        }
      } else if (this.id === 'rakshit') {
        if (prog < 0.25) {
          rotZ = this.facing * 0.12; // Hold-back during stink vortex
        } else if (prog < 0.78) {
          offsetX = -this.facing * 0.08 + Math.sin(this.animTime * 60) * 0.03; // Bracing against turbo spray
        } else {
          rotZ = -this.facing * 0.22; // Throws arms forward for flush wave
        }
      }
    } else if (this.state === 'jump') {
      scaleY = 1.12;
      scaleX = 0.92;
    } else if (this.state === 'walk') {
      rotZ = -this.facing * 0.09;
      offsetY = 1.04 + Math.abs(Math.sin(this.animTime * 11)) * 0.08;
    } else {
      const breath = Math.sin(this.animTime * 3.5);
      scaleY = 1 + breath * 0.025;
      offsetY = 1.04 + breath * 0.025;
    }

    if (this.landSquashTimer > 0) {
      scaleY *= 0.84;
      scaleX *= 1.14;
      offsetY *= 0.86;
    }

    this.spriteMesh.scale.set(this.facing * scaleX, scaleY, 1);
    this.spriteMesh.rotation.set(0, rotY, rotZ);
    this.spriteMesh.position.set(offsetX, offsetY, 0);

    this.animatePropRig(offsetX, offsetY);
  }

  private animatePropRig(bodyOffX: number, bodyOffY: number): void {
    this.handRigGroup.visible = this.state !== 'ko';
    this.handRigGroup.position.set(bodyOffX, bodyOffY, 0.14);
    this.handRigGroup.scale.x = this.facing;

    // Reset pivots
    this.propPivot.position.set(0.38, 0.05, 0);
    this.propPivot.rotation.set(0, 0, 0);
    this.offHandPivot.position.set(0.22, 0.05, 0.05);
    this.offHandPivot.rotation.set(0, 0, 0);

    const prog = this.stateDuration > 0 ? Math.min(1, this.stateTimer / this.stateDuration) : 0;

    if (this.id === 'souvik') {
      // Floating skull bob with wrist rotation
      this.propPivot.position.set(0.42, 0.12 + Math.sin(this.animTime * 5) * 0.06, 0.04);
      this.propPivot.rotation.y = this.animTime * 2.2;
      if (this.state === 'light' || this.state === 'heavy') {
        this.propPivot.position.x = prog < 0.28 ? 0.2 : 0.72;
      } else if (this.state === 'super') {
        if (prog < 0.42) {
          // Spinning circle high above head during freeze-frame/wind-up
          const a = prog * 18;
          this.propPivot.position.set(Math.cos(a) * 0.35, 0.95 + Math.sin(a) * 0.15, 0.08);
        } else {
          // Slams hand straight downward
          this.propPivot.position.set(0.45, -0.55, 0.08);
        }
      }
    } else if (this.id === 'atul') {
      // Two-point linear spear guard
      this.propPivot.position.set(0.28, 0.02, 0.05);
      if (this.state === 'light') {
        this.propPivot.position.x = prog < 0.28 ? -0.05 : prog < 0.72 ? 0.85 : 0.35;
      } else if (this.state === 'heavy') {
        // Wide horizontal spear sweep arc
        this.propPivot.rotation.y = prog < 0.28 ? -1.1 : -1.1 + ((prog - 0.28) / 0.72) * 2.4;
      } else if (this.state === 'super') {
        this.propPivot.position.set(prog < 0.2 ? 0.1 : 0.78, prog < 0.2 ? 0.16 : 0.05, 0.06);
      }
    } else if (this.id === 'arjun') {
      // Tight alternating chin-level boxing weave
      const weave = Math.sin(this.animTime * 8) * 0.06;
      this.propPivot.position.set(0.42, 0.26 + weave, 0.04);
      this.offHandPivot.position.set(0.26, 0.28 - weave, 0.08);
      if (this.state === 'light') {
        // Alternating left/right jab-cross
        if (prog < 0.5) this.offHandPivot.position.x = 0.82;
        else this.propPivot.position.x = 0.88;
      } else if (this.state === 'heavy') {
        // Sweeping side hook
        const arc = prog < 0.28 ? -0.8 : ((prog - 0.28) / 0.72) * 1.4;
        this.propPivot.position.set(0.45 + Math.cos(arc) * 0.45, 0.25, Math.sin(arc) * 0.35);
      } else if (this.state === 'super') {
        if (prog < 0.72) {
          this.propPivot.position.x = 0.55 + Math.sin(this.animTime * 42) * 0.38;
          this.offHandPivot.position.x = 0.55 - Math.sin(this.animTime * 42) * 0.38;
        } else {
          // Vertical leaping uppercut arc
          this.propPivot.position.set(0.55, 0.75, 0.08);
        }
      }
    } else if (this.id === 'saptak') {
      // High-elbow cricket stance
      this.propPivot.position.set(0.28, 0.14, 0.05);
      this.propPivot.rotation.z = 0.55;
      this.offHandPivot.position.set(0.45, 0.05, 0.06);
      if (this.state === 'light') {
        // Back-lift curved bat swing
        this.propPivot.rotation.z = prog < 0.28 ? 1.35 : 1.35 - ((prog - 0.28) / 0.72) * 2.75;
      } else if (this.state === 'heavy') {
        // Side-arm bowler wrist flick
        this.offHandPivot.position.set(prog < 0.28 ? -0.2 : 0.75, 0.35, 0.08);
      } else if (this.state === 'super') {
        // Dramatic overhead circular helicopter bat whip
        this.propPivot.position.set(0.25, 0.45, 0.08);
        this.propPivot.rotation.z = -prog * Math.PI * 4.5;
      }
    } else if (this.id === 'anshu') {
      // Football at planted feet
      this.propPivot.position.set(0.38, -0.84, 0.06);
      if (this.state === 'light' || this.state === 'super') {
        this.propPivot.position.x = prog < 0.32 ? 0.32 : 0.72;
      }
    } else if (this.id === 'rakshit') {
      // Chrome handheld jet spray ready stance
      this.propPivot.position.set(0.42, 0.05, 0.06);
      if (this.state === 'light') {
        this.propPivot.position.x = prog < 0.28 ? 0.2 : 0.78;
      } else if (this.state === 'heavy') {
        // Extended straight out with rapid micro-recoil jitter
        this.propPivot.position.set(0.68 + Math.sin(this.animTime * 75) * 0.04, 0.08, 0.06);
      } else if (this.state === 'super') {
        if (prog >= 0.25 && prog < 0.78) {
          // Wide two-handed sweeping nozzle motion
          this.propPivot.position.set(0.65, 0.08 + Math.sin(this.animTime * 16) * 0.22, 0.08);
          this.propPivot.rotation.z = Math.sin(this.animTime * 16) * 0.25;
        } else if (prog >= 0.78) {
          this.propPivot.position.set(0.85, 0.15, 0.08);
        }
      }
    }
  }

  private startLight(hooks: GameHooks): void {
    this.state = 'light';
    this.stateTimer = 0;
    this.stateDuration = this.id === 'arjun' ? 0.22 : 0.28;
    this.attackHitApplied = false;
    this.vx *= 0.2;
    if (this.id === 'atul') hooks.audio.playSpearWhoosh();
    else if (this.id === 'saptak') hooks.audio.playBatCrack();
    else if (this.id === 'anshu') hooks.audio.playFootballKick();
  }

  private startHeavy(hooks: GameHooks): void {
    this.state = 'heavy';
    this.stateTimer = 0;
    this.stateDuration = 0.45;
    this.attackHitApplied = false;
    this.vx = 0;
    if (this.id === 'souvik') hooks.audio.playHexHum();
    else if (this.id === 'atul') hooks.audio.playSpearWhoosh();
    else if (this.id === 'saptak') hooks.audio.playBatCrack();
    else if (this.id === 'anshu') {
      if (this.isGrounded) {
        this.vy = 5.6;
        this.vx = this.facing * 3.4;
      }
      hooks.audio.playFootballKick();
    } else if (this.id === 'rakshit') {
      hooks.audio.playJetSpray(0.26);
    }
  }

  private updateAttackState(dt: number, opponent: Fighter3D, hooks: GameHooks): void {
    this.stateTimer += dt;
    if (!this.attackHitApplied && this.stateTimer / this.stateDuration >= 0.35) {
      this.attackHitApplied = true;

      if (this.state === 'grab') {
        if (Math.abs(opponent.x - this.x) < 1.55 && Math.abs(opponent.y - this.y) < 1.2) {
          hooks.audio.playGrab();
          this.applyHit(opponent, hooks, 12, 5.5 * this.facing, 0.35, true, true);
          hooks.onNews(`${this.cfg.shortName} GRABS ${opponent.cfg.shortName} AND THROWS THEM ACROSS ROOM 6!`);
        }
      } else if (this.state === 'light') {
        if (this.id === 'anshu' && Math.abs(opponent.x - this.x) > 1.8) {
          hooks.spawnProjectile(this.makeProj('anshu_curve', this.x + this.facing * 0.6, 0.55, this.facing * 8.5, 2.2, 6.5, false, 0.22, this.cfg.lightDmg, 3.0, false, false, 0x38bdf8));
        } else {
          const reach = 1.65 + this.cfg.reachBonus;
          if (Math.abs(opponent.x - this.x) <= reach && (opponent.x - this.x) * this.facing >= -0.2 && Math.abs(opponent.y - this.y) < 1.2) {
            this.applyHit(opponent, hooks, this.cfg.lightDmg, 3.2 * this.facing, 0.2, false, false);
          }
        }
      } else if (this.state === 'heavy') {
        if (this.id === 'souvik') {
          hooks.spawnProjectile(this.makeProj('hex_orb', this.x + this.facing * 0.7, 1.1, this.facing * 7.8, 0, 0, false, 0.28, this.cfg.heavyDmg, 4.5, true, false, 0xa855f7));
        } else if (this.id === 'saptak') {
          hooks.spawnProjectile(this.makeProj('cricket_bouncer', this.x + this.facing * 0.7, 1.1, this.facing * 9.0, -2.5, 14, true, 0.16, this.cfg.heavyDmg, 4.2, true, false, 0xdc2626));
        } else if (this.id === 'rakshit') {
          hooks.spawnProjectile(this.makeProj('jet_spray', this.x + this.facing * 0.8, 1.05, this.facing * 11.2, 0, 0, false, 0.25, this.cfg.heavyDmg, 4.8, true, false, 0x67e8f9));
          hooks.particles.burst(this.x + this.facing * 0.8, 1.05, 0.4, 0xcffafe, 8, 3.5);
          hooks.particles.spawnFloorMark(this.x + this.facing * 1.4, 0.4, 0x38bdf8, 0.9);
        } else {
          const reach = 1.85 + this.cfg.reachBonus;
          if (Math.abs(opponent.x - this.x) <= reach && (opponent.x - this.x) * this.facing >= -0.2 && Math.abs(opponent.y - this.y) < 1.3) {
            this.applyHit(opponent, hooks, this.cfg.heavyDmg, 5.2 * this.facing, 0.34, true, false);
          }
        }
      }
    }

    if (this.stateTimer >= this.stateDuration) {
      this.state = this.isGrounded ? 'idle' : 'jump';
      this.stateTimer = 0;
    }
  }

  private makeProj(
    type: Projectile3D['type'],
    x: number,
    y: number,
    vx: number,
    vy: number,
    gravity: number,
    bounces: boolean,
    radius: number,
    dmg: number,
    knockback: number,
    isHeavy: boolean,
    isSuper: boolean,
    color: number
  ): Projectile3D {
    const geo =
      type === 'jet_spray'
        ? new THREE.BoxGeometry(1.1, 0.2, 0.2)
        : new THREE.SphereGeometry(radius, 10, 10);
    const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color }));
    mesh.position.set(x, y, 0.4);
    this.scene.add(mesh);
    return { mesh, owner: this, type, vx, vy, gravity, bounces, radius, dmg, knockback, isHeavy, isSuper, color };
  }

  applyHit(opponent: Fighter3D, hooks: GameHooks, dmg: number, knockbackX: number, hitstun: number, isHeavy: boolean, bypassBlock: boolean): void {
    if (opponent.state === 'ko') return;
    const blocked = !bypassBlock && opponent.state === 'block';
    const finalDmg = blocked ? Math.max(1, Math.round(dmg * 0.3)) : dmg;

    opponent.hp = Math.max(0, opponent.hp - finalDmg);
    opponent.vx = blocked ? knockbackX * 0.35 : knockbackX;
    opponent.hitWhiteFrames = 2;

    if (!blocked) {
      opponent.state = 'hitstun';
      opponent.stateTimer = 0;
      opponent.stateDuration = hitstun;
      if (isHeavy) {
        hooks.audio.playHeavyHit();
        hooks.audio.playBigHitMeme();
        hooks.triggerHitStop(0.045);
        hooks.triggerShake(0.22, 0.16);
      } else {
        hooks.audio.playLightHit();
        hooks.triggerShake(0.09, 0.08);
      }
      hooks.particles.burst(opponent.x, 1.1, 0.4, this.cfg.color, isHeavy ? 14 : 7, 4.5);
      this.displayCombo++;
      this.comboWindow = 1.5;
      const moveLabel = bypassBlock ? 'GRAB SLAM!' : isHeavy ? `${this.cfg.heavyName.toUpperCase()}!` : `${this.cfg.lightName.toUpperCase()}!`;
      hooks.onFloatingTag(opponent.x, opponent.y + 1.9, `-${finalDmg}`, isHeavy ? '#fb923c' : '#fde047');
      if (this.displayCombo >= 2) {
        hooks.onCombo(this.playerNum, this.displayCombo, moveLabel);
      }
    } else {
      hooks.audio.playBlock();
      hooks.particles.burst(opponent.x, 1.1, 0.4, 0xe2e8f0, 6, 3.0);
      hooks.onFloatingTag(opponent.x, opponent.y + 1.9, 'BLOCKED!', '#93c5fd');
      hooks.onNews(`${opponent.cfg.shortName} BLOCKS ${this.cfg.shortName}'s attack!`);
    }

    this.addSuper(isHeavy ? 15 : 9);
    opponent.addSuper(blocked ? 6 : 10);
    if (this.id === 'souvik' && isHeavy && !blocked) this.addSuper(3);
    if (this.id === 'arjun' && !blocked) {
      this.comboCount++;
      this.comboWindow = 1.6;
      if (this.comboCount >= 3) {
        this.speedBoostTimer = 3.0;
        this.comboCount = 0;
      }
    }

    if (opponent.hp <= 0) {
      hooks.onKO(this, opponent);
    }
  }

  private startSuper(hooks: GameHooks): void {
    this.superMeter = 0;
    this.state = 'super';
    this.stateTimer = 0;
    this.superPhase = 0;
    this.superHitsDone = 0;
    this.vx = 0;
    this.stateDuration = this.id === 'rakshit' ? 1.35 : 0.95;
    hooks.triggerSuperCue(this);
    hooks.audio.playSuperCue(this.id);

    const memeCaptions: Record<FighterId, string> = {
      souvik: 'SOUVIK NE BOLA: YE KALA JADU HAI BHAI!',
      atul: 'ATUL KA BHALA: AASMAN SE GIRE, BHALA MEIN ATKE!',
      arjun: 'ARJUN NE BOLA: ABHI MAZA AAYEGA NA BHIDU!',
      saptak: 'SAPTAK KA SIXER: CHAKKA MARA RE!',
      anshu: 'ANSHU KA ROCKET: GOAL HO GAYA RE BABA!',
      rakshit: 'RAKSHIT: RUKO ZARA, SABAR KARO!',
    };
    hooks.onNews(memeCaptions[this.id]);
    if (this.id === 'souvik') hooks.setArenaDim(true, 0xd8b4fe);
    else if (this.id === 'atul') hooks.setArenaDim(true, 0xfde68a);
    else if (this.id === 'rakshit') hooks.setArenaDim(true, 0xa7f3d0);
  }

  private updateSuperState(dt: number, opponent: Fighter3D, hooks: GameHooks): void {
    this.stateTimer += dt;
    this.clearVFX();

    if (this.id === 'souvik') {
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(0.6, 0.85, 16),
        new THREE.MeshBasicMaterial({ color: 0xc084fc, side: THREE.DoubleSide })
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(opponent.x, 0.05, 0.4);
      this.vfxGroup.add(ring);

      if (this.stateTimer >= 0.42) {
        const pillar = new THREE.Mesh(
          new THREE.CylinderGeometry(0.32, 0.32, 6, 8),
          new THREE.MeshBasicMaterial({ color: 0xa855f7, transparent: true, opacity: 0.75 })
        );
        pillar.position.set(opponent.x, 3, 0.4);
        this.vfxGroup.add(pillar);
        if (this.superPhase === 0) {
          this.superPhase = 1;
          this.applySuperDmg(opponent, hooks, this.cfg.superDmg, 4.5 * this.facing);
        }
      }
    } else if (this.id === 'atul') {
      if (this.stateTimer >= 0.2 && this.stateTimer <= 0.65) {
        this.vx = this.facing * 13;
        if (this.superPhase === 0 && Math.abs(opponent.x - this.x) < 1.9) {
          this.superPhase = 1;
          this.applySuperDmg(opponent, hooks, this.cfg.superDmg, 7.5 * this.facing);
        }
      } else {
        this.vx = 0;
      }
    } else if (this.id === 'arjun') {
      const hitTimes = [0.16, 0.3, 0.44, 0.58, 0.76];
      if (this.superHitsDone < hitTimes.length && this.stateTimer >= hitTimes[this.superHitsDone]) {
        this.vx = this.facing * 2.5;
        const isFinal = this.superHitsDone === 4;
        this.superHitsDone++;
        if (isFinal && this.isGrounded) this.vy = 5.2;
        if (Math.abs(opponent.x - this.x) < 2.2) {
          this.applySuperDmg(opponent, hooks, isFinal ? 16 : 7, (isFinal ? 7 : 1.2) * this.facing);
        }
      }
    } else if (this.id === 'saptak') {
      if (this.superPhase === 0 && this.stateTimer >= 0.28) {
        this.superPhase = 1;
        hooks.spawnProjectile(this.makeProj('helicopter_six', this.x + this.facing * 0.7, 1.1, this.facing * 14, 0, 0, false, 0.24, this.cfg.superDmg, 6.5, false, true, 0xfacc15));
      }
    } else if (this.id === 'anshu') {
      if (this.superPhase === 0 && this.stateTimer >= 0.32) {
        this.superPhase = 1;
        hooks.spawnProjectile(this.makeProj('top_bins_rocket', this.x + this.facing * 0.7, 0.9, this.facing * 15, 0, 0, false, 0.28, this.cfg.superDmg, 7.0, false, true, 0xfb923c));
      }
    } else if (this.id === 'rakshit') {
      if (this.stateTimer < 0.78) {
        const stink = new THREE.Mesh(
          new THREE.TorusGeometry(0.65, 0.08, 6, 16),
          new THREE.MeshBasicMaterial({ color: 0x4ade80 })
        );
        stink.rotation.x = Math.PI / 2;
        stink.position.set(opponent.x, 0.8 + Math.sin(this.animTime * 12) * 0.2, 0.4);
        this.vfxGroup.add(stink);
      }
      if (this.superPhase === 0 && this.stateTimer >= 0.25) {
        this.superPhase = 1;
        hooks.audio.playJetSpray(0.55, true);
        if (Math.abs(opponent.x - this.x) < 6.0) this.applySuperDmg(opponent, hooks, 22, 4.5 * this.facing);
      }
      if (this.superPhase === 1) {
        const beam = new THREE.Mesh(
          new THREE.BoxGeometry(5.5, 0.45, 0.45),
          new THREE.MeshBasicMaterial({ color: 0x67e8f9 })
        );
        beam.position.set(this.x + this.facing * 3.0, 1.05, 0.4);
        this.vfxGroup.add(beam);
      }
      if (this.superPhase === 1 && this.stateTimer >= 0.78) {
        this.superPhase = 2;
        hooks.audio.playFlushWave();
        hooks.particles.spawnFloorMark(opponent.x, 0.4, 0x38bdf8, 1.9);
        if (Math.abs(opponent.x - this.x) < 7.5) this.applySuperDmg(opponent, hooks, 23, 7.2 * this.facing);
      }
      if (this.superPhase === 2) {
        const prog = (this.stateTimer - 0.78) / 0.57;
        const wave = new THREE.Mesh(
          new THREE.CylinderGeometry(0.95, 0.95, 2.2, 12),
          new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.8 })
        );
        wave.rotation.x = Math.PI / 2;
        wave.position.set(this.x + this.facing * prog * 7.0, 0.7, 0.4);
        this.vfxGroup.add(wave);
      }
    }

    if (this.stateTimer >= this.stateDuration) {
      this.clearVFX();
      hooks.setArenaDim(false);
      this.state = 'idle';
      this.stateTimer = 0;
      this.vx = 0;
    }
  }

  private clearVFX(): void {
    while (this.vfxGroup.children.length > 0) {
      this.vfxGroup.remove(this.vfxGroup.children[0]);
    }
  }

  applySuperDmg(opponent: Fighter3D, hooks: GameHooks, dmg: number, knockbackX: number): void {
    if (opponent.state === 'ko') return;
    const finalDmg = opponent.state === 'block' ? Math.round(dmg * 0.75) : dmg;
    opponent.hp = Math.max(0, opponent.hp - finalDmg);
    opponent.vx = knockbackX;
    opponent.hitWhiteFrames = 2;
    opponent.state = 'hitstun';
    opponent.stateTimer = 0;
    opponent.stateDuration = 0.45;
    hooks.audio.playHeavyHit();
    hooks.triggerHitStop(0.08);
    hooks.triggerShake(0.35, 0.25);
    hooks.particles.burst(opponent.x, 1.1, 0.4, this.cfg.color, 18, 5.5);
    this.displayCombo++;
    this.comboWindow = 1.5;
    hooks.onFloatingTag(opponent.x, opponent.y + 2.0, `SUPER! -${finalDmg}`, '#facc15');
    hooks.onCombo(this.playerNum, this.displayCombo, `${this.cfg.superName.toUpperCase()}!`);
    if (opponent.hp <= 0) {
      this.clearVFX();
      hooks.setArenaDim(false);
      hooks.onKO(this, opponent);
    }
  }
}
