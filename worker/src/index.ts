/*
 * صقور الأجواء stats, Feedback and admin API (docs/adr/0003, contract in src/net/apiTypes.ts).
 * Plain fetch router; every route is under /v1.
 */
import type { AdminMe } from '../../src/net/apiTypes';
import { createGift, listFeedback, listPilots, requireAdmin, updateFeedback } from './admin';
import type { Env } from './env';
import { checkOrigin, errorResponse, HttpError, json, preflight, withCors } from './http';
import { postEvents, postFeedback } from './ingest';
import { ackGifts, getGifts, registerPilot, restorePilot } from './pilots';
import { getStats, runDailyRollup } from './stats';

async function route(request: Request, env: Env, url: URL): Promise<Response> {
  const { pathname } = url;
  const method = request.method;
  const admin = (): Promise<AdminMe> => requireAdmin(request, env, url);

  if (pathname === '/v1/health' && method === 'GET') return json({ ok: true });

  // Push 1: statistics and Feedback
  if (pathname === '/v1/events' && method === 'POST') return postEvents(request, env);
  if (pathname === '/v1/feedback' && method === 'POST') return postFeedback(request, env);

  // Push 3: Registered Pilots and Coin Gifts
  if (pathname === '/v1/pilots/register' && method === 'POST') return registerPilot(request, env);
  if (pathname === '/v1/pilots/restore' && method === 'POST') return restorePilot(request, env);
  if (pathname === '/v1/gifts' && method === 'GET') return getGifts(url, env);
  if (pathname === '/v1/gifts/ack' && method === 'POST') return ackGifts(request, env);

  // Push 2: Admin Dashboard (every route checks the Admin first)
  if (pathname === '/v1/admin/me' && method === 'GET') return json(await admin());
  if (pathname === '/v1/admin/stats' && method === 'GET') {
    await admin();
    return getStats(url, env);
  }
  if (pathname === '/v1/admin/feedback' && method === 'GET') {
    await admin();
    return listFeedback(url, env);
  }
  const fb = /^\/v1\/admin\/feedback\/(\d{1,15})$/.exec(pathname);
  if (fb && method === 'PATCH') {
    await admin();
    return updateFeedback(request, env, Number(fb[1]));
  }
  if (pathname === '/v1/admin/pilots' && method === 'GET') {
    await admin();
    return listPilots(url, env);
  }
  if (pathname === '/v1/admin/gifts' && method === 'POST') return createGift(request, env, await admin());

  throw new HttpError(404, 'not_found');
}

export default {
  async fetch(request, env): Promise<Response> {
    const origin = checkOrigin(request, env);
    if (origin === false) return errorResponse(new HttpError(403, 'forbidden', 'origin not allowed'));
    if (request.method === 'OPTIONS') {
      return origin ? preflight(origin) : new Response(null, { status: 204 });
    }
    const url = new URL(request.url);
    try {
      return withCors(await route(request, env, url), origin);
    } catch (err) {
      if (err instanceof HttpError) return withCors(errorResponse(err), origin);
      console.error('unhandled', err instanceof Error ? err.message : String(err));
      return withCors(errorResponse(new HttpError(500, 'server_error')), origin);
    }
  },

  async scheduled(_controller, env, ctx): Promise<void> {
    ctx.waitUntil(
      runDailyRollup(env).then((r) => console.log(`rollup: ${r.rolled.length} day(s), ${r.deleted} old event(s) deleted`))
    );
  },
} satisfies ExportedHandler<Env>;
