import * as THREE from 'three';

const GRAVITY = 24;
const STAGE_MIN_X = -5.4;
const STAGE_MAX_X = 5.4;
const FIGHT_PLANE_Z = 0.4;

interface CustomDebris {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  rz: number;
  life: number;
  maxLife: number;
  active: boolean;
}

/**
 * Lightweight, zero-WASM custom 2.5D fighting-game physics engine.
 * Handles solid rigid-body debris with floor/wall bounce & spin,
 * fighter mass & pushbox collision momentum transfer.
 */
export class PhysicsWorld {
  public ready = true;
  private masses = new Map<1 | 2, number>();
  private debris: CustomDebris[] = [];
  private poolCursor = 0;
  private scene: THREE.Scene;
  private lowGfx = false;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.initDebrisPool(18);
  }

  public setLowGraphics(low: boolean): void {
    this.lowGfx = low;
  }

  public async init(): Promise<void> {
    this.ready = true;
  }

  private initDebrisPool(count: number): void {
    // Stretched thin additive spark streaks instead of boxy orange cubes!
    const geo = new THREE.BoxGeometry(0.28, 0.026, 0.026);
    for (let i = 0; i < count; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xfacc15,
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.debris.push({
        mesh,
        vx: 0,
        vy: 0,
        vz: 0,
        rx: 0,
        ry: 0,
        rz: 0,
        life: 0,
        maxLife: 1,
        active: false,
      });
    }
  }


  public setFighterMass(playerNum: 1 | 2, massKg: number): void {
    this.masses.set(playerNum, Math.max(40, massKg));
  }

  public getFighterMass(playerNum: 1 | 2): number {
    return this.masses.get(playerNum) ?? 72;
  }

  /**
   * Solid fighter-vs-fighter pushbox separation with momentum exchange (prevents body/weapon clipping).
   */
  public resolvePairCollision(
    p1: { x: number; y: number; vx: number; vy: number },
    p2: { x: number; y: number; vx: number; vy: number },
    minSep = 0.92
  ): void {
    if (Math.abs(p2.y - p1.y) > 1.35) return;
    const dx = p2.x - p1.x;
    const absDx = Math.abs(dx);
    if (absDx >= minSep) return;

    const sign = dx >= 0 ? 1 : -1;
    const overlap = minSep - absDx;
    const m1 = this.getFighterMass(1);
    const m2 = this.getFighterMass(2);
    const inv1 = 1 / m1;
    const inv2 = 1 / m2;
    const invSum = inv1 + inv2;

    // Mass-weighted positional separation with solid corner clamping
    const next1 = p1.x - sign * overlap * (inv1 / invSum);
    const next2 = p2.x + sign * overlap * (inv2 / invSum);
    p1.x = Math.max(STAGE_MIN_X, Math.min(STAGE_MAX_X, next1));
    p2.x = Math.max(STAGE_MIN_X, Math.min(STAGE_MAX_X, next2));

    // If one fighter is pinned to a wall, push the other fully back so bodies never clip
    if (p1.x === STAGE_MIN_X || p1.x === STAGE_MAX_X) {
      p2.x = Math.max(STAGE_MIN_X, Math.min(STAGE_MAX_X, p1.x + sign * minSep));
    } else if (p2.x === STAGE_MIN_X || p2.x === STAGE_MAX_X) {
      p1.x = Math.max(STAGE_MIN_X, Math.min(STAGE_MAX_X, p2.x - sign * minSep));
    }

    // Crisp fighting-game momentum transfer (low restitution so fighters feel grounded, not pinballing)
    const relV = (p2.vx - p1.vx) * sign;
    if (relV < 0) {
      const restitution = 0.04;
      const j = (-(1 + restitution) * relV) / invSum;
      p1.vx -= sign * j * inv1;23e41
      p2.vx += sign * j * inv2;
    }
  }

  /**
   * Spawn physical tumbling 3D impact chunks with real gravity, floor/wall bounces, and angular spin.
   */
  public spawnImpactDebris(
    x: number,
    y: number,
    dirX: number,
    colorHex: number,
    count: number,
    power: number
  ): void {
    if (this.lowGfx) return;
    const actualCount = Math.min(count, 7);
    for (let i = 0; i < actualCount; i++) {
      const item = this.debris[this.poolCursor];
      this.poolCursor = (this.poolCursor + 1) % this.debris.length;

      item.active = true;
      item.maxLife = 0.65 + Math.random() * 0.45;
      item.life = item.maxLife;
      item.mesh.visible = true;
      item.mesh.position.set(
        x + (Math.random() - 0.5) * 0.22,
        y + (Math.random() - 0.5) * 0.22,
        FIGHT_PLANE_Z + (Math.random() - 0.5) * 0.35
      );
      item.mesh.scale.set(0.85 + Math.random() * 0.75, 1, 1);
      const smat = item.mesh.material as THREE.MeshBasicMaterial;
      smat.color.setHex(colorHex);
      smat.opacity = 0.95;

      item.vx = dirX * (power * (0.55 + Math.random() * 0.7)) + (Math.random() - 0.5) * 2.2;
      item.vy = 2.4 + Math.random() * (power * 0.65);
      item.vz = (Math.random() - 0.5) * 3.8;
      item.rx = (Math.random() - 0.5) * 18;
      item.ry = (Math.random() - 0.5) * 18;
      item.rz = (Math.random() - 0.5) * 18;
    }
  }

  public step(dt: number): void {
    const stepDt = Math.min(Math.max(dt, 0.001), 0.05);
    for (const item of this.debris) {
      if (!item.active) continue;
      item.life -= stepDt;
      if (item.life <= 0) {
        item.active = false;
        item.mesh.visible = false;
        continue;
      }

      item.vy -= GRAVITY * stepDt;
      item.mesh.position.x += item.vx * stepDt;
      item.mesh.position.y += item.vy * stepDt;
      item.mesh.position.z += item.vz * stepDt;

      // Floor bounce + friction + angular damp
      if (item.mesh.position.y <= 0.05) {
        item.mesh.position.y = 0.05;
        if (Math.abs(item.vy) > 1.2) {
          item.vy = -item.vy * 0.48;
        } else {
          item.vy = 0;
        }
        const linDamp = Math.pow(0.18, stepDt * 6);
        const angDamp = Math.pow(0.12, stepDt * 6);
        item.vx *= linDamp;
        item.vz *= linDamp;
        item.rx *= angDamp;
        item.ry *= angDamp;
        item.rz *= angDamp;
      }

      // Room wall bounce
      if (item.mesh.position.x <= STAGE_MIN_X || item.mesh.position.x >= STAGE_MAX_X) {
        item.mesh.position.x = item.mesh.position.x >= STAGE_MAX_X ? STAGE_MAX_X : STAGE_MIN_X;
        item.vx = -item.vx * 0.58;
      }

      // Orient spark streak cleanly along its velocity vector!
      item.mesh.rotation.set(0, 0, Math.atan2(item.vy, item.vx));

      // Smooth fade-shrink near end of life
      const t = item.life / item.maxLife;
      const smat = item.mesh.material as THREE.MeshBasicMaterial;
      smat.opacity = Math.min(1, t * 1.4);
      if (t < 0.35) {
        item.mesh.scale.set((t / 0.35) * 1.1, t / 0.35, t / 0.35);
      }
    }
  }

  public dispose(): void {
    for (const item of this.debris) {
      this.scene.remove(item.mesh);
    }
    this.debris = [];
  }
}
