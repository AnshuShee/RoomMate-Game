export interface RoomSignalingAdapter {
  createRoom(): string;
  joinRoom(code: string): { ok: boolean; message: string };
}

export class LobbyStub implements RoomSignalingAdapter {
  createRoom(): string {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let code = '';
    for (let i = 0; i < 4; i++) {
      code += chars[Math.floor(Math.random() * chars.length)];
    }
    return code;
  }

  joinRoom(code: string): { ok: boolean; message: string } {
    const clean = code.trim().toUpperCase();
    if (!/^[A-Z0-9]{4}$/.test(clean)) {
      return { ok: false, message: 'Enter a valid 4-character room code.' };
    }
    return {
      ok: true,
      message: `Room ${clean} signaling stub ready — connect a PeerJS / WebRTC server to sync frames.`,
    };
  }
}
