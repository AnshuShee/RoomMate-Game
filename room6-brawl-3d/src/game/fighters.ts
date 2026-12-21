import type { FighterId } from './Roster';

export type ProjectileKind =
  | 'skull_orb'
  | 'hex_orb'
  | 'cricket_bouncer'
  | 'helicopter_six'
  | 'anshu_football'
  | 'top_bins_rocket'
  | 'jet_spray';

export interface HitboxSpec {
  offsetX: number;
  offsetY: number;
  width: number;
  height: number;
}

export interface MoveFrameData {
  name: string;
  startup: number;  // seconds
  active: number;   // seconds
  recovery: number; // seconds
  dmg: number;
  knockbackX: number;
  knockbackY: number;
  hitstun: number;
  hitbox: HitboxSpec;
  wallBounce?: boolean;
  groundBounce?: boolean;
  slipperyDur?: number;
}

export interface ProjectileConfig {
  kind: ProjectileKind;
  speed: number;
  vy: number;
  gravity: number;
  radius: number;
  bounces: boolean;
  color: number;
  dmg: number;
  knockback: number;
  slipperyDur?: number;
}

export interface Fighter3DMeta {
  id: FighterId;
  modelPath: string;
  hasGLB: boolean;
  scaleHeight: number;
  yOffset: number;
  facingYawP1: number;
  facingYawP2: number;
  archetype: string;
  walkSpeed: number;
  jumpForce: number;
  gravity: number;
  weight: number;      // kg (pushbox & knockback resistance)
  reach: number;       // extra melee reach in world units
  accentHex: number;
  secondaryHex: number;
  introLabel: string;
  introAuraColor: number;
  light: MoveFrameData;
  heavy: MoveFrameData;
  special: MoveFrameData;
  projectile?: ProjectileConfig;
  superMove: {
    title: string;
    duration: number;
    tintHex: number;
    dmg: number;
  };
}

export const ARENA_HALF_WIDTH = 5.4;

/**
 * Single source of truth for all 6 Room 6 Brawl 3D fighters:
 * model paths, Box3 normalization height, facing yaw, custom physics stats,
 * frame windows (startup / active / recovery), hitboxes, projectiles,
 * intro poses, and unique Shakti super sequences.
 */
export const FIGHTERS_3D: Record<FighterId, Fighter3DMeta> = {
  souvik: {
    id: 'souvik',
    modelPath: './models/souvik.glb',
    hasGLB: true,
    scaleHeight: 2.18,
    yOffset: 0,
    facingYawP1: Math.PI * 0.36,
    facingYawP2: -Math.PI * 0.36,
    archetype: 'Zoner / Mystic Caster',
    walkSpeed: 4.8,
    jumpForce: 9.2,
    gravity: 22.5,
    weight: 66,
    reach: 0.2,
    accentHex: 0x8b5cf6,
    secondaryHex: 0xe9d5ff,
    introLabel: 'Mystic Skull Stance',
    introAuraColor: 0xa855f7,
    light: {
      name: 'Palm Hex Lunge',
      startup: 0.08, active: 0.10, recovery: 0.10,
      dmg: 9, knockbackX: 3.4, knockbackY: 0, hitstun: 0.22,
      hitbox: { offsetX: 1.05, offsetY: 1.15, width: 1.35, height: 1.1 },
    },
    heavy: {
      name: 'Spin Hex Wave',
      startup: 0.13, active: 0.14, recovery: 0.16,
      dmg: 16, knockbackX: 5.6, knockbackY: 3.8, hitstun: 0.34,
      hitbox: { offsetX: 0.0, offsetY: 0.9, width: 3.1, height: 1.4 },
      groundBounce: true,
    },
    special: {
      name: 'Flying Skull Orb',
      startup: 0.14, active: 0.12, recovery: 0.18,
      dmg: 15, knockbackX: 4.8, knockbackY: 2.4, hitstun: 0.28,
      hitbox: { offsetX: 1.0, offsetY: 1.15, width: 1.0, height: 1.0 },
    },
    projectile: {
      kind: 'skull_orb', speed: 8.6, vy: 0, gravity: 0, radius: 0.28,
      bounces: false, color: 0xa855f7, dmg: 15, knockback: 4.8,
    },
    superMove: {
      title: 'KALA JADU LOCK',
      duration: 1.75,
      tintHex: 0xd8b4fe,
      dmg: 44,
    },
  },

  atul: {
    id: 'atul',
    modelPath: './models/atul.glb',
    hasGLB: true,
    scaleHeight: 2.24,
    yOffset: 0,
    facingYawP1: Math.PI * 0.36,
    facingYawP2: -Math.PI * 0.36,
    archetype: 'Long-Range Bruiser / Lancer',
    walkSpeed: 4.3,
    jumpForce: 8.8,
    gravity: 25.0,
    weight: 80,
    reach: 0.95,
    accentHex: 0xf97316,
    secondaryHex: 0xfef3c7,
    introLabel: 'Bhala Guard',
    introAuraColor: 0xfb923c,
    light: {
      name: 'Bhala Thrust',
      startup: 0.09, active: 0.11, recovery: 0.11,
      dmg: 10, knockbackX: 3.9, knockbackY: 0, hitstun: 0.22,
      hitbox: { offsetX: 1.45, offsetY: 1.15, width: 2.1, height: 1.0 },
    },
    heavy: {
      name: 'Overhead Bhala Slam',
      startup: 0.14, active: 0.13, recovery: 0.17,
      dmg: 18, knockbackX: 6.2, knockbackY: 4.4, hitstun: 0.36,
      hitbox: { offsetX: 1.35, offsetY: 1.05, width: 2.0, height: 1.45 },
      groundBounce: true,
    },
    special: {
      name: 'Bhala Lunge Charge',
      startup: 0.10, active: 0.32, recovery: 0.14,
      dmg: 17, knockbackX: 8.6, knockbackY: 2.8, hitstun: 0.38,
      hitbox: { offsetX: 1.35, offsetY: 1.1, width: 1.9, height: 1.15 },
      wallBounce: true,
    },
    superMove: {
      title: 'GAON KA BHALA STORM',
      duration: 1.65,
      tintHex: 0xfde68a,
      dmg: 45,
    },
  },

  anshu: {
    id: 'anshu',
    modelPath: './models/anshu.glb',
    hasGLB: true,
    scaleHeight: 2.16,
    yOffset: 0,
    facingYawP1: Math.PI * 0.36,
    facingYawP2: -Math.PI * 0.36,
    archetype: 'Fast Striker / Rushdown',
    walkSpeed: 5.9,
    jumpForce: 10.6,
    gravity: 23.0,
    weight: 68,
    reach: 0.2,
    accentHex: 0x2563eb,
    secondaryHex: 0xe0f2fe,
    introLabel: 'Footballer Bounce',
    introAuraColor: 0x38bdf8,
    light: {
      name: 'Dash Low Kick',
      startup: 0.06, active: 0.09, recovery: 0.09,
      dmg: 9, knockbackX: 3.3, knockbackY: 0, hitstun: 0.20,
      hitbox: { offsetX: 1.0, offsetY: 0.85, width: 1.35, height: 0.95 },
    },
    heavy: {
      name: 'Air Flip-Kick',
      startup: 0.11, active: 0.18, recovery: 0.14,
      dmg: 17, knockbackX: 5.4, knockbackY: 4.8, hitstun: 0.34,
      hitbox: { offsetX: 1.05, offsetY: 1.25, width: 1.55, height: 1.3 },
      groundBounce: true,
    },
    special: {
      name: 'Bouncing Football Shot',
      startup: 0.10, active: 0.12, recovery: 0.14,
      dmg: 14, knockbackX: 4.6, knockbackY: 2.2, hitstun: 0.28,
      hitbox: { offsetX: 1.0, offsetY: 0.7, width: 1.1, height: 0.9 },
    },
    projectile: {
      kind: 'anshu_football', speed: 11.8, vy: 3.6, gravity: 15.5, radius: 0.25,
      bounces: true, color: 0x38bdf8, dmg: 14, knockback: 4.9,
    },
    superMove: {
      title: 'CAPTAIN #5 ROCKET SHOT',
      duration: 1.75,
      tintHex: 0xbfdbfe,
      dmg: 46,
    },
  },

  arjun: {
    id: 'arjun',
    modelPath: './models/arjun.glb',
    hasGLB: true,
    scaleHeight: 2.18,
    yOffset: 0,
    facingYawP1: Math.PI * 0.36,
    facingYawP2: -Math.PI * 0.36,
    archetype: 'Close-Range Boxer / Combo',
    walkSpeed: 5.5,
    jumpForce: 9.6,
    gravity: 24.5,
    weight: 76,
    reach: 0.0,
    accentHex: 0xef4444,
    secondaryHex: 0xfecaca,
    introLabel: 'Bob & Weave Guard',
    introAuraColor: 0xf87171,
    light: {
      name: 'Double Jab-Cross',
      startup: 0.05, active: 0.09, recovery: 0.07,
      dmg: 10, knockbackX: 2.9, knockbackY: 0, hitstun: 0.22,
      hitbox: { offsetX: 0.92, offsetY: 1.22, width: 1.25, height: 0.95 },
    },
    heavy: {
      name: 'Rising Uppercut',
      startup: 0.09, active: 0.13, recovery: 0.13,
      dmg: 18, knockbackX: 4.0, knockbackY: 7.4, hitstun: 0.42,
      hitbox: { offsetX: 0.95, offsetY: 1.38, width: 1.35, height: 1.35 },
      groundBounce: true,
    },
    special: {
      name: 'Duck-Dash 3-Hit Flurry',
      startup: 0.08, active: 0.30, recovery: 0.12,
      dmg: 6, knockbackX: 2.2, knockbackY: 2.2, hitstun: 0.26,
      hitbox: { offsetX: 1.0, offsetY: 1.15, width: 1.4, height: 1.05 },
    },
    superMove: {
      title: 'GALI BOXER BARRAGE',
      duration: 1.80,
      tintHex: 0xfecaca,
      dmg: 47,
    },
  },

  saptak: {
    id: 'saptak',
    modelPath: './models/saptak.glb',
    hasGLB: true,
    scaleHeight: 2.20,
    yOffset: 0,
    facingYawP1: Math.PI * 0.36,
    facingYawP2: -Math.PI * 0.36,
    archetype: 'Mid-Range Power Hitter',
    walkSpeed: 5.0,
    jumpForce: 9.5,
    gravity: 24.0,
    weight: 74,
    reach: 0.42,
    accentHex: 0x22c55e,
    secondaryHex: 0xdcfce7,
    introLabel: 'Crease Stance Tap',
    introAuraColor: 0x4ade80,
    light: {
      name: 'Bat Twist Flick',
      startup: 0.08, active: 0.10, recovery: 0.10,
      dmg: 10, knockbackX: 3.8, knockbackY: 0, hitstun: 0.22,
      hitbox: { offsetX: 1.18, offsetY: 1.12, width: 1.65, height: 1.1 },
    },
    heavy: {
      name: 'Helicopter Swing',
      startup: 0.13, active: 0.18, recovery: 0.15,
      dmg: 18, knockbackX: 9.4, knockbackY: 4.0, hitstun: 0.38,
      hitbox: { offsetX: 1.1, offsetY: 1.12, width: 2.1, height: 1.25 },
      wallBounce: true,
      groundBounce: true,
    },
    special: {
      name: 'Fast Bouncer Ball',
      startup: 0.12, active: 0.12, recovery: 0.16,
      dmg: 15, knockbackX: 4.8, knockbackY: 2.4, hitstun: 0.28,
      hitbox: { offsetX: 1.0, offsetY: 1.1, width: 1.0, height: 1.0 },
    },
    projectile: {
      kind: 'cricket_bouncer', speed: 10.6, vy: -3.4, gravity: 15, radius: 0.17,
      bounces: true, color: 0xdc2626, dmg: 15, knockback: 4.8,
    },
    superMove: {
      title: 'HELICOPTER SIX FINISHER',
      duration: 1.75,
      tintHex: 0xbbf7d0,
      dmg: 45,
    },
  },

  rakshit: {
    id: 'rakshit',
    modelPath: './models/rakshit.glb',
    hasGLB: true,
    scaleHeight: 2.16,
    yOffset: 0,
    facingYawP1: Math.PI * 0.36,
    facingYawP2: -Math.PI * 0.36,
    archetype: 'Trickster / Debuffer',
    walkSpeed: 4.7,
    jumpForce: 9.3,
    gravity: 23.5,
    weight: 70,
    reach: 0.22,
    accentHex: 0x06b6d4,
    secondaryHex: 0xccfbf1,
    introLabel: 'Jet Spray Aim',
    introAuraColor: 0x22d3ee,
    light: {
      name: 'Slap Whip Tilt',
      startup: 0.07, active: 0.10, recovery: 0.09,
      dmg: 9, knockbackX: 3.5, knockbackY: 0, hitstun: 0.21,
      hitbox: { offsetX: 1.05, offsetY: 1.12, width: 1.4, height: 1.0 },
    },
    heavy: {
      name: 'Nozzle Arc Sweep',
      startup: 0.12, active: 0.14, recovery: 0.15,
      dmg: 16, knockbackX: 6.4, knockbackY: 3.0, hitstun: 0.32,
      hitbox: { offsetX: 1.25, offsetY: 1.08, width: 1.85, height: 1.15 },
      wallBounce: true,
    },
    special: {
      name: 'Pressurized Jet Spray',
      startup: 0.09, active: 0.16, recovery: 0.16,
      dmg: 14, knockbackX: 6.8, knockbackY: 1.8, hitstun: 0.30,
      hitbox: { offsetX: 1.2, offsetY: 1.05, width: 1.2, height: 0.8 },
      slipperyDur: 2.0,
    },
    projectile: {
      kind: 'jet_spray', speed: 12.2, vy: 0, gravity: 0, radius: 0.26,
      bounces: false, color: 0x67e8f9, dmg: 14, knockback: 6.8, slipperyDur: 2.0,
    },
    superMove: {
      title: '2-HOUR FLUSH TSUNAMI',
      duration: 1.90,
      tintHex: 0xa7f3d0,
      dmg: 46,
    },
  },
};
