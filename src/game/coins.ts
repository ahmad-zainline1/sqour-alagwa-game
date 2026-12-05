import {
  AircraftState,
  CoinAward,
  CoinPickup,
  Difficulty,
  LandingReport,
  MissionConfig,
  MissionRecord,
} from '../types/game';
import { getTerrainHeight } from './terrain';

/* Coins: Stage Rewards, Coin Pickups and their drawing (see CONTEXT.md).
 *
 * Economy (30 stages: 5 easy, 8 medium, 11 hard, 6 expert):
 * - Stage Reward base: easy 40, medium 55, hard 75, expert 100 (sum 2065).
 *   First clear pays base × star factor (1★ 0.5, 2★ 0.7, 3★ 1.0). Beating your best
 *   stars later pays the difference, so a Stage's first-clear total is always
 *   base × factor(best stars). A replay pays 10% of base.
 * - Coin Pickups: 7 on the route worth 5 each, plus risky ones worth 15
 *   (easy 1, medium 2, hard 2, expert 3): 50 / 65 / 65 / 80 a Stage, 1965 in all.
 * - Upgrades cost 6 × (120 + 220 + 340) = 4080 (upgrades.ts).
 *   Every stage at 2★ with 80% of pickups: 0.7 × 2065 + 0.8 × 1965 ≈ 3018, about 74% of
 *   all levels. 3★ everywhere with every pickup: 4030, and a few replays finish the set.
 *   The first Upgrade (120) is about 3 easy stages' Stage Rewards (pickups bring it sooner).
 */

export const DIFFICULTY_COIN_BASE: Record<Difficulty, number> = {
  easy: 40,
  medium: 55,
  hard: 75,
  expert: 100,
};

const STAR_FACTOR = [0, 0.5, 0.7, 1];
const REPLAY_FACTOR = 0.1;

const ROUTE_COIN_COUNT = 7;
const ROUTE_COIN_VALUE = 5;
const RISKY_COIN_VALUE = 15;
const RISKY_COIN_COUNT: Record<Difficulty, number> = { easy: 1, medium: 2, hard: 2, expert: 3 };

/** Distance from the plane's centre at which a Coin Pickup is collected. */
export const COIN_PICKUP_RADIUS = 58;

export function firstClearReward(difficulty: Difficulty, stars: number): number {
  const s = Math.max(0, Math.min(3, Math.floor(stars)));
  return Math.round(DIFFICULTY_COIN_BASE[difficulty] * STAR_FACTOR[s]);
}

export function replayReward(difficulty: Difficulty): number {
  return Math.round(DIFFICULTY_COIN_BASE[difficulty] * REPLAY_FACTOR);
}

/** Coins a won attempt earns, given the record from before this win. */
export function computeCoinAward(
  mission: MissionConfig,
  previous: MissionRecord | null | undefined,
  report: LandingReport,
  pickups: { count: number; value: number }
): CoinAward {
  const firstClear = !previous?.completed;
  let stageReward: number;
  let starBonus = 0;
  if (firstClear) {
    stageReward = firstClearReward(mission.difficulty, report.stars);
  } else {
    stageReward = replayReward(mission.difficulty);
    const prevStars = previous?.bestStars ?? 0;
    if (report.stars > prevStars) {
      starBonus =
        firstClearReward(mission.difficulty, report.stars) -
        firstClearReward(mission.difficulty, prevStars);
    }
  }
  return {
    stageReward,
    starBonus,
    pickups: pickups.value,
    pickupCount: pickups.count,
    total: stageReward + starBonus + pickups.value,
    firstClear,
  };
}

/** The key a kept Coin Pickup is saved under. */
export function coinKey(missionId: number, coinId: string): string {
  return `${missionId}:${coinId}`;
}

// ---------------------------------------------------------------------------
// Placement

interface Waypoint {
  x: number;
  y: number;
}

/** Highest terrain within ±span of x (so coins clear nearby slopes and buildings). */
function maxTerrainNear(mission: MissionConfig, x: number, span = 80): number {
  let h = -Infinity;
  for (let dx = -span; dx <= span; dx += 20) {
    h = Math.max(h, getTerrainHeight(mission, x + dx));
  }
  return h;
}

function clampAltitude(mission: MissionConfig, x: number, y: number, minClear: number): number {
  const floor = maxTerrainNear(mission, x) + minClear;
  const ceil = mission.ceiling - 70;
  return Math.max(Math.min(y, ceil), Math.min(floor, ceil));
}

/** The line a pilot roughly flies: takeoff climb, each Objective, then the approach. */
function routeWaypoints(mission: MissionConfig): Waypoint[] {
  const pts: Waypoint[] = [];
  pts.push({ x: mission.departureRunway.xEnd + 220, y: mission.departureRunway.y + 170 });
  for (const obj of mission.objectives) {
    if (obj.type === 'ring' || obj.type === 'beacon') {
      pts.push({ x: obj.x, y: obj.y });
    } else {
      pts.push({ x: obj.x, y: getTerrainHeight(mission, obj.x) + 220 });
    }
  }
  if (mission.hospitalRunway) {
    const h = mission.hospitalRunway;
    pts.push({ x: (h.xStart + h.xEnd) / 2, y: h.y + 200 });
  }
  pts.push({ x: mission.landingRunway.xStart - 320, y: mission.landingRunway.y + 170 });
  return pts.sort((a, b) => a.x - b.x);
}

function routeAltitudeAt(points: Waypoint[], x: number): number {
  if (x <= points[0].x) return points[0].y;
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i];
    const b = points[i + 1];
    if (x >= a.x && x <= b.x) {
      const t = b.x === a.x ? 0 : (x - a.x) / (b.x - a.x);
      return a.y + (b.y - a.y) * t;
    }
  }
  return points[points.length - 1].y;
}

function nearObjective(mission: MissionConfig, x: number, y: number, dist: number): boolean {
  return mission.objectives.some((o) => Math.hypot(o.x - x, o.y - y) < dist);
}

/** Deterministic Coin Pickups for a Stage: a trail along the route plus a few risky ones. */
export function generateCoinPickups(mission: MissionConfig): CoinPickup[] {
  const route = routeWaypoints(mission);
  const startX = route[0].x;
  const endX = route[route.length - 1].x;
  const coins: CoinPickup[] = [];

  for (let i = 0; i < ROUTE_COIN_COUNT; i++) {
    let x = startX + ((i + 0.5) / ROUTE_COIN_COUNT) * (endX - startX);
    let y = clampAltitude(mission, x, routeAltitudeAt(route, x) + 30, 95);
    // Keep coins off the Objectives themselves so they don't hide a ring or beacon
    if (nearObjective(mission, x, y, 130)) {
      x += 160;
      y = clampAltitude(mission, x, routeAltitudeAt(route, x) + 30, 95);
    }
    coins.push({ id: `c${i + 1}`, x: Math.round(x), y: Math.round(y), value: ROUTE_COIN_VALUE });
  }

  // Risky candidates, most daring first: inside Storm Cells, low over peaks, high off the line
  const candidates: Waypoint[] = [];
  for (const cell of mission.stormCells ?? []) {
    const cx = cell.x + cell.width / 2;
    candidates.push({ x: cx, y: clampAltitude(mission, cx, cell.y + cell.height * 0.45, 80) });
  }
  const peaks = mission.terrainPoints
    .filter((p, i, arr) => {
      if (p.x < startX + 200 || p.x > endX - 200) return false;
      const prev = arr[i - 1];
      const next = arr[i + 1];
      return (!prev || prev.y < p.y) && (!next || next.y < p.y);
    })
    .sort((a, b) => b.y - a.y);
  for (const p of peaks) {
    candidates.push({ x: p.x, y: clampAltitude(mission, p.x, p.y + 60, 55) });
  }
  for (const t of [0.62, 0.3, 0.85]) {
    const x = startX + t * (endX - startX);
    candidates.push({ x, y: clampAltitude(mission, x, mission.ceiling - 95, 120) });
  }

  const wanted = RISKY_COIN_COUNT[mission.difficulty];
  const risky: CoinPickup[] = [];
  for (const c of candidates) {
    if (risky.length >= wanted) break;
    if (risky.some((r) => Math.abs(r.x - c.x) < 320)) continue;
    if (coins.some((r) => Math.hypot(r.x - c.x, r.y - c.y) < 160)) continue;
    if (nearObjective(mission, c.x, c.y, 120)) continue;
    risky.push({
      id: `r${risky.length + 1}`,
      x: Math.round(c.x),
      y: Math.round(c.y),
      value: RISKY_COIN_VALUE,
    });
  }
  return [...coins, ...risky];
}

/** Gives a Stage generated Coin Pickups unless it already places its own. */
export function withCoinPickups(mission: MissionConfig): MissionConfig {
  if (mission.coins) return mission;
  return { ...mission, coins: generateCoinPickups(mission) };
}

// ---------------------------------------------------------------------------
// One attempt's pickups

export interface CoinSparkle {
  x: number;
  y: number;
  start: number; // timeSec
  value: number;
}

export interface CoinAttemptState {
  missionId: number;
  /** This Stage's pickups that were not kept in an earlier win. */
  pickups: CoinPickup[];
  /** Pickups collected during this attempt (ids). */
  collected: Set<string>;
  sparkles: CoinSparkle[];
}

/**
 * @param keptKeys saved `${missionId}:${coinId}` keys of pickups already kept forever
 * @param collectedThisAttempt ids carried over by a checkpoint
 */
export function createCoinAttempt(
  mission: MissionConfig,
  keptKeys: readonly string[],
  collectedThisAttempt: readonly string[] = [],
  enabled = true
): CoinAttemptState {
  const kept = new Set(keptKeys);
  const pickups = enabled
    ? (mission.coins ?? []).filter((c) => !kept.has(coinKey(mission.id, c.id)))
    : [];
  const ids = new Set(pickups.map((c) => c.id));
  return {
    missionId: mission.id,
    pickups,
    collected: new Set(collectedThisAttempt.filter((id) => ids.has(id))),
    sparkles: [],
  };
}

/** Collects pickups the plane touches; returns the ones collected this step. */
export function stepCoinPickups(
  state: CoinAttemptState,
  plane: AircraftState,
  timeSec: number
): CoinPickup[] {
  const got: CoinPickup[] = [];
  for (const c of state.pickups) {
    if (state.collected.has(c.id)) continue;
    if (Math.hypot(plane.x - c.x, plane.y + 10 - c.y) <= COIN_PICKUP_RADIUS) {
      state.collected.add(c.id);
      state.sparkles.push({ x: c.x, y: c.y, start: timeSec, value: c.value });
      got.push(c);
    }
  }
  return got;
}

export function attemptPickupTotals(state: CoinAttemptState): { count: number; value: number } {
  let value = 0;
  for (const c of state.pickups) if (state.collected.has(c.id)) value += c.value;
  return { count: state.collected.size, value };
}

/** Saved keys of this attempt's pickups, to keep forever after a win. */
export function attemptPickupKeys(state: CoinAttemptState): string[] {
  return Array.from(state.collected).map((id) => coinKey(state.missionId, id));
}

// ---------------------------------------------------------------------------
// Drawing

const SPARKLE_TIME = 0.7;

export function drawCoinPickups(
  ctx: CanvasRenderingContext2D,
  state: CoinAttemptState,
  toScreenX: (v: number) => number,
  toScreenY: (v: number) => number,
  zoom: number,
  width: number,
  height: number,
  timeSec: number
): void {
  for (const c of state.pickups) {
    if (state.collected.has(c.id)) continue;
    const sx = toScreenX(c.x);
    const sy = toScreenY(c.y);
    if (sx < -60 || sx > width + 60 || sy < -60 || sy > height + 60) continue;
    const big = c.value > ROUTE_COIN_VALUE;
    const r = (big ? 15 : 11) * zoom;
    const bob = Math.sin(timeSec * 2.4 + c.x * 0.01) * 4 * zoom;
    // Spin: squash the coin horizontally
    const spin = Math.cos(timeSec * 3.2 + c.x * 0.003);
    const rx = Math.max(1.5, Math.abs(spin) * r);
    const y = sy + bob;

    ctx.save();
    // Soft glow so coins read against busy skies
    const glow = ctx.createRadialGradient(sx, y, 0, sx, y, r * 2.4);
    glow.addColorStop(0, big ? 'rgba(253, 224, 71, 0.55)' : 'rgba(253, 224, 71, 0.35)');
    glow.addColorStop(1, 'rgba(253, 224, 71, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(sx, y, r * 2.4, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = spin >= 0 ? '#FACC15' : '#EAB308';
    ctx.strokeStyle = '#A16207';
    ctx.lineWidth = Math.max(1, 1.6 * zoom);
    ctx.beginPath();
    ctx.ellipse(sx, y, rx, r, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    if (rx > r * 0.45) {
      ctx.fillStyle = '#FEF08A';
      ctx.beginPath();
      ctx.ellipse(sx, y, rx * 0.55, r * 0.55, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#A16207';
      ctx.font = `800 ${Math.round(r * (big ? 0.95 : 1.05))}px Cairo, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.save();
      ctx.translate(sx, y);
      ctx.scale(rx / r, 1);
      ctx.fillText(big ? '★' : '◆', 0, 1);
      ctx.restore();
    }
    ctx.restore();
  }

  // Sparkle and "+N" where a coin was just collected
  for (let i = state.sparkles.length - 1; i >= 0; i--) {
    const s = state.sparkles[i];
    const t = (timeSec - s.start) / SPARKLE_TIME;
    if (t >= 1 || t < 0) {
      state.sparkles.splice(i, 1);
      continue;
    }
    const sx = toScreenX(s.x);
    const sy = toScreenY(s.y);
    ctx.save();
    ctx.globalAlpha = 1 - t;
    ctx.strokeStyle = '#FDE047';
    ctx.lineWidth = 2;
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2 + t * 1.5;
      const r0 = (8 + t * 18) * zoom;
      const r1 = (14 + t * 34) * zoom;
      ctx.beginPath();
      ctx.moveTo(sx + Math.cos(a) * r0, sy + Math.sin(a) * r0);
      ctx.lineTo(sx + Math.cos(a) * r1, sy + Math.sin(a) * r1);
      ctx.stroke();
    }
    ctx.fillStyle = '#FEF08A';
    ctx.font = '800 15px Cairo, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`+${s.value}`, sx, sy - 22 - t * 26);
    ctx.restore();
  }
}
