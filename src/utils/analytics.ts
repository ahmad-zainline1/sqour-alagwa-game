/*
 * Anonymous statistics (docs/adr/0003). Events are queued in localStorage and sent in batches;
 * nothing in the game waits on them. With no API configured, or when the Player opts out,
 * nothing is queued or sent.
 */
import type {
  AnalyticsEvent,
  AnalyticsEventName,
  DeviceKind,
  EventBatch,
  EventProps,
} from '../net/apiTypes';
import { beaconEvents, isApiConfigured, postEvents } from '../net/api';

const PLAYER_ID_KEY = 'sqour_player_id';
const OPTOUT_KEY = 'sqour_stats_optout';
const QUEUE_KEY = 'sqour_event_queue';
const QUEUE_CAP = 500;
const BATCH_SIZE = 100;
const FLUSH_INTERVAL_MS = 30_000;
const MAX_ERRORS_PER_SESSION = 10;

export const APP_VERSION: string =
  typeof __APP_VERSION__ === 'string' && __APP_VERSION__ ? __APP_VERSION__ : 'dev';

function randomId(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
  } catch {
    // Fall through
  }
  const hex = Array.from({ length: 32 }, () => Math.floor(Math.random() * 16).toString(16)).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

function readLs(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeLs(key: string, value: string | null): void {
  try {
    if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, value);
  } catch {
    // Storage full or blocked
  }
}

/** This device's random Player id (created on first use). */
export function getPlayerId(): string {
  let id = readLs(PLAYER_ID_KEY);
  if (!id) {
    id = randomId();
    writeLs(PLAYER_ID_KEY, id);
  }
  return id;
}

export const SESSION_ID = randomId();

export function getDeviceKind(): DeviceKind {
  try {
    const coarse = window.matchMedia?.('(pointer: coarse)').matches ?? false;
    const short = Math.min(window.innerWidth, window.innerHeight);
    if (coarse && short < 600) return 'phone';
    if (coarse) return 'tablet';
    return 'desktop';
  } catch {
    return 'desktop';
  }
}

export function isStatsOptedOut(): boolean {
  return readLs(OPTOUT_KEY) === '1';
}

/** True when statistics are actually being collected (API configured and not opted out). */
export function isTrackingEnabled(): boolean {
  return isApiConfigured() && !isStatsOptedOut();
}

function readQueue(): AnalyticsEvent[] {
  const raw = readLs(QUEUE_KEY);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as AnalyticsEvent[]) : [];
  } catch {
    return [];
  }
}

function writeQueue(queue: AnalyticsEvent[]): void {
  writeLs(QUEUE_KEY, queue.length > 0 ? JSON.stringify(queue.slice(-QUEUE_CAP)) : null);
}

/** Turns statistics on or off right away. Turning them off throws away anything not yet sent. */
export function setStatsOptOut(optOut: boolean): void {
  writeLs(OPTOUT_KEY, optOut ? '1' : null);
  if (optOut) writeQueue([]);
}

export function track(name: AnalyticsEventName, stageId?: number, props?: EventProps): void {
  if (!isTrackingEnabled()) return;
  const event: AnalyticsEvent = { name, ts: Date.now(), sessionId: SESSION_ID };
  if (stageId !== undefined) event.stageId = stageId;
  if (props && Object.keys(props).length > 0) event.props = props;
  const queue = readQueue();
  queue.push(event);
  writeQueue(queue);
}

function makeBatch(events: AnalyticsEvent[]): EventBatch {
  return { playerId: getPlayerId(), device: getDeviceKind(), appVersion: APP_VERSION, events };
}

let flushing = false;

/** Sends queued events in batches. Events stay queued if the API can't be reached. */
export async function flushEvents(): Promise<void> {
  if (flushing || !isTrackingEnabled()) return;
  flushing = true;
  try {
    for (let guard = 0; guard < 10; guard++) {
      const queue = readQueue();
      if (queue.length === 0) return;
      const batch = queue.slice(0, BATCH_SIZE);
      const res = await postEvents(makeBatch(batch));
      // A 4xx other than rate limiting means this batch will never be accepted; drop it
      const drop = res.ok || (res.status >= 400 && res.status < 500 && res.status !== 429);
      if (!drop) return;
      writeQueue(readQueue().filter((e) => !batch.some((b) => sameEvent(b, e))));
    }
  } finally {
    flushing = false;
  }
}

function sameEvent(a: AnalyticsEvent, b: AnalyticsEvent): boolean {
  return a.ts === b.ts && a.name === b.name && a.sessionId === b.sessionId && a.stageId === b.stageId;
}

/** Hands the queue to sendBeacon while the page is hidden; keeps it if the browser refuses. */
function beaconFlush(): void {
  if (!isTrackingEnabled()) return;
  const queue = readQueue();
  if (queue.length === 0) return;
  const batch = queue.slice(0, BATCH_SIZE);
  if (beaconEvents(makeBatch(batch))) writeQueue(queue.slice(batch.length));
}

/* ───────────── Session and error tracking ───────────── */

let visibleSince: number | null = null;
let visibleMs = 0;
let sessionEndSent = false;
const errorsSeen = new Set<string>();

function visibleSeconds(): number {
  const extra = visibleSince !== null ? Date.now() - visibleSince : 0;
  return Math.round((visibleMs + extra) / 1000);
}

function trackClientError(message: string, source: string): void {
  if (errorsSeen.size >= MAX_ERRORS_PER_SESSION) return;
  const msg = message.slice(0, 300);
  if (errorsSeen.has(msg)) return;
  errorsSeen.add(msg);
  track('client_error', undefined, { message: msg, source });
}

let started = false;

/** Starts the Session: session_start, the batch timer, visibility and error hooks. Call once. */
export function startAnalytics(): void {
  if (started || !isApiConfigured()) return;
  started = true;
  getPlayerId();
  visibleSince = document.visibilityState === 'visible' ? Date.now() : null;
  track('session_start');
  void flushEvents();

  window.setInterval(() => void flushEvents(), FLUSH_INTERVAL_MS);

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      if (visibleSince !== null) {
        visibleMs += Date.now() - visibleSince;
        visibleSince = null;
      }
      beaconFlush();
    } else {
      visibleSince = Date.now();
      void flushEvents();
    }
  });

  window.addEventListener('pagehide', () => {
    if (!sessionEndSent) {
      sessionEndSent = true;
      track('session_end', undefined, { durationSec: visibleSeconds() });
    }
    beaconFlush();
  });

  window.addEventListener('error', (e) => {
    trackClientError(String(e.message || 'error'), 'error');
  });
  window.addEventListener('unhandledrejection', (e) => {
    const reason = (e as PromiseRejectionEvent).reason;
    const msg = reason instanceof Error ? reason.message : String(reason ?? 'rejection');
    trackClientError(msg, 'unhandledrejection');
  });
}
