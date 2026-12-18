import type { FighterId } from './Roster';

// Silent no-op AudioSystem (all audio disabled for now)
export class AudioSystem {
  unlock(): void {}
  setMuted(_muted: boolean): void {}
  isMuted(): boolean { return true; }
  setMemeEnabled(_enabled: boolean): void {}
  isMemeEnabled(): boolean { return false; }

  playShaktiMeme(_id: FighterId): void {}
  playRoundStartMeme(): void {}
  playKOMeme(): void {}
  playBigHitMeme(): void {}
  playStallReadyMeme(): void {}

  playLightHit(): void {}
  playHeavyHit(): void {}
  playBlock(): void {}
  playDeflect(): void {}
  playGrab(): void {}
  playJump(): void {}
  playHexHum(): void {}
  playSpearWhoosh(): void {}
  playBatCrack(_loud = false): void {}
  playFootballKick(): void {}
  playJetSpray(_dur = 0.24, _louder = false): void {}
  playFlushWave(): void {}
  playSuperCue(_id: FighterId): void {}
  playRoundStart(): void {}
  playFight(): void {}
  playKO(): void {}
}
