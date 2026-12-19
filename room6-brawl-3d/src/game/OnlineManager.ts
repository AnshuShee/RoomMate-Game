import Peer, { type DataConnection } from 'peerjs';
import type { FighterState } from './Fighter3D';

export interface FighterSnapshot {
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: 1 | -1;
  state: FighterState;
  stateTimer: number;
  hp: number;
  superMeter: number;
}

export interface ProjectileSnapshot {
  type: string;
  x: number;
  y: number;
  radius: number;
  color: number;
}

export interface RemoteInputPacket {
  left: boolean;
  right: boolean;
  jump: boolean;
  crouch: boolean;
  light: boolean;
  heavy: boolean;
  grab: boolean;
  super: boolean;
}

export type NetPacket =
  | { kind: 'SELECT_SYNC'; pickIdx: number; ready: boolean; arenaId?: 'room6' | 'geonosis' }
  | { kind: 'INPUT'; input: RemoteInputPacket }
  | {
      kind: 'STATE';
      p1: FighterSnapshot;
      p2: FighterSnapshot;
      projectiles: ProjectileSnapshot[];
      timer: number;
      round: number;
      phase: 'vs' | 'intro' | 'fight' | 'ko';
      p1Wins: number;
      p2Wins: number;
    }
  | {
      kind: 'EVENT';
      event: 'HIT' | 'SHAKTI' | 'SUPER_START' | 'KO' | 'ROUND_START' | 'REMATCH';
      payload?: {
        x?: number;
        y?: number;
        text?: string;
        color?: string;
        playerNum?: 1 | 2;
        combo?: number;
        moveName?: string;
        fighterId?: string;
        attackerId?: string;
        freezeDuration?: number;
        winnerNum?: 1 | 2;
        round?: number;
      };
    };

const STUN_CONFIG = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ],
};

export class OnlineManager {
  private peer: Peer | null = null;
  private conn: DataConnection | null = null;
  public role: 'host' | 'guest' | null = null;
  public roomCode = '';

  public onStatus: (msg: string, isError?: boolean) => void = () => {};
  public onConnected: (role: 'host' | 'guest') => void = () => {};
  public onDisconnected: () => void = () => {};
  public onPacket: (pkt: NetPacket) => void = () => {};

  constructor() {
    window.addEventListener('beforeunload', () => this.destroy());
  }

  get isConnected(): boolean {
    return Boolean(this.conn && this.conn.open);
  }

  generateCode(): string {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let code = 'R6';
    for (let i = 0; i < 3; i++) {
      code += chars[Math.floor(Math.random() * chars.length)];
    }
    return code;
  }

  createRoom(): string {
    this.destroy();
    this.role = 'host';
    this.roomCode = this.generateCode();
    const peerId = `room6brawl-${this.roomCode}`;
    this.onStatus('Creating room...');

    const peer = new Peer(peerId, { config: STUN_CONFIG });
    this.peer = peer;

    peer.on('open', () => {
      this.onStatus('WAITING FOR OPPONENT...');
    });

    peer.on('connection', (incoming) => {
      if (this.conn && this.conn.open) {
        incoming.close();
        return;
      }
      this.bindConnection(incoming, 'host');
    });

    peer.on('error', (err) => {
      this.onStatus(`Connection error: ${err.type || 'network'}`, true);
    });

    return this.roomCode;
  }

  joinRoom(rawCode: string): void {
    const code = rawCode.trim().toUpperCase();
    if (!/^[A-Z0-9]{5}$/.test(code)) {
      this.onStatus('Enter a valid 5-character room code.', true);
      return;
    }
    this.destroy();
    this.role = 'guest';
    this.roomCode = code;
    this.onStatus('Connecting...');

    const peer = new Peer({ config: STUN_CONFIG });
    this.peer = peer;

    peer.on('open', () => {
      const conn = peer.connect(`room6brawl-${code}`, { reliable: false });
      this.bindConnection(conn, 'guest');
    });

    peer.on('error', (err) => {
      const msg =
        err.type === 'peer-unavailable'
          ? 'Room not found / Host offline'
          : `Connection error: ${err.type || 'network'}`;
      this.onStatus(msg, true);
    });
  }

  private bindConnection(conn: DataConnection, role: 'host' | 'guest'): void {
    this.conn = conn;

    conn.on('open', () => {
      this.onStatus('Connected!');
      this.onConnected(role);
    });

    conn.on('data', (data) => {
      if (data && typeof data === 'object' && 'kind' in data) {
        this.onPacket(data as NetPacket);
      }
    });

    conn.on('close', () => {
      this.onStatus('Opponent disconnected', true);
      this.onDisconnected();
    });

    conn.on('error', () => {
      this.onStatus('Opponent disconnected', true);
      this.onDisconnected();
    });
  }

  send(pkt: NetPacket): void {
    if (this.conn && this.conn.open) {
      this.conn.send(pkt);
    }
  }

  destroy(): void {
    if (this.conn) {
      try { this.conn.close(); } catch {}
      this.conn = null;
    }
    if (this.peer) {
      try { this.peer.destroy(); } catch {}
      this.peer = null;
    }
    this.role = null;
    this.roomCode = '';
  }
}
