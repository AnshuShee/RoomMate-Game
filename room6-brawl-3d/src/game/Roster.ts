export type FighterId = 'souvik' | 'atul' | 'arjun' | 'saptak' | 'anshu' | 'rakshit';

export interface FighterConfig {
  id: FighterId;
  name: string;
  shortName: string;
  color: number;
  cssColor: string;
  accent: number;
  skin: number;
  weapon: string;
  lightName: string;
  lightDmg: number;
  heavyName: string;
  heavyDmg: number;
  passiveName: string;
  superName: string;
  superDmg: number;
  koBanner: string;
  headline: string;
  quote: string;
  speed: number;
  reachBonus: number;
}

export const ROSTER: FighterConfig[] = [
  {
    id: 'souvik',
    name: 'Souvik Biswas',
    shortName: 'SOUVIK',
    color: 0x8b5cf6,
    cssColor: '#8B5CF6',
    accent: 0xe9d5ff,
    skin: 0xd9a077,
    weapon: 'Glowing 3D Skull',
    lightName: 'Skull Jab',
    lightDmg: 8,
    heavyName: 'Hex Orb',
    heavyDmg: 16,
    passiveName: '+3% Shakti on Heavy Hit',
    superName: 'Kala Jadu Lock',
    superDmg: 44,
    koBanner: 'CURSED!',
    headline: 'SOUVIK SUMMONS HOSTEL DARKNESS FROM BED #1!',
    quote: 'The skull never lies.',
    speed: 4.8,
    reachBonus: 0,
  },
  {
    id: 'atul',
    name: 'Atul',
    shortName: 'ATUL',
    color: 0xf97316,
    cssColor: '#F97316',
    accent: 0xfef3c7,
    skin: 0xc68652,
    weapon: 'Vintage Indian Bhala',
    lightName: 'Spear Jab',
    lightDmg: 9,
    heavyName: 'Spinning Sweep',
    heavyDmg: 17,
    passiveName: 'Extended Spear Reach',
    superName: 'Gaon Ka Bhala Storm',
    superDmg: 45,
    koBanner: 'PIERCED!',
    headline: 'ATUL DEFENDS ROOM 6 CORRIDOR WITH ANCIENT BHALA!',
    quote: 'Ancient range wins again.',
    speed: 4.9,
    reachBonus: 0.75,
  },
  {
    id: 'arjun',
    name: 'Arjun',
    shortName: 'ARJUN',
    color: 0xef4444,
    cssColor: '#EF4444',
    accent: 0xfecaca,
    skin: 0xd19264,
    weapon: 'Bare Knuckles',
    lightName: 'Jab-Cross',
    lightDmg: 10,
    heavyName: 'Hook',
    heavyDmg: 18,
    passiveName: '3-Hit Combo Speed Boost',
    superName: 'Gali Boxer Barrage',
    superDmg: 47,
    koBanner: 'KNOCKED OUT!',
    headline: 'ARJUN DELIVERS BARE-KNUCKLE JUSTICE IN ROOM 6!',
    quote: 'No gloves needed.',
    speed: 5.3,
    reachBonus: 0,
  },
  {
    id: 'saptak',
    name: 'Saptak',
    shortName: 'SAPTAK',
    color: 0x22c55e,
    cssColor: '#22C55E',
    accent: 0xdcfce7,
    skin: 0xd99e73,
    weapon: 'Cricket Bat & Red Ball',
    lightName: 'Bat Swing',
    lightDmg: 9,
    heavyName: 'Fast Bouncer',
    heavyDmg: 16,
    passiveName: 'Timed Block Deflects Projectiles',
    superName: 'Helicopter Six Finisher',
    superDmg: 45,
    koBanner: 'CLEAN BOWLED!',
    headline: 'SAPTAK SMASHES RIVAL OUT OF THE HOSTEL GROUND!',
    quote: 'Straight out of the hostel.',
    speed: 5.0,
    reachBonus: 0.3,
  },
  {
    id: 'anshu',
    name: 'Anshu',
    shortName: 'ANSHU',
    color: 0x2563eb,
    cssColor: '#2563EB',
    accent: 0xe0f2fe,
    skin: 0xd4956a,
    weapon: 'Stitched Football',
    lightName: 'Toe-Poke Shot',
    lightDmg: 8,
    heavyName: 'Bicycle Kick',
    heavyDmg: 17,
    passiveName: 'Curving Long-Range Arc',
    superName: 'Captain #5 Rocket Shot',
    superDmg: 46,
    koBanner: 'GOOOAL!',
    headline: 'ANSHU NETS SUPERSONIC TOP-BINS ROCKET IN DORM!',
    quote: 'Top bins, no keeper.',
    speed: 5.2,
    reachBonus: 0.15,
  },
  {
    id: 'rakshit',
    name: 'Rakshit',
    shortName: 'RAKSHIT',
    color: 0x06b6d4,
    cssColor: '#06B6D4',
    accent: 0xccfbf1,
    skin: 0xcf9066,
    weapon: 'Chrome Jet Spray & Hose',
    lightName: 'Door Slam',
    lightDmg: 9,
    heavyName: 'High-Pressure Jet Spray',
    heavyDmg: 16,
    passiveName: 'Stall Power (Still/Block = Shakti)',
    superName: '2-Hour Flush Tsunami',
    superDmg: 46,
    koBanner: 'FLUSHED!',
    headline: 'RAKSHIT RECLAIMS CORNER WASHROOM FOR ANOTHER 2 HOURS!',
    quote: 'Washroom break is over... for you.',
    speed: 4.5,
    reachBonus: 0.15,
  },
];
