import type { FighterConfig, FighterId } from './Roster';
import { getCachedRealPortrait } from './AssetLoader';

const cache = new Map<FighterId, string>();

const PROP_EMOJI: Record<FighterId, string> = {
  souvik: '💀',
  atul: '🔱',
  arjun: '🥊',
  saptak: '🏏',
  anshu: '⚽',
  rakshit: '🚿',
};

function shade(hex: string, factor: number): string {
  const num = parseInt(hex.replace('#', ''), 16);
  const r = Math.min(255, Math.max(0, Math.round(((num >> 16) & 255) * factor)));
  const g = Math.min(255, Math.max(0, Math.round(((num >> 8) & 255) * factor)));
  const b = Math.min(255, Math.max(0, Math.round((num & 255) * factor)));
  return `rgb(${r},${g},${b})`;
}

export function getFighterPortrait(cfg: FighterConfig): string {
  const real = getCachedRealPortrait(cfg.id);
  if (real) return real;

  const existing = cache.get(cfg.id);
  if (existing) return existing;

  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;

  // Rich radial-gradient arcade portrait backdrop
  const bg = ctx.createRadialGradient(128, 96, 16, 128, 128, 180);
  bg.addColorStop(0, shade(cfg.cssColor, 1.3));
  bg.addColorStop(0.6, cfg.cssColor);
  bg.addColorStop(1, '#090d16');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 256, 256);

  // Diagonal light slash
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  ctx.beginPath();
  ctx.moveTo(0, 170);
  ctx.lineTo(256, 56);
  ctx.lineTo(256, 110);
  ctx.lineTo(0, 224);
  ctx.closePath();
  ctx.fill();

  const skin = '#' + cfg.skin.toString(16).padStart(6, '0');
  const skinDark = shade(skin, 0.78);
  const skinLight = shade(skin, 1.15);
  const outline = '#090d16';

  // Shoulders & outfit
  const sg = ctx.createLinearGradient(40, 170, 216, 256);
  sg.addColorStop(0, shade(cfg.cssColor, 1.25));
  sg.addColorStop(1, shade(cfg.cssColor, 0.65));
  ctx.fillStyle = sg;
  ctx.strokeStyle = outline;
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.roundRect(38, 172, 180, 108, 36);
  ctx.fill();
  ctx.stroke();

  if (cfg.id === 'anshu') {
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(96, 172);
    ctx.lineTo(128, 212);
    ctx.lineTo(160, 172);
    ctx.lineTo(144, 172);
    ctx.lineTo(128, 192);
    ctx.lineTo(112, 172);
    ctx.closePath();
    ctx.fill();
    ctx.font = '900 22px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('ANSHU 5', 128, 238);
  }

  // Neck
  ctx.fillStyle = skinDark;
  ctx.fillRect(108, 146, 40, 36);
  ctx.strokeRect(108, 146, 40, 36);

  // Shaded head
  const hg = ctx.createRadialGradient(116, 98, 10, 128, 112, 62);
  hg.addColorStop(0, skinLight);
  hg.addColorStop(0.7, skin);
  hg.addColorStop(1, skinDark);
  ctx.fillStyle = hg;
  ctx.beginPath();
  ctx.arc(128, 112, 56, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Distinct hair silhouettes
  ctx.fillStyle = cfg.id === 'anshu' ? '#1c1917' : '#0f172a';
  if (cfg.id === 'anshu') {
    for (const [cx, cy, r] of [[88, 70, 24], [116, 56, 28], [144, 58, 28], [168, 72, 22]]) {
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (cfg.id === 'souvik') {
    ctx.beginPath();
    ctx.arc(128, 96, 58, Math.PI * 0.88, Math.PI * 2.12);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(92, 68);
    ctx.lineTo(128, 34);
    ctx.lineTo(164, 68);
    ctx.fill();
  } else {
    ctx.beginPath();
    ctx.arc(128, 96, 58, Math.PI * 0.9, Math.PI * 2.1);
    ctx.fill();
  }

  // Brows & determined eyes
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(98, 98, 22, 6);
  ctx.fillRect(136, 98, 22, 6);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(102, 108, 16, 11);
  ctx.fillRect(140, 108, 16, 11);
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(107, 110, 9, 9);
  ctx.fillRect(145, 110, 9, 9);

  if (cfg.id === 'anshu') {
    ctx.strokeStyle = '#111827';
    ctx.lineWidth = 5;
    ctx.strokeRect(94, 104, 28, 20);
    ctx.strokeRect(134, 104, 28, 20);
    ctx.beginPath();
    ctx.moveTo(122, 114);
    ctx.lineTo(134, 114);
    ctx.stroke();
  }

  if (cfg.id === 'anshu' || cfg.id === 'atul') {
    ctx.fillStyle = '#1f2937';
    ctx.beginPath();
    ctx.roundRect(110, 138, 36, 7, 3);
    ctx.fill();
  }

  // Prop badge in bottom-right corner
  ctx.fillStyle = 'rgba(9, 13, 22, 0.88)';
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(208, 208, 34, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.font = '34px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(PROP_EMOJI[cfg.id], 208, 210);

  const url = c.toDataURL('image/png');
  cache.set(cfg.id, url);
  return url;
}
