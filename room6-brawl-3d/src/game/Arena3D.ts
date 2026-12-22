import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

export type ArenaId = 'hell' | 'geonosis';

/**
 * Dual-Arena 3D stage manager:
 * - 'hell' (hell_arena.glb, 1.95 MB — default, preloaded at boot for instant start)
 * - 'geonosis' (geonosis_arena.glb, 22.88 MB — lazy-loaded on first pick & cached in memory)
 * Both support Daylight / Late Night lighting presets, Super dimming, and Low Graphics mode.
 */
export class Arena3D {
  private scene: THREE.Scene;
  private hellGroup = new THREE.Group();
  private geonosisGroup = new THREE.Group();
  private hellLoaded = false;
  private geonosisLoaded = false;
  private hellLoading: Promise<void>;
  private geonosisLoading: Promise<void> | null = null;
  private activeArena: ArenaId = 'hell';

  private hemiLight!: THREE.HemisphereLight;
  private mainLight!: THREE.DirectionalLight;
  private frontBounce!: THREE.DirectionalLight;
  private lavaGlow!: THREE.PointLight;
  private rimLight!: THREE.DirectionalLight;
  private coolEdgeRim!: THREE.DirectionalLight;
  private embers: { mesh: THREE.Mesh; baseY: number; speed: number; phase: number }[] = [];
  private lowGraphics = false;
  private superDimActive = false;
  private lightingPreset: 'daylight' | 'night' = 'daylight';
  private time = 0;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.setupLighting(scene);
    this.buildEmbers(scene);
    scene.add(this.hellGroup);
    this.geonosisGroup.visible = false;
    scene.add(this.geonosisGroup);
    this.applyBaseLighting();
    this.hellLoading = this.loadHellArena();
  }

  private setupLighting(scene: THREE.Scene): void {
    // 3-point fighter lighting separation: lower ambient so folds & faces keep depth, warm 3/4 key, subtle mood back rim
    this.hemiLight = new THREE.HemisphereLight(0xf6ede0, 0x3b1f14, 0.56);
    scene.add(this.hemiLight);

    this.mainLight = new THREE.DirectionalLight(0xfff1dc, 1.28);
    this.mainLight.position.set(2.4, 6.4, 5.8);
    this.mainLight.castShadow = true;
    const cores = navigator.hardwareConcurrency ?? 8;
    const isLowRes = cores <= 4 || (window.matchMedia?.('(pointer: coarse)').matches ?? false);
    const shSize = isLowRes ? 512 : 1024;
    this.mainLight.shadow.mapSize.set(shSize, shSize);
    this.mainLight.shadow.camera.near = 1;
    this.mainLight.shadow.camera.far = 22;
    this.mainLight.shadow.camera.left = -8.5;
    this.mainLight.shadow.camera.right = 8.5;
    this.mainLight.shadow.camera.top = 6;
    this.mainLight.shadow.camera.bottom = -4;
    this.mainLight.shadow.bias = -0.0005;
    scene.add(this.mainLight);

    this.frontBounce = new THREE.DirectionalLight(0xf6ede0, 0.40);
    this.frontBounce.position.set(-4.6, 2.6, 4.8);
    scene.add(this.frontBounce);

    this.rimLight = new THREE.DirectionalLight(0xf97316, 0.38);
    this.rimLight.position.set(-5.0, 3.4, -4.2);
    scene.add(this.rimLight);

    this.coolEdgeRim = new THREE.DirectionalLight(0xfdba74, 0.22);
    this.coolEdgeRim.position.set(5.2, 3.8, -4.2);
    scene.add(this.coolEdgeRim);

    this.lavaGlow = new THREE.PointLight(0xff5a1f, 1.3, 22);
    this.lavaGlow.position.set(0, -1.6, -1.4);
    scene.add(this.lavaGlow);
  }

  private buildEmbers(scene: THREE.Scene): void {
    const geo = new THREE.SphereGeometry(0.035, 4, 4);
    const mat = new THREE.MeshBasicMaterial({ color: 0xfb923c, transparent: true, opacity: 0.78 });
    for (let i = 0; i < 18; i++) {
      const mesh = new THREE.Mesh(geo, mat);
      const baseY = 0.25 + Math.random() * 3.8;
      mesh.position.set(-7.5 + Math.random() * 15, baseY, -3.8 + Math.random() * 3.2);
      scene.add(mesh);
      this.embers.push({ mesh, baseY, speed: 0.45 + Math.random() * 0.7, phase: Math.random() * Math.PI * 2 });
    }
  }

  private addSpacingRing(parent: THREE.Group, color: number, opacity: number): void {
    const ringMat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const outerRing = new THREE.Mesh(new THREE.RingGeometry(2.9, 3.04, 48), ringMat);
    outerRing.rotation.x = -Math.PI / 2;
    outerRing.position.set(0, 0.025, 0.4);
    const centerLine = new THREE.Mesh(new THREE.PlaneGeometry(0.06, 5.8), ringMat);
    centerLine.rotation.x = -Math.PI / 2;
    centerLine.position.set(0, 0.025, 0.4);
    parent.add(outerRing, centerLine);
  }

  private loadHellArena(): Promise<void> {
    if (this.hellLoaded) return Promise.resolve();
    const loader = new GLTFLoader();
    return new Promise((resolve) => {
      loader.load(
        './models/hell_arena.glb',
        (gltf) => {
          const root = gltf.scene;
          root.scale.setScalar(9.0);
          root.traverse((obj) => {
            if (obj.name === 'Object_10') {
              obj.visible = false;
              return;
            }
            if (obj instanceof THREE.Mesh) {
              obj.castShadow = false;
              obj.receiveShadow = obj.name === 'Object_4';
              const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
              for (const m of mats) {
                if (m instanceof THREE.MeshStandardMaterial) {
                  m.side = THREE.DoubleSide;
                  if (m.map) m.map.anisotropy = 4;
                  if (obj.name === 'Object_8') {
                    m.emissive.setHex(0xd9380f);
                    m.emissiveIntensity = 0.65;
                  }
                }
              }
            }
          });
          root.position.set(0, -0.08, -0.6);
          this.hellGroup.add(root);
          this.addSpacingRing(this.hellGroup, 0xfb923c, 0.36);
          this.hellLoaded = true;
          resolve();
        },
        undefined,
        () => {
          const fallback = new THREE.Mesh(
            new THREE.PlaneGeometry(24, 18),
            new THREE.MeshStandardMaterial({ color: 0x3f2318, roughness: 0.9 })
          );
          fallback.rotation.x = -Math.PI / 2;
          fallback.receiveShadow = true;
          this.hellGroup.add(fallback);
          this.hellLoaded = true;
          resolve();
        }
      );
    });
  }

  private loadGeonosisArena(): Promise<void> {
    if (this.geonosisLoaded) return Promise.resolve();
    if (this.geonosisLoading) return this.geonosisLoading;
    const loader = new GLTFLoader();
    this.geonosisLoading = new Promise((resolve) => {
      loader.load(
        './models/geonosis_arena.glb',
        (gltf) => {
          const root = gltf.scene;
          const GEO_SCALE = 0.00058;
          root.scale.setScalar(GEO_SCALE);
          root.updateMatrixWorld(true);

          let floorNode: THREE.Object3D | null = null;
          root.traverse((obj) => {
            const lower = obj.name.toLowerCase();
            // Hide stray foreground white shards, spear clusters & clutter props on the sandy Geonosis floor
            if (
              lower.includes('propstick') ||
              lower.includes('deadjedi') ||
              lower.includes('jango_fett') ||
              lower.includes('pal_drum') ||
              lower.includes('geo_chariot')
            ) {
              obj.visible = false;
              return;
            }
            if (!floorNode && obj.name.startsWith('Floor.002')) floorNode = obj;
            if (obj instanceof THREE.Mesh) {
              obj.castShadow = false;
              // Prevent z-fighting flat dark shadow squares on overlapping floor decals
              obj.receiveShadow = obj.name === 'Floor.002' || obj.name === 'Floor.002_Material.002_0';
              const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
              for (const m of mats) {
                if (m instanceof THREE.MeshStandardMaterial) {
                  m.side = THREE.DoubleSide;
                  if (m.map) m.map.anisotropy = 4;
                }
              }
            }
          });
          const floorY = floorNode
            ? new THREE.Box3().setFromObject(floorNode).min.y
            : 751.841 * GEO_SCALE;
          root.position.set(1.2, -floorY - 0.02, 2.2);
          this.geonosisGroup.add(root);
          this.addSpacingRing(this.geonosisGroup, 0xfde68a, 0.34);
          this.geonosisLoaded = true;
          resolve();
        },
        undefined,
        () => {
          this.geonosisLoaded = false;
          this.activeArena = 'hell';
          resolve();
        }
      );
    });
    return this.geonosisLoading;
  }

  public whenReady(): Promise<void> {
    return this.hellLoading;
  }

  public getArena(): ArenaId {
    return this.activeArena;
  }

  public async setArena(id: ArenaId, onStatus?: (msg: string) => void): Promise<void> {
    this.activeArena = id;
    if (id === 'geonosis' && !this.geonosisLoaded) {
      onStatus?.('Loading Geonosis Arena...');
      await this.loadGeonosisArena();
      onStatus?.('');
    } else if (id === 'hell' && !this.hellLoaded) {
      await this.hellLoading;
    }

    const isGeo = this.activeArena === 'geonosis' && this.geonosisLoaded;
    this.geonosisGroup.visible = isGeo;
    this.hellGroup.visible = !isGeo;
    this.lavaGlow.visible = !isGeo;
    for (const e of this.embers) e.mesh.visible = !isGeo && !this.lowGraphics;
    this.applyBaseLighting();
  }

  setLowGraphics(low: boolean): void {
    this.lowGraphics = low;
    this.mainLight.castShadow = !low;
    const isGeo = this.activeArena === 'geonosis' && this.geonosisLoaded;
    for (const e of this.embers) e.mesh.visible = !low && !isGeo;
  }

  setShadowsEnabled(enabled: boolean): void {
    this.mainLight.castShadow = enabled;
  }

  setRakshitActive(_active: boolean): void {
    // No-op for outdoor/volcanic arenas
  }

  public setLightingPreset(preset: 'daylight' | 'night'): void {
    this.lightingPreset = preset;
    this.applyBaseLighting();
  }

  public getLightingPreset(): 'daylight' | 'night' {
    return this.lightingPreset;
  }

  private applyBaseLighting(): void {
    const isNight = this.lightingPreset === 'night';
    const isGeo = this.activeArena === 'geonosis' && this.geonosisLoaded;
    if (isGeo) {
      if (isNight) {
        this.scene.background = new THREE.Color(0x2d1a24);
        this.scene.fog = new THREE.FogExp2(0x2d1a24, 0.011);
        this.hemiLight.color.setHex(0xe8d5c4);
        this.hemiLight.groundColor.setHex(0x4a2a20);
        this.hemiLight.intensity = 0.46;
        this.mainLight.color.setHex(0xffe6cc);
        this.mainLight.intensity = 1.05;
        this.frontBounce.color.setHex(0xf6ede0);
        this.frontBounce.intensity = 0.36;
        this.rimLight.color.setHex(0x60a5fa);
        this.rimLight.intensity = 0.34;
        this.coolEdgeRim.color.setHex(0x93c5fd);
        this.coolEdgeRim.intensity = 0.22;
      } else {
        this.scene.background = new THREE.Color(0xd99262);
        this.scene.fog = new THREE.FogExp2(0xd99262, 0.0085);
        this.hemiLight.color.setHex(0xfff5e8);
        this.hemiLight.groundColor.setHex(0x8c5538);
        this.hemiLight.intensity = 0.58;
        this.mainLight.color.setHex(0xfff2dc);
        this.mainLight.intensity = 1.35;
        this.frontBounce.color.setHex(0xf6ede0);
        this.frontBounce.intensity = 0.40;
        this.rimLight.color.setHex(0xf97316);
        this.rimLight.intensity = 0.34;
        this.coolEdgeRim.color.setHex(0x93c5fd);
        this.coolEdgeRim.intensity = 0.22;
      }
      return;
    }

    if (isNight) {
      this.scene.background = new THREE.Color(0x16090b);
      this.scene.fog = new THREE.FogExp2(0x1f0a0c, 0.02);
      this.hemiLight.color.setHex(0xdcb8b0);
      this.hemiLight.groundColor.setHex(0x4a1d12);
      this.hemiLight.intensity = 0.45;
      this.mainLight.color.setHex(0xffebd6);
      this.mainLight.intensity = 1.08;
      this.frontBounce.color.setHex(0xe8d8cc);
      this.frontBounce.intensity = 0.20;
      this.rimLight.color.setHex(0xef4444);
      this.rimLight.intensity = 0.40;
      this.coolEdgeRim.color.setHex(0x60a5fa);
      this.coolEdgeRim.intensity = 0.24;
    } else {
      this.scene.background = new THREE.Color(0x4a1810);
      this.scene.fog = new THREE.FogExp2(0x4a1810, 0.014);
      this.hemiLight.color.setHex(0xf6ede0);
      this.hemiLight.groundColor.setHex(0x3b1f14);
      this.hemiLight.intensity = 0.56;
      this.mainLight.color.setHex(0xfff1dc);
      this.mainLight.intensity = 1.28;
      this.frontBounce.color.setHex(0xf0e8de);
      this.frontBounce.intensity = 0.22;
      this.rimLight.color.setHex(0xf97316);
      this.rimLight.intensity = 0.38;
      this.coolEdgeRim.color.setHex(0xfdba74);
      this.coolEdgeRim.intensity = 0.22;
    }
  }

  setSuperDim(dimmed: boolean, tintHex = 0xfff8eb): void {
    this.superDimActive = dimmed;
    if (!dimmed) {
      this.applyBaseLighting();
      return;
    }
    this.hemiLight.intensity = this.lightingPreset === 'night' ? 0.68 : 0.96;
    this.hemiLight.color.setHex(tintHex);
    this.mainLight.intensity = this.lightingPreset === 'night' ? 0.92 : 1.22;
    this.frontBounce.intensity = this.lightingPreset === 'night' ? 0.5 : 0.66;
  }

  update(dt: number): void {
    const isGeo = this.activeArena === 'geonosis' && this.geonosisLoaded;
    if (isGeo) return;
    this.time += dt;
    if (this.superDimActive && !this.lowGraphics) {
      this.lavaGlow.intensity = 4.6 + Math.sin(this.time * 24) * 1.4;
    } else {
      this.lavaGlow.intensity = 3.6 + Math.sin(this.time * 3.1) * 0.65;
    }
    if (!this.lowGraphics) {
      for (const e of this.embers) {
        e.mesh.position.y = e.baseY + Math.sin(this.time * e.speed + e.phase) * 0.35;
        e.mesh.position.x += Math.sin(this.time * 0.7 + e.phase) * dt * 0.12;
      }
    }
  }
}
