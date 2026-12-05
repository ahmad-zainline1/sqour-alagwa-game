import type {
  AdminMe,
  CoinGift,
  FeedbackItem,
  FeedbackPage,
  PilotPage,
  PilotSummary,
} from '../../src/net/apiTypes';
import type { Env } from './env';
import { bad, HttpError, json, readJson } from './http';
import { normalizePilotName, pilotNameKey } from './pilotNames';
import { toCoinGift } from './pilots';
import { iso } from './time';
import * as v from './validate';

/* Admins are recognised by GitHub identity (docs/adr/0003). The request carries the Admin's own
 * GitHub token; we ask GitHub whose it is and allow only logins on ADMIN_GITHUB_LOGINS.
 * Tokens are never logged or stored; the short cache is keyed by a SHA-256 of the token. */

const CACHE_MS = 5 * 60 * 1000;
const CACHE_MAX = 100;
const identityCache = new Map<string, { me: AdminMe; expires: number }>();

async function sha256Hex(s: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function allowlist(env: Env): Set<string> {
  return new Set(
    (env.ADMIN_GITHUB_LOGINS ?? '')
      .split(',')
      .map((l) => l.trim().toLowerCase())
      .filter(Boolean)
  );
}

async function githubIdentity(token: string): Promise<AdminMe> {
  const res = await fetch('https://api.github.com/user', {
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'sqour-api',
    },
  });
  if (res.status === 401 || res.status === 403) throw new HttpError(401, 'unauthorized', 'GitHub rejected the token');
  if (!res.ok) throw new HttpError(502, 'server_error', 'could not reach GitHub');
  const user = (await res.json()) as { login?: string; avatar_url?: string };
  if (!user.login) throw new HttpError(401, 'unauthorized', 'GitHub returned no login');
  return { login: user.login, avatarUrl: user.avatar_url ?? '' };
}

/** Returns the signed-in Admin, or throws 401 (bad/missing token) / 403 (login not allowed). */
export async function requireAdmin(request: Request, env: Env, url: URL): Promise<AdminMe> {
  const header = request.headers.get('Authorization') ?? '';
  const match = /^Bearer\s+(\S{1,512})$/.exec(header);
  if (!match) throw new HttpError(401, 'unauthorized', 'missing token');
  const token = match[1];

  let me: AdminMe;
  const isLocal = url.hostname === 'localhost' || url.hostname === '127.0.0.1';
  if (env.DEV_ADMIN_LOGIN && isLocal && token === 'dev') {
    // Local development only: DEV_ADMIN_LOGIN comes from the gitignored .dev.vars
    me = { login: env.DEV_ADMIN_LOGIN, avatarUrl: '' };
  } else {
    const key = await sha256Hex(token);
    const cached = identityCache.get(key);
    if (cached && cached.expires > Date.now()) {
      me = cached.me;
    } else {
      me = await githubIdentity(token);
      if (identityCache.size >= CACHE_MAX) identityCache.delete(identityCache.keys().next().value!);
      identityCache.set(key, { me, expires: Date.now() + CACHE_MS });
    }
  }
  if (!allowlist(env).has(me.login.toLowerCase())) throw new HttpError(403, 'forbidden', 'not an Admin');
  return me;
}

/* ───── Feedback inbox ───── */

interface FeedbackRow {
  id: number;
  rating: number;
  comment: string | null;
  stage_id: number | null;
  source: FeedbackItem['source'];
  device: FeedbackItem['device'];
  pilot_name: string | null;
  created_at: number;
  handled_at: number | null;
}

const FEEDBACK_SELECT = `
  SELECT f.id, f.rating, f.comment, f.stage_id, f.source, f.device, p.pilot_name, f.created_at, f.handled_at
  FROM feedback f LEFT JOIN pilots p ON p.player_id = f.player_id`;

function toFeedbackItem(r: FeedbackRow): FeedbackItem {
  return {
    id: r.id,
    rating: r.rating,
    comment: r.comment,
    stageId: r.stage_id,
    source: r.source,
    device: r.device,
    pilotName: r.pilot_name,
    createdAt: iso(r.created_at)!,
    handledAt: iso(r.handled_at),
  };
}

const PAGE_SIZE = 50;

function intParam(url: URL, name: string, min: number, max: number): number | null {
  const raw = url.searchParams.get(name);
  if (raw === null || raw === '') return null;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < min || n > max) throw bad(`${name} is invalid`);
  return n;
}

/** GET /v1/admin/feedback?status=open|handled|all&stageId=&minRating=&maxRating=&cursor= */
export async function listFeedback(url: URL, env: Env): Promise<Response> {
  const status = url.searchParams.get('status') ?? 'open';
  if (!['open', 'handled', 'all'].includes(status)) throw bad('status must be open, handled or all');
  const where: string[] = [];
  const args: (string | number)[] = [];
  const add = (sql: string, val: string | number) => {
    args.push(val);
    where.push(sql.replace('?', `?${args.length}`));
  };
  if (status === 'open') where.push('f.handled_at IS NULL');
  if (status === 'handled') where.push('f.handled_at IS NOT NULL');
  const stageId = intParam(url, 'stageId', 1, 999);
  if (stageId !== null) add('f.stage_id = ?', stageId);
  const minRating = intParam(url, 'minRating', 1, 5);
  if (minRating !== null) add('f.rating >= ?', minRating);
  const maxRating = intParam(url, 'maxRating', 1, 5);
  if (maxRating !== null) add('f.rating <= ?', maxRating);
  const cursor = intParam(url, 'cursor', 1, Number.MAX_SAFE_INTEGER);
  if (cursor !== null) add('f.id < ?', cursor);

  const sql = `${FEEDBACK_SELECT} ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY f.id DESC LIMIT ${PAGE_SIZE + 1}`;
  const { results } = await env.DB.prepare(sql).bind(...args).all<FeedbackRow>();
  const page = results.slice(0, PAGE_SIZE);
  const out: FeedbackPage = {
    items: page.map(toFeedbackItem),
    nextCursor: results.length > PAGE_SIZE ? String(page[page.length - 1].id) : null,
  };
  return json(out);
}

/** PATCH /v1/admin/feedback/:id { handled } */
export async function updateFeedback(request: Request, env: Env, id: number): Promise<Response> {
  const body = v.obj(await readJson(request));
  const handled = v.bool(body.handled, 'handled');
  const res = await env.DB.prepare(
    `UPDATE feedback SET handled_at = CASE WHEN ?1 THEN COALESCE(handled_at, ?2) ELSE NULL END WHERE id = ?3`
  )
    .bind(handled ? 1 : 0, Date.now(), id)
    .run();
  if (!res.meta.changes) throw new HttpError(404, 'not_found');
  const row = await env.DB.prepare(`${FEEDBACK_SELECT} WHERE f.id = ?1`).bind(id).first<FeedbackRow>();
  return json(toFeedbackItem(row!));
}

/* ───── Registered Pilots and Coin Gifts ───── */

interface PilotSummaryRow {
  id: number;
  pilot_name: string;
  registered_at: number;
  last_seen: number | null;
  gifts_received: number;
  coins_gifted: number;
  hidden: number;
}

/** GET /v1/admin/pilots?q=&cursor= */
export async function listPilots(url: URL, env: Env): Promise<Response> {
  const q = (url.searchParams.get('q') ?? '').trim().slice(0, 32);
  const cursor = intParam(url, 'cursor', 1, Number.MAX_SAFE_INTEGER);
  const args: (string | number)[] = [];
  const where: string[] = [];
  if (q) {
    args.push(`%${pilotNameKey(q).replace(/[\\%_]/g, (c) => `\\${c}`)}%`);
    where.push(`p.name_key LIKE ?${args.length} ESCAPE '\\'`);
  }
  if (cursor !== null) {
    args.push(cursor);
    where.push(`p.id < ?${args.length}`);
  }
  const sql = `
    SELECT p.id, p.pilot_name, p.registered_at, pl.last_seen, p.hidden,
      (SELECT COUNT(*) FROM gifts g WHERE g.pilot_id = p.id AND g.received_at IS NOT NULL) AS gifts_received,
      (SELECT COALESCE(SUM(amount), 0) FROM gifts g WHERE g.pilot_id = p.id) AS coins_gifted
    FROM pilots p LEFT JOIN players pl ON pl.id = p.player_id
    ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
    ORDER BY p.id DESC LIMIT ${PAGE_SIZE + 1}`;
  const { results } = await env.DB.prepare(sql).bind(...args).all<PilotSummaryRow>();
  const page = results.slice(0, PAGE_SIZE);
  const items: PilotSummary[] = page.map((r) => ({
    pilotName: r.pilot_name,
    registeredAt: iso(r.registered_at)!,
    lastSeen: iso(r.last_seen),
    giftsReceived: r.gifts_received,
    coinsGifted: r.coins_gifted,
    hidden: r.hidden === 1,
  }));
  const out: PilotPage = { items, nextCursor: results.length > PAGE_SIZE ? String(page[page.length - 1].id) : null };
  return json(out);
}

/** POST /v1/admin/gifts { pilotName, amount, message } */
export async function createGift(request: Request, env: Env, admin: AdminMe): Promise<Response> {
  const body = v.obj(await readJson(request));
  const name = normalizePilotName(body.pilotName);
  if (!name) throw bad('pilotName is invalid');
  const amount = v.int(body.amount, 'amount', 1, 1000);
  const message = v.str(body.message, 'message', 140, 1);
  const pilot = await env.DB.prepare('SELECT id FROM pilots WHERE name_key = ?1')
    .bind(pilotNameKey(name))
    .first<{ id: number }>();
  if (!pilot) throw new HttpError(404, 'not_found', 'no Pilot with that name');
  const row = await env.DB.prepare(
    `INSERT INTO gifts (id, pilot_id, amount, message, kind, created_at, created_by)
     VALUES (?1, ?2, ?3, ?4, 'admin', ?5, ?6) RETURNING id, amount, message, kind, created_at`
  )
    .bind(crypto.randomUUID(), pilot.id, amount, message, Date.now(), admin.login)
    .first<{ id: string; amount: number; message: string; kind: 'admin'; created_at: number }>();
  const gift: CoinGift = toCoinGift(row!);
  return json(gift, 201);
}
