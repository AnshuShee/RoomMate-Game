import * as THREE from 'three';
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

function makeSilhouetteFallbackTexture(cfg: FighterConfig): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 360;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 360);

  const skinHex = '#' + cfg.skin.toString(16).padStart(6, '0');
  const outline = '#090d16';

  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  // Legs & Shoes
  const drawLeg = (x1: number, x2: number) => {
    ctx.strokeStyle = outline;
    ctx.lineWidth = 28;
    ctx.beginPath();
    ctx.moveTo(x1, 215);
    ctx.lineTo(x2, 332);
    ctx.stroke();
    ctx.strokeStyle = cfg.id === 'anshu' ? '#2563EB' : '#1e293b';
    ctx.lineWidth = 20;
    ctx.stroke();
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(x2 - 14, 326, 34, 16);
  };
  drawLeg(104, 92);
  drawLeg(152, 166);

  // Back arm
  ctx.strokeStyle = outline;
  ctx.lineWidth = 24;
  ctx.beginPath();
  ctx.moveTo(82, 126);
  ctx.lineTo(54, 194);
  ctx.stroke();
  ctx.strokeStyle = skinHex;
  ctx.lineWidth = 16;
  ctx.stroke();

  // Torso
  ctx.fillStyle = cfg.cssColor;
  ctx.strokeStyle = outline;
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.roundRect(78, 108, 100, 114, 16);
  ctx.fill();
  ctx.stroke();

  // Jersey/Shirt stripe
  ctx.fillStyle = 'rgba(255,255,255,0.28)';
  ctx.fillRect(86, 120, 84, 14);
  if (cfg.id === 'anshu') {
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 20px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('ANSHU', 128, 164);
    ctx.font = 'bold 42px sans-serif';
    ctx.fillText('5', 128, 204);
  }

  // Head + Hair
  ctx.fillStyle = skinHex;
  ctx.beginPath();
  ctx.arc(128, 68, 36, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.arc(128, 58, 37, Math.PI * 0.9, Math.PI * 2.1);
  ctx.fill();

  // Eyes
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(114, 64, 8, 8);
  ctx.fillRect(138, 64, 8, 8);

  if (cfg.id === 'anshu') {
    ctx.strokeStyle = '#111827';
    ctx.lineWidth = 4;
    ctx.strokeRect(108, 59, 18, 13);
    ctx.strokeRect(134, 59, 18, 13);
  }

  // Front arm + signature prop
  ctx.strokeStyle = outline;
  ctx.lineWidth = 24;
  ctx.beginPath();
  ctx.moveTo(172, 126);
  ctx.lineTo(206, 178);
  ctx.stroke();
  ctx.strokeStyle = skinHex;
  ctx.lineWidth = 16;
  ctx.stroke();

  ctx.font = '40px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(PROP_EMOJI[cfg.id], 212, 184);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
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
