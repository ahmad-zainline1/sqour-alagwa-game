/*
 * The contract between the game (browser) and the stats/admin API (Cloudflare Worker in worker/).
 * Both sides import these types. See docs/adr/0003 and CONTEXT.md (Player, Session, Feedback,
 * Admin, Registered Pilot, Pilot Name, Pilot Code, Coin Gift, Registration Reward).
 *
 * All bodies are JSON. Errors are { error: ApiErrorCode, message?: string } with a 4xx/5xx status.
 * Every endpoint is under /v1. Player ids are random UUIDs made in the browser, one per device.
 */

export type ApiErrorCode =
  | 'bad_request'
  | 'unauthorized'
  | 'forbidden'
  | 'not_found'
  | 'rate_limited'
  | 'name_taken'
  | 'name_invalid'
  | 'already_registered'
  | 'server_error';

export interface ApiError {
  error: ApiErrorCode;
  message?: string;
}

export type DeviceKind = 'phone' | 'tablet' | 'desktop';

/* ───────────── Push 1: statistics and Feedback ───────────── */

export type AnalyticsEventName =
  | 'session_start'
  | 'session_end' // props.durationSec
  | 'stage_start' // stageId, props.fromCheckpoint
  | 'stage_win' // stageId, props.stars, props.score, props.attemptsUsed, props.timeSec
  | 'stage_fail' // stageId, props.failKind ('crash'|'deadline'|'predator'), props.attemptsLeft
  | 'stage_quit' // stageId, props.timeSec
  | 'region_open' // props.regionId
  | 'coins_earned' // stageId, props.amount, props.pickups
  | 'upgrade_bought' // props.upgrade, props.level, props.price
  | 'room_created' // props.mode
  | 'room_joined' // props.mode
  | 'room_failed' // props.reason
  | 'feedback_prompt_shown' // stageId
  | 'client_error'; // props.message (<= 300 chars), props.source

export type EventProps = Record<string, string | number | boolean>;

export interface AnalyticsEvent {
  name: AnalyticsEventName;
  ts: number; // client time, ms since epoch
  sessionId: string;
  stageId?: number;
  props?: EventProps;
}

/** POST /v1/events -> 204. At most 100 events and 64 KB per batch. */
export interface EventBatch {
  playerId: string;
  device: DeviceKind;
  appVersion: string;
  events: AnalyticsEvent[];
}

export type FeedbackSource = 'menu' | 'after_win';

/** POST /v1/feedback -> 201 FeedbackCreated. Sent even when statistics are opted out (it's a deliberate act). */
export interface FeedbackInput {
  playerId: string;
  rating: 1 | 2 | 3 | 4 | 5;
  comment?: string; // trimmed, <= 500 chars
  stageId?: number;
  source: FeedbackSource;
  device: DeviceKind;
  appVersion: string;
}

export interface FeedbackCreated {
  id: number;
}

/* ───────────── Push 2: Admin Dashboard ───────────── */
/* Admin requests send `Authorization: Bearer <GitHub token>`. The Worker asks GitHub's
 * GET /user who owns it and allows only logins in its ADMIN_GITHUB_LOGINS setting. */

/** GET /v1/admin/me -> 200 AdminMe, 401 for a bad token, 403 for a login not on the list. */
export interface AdminMe {
  login: string;
  avatarUrl: string;
}

export type StatsRange = 'today' | '7d' | '30d' | 'all';

export interface DailyPoint {
  day: string; // YYYY-MM-DD (UTC)
  players: number; // unique Players active that day
  newPlayers: number;
  sessions: number;
}

export interface StageStat {
  stageId: number;
  starts: number;
  wins: number;
  fails: number;
  failsByKind: { crash: number; deadline: number; predator: number };
  quits: number;
  avgAttemptsToWin: number | null;
}

/** GET /v1/admin/stats?range=7d -> 200 StatsResponse */
export interface StatsResponse {
  range: StatsRange;
  totals: {
    players: number;
    newPlayers: number;
    returningPlayers: number;
    sessions: number;
    avgSessionSec: number | null;
    devices: Record<DeviceKind, number>;
    feedbackCount: number;
    avgRating: number | null;
    registeredPilots: number;
  };
  daily: DailyPoint[];
  stages: StageStat[];
  regionsReached: { regionId: number; players: number }[];
  economy: { coinsEarned: number; upgradesBought: Record<string, number> };
  twoPlayer: { roomsCreated: number; roomsJoined: number; roomsFailed: number };
  errors: { message: string; count: number; lastSeen: string }[]; // top 20
}

export interface FeedbackItem {
  id: number;
  rating: number;
  comment: string | null;
  stageId: number | null;
  source: FeedbackSource;
  device: DeviceKind;
  pilotName: string | null; // when the Player is a Registered Pilot
  createdAt: string; // ISO
  handledAt: string | null;
}

/** GET /v1/admin/feedback?status=open|handled|all&stageId=&minRating=&maxRating=&cursor= */
export interface FeedbackPage {
  items: FeedbackItem[];
  nextCursor: string | null;
}

/** PATCH /v1/admin/feedback/:id  body { handled: boolean } -> 200 FeedbackItem */
export interface FeedbackUpdate {
  handled: boolean;
}

/* ───────────── Push 3: Registered Pilots and Coin Gifts ───────────── */

/** POST /v1/pilots/register -> 201 PilotRegistered (rate-limited per network per day) */
export interface PilotRegisterInput {
  playerId: string;
  pilotName: string; // 2-16 chars: Arabic/Latin letters, digits, spaces; unique ignoring case
}

export interface PilotRegistered {
  pilotName: string;
  pilotCode: string; // e.g. FALCON-7K2Q
}

/** POST /v1/pilots/restore { pilotCode, playerId } -> 200 PilotRegistered. Moves the Pilot to this device's playerId. */
export interface PilotRestoreInput {
  pilotCode: string;
  playerId: string;
}

export interface CoinGift {
  id: string;
  amount: number;
  message: string;
  kind: 'registration' | 'admin';
  createdAt: string;
}

/** GET /v1/gifts?playerId= -> 200 { gifts: CoinGift[] } (only gifts not yet received) */
export interface GiftsResponse {
  gifts: CoinGift[];
}

/** POST /v1/gifts/ack { playerId, giftIds } -> 204. Idempotent. */
export interface GiftAck {
  playerId: string;
  giftIds: string[];
}

export interface PilotSummary {
  pilotName: string;
  registeredAt: string;
  lastSeen: string | null;
  giftsReceived: number;
  coinsGifted: number;
  hidden: boolean;
}

/** GET /v1/admin/pilots?q=&cursor= -> 200 { items: PilotSummary[]; nextCursor } */
export interface PilotPage {
  items: PilotSummary[];
  nextCursor: string | null;
}

/** POST /v1/admin/gifts { pilotName, amount (1-1000), message (<= 140) } -> 201 CoinGift */
export interface AdminGiftInput {
  pilotName: string;
  amount: number;
  message: string;
}

export const REGISTRATION_REWARD_COINS = 120;
