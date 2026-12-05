/*
 * Admin API calls (docs/adr/0003). The Admin's GitHub token lives in sessionStorage only:
 * never in a URL, never in localStorage, never logged. The Worker checks it with GitHub.
 */
import type {
  AdminGiftInput,
  AdminMe,
  CoinGift,
  FeedbackItem,
  FeedbackPage,
  FeedbackUpdate,
  PilotPage,
  StatsRange,
  StatsResponse,
} from '../net/apiTypes';
import { apiUrl, isApiConfigured } from '../net/api';

const TOKEN_KEY = 'sqour_admin_token';
const TIMEOUT_MS = 15000;

export function getAdminToken(): string | null {
  try {
    return window.sessionStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setAdminToken(token: string): void {
  try {
    window.sessionStorage.setItem(TOKEN_KEY, token);
  } catch {
    // Private mode without storage: the token lives only in memory for this page
  }
}

export function clearAdminToken(): void {
  try {
    window.sessionStorage.removeItem(TOKEN_KEY);
  } catch {
    // Nothing stored
  }
}

export { isApiConfigured };

export type AdminResult<T> =
  | { ok: true; data: T }
  | { ok: false; status: number; error: string };

/** Called whenever the Worker answers 401 mid-session, so the app can return to sign-in. */
let onUnauthorized: (() => void) | null = null;
export function setUnauthorizedHandler(fn: (() => void) | null): void {
  onUnauthorized = fn;
}

async function adminRequest<T>(
  method: string,
  path: string,
  body?: unknown,
  token: string | null = getAdminToken()
): Promise<AdminResult<T>> {
  if (!isApiConfigured()) return { ok: false, status: 0, error: 'not_configured' };
  if (!token) return { ok: false, status: 401, error: 'unauthorized' };
  const ctrl = new AbortController();
  const timer = window.setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const headers: Record<string, string> = { Authorization: `Bearer ${token}` };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const res = await fetch(apiUrl(path), {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: ctrl.signal,
      cache: 'no-store',
    });
    if (!res.ok) {
      let code = 'server_error';
      try {
        const j = (await res.json()) as { error?: string };
        if (j?.error) code = j.error;
      } catch {
        // Not JSON
      }
      if (res.status === 401 && onUnauthorized) onUnauthorized();
      return { ok: false, status: res.status, error: code };
    }
    const text = await res.text();
    return { ok: true, data: (text ? JSON.parse(text) : undefined) as T };
  } catch {
    return { ok: false, status: 0, error: 'network' };
  } finally {
    window.clearTimeout(timer);
  }
}

/** Checks a token before storing it (no 401 redirect: the sign-in screen shows the error). */
export async function checkToken(token: string): Promise<AdminResult<AdminMe>> {
  const saved = onUnauthorized;
  onUnauthorized = null;
  try {
    return await adminRequest<AdminMe>('GET', '/v1/admin/me', undefined, token);
  } finally {
    onUnauthorized = saved;
  }
}

export function getMe(): Promise<AdminResult<AdminMe>> {
  return adminRequest<AdminMe>('GET', '/v1/admin/me');
}

export function getStats(range: StatsRange): Promise<AdminResult<StatsResponse>> {
  return adminRequest<StatsResponse>('GET', `/v1/admin/stats?range=${range}`);
}

export interface FeedbackFilters {
  status: 'open' | 'handled' | 'all';
  stageId: number | null;
  minRating: number;
  maxRating: number;
}

export function getFeedback(
  filters: FeedbackFilters,
  cursor: string | null
): Promise<AdminResult<FeedbackPage>> {
  const q = new URLSearchParams({ status: filters.status });
  if (filters.stageId !== null) q.set('stageId', String(filters.stageId));
  if (filters.minRating > 1) q.set('minRating', String(filters.minRating));
  if (filters.maxRating < 5) q.set('maxRating', String(filters.maxRating));
  if (cursor) q.set('cursor', cursor);
  return adminRequest<FeedbackPage>('GET', `/v1/admin/feedback?${q.toString()}`);
}

export function setFeedbackHandled(id: number, handled: boolean): Promise<AdminResult<FeedbackItem>> {
  const body: FeedbackUpdate = { handled };
  return adminRequest<FeedbackItem>('PATCH', `/v1/admin/feedback/${id}`, body);
}

export function getPilots(q: string, cursor: string | null): Promise<AdminResult<PilotPage>> {
  const params = new URLSearchParams();
  if (q.trim()) params.set('q', q.trim());
  if (cursor) params.set('cursor', cursor);
  const qs = params.toString();
  return adminRequest<PilotPage>('GET', `/v1/admin/pilots${qs ? `?${qs}` : ''}`);
}

export function grantCoins(input: AdminGiftInput): Promise<AdminResult<CoinGift>> {
  return adminRequest<CoinGift>('POST', '/v1/admin/gifts', input);
}
