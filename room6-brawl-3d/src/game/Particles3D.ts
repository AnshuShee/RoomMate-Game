import * as THREE from 'three';

interface ParticleSlot {
  mesh: THREE.Mesh;
  active: boolean;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
}

interface FloorMark {
  mesh: THREE.Mesh;
  active: boolean;
  life: number;
  maxLife: number;
}

const POOL_SIZE = 120;
const MARK_POOL = 18;

export class Particles3D {
  private pool: ParticleSlot[] = [];
  private marks: FloorMark[] = [];
  public lowGraphics = false;

  constructor(scene: THREE.Scene) {
    const sphereGeo = new THREE.SphereGeometry(0.08, 6, 6);
    const boxGeo = new THREE.BoxGeometry(0.11, 0.11, 0.11);

    for (let i = 0; i < POOL_SIZE; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 1 });
      const mesh = new THREE.Mesh(i % 2 === 0 ? sphereGeo : boxGeo, mat);
      mesh.visible = false;
      scene.add(mesh);
      this.pool.push({
        mesh,
        active: false,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 0,
        maxLife: 0.4,
      });
    }

    const markGeo = new THREE.CircleGeometry(0.45, 14);
    for (let i = 0; i < MARK_POOL; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.45, depthWrite: false });
      const mesh = new THREE.Mesh(markGeo, mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.visible = false;
      scene.add(mesh);
      this.marks.push({ mesh, active: false, life: 0, maxLife: 2.5 });
    }
  }

  clear(): void {
    for (const p of this.pool) {
      p.active = false;
      p.mesh.visible = false;
    }
    for (const m of this.marks) {
      m.active = false;
      m.mesh.visible = false;
    }
  }

  burst(x: number, y: number, z: number, color: number, count: number, speed = 4.5): void {
    const actualCount = this.lowGraphics ? Math.max(2, Math.floor(count * 0.35)) : count;
    let spawned = 0;
    for (const p of this.pool) {
      if (spawned >= actualCount) break;
      if (p.active) continue;
      p.active = true;
      p.mesh.visible = true;
      p.mesh.position.set(x, y, z);
      p.mesh.scale.setScalar(0.8 + Math.random() * 0.7);
      const mat = p.mesh.material as THREE.MeshBasicMaterial;
      mat.color.setHex(color);
      mat.opacity = 1;

      const theta = Math.random() * Math.PI * 2;
      const spd = (0.4 + Math.random() * 0.6) * speed;
      p.vx = Math.cos(theta) * spd;
      p.vy = 1.5 + Math.random() * spd * 0.9;
      p.vz = Math.sin(theta) * spd * 0.6;
      p.maxLife = 0.25 + Math.random() * 0.25;
      p.life = p.maxLife;
      spawned++;
    }
  }

  spawnFloorMark(x: number, z: number, color: number, scale = 1.0): void {
    if (this.lowGraphics) return;
    for (const m of this.marks) {
      if (m.active) continue;
      m.active = true;
      m.mesh.visible = true;
      m.mesh.position.set(x, 0.03, z);
      m.mesh.scale.setScalar(scale);
      const mat = m.mesh.material as THREE.MeshBasicMaterial;
      mat.color.setHex(color);
      mat.opacity = 0.45;
      m.maxLife = 2.6;
      m.life = m.maxLife;
      return;
    }
  }

  update(dt: number): void {
    for (const p of this.pool) {
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        p.mesh.visible = false;
        continue;
      }
      p.vy -= 12 * dt;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y = Math.max(0.05, p.mesh.position.y + p.vy * dt);
      p.mesh.position.z += p.vz * dt;
      const mat = p.mesh.material as THREE.MeshBasicMaterial;
      mat.opacity = Math.max(0, p.life / p.maxLife);
    }

    for (const m of this.marks) {
      if (!m.active) continue;
      m.life -= dt;
      if (m.life <= 0) {
        m.active = false;
        m.mesh.visible = false;
        continue;
      }
      const mat = m.mesh.material as THREE.MeshBasicMaterial;
      mat.opacity = 0.45 * (m.life / m.maxLife);
    }
  }
}
