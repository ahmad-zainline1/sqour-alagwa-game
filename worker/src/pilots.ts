import {
  REGISTRATION_REWARD_COINS,
  type CoinGift,
  type GiftsResponse,
  type PilotRegistered,
} from '../../src/net/apiTypes';
import type { Env } from './env';
import { bad, empty, HttpError, json, readJson } from './http';
import { isBannedPilotName, makePilotCode, normalizePilotCode, normalizePilotName, pilotNameKey } from './pilotNames';
import { iso } from './time';
import * as v from './validate';

interface PilotRow {
  id: number;
  player_id: string;
  pilot_name: string;
  pilot_code: string;
}

interface GiftRow {
  id: string;
  amount: number;
  message: string;
  kind: 'registration' | 'admin';
  created_at: number;
}

export function toCoinGift(g: GiftRow): CoinGift {
  return { id: g.id, amount: g.amount, message: g.message, kind: g.kind, createdAt: iso(g.created_at)! };
}

/** Rate-limits by network. The IP is only the limiter key; it is never stored or logged. */
async function limitByNetwork(request: Request, env: Env, action: string): Promise<void> {
  if (!env.REGISTER_LIMITER) return;
  const ip = request.headers.get('CF-Connecting-IP') ?? 'unknown';
  const { success } = await env.REGISTER_LIMITER.limit({ key: `${action}:${ip}` });
  if (!success) throw new HttpError(429, 'rate_limited', 'too many attempts, try again later');
}

async function pilotByPlayer(env: Env, playerId: string): Promise<PilotRow | null> {
  return env.DB.prepare('SELECT id, player_id, pilot_name, pilot_code FROM pilots WHERE player_id = ?1')
    .bind(playerId)
    .first<PilotRow>();
}

function isUniqueViolation(err: unknown, column: string): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return msg.includes('UNIQUE') && msg.includes(column);
}

/** POST /v1/pilots/register */
export async function registerPilot(request: Request, env: Env): Promise<Response> {
  const body = v.obj(await readJson(request));
  const playerId = v.playerId(body.playerId);
  const pilotName = normalizePilotName(body.pilotName);
  if (!pilotName) throw new HttpError(400, 'name_invalid', 'Pilot Name must be 2-16 letters, digits or spaces');
  if (isBannedPilotName(pilotName)) throw new HttpError(400, 'name_invalid', 'Pilot Name is not allowed');
  await limitByNetwork(request, env, 'register');

  if (await pilotByPlayer(env, playerId)) throw new HttpError(409, 'already_registered');
  const nameKey = pilotNameKey(pilotName);
  const now = Date.now();

  for (let attempt = 0; attempt < 5; attempt++) {
    const pilotCode = makePilotCode();
    try {
      const giftMessage = `أهلاً بك يا ${pilotName}! هذه هدية التسجيل من فريق صقور الأجواء.`;
      await env.DB.batch([
        env.DB.prepare(
          `INSERT INTO pilots (player_id, pilot_name, name_key, pilot_code, registered_at) VALUES (?1, ?2, ?3, ?4, ?5)`
        ).bind(playerId, pilotName, nameKey, pilotCode, now),
        env.DB.prepare(
          `INSERT INTO gifts (id, pilot_id, amount, message, kind, created_at)
           SELECT ?1, id, ?2, ?3, 'registration', ?4 FROM pilots WHERE player_id = ?5`
        ).bind(crypto.randomUUID(), REGISTRATION_REWARD_COINS, giftMessage, now, playerId),
      ]);
      const registered: PilotRegistered = { pilotName, pilotCode };
      return json(registered, 201);
    } catch (err) {
      if (isUniqueViolation(err, 'name_key')) throw new HttpError(409, 'name_taken');
      if (isUniqueViolation(err, 'player_id')) throw new HttpError(409, 'already_registered');
      if (isUniqueViolation(err, 'pilot_code')) continue; // rare collision: pick another code
      throw err;
    }
  }
  throw new HttpError(500, 'server_error', 'could not allocate a Pilot Code');
}

/** POST /v1/pilots/restore: moves a Pilot (name and waiting gifts) to this device's playerId. */
export async function restorePilot(request: Request, env: Env): Promise<Response> {
  const body = v.obj(await readJson(request));
  const playerId = v.playerId(body.playerId);
  const pilotCode = normalizePilotCode(body.pilotCode);
  if (!pilotCode) throw bad('pilotCode is invalid');
  // Codes are guessable only by brute force; the limiter makes that impractical
  await limitByNetwork(request, env, 'restore');

  const pilot = await env.DB.prepare('SELECT id, player_id, pilot_name, pilot_code FROM pilots WHERE pilot_code = ?1')
    .bind(pilotCode)
    .first<PilotRow>();
  if (!pilot) throw new HttpError(404, 'not_found', 'no Pilot with that code');
  if (pilot.player_id !== playerId) {
    const other = await pilotByPlayer(env, playerId);
    if (other) throw new HttpError(409, 'already_registered', 'this device already has a Pilot');
    await env.DB.prepare('UPDATE pilots SET player_id = ?1 WHERE id = ?2').bind(playerId, pilot.id).run();
  }
  const restored: PilotRegistered = { pilotName: pilot.pilot_name, pilotCode: pilot.pilot_code };
  return json(restored, 200);
}

/** GET /v1/gifts?playerId= */
export async function getGifts(url: URL, env: Env): Promise<Response> {
  const playerId = v.playerId(url.searchParams.get('playerId'));
  const { results } = await env.DB.prepare(
    `SELECT g.id, g.amount, g.message, g.kind, g.created_at
     FROM gifts g JOIN pilots p ON p.id = g.pilot_id
     WHERE p.player_id = ?1 AND g.received_at IS NULL
     ORDER BY g.created_at LIMIT 50`
  )
    .bind(playerId)
    .all<GiftRow>();
  const out: GiftsResponse = { gifts: results.map(toCoinGift) };
  return json(out);
}

/** POST /v1/gifts/ack: idempotent; only marks this Pilot's own waiting gifts. */
export async function ackGifts(request: Request, env: Env): Promise<Response> {
  const body = v.obj(await readJson(request));
  const playerId = v.playerId(body.playerId);
  if (!Array.isArray(body.giftIds) || body.giftIds.length === 0 || body.giftIds.length > 50) {
    throw bad('giftIds must be an array of 1-50');
  }
  const ids = body.giftIds.map((id) => {
    if (typeof id !== 'string' || !/^[0-9a-f-]{36}$/i.test(id)) throw bad('invalid gift id');
    return id.toLowerCase();
  });
  const now = Date.now();
  const stmt = env.DB.prepare(
    `UPDATE gifts SET received_at = ?1
     WHERE id = ?2 AND received_at IS NULL
       AND pilot_id = (SELECT id FROM pilots WHERE player_id = ?3)`
  );
  await env.DB.batch(ids.map((id) => stmt.bind(now, id, playerId)));
  return empty(204);
}
