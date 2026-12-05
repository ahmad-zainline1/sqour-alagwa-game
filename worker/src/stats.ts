import type { DailyPoint, DeviceKind, StageStat, StatsRange, StatsResponse } from '../../src/net/apiTypes';
import type { Env } from './env';
import { bad, json } from './http';
import { addDays, dayStartMs, iso, utcDay } from './time';

const RETENTION_DAYS = 90;

/*
 * SELECTs producing (day, metric, stage_id, key, value) rows from raw events, for the days
 * matched by DAY_FILTER. Used both by the daily rollup (one finished day) and by live stats
 * (days not rolled up yet), so the two can never disagree. They are separate statements, not
 * one UNION ALL, because D1 limits how many terms a compound SELECT may have.
 */
const METRIC_QUERIES: readonly string[] = [
  `SELECT day, 'players' AS metric, 0 AS stage_id, '' AS key, COUNT(DISTINCT player_id) AS value FROM events WHERE DAY_FILTER GROUP BY day`,
  `SELECT day, 'sessions' AS metric, 0 AS stage_id, '' AS key, COUNT(*) AS value FROM events WHERE DAY_FILTER AND name = 'session_start' GROUP BY day`,
  `SELECT day, 'session_sec' AS metric, 0 AS stage_id, '' AS key, SUM(json_extract(props, '$.durationSec')) AS value FROM events WHERE DAY_FILTER AND name = 'session_end' AND json_extract(props, '$.durationSec') IS NOT NULL GROUP BY day`,
  `SELECT day, 'session_ended' AS metric, 0 AS stage_id, '' AS key, COUNT(*) AS value FROM events WHERE DAY_FILTER AND name = 'session_end' AND json_extract(props, '$.durationSec') IS NOT NULL GROUP BY day`,
  `SELECT day, name AS metric, stage_id AS stage_id, '' AS key, COUNT(*) AS value FROM events WHERE DAY_FILTER AND name IN ('stage_start', 'stage_win', 'stage_quit') AND stage_id IS NOT NULL GROUP BY day, name, stage_id`,
  `SELECT day, 'stage_fail' AS metric, stage_id AS stage_id, COALESCE(json_extract(props, '$.failKind'), 'crash') AS key, COUNT(*) AS value FROM events WHERE DAY_FILTER AND name = 'stage_fail' AND stage_id IS NOT NULL GROUP BY day, stage_id, COALESCE(json_extract(props, '$.failKind'), 'crash')`,
  `SELECT day, 'win_attempts' AS metric, stage_id AS stage_id, '' AS key, SUM(json_extract(props, '$.attemptsUsed')) AS value FROM events WHERE DAY_FILTER AND name = 'stage_win' AND stage_id IS NOT NULL AND json_extract(props, '$.attemptsUsed') IS NOT NULL GROUP BY day, stage_id`,
  `SELECT day, 'win_attempts_n' AS metric, stage_id AS stage_id, '' AS key, COUNT(*) AS value FROM events WHERE DAY_FILTER AND name = 'stage_win' AND stage_id IS NOT NULL AND json_extract(props, '$.attemptsUsed') IS NOT NULL GROUP BY day, stage_id`,
  `SELECT day, 'region_open' AS metric, 0 AS stage_id, CAST(json_extract(props, '$.regionId') AS TEXT) AS key, COUNT(DISTINCT player_id) AS value FROM events WHERE DAY_FILTER AND name = 'region_open' AND json_extract(props, '$.regionId') IS NOT NULL GROUP BY day, json_extract(props, '$.regionId')`,
  `SELECT day, 'coins_earned' AS metric, 0 AS stage_id, '' AS key, SUM(json_extract(props, '$.amount')) AS value FROM events WHERE DAY_FILTER AND name = 'coins_earned' AND json_extract(props, '$.amount') IS NOT NULL GROUP BY day`,
  `SELECT day, 'upgrade_bought' AS metric, 0 AS stage_id, CAST(json_extract(props, '$.upgrade') AS TEXT) AS key, COUNT(*) AS value FROM events WHERE DAY_FILTER AND name = 'upgrade_bought' AND json_extract(props, '$.upgrade') IS NOT NULL GROUP BY day, json_extract(props, '$.upgrade')`,
  `SELECT day, name AS metric, 0 AS stage_id, '' AS key, COUNT(*) AS value FROM events WHERE DAY_FILTER AND name IN ('room_created', 'room_joined', 'room_failed') GROUP BY day, name`,
];

interface MetricRow {
  day: string;
  metric: string;
  stage_id: number;
  key: string;
  value: number;
}

const LIVE_FILTER = 'day >= ?1 AND day NOT IN (SELECT day FROM rollup_days)';

/** Daily cron: roll every finished, not-yet-rolled day into daily_stats, then drop old raw events. */
export async function runDailyRollup(env: Env, now = Date.now()): Promise<{ rolled: string[]; deleted: number }> {
  const today = utcDay(now);
  const { results: days } = await env.DB.prepare(
    `SELECT DISTINCT day FROM events WHERE day < ?1 AND day NOT IN (SELECT day FROM rollup_days) ORDER BY day`
  )
    .bind(today)
    .all<{ day: string }>();
  const rolled: string[] = [];
  for (const { day } of days) {
    await env.DB.batch([
      env.DB.prepare('DELETE FROM daily_stats WHERE day = ?1').bind(day),
      ...METRIC_QUERIES.map((q) =>
        env.DB.prepare(
          `INSERT INTO daily_stats (day, metric, stage_id, key, value) ${q.replaceAll('DAY_FILTER', 'day = ?1')}`
        ).bind(day)
      ),
      env.DB.prepare('INSERT OR REPLACE INTO rollup_days (day, rolled_at) VALUES (?1, ?2)').bind(day, now),
    ]);
    rolled.push(day);
  }
  const cutoff = dayStartMs(addDays(today, -RETENTION_DAYS));
  const del = await env.DB.prepare('DELETE FROM events WHERE received_at < ?1').bind(cutoff).run();
  return { rolled, deleted: del.meta.changes ?? 0 };
}

function rangeStartDay(range: StatsRange, today: string): string {
  switch (range) {
    case 'today':
      return today;
    case '7d':
      return addDays(today, -6);
    case '30d':
      return addDays(today, -29);
    case 'all':
      return '0000-01-01';
  }
}

const RANGES: ReadonlySet<string> = new Set<StatsRange>(['today', '7d', '30d', 'all']);

/** GET /v1/admin/stats?range= */
export async function getStats(url: URL, env: Env): Promise<Response> {
  const rangeParam = url.searchParams.get('range') ?? '7d';
  if (!RANGES.has(rangeParam)) throw bad('range must be today, 7d, 30d or all');
  const range = rangeParam as StatsRange;
  const now = Date.now();
  const today = utcDay(now);
  const startDay = rangeStartDay(range, today);
  const startMs = range === 'all' ? 0 : dayStartMs(startDay);

  const results = await env.DB.batch([
    env.DB.prepare('SELECT day, metric, stage_id, key, value FROM daily_stats WHERE day >= ?1').bind(startDay),
    env.DB.prepare(
      `SELECT COUNT(*) AS players, SUM(CASE WHEN first_seen >= ?1 THEN 1 ELSE 0 END) AS new_players
       FROM players WHERE last_seen >= ?1`
    ).bind(startMs),
    env.DB.prepare(
      `SELECT strftime('%Y-%m-%d', first_seen / 1000, 'unixepoch') AS day, COUNT(*) AS n
       FROM players WHERE first_seen >= ?1 GROUP BY day`
    ).bind(startMs),
    env.DB.prepare('SELECT device, COUNT(*) AS n FROM players WHERE last_seen >= ?1 GROUP BY device').bind(startMs),
    env.DB.prepare('SELECT COUNT(*) AS n, AVG(rating) AS avg FROM feedback WHERE created_at >= ?1').bind(startMs),
    env.DB.prepare('SELECT COUNT(*) AS n FROM pilots WHERE registered_at >= ?1').bind(startMs),
    env.DB.prepare(
      `SELECT json_extract(props, '$.message') AS message, COUNT(*) AS count, MAX(received_at) AS last_seen
       FROM events WHERE name = 'client_error' AND received_at >= ?1
       GROUP BY json_extract(props, '$.message') ORDER BY count DESC LIMIT 20`
    ).bind(startMs),
    ...METRIC_QUERIES.map((q) => env.DB.prepare(q.replaceAll('DAY_FILTER', LIVE_FILTER)).bind(startDay)),
  ]);
  const [rolledRes, playersRes, newByDayRes, devicesRes, feedbackRes, pilotsRes, errorsRes, ...liveRes] = results;

  const rows = [...(rolledRes.results as MetricRow[]), ...liveRes.flatMap((r) => r.results as MetricRow[])];

  // Per-day series
  const daily = new Map<string, DailyPoint>();
  const point = (day: string): DailyPoint => {
    let p = daily.get(day);
    if (!p) {
      p = { day, players: 0, newPlayers: 0, sessions: 0 };
      daily.set(day, p);
    }
    return p;
  };
  if (range !== 'all') {
    for (let d = startDay; d <= today; d = addDays(d, 1)) point(d);
  }
  for (const r of newByDayRes.results as { day: string; n: number }[]) point(r.day).newPlayers = r.n;

  const stages = new Map<number, StageStat>();
  const stage = (id: number): StageStat => {
    let s = stages.get(id);
    if (!s) {
      s = { stageId: id, starts: 0, wins: 0, fails: 0, failsByKind: { crash: 0, deadline: 0, predator: 0 }, quits: 0, avgAttemptsToWin: null };
      stages.set(id, s);
    }
    return s;
  };
  const attempts = new Map<number, { sum: number; n: number }>();
  const regions = new Map<number, number>();
  const upgrades: Record<string, number> = {};
  let sessions = 0;
  let sessionSec = 0;
  let sessionEnded = 0;
  let coinsEarned = 0;
  const twoPlayer = { roomsCreated: 0, roomsJoined: 0, roomsFailed: 0 };

  for (const r of rows) {
    const val = Number(r.value) || 0;
    switch (r.metric) {
      case 'players':
        point(r.day).players += val;
        break;
      case 'sessions':
        point(r.day).sessions += val;
        sessions += val;
        break;
      case 'session_sec':
        sessionSec += val;
        break;
      case 'session_ended':
        sessionEnded += val;
        break;
      case 'stage_start':
        stage(r.stage_id).starts += val;
        break;
      case 'stage_win':
        stage(r.stage_id).wins += val;
        break;
      case 'stage_quit':
        stage(r.stage_id).quits += val;
        break;
      case 'stage_fail': {
        const s = stage(r.stage_id);
        s.fails += val;
        const k = r.key as keyof StageStat['failsByKind'];
        if (k in s.failsByKind) s.failsByKind[k] += val;
        break;
      }
      case 'win_attempts': {
        const a = attempts.get(r.stage_id) ?? { sum: 0, n: 0 };
        a.sum += val;
        attempts.set(r.stage_id, a);
        break;
      }
      case 'win_attempts_n': {
        const a = attempts.get(r.stage_id) ?? { sum: 0, n: 0 };
        a.n += val;
        attempts.set(r.stage_id, a);
        break;
      }
      case 'region_open':
        regions.set(Number(r.key), (regions.get(Number(r.key)) ?? 0) + val);
        break;
      case 'coins_earned':
        coinsEarned += val;
        break;
      case 'upgrade_bought':
        upgrades[r.key] = (upgrades[r.key] ?? 0) + val;
        break;
      case 'room_created':
        twoPlayer.roomsCreated += val;
        break;
      case 'room_joined':
        twoPlayer.roomsJoined += val;
        break;
      case 'room_failed':
        twoPlayer.roomsFailed += val;
        break;
    }
  }
  for (const [id, a] of attempts) {
    if (a.n > 0) stage(id).avgAttemptsToWin = Math.round((a.sum / a.n) * 100) / 100;
  }

  const p = playersRes.results[0] as { players: number; new_players: number | null };
  const devices: Record<DeviceKind, number> = { phone: 0, tablet: 0, desktop: 0 };
  for (const d of devicesRes.results as { device: DeviceKind; n: number }[]) devices[d.device] = d.n;
  const fb = feedbackRes.results[0] as { n: number; avg: number | null };

  const out: StatsResponse = {
    range,
    totals: {
      players: p.players,
      newPlayers: p.new_players ?? 0,
      returningPlayers: p.players - (p.new_players ?? 0),
      sessions,
      avgSessionSec: sessionEnded > 0 ? Math.round(sessionSec / sessionEnded) : null,
      devices,
      feedbackCount: fb.n,
      avgRating: fb.avg == null ? null : Math.round(fb.avg * 100) / 100,
      registeredPilots: (pilotsRes.results[0] as { n: number }).n,
    },
    daily: [...daily.values()].sort((a, b) => a.day.localeCompare(b.day)),
    stages: [...stages.values()].sort((a, b) => a.stageId - b.stageId),
    regionsReached: [...regions.entries()].map(([regionId, players]) => ({ regionId, players })).sort((a, b) => a.regionId - b.regionId),
    economy: { coinsEarned, upgradesBought: upgrades },
    twoPlayer,
    errors: (errorsRes.results as { message: string | null; count: number; last_seen: number }[])
      .filter((e) => e.message)
      .map((e) => ({ message: e.message!, count: e.count, lastSeen: iso(e.last_seen)! })),
  };
  return json(out);
}
