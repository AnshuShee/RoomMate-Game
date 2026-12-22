import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { FighterConfig, FighterId } from './Roster';

export type PoseKey = 'idle' | 'light' | 'heavy' | 'block' | 'super' | 'hit';

export interface FighterCutoutSet {
  idle: THREE.Texture;
  light: THREE.Texture;
  heavy: THREE.Texture;
  block: THREE.Texture;
  super: THREE.Texture;
  hit: THREE.Texture;
}

const realPortraitCache = new Map<FighterId, string | null>();
const cutoutCache = new Map<FighterId, FighterCutoutSet>();
const glbCache = new Map<FighterId, THREE.Group>();
const glbInFlight = new Map<FighterId, Promise<THREE.Group | null>>();
const gltfLoader = new GLTFLoader();

// Fighters that have a real 3D GLB model inside public/models/<id>.glb (ALL 6/6 ROOMMATES COMPLETE!)
const GLB_FIGHTERS = new Set<FighterId>(['souvik', 'atul', 'arjun', 'anshu', 'saptak', 'rakshit']);

const isLowEndHardware = (): boolean => {
  const cores = navigator.hardwareConcurrency ?? 8;
  const mem = (navigator as unknown as { deviceMemory?: number }).deviceMemory ?? 8;
  const coarse = window.matchMedia?.('(pointer: coarse)').matches ?? false;
  return cores <= 4 || mem <= 4 || (coarse && Math.min(window.innerWidth, window.innerHeight) < 600);
};

export async function preloadAllFighters(
  onProgress?: (pct: number, label: string) => void
): Promise<void> {
  const allIds = Array.from(GLB_FIGHTERS);
  // Load default matchup (souvik + atul) first in parallel for fast boot on mobile/4G!
  const priorityIds: FighterId[] = ['souvik', 'atul'];
  const bgIds = allIds.filter((id) => !priorityIds.includes(id));

  onProgress?.(10, 'Loading Arena & Core Fighters...');
  await Promise.all(priorityIds.map((id) => loadFighterModel(id)));
  onProgress?.(78, 'Core Fighters Ready!');

  // Warm the remaining 4 fighters in light parallel pairs in the background (never blocks menu entry!)
  void (async () => {
    for (let i = 0; i < bgIds.length; i += 2) {
      await Promise.all(bgIds.slice(i, i + 2).map((id) => loadFighterModel(id)));
    }
  })();

  onProgress?.(100, 'Ready to Brawl!');
}

function normalizeFighterMaterials(root: THREE.Group): void {
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    const lowerName = obj.name.toLowerCase();
    const isBhalaOrSpear =
      lowerName.includes('bhala') || lowerName.includes('spear') || lowerName.includes('shaft');
    if (isBhalaOrSpear) {
      obj.visible = true;
      obj.frustumCulled = false;
    }
    if (obj.geometry && !obj.geometry.attributes.normal) {
      obj.geometry.computeVertexNormals();
    }
    const isMetalWeapon =
      obj.name.includes('Bhala_Blade') ||
      obj.name.includes('Bhala_Socket') ||
      lowerName.includes('nozzle') ||
      lowerName.includes('spray');
    const isEmissiveProp =
      obj.name.includes('Skull') || obj.name.includes('Rune');
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const m of mats) {
      if (!(m instanceof THREE.MeshStandardMaterial)) continue;
      m.side = THREE.DoubleSide;
      const lowEnd = isLowEndHardware();
      if (m.map) {
        m.map.colorSpace = THREE.SRGBColorSpace;
        m.map.anisotropy = lowEnd ? 2 : 8;
        m.map.needsUpdate = true;
      }
      if (m.emissiveMap) {
        m.emissiveMap.colorSpace = THREE.SRGBColorSpace;
        m.emissiveMap.anisotropy = lowEnd ? 2 : 8;
        m.emissiveMap.needsUpdate = true;
      }
      m.envMapIntensity = 0.22;
      if (isMetalWeapon) {
        m.metalness = Math.max(m.metalness, 0.75);
        m.roughness = Math.min(m.roughness, 0.34);
      } else {
        m.metalness = 0;
        m.roughness = 0.88;
        // Remove stray aoMap / normalMap that cause dark side-head blotches
        m.aoMap = null;
        m.normalMap = null;
      }
      if (!isEmissiveProp) {
        m.emissiveIntensity = 0;
      }
      m.needsUpdate = true;
    }
  });
}

export function loadFighterModel(id: FighterId): Promise<THREE.Group | null> {
  if (!GLB_FIGHTERS.has(id)) return Promise.resolve(null);
  const cached = glbCache.get(id);
  if (cached) {
    try {
      return Promise.resolve(SkeletonUtils.clone(cached) as THREE.Group);
    } catch (err) {
      console.warn(`[AssetLoader] SkeletonUtils.clone failed for ${id}, reloading:`, err);
      glbCache.delete(id);
    }
  }
  const existing = glbInFlight.get(id);
  if (existing) {
    return existing.then((root) => (root ? (SkeletonUtils.clone(root) as THREE.Group) : null));
  }

  const fetchWithRetry = (attempt: number): Promise<THREE.Group | null> =>
    new Promise((resolve) => {
      const url = attempt === 0 ? `./models/${id}.glb?v=10` : `./models/${id}.glb?v=10&r=${attempt}`;
      gltfLoader.load(
        url,
        (gltf) => {
          const root = gltf.scene;
          normalizeFighterMaterials(root);
          glbCache.set(id, root);
          resolve(root);
        },
        undefined,
        (err) => {
          console.warn(`[AssetLoader] Failed to load ${url} (attempt ${attempt + 1}):`, err);
          if (attempt < 2) {
            window.setTimeout(() => {
              fetchWithRetry(attempt + 1).then(resolve);
            }, 500 * (attempt + 1));
          } else {
            // Never permanently cache null so subsequent matches can recover!
            resolve(null);
          }
        }
      );
    });

  const promise = fetchWithRetry(0).finally(() => {
    glbInFlight.delete(id);
  });
  glbInFlight.set(id, promise);

  return promise.then((root) => {
    if (!root) return null;
    try {
      return SkeletonUtils.clone(root) as THREE.Group;
    } catch (err) {
      console.warn(`[AssetLoader] Clone failed for ${id}:`, err);
      return null;
    }
  });
}

const PROP_EMOJI: Record<FighterId, string> = {
  souvik: '💀',
  atul: '🔱',
  arjun: '🥊',
  saptak: '🏏',
  anshu: '⚽',
  rakshit: '🚿',
};

function loadImageIfExists(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

export async function probeRealPortrait(id: FighterId): Promise<string | null> {
  if (realPortraitCache.has(id)) {
    return realPortraitCache.get(id) ?? null;
  }

  // 1. Check dedicated portrait
  const portraitUrl = `./portraits/${id}.png`;
  const direct = await loadImageIfExists(portraitUrl);
  if (direct) {
    realPortraitCache.set(id, portraitUrl);
    return portraitUrl;
  }

  // 2. Fallback: crop face from public/fighters/<id>.png
  const fighterImg = await loadImageIfExists(`./fighters/${id}.png`);
  if (fighterImg && fighterImg.naturalWidth > 0) {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    const ctx = c.getContext('2d')!;
    const cropSize = Math.min(fighterImg.naturalWidth, fighterImg.naturalHeight * 0.42);
    const sx = (fighterImg.naturalWidth - cropSize) / 2;
    const sy = fighterImg.naturalHeight * 0.04;
    ctx.drawImage(fighterImg, sx, sy, cropSize, cropSize, 0, 0, 128, 128);
    const cropped = c.toDataURL('image/png');
    realPortraitCache.set(id, cropped);
    return cropped;
  }

  realPortraitCache.set(id, null);
  return null;
}

export function getCachedRealPortrait(id: FighterId): string | null {
  return realPortraitCache.get(id) ?? null;
}

function shadeHex(hex: string, factor: number): string {
  const num = parseInt(hex.replace('#', ''), 16);
  const r = Math.min(255, Math.max(0, Math.round(((num >> 16) & 255) * factor)));
  const g = Math.min(255, Math.max(0, Math.round(((num >> 8) & 255) * factor)));
  const b = Math.min(255, Math.max(0, Math.round((num & 255) * factor)));
  return `rgb(${r},${g},${b})`;
}

function makeSilhouetteFallbackTexture(cfg: FighterConfig): THREE.CanvasTexture {
  const W = 512;
  const H = 720;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, W, H);

  const skin = '#' + cfg.skin.toString(16).padStart(6, '0');
  const skinDark = shadeHex(skin, 0.78);
  const skinLight = shadeHex(skin, 1.15);
  const main = cfg.cssColor;
  const mainDark = shadeHex(main, 0.68);
  const mainLight = shadeHex(main, 1.28);
  const outline = '#090d16';

  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  const drawLimb = (
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    w: number,
    colA: string,
    colB: string
  ) => {
    ctx.strokeStyle = outline;
    ctx.lineWidth = w + 12;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();

    const g = ctx.createLinearGradient(x1 - w / 2, y1, x2 + w / 2, y2);
    g.addColorStop(0, colB);
    g.addColorStop(1, colA);
    ctx.strokeStyle = g;
    ctx.lineWidth = w;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  };

  // --- LEGS & FOOTWEAR ---
  const isAnshu = cfg.id === 'anshu';
  const isSaptak = cfg.id === 'saptak';
  const isArjun = cfg.id === 'arjun';
  const isRakshit = cfg.id === 'rakshit';
  const isSouvik = cfg.id === 'souvik';
  const isAtul = cfg.id === 'atul';

  const drawLeg = (hipX: number, kneeX: number, footX: number, isFront: boolean) => {
    const shade = isFront ? 1 : 0.85;
    if (isAnshu) {
      // Exposed athletic knee + tall royal blue socks + cleats
      drawLimb(hipX, 415, kneeX, 535, 52, shadeHex(skin, shade * 0.9), shadeHex(skin, shade * 1.1));
      drawLimb(kneeX, 535, footX, 650, 44, shadeHex('#1d4ed8', shade), shadeHex('#3b82f6', shade));
      // Sock white stripes
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(kneeX - 18, 536, 36, 7);
    } else if (isArjun || isRakshit) {
      // Shorts + bare athletic lower leg
      drawLimb(hipX, 415, kneeX, 535, 52, shadeHex(skin, shade * 0.88), shadeHex(skin, shade * 1.08));
      drawLimb(kneeX, 535, footX, 650, 40, shadeHex(skin, shade * 0.85), shadeHex(skin, shade * 1.05));
    } else if (isSaptak) {
      // Cream cricket trousers with subtle side seam
      drawLimb(hipX, 415, kneeX, 535, 56, shadeHex('#cbd5e1', shade), shadeHex('#f8fafc', shade));
      drawLimb(kneeX, 535, footX, 650, 48, shadeHex('#cbd5e1', shade), shadeHex('#f8fafc', shade));
      ctx.strokeStyle = main;
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(hipX + 18, 420);
      ctx.lineTo(kneeX + 16, 535);
      ctx.lineTo(footX + 14, 645);
      ctx.stroke();
    } else {
      // Dark joggers/trousers
      drawLimb(hipX, 415, kneeX, 535, 56, shadeHex('#0f172a', shade), shadeHex('#334155', shade));
      drawLimb(kneeX, 535, footX, 650, 48, shadeHex('#0f172a', shade), shadeHex('#334155', shade));
    }

    // Shoe / Cleat / Chappal
    ctx.fillStyle = isRakshit ? '#0f766e' : isAnshu ? '#1e40af' : isSaptak ? '#f8fafc' : '#111827';
    ctx.strokeStyle = outline;
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.roundRect(footX - 30, 642, 76, isRakshit ? 22 : 34, 14);
    ctx.fill();
    ctx.stroke();
    // Sole highlight
    ctx.fillStyle = isAnshu ? '#60a5fa' : '#e2e8f0';
    ctx.fillRect(footX - 24, 668, 64, 7);
  };

  drawLeg(214, 202, 192, false);
  drawLeg(298, 312, 326, true);

  // --- SHORTS / WAIST ---
  if (isAnshu || isArjun || isRakshit) {
    const shortColor = isAnshu ? '#2563EB' : isArjun ? '#111827' : '#f1f5f9';
    const sg = ctx.createLinearGradient(170, 390, 340, 495);
    sg.addColorStop(0, shadeHex(shortColor, 1.1));
    sg.addColorStop(1, shadeHex(shortColor, 0.85));
    ctx.fillStyle = sg;
    ctx.strokeStyle = outline;
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.roundRect(172, 392, 168, 92, 20);
    ctx.fill();
    ctx.stroke();
    // Side athletic stripes (Rakshit: white shorts with close-set grey side stripes!)
    if (isRakshit) {
      ctx.fillStyle = '#64748b';
      ctx.fillRect(182, 400, 7, 74);
      ctx.fillRect(194, 400, 7, 74);
      ctx.fillRect(311, 400, 7, 74);
      ctx.fillRect(323, 400, 7, 74);
    } else {
      ctx.fillStyle = isArjun ? '#ef4444' : '#ffffff';
      ctx.fillRect(184, 400, 10, 74);
      ctx.fillRect(318, 400, 10, 74);
    }
  }

  // --- BACK ARM ---
  drawLimb(176, 250, 134, 340, 42, skinDark, skin);
  drawLimb(134, 340, 118, 408, 36, skinDark, skin);
  if (isAnshu) {
    // Silver watch on left wrist
    ctx.fillStyle = '#cbd5e1';
    ctx.strokeStyle = outline;
    ctx.lineWidth = 5;
    ctx.fillRect(102, 386, 36, 16);
    ctx.strokeRect(102, 386, 36, 16);
  }
  if (isArjun) {
    // Left white boxing hand wrap
    ctx.fillStyle = '#f8fafc';
    ctx.strokeStyle = outline;
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(118, 412, 24, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // --- TORSO (Shaded Outfit) ---
  const tg = ctx.createLinearGradient(160, 210, 360, 430);
  tg.addColorStop(0, mainLight);
  tg.addColorStop(0.45, main);
  tg.addColorStop(1, mainDark);
  ctx.fillStyle = tg;
  ctx.strokeStyle = outline;
  ctx.lineWidth = 9;
  ctx.beginPath();
  ctx.roundRect(162, 212, 188, isAtul ? 245 : 212, 34);
  ctx.fill();
  ctx.stroke();

  // Outfit-specific details
  if (isAnshu) {
    // White V-neck collar + side panels + ANSHU 5
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(172, 230, 16, 184);
    ctx.fillRect(324, 230, 16, 184);
    ctx.beginPath();
    ctx.moveTo(222, 212);
    ctx.lineTo(256, 260);
    ctx.lineTo(290, 212);
    ctx.lineTo(272, 212);
    ctx.lineTo(256, 238);
    ctx.lineTo(240, 212);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.font = '900 32px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('ANSHU', 256, 312);
    ctx.font = '900 84px sans-serif';
    ctx.fillText('5', 256, 392);
  } else if (isSouvik) {
    // Hoodie hood folds & drawstrings
    ctx.strokeStyle = '#581c87';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.arc(256, 224, 58, 0.15, Math.PI - 0.15);
    ctx.stroke();
    ctx.strokeStyle = '#e9d5ff';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(234, 240);
    ctx.lineTo(230, 326);
    ctx.moveTo(278, 240);
    ctx.lineTo(282, 326);
    ctx.stroke();
  } else if (isAtul) {
    // Traditional saffron kurta trim & collar placket
    ctx.fillStyle = '#fef3c7';
    ctx.fillRect(246, 216, 20, 96);
    ctx.strokeStyle = '#b45309';
    ctx.lineWidth = 5;
    ctx.strokeRect(246, 216, 20, 96);
  } else if (isArjun) {
    // Athletic boxing tank top shoulders
    ctx.fillStyle = '#090d16';
    ctx.fillRect(190, 216, 132, 16);
    ctx.fillStyle = '#fef2f2';
    ctx.font = '900 28px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('BOX', 256, 324);
  } else if (isSaptak) {
    // Cricket jersey collar + gold stripe
    ctx.fillStyle = '#facc15';
    ctx.fillRect(172, 286, 168, 16);
    ctx.fillStyle = '#dcfce7';
    ctx.fillRect(244, 216, 24, 54);
  } else if (isRakshit) {
    // Blue towel draped across shoulder (dark tee underneath!)
    ctx.fillStyle = '#0ea5e9';
    ctx.strokeStyle = outline;
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.roundRect(176, 208, 46, 152, 12);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#bae6fd';
    ctx.fillRect(182, 336, 34, 8);
  }

  // Rim highlight along left torso edge
  ctx.strokeStyle = 'rgba(255,255,255,0.28)';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(176, 238);
  ctx.lineTo(176, 398);
  ctx.stroke();

  // --- NECK & HEAD ---
  ctx.fillStyle = skinDark;
  ctx.strokeStyle = outline;
  ctx.lineWidth = 7;
  ctx.fillRect(230, 178, 52, 46);
  ctx.strokeRect(230, 178, 52, 46);

  const hg = ctx.createRadialGradient(242, 114, 12, 256, 128, 72);
  hg.addColorStop(0, skinLight);
  hg.addColorStop(0.7, skin);
  hg.addColorStop(1, skinDark);
  ctx.fillStyle = hg;
  ctx.beginPath();
  ctx.arc(256, 128, 66, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Hair styles
  ctx.fillStyle = isAnshu ? '#1c1917' : '#0f172a';
  if (isAnshu) {
    for (const [hx, hy, r] of [[212, 82, 26], [242, 66, 30], [274, 68, 29], [302, 86, 24], [256, 56, 26]]) {
      ctx.beginPath();
      ctx.arc(hx, hy, r, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (isSouvik) {
    ctx.beginPath();
    ctx.arc(256, 108, 68, Math.PI * 0.88, Math.PI * 2.12);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(212, 74);
    ctx.lineTo(256, 42);
    ctx.lineTo(300, 74);
    ctx.fill();
  } else {
    ctx.beginPath();
    ctx.arc(256, 110, 68, Math.PI * 0.9, Math.PI * 2.1);
    ctx.fill();
  }

  // Eyebrows & determined eyes
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(222, 116, 26, 7);
  ctx.fillRect(268, 116, 26, 7);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(226, 128, 18, 12);
  ctx.fillRect(272, 128, 18, 12);
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(232, 130, 10, 10);
  ctx.fillRect(278, 130, 10, 10);

  if (isAnshu) {
    // Black rectangular glasses frames
    ctx.strokeStyle = '#111827';
    ctx.lineWidth = 7;
    ctx.strokeRect(216, 122, 34, 24);
    ctx.strokeRect(264, 122, 34, 24);
    ctx.beginPath();
    ctx.moveTo(250, 134);
    ctx.lineTo(264, 134);
    ctx.stroke();
  }

  // Mustache / mouth
  if (isAnshu || isAtul) {
    ctx.fillStyle = '#1f2937';
    ctx.beginPath();
    ctx.roundRect(236, 158, 42, 9, 4);
    ctx.fill();
  }
  ctx.strokeStyle = '#7c2d12';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(240, 170);
  ctx.quadraticCurveTo(258, 174, 274, 168);
  ctx.stroke();

  // --- FRONT ARM ---
  drawLimb(334, 252, 382, 336, 44, skinDark, skinLight);
  drawLimb(382, 336, 404, 398, 38, skinDark, skinLight);
  if (isAnshu) {
    // Captain armband on sleeve & white wristband
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = outline;
    ctx.lineWidth = 5;
    ctx.fillRect(322, 266, 38, 16);
    ctx.strokeRect(322, 266, 38, 16);
    ctx.fillRect(382, 376, 36, 16);
    ctx.strokeRect(382, 376, 36, 16);
  }
  if (isArjun) {
    ctx.fillStyle = '#f8fafc';
    ctx.strokeStyle = outline;
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(406, 404, 25, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ef4444';
    ctx.fillRect(384, 382, 42, 10);
  }

  // Unused map reference suppressed gracefully
  void PROP_EMOJI;

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function imageToTexture(img: HTMLImageElement): THREE.Texture {
  const tex = new THREE.Texture(img);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export async function loadFighterCutouts(cfg: FighterConfig): Promise<FighterCutoutSet> {
  const cached = cutoutCache.get(cfg.id);
  if (cached) return cached;

  const [idleImg, baseImg, atkImg, lightImg, heavyImg, blockImg, supImg, hitImg] = await Promise.all([
    loadImageIfExists(`./fighters/${cfg.id}_idle.png`),
    loadImageIfExists(`./fighters/${cfg.id}.png`),
    loadImageIfExists(`./fighters/${cfg.id}_attack.png`),
    loadImageIfExists(`./fighters/${cfg.id}_light.png`),
    loadImageIfExists(`./fighters/${cfg.id}_heavy.png`),
    loadImageIfExists(`./fighters/${cfg.id}_block.png`),
    loadImageIfExists(`./fighters/${cfg.id}_super.png`),
    loadImageIfExists(`./fighters/${cfg.id}_hit.png`),
  ]);

  const idleTex = (idleImg || baseImg) ? imageToTexture((idleImg || baseImg)!) : makeSilhouetteFallbackTexture(cfg);
  const atkFallback = atkImg ? imageToTexture(atkImg) : idleTex;

  const set: FighterCutoutSet = {
    idle: idleTex,
    light: lightImg ? imageToTexture(lightImg) : atkFallback,
    heavy: heavyImg ? imageToTexture(heavyImg) : atkFallback,
    block: blockImg ? imageToTexture(blockImg) : idleTex,
    super: supImg ? imageToTexture(supImg) : atkFallback,
    hit: hitImg ? imageToTexture(hitImg) : idleTex,
  };
  cutoutCache.set(cfg.id, set);
  return set;
}
