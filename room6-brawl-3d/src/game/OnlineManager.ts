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
  | {
      kind: 'SELECT_SYNC';
      pickIdx: number;
      ready: boolean;
      arenaId?: 'hell' | 'geonosis';
      lighting?: 'daylight' | 'night';
    }
  | { kind: 'INPUT'; input: RemoteInputPacket }
  | { kind: 'PING'; ts: number }
  | { kind: 'PONG'; ts: number }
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
      event: 'HIT' | 'SHAKTI' | 'SUPER_START' | 'KO' | 'ROUND_START' | 'REMATCH' | 'REMATCH_REQ';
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
    { urls: 'stun:stun2.l.google.com:19302' },
  ],
};

const CONNECT_TIMEOUT_MS = 10000;
const PING_INTERVAL_MS = 2000;

export class OnlineManager {
  private peer: Peer | null = null;
  private conn: DataConnection | null = null;
  private connectTimer: number | null = null;
  private pingTimer: number | null = null;
  private hostRetries = 0;

  public role: 'host' | 'guest' | null = null;
  public roomCode = '';
  public lastJoinCode = '';
  public pingMs = 0;

  public onStatus: (msg: string, isError?: boolean) => void = () => {};
  public onConnected: (role: 'host' | 'guest') => void = () => {};
  public onDisconnected: () => void = () => {};
  public onPacket: (pkt: NetPacket) => void = () => {};
  public onPing: (ms: number) => void = () => {};
  public onCodeChanged: (code: string) => void = () => {};

  constructor() {
    window.addEventListener('beforeunload', () => this.destroy());
  }

  get isConnected(): boolean {
    return Boolean(this.conn && this.conn.open);
  }

  generateCode(): string {
    // Easy-to-read 4-char uppercase code (excludes confusing O/0, I/1)
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let code = '';
    for (let i = 0; i < 4; i++) {
      code += chars[Math.floor(Math.random() * chars.length)];
    }
    return code;
  }

  getInviteUrl(code = this.roomCode): string {
    return `${window.location.origin}${window.location.pathname}?room=${encodeURIComponent(code)}`;
  }

  getWhatsAppUrl(code = this.roomCode): string {
    const link = this.getInviteUrl(code);
    const text = `Join my Room 6 Brawl 1v1 match! Room Code: ${code} — ${link}`;
    return `https://wa.me/?text=${encodeURIComponent(text)}`;
  }

  createRoom(): string {
    this.destroy();
    this.role = 'host';
    this.hostRetries = 0;
    return this.openHostPeer();
  }

  private openHostPeer(): string {
    this.roomCode = this.generateCode();
    this.onCodeChanged(this.roomCode);
    const peerId = `room6brawl-${this.roomCode}`;
    this.onStatus('Creating room...');

    const peer = new Peer(peerId, { config: STUN_CONFIG });
    this.peer = peer;

    peer.on('open', () => {
      this.onStatus('Waiting for opponent...');
    });

    peer.on('connection', (incoming) => {
      if (this.conn && this.conn.open) {
        incoming.close();
        return;
      }
      this.bindConnection(incoming, 'host');
    });

    peer.on('error', (err) => {
      if (err.type === 'unavailable-id' && this.hostRetries < 5) {
        this.hostRetries++;
        try { peer.destroy(); } catch {}
        this.openHostPeer();
        return;
      }
      const msg =
        err.type === 'network'
          ? 'Network error — check internet connection'
          : `Connection error: ${err.type || 'network'}`;
      this.onStatus(msg, true);
    });

    return this.roomCode;
  }

  joinRoom(rawCode: string): void {
    const code = rawCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (!/^[A-Z0-9]{4}$/.test(code)) {
      this.onStatus('Enter a valid 4-character room code.', true);
      return;
    }
    this.destroy();
    this.role = 'guest';
    this.roomCode = code;
    this.lastJoinCode = code;
    this.onStatus('Connecting...');

    const peer = new Peer({ config: STUN_CONFIG });
    this.peer = peer;

    this.connectTimer = window.setTimeout(() => {
      if (!this.isConnected) {
        this.onStatus('Connection timed out — tap Retry', true);
        this.destroyPeerOnly();
      }
    }, CONNECT_TIMEOUT_MS);

    peer.on('open', () => {
      const conn = peer.connect(`room6brawl-${code}`, { reliable: false });
      this.bindConnection(conn, 'guest');
    });

    peer.on('error', (err) => {
      this.clearConnectTimer();
      const msg =
        err.type === 'peer-unavailable'
          ? 'Room not found'
          : err.type === 'network'
          ? 'Host left / Network unavailable'
          : `Connection failed (${err.type || 'network'})`;
      this.onStatus(msg, true);
    });
  }

  private bindConnection(conn: DataConnection, role: 'host' | 'guest'): void {
    this.conn = conn;

    conn.on('open', () => {
      this.clearConnectTimer();
      this.startPingLoop();
      this.onStatus('Connected!');
      this.onConnected(role);
    });

    conn.on('data', (data) => {
      if (!data || typeof data !== 'object' || !('kind' in data)) return;
      const pkt = data as NetPacket;
      if (pkt.kind === 'PING') {
        this.send({ kind: 'PONG', ts: pkt.ts });
        return;
      }
      if (pkt.kind === 'PONG') {
        this.pingMs = Math.max(1, Math.round(performance.now() - pkt.ts));
        this.onPing(this.pingMs);
        return;
      }
      this.onPacket(pkt);
    });

    conn.on('close', () => {
      this.stopPingLoop();
      this.clearConnectTimer();
      this.onStatus('Host left / Opponent disconnected', true);
      this.onDisconnected();
    });

    conn.on('error', () => {
      this.stopPingLoop();
      this.clearConnectTimer();
      this.onStatus('Opponent disconnected', true);
      this.onDisconnected();
    });
  }

  private startPingLoop(): void {
    this.stopPingLoop();
    this.pingTimer = window.setInterval(() => {
      if (this.isConnected) {
        this.send({ kind: 'PING', ts: performance.now() });
      }
    }, PING_INTERVAL_MS);
  }

  private stopPingLoop(): void {
    if (this.pingTimer !== null) {
      window.clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  private clearConnectTimer(): void {
    if (this.connectTimer !== null) {
      window.clearTimeout(this.connectTimer);
      this.connectTimer = null;
    }
  }

  private destroyPeerOnly(): void {
    this.stopPingLoop();
    this.clearConnectTimer();
    if (this.conn) {
      try { this.conn.close(); } catch {}
      this.conn = null;
    }
    if (this.peer) {
      try { this.peer.destroy(); } catch {}
      this.peer = null;
    }
  }

  send(pkt: NetPacket): void {
    if (this.conn && this.conn.open) {
      this.conn.send(pkt);
    }
  }

  destroy(): void {
    this.destroyPeerOnly();
    this.role = null;
    this.roomCode = '';
    this.pingMs = 0;
  }
}
