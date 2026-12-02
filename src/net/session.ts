import type { DataConnection, Peer as PeerInstance } from 'peerjs';
import { MultiplayerSession, NetMessage, PEER_ID_PREFIX, Role } from './types';

/* Peer-to-peer session over PeerJS (WebRTC). PeerJS is loaded on demand so the
 * single-player bundle stays light. See docs/adr/0001. */

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const CODE_LENGTH = 6;
const PING_INTERVAL_MS = 2000;
const SILENCE_TIMEOUT_MS = 7000;
const JOIN_TIMEOUT_MS = 15000;
const DEFAULT_PEER_NAME = 'اللاعب الآخر';

export const ROOM_NOT_FOUND_ERROR = 'لم يتم العثور على الغرفة — تأكد من الرمز';
export const NETWORK_ERROR =
  'تعذّر الاتصال بخادم الربط. تحقق من اتصالك بالإنترنت ثم حاول مجدداً.';
export const CONNECT_FAILED_ERROR =
  'تعذّر الاتصال المباشر بجهاز صديقك. بعض الشبكات (مثل بعض شبكات الجوال) تمنع هذا النوع من الاتصال — جرّبا شبكة Wi-Fi أخرى.';
export const BROWSER_UNSUPPORTED_ERROR = 'المتصفح لا يدعم اللعب عبر الإنترنت. جرّب متصفحاً حديثاً.';

export function generateRoomCode(): string {
  let code = '';
  const values = new Uint32Array(CODE_LENGTH);
  crypto.getRandomValues(values);
  for (let i = 0; i < CODE_LENGTH; i++) code += CODE_ALPHABET[values[i] % CODE_ALPHABET.length];
  return code;
}

/** Uppercases and strips characters that can't be in a Room Code. */
export function normalizeRoomCode(raw: string): string {
  return raw
    .toUpperCase()
    .split('')
    .filter((ch) => CODE_ALPHABET.includes(ch))
    .join('')
    .slice(0, CODE_LENGTH);
}

export function isValidRoomCode(code: string): boolean {
  return code.length === CODE_LENGTH && normalizeRoomCode(code) === code;
}

export function buildInviteLink(code: string): string {
  return `${window.location.origin}${window.location.pathname}?room=${code}`;
}

function friendlyError(type: string | undefined): string {
  switch (type) {
    case 'peer-unavailable':
      return ROOM_NOT_FOUND_ERROR;
    case 'browser-incompatible':
      return BROWSER_UNSUPPORTED_ERROR;
    case 'webrtc':
    case 'negotiation-failed':
    case 'connection-closed':
      return CONNECT_FAILED_ERROR;
    default:
      return NETWORK_ERROR;
  }
}

async function loadPeer(): Promise<typeof import('peerjs').Peer> {
  const mod = await import('peerjs');
  return mod.Peer ?? mod.default;
}

export class PeerSession implements MultiplayerSession {
  private roomFull = false;

  /** True when the Host turned this player away because the Room already had two players. */
  wasRoomFull(): boolean {
    return this.roomFull;
  }

  readonly role: Role;
  readonly roomCode: string;
  readonly myName: string;
  private readonly unlockedMissionId: number;
  private peer: PeerInstance;
  private conn: DataConnection | null = null;
  private peerName = DEFAULT_PEER_NAME;
  private peerUnlocked = 1;
  private connected = false;
  private closed = false;
  private disconnectFired = false;
  private gotHello = false;
  private lastMessageAt = 0;
  private pingTimer: number | null = null;
  private handlers = new Set<(msg: NetMessage) => void>();
  private disconnectHandlers = new Set<() => void>();
  private joinHandlers = new Set<() => void>();

  constructor(role: Role, roomCode: string, myName: string, unlockedMissionId: number, peer: PeerInstance) {
    this.role = role;
    this.roomCode = roomCode;
    this.myName = myName;
    this.unlockedMissionId = unlockedMissionId;
    this.peer = peer;
  }

  getPeerName(): string {
    return this.peerName;
  }

  /** The other player's highest unlocked Stage (from their hello). */
  getPeerUnlockedMissionId(): number {
    return this.peerUnlocked;
  }

  isConnected(): boolean {
    return this.connected;
  }

  /** True once any peer has attached, even if it has since left. */
  hasHadPeer(): boolean {
    return this.conn !== null;
  }

  send(msg: NetMessage): void {
    if (!this.conn || !this.connected) return;
    try {
      this.conn.send(msg);
    } catch {
      // Channel already closing; the disconnect handler will report it
    }
  }

  subscribe(handler: (msg: NetMessage) => void): () => void {
    this.handlers.add(handler);
    return () => this.handlers.delete(handler);
  }

  onDisconnect(handler: () => void): () => void {
    this.disconnectHandlers.add(handler);
    return () => this.disconnectHandlers.delete(handler);
  }

  /** Host only: called when the Guest's connection opens. */
  onPeerJoin(handler: () => void): () => void {
    this.joinHandlers.add(handler);
    if (this.connected) handler();
    return () => this.joinHandlers.delete(handler);
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    if (this.connected) {
      try {
        this.conn?.send({ type: 'leave' } satisfies NetMessage);
      } catch {
        // ignore
      }
    }
    this.stopHeartbeat();
    this.connected = false;
    // Give the leave message a moment to flush before tearing down
    const conn = this.conn;
    const peer = this.peer;
    window.setTimeout(() => {
      try {
        conn?.close();
      } catch {
        // ignore
      }
      try {
        peer.destroy();
      } catch {
        // ignore
      }
    }, 150);
  }

  /**
   * Wires a DataConnection into this session. Listeners go on immediately so
   * nothing the other side sends right after its own 'open' is lost.
   */
  attach(conn: DataConnection, onOpen?: () => void): void {
    this.conn = conn;
    conn.on('data', (data) => this.handleData(data));
    conn.on('close', () => {
      if (this.connected) this.fireDisconnect();
    });
    conn.on('error', () => {
      if (this.connected) this.fireDisconnect();
    });
    const opened = () => {
      if (this.connected || this.closed) return;
      this.connected = true;
      this.lastMessageAt = performance.now();
      this.sendHello();
      this.startHeartbeat();
      onOpen?.();
      for (const h of this.joinHandlers) h();
    };
    if (conn.open) opened();
    else conn.on('open', opened);
  }

  private sendHello(): void {
    this.send({ type: 'hello', nickname: this.myName, unlockedMissionId: this.unlockedMissionId });
  }

  private handleData(data: unknown): void {
    if (!data || typeof data !== 'object' || typeof (data as { type?: unknown }).type !== 'string') {
      return;
    }
    const msg = data as NetMessage;
    this.lastMessageAt = performance.now();
    switch (msg.type) {
      case 'hello':
        this.peerName = msg.nickname.trim().slice(0, 20) || DEFAULT_PEER_NAME;
        this.peerUnlocked = Math.max(1, Math.floor(msg.unlockedMissionId) || 1);
        if (!this.gotHello) {
          // Answer the first hello once, in case ours was sent before they listened
          this.gotHello = true;
          this.sendHello();
        }
        break;
      case 'ping':
        this.send({ type: 'pong', t: msg.t });
        return;
      case 'pong':
        return;
      case 'leave':
        this.fireDisconnect();
        return;
      case 'roomFull':
        this.roomFull = true;
        this.fireDisconnect();
        return;
    }
    for (const h of [...this.handlers]) h(msg);
  }

  private startHeartbeat(): void {
    this.stopHeartbeat();
    this.pingTimer = window.setInterval(() => {
      if (!this.connected) return;
      if (performance.now() - this.lastMessageAt > SILENCE_TIMEOUT_MS) {
        this.fireDisconnect();
        return;
      }
      this.send({ type: 'ping', t: Date.now() });
    }, PING_INTERVAL_MS);
  }

  private stopHeartbeat(): void {
    if (this.pingTimer !== null) {
      window.clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  fireDisconnect(): void {
    this.connected = false;
    this.stopHeartbeat();
    if (this.disconnectFired) return;
    this.disconnectFired = true;
    for (const h of [...this.disconnectHandlers]) h();
  }
}

/**
 * Opens a Room on the public PeerJS broker. Resolves once the broker accepts
 * the Room Code; the Guest connects later (see PeerSession.onPeerJoin).
 */
export async function createHostRoom(
  nickname: string,
  unlockedMissionId: number
): Promise<{ code: string; session: PeerSession }> {
  if (typeof RTCPeerConnection === 'undefined') throw new Error(BROWSER_UNSUPPORTED_ERROR);
  const Peer = await loadPeer();
  let lastError = NETWORK_ERROR;
  for (let attempt = 0; attempt < 3; attempt++) {
    const code = generateRoomCode();
    try {
      const session = await new Promise<PeerSession>((resolve, reject) => {
        const peer = new Peer(PEER_ID_PREFIX + code, { debug: 0 });
        const session = new PeerSession('host', code, nickname, unlockedMissionId, peer);
        let opened = false;
        peer.on('open', () => {
          opened = true;
          resolve(session);
        });
        peer.on('connection', (conn) => {
          if (session.hasHadPeer()) {
            // Only one Guest per Room
            conn.on('open', () => {
              try {
                conn.send({ type: 'roomFull' } satisfies NetMessage);
              } catch {
                // ignore
              }
              window.setTimeout(() => conn.close(), 200);
            });
            return;
          }
          session.attach(conn);
        });
        peer.on('error', (err) => {
          if (!opened) {
            peer.destroy();
            reject(Object.assign(new Error(friendlyError(err.type)), { peerType: err.type }));
          } else if (err.type === 'network' || err.type === 'server-error') {
            // Broker dropped; an established P2P link keeps working, so only
            // report it while still waiting for a Guest.
            if (!session.isConnected()) session.fireDisconnect();
          }
        });
      });
      return { code, session };
    } catch (e) {
      const err = e as Error & { peerType?: string };
      lastError = err.message;
      if (err.peerType !== 'unavailable-id') break;
    }
  }
  throw new Error(lastError);
}

/** Joins the Room with this code. Resolves once the data channel is open. */
export async function joinRoom(
  rawCode: string,
  nickname: string,
  unlockedMissionId: number
): Promise<PeerSession> {
  if (typeof RTCPeerConnection === 'undefined') throw new Error(BROWSER_UNSUPPORTED_ERROR);
  const code = normalizeRoomCode(rawCode);
  if (!isValidRoomCode(code)) throw new Error(ROOM_NOT_FOUND_ERROR);
  const Peer = await loadPeer();
  return new Promise<PeerSession>((resolve, reject) => {
    const peer = new Peer({ debug: 0 });
    const session = new PeerSession('guest', code, nickname, unlockedMissionId, peer);
    let settled = false;
    const fail = (message: string) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      try {
        peer.destroy();
      } catch {
        // ignore
      }
      reject(new Error(message));
    };
    const timer = window.setTimeout(() => fail(CONNECT_FAILED_ERROR), JOIN_TIMEOUT_MS);

    peer.on('open', () => {
      const conn = peer.connect(PEER_ID_PREFIX + code, { reliable: true });
      conn.on('error', () => fail(CONNECT_FAILED_ERROR));
      session.attach(conn, () => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        resolve(session);
      });
    });
    peer.on('error', (err) => {
      if (!settled) {
        fail(friendlyError(err.type));
      } else if (err.type === 'peer-unavailable') {
        session.fireDisconnect();
      }
    });
  });
}
