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

export function getFighterPortrait(cfg: FighterConfig): string {
  const real = getCachedRealPortrait(cfg.id);
  if (real) return real;

  const existing = cache.get(cfg.id);
  if (existing) return existing;

  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;

  // Background gradient tinted in fighter's accent color
  const grad = ctx.createLinearGradient(0, 0, 128, 128);
  grad.addColorStop(0, cfg.cssColor);
  grad.addColorStop(1, '#090d16');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);

  // Diagonal arcade stripe
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  ctx.beginPath();
  ctx.moveTo(0, 90);
  ctx.lineTo(128, 30);
  ctx.lineTo(128, 60);
  ctx.lineTo(0, 120);
  ctx.closePath();
  ctx.fill();

  // Stylized shoulders & outfit
  const skinHex = '#' + cfg.skin.toString(16).padStart(6, '0');
  ctx.fillStyle = cfg.cssColor;
  ctx.strokeStyle = '#090d16';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.roundRect(22, 86, 84, 52, 18);
  ctx.fill();
  ctx.stroke();

  // Head
  ctx.fillStyle = skinHex;
  ctx.beginPath();
  ctx.arc(64, 58, 28, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Hair silhouette
  ctx.fillStyle = '#0f172a';
  if (cfg.id === 'anshu') {
    // Curly puffs on top
    for (const [cx, cy, r] of [[44, 34, 12], [58, 28, 14], [72, 29, 14], [84, 36, 11]]) {
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    ctx.beginPath();
    ctx.arc(64, 50, 29, Math.PI * 0.9, Math.PI * 2.1);
    ctx.fill();
  }

  // Determined eyes
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(50, 56, 7, 6);
  ctx.fillRect(71, 56, 7, 6);

  if (cfg.id === 'anshu') {
    // Black rectangular glasses + light mustache
    ctx.strokeStyle = '#111827';
    ctx.lineWidth = 3;
    ctx.strokeRect(46, 52, 15, 11);
    ctx.strokeRect(67, 52, 15, 11);
    ctx.beginPath();
    ctx.moveTo(61, 57);
    ctx.lineTo(67, 57);
    ctx.stroke();
    ctx.fillStyle = '#1f2937';
    ctx.fillRect(56, 70, 16, 3);
  }

  // Prop badge in bottom-right corner
  ctx.fillStyle = 'rgba(9, 13, 22, 0.85)';
  ctx.beginPath();
  ctx.arc(102, 102, 20, 0, Math.PI * 2);
  ctx.fill();
  ctx.font = '20px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(PROP_EMOJI[cfg.id], 102, 103);

  const url = c.toDataURL('image/png');
  cache.set(cfg.id, url);
  return url;
}
