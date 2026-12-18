import * as THREE from 'three';

const GRAVITY = 24;
const STAGE_MIN_X = -6.8;
const STAGE_MAX_X = 6.8;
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
    const geo = new THREE.BoxGeometry(0.1, 0.1, 0.1);
    for (let i = 0; i < count; i++) {
      const mat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.45, metalness: 0.25 });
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
    minSep = 0.96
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

    // Mass-weighted positional separation
    p1.x = Math.max(STAGE_MIN_X, Math.min(STAGE_MAX_X, p1.x - sign * overlap * (inv1 / invSum)));
    p2.x = Math.max(STAGE_MIN_X, Math.min(STAGE_MAX_X, p2.x + sign * overlap * (inv2 / invSum)));

    // Relative velocity momentum transfer along X
    const relV = (p2.vx - p1.vx) * sign;
    if (relV < 0) {
      const restitution = 0.18;
      const j = (-(1 + restitution) * relV) / invSum;
      p1.vx -= sign * j * inv1;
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
      item.mesh.scale.setScalar(0.75 + Math.random() * 0.65);
      (item.mesh.material as THREE.MeshStandardMaterial).color.setHex(colorHex);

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
        item.vx *= 0.82;
        item.vz *= 0.82;
        item.rx *= 0.78;
        item.ry *= 0.78;
        item.rz *= 0.78;
      }

      // Room wall bounce
      if (item.mesh.position.x <= STAGE_MIN_X || item.mesh.position.x >= STAGE_MAX_X) {
        item.mesh.position.x = item.mesh.position.x >= STAGE_MAX_X ? STAGE_MAX_X : STAGE_MIN_X;
        item.vx = -item.vx * 0.58;
      }

      item.mesh.rotation.x += item.rx * stepDt;
      item.mesh.rotation.y += item.ry * stepDt;
      item.mesh.rotation.z += item.rz * stepDt;

      // Smooth fade-shrink near end of life
      const t = item.life / item.maxLife;
      if (t < 0.35) {
        item.mesh.scale.setScalar((t / 0.35) * 0.85);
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
