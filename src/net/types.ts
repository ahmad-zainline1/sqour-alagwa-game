/* Shared contract for the online two-player mode (see docs/adr/0001). */

export type MatchMode = 'team' | 'race';
export type Role = 'host' | 'guest';

/** What each client broadcasts about its own plane (~15 times a second). */
export interface PlaneSnapshot {
  x: number;
  y: number;
  pitch: number;
  facing: 1 | -1;
  gearDown: boolean;
  onGround: boolean;
  speed: number;
  throttle: number;
  passengers: number;
  completed: number; // Objectives completed (Race: own copy; Team: shared)
  respawning: boolean;
  t: number; // sender's match clock, seconds since the countdown ended
}

export type NetMessage =
  | { type: 'hello'; nickname: string; unlockedMissionId: number }
  | { type: 'lobby'; stageId: number; mode: MatchMode } // Host → Guest
  | { type: 'ready'; ready: boolean }
  | { type: 'start'; stageId: number; mode: MatchMode } // Host → Guest; both run a 3s countdown
  | { type: 'state'; s: PlaneSnapshot }
  | { type: 'objective'; id: string } // Team: an Objective was completed
  | { type: 'boarded'; siteId: string; count: number } // Team: Survivors boarded at a Rescue Site
  | { type: 'delivered'; count: number } // Team: Survivors carried to safety
  | { type: 'crashed'; reason: string } // Team: costs one shared attempt
  | { type: 'landed' } // Team: this plane landed with all Objectives done
  | { type: 'finished'; time: number } // Race: finished all Objectives and landed
  | { type: 'eliminated' } // Race: missed the Rescue Deadline
  | { type: 'backToLobby' }
  | { type: 'leave' }
  | { type: 'roomFull' } // Host → a third player: the Room already has two players
  | { type: 'ping'; t: number }
  | { type: 'pong'; t: number };

export type ConnectionStatus = 'connecting' | 'waiting' | 'connected' | 'disconnected' | 'error';

/** A live peer-to-peer link to the other player. Created by the lobby, owned by App. */
export interface MultiplayerSession {
  readonly role: Role;
  readonly roomCode: string;
  readonly myName: string;
  getPeerName(): string;
  isConnected(): boolean;
  send(msg: NetMessage): void;
  /** Returns an unsubscribe function. */
  subscribe(handler: (msg: NetMessage) => void): () => void;
  /** Called once when the other player's connection drops. Returns an unsubscribe function. */
  onDisconnect(handler: () => void): () => void;
  close(): void;
}

/** Everything GameCanvas needs to run a two-player match. */
export interface MatchConfig {
  session: MultiplayerSession;
  stageId: number;
  mode: MatchMode;
}

/** The other player's plane as the renderer draws it (already interpolated). */
export interface RemotePlaneView {
  x: number;
  y: number;
  pitch: number;
  facing: 1 | -1;
  gearDown: boolean;
  onGround: boolean;
  propAngle: number;
  name: string;
  passengers: number;
  alpha: number; // 1 = connected; fades toward 0 after a disconnect
  respawning: boolean;
}

export type MatchResultKind = 'won' | 'lost' | 'team-won' | 'team-lost' | 'no-winner';

export interface MultiplayerHudInfo {
  mode: MatchMode;
  myName: string;
  peerName: string;
  peerConnected: boolean;
  myX: number;
  peerX: number | null;
  worldWidth: number;
  myCompleted: number;
  peerCompleted: number;
  totalObjectives: number;
  matchTime: number; // seconds since the countdown ended
  sharedAttemptsLeft: number | null; // Team only
  respawnIn: number | null; // seconds until my plane reappears, null when flying
  waitingForPartner: boolean; // Team: I landed, waiting for the other plane
}

export const TEAM_RESPAWN_DELAY = 5;
export const RACE_RESPAWN_DELAY = 10;
export const COUNTDOWN_SECONDS = 3;
export const STATE_SEND_INTERVAL_MS = 66;
export const NICKNAME_STORAGE_KEY = 'sqour_nickname';
export const PEER_ID_PREFIX = 'sqour-alagwa-';
