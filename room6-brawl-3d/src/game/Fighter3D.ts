import * as THREE from 'three';
import type { FighterConfig, FighterId } from './Roster';
import type { AudioSystem } from './AudioSystem';
import type { Particles3D } from './Particles3D';
import type { PhysicsWorld } from './PhysicsWorld';
import { loadFighterCutouts, loadFighterModel, type FighterCutoutSet } from './AssetLoader';
import type { FighterSnapshot } from './OnlineManager';
import { ARENA_HALF_WIDTH, FIGHTERS_3D, type Fighter3DMeta, type ProjectileKind } from './fighters';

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
  mesh: THREE.Object3D;
  owner: Fighter3D;
  type: ProjectileKind;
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
  spin?: boolean;
  slipperyDur?: number;
  wallBounce?: boolean;
}

export interface GameHooks {
  audio: AudioSystem;
  particles: Particles3D;
  physics: PhysicsWorld;
  spawnProjectile: (p: Projectile3D) => void;
  triggerHitStop: (dur: number) => void;
  triggerShake: (mag: number, dur: number) => void;
  triggerSuperCue: (f: Fighter3D) => void;
  onSuperStart: (attacker: Fighter3D, freezeDur: number) => void;
  setArenaDim: (dim: boolean, hex?: number) => void;
  onNews: (text: string) => void;
  onFloatingTag: (x: number, y: number, text: string, color: string) => void;
  onCombo: (playerNum: 1 | 2, count: number, moveName: string) => void;
  onImpactFlash: (color: string, isSuper: boolean) => void;
  onKO: (winner: Fighter3D, loser: Fighter3D) => void;
}

export type FighterState =
  | 'intro'
  | 'idle'
  | 'walk'
  | 'jump'
  | 'crouch'
  | 'block'
  | 'light'
  | 'heavy'
  | 'grab'
  | 'special'
  | 'super'
  | 'hitstun'
  | 'knockdown'
  | 'frozen'
  | 'ko'
  | 'victory';

interface Afterimage {
  mesh: THREE.Mesh;
  life: number;
}

export const MAX_HP = 180;
const GROUND_ACCEL = 44;
const GROUND_FRICTION = 30;
const AIR_ACCEL = 16;
const SLIDE_FRICTION = 10;
const STAGE_MIN_X = -ARENA_HALF_WIDTH;
const STAGE_MAX_X = ARENA_HALF_WIDTH;
const FREEZE_TINT = new THREE.Color(0x64748b);

export class Fighter3D {
  public readonly cfg: FighterConfig;
  public readonly meta: Fighter3DMeta;
  public readonly id: FighterId;
  public readonly playerNum: 1 | 2;
  public readonly group = new THREE.Group();

  public x: number;
  public y = 0;
  public vx = 0;
  public vy = 0;
  public facing: 1 | -1;

  public hp = MAX_HP;
  public readonly maxHp = MAX_HP;
  public superMeter = 0;
  public state: FighterState = 'idle';
  public stateTimer = 0;
  public stateDuration = 0;
  public blockStartTimer = 0;
  public speedBoostTimer = 0;
  public slipperyTimer = 0;
  public superFrozen = false;
  public freezeTimer = 0;
  public invincible = false;

  private attackHitApplied = false;
  private specialHitsDone = 0;
  private superPhase = 0;
  private superHitsDone = 0;
  private comboCount = 0;
  private comboWindow = 0;
  private displayCombo = 0;
  private animTime = 0;
  private hitWhiteFrames = 0;
  private landSquashTimer = 0;
  private landSquashStrength = 0.14;
  private afterimageCooldown = 0;
  private prevVx = 0;
  private leanAngle = 0;
  private leanVel = 0;
  private skullLagX = 0;
  private skullLagY = 0;
  private skullLagVx = 0;
  private skullLagVy = 0;
  private groundBounceReady = false;
  private wallBounceReady = false;
  private slideDustTimer = 0;
  private gravityScale = 1;
  private introGroup = new THREE.Group();
  private introProp: THREE.Object3D | null = null;
  private introRing: THREE.Mesh | null = null;
  private introParticleTimer = 0;

  private spriteMesh!: THREE.Mesh;
  private spriteMat!: THREE.MeshStandardMaterial;
  private shadowMesh!: THREE.Mesh;
  private shieldMesh!: THREE.Mesh;
  private handRigGroup = new THREE.Group();
  private propPivot = new THREE.Group();
  private offHandPivot = new THREE.Group();
  private cutouts: FighterCutoutSet | null = null;
  private glbRoot: THREE.Group | null = null;
  private glbMatStates: {
    mat: THREE.MeshStandardMaterial;
    origColor: THREE.Color;
    origEmissive: THREE.Color;
    origEmissiveIntensity: number;
  }[] = [];
  private glbSkullParts: {
    obj: THREE.Object3D;
    basePos: THREE.Vector3;
    baseRot: THREE.Euler;
    isRune: boolean;
    idx: number;
  }[] = [];
  private glbBones = new Map<
    string,
    {
      bone: THREE.Bone;
      restLocalQ: THREE.Quaternion;
      restWorldQ: THREE.Quaternion;
      restWorldInvQ: THREE.Quaternion;
      restLocalPos: THREE.Vector3;
      curPitch: number;
      curYaw: number;
      curRoll: number;
    }
  >();
  private glbModelRef: THREE.Group | null = null;
  private glbHandBone: THREE.Bone | null = null;
  private glbLastDt = 0.016;
  private tmpQuat = new THREE.Quaternion();
  private tmpEuler = new THREE.Euler(0, 0, 0, 'YXZ');
  private tmpDeltaQ = new THREE.Quaternion();
  private tmpHandWorld = new THREE.Vector3();
  private tmpSkullTarget = new THREE.Vector3();
  private accentColor = new THREE.Color();
  private bufferedAction: 'light' | 'heavy' | 'grab' | 'super' | 'jump' | null = null;
  private bufferTimer = 0;
  private afterimages: Afterimage[] = [];
  private vfxGroup = new THREE.Group();
  private scene: THREE.Scene;
  private disposed = false;

  constructor(scene: THREE.Scene, cfg: FighterConfig, playerNum: 1 | 2, startX: number) {
    this.scene = scene;
    this.cfg = cfg;
    this.meta = FIGHTERS_3D[cfg.id];
    this.id = cfg.id;
    this.playerNum = playerNum;
    this.x = startX;
    this.facing = playerNum === 1 ? 1 : -1;
    this.accentColor.setHex(cfg.color);

    this.buildBillboard();
    this.buildIntroProps();
    this.group.position.set(this.x, 0, 0.4);
    scene.add(this.group);
    scene.add(this.vfxGroup);

    loadFighterCutouts(this.cfg).then((set) => {
      if (this.disposed) return;
      this.cutouts = set;
      this.spriteMat.map = set.idle;
      this.spriteMat.needsUpdate = true;
    });

    // If this fighter has a real 3D GLB model (e.g. Souvik), upgrade from 2.5D cutout to full 3D!
    loadFighterModel(this.id).then((model) => {
      if (this.disposed || !model) return;
      this.attachGLBModel(model);
    });
  }

  private attachGLBModel(model: THREE.Group): void {
    // Normalize scale so fighter body matches ~2.12m tall (grounded cleanly at y = 0, centered on torso)
    const bodyNode =
      model.getObjectByName('Souvik_Body') ??
      model.getObjectByName('Atul_Body') ??
      model.getObjectByName('Arjun_Body') ??
      model.getObjectByName('Anshu_Body') ??
      model.getObjectByName('Saptak_Body') ??
      model.getObjectByName('Rakshit_Body') ??
      model;
    model.updateMatrixWorld(true);
    const fullBox = new THREE.Box3().setFromObject(model);
    const bodyBox = new THREE.Box3().setFromObject(bodyNode);
    const rawHeight = Math.max(0.01, bodyBox.max.y - bodyBox.min.y || fullBox.max.y - fullBox.min.y);
    const targetHeight = this.meta.scaleHeight;
    const scale = targetHeight / rawHeight;

    model.scale.setScalar(scale);
    model.updateMatrixWorld(true);
    const scaledBodyBox = new THREE.Box3().setFromObject(bodyNode);
    const bodyCenterX = (scaledBodyBox.min.x + scaledBodyBox.max.x) * 0.5;
    const bodyCenterZ = (scaledBodyBox.min.z + scaledBodyBox.max.z) * 0.5;
    model.position.set(-bodyCenterX, -scaledBodyBox.min.y + this.meta.yOffset, -bodyCenterZ);

    const root = new THREE.Group();
    root.add(model);

    // Cache all rigged bones with their exact rest-pose world/local quaternions
    // so model-space pitch/yaw/roll bends elbows, knees, thighs & shoulders accurately!
    model.updateMatrixWorld(true);
    const wantedBones = new Set([
      'Hips', 'Spine', 'Chest', 'Head',
      'UpperArm_R', 'Forearm_R', 'Hand_R',
      'UpperArm_L', 'Forearm_L', 'Hand_L',
      'Thigh_R', 'Shin_R', 'Foot_R',
      'Thigh_L', 'Shin_L', 'Foot_L',
    ]);
    let runeIdx = 0;
    model.traverse((obj) => {
      if (obj instanceof THREE.Bone && wantedBones.has(obj.name)) {
        const restWorldQ = new THREE.Quaternion();
        obj.getWorldQuaternion(restWorldQ);
        const restWorldInvQ = restWorldQ.clone().invert();
        this.glbBones.set(obj.name, {
          bone: obj,
          restLocalQ: obj.quaternion.clone(),
          restWorldQ,
          restWorldInvQ,
          restLocalPos: obj.position.clone(),
          curPitch: 0,
          curYaw: 0,
          curRoll: 0,
        });
        if (obj.name === 'Hand_R') this.glbHandBone = obj;
      }
      if (obj instanceof THREE.Mesh) {
        obj.castShadow = true;
        obj.receiveShadow = false; // Lightweight for low-end GPUs
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        const cloned = mats.map((m) => {
          const c = m.clone();
          if (c instanceof THREE.MeshStandardMaterial) {
            // Smooth, clean texture filtering (prevents pixelated/shimmery skin, runes & lettering)
            c.flatShading = false;
            c.envMapIntensity = 1.05;
            const maps = [c.map, c.emissiveMap, c.roughnessMap, c.metalnessMap, c.normalMap, c.bumpMap];
            for (const tex of maps) {
              if (tex) {
                tex.anisotropy = 8;
                tex.minFilter = THREE.LinearMipmapLinearFilter;
                tex.magFilter = THREE.LinearFilter;
                tex.needsUpdate = true;
              }
            }
            // Gentle linear warm albedo lift so 3D skin tones match the room & reference photos cleanly (works even when base color is 1,1,1)
            c.color.setRGB(c.color.r * 1.22, c.color.g * 1.18, c.color.b * 1.14);
            // Avoid overly dark/harsh plastic specular on unmapped props
            if (!c.roughnessMap && c.metalness < 0.4) {
              c.roughness = Math.max(c.roughness, 0.56);
            }
            c.needsUpdate = true;
            this.glbMatStates.push({
              mat: c,
              origColor: c.color.clone(),
              origEmissive: c.emissive.clone(),
              origEmissiveIntensity: c.emissiveIntensity,
            });
          }
          return c;
        });
        obj.material = Array.isArray(obj.material) ? cloned : cloned[0];
      }
      if (obj.name.startsWith('Souvik_Skull') || obj.name.startsWith('Skull_Rune_')) {
        this.glbSkullParts.push({
          obj,
          basePos: obj.position.clone(),
          baseRot: obj.rotation.clone(),
          isRune: obj.name.startsWith('Skull_Rune_'),
          idx: runeIdx++,
        });
      }
    });

    this.glbModelRef = model;
    this.glbRoot = root;
    this.group.add(root);

    // Hide 2.5D billboard & primitive prop rig so only the detailed 3D GLB renders
    this.spriteMesh.visible = false;
    this.handRigGroup.visible = false;

    // Immediately match current freeze/facing pose
    if (this.superFrozen) {
      for (const st of this.glbMatStates) st.mat.color.setHex(0x64748b);
    }
    this.animateGLB();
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

  private makeFootballTexture(): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(0, 0, 128, 128);
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 2;
    ctx.fillStyle = '#0f172a';
    const spots: [number, number, number][] = [
      [32, 32, 14], [96, 32, 14], [64, 64, 15], [32, 96, 14], [96, 96, 14],
    ];
    for (const [sx, sy, r] of spots) {
      ctx.beginPath();
      for (let i = 0; i < 5; i++) {
        const a = (i * Math.PI * 2) / 5 - Math.PI / 2;
        const px = sx + Math.cos(a) * r;
        const py = sy + Math.sin(a) * r;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private makeCricketBallTexture(): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 64;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#b91c1c';
    ctx.fillRect(0, 0, 64, 64);
    ctx.strokeStyle = '#fef2f2';
    ctx.lineWidth = 2.5;
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.moveTo(0, 29);
    ctx.lineTo(64, 29);
    ctx.moveTo(0, 35);
    ctx.lineTo(64, 35);
    ctx.stroke();
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private buildPropRig(): void {
    if (this.id === 'souvik') {
      // Multi-part glowing 3D skull + sculpted jaw + dark eye sockets + orbiting rune ring
      const aura = new THREE.Mesh(
        new THREE.SphereGeometry(0.24, 12, 12),
        new THREE.MeshBasicMaterial({ color: 0xa855f7, transparent: true, opacity: 0.32, blending: THREE.AdditiveBlending, depthWrite: false })
      );
      const boneMat = new THREE.MeshStandardMaterial({ color: 0xf3e8ff, emissive: 0x6b21a8, emissiveIntensity: 0.45, roughness: 0.45 });
      const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.135, 12, 12), boneMat);
      cranium.scale.set(1, 1.08, 1.05);
      const jaw = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.08, 0.12), boneMat);
      jaw.position.set(0, -0.11, 0.03);
      const socketMat = new THREE.MeshBasicMaterial({ color: 0x2e1065 });
      const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.032, 8, 8), socketMat);
      eyeL.position.set(0.045, 0.01, 0.11);
      const eyeR = new THREE.Mesh(new THREE.SphereGeometry(0.032, 8, 8), socketMat);
      eyeR.position.set(-0.045, 0.01, 0.11);
      const runeRing = new THREE.Mesh(
        new THREE.TorusGeometry(0.2, 0.012, 6, 20),
        new THREE.MeshBasicMaterial({ color: 0xd8b4fe, blending: THREE.AdditiveBlending })
      );
      runeRing.rotation.x = Math.PI / 2.4;
      this.propPivot.add(aura, cranium, jaw, eyeL, eyeR, runeRing);
    } else if (this.id === 'atul') {
      // Detailed Indian Bhala: varnished shaft + brass grip rings + diamond blade + dual saffron tassels
      const shaft = new THREE.Mesh(
        new THREE.CylinderGeometry(0.026, 0.024, 1.9, 8),
        new THREE.MeshStandardMaterial({ color: 0x7c2d12, roughness: 0.65 })
      );
      shaft.rotation.z = Math.PI / 2;
      shaft.position.x = 0.22;
      const ringMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, metalness: 0.85, roughness: 0.25 });
      const band1 = new THREE.Mesh(new THREE.CylinderGeometry(0.033, 0.033, 0.08, 8), ringMat);
      band1.rotation.z = Math.PI / 2;
      band1.position.x = 0.96;
      const band2 = band1.clone();
      band2.position.x = 0.0;
      const tip = new THREE.Mesh(
        new THREE.ConeGeometry(0.082, 0.34, 4),
        new THREE.MeshStandardMaterial({ color: 0xf1f5f9, metalness: 0.92, roughness: 0.14 })
      );
      tip.rotation.z = -Math.PI / 2;
      tip.scale.set(1, 1, 0.45);
      tip.position.x = 1.24;
      const tasselMat = new THREE.MeshBasicMaterial({ color: 0xf97316 });
      const tassel1 = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.2, 6), tasselMat);
      tassel1.position.set(0.96, -0.1, 0.02);
      const tassel2 = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.16, 6), tasselMat);
      tassel2.position.set(0.91, -0.12, -0.02);
      this.propPivot.add(shaft, band1, band2, tip, tassel1, tassel2);
    } else if (this.id === 'arjun') {
      // Multi-part taped boxing fists with white knuckle wraps + crimson wrist strap
      const buildFist = (target: THREE.Group) => {
        const tapeMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.55 });
        const strapMat = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.5 });
        const knuckles = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.14, 0.15), tapeMat);
        const thumb = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 8), tapeMat);
        thumb.position.set(0.05, -0.05, 0.08);
        const wrist = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.075, 0.08, 10), strapMat);
        wrist.rotation.z = Math.PI / 2;
        wrist.position.x = -0.11;
        target.add(knuckles, thumb, wrist);
      };
      buildFist(this.propPivot);
      buildFist(this.offHandPivot);
    } else if (this.id === 'saptak') {
      // Detailed beveled willow cricket bat + rubber grip + stitched red leather ball
      const blade = new THREE.Mesh(
        new THREE.BoxGeometry(0.13, 0.88, 0.055),
        new THREE.MeshStandardMaterial({ color: 0xfde047, roughness: 0.5 })
      );
      blade.position.y = 0.36;
      const spine = new THREE.Mesh(
        new THREE.BoxGeometry(0.05, 0.78, 0.075),
        new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.45 })
      );
      spine.position.set(0, 0.34, -0.02);
      const sticker = new THREE.Mesh(
        new THREE.BoxGeometry(0.135, 0.16, 0.062),
        new THREE.MeshBasicMaterial({ color: 0x16a34a })
      );
      sticker.position.y = 0.56;
      const handle = new THREE.Mesh(
        new THREE.CylinderGeometry(0.03, 0.032, 0.32, 8),
        new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.85 })
      );
      handle.position.y = -0.18;
      this.propPivot.add(blade, spine, sticker, handle);

      const ball = new THREE.Mesh(
        new THREE.SphereGeometry(0.082, 12, 12),
        new THREE.MeshStandardMaterial({ map: this.makeCricketBallTexture(), roughness: 0.35 })
      );
      this.offHandPivot.add(ball);
    } else if (this.id === 'anshu') {
      // Glossy stitched pentagon football
      const ball = new THREE.Mesh(
        new THREE.SphereGeometry(0.175, 16, 16),
        new THREE.MeshStandardMaterial({ map: this.makeFootballTexture(), roughness: 0.32, metalness: 0.08 })
      );
      this.propPivot.add(ball);
    } else if (this.id === 'rakshit') {
      // Detailed chrome handheld jet spray gun + red trigger + multi-coil metallic hose
      const chromeMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, metalness: 0.9, roughness: 0.14 });
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.036, 0.28, 10), chromeMat);
      barrel.rotation.z = Math.PI / 2;
      barrel.position.set(0.04, 0.04, 0);
      const nozzleHead = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.04, 0.06, 10), chromeMat);
      nozzleHead.rotation.z = Math.PI / 2;
      nozzleHead.position.set(0.19, 0.04, 0);
      const grip = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.16, 0.05), chromeMat);
      grip.position.set(-0.04, -0.05, 0);
      grip.rotation.z = 0.25;
      const trigger = new THREE.Mesh(
        new THREE.BoxGeometry(0.03, 0.09, 0.03),
        new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.4 })
      );
      trigger.position.set(0.01, -0.04, 0);
      const hoseMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.72, roughness: 0.28 });
      for (let i = 0; i < 3; i++) {
        const coil = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.015, 6, 14), hoseMat);
        coil.position.set(-0.08 - i * 0.03, -0.17 - i * 0.035, 0);
        this.propPivot.add(coil);
      }
      this.propPivot.add(barrel, nozzleHead, grip, trigger);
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

  private buildIntroProps(): void {
    this.introGroup.visible = false;
    this.group.add(this.introGroup);

    // Lightweight glowing ground aura ring for all fighters during pre-match intro
    const ringGeo = new THREE.RingGeometry(0.55, 0.85, 24);
    const ringMat = new THREE.MeshBasicMaterial({
      color: this.meta.introAuraColor,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.04;
    this.introRing = ring;
    this.introGroup.add(ring);

    // Signature floating 3D intro prop per roommate (zero allocation during match!)
    if (this.id === 'souvik') {
      this.introProp = this.makeMiniSkullMesh(0xa855f7, 0.22);
      this.introProp.position.set(0.6, 1.35, 0.25);
      this.introGroup.add(this.introProp);
    } else if (this.id === 'anshu') {
      this.introProp = this.makeFootballMesh(0.22, false);
      this.introProp.position.set(0.45, 0.28, 0.35);
      this.introGroup.add(this.introProp);
    } else if (this.id === 'saptak') {
      this.introProp = this.makeCricketBallMesh(0.14, false);
      this.introProp.position.set(-0.55, 1.15, 0.32);
      this.introGroup.add(this.introProp);
    }
  }

  public setIntroMode(active: boolean): void {
    this.introGroup.visible = active;
    if (active) {
      this.state = 'intro';
      this.stateTimer = 0;
      this.vx = 0;
      this.vy = 0;
    } else if (this.state === 'intro') {
      this.state = 'idle';
      this.stateTimer = 0;
    }
  }

  public updateIntro(dt: number, hooks: GameHooks): void {
    this.animTime += dt;
    this.stateTimer += dt;
    this.introParticleTimer -= dt;
    if (this.introRing) {
      const pulse = 0.92 + Math.sin(this.animTime * 5.2) * 0.16;
      this.introRing.scale.setScalar(pulse);
      this.introRing.rotation.z += dt * 1.4;
      if (this.id === 'souvik') {
        this.introRing.position.y = 0.06 + (this.animTime * 0.45) % 0.9;
      }
    }
    if (this.introProp) {
      if (this.id === 'souvik') {
        const a = this.animTime * 2.8;
        this.introProp.position.set(Math.cos(a) * 0.72, 1.32 + Math.sin(a * 1.6) * 0.12, Math.sin(a) * 0.52);
        this.introProp.rotation.y = a + Math.PI;
      } else if (this.id === 'anshu') {
        this.introProp.position.y = 0.22 + Math.abs(Math.sin(this.animTime * 5.8)) * 0.28;
        this.introProp.rotation.x += dt * 7.5;
        this.introProp.rotation.z += dt * 4.2;
      } else if (this.id === 'saptak') {
        const a = this.animTime * 3.1;
        this.introProp.position.set(-0.48 + Math.cos(a) * 0.28, 1.12 + Math.sin(a * 2) * 0.14, 0.28 + Math.sin(a) * 0.22);
        this.introProp.rotation.y += dt * 8;
      }
    }
    if (this.introParticleTimer <= 0) {
      this.introParticleTimer = this.id === 'arjun' || this.id === 'rakshit' ? 0.26 : 0.42;
      if (this.id === 'arjun') {
        hooks.particles.burst(this.x + this.facing * 0.48, 1.32, 0.48, 0xf87171, 3, 2.2);
      } else if (this.id === 'rakshit') {
        hooks.particles.spawnStreaks(this.x + this.facing * 0.55, 1.0, 0.48, 0x67e8f9, this.facing, 3, 3.8);
      } else if (this.id === 'atul') {
        hooks.particles.burst(this.x, 0.08, 0.42, 0xfb923c, 3, 2.0);
      }
    }
    this.animateBillboard();
  }

  public setVictoryPose(): void {
    this.clearFreeze();
    this.clearVFX();
    this.invincible = false;
    this.introGroup.visible = false;
    this.state = 'victory';
    this.stateTimer = 0;
    this.vx = 0;
    this.vy = 0;
  }

  private makeMiniSkullMesh(color: number, scale = 0.26): THREE.Group {
    const g = new THREE.Group();
    const cranium = new THREE.Mesh(
      new THREE.SphereGeometry(scale, 10, 10),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.92 })
    );
    const jaw = new THREE.Mesh(
      new THREE.BoxGeometry(scale * 0.9, scale * 0.65, scale * 0.85),
      new THREE.MeshBasicMaterial({ color: 0xe9d5ff })
    );
    jaw.position.set(0, -scale * 0.58, scale * 0.14);
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0x1e1b4b });
    const eyeL = new THREE.Mesh(new THREE.SphereGeometry(scale * 0.22, 6, 6), eyeMat);
    eyeL.position.set(-scale * 0.34, scale * 0.1, scale * 0.82);
    const eyeR = eyeL.clone();
    eyeR.position.x = scale * 0.34;
    const halo = new THREE.Mesh(
      new THREE.SphereGeometry(scale * 1.48, 10, 10),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.34, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    g.add(cranium, jaw, eyeL, eyeR, halo);
    return g;
  }

  private makeFootballMesh(radius: number, fiery: boolean): THREE.Group {
    const g = new THREE.Group();
    const c = document.createElement('canvas');
    c.width = 128; c.height = 64;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = fiery ? '#dbeafe' : '#f8fafc';
    ctx.fillRect(0, 0, 128, 64);
    ctx.fillStyle = fiery ? '#1d4ed8' : '#0f172a';
    for (let x = 8; x < 128; x += 28) {
      ctx.beginPath(); ctx.arc(x, 20, 7, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(x + 14, 46, 7, 0, Math.PI * 2); ctx.fill();
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const ball = new THREE.Mesh(
      new THREE.SphereGeometry(radius, 12, 12),
      new THREE.MeshStandardMaterial({ map: tex, roughness: 0.42, metalness: 0.08 })
    );
    g.add(ball);
    if (fiery) {
      const aura = new THREE.Mesh(
        new THREE.SphereGeometry(radius * 1.55, 12, 12),
        new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.48, blending: THREE.AdditiveBlending, depthWrite: false })
      );
      g.add(aura);
    }
    return g;
  }

  private makeCricketBallMesh(radius: number, fiery: boolean): THREE.Group {
    const g = new THREE.Group();
    const ball = new THREE.Mesh(
      new THREE.SphereGeometry(radius, 12, 12),
      new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.34, metalness: 0.12 })
    );
    const seam = new THREE.Mesh(
      new THREE.TorusGeometry(radius * 1.01, radius * 0.09, 6, 18),
      new THREE.MeshBasicMaterial({ color: 0xfef3c7 })
    );
    g.add(ball, seam);
    if (fiery) {
      const aura = new THREE.Mesh(
        new THREE.SphereGeometry(radius * 1.65, 12, 12),
        new THREE.MeshBasicMaterial({ color: 0xf97316, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false })
      );
      g.add(aura);
    }
    return g;
  }

  freezeForSuper(duration: number): void {
    this.superFrozen = true;
    this.freezeTimer = duration;
    this.vx = 0;
    this.vy = 0;
    this.state = 'frozen';
    this.spriteMat.color.setHex(0x64748b); // Cool darkened freeze tint
    for (const st of this.glbMatStates) {
      st.mat.color.copy(st.origColor).multiply(FREEZE_TINT);
    }
  }

  clearFreeze(): void {
    this.superFrozen = false;
    this.freezeTimer = 0;
    if (this.state === 'frozen') {
      this.state = this.isGrounded ? 'idle' : 'jump';
    }
    this.spriteMat.color.setHex(0xffffff);
    for (const st of this.glbMatStates) {
      st.mat.color.copy(st.origColor);
    }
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
    if (this.glbRoot) return; // Skip flat sprite ghosts for full 3D GLB fighters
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
    // Frozen during opponent's SHAKTI Superpower
    if (this.superFrozen) {
      this.freezeTimer -= dt;
      this.vx = 0;
      this.vy = 0;
      if (this.freezeTimer <= 0) {
        this.clearFreeze();
      }
      return;
    }

    this.glbLastDt = Math.min(Math.max(dt, 0.001), 0.05);
    this.gravityScale = 1;
    this.animTime += dt;
    if (this.slideDustTimer > 0) this.slideDustTimer -= dt;

    // Input buffer (0.14s) so combos & jump/super presses never get dropped during hitstun/recovery!
    if (input.justSuper) { this.bufferedAction = 'super'; this.bufferTimer = 0.16; }
    else if (input.justGrab) { this.bufferedAction = 'grab'; this.bufferTimer = 0.14; }
    else if (input.justHeavy) { this.bufferedAction = 'heavy'; this.bufferTimer = 0.14; }
    else if (input.justLight) { this.bufferedAction = 'light'; this.bufferTimer = 0.14; }
    else if (input.justJump) { this.bufferedAction = 'jump'; this.bufferTimer = 0.12; }
    else if (this.bufferTimer > 0) {
      this.bufferTimer -= dt;
      if (this.bufferTimer <= 0) this.bufferedAction = null;
    }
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
    if (this.slipperyTimer > 0) this.slipperyTimer = Math.max(0, this.slipperyTimer - dt);

    // 2-frame white emissive hit-flash or attacker SHAKTI spotlight glow
    if (this.hitWhiteFrames > 0) {
      this.spriteMat.emissive.setHex(0xffffff);
      this.spriteMat.emissiveIntensity = 1.4;
      for (const st of this.glbMatStates) {
        st.mat.emissive.setHex(0xffffff);
        st.mat.emissiveIntensity = 1.35;
      }
      this.hitWhiteFrames--;
    } else if (this.state === 'super') {
      this.spriteMat.emissive.setHex(this.cfg.color);
      this.spriteMat.emissiveIntensity = 0.35;
      for (const st of this.glbMatStates) {
        st.mat.emissive.copy(st.origEmissive).lerp(this.accentColor, 0.35);
        st.mat.emissiveIntensity = Math.max(st.origEmissiveIntensity, 0.55);
      }
    } else {
      this.spriteMat.emissive.setHex(0x000000);
      this.spriteMat.emissiveIntensity = 0;
      for (const st of this.glbMatStates) {
        st.mat.emissive.copy(st.origEmissive);
        st.mat.emissiveIntensity = st.origEmissiveIntensity;
      }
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

    if (this.state === 'victory' || this.state === 'intro') {
      this.animateBillboard();
      return;
    }

    if (this.state === 'ko' || this.state === 'knockdown') {
      const decel = this.isGrounded ? SLIDE_FRICTION * (this.slipperyTimer > 0 ? 0.45 : 0.85) : 1.5;
      if (Math.abs(this.vx) <= decel * dt) this.vx = 0;
      else this.vx -= Math.sign(this.vx) * decel * dt;
      if (this.state === 'knockdown') {
        this.stateTimer += dt;
        if (this.stateTimer >= this.stateDuration && this.isGrounded) {
          this.state = 'idle';
          this.stateTimer = 0;
        }
      }
      this.applyPhysics(dt, hooks);
      this.animateBillboard();
      return;
    }

    if (this.state === 'hitstun') {
      this.stateTimer += dt;
      const decel = this.isGrounded ? SLIDE_FRICTION * (this.slipperyTimer > 0 ? 0.42 : 1) : 1.2;
      if (Math.abs(this.vx) <= decel * dt) this.vx = 0;
      else this.vx -= Math.sign(this.vx) * decel * dt;
      if (this.stateTimer >= this.stateDuration && this.isGrounded) {
        this.state = 'idle';
        this.stateTimer = 0;
      } else if (this.stateTimer >= this.stateDuration + 0.18 && !this.isGrounded) {
        this.state = 'jump';
        this.stateTimer = 0;
      }
      this.applyPhysics(dt, hooks);
      this.animateBillboard();
      return;
    }

    if (this.state === 'special') {
      this.updateSpecialState(dt, opponent, hooks);
      this.applyPhysics(dt, hooks);
      this.animateBillboard();
      return;
    }

    if (this.state === 'light' || this.state === 'heavy' || this.state === 'grab') {
      // Fighting-game combo cancel: allow Light hit-recovery -> Heavy or Super, and Heavy hit-recovery -> Super!
      const prog = this.stateDuration > 0 ? this.stateTimer / this.stateDuration : 0;
      if (this.attackHitApplied && prog >= 0.48) {
        if (this.bufferedAction === 'super' && this.superMeter >= 100 && this.isGrounded) {
          this.bufferedAction = null;
          this.bufferTimer = 0;
          this.startSuper(hooks, opponent);
          return;
        }
        if (this.state === 'light' && this.bufferedAction === 'heavy') {
          this.bufferedAction = null;
          this.bufferTimer = 0;
          this.startHeavy(hooks);
          return;
        }
      }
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

    // Actionable states (consumes buffered input for ultra-responsive combos!)
    if ((input.justSuper || this.bufferedAction === 'super') && this.superMeter >= 100 && this.isGrounded) {
      this.bufferedAction = null;
      this.bufferTimer = 0;
      this.startSuper(hooks, opponent);
      return;
    }

    if ((input.justGrab || this.bufferedAction === 'grab') && this.isGrounded) {
      this.bufferedAction = null;
      this.bufferTimer = 0;
      this.startSpecial(hooks);
      return;
    }

    if (input.justHeavy || this.bufferedAction === 'heavy') {
      this.bufferedAction = null;
      this.bufferTimer = 0;
      this.startHeavy(hooks);
      return;
    }

    if (input.justLight || this.bufferedAction === 'light') {
      this.bufferedAction = null;
      this.bufferTimer = 0;
      this.startLight(hooks);
      return;
    }

    // Hold Back to Block when opponent is attacking
    const holdingBack = (this.facing === 1 && input.left && !input.right) || (this.facing === -1 && input.right && !input.left);
    const opponentAttacking =
      opponent.state === 'light' ||
      opponent.state === 'heavy' ||
      opponent.state === 'special' ||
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

    const spd = this.meta.walkSpeed * (this.speedBoostTimer > 0 ? 1.35 : 1);
    const targetVx = input.left && !input.right ? -spd : input.right && !input.left ? spd : 0;
    if (this.isGrounded) {
      const fric = this.slipperyTimer > 0 ? GROUND_FRICTION * 0.42 : GROUND_FRICTION;
      const rate = targetVx !== 0 ? GROUND_ACCEL : fric;
      if (Math.abs(targetVx - this.vx) <= rate * dt) this.vx = targetVx;
      else this.vx += Math.sign(targetVx - this.vx) * rate * dt;
    } else {
      // Committed jump arc with responsive air steering
      if (targetVx !== 0) {
        const diff = targetVx - this.vx;
        this.vx += Math.sign(diff) * Math.min(Math.abs(diff), AIR_ACCEL * dt);
      } else {
        this.vx *= Math.pow(0.86, dt * 6);
      }
    }

    if ((input.justJump || this.bufferedAction === 'jump') && this.isGrounded) {
      this.bufferedAction = null;
      this.bufferTimer = 0;
      this.vy = this.meta.jumpForce;
      // Carry forward dash momentum cleanly into jump!
      this.vx *= 1.12;
      this.state = 'jump';
      this.landSquashTimer = 0;
      hooks.particles.burst(this.x, 0.08, 0.4, 0xe2e8f0, 4, 2.2);
      hooks.audio.playJump();
    } else if (this.isGrounded) {
      this.state = Math.abs(this.vx) > 0.25 ? 'walk' : 'idle';
    } else {
      this.state = 'jump';
    }

    this.applyPhysics(dt, hooks);
    this.animateBillboard();
  }

  private applyPhysics(dt: number, hooks: GameHooks): void {
    const wasGrounded = this.isGrounded;
    const prevVy = this.vy;

    // Acceleration-driven spring-damper secondary body lean physics!
    const accelX = dt > 0.0001 ? (this.vx - this.prevVx) / dt : 0;
    this.prevVx = this.vx;
    const targetLean = Math.max(-0.22, Math.min(0.22, -accelX * 0.0038));
    const springF = (targetLean - this.leanAngle) * 125 - this.leanVel * 14;
    this.leanVel += springF * dt;
    this.leanAngle += this.leanVel * dt;

    // Damped spring lag for floating 3D skull/runes following fighter velocity
    const targetLagX = Math.max(-0.22, Math.min(0.22, -this.vx * 0.022));
    const targetLagY = Math.max(-0.18, Math.min(0.18, -this.vy * 0.018));
    this.skullLagVx += ((targetLagX - this.skullLagX) * 68 - this.skullLagVx * 9.5) * dt;
    this.skullLagVy += ((targetLagY - this.skullLagY) * 68 - this.skullLagVy * 9.5) * dt;
    this.skullLagX += this.skullLagVx * dt;
    this.skullLagY += this.skullLagVy * dt;

    // Integrate motion with per-fighter gravity & per-move gravity scale
    this.x += this.vx * dt;
    this.vy -= this.meta.gravity * this.gravityScale * dt;
    this.y += this.vy * dt;

    // Trailing dust puffs when sliding fast across the tiled hostel floor
    if (this.isGrounded && Math.abs(this.vx) > 3.2 && this.slideDustTimer <= 0 && (this.state === 'hitstun' || this.state === 'ko' || this.state === 'super')) {
      hooks.particles.burst(this.x - Math.sign(this.vx) * 0.25, 0.06, 0.4, 0xd6d3d1, 2, 1.4);
      this.slideDustTimer = 0.065;
    }

    // Ground collision + bounce for launched fighters!
    if (this.y <= 0) {
      this.y = 0;
      if (!wasGrounded) {
        if (this.groundBounceReady && (this.state === 'hitstun' || this.state === 'ko') && prevVy < -6.4) {
          // Ground bounce! Classic fighting game impact pop
          this.vy = -prevVy * 0.42;
          this.vx *= 0.82;
          this.groundBounceReady = false;
          this.landSquashTimer = 0.16;
          this.landSquashStrength = 0.2;
          hooks.triggerShake(0.16, 0.12);
          hooks.particles.burst(this.x, 0.1, 0.4, 0xe7e5e4, 8, 3.8);
          hooks.onFloatingTag(this.x, 0.9, 'BOUNCE!', '#fde68a');
        } else {
          this.vy = 0;
          this.groundBounceReady = false;
          this.landSquashStrength = Math.min(0.22, Math.max(0.08, Math.abs(prevVy) * 0.018));
          this.landSquashTimer = 0.14;
          hooks.particles.burst(this.x, 0.08, 0.4, 0xd6d3d1, Math.abs(prevVy) > 7 ? 7 : 4, 2.5);
        }
      } else {
        this.vy = 0;
      }
    }

    // Wall collision + wall bounce at hostel room edges!
    if (this.x <= STAGE_MIN_X || this.x >= STAGE_MAX_X) {
      const hitWallRight = this.x >= STAGE_MAX_X;
      this.x = hitWallRight ? STAGE_MAX_X : STAGE_MIN_X;
      if (this.wallBounceReady && this.state === 'hitstun' && Math.abs(this.vx) > 4.2) {
        this.vx = -this.vx * 0.56;
        this.vy = Math.max(this.vy, 3.8);
        this.wallBounceReady = false;
        this.groundBounceReady = true;
        hooks.triggerShake(0.2, 0.14);
        hooks.particles.burst(this.x, this.y + 1.0, 0.4, 0xfef08a, 9, 4.2);
        hooks.onFloatingTag(this.x, this.y + 1.8, 'WALL!', '#facc15');
      } else {
        this.vx = 0;
      }
    }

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

  private setBoneTarget(
    name: string,
    pitchX: number,
    yawY: number,
    rollZ: number,
    speed: number,
    dt: number
  ): void {
    const entry = this.glbBones.get(name);
    if (!entry) return;
    // Frame-rate-independent exponential smoothing for silky-smooth motion across 30/60/120Hz!
    const t = 1 - Math.exp(-speed * dt);
    entry.curPitch += (pitchX - entry.curPitch) * t;
    entry.curYaw += (yawY - entry.curYaw) * t;
    entry.curRoll += (rollZ - entry.curRoll) * t;

    // Convert clean model-space Euler (pitchX forward/back, yawY twist, rollZ side) into bone's local rest space!
    // In glTF (+Y Up, front +Z): pitchX < 0 lifts a hanging arm/leg FORWARD toward +Z; pitchX > 0 bends a knee BACKWARD!
    this.tmpEuler.set(entry.curPitch, entry.curYaw, entry.curRoll, 'YXZ');
    this.tmpQuat.setFromEuler(this.tmpEuler);
    this.tmpDeltaQ.copy(entry.restWorldInvQ).multiply(this.tmpQuat).multiply(entry.restWorldQ);
    entry.bone.quaternion.copy(entry.restLocalQ).multiply(this.tmpDeltaQ);
  }

  private animateGLB(): void {
    const root = this.glbRoot;
    if (!root) return;
    const dt = this.glbLastDt;

    this.shieldMesh.visible = this.state === 'block';
    this.shieldMesh.position.x = this.facing * 0.48;

    // 3/4 combat turn: angled toward opponent (+X/-X) while slightly facing camera (+Z)
    const baseYaw = this.facing === 1 ? Math.PI * 0.36 : -Math.PI * 0.36;
    let scaleX = 1;
    let scaleY = 1;
    let scaleZ = 1;
    let rotX = 0;
    let rotY = baseYaw;
    let rotZ = 0;
    let offsetX = 0;
    let offsetY = 0;
    let hipDropY = 0;

    const prog = this.stateDuration > 0 ? Math.min(1, this.stateTimer / this.stateDuration) : 0;
    const speedRatio = Math.min(1.4, Math.abs(this.vx) / Math.max(1, this.cfg.speed));
    const isAtul = this.id === 'atul';
    const isArjun = this.id === 'arjun';
    const isAnshu = this.id === 'anshu';
    const isSaptak = this.id === 'saptak';
    const isRakshit = this.id === 'rakshit';

    // Default athletic fighting guard targets (model-space radians)
    let spineP = isArjun ? 0.14 : isAnshu ? 0.08 : isSaptak ? 0.10 : isRakshit ? 0.07 : 0.06, spineY = 0, spineR = 0;
    let chestP = isArjun ? 0.08 : isAnshu ? 0.05 : isSaptak ? 0.06 : isRakshit ? 0.04 : 0.04;
    let chestY = isArjun ? -0.22 : isAnshu ? -0.10 : isSaptak ? -0.24 : isRakshit ? -0.16 : -0.14, chestR = 0;
    let headP = -0.08, headY = isArjun ? 0.22 : isAnshu ? 0.10 : isSaptak ? 0.24 : isRakshit ? 0.16 : 0.14, headR = 0;

    // Right arm (Rakshit: chrome jet spray aimed slightly forward!)
    let uaRP = isAtul ? -0.45 : isArjun ? -0.82 : isAnshu ? -0.34 : isSaptak ? -0.48 : isRakshit ? -0.68 : -0.58;
    let uaRY = isArjun ? 0.22 : 0.12;
    let uaRR = isAtul ? -0.14 : isAnshu ? -0.28 : isSaptak ? -0.16 : isRakshit ? -0.10 : -0.12;
    let faRP = isAtul ? -0.35 : isArjun ? -1.42 : isAnshu ? -0.68 : isSaptak ? -0.62 : isRakshit ? -0.48 : -0.95, faRY = 0, faRR = 0;
    let haRP = isAtul ? 0.18 : isSaptak ? -0.24 : 0, haRY = 0, haRR = 0;

    // Left arm (high boxer guard / footballer balance / cricket lead hand)
    let uaLP = isArjun ? -0.92 : isAnshu ? -0.38 : isSaptak ? -0.62 : -0.68;
    let uaLY = isArjun ? -0.24 : -0.15;
    let uaLR = isAnshu ? 0.28 : 0.14;
    let faLP = isArjun ? -1.48 : isAnshu ? -0.74 : isSaptak ? -0.88 : -1.05, faLY = 0, faLR = 0;

    // Athletic staggered stance legs (subtle knee flex — never frozen straight!)
    let thRP = -0.18, thRR = -0.04, shRP = 0.24, ftRP = -0.06;
    let thLP = 0.16, thLR = 0.04, shLP = 0.18, ftLP = -0.12;
    let blendSpeed = 14;

    if (this.state === 'ko' || this.state === 'knockdown') {
      // Fall cleanly BACKWARD away from the strike!
      rotZ = this.facing * (Math.PI / 2);
      offsetY = 0.22;
      offsetX = -this.facing * 0.45;
      chestP = -0.25;
      uaRP = -0.8; uaRR = -0.6; uaLP = -0.7; uaLR = 0.6;
      thRP = -0.3; shRP = 0.45; thLP = 0.25; shLP = 0.2;
      blendSpeed = 10;
    } else if (this.state === 'victory') {
      // Celebratory winning bounce pose!
      const hop = Math.abs(Math.sin(this.animTime * 5.2));
      offsetY = hop * 0.16;
      spineP = -0.10; chestP = -0.08; headP = -0.12;
      uaRP = -2.25; uaRR = -0.35; faRP = -0.25;
      uaLP = -2.18; uaLR = 0.35; faLP = -0.25;
      thRP = -0.24; shRP = 0.32; thLP = 0.22; shLP = 0.22;
      blendSpeed = 14;
    } else if (this.state === 'intro') {
      // Unique 2.5s pre-match intro poses matching each roommate's personality!
      if (this.id === 'souvik') {
        hipDropY = -0.14; spineP = 0.18; chestY = -0.24;
        uaRP = -0.78 + Math.sin(this.animTime * 3) * 0.1; faRP = -0.72;
        uaLP = -0.64; faLP = -0.95;
      } else if (isAtul) {
        hipDropY = -0.08; thRP = -0.32; thLP = 0.32;
        chestY = Math.sin(this.animTime * 2.5) * 0.12;
        uaRP = -0.62; faRP = -0.32; haRP = 0.35;
      } else if (isAnshu) {
        const bounce = Math.abs(Math.sin(this.animTime * 6.0));
        offsetY = bounce * 0.12; spineP = 0.14;
        thRP = -0.24 * bounce; shRP = 0.42 * bounce;
        uaRP = -0.35; uaRR = -0.35; uaLP = -0.35; uaLR = 0.35;
      } else if (isArjun) {
        const weave = Math.sin(this.animTime * 8.5);
        hipDropY = -0.08 + Math.abs(weave) * 0.04;
        chestY = weave * 0.28;
        uaRP = weave > 0 ? -1.42 : -0.82; faRP = weave > 0 ? -0.15 : -1.42;
        uaLP = weave <= 0 ? -1.42 : -0.82; faLP = weave <= 0 ? -0.15 : -1.42;
      } else if (isSaptak) {
        const tap = Math.sin(this.animTime * 5.2);
        hipDropY = -0.10; spineP = 0.16; chestY = -0.32;
        uaRP = -0.52; faRP = -0.55; haRP = -0.35 + tap * 0.25;
      } else if (isRakshit) {
        const bounce = Math.abs(Math.sin(this.animTime * 4.8));
        offsetY = bounce * 0.08;
        chestY = -0.14;
        uaRP = -1.28; faRP = -0.18; // Relaxed bounce aiming chrome jet spray forward!
      }
      blendSpeed = 14;
    } else if (this.state === 'crouch') {
      hipDropY = -0.26;
      spineP = 0.34; chestP = 0.18; headP = -0.28;
      thRP = -0.78; shRP = 1.15; ftRP = -0.32;
      thLP = -0.58; shLP = 1.02; ftLP = -0.35;
      uaRP = isAtul ? -0.62 : -0.78; faRP = -1.05;
      uaLP = -0.85; faLP = -1.18;
      blendSpeed = 18;
    } else if (this.state === 'block') {
      hipDropY = -0.10;
      spineP = 0.22; chestP = 0.16; headP = -0.15;
      uaRP = -1.05; uaRY = 0.35; faRP = -1.25;
      uaLP = -1.12; uaLY = -0.35; faLP = -1.32;
      thRP = -0.28; shRP = 0.42; thLP = 0.32; shLP = 0.26;
      blendSpeed = 24;
    } else if (this.state === 'hitstun') {
      const stunLeft = Math.max(0, 1 - this.stateTimer / Math.max(0.1, this.stateDuration));
      rotZ = this.facing * (0.20 * stunLeft + 0.05);
      offsetX = Math.sin(this.animTime * 85) * 0.08 * stunLeft;
      spineP = -0.28 * stunLeft;
      chestP = -0.32 * stunLeft;
      headP = -0.45 * stunLeft;
      uaRP = -0.35; uaRR = -0.55 * stunLeft;
      uaLP = -0.45; uaLR = 0.55 * stunLeft;
      thRP = -0.22; shRP = 0.35; thLP = 0.28; shLP = 0.32;
      blendSpeed = 26;
    } else if (this.state === 'special' && isRakshit) {
      // Rakshit's Pressurized Jet Spray: shooting arm locked straight forward with high-pressure micro-recoil!
      blendSpeed = 24;
      const jitter = Math.sin(this.animTime * 75) * 0.05;
      offsetX = -this.facing * 0.06 + jitter * 0.4;
      spineP = -0.06; chestY = 0.18;
      uaRP = -1.46 + jitter; faRP = -0.08;
      uaLP = -0.82; faLP = -1.15;
      thLP = -0.28; shLP = 0.30; thRP = 0.24; shRP = 0.22;
    } else if (this.state === 'super' && isRakshit) {
      // Rakshit's 2-Hour Flush Tsunami: braced wide two-handed turbo beam sweep -> big forward flush wave push!
      blendSpeed = 18;
      if (prog < 0.72) {
        const sweep = Math.sin(this.animTime * 16) * 0.18;
        const jitter = Math.sin(this.animTime * 72) * 0.04;
        hipDropY = -0.12; spineP = -0.10; chestY = sweep * 0.7;
        uaRP = -1.48 + sweep + jitter; faRP = -0.06;
        uaLP = -1.36 + sweep * 0.6; faLP = -0.18;
        thLP = -0.38; shLP = 0.42; thRP = 0.32; shRP = 0.24;
      } else {
        spineP = 0.26; chestP = 0.16;
        uaRP = -1.62; faRP = -0.06;
        uaLP = -1.52; faLP = -0.08;
        offsetX = this.facing * 0.22;
      }
    } else if (this.state === 'light' || this.state === 'special') {
      blendSpeed = 24;
      if (isSaptak) {
        // Saptak's Bat Swing: high back-lift coil -> explosive front-foot cover drive across body!
        if (prog < 0.28) {
          const e = this.easePhase(prog / 0.28);
          hipDropY = -0.08 * e;
          chestY = -0.58 * e;
          spineP = 0.14 * e;
          uaRP = -0.18; uaRR = -0.52 * e; faRP = -0.95; haRP = 0.48 * e; // High bat back-lift!
          uaLP = -0.45; faLP = -1.12;
          thRP = 0.24; shRP = 0.30; thLP = -0.28; shLP = 0.36;
        } else if (prog < 0.70) {
          const e = this.easePhase((prog - 0.28) / 0.42);
          chestY = 0.62 * e;
          spineP = 0.24 * e;
          offsetX = this.facing * 0.24 * e;
          uaRP = -1.42 * e; uaRR = 0.38 * e; faRP = -0.18; haRP = -0.82 * e; // Sweeps bat straight forward!
          uaLP = -0.88; faLP = -0.95;
          thLP = -0.46 * e; shLP = 0.40;
          thRP = 0.36 * e; shRP = 0.16;
        } else {
          const rec = 1 - this.easePhase((prog - 0.70) / 0.30);
          chestY = 0.36 * rec;
          uaRP = -0.48 - 0.78 * rec; haRP = -0.24 - 0.46 * rec;
        }
      } else if (isAnshu) {
        // Anshu's Toe-Poke Shot: plant left foot, coil right leg back, snap fast low-forward kick!
        if (prog < 0.26) {
          const e = this.easePhase(prog / 0.26);
          hipDropY = -0.05 * e;
          chestY = -0.28 * e;
          spineP = -0.08 * e;
          thLP = -0.18 * e; shLP = 0.28 * e; // Planted support leg
          thRP = 0.56 * e; shRP = 0.72 * e; ftRP = 0.28 * e; // Coil kicking leg back
          uaRP = -0.18; uaRR = -0.38 * e; faRP = -0.55;
          uaLP = -0.52 * e; uaLR = 0.34 * e; faLP = -0.65;
        } else if (prog < 0.68) {
          const e = this.easePhase((prog - 0.26) / 0.42);
          chestY = 0.34 * e;
          spineP = -0.16 * e;
          offsetX = this.facing * 0.20 * e;
          thLP = -0.14; shLP = 0.22; ftLP = -0.08; // Support leg stays planted
          thRP = -1.28 * e; shRP = 0.08; ftRP = -0.35 * e; // Snappy straight toe-poke kick!
          uaRP = 0.36 * e; uaRR = -0.45 * e; faRP = -0.42;
          uaLP = -0.88 * e; uaLR = 0.38 * e; faLP = -0.58;
        } else {
          const rec = 1 - this.easePhase((prog - 0.68) / 0.32);
          thRP = -0.18 - 0.72 * rec; shRP = 0.24 - 0.12 * rec;
          chestY = 0.18 * rec;
        }
      } else if (prog < 0.26) {
        // Crisp wind-up coil
        const e = this.easePhase(prog / 0.26);
        chestY = -0.42 * e;
        spineP = 0.12 * e;
        uaRP = isAtul ? -0.15 : -0.25; faRP = -1.35;
        haRP = isAtul ? 0.55 : 0;
        uaLP = isArjun ? -1.42 * e : -0.78; faLP = isArjun ? -0.10 : -1.15;
        thRP = 0.18; thLP = -0.24; shLP = 0.28;
      } else if (prog < 0.68) {
        // Explosive snap jab-cross / Bhala straight spear thrust!
        const e = this.easePhase((prog - 0.26) / 0.42);
        chestY = 0.45 * e;
        spineP = 0.22 * e;
        offsetX = this.facing * (isAtul ? 0.24 : isArjun ? 0.22 : 0.18) * e;
        if (isAtul) {
          uaRP = -1.28 * e; faRP = -0.15; haRP = 0.92 * e; // Spears straight horizontally forward!
        } else if (isArjun) {
          uaRP = -1.52 * e; faRP = -0.04; // Snappy straight boxing cross!
          uaLP = -0.68; faLP = -1.52;
        } else {
          uaRP = -1.42 * e; faRP = -0.08; // Crisp forward jab extension!
        }
        if (!isArjun) { uaLP = -0.28; faLP = -1.18; }
        thLP = -0.38 * e; shLP = 0.34;
        thRP = 0.28 * e; shRP = 0.16;
      } else {
        // Smooth recovery back into guard
        const rec = 1 - this.easePhase((prog - 0.68) / 0.32);
        chestY = 0.28 * rec;
        uaRP = -0.58 - 0.65 * rec;
        faRP = -0.95 + 0.65 * rec;
      }
    } else if (this.state === 'heavy' || this.state === 'grab') {
      blendSpeed = 20;
      if (isSaptak && this.state === 'heavy') {
        // Saptak's Fast Bouncer: bowler leap-coil -> high overarm fast-bowl whip!
        if (prog < 0.32) {
          const e = this.easePhase(prog / 0.32);
          chestY = -0.62 * e;
          spineP = -0.16 * e;
          uaRP = 0.42 * e; uaRR = -0.42 * e; faRP = -0.45; haRP = 0.30; // Bowling coil
          uaLP = -1.85 * e; faLP = -0.18; // High front-arm lever pointing toward batter!
          thLP = -0.58 * e; shLP = 0.76 * e;
          thRP = 0.22; shRP = 0.24;
        } else if (prog < 0.74) {
          const e = this.easePhase((prog - 0.32) / 0.42);
          chestY = 0.68 * e;
          spineP = 0.30 * e;
          offsetX = this.facing * 0.26 * e;
          uaLP = -0.92; faLP = -0.82;
          uaRP = -1.78 * e; uaRR = 0.22 * e; faRP = -0.12; haRP = -0.92 * e; // Snap-whip bouncer release!
          thLP = -0.52 * e; shLP = 0.46;
          thRP = 0.42 * e; shRP = 0.14;
        } else {
          const rec = 1 - this.easePhase((prog - 0.74) / 0.26);
          chestY = 0.34 * rec;
          uaRP = -0.48 - 0.92 * rec;
        }
      } else if (isAnshu && this.state === 'heavy') {
        // Anshu's airborne Bicycle Kick: acrobatic back-flip rotation + scissor legs!
        if (prog < 0.20) {
          const e = this.easePhase(prog / 0.20);
          hipDropY = -0.18 * e;
          spineP = 0.22 * e;
          thRP = -0.62 * e; shRP = 0.88 * e;
          thLP = -0.52 * e; shLP = 0.84 * e;
          uaRP = 0.25 * e; uaRR = -0.45 * e;
          uaLP = 0.25 * e; uaLR = 0.45 * e;
        } else if (prog < 0.78) {
          const flipT = (prog - 0.20) / 0.58;
          rotZ = this.facing * flipT * Math.PI * 1.85;
          offsetY = 0.16 * Math.sin(flipT * Math.PI);
          spineP = -0.26;
          chestP = -0.14;
          // Overhead scissor-kick extension!
          thRP = -1.48; shRP = 0.12; ftRP = -0.38;
          thLP = -0.32; shLP = 1.05;
          uaRP = -0.35; uaRR = -0.78; faRP = -0.42;
          uaLP = -0.35; uaLR = 0.78; faLP = -0.42;
        } else {
          const rec = 1 - this.easePhase((prog - 0.78) / 0.22);
          rotZ = this.facing * 0.28 * rec;
          thRP = -0.22 - 0.65 * rec; shRP = 0.35;
        }
      } else if (prog < 0.30) {
        const e = this.easePhase(prog / 0.30);
        hipDropY = -0.08 * e;
        chestY = -0.58 * e;
        spineP = -0.12 * e;
        if (isAtul) {
          uaRP = -0.22; uaRR = -0.68 * e; faRP = -0.35; haRP = 0.45;
        } else {
          uaRP = -0.35; uaRR = -0.45 * e; faRP = -1.15;
          uaLP = -0.35; uaLR = 0.45 * e; faLP = -1.15;
        }
        thRP = 0.24; shRP = 0.28; thLP = -0.32; shLP = 0.38;
      } else if (prog < 0.72) {
        const e = this.easePhase((prog - 0.30) / 0.42);
        hipDropY = -0.12 * e;
        chestY = 0.56 * e;
        spineP = 0.26 * e;
        offsetX = this.facing * 0.26 * e;
        if (isAtul) {
          // Wide horizontal sweeping Bhala slash!
          uaRP = -1.18; uaRR = 0.48 * e; faRP = -0.12; haRP = 1.05 * e;
        } else if (isArjun) {
          // Wide bare-knuckle boxing hook with massive hip/shoulder torque!
          uaRP = -1.32; uaRR = 0.55 * e; faRP = -0.88;
          uaLP = -0.82; faLP = -1.48;
          chestY = 0.72 * e;
        } else {
          // Powerful double-arm hex blast thrust!
          uaRP = -1.45 * e; faRP = -0.12;
          uaLP = -1.35 * e; faLP = -0.12;
        }
        thLP = -0.48 * e; shLP = 0.44;
        thRP = 0.36 * e; shRP = 0.14;
      } else {
        const rec = 1 - this.easePhase((prog - 0.72) / 0.28);
        chestY = 0.32 * rec;
        uaRP = -0.55 - 0.65 * rec;
        faRP = -0.85 + 0.55 * rec;
      }
    } else if (this.state === 'super') {
      blendSpeed = 18;
      if (isSaptak) {
        // Saptak's Helicopter Six: deep crouched load -> full 360° whip torque & soaring overhead bat follow-through!
        if (prog < 0.26) {
          const e = this.easePhase(prog / 0.26);
          hipDropY = -0.22 * e;
          chestY = -0.78 * e;
          spineP = 0.24 * e;
          uaRP = 0.28 * e; uaRR = -0.62 * e; faRP = -0.75; haRP = 0.62 * e;
          uaLP = -0.55; faLP = -1.18;
          thRP = 0.32; shRP = 0.56; thLP = -0.52; shLP = 0.72;
        } else if (prog < 0.74) {
          const whipT = (prog - 0.26) / 0.48;
          rotY = baseYaw + this.facing * whipT * Math.PI * 2; // Iconic full helicopter spin!
          spineP = -0.14;
          chestY = 0.55;
          uaRP = -1.65; uaRR = -0.35; faRP = -0.25; haRP = -1.15 * Math.cos(whipT * Math.PI * 2);
          uaLP = -1.15; faLP = -0.78;
          thLP = -0.48; shLP = 0.42; thRP = 0.38; shRP = 0.22;
          offsetX = this.facing * 0.28 * Math.sin(whipT * Math.PI);
        } else {
          const rec = 1 - this.easePhase((prog - 0.74) / 0.26);
          chestY = 0.24 * rec;
          uaRP = -0.48 - 1.35 * rec; haRP = -0.24 - 0.65 * rec;
          spineP = -0.12 * rec;
        }
      } else if (isAnshu) {
        // Anshu's Top-Bins Rocket: step-back hop & deep coiled backswing -> explosive cannon kick follow-through!
        if (prog < 0.30) {
          const e = this.easePhase(prog / 0.30);
          offsetX = -this.facing * 0.18 * e;
          offsetY = 0.08 * Math.sin(e * Math.PI);
          spineP = -0.18 * e; chestY = -0.52 * e;
          thLP = -0.26 * e; shLP = 0.32 * e;
          thRP = 0.88 * e; shRP = 0.96 * e; ftRP = 0.34 * e; // Deep power backswing!
          uaRP = -0.12; uaRR = -0.68 * e; faRP = -0.35;
          uaLP = -0.62 * e; uaLR = 0.62 * e; faLP = -0.38;
        } else if (prog < 0.70) {
          const e = this.easePhase((prog - 0.30) / 0.40);
          offsetX = this.facing * 0.28 * e;
          spineP = -0.26 * e; chestY = 0.58 * e;
          thLP = -0.16; shLP = 0.22; ftLP = -0.06;
          thRP = -1.62 * e; shRP = 0.05; ftRP = -0.45 * e; // Full cannon follow-through!
          uaRP = 0.48 * e; uaRR = -0.65 * e; faRP = -0.32;
          uaLP = -0.92 * e; uaLR = 0.55 * e; faLP = -0.45;
        } else {
          const rec = 1 - this.easePhase((prog - 0.70) / 0.30);
          spineP = -0.16 * rec; chestY = 0.30 * rec;
          thRP = -0.18 - 1.10 * rec; shRP = 0.24 - 0.14 * rec;
        }
      } else if (isAtul) {
        // Atul's Bhala Impale: deep crouch coil -> blistering forward full-body lunge!
        if (prog < 0.22) {
          const e = this.easePhase(prog / 0.22);
          hipDropY = -0.24 * e;
          spineP = 0.32 * e; chestY = -0.45 * e;
          uaRP = -0.18; faRP = -1.15; haRP = 0.95 * e;
          thRP = 0.34; shRP = 0.65; thLP = -0.58; shLP = 0.85;
          rotY = this.facing === 1 ? Math.PI * 0.20 : -Math.PI * 0.20;
        } else if (prog < 0.68) {
          hipDropY = -0.14;
          spineP = 0.36; chestY = 0.42;
          uaRP = -1.46; faRP = -0.04; haRP = 1.32; // Full spear thrust straight forward!
          uaLP = 0.32; faLP = -0.45;
          thLP = -0.68; shLP = 0.52;
          thRP = 0.58; shRP = 0.12;
          offsetX = this.facing * 0.34;
        } else {
          const rec = 1 - this.easePhase((prog - 0.68) / 0.32);
          chestY = 0.25 * rec;
          uaRP = -0.6 - 0.7 * rec; faRP = -0.5 + 0.4 * rec;
        }
      } else if (isArjun) {
        // Arjun's Champion Flurry: blistering 5-hit alternating boxing barrage -> leaping skyward UPPERCUT!
        if (prog < 0.72) {
          const punchCycle = Math.sin(this.animTime * 46);
          hipDropY = -0.10 + Math.abs(punchCycle) * 0.05;
          chestY = punchCycle * 0.52;
          spineP = 0.26;
          uaRP = punchCycle > 0 ? -1.55 : -0.62;
          faRP = punchCycle > 0 ? -0.06 : -1.42;
          uaLP = punchCycle <= 0 ? -1.55 : -0.62;
          faLP = punchCycle <= 0 ? -0.06 : -1.42;
          thLP = -0.38; shLP = 0.36;
          thRP = 0.32; shRP = 0.22;
          offsetX = this.facing * 0.24;
        } else {
          // Soaring finishing uppercut!
          spineP = -0.22; chestP = -0.18; chestY = 0.65;
          uaRP = -2.25; faRP = -0.65;
          uaLP = -0.45; faLP = -1.42;
          thRP = -0.55; shRP = 0.62;
          thLP = 0.42; shLP = 0.18;
          offsetY = 0.18;
        }
      } else {
        // Souvik's Black Magic Curse: hands skyward chest-arch -> violent downward slam!
        if (prog < 0.44) {
          const e = this.easePhase(prog / 0.44);
          rotY = this.facing === 1 ? Math.PI * 0.16 : -Math.PI * 0.16;
          spineP = -0.24 * e; chestP = -0.18 * e; headP = -0.25 * e;
          uaRP = -2.45 * e; uaRR = -0.35 * e; faRP = -0.18;
          uaLP = -2.38 * e; uaLR = 0.35 * e; faLP = -0.18;
          thRP = -0.26; thLP = 0.28; shRP = 0.22; shLP = 0.22;
        } else {
          const e = this.easePhase((prog - 0.44) / 0.56);
          spineP = 0.34 * (1 - e * 0.25); chestP = 0.22; headP = 0.18;
          uaRP = -0.95; faRP = -0.25;
          uaLP = -0.95; faLP = -0.25;
          hipDropY = -0.14;
          thRP = -0.42; shRP = 0.48; thLP = 0.32; shLP = 0.32;
        }
      }
    } else if (this.state === 'jump') {
      // Dynamic aerial knee-tuck & raised balance arms!
      const rise = Math.max(-1, Math.min(1, this.vy / 8.0));
      spineP = rise > 0 ? -0.08 : 0.16;
      thRP = -0.78; shRP = 0.96; ftRP = 0.24;
      thLP = 0.32; shLP = 0.58; ftLP = 0.18;
      uaRP = isAtul ? -0.75 : -1.25; faRP = -0.65;
      uaLP = -1.18; faLP = -0.75;
      blendSpeed = 16;
    } else if (this.state === 'walk') {
      // Real alternating leg stride + knee flexion + hip bob + arm pump!
      const stride = this.animTime * (9.5 + speedRatio * 2.8);
      const s = Math.sin(stride);
      const c = Math.cos(stride);
      hipDropY = Math.abs(c) * 0.055 - 0.03;
      spineP = 0.14;
      chestY = -s * 0.18;
      headY = s * 0.14;
      // Alternating legs with natural rear-ward knee bend during swing!
      thRP = s * 0.52 * speedRatio;
      shRP = Math.max(0.08, -c * 0.58 + 0.22) * speedRatio;
      ftRP = -thRP * 0.35;
      thLP = -s * 0.52 * speedRatio;
      shLP = Math.max(0.08, c * 0.58 + 0.22) * speedRatio;
      ftLP = -thLP * 0.35;
      // Opposite arm swing (Atul steadies his Bhala; Saptak steadies his cricket bat!)
      if (isAtul) {
        uaRP = -0.52 + s * 0.14; faRP = -0.45; haRP = 0.22;
      } else if (isSaptak) {
        uaRP = -0.44 + s * 0.16; faRP = -0.58; haRP = -0.22;
      } else {
        uaRP = -0.48 - s * 0.42 * speedRatio; faRP = -0.82;
      }
      uaLP = -0.48 + s * 0.42 * speedRatio; faLP = -0.82;
      blendSpeed = 18;
    } else {
      // Live breathing fighting idle stance!
      const breath = Math.sin(this.animTime * 3.4);
      hipDropY = breath * 0.018;
      chestP = 0.04 + breath * 0.025;
      uaRP += breath * 0.04;
      uaLP -= breath * 0.04;
      rotY = baseYaw + Math.sin(this.animTime * 1.4) * 0.04;
    }

    if (this.landSquashTimer > 0) {
      const sq = this.landSquashStrength;
      hipDropY -= sq * 0.65;
      scaleY *= 1 - sq * 0.45;
      scaleX *= 1 + sq * 0.25;
      scaleZ *= 1 + sq * 0.25;
      thRP -= sq * 1.1; shRP += sq * 1.8;
      thLP -= sq * 1.0; shLP += sq * 1.6;
    }

    // Apply all 16 bone rotations smoothly via model-space rest conversion!
    if (this.glbBones.size > 0) {
      const hips = this.glbBones.get('Hips');
      if (hips) {
        hips.bone.position.y = hips.restLocalPos.y + (hipDropY * 0.52);
      }
      this.setBoneTarget('Spine', spineP, spineY, spineR, blendSpeed, dt);
      this.setBoneTarget('Chest', chestP, chestY, chestR, blendSpeed, dt);
      this.setBoneTarget('Head', headP, headY, headR, blendSpeed, dt);

      this.setBoneTarget('UpperArm_R', uaRP, uaRY, uaRR, blendSpeed, dt);
      this.setBoneTarget('Forearm_R', faRP, faRY, faRR, blendSpeed, dt);
      this.setBoneTarget('Hand_R', haRP, haRY, haRR, blendSpeed, dt);

      this.setBoneTarget('UpperArm_L', uaLP, uaLY, uaLR, blendSpeed, dt);
      this.setBoneTarget('Forearm_L', faLP, faLY, faLR, blendSpeed, dt);

      this.setBoneTarget('Thigh_R', thRP, 0, thRR, blendSpeed, dt);
      this.setBoneTarget('Shin_R', shRP, 0, 0, blendSpeed, dt);
      this.setBoneTarget('Foot_R', ftRP, 0, 0, blendSpeed, dt);

      this.setBoneTarget('Thigh_L', thLP, 0, thLR, blendSpeed, dt);
      this.setBoneTarget('Shin_L', shLP, 0, 0, blendSpeed, dt);
      this.setBoneTarget('Foot_L', ftLP, 0, 0, blendSpeed, dt);
    }

    root.position.set(offsetX, offsetY, 0);
    root.rotation.set(rotX, rotY, rotZ + this.leanAngle);
    root.scale.set(scaleX, scaleY, scaleZ);

    // Animate Souvik's floating 3D purple skull & runes tracking his REAL rigged right hand + spring lag!
    if (this.glbSkullParts.length > 0 && this.glbModelRef && this.glbHandBone) {
      this.glbModelRef.updateMatrixWorld(true);
      this.glbHandBone.getWorldPosition(this.tmpHandWorld);
      this.glbModelRef.worldToLocal(this.tmpHandWorld);
      const skullBase = this.glbSkullParts[0].basePos;
      for (const part of this.glbSkullParts) {
        const bob = Math.sin(this.animTime * 4.2 + (part.isRune ? part.idx * 1.4 : 0)) * (part.isRune ? 0.032 : 0.045);
        const lagMul = part.isRune ? 1.35 : 1.0;
        const rel = this.tmpSkullTarget.copy(part.basePos).sub(skullBase);
        part.obj.position.set(
          this.tmpHandWorld.x + rel.x + this.skullLagX * lagMul + 0.14,
          this.tmpHandWorld.y + rel.y + bob + this.skullLagY * lagMul + 0.18,
          this.tmpHandWorld.z + rel.z + 0.16
        );
        part.obj.rotation.copy(part.baseRot);
        if (part.isRune) part.obj.rotation.y += this.animTime * (1.8 + part.idx * 0.35);

        if (this.state === 'light' || this.state === 'heavy') {
          const thrust = prog < 0.26 ? -0.06 : prog < 0.68 ? 0.42 : 0.12;
          part.obj.position.z += thrust;
        } else if (this.state === 'super') {
          if (prog < 0.44) {
            const a = prog * 18;
            part.obj.position.y += 0.45;
            part.obj.position.x += Math.cos(a) * 0.18;
            part.obj.position.z += 0.15 + Math.sin(a) * 0.12;
            part.obj.rotation.y += a;
          } else {
            part.obj.position.z += 0.52;
          }
        }
      }
    }
  }

  private animateBillboard(): void {
    if (this.glbRoot) {
      this.animateGLB();
      return;
    }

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

    if (this.state === 'ko' || this.state === 'knockdown') {
      rotZ = this.facing * (Math.PI / 2); // Fall cleanly backward away from hit
      offsetY = 0.38;
    } else if (this.state === 'victory') {
      offsetY = 1.04 + Math.abs(Math.sin(this.animTime * 5.2)) * 0.16;
      scaleY = 1.04;
    } else if (this.state === 'intro') {
      const bounce = Math.abs(Math.sin(this.animTime * 5.0));
      offsetY = 1.04 + (this.id === 'rakshit' || this.id === 'anshu' ? bounce * 0.1 : bounce * 0.04);
      rotZ = this.id === 'rakshit' ? -this.facing * 0.12 : 0;
    } else if (this.state === 'crouch') {
      scaleY = 0.72;
      scaleX = 1.1;
      offsetY = 0.75;
    } else if (this.state === 'hitstun') {
      const stunLeft = Math.max(0, 1 - this.stateTimer / Math.max(0.1, this.stateDuration));
      rotZ = this.facing * (0.24 * stunLeft + 0.06);
      offsetX = Math.sin(this.animTime * 85) * 0.09 * stunLeft;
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
      const sq = this.landSquashStrength;
      scaleY *= 1 - sq;
      scaleX *= 1 + sq * 0.72;
      offsetY *= 1 - sq * 0.75;
    }

    this.spriteMesh.scale.set(this.facing * scaleX, scaleY, 1);
    this.spriteMesh.rotation.set(0, rotY, rotZ + this.leanAngle * 0.85);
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
    const mv = this.meta.light;
    this.state = 'light';
    this.stateTimer = 0;
    this.stateDuration = mv.startup + mv.active + mv.recovery;
    this.attackHitApplied = false;
    // Per-fighter forward step / snap impulse on Light attack
    if (this.id === 'atul') {
      this.vx = this.facing * 3.1;
      hooks.audio.playSpearWhoosh();
    } else if (this.id === 'arjun') {
      this.vx = this.facing * 3.0;
    } else if (this.id === 'saptak') {
      this.vx = this.facing * 2.5;
      hooks.audio.playBatCrack();
    } else if (this.id === 'anshu') {
      this.vx = this.facing * 3.2; // Dash-in low kick
      hooks.audio.playFootballKick();
    } else if (this.id === 'rakshit') {
      this.vx = this.facing * 3.2; // Quick slap/whip tilt
    } else {
      this.vx = this.facing * 2.0;
      hooks.audio.playHexHum();
    }
  }

  private startHeavy(hooks: GameHooks): void {
    const mv = this.meta.heavy;
    this.state = 'heavy';
    this.stateTimer = 0;
    this.stateDuration = mv.startup + mv.active + mv.recovery;
    this.attackHitApplied = false;
    if (this.id === 'souvik') {
      this.vx = 0;
      hooks.audio.playHexHum();
      hooks.particles.spawnShockwave(this.x, 0.25, 0.4, 0x8b5cf6, 0.4, 2.8, 0.35);
    } else if (this.id === 'atul') {
      this.vx = this.facing * 4.4;
      if (this.isGrounded) this.vy = 4.2; // Hop-up overhead Bhala slam!
      hooks.audio.playSpearWhoosh();
    } else if (this.id === 'arjun') {
      this.vx = this.facing * 3.6;
      if (this.isGrounded) this.vy = 5.4; // Rising vertical uppercut pop!
    } else if (this.id === 'saptak') {
      this.vx = this.facing * 3.4; // Full 360° helicopter swing drive
      hooks.audio.playBatCrack();
    } else if (this.id === 'anshu') {
      if (this.isGrounded) {
        this.vy = 7.4; // Mid-air spinning flip-kick!
        this.vx = this.facing * 4.6;
      }
      hooks.audio.playFootballKick();
    } else if (this.id === 'rakshit') {
      this.vx = this.facing * 2.4;
      hooks.audio.playJetSpray(0.24);
    }
  }

  private startSpecial(hooks: GameHooks): void {
    const mv = this.meta.special;
    this.state = 'special';
    this.stateTimer = 0;
    this.stateDuration = mv.startup + mv.active + mv.recovery;
    this.attackHitApplied = false;
    this.specialHitsDone = 0;

    if (this.id === 'souvik') {
      this.vx = -this.facing * 1.4;
      hooks.audio.playHexHum();
    } else if (this.id === 'atul') {
      this.vx = this.facing * 11.5; // High-speed lunging Bhala charge!
      hooks.audio.playSpearWhoosh();
    } else if (this.id === 'anshu') {
      this.vx = -this.facing * 1.2;
      hooks.audio.playFootballKick();
    } else if (this.id === 'arjun') {
      this.vx = this.facing * 7.8; // Low duck-dash forward into 3-hit flurry!
    } else if (this.id === 'saptak') {
      this.vx = -this.facing * 1.4;
      if (this.isGrounded) this.vy = 2.4;
      hooks.audio.playBatCrack();
    } else if (this.id === 'rakshit') {
      this.vx = -this.facing * 2.4;
      hooks.audio.playJetSpray(0.32);
    }
  }

  private hitsAABB(opponent: Fighter3D, hb: { offsetX: number; offsetY: number; width: number; height: number }): boolean {
    const cx = this.x + this.facing * hb.offsetX;
    const cy = this.y + hb.offsetY;
    const oppCx = opponent.x;
    const oppCy = opponent.y + this.meta.scaleHeight * 0.48;
    const oppW = 0.85;
    const oppH = 1.95;
    return (
      Math.abs(cx - oppCx) <= (hb.width + oppW) * 0.5 &&
      Math.abs(cy - oppCy) <= (hb.height + oppH) * 0.5
    );
  }

  private updateSpecialState(dt: number, opponent: Fighter3D, hooks: GameHooks): void {
    this.stateTimer += dt;
    const mv = this.meta.special;
    const inActive = this.stateTimer >= mv.startup && this.stateTimer <= mv.startup + mv.active;

    if (this.id === 'atul' && inActive) {
      this.vx = this.facing * 11.5;
      if (!this.attackHitApplied && this.hitsAABB(opponent, mv.hitbox)) {
        this.attackHitApplied = true;
        this.applyHit(opponent, hooks, mv.dmg, mv.knockbackX * this.facing, mv.hitstun, true, false, mv.knockbackY, mv.wallBounce, mv.groundBounce, 0);
        hooks.particles.spawnShockwave(opponent.x, opponent.y + 1.1, 0.4, 0xfb923c, 0.4, 2.2, 0.28);
      }
    } else if (this.id === 'arjun' && inActive) {
      // Rapid 3-hit flurry burst!
      const times = [mv.startup + 0.02, mv.startup + 0.12, mv.startup + 0.22];
      if (this.specialHitsDone < times.length && this.stateTimer >= times[this.specialHitsDone]) {
        const idx = this.specialHitsDone++;
        this.vx = this.facing * 4.2;
        if (this.hitsAABB(opponent, mv.hitbox)) {
          const isLast = idx === 2;
          this.applyHit(opponent, hooks, mv.dmg, (isLast ? 5.8 : 2.2) * this.facing, mv.hitstun, isLast, false, isLast ? 4.4 : 0.8, isLast, isLast, 0);
        }
      }
    } else if (!this.attackHitApplied && this.stateTimer >= mv.startup) {
      this.attackHitApplied = true;
      const pCfg = this.meta.projectile;
      if (pCfg) {
        this.spawnProjectileFromCfg(pCfg, hooks, this.id === 'anshu' ? 0.45 : 1.08);
        if (this.id === 'rakshit') {
          hooks.particles.burst(this.x + this.facing * 0.85, 1.05, 0.45, 0xcffafe, 10, 4.0);
          hooks.particles.spawnFloorMark(this.x + this.facing * 1.6, 0.4, 0x38bdf8, 1.1);
        }
      }
    } else if (this.isGrounded) {
      this.vx *= Math.pow(0.05, dt);
    }

    if (this.stateTimer >= this.stateDuration) {
      this.state = this.isGrounded ? 'idle' : 'jump';
      this.stateTimer = 0;
    }
  }

  private spawnProjectileFromCfg(pCfg: NonNullable<Fighter3DMeta['projectile']>, hooks: GameHooks, spawnY: number): void {
    hooks.spawnProjectile(
      this.makeProj(
        pCfg.kind,
        this.x + this.facing * 0.75,
        spawnY,
        this.facing * pCfg.speed,
        pCfg.vy,
        pCfg.gravity,
        pCfg.bounces,
        pCfg.radius,
        pCfg.dmg,
        pCfg.knockback,
        true,
        false,
        pCfg.color,
        pCfg.kind === 'anshu_football' || pCfg.kind === 'cricket_bouncer',
        pCfg.slipperyDur,
        false
      )
    );
  }

  private updateAttackState(dt: number, opponent: Fighter3D, hooks: GameHooks): void {
    this.stateTimer += dt;
    // Apply ground deceleration during attack follow-through so lunges feel weighty & planted
    if (this.isGrounded) {
      const decel = 16;
      if (Math.abs(this.vx) <= decel * dt) this.vx = 0;
      else this.vx -= Math.sign(this.vx) * decel * dt;
    }
    const mv = this.state === 'heavy' ? this.meta.heavy : this.meta.light;
    const hitStart = this.state === 'grab' ? this.stateDuration * 0.32 : mv.startup;
    if (!this.attackHitApplied && this.stateTimer >= hitStart) {
      this.attackHitApplied = true;

      if (this.state === 'grab') {
        if (Math.abs(opponent.x - this.x) < 1.6 && Math.abs(opponent.y - this.y) < 1.2) {
          hooks.audio.playGrab();
          this.applyHit(opponent, hooks, 12, 6.2 * this.facing, 0.38, true, true, 4.4, true, true, 0);
          hooks.onNews(`${this.cfg.shortName} GRABS ${opponent.cfg.shortName} AND THROWS THEM ACROSS ROOM 6!`);
        }
      } else if (this.state === 'light') {
        if (this.hitsAABB(opponent, mv.hitbox)) {
          this.applyHit(opponent, hooks, mv.dmg, mv.knockbackX * this.facing, mv.hitstun, false, false, mv.knockbackY, mv.wallBounce, mv.groundBounce, mv.slipperyDur);
        }
      } else if (this.state === 'heavy') {
        if (this.id === 'souvik') {
          hooks.particles.spawnFloorMark(this.x, 0.4, 0x8b5cf6, 1.8);
          hooks.particles.spawnShockwave(this.x, 0.15, 0.4, 0xc084fc, 0.5, 3.0, 0.38);
        } else if (this.id === 'atul') {
          hooks.particles.burst(this.x + this.facing * 1.1, 0.1, 0.4, 0xfbbf24, 8, 3.8);
        }
        if (this.hitsAABB(opponent, mv.hitbox)) {
          this.applyHit(opponent, hooks, mv.dmg, mv.knockbackX * this.facing, mv.hitstun, true, false, mv.knockbackY, mv.wallBounce, mv.groundBounce, mv.slipperyDur);
        }
      }
    }

    if (this.stateTimer >= this.stateDuration) {
      this.state = this.isGrounded ? 'idle' : 'jump';
      this.stateTimer = 0;
    }
  }

  private makeProj(
    type: ProjectileKind,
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
    color: number,
    spin = false,
    slipperyDur = 0,
    wallBounce = false
  ): Projectile3D {
    let mesh: THREE.Object3D;
    if (type === 'skull_orb') {
      mesh = this.makeMiniSkullMesh(color, radius);
    } else if (type === 'anshu_football' || type === 'top_bins_rocket') {
      mesh = this.makeFootballMesh(radius, isSuper);
    } else if (type === 'cricket_bouncer' || type === 'helicopter_six') {
      mesh = this.makeCricketBallMesh(radius, isSuper);
    } else if (type === 'jet_spray') {
      const m = new THREE.Mesh(
        new THREE.BoxGeometry(1.35, 0.24, 0.24),
        new THREE.MeshBasicMaterial({ color: 0xe0f2fe })
      );
      const halo = new THREE.Mesh(
        new THREE.BoxGeometry(1.55, 0.40, 0.40),
        new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false })
      );
      m.add(halo);
      mesh = m;
    } else {
      const m = new THREE.Mesh(
        new THREE.SphereGeometry(radius, 12, 12),
        new THREE.MeshBasicMaterial({ color })
      );
      const halo = new THREE.Mesh(
        new THREE.SphereGeometry(radius * 1.55, 12, 12),
        new THREE.MeshBasicMaterial({ color, transparent: true, opacity: isSuper ? 0.55 : 0.38, blending: THREE.AdditiveBlending, depthWrite: false })
      );
      m.add(halo);
      mesh = m;
    }

    mesh.position.set(x, y, 0.4);
    this.scene.add(mesh);
    return { mesh, owner: this, type, vx, vy, gravity, bounces, radius, dmg, knockback, isHeavy, isSuper, color, spin, slipperyDur, wallBounce };
  }

  applyHit(
    opponent: Fighter3D,
    hooks: GameHooks,
    dmg: number,
    knockbackX: number,
    hitstun: number,
    isHeavy: boolean,
    bypassBlock: boolean,
    knockbackY = 0,
    wallBounce = false,
    groundBounce = false,
    slipperyDur = 0
  ): void {
    if (opponent.state === 'ko' || opponent.invincible) return;
    const blocked = !bypassBlock && opponent.state === 'block';
    // Block reduces damage by 80% & pushes attacker away!
    const finalDmg = blocked ? Math.max(1, Math.round(dmg * 0.2)) : dmg;
    const slipMult = !blocked && opponent.slipperyTimer > 0 ? 1.55 : 1.0;

    opponent.hp = Math.max(0, opponent.hp - finalDmg);
    opponent.vx = (blocked ? knockbackX * 0.35 : knockbackX * slipMult);
    if (blocked) {
      this.vx = -Math.sign(knockbackX || this.facing) * 2.1; // Push attacker back on block!
    }
    if (!blocked && slipperyDur > 0) {
      opponent.slipperyTimer = Math.max(opponent.slipperyTimer, slipperyDur);
      hooks.onFloatingTag(opponent.x, opponent.y + 2.35, 'SLIPPERY!', '#22d3ee');
    }
    if (!blocked && (isHeavy || bypassBlock || knockbackY > 0)) {
      opponent.vy = Math.max(opponent.vy, knockbackY > 0 ? knockbackY : isHeavy ? 3.8 : 4.2);
      opponent.groundBounceReady = groundBounce || isHeavy || bypassBlock;
      opponent.wallBounceReady = wallBounce || isHeavy || bypassBlock;
    }
    opponent.hitWhiteFrames = 2;

    if (!blocked) {
      opponent.state = 'hitstun';
      opponent.stateTimer = 0;
      opponent.stateDuration = hitstun;
      if (isHeavy) {
        hooks.audio.playHeavyHit();
        hooks.audio.playBigHitMeme();
        hooks.triggerHitStop(0.06);
        hooks.triggerShake(0.24, 0.16);
        hooks.onImpactFlash(this.cfg.cssColor, false);
      } else {
        hooks.audio.playLightHit();
        hooks.triggerHitStop(0.04);
        hooks.triggerShake(0.09, 0.08);
      }
      const dirX = Math.sign(knockbackX) || this.facing;
      const impactX = (this.x + opponent.x) * 0.5;
      hooks.particles.spawnHitEffect(impactX, opponent.y + 1.15, 0.4, this.cfg.color, dirX, isHeavy, false);
      hooks.physics.spawnImpactDebris(impactX, opponent.y + 1.15, dirX, this.cfg.color, isHeavy ? 6 : 3, isHeavy ? 6.8 : 4.2);
      this.displayCombo++;
      this.comboWindow = 1.5;
      const moveLabel = bypassBlock ? 'GRAB SLAM!' : this.state === 'special' ? `${this.meta.special.name.toUpperCase()}!` : isHeavy ? `${this.meta.heavy.name.toUpperCase()}!` : `${this.meta.light.name.toUpperCase()}!`;
      hooks.onFloatingTag(opponent.x, opponent.y + 1.9, `-${finalDmg}`, isHeavy ? '#fb923c' : '#fde047');
      if (this.displayCombo >= 2) {
        hooks.onCombo(this.playerNum, this.displayCombo, moveLabel);
      }
    } else {
      hooks.audio.playBlock();
      const dirX = Math.sign(knockbackX) || this.facing;
      hooks.particles.spawnBlockEffect(opponent.x - dirX * 0.35, opponent.y + 1.15, 0.4, dirX);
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

  private startSuper(hooks: GameHooks, opponent: Fighter3D): void {
    this.superMeter = 0;
    this.state = 'super';
    this.stateTimer = 0;
    this.superPhase = 0;
    this.superHitsDone = 0;
    this.vx = 0;
    this.invincible = true;
    this.stateDuration = this.meta.superMove.duration;
    opponent.freezeForSuper(this.stateDuration);
    hooks.onSuperStart(this, this.stateDuration);
    hooks.triggerSuperCue(this);
    hooks.audio.playSuperCue(this.id);

    const memeCaptions: Record<FighterId, string> = {
      souvik: 'SOUVIK NE BOLA: YE KALA JADU LOCK HAI BHAI!',
      atul: 'ATUL KA GAON KA BHALA STORM — HAT JAO SAAMNE SE!',
      arjun: 'ARJUN: GALI BOXER BARRAGE — ABHI MAZA AAYEGA NA BHIDU!',
      saptak: 'SAPTAK KA HELICOPTER SIX FINISHER — STADIUM KE BAHAR!',
      anshu: 'ANSHU: CAPTAIN #5 ROCKET SHOT — GOOOAL!',
      rakshit: 'RAKSHIT: 2-HOUR FLUSH TSUNAMI — RUKO ZARA, SABAR KARO!',
    };
    hooks.onNews(memeCaptions[this.id]);
    hooks.setArenaDim(true, this.meta.superMove.tintHex);
  }

  private updateSuperState(dt: number, opponent: Fighter3D, hooks: GameHooks): void {
    this.stateTimer += dt;
    this.clearVFX();

    if (this.id === 'souvik') {
      // KALA JADU LOCK: giant translucent purple skull dome scales up + 3 sequential lightning bolts juggle defender!
      if (this.stateTimer < 0.55) {
        this.gravityScale = 0.25;
        this.vy = Math.max(this.vy, 1.5);
      } else {
        this.gravityScale = 1.15;
      }
      const domeScale = Math.min(1.6, 0.35 + (this.stateTimer / 0.45) * 1.25);
      const dome = new THREE.Mesh(
        new THREE.SphereGeometry(1.1, 14, 12),
        new THREE.MeshBasicMaterial({ color: 0x8b5cf6, transparent: true, opacity: 0.28, wireframe: true })
      );
      dome.scale.setScalar(domeScale);
      dome.position.set(opponent.x, 1.15, 0.4);
      this.vfxGroup.add(dome);

      const boltTimes = [0.42, 0.80, 1.18];
      for (let i = 0; i < boltTimes.length; i++) {
        if (this.stateTimer >= boltTimes[i] && this.stateTimer <= boltTimes[i] + 0.28) {
          const bolt = new THREE.Mesh(
            new THREE.CylinderGeometry(0.28, 0.42, 6.5, 8),
            new THREE.MeshBasicMaterial({ color: i === 2 ? 0xe9d5ff : 0xa855f7, transparent: true, opacity: 0.86 })
          );
          bolt.position.set(opponent.x + (i - 1) * 0.2, 3.2, 0.4);
          this.vfxGroup.add(bolt);
        }
      }
      if (this.superHitsDone < boltTimes.length && this.stateTimer >= boltTimes[this.superHitsDone]) {
        const isLast = this.superHitsDone === 2;
        this.superHitsDone++;
        this.applySuperDmg(opponent, hooks, isLast ? 18 : 13, (isLast ? 7.4 : 1.2) * this.facing, isLast ? 7.6 : 4.8);
      }
    } else if (this.id === 'atul') {
      // GAON KA BHALA STORM: glowing orange energy cone + horizontal rocket dash + trailing shockwave rings!
      const cone = new THREE.Mesh(
        new THREE.ConeGeometry(0.95, 2.5, 14, 1, true),
        new THREE.MeshBasicMaterial({ color: 0xf97316, transparent: true, opacity: 0.46, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false })
      );
      cone.rotation.z = this.facing === 1 ? -Math.PI / 2 : Math.PI / 2;
      cone.position.set(this.x + this.facing * 0.55, this.y + 1.15, 0.45);
      this.vfxGroup.add(cone);

      if (this.stateTimer >= 0.22 && this.stateTimer <= 1.05) {
        this.vx = this.facing * 16.5;
        this.gravityScale = 0.35;
        if (Math.random() < 0.65) {
          hooks.particles.spawnShockwave(this.x - this.facing * 0.4, 1.15, 0.4, 0xfb923c, 0.3, 1.5, 0.22);
        }
        if (this.superPhase === 0 && Math.abs(opponent.x - this.x) < 2.15) {
          this.superPhase = 1;
          this.applySuperDmg(opponent, hooks, this.meta.superMove.dmg, 12.2 * this.facing, 5.4);
        }
      } else {
        this.vx *= 0.80;
      }
    } else if (this.id === 'arjun') {
      // GALI BOXER BARRAGE: fast dash in front of rival -> rapid 7-hit jittering flurry -> golden upward launch!
      if (this.superPhase === 0 && this.stateTimer >= 0.14) {
        this.superPhase = 1;
        this.x = Math.max(STAGE_MIN_X + 0.5, Math.min(STAGE_MAX_X - 0.5, opponent.x - this.facing * 1.15));
      }
      const hitTimes = [0.22, 0.36, 0.50, 0.64, 0.78, 0.92, 1.18];
      if (this.superHitsDone < hitTimes.length && this.stateTimer >= hitTimes[this.superHitsDone]) {
        const isFinal = this.superHitsDone === 6;
        this.superHitsDone++;
        this.vx = this.facing * (isFinal ? 4.2 : 1.5);
        if (isFinal && this.isGrounded) this.vy = 7.4;
        if (Math.abs(opponent.x - this.x) < 2.4) {
          this.applySuperDmg(opponent, hooks, isFinal ? 17 : 5, (isFinal ? 8.4 : 0.9) * this.facing, isFinal ? 8.8 : 1.4);
          if (isFinal) {
            hooks.particles.spawnShockwave(opponent.x, opponent.y + 1.2, 0.45, 0xfacc15, 0.4, 2.8, 0.34);
          }
        }
      }
    } else if (this.id === 'saptak') {
      // HELICOPTER SIX FINISHER: flaming red ball tossed upward -> spinning dash slam -> fiery six + "SIX!" flash!
      if (this.stateTimer < 0.45) {
        const tossBall = this.makeCricketBallMesh(0.24, true);
        tossBall.position.set(this.x + this.facing * 0.4, 1.3 + (this.stateTimer / 0.45) * 1.8, 0.45);
        this.vfxGroup.add(tossBall);
      } else if (this.superPhase === 0) {
        this.superPhase = 1;
        this.vx = -this.facing * 2.2;
        hooks.audio.playBatCrack();
        hooks.onFloatingTag(this.x, this.y + 2.5, 'SIX!', '#facc15');
        hooks.spawnProjectile(this.makeProj('helicopter_six', this.x + this.facing * 0.7, 1.15, this.facing * 16.5, 0.6, 0, false, 0.30, this.meta.superMove.dmg, 10.2, false, true, 0xf97316, true, 0, true));
      }
    } else if (this.id === 'anshu') {
      // CAPTAIN #5 ROCKET SHOT: slow-mo mid-air flip rotation -> oversized blazing blue-aura 3D football blast!
      if (this.stateTimer < 0.55) {
        this.gravityScale = 0.35;
        this.vy = Math.max(this.vy, 2.2);
      }
      if (this.superPhase === 0 && this.stateTimer >= 0.50) {
        this.superPhase = 1;
        this.vx = -this.facing * 3.6;
        hooks.spawnProjectile(this.makeProj('top_bins_rocket', this.x + this.facing * 0.75, 1.0, this.facing * 16.5, 0, 0, false, 0.38, this.meta.superMove.dmg, 9.8, false, true, 0x38bdf8, true, 0, true));
      }
    } else if (this.id === 'rakshit') {
      // 2-HOUR FLUSH TSUNAMI: thick cyan beam traps opponent -> spinning cyan ring vortex ticking HP -> launch across room!
      if (this.stateTimer >= 0.25 && this.stateTimer < 1.35) {
        const beam = new THREE.Mesh(
          new THREE.BoxGeometry(Math.max(2.0, Math.abs(opponent.x - this.x) + 0.6), 0.62, 0.52),
          new THREE.MeshBasicMaterial({ color: 0x22d3ee, transparent: true, opacity: 0.78 })
        );
        beam.position.set((this.x + opponent.x) * 0.5, 1.08, 0.42);
        this.vfxGroup.add(beam);

        const vortex = new THREE.Mesh(
          new THREE.TorusGeometry(0.95, 0.14, 8, 22),
          new THREE.MeshBasicMaterial({ color: 0x67e8f9 })
        );
        vortex.position.set(opponent.x, 1.15, 0.25);
        vortex.rotation.z = this.animTime * 14;
        this.vfxGroup.add(vortex);

        const tickTimes = [0.35, 0.68, 1.02];
        if (this.superHitsDone < tickTimes.length && this.stateTimer >= tickTimes[this.superHitsDone]) {
          this.superHitsDone++;
          this.vx = -this.facing * 1.4;
          hooks.audio.playJetSpray(0.28, true);
          this.applySuperDmg(opponent, hooks, 8, 0.5 * this.facing, 0.8);
        }
      }
      if (this.superPhase === 0 && this.stateTimer >= 1.35) {
        this.superPhase = 1;
        hooks.audio.playFlushWave();
        hooks.particles.spawnFloorMark(opponent.x, 0.4, 0x38bdf8, 2.2);
        this.applySuperDmg(opponent, hooks, 22, 11.4 * this.facing, 6.2);
      }
      if (this.superPhase === 1) {
        const prog = (this.stateTimer - 1.35) / 0.55;
        const wave = new THREE.Mesh(
          new THREE.CylinderGeometry(1.05, 1.05, 2.4, 14),
          new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.82 })
        );
        wave.rotation.x = Math.PI / 2;
        wave.position.set(this.x + this.facing * Math.max(0.5, prog * 7.5), 0.72, 0.4);
        this.vfxGroup.add(wave);
      }
    }

    if (this.stateTimer >= this.stateDuration) {
      this.clearVFX();
      this.invincible = false;
      opponent.clearFreeze();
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

  applySuperDmg(opponent: Fighter3D, hooks: GameHooks, dmg: number, knockbackX: number, knockbackY = 5.4): void {
    if (opponent.state === 'ko' || opponent.invincible) return;
    opponent.clearFreeze();
    const finalDmg = opponent.state === 'block' ? Math.round(dmg * 0.75) : dmg;
    opponent.hp = Math.max(0, opponent.hp - finalDmg);
    opponent.vx = knockbackX;
    opponent.vy = Math.max(opponent.vy, knockbackY);
    opponent.groundBounceReady = knockbackY >= 4.0;
    opponent.wallBounceReady = Math.abs(knockbackX) >= 5.5;
    opponent.hitWhiteFrames = 2;
    opponent.state = 'hitstun';
    opponent.stateTimer = 0;
    opponent.stateDuration = 0.45;
    hooks.audio.playHeavyHit();
    hooks.triggerHitStop(0.08);
    hooks.triggerShake(0.35, 0.25);
    hooks.onImpactFlash(this.cfg.cssColor, true);
    const dirX = Math.sign(knockbackX) || this.facing;
    hooks.particles.spawnHitEffect(opponent.x, opponent.y + 1.15, 0.4, this.cfg.color, dirX, true, true);
    hooks.physics.spawnImpactDebris(opponent.x, opponent.y + 1.15, dirX, this.cfg.color, 7, 8.6);
    hooks.particles.spawnFloorMark(opponent.x, 0.4, this.cfg.color, 1.3);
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
