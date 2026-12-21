import * as THREE from 'three';

interface ParticleSlot {
  mesh: THREE.Mesh;
  active: boolean;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  isStreak: boolean;
  gravity: number;
}

interface RingSlot {
  mesh: THREE.Mesh;
  active: boolean;
  life: number;
  maxLife: number;
  startScale: number;
  endScale: number;
}

interface BurstFlashSlot {
  mesh: THREE.Mesh;
  active: boolean;
  life: number;
  maxLife: number;
  startScale: number;
  endScale: number;
}

interface FloorMark {
  mesh: THREE.Mesh;
  active: boolean;
  life: number;
  maxLife: number;
}

const POOL_SIZE = 140;
const RING_POOL = 16;
const FLASH_POOL = 12;
const MARK_POOL = 18;

export class Particles3D {
  private pool: ParticleSlot[] = [];
  private rings: RingSlot[] = [];
  private flashes: BurstFlashSlot[] = [];
  private marks: FloorMark[] = [];
  private impactLight: THREE.PointLight;
  private impactLightTimer = 0;
  private impactLightMax = 0.14;
  private impactLightPeak = 0;
  public lowGraphics = false;

  constructor(scene: THREE.Scene) {
    const starburstTex = this.makeStarburstTexture();
    const softDiscTex = this.makeSoftDiscTexture();

    // 1. Pooled Particles (soft glowing additive discs + elongated directional spark streaks)
    const sphereGeo = new THREE.PlaneGeometry(0.24, 0.24);
    const streakGeo = new THREE.BoxGeometry(0.46, 0.036, 0.036);

    for (let i = 0; i < POOL_SIZE; i++) {
      const isStreak = i % 2 === 1;
      const mat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        map: isStreak ? null : softDiscTex,
        transparent: true,
        opacity: 1,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(isStreak ? streakGeo : sphereGeo, mat);
      mesh.visible = false;
      scene.add(mesh);
      this.pool.push({
        mesh,
        active: false,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 0,
        maxLife: 0.35,
        isStreak,
        gravity: isStreak ? 9 : 12,
      });
    }

    // 2. Pooled Expanding Shockwave Rings
    const ringGeo = new THREE.RingGeometry(0.32, 0.44, 24);
    for (let i = 0; i < RING_POOL; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.9,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(ringGeo, mat);
      mesh.visible = false;
      scene.add(mesh);
      this.rings.push({ mesh, active: false, life: 0, maxLife: 0.24, startScale: 0.4, endScale: 2.2 });
    }

    // 3. Pooled Anime/Arcade Impact Starburst Flashes
    const flashGeo = new THREE.PlaneGeometry(1.5, 1.5);
    for (let i = 0; i < FLASH_POOL; i++) {
      const mat = new THREE.MeshBasicMaterial({
        map: starburstTex,
        color: 0xffffff,
        transparent: true,
        opacity: 1,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(flashGeo, mat);
      mesh.visible = false;
      scene.add(mesh);
      this.flashes.push({ mesh, active: false, life: 0, maxLife: 0.16, startScale: 0.5, endScale: 1.6 });
    }

    // 4. Pooled Soft-Edged Floor Marks & Water Puddles
    const markGeo = new THREE.PlaneGeometry(1.1, 1.1);
    for (let i = 0; i < MARK_POOL; i++) {
      const mat = new THREE.MeshBasicMaterial({
        map: softDiscTex,
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.5,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(markGeo, mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.visible = false;
      scene.add(mesh);
      this.marks.push({ mesh, active: false, life: 0, maxLife: 2.6 });
    }

    // 5. Dynamic Impact PointLight (briefly illuminates floor/fighters on hit)
    this.impactLight = new THREE.PointLight(0xfef08a, 0, 7.5);
    scene.add(this.impactLight);
  }

  private makeStarburstTexture(): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    const ctx = c.getContext('2d')!;
    const cx = 64;
    const cy = 64;

    // Soft radial glow
    const grad = ctx.createRadialGradient(cx, cy, 4, cx, cy, 60);
    grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
    grad.addColorStop(0.35, 'rgba(254, 240, 138, 0.85)');
    grad.addColorStop(1, 'rgba(255, 160, 0, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);

    // Jagged starburst rays
    ctx.fillStyle = 'rgba(255, 255, 255, 0.95)';
    ctx.beginPath();
    const spikes = 10;
    for (let i = 0; i < spikes * 2; i++) {
      const r = i % 2 === 0 ? 60 : 18;
      const a = (i * Math.PI) / spikes;
      const px = cx + Math.cos(a) * r;
      const py = cy + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private makeSoftDiscTexture(): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 64;
    const ctx = c.getContext('2d')!;
    const grad = ctx.createRadialGradient(32, 32, 6, 32, 32, 30);
    grad.addColorStop(0, 'rgba(255,255,255,0.95)');
    grad.addColorStop(0.65, 'rgba(255,255,255,0.55)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 64);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  clear(): void {
    for (const p of this.pool) {
      p.active = false;
      p.mesh.visible = false;
    }
    for (const r of this.rings) {
      r.active = false;
      r.mesh.visible = false;
    }
    for (const f of this.flashes) {
      f.active = false;
      f.mesh.visible = false;
    }
    for (const m of this.marks) {
      m.active = false;
      m.mesh.visible = false;
    }
    this.impactLight.intensity = 0;
    this.impactLightTimer = 0;
  }

  burst(x: number, y: number, z: number, color: number, count: number, speed = 4.5): void {
    const actualCount = this.lowGraphics ? Math.max(2, Math.floor(count * 0.35)) : count;
    let spawned = 0;
    for (const p of this.pool) {
      if (spawned >= actualCount) break;
      if (p.active || p.isStreak) continue;
      p.active = true;
      p.mesh.visible = true;
      p.mesh.position.set(x, y, z);
      p.mesh.scale.setScalar(0.8 + Math.random() * 0.7);
      p.mesh.rotation.set(0, 0, 0);
      const mat = p.mesh.material as THREE.MeshBasicMaterial;
      mat.color.setHex(color);
      mat.opacity = 1;

      const theta = Math.random() * Math.PI * 2;
      const spd = (0.4 + Math.random() * 0.6) * speed;
      p.vx = Math.cos(theta) * spd;
      p.vy = 1.5 + Math.random() * spd * 0.9;
      p.vz = Math.sin(theta) * spd * 0.6;
      p.gravity = 12;
      p.maxLife = 0.25 + Math.random() * 0.25;
      p.life = p.maxLife;
      spawned++;
    }
  }

  spawnStreaks(x: number, y: number, z: number, color: number, dirX: number, count: number, speed = 8.5): void {
    const actualCount = this.lowGraphics ? Math.max(2, Math.floor(count * 0.35)) : count;
    let spawned = 0;
    for (const p of this.pool) {
      if (spawned >= actualCount) break;
      if (p.active || !p.isStreak) continue;
      p.active = true;
      p.mesh.visible = true;
      p.mesh.position.set(x, y, z);
      const mat = p.mesh.material as THREE.MeshBasicMaterial;
      mat.color.setHex(color);
      mat.opacity = 1;

      // Directional cone spray aligned with hit direction
      const spread = (Math.random() - 0.5) * 1.45;
      const baseAngle = dirX >= 0 ? 0 : Math.PI;
      const angle = baseAngle + spread;
      const spd = (0.55 + Math.random() * 0.65) * speed;
      p.vx = Math.cos(angle) * spd;
      p.vy = Math.sin(angle) * spd + 1.2;
      p.vz = (Math.random() - 0.5) * 2.5;
      p.gravity = 8;
      p.mesh.rotation.z = Math.atan2(p.vy, p.vx);
      p.mesh.scale.set(0.75 + Math.random() * 0.9, 1, 1);
      p.maxLife = 0.18 + Math.random() * 0.18;
      p.life = p.maxLife;
      spawned++;
    }
  }

  spawnShockwave(x: number, y: number, z: number, color: number, startScale = 0.35, endScale = 2.0, duration = 0.22): void {
    if (this.lowGraphics) return;
    for (const r of this.rings) {
      if (r.active) continue;
      r.active = true;
      r.mesh.visible = true;
      r.mesh.position.set(x, y, z);
      r.mesh.scale.setScalar(startScale);
      r.startScale = startScale;
      r.endScale = endScale;
      r.maxLife = duration;
      r.life = duration;
      const mat = r.mesh.material as THREE.MeshBasicMaterial;
      mat.color.setHex(color);
      mat.opacity = 0.95;
      return;
    }
  }

  spawnStarburst(x: number, y: number, z: number, color: number, startScale = 0.45, endScale = 1.4, duration = 0.16): void {
    for (const f of this.flashes) {
      if (f.active) continue;
      f.active = true;
      f.mesh.visible = true;
      f.mesh.position.set(x, y, z);
      f.mesh.rotation.z = Math.random() * Math.PI;
      f.mesh.scale.setScalar(startScale);
      f.startScale = startScale;
      f.endScale = endScale;
      f.maxLife = duration;
      f.life = duration;
      const mat = f.mesh.material as THREE.MeshBasicMaterial;
      mat.color.setHex(color);
      mat.opacity = 1;
      return;
    }
  }

  flashLight(x: number, y: number, z: number, color: number, intensity = 5.5, duration = 0.14): void {
    if (this.lowGraphics) return;
    this.impactLight.color.setHex(color);
    this.impactLight.position.set(x, y, z);
    this.impactLight.intensity = intensity;
    this.impactLightPeak = intensity;
    this.impactLightMax = duration;
    this.impactLightTimer = duration;
  }

  spawnHitEffect(
    x: number,
    y: number,
    z: number,
    color: number,
    dirX: number,
    isHeavy: boolean,
    isSuper = false
  ): void {
    const burstColor = isSuper ? 0xfef08a : isHeavy ? 0xfde047 : 0xffffff;
    const scaleMult = isSuper ? 1.85 : isHeavy ? 1.35 : 0.9;

    // 1. Anime starburst flash right at contact point
    this.spawnStarburst(x, y, z + 0.18, burstColor, 0.4 * scaleMult, 1.35 * scaleMult, isSuper ? 0.22 : 0.14);

    // 2. Expanding shockwave ring(s)
    this.spawnShockwave(x, y, z + 0.14, color, 0.3 * scaleMult, 1.85 * scaleMult, isSuper ? 0.32 : 0.22);
    if (isSuper || isHeavy) {
      this.spawnShockwave(x, y, z + 0.16, 0xffffff, 0.2 * scaleMult, 1.35 * scaleMult, 0.18);
    }

    // 3. Directional spark streaks spraying along hit direction
    this.spawnStreaks(x, y, z + 0.12, color, dirX, isSuper ? 18 : isHeavy ? 12 : 6, isSuper ? 11.5 : 8.5);
    this.spawnStreaks(x, y, z + 0.14, 0xfef08a, dirX, isSuper ? 10 : isHeavy ? 6 : 3, isSuper ? 10 : 7.5);

    // 4. Secondary chunky spark/debris burst
    this.burst(x, y, z, color, isSuper ? 16 : isHeavy ? 10 : 5, isSuper ? 6.0 : 4.5);

    // 5. Dynamic floor/fighter PointLight pulse
    this.flashLight(x, y, z + 0.4, color, isSuper ? 9.0 : isHeavy ? 6.0 : 3.0, isSuper ? 0.24 : 0.14);
  }

  spawnBlockEffect(x: number, y: number, z: number, dirX: number): void {
    this.spawnShockwave(x, y, z + 0.16, 0x93c5fd, 0.35, 1.45, 0.2);
    this.spawnStarburst(x, y, z + 0.18, 0xe0f2fe, 0.3, 0.9, 0.11);
    this.spawnStreaks(x, y, z + 0.12, 0x93c5fd, -dirX, 7, 6.5);
    this.flashLight(x, y, z + 0.4, 0x60a5fa, 3.5, 0.12);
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
      mat.opacity = 0.5;
      m.maxLife = 2.6;
      m.life = m.maxLife;
      return;
    }
  }

  update(dt: number): void {
    // Particles & streaks
    for (const p of this.pool) {
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        p.mesh.visible = false;
        continue;
      }
      p.vy -= p.gravity * dt;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y = Math.max(0.05, p.mesh.position.y + p.vy * dt);
      p.mesh.position.z += p.vz * dt;
      if (p.isStreak) {
        p.mesh.rotation.z = Math.atan2(p.vy, p.vx);
      }
      const mat = p.mesh.material as THREE.MeshBasicMaterial;
      mat.opacity = Math.max(0, p.life / p.maxLife);
    }

    // Shockwave rings
    for (const r of this.rings) {
      if (!r.active) continue;
      r.life -= dt;
      if (r.life <= 0) {
        r.active = false;
        r.mesh.visible = false;
        continue;
      }
      const prog = 1 - r.life / r.maxLife;
      const easeOut = 1 - Math.pow(1 - prog, 2);
      const sc = r.startScale + (r.endScale - r.startScale) * easeOut;
      r.mesh.scale.setScalar(sc);
      const mat = r.mesh.material as THREE.MeshBasicMaterial;
      mat.opacity = Math.max(0, (1 - prog) * 0.92);
    }

    // Starburst flashes
    for (const f of this.flashes) {
      if (!f.active) continue;
      f.life -= dt;
      if (f.life <= 0) {
        f.active = false;
        f.mesh.visible = false;
        continue;
      }
      const prog = 1 - f.life / f.maxLife;
      const sc = f.startScale + (f.endScale - f.startScale) * prog;
      f.mesh.scale.setScalar(sc);
      const mat = f.mesh.material as THREE.MeshBasicMaterial;
      mat.opacity = Math.max(0, 1 - prog);
    }

    // Floor marks & puddles
    for (const m of this.marks) {
      if (!m.active) continue;
      m.life -= dt;
      if (m.life <= 0) {
        m.active = false;
        m.mesh.visible = false;
        continue;
      }
      const mat = m.mesh.material as THREE.MeshBasicMaterial;
      mat.opacity = 0.5 * (m.life / m.maxLife);
    }

    // Dynamic impact point light decay
    if (this.impactLightTimer > 0) {
      this.impactLightTimer -= dt;
      if (this.impactLightTimer <= 0) {
        this.impactLight.intensity = 0;
      } else {
        this.impactLight.intensity = this.impactLightPeak * (this.impactLightTimer / this.impactLightMax);
      }
    }
  }
}
