import type { DeviceKind, EventBatch, FeedbackCreated } from '../../src/net/apiTypes';
import type { Env } from './env';
import { bad, empty, json, readJson } from './http';
import { utcDay } from './time';
import * as v from './validate';

const MAX_EVENTS = 100;
// Client clocks drift; anything wildly off is clamped to the server time.
const MAX_CLOCK_SKEW_MS = 7 * 24 * 3600 * 1000;

/** Creates the Player row on first sight and refreshes last_seen/device. */
export function upsertPlayer(env: Env, playerId: string, device: DeviceKind, now: number): D1PreparedStatement {
  return env.DB.prepare(
    `INSERT INTO players (id, first_seen, last_seen, device) VALUES (?1, ?2, ?2, ?3)
     ON CONFLICT (id) DO UPDATE SET last_seen = MAX(last_seen, excluded.last_seen), device = excluded.device`
  ).bind(playerId, now, device);
}

/** POST /v1/events */
export async function postEvents(request: Request, env: Env): Promise<Response> {
  const body = v.obj(await readJson(request));
  const batch: Omit<EventBatch, 'events'> = {
    playerId: v.playerId(body.playerId),
    device: v.device(body.device),
    appVersion: v.appVersion(body.appVersion),
  };
  if (!Array.isArray(body.events) || body.events.length === 0 || body.events.length > MAX_EVENTS) {
    throw bad(`events must be an array of 1-${MAX_EVENTS}`);
  }
  const now = Date.now();
  const day = utcDay(now);
  const stmts: D1PreparedStatement[] = [upsertPlayer(env, batch.playerId, batch.device, now)];
  const insert = env.DB.prepare(
    `INSERT INTO events (player_id, session_id, name, stage_id, props, ts, received_at, day)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)`
  );
  for (const raw of body.events) {
    const e = v.obj(raw, 'event');
    const name = v.eventName(e.name);
    const sessionId = v.sessionId(e.sessionId);
    const ts = typeof e.ts === 'number' && Number.isFinite(e.ts) && Math.abs(e.ts - now) <= MAX_CLOCK_SKEW_MS ? Math.round(e.ts) : now;
    const stageId = v.optInt(e.stageId, 'stageId', 1, 999);
    const props = v.props(e.props);
    stmts.push(insert.bind(batch.playerId, sessionId, name, stageId, props ? JSON.stringify(props) : null, ts, now, day));
  }
  await env.DB.batch(stmts);
  return empty(204);
}

/** POST /v1/feedback */
export async function postFeedback(request: Request, env: Env): Promise<Response> {
  const body = v.obj(await readJson(request));
  const playerId = v.playerId(body.playerId);
  const rating = v.int(body.rating, 'rating', 1, 5);
  const comment = body.comment === undefined || body.comment === null ? '' : v.str(body.comment, 'comment', 500);
  const stageId = v.optInt(body.stageId, 'stageId', 1, 999);
  const source = v.source(body.source);
  const device = v.device(body.device);
  const appVersion = v.appVersion(body.appVersion);
  const now = Date.now();
  const [, inserted] = await env.DB.batch([
    upsertPlayer(env, playerId, device, now),
    env.DB.prepare(
      `INSERT INTO feedback (player_id, rating, comment, stage_id, source, device, app_version, created_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8) RETURNING id`
    ).bind(playerId, rating, comment || null, stageId, source, device, appVersion, now),
  ]);
  const id = (inserted.results[0] as { id: number }).id;
  const created: FeedbackCreated = { id };
  return json(created, 201);
}
