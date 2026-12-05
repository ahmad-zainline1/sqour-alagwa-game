/*
 * Thin client for the stats/admin API (docs/adr/0003, contract in ./apiTypes).
 * When VITE_API_URL is unset or empty, the API is "not configured": every call is a no-op
 * and the game behaves exactly as it did before there was an API.
 */
import type {
  CoinGift,
  EventBatch,
  FeedbackCreated,
  FeedbackInput,
  GiftAck,
  GiftsResponse,
  PilotRegisterInput,
  PilotRegistered,
  PilotRestoreInput,
} from './apiTypes';

const RAW_BASE = (import.meta.env.VITE_API_URL as string | undefined) ?? '';
const API_BASE = RAW_BASE.trim().replace(/\/+$/, '');
const TIMEOUT_MS = 8000;

/** True when the game was built with an API address. */
export function isApiConfigured(): boolean {
  return API_BASE.length > 0;
}

export function apiUrl(path: string): string {
  return `${API_BASE}${path}`;
}

export type ApiResult<T> =
  | { ok: true; data: T }
  | { ok: false; status: number; error: string };

async function request<T>(method: string, path: string, body?: unknown): Promise<ApiResult<T>> {
  if (!isApiConfigured()) return { ok: false, status: 0, error: 'not_configured' };
  const ctrl = new AbortController();
  const timer = window.setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(apiUrl(path), {
      method,
      headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: ctrl.signal,
    });
    if (!res.ok) {
      let code = 'server_error';
      try {
        const j = (await res.json()) as { error?: string };
        if (j?.error) code = j.error;
      } catch {
        // Not JSON
      }
      return { ok: false, status: res.status, error: code };
    }
    if (res.status === 204) return { ok: true, data: undefined as T };
    const text = await res.text();
    return { ok: true, data: (text ? JSON.parse(text) : undefined) as T };
  } catch {
    return { ok: false, status: 0, error: 'network' };
  } finally {
    window.clearTimeout(timer);
  }
}

/* ───────────── Push 1: statistics and Feedback ───────────── */

export function postEvents(batch: EventBatch): Promise<ApiResult<void>> {
  return request<void>('POST', '/v1/events', batch);
}

/** Fire-and-forget delivery while the page is being hidden. Returns false if it couldn't be queued. */
export function beaconEvents(batch: EventBatch): boolean {
  if (!isApiConfigured() || typeof navigator.sendBeacon !== 'function') return false;
  try {
    // text/plain keeps it a "simple" request (no CORS preflight); the Worker parses the JSON body
    const blob = new Blob([JSON.stringify(batch)], { type: 'text/plain;charset=UTF-8' });
    return navigator.sendBeacon(apiUrl('/v1/events'), blob);
  } catch {
    return false;
  }
}

export function postFeedback(input: FeedbackInput): Promise<ApiResult<FeedbackCreated>> {
  return request<FeedbackCreated>('POST', '/v1/feedback', input);
}

/* ───────────── Push 3: Registered Pilots and Coin Gifts (stubs used later) ───────────── */

export async function getGifts(playerId: string): Promise<ApiResult<CoinGift[]>> {
  const r = await request<GiftsResponse>('GET', `/v1/gifts?playerId=${encodeURIComponent(playerId)}`);
  return r.ok ? { ok: true, data: r.data?.gifts ?? [] } : r;
}

export function ackGifts(ack: GiftAck): Promise<ApiResult<void>> {
  return request<void>('POST', '/v1/gifts/ack', ack);
}

export function registerPilot(input: PilotRegisterInput): Promise<ApiResult<PilotRegistered>> {
  return request<PilotRegistered>('POST', '/v1/pilots/register', input);
}

export function restorePilot(input: PilotRestoreInput): Promise<ApiResult<PilotRegistered>> {
  return request<PilotRegistered>('POST', '/v1/pilots/restore', input);
}
