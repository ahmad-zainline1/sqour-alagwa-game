import {
  MissionConfig,
  MissionObjective,
  MissionRuntime,
  SavedRuntime,
  StormCell,
} from '../types/game';
import { getStripAt } from './terrain';
import { createPredatorStates, getPredatorHud, PredatorHudInfo } from './predators';

/* Shared rescue/weather rules used by physics, renderer and HUD. */

export const BOARD_TIME = 3; // seconds stopped at a Rescue Site for Survivors to board
export const UNLOAD_TIME = 2; // seconds stopped at the Hospital Strip to unload
export const ENGINE_OUT_TIME = 1.6; // seconds the engine stays off after a Lightning Strike
export const LIGHTNING_WARN_TIME = 1.3; // warning flash before the strike lands
export const LIGHTNING_BOLT_TIME = 0.35;
export const LIGHTNING_STRIKE_RADIUS = 85; // horizontal metres around strikeX that count as a hit
export const DEFAULT_CAPACITY = 99;

export type DropKind = 'crate' | 'water' | 'raft';

export interface RescueHudInfo {
  hasRescue: boolean;
  passengers: number;
  capacity: number;
  delivered: number;
  totalSurvivors: number;
  boardProgress: number; // 0-1 while Survivors board, -1 otherwise
  unloadProgress: number; // 0-1 while unloading at the Hospital Strip, -1 otherwise
  deadlineLeft: number | null; // seconds, null when the Stage has no Rescue Deadline
  engineOut: boolean; // true right after a Lightning Strike (HUD flickers)
  lightningHits: number;
  predator: PredatorHudInfo | null; // the most urgent Predator chase, if any
}

export interface GuideTarget {
  x: number;
  y: number;
  label: string;
  color: string;
}

export function createRuntime(mission: MissionConfig, saved?: SavedRuntime | null): MissionRuntime {
  return {
    clock: 0,
    boarded: { ...(saved?.boarded ?? {}) },
    passengers: saved?.passengers ?? 0,
    delivered: saved?.delivered ?? 0,
    boardTimer: 0,
    unloadTimer: 0,
    engineOutTimer: 0,
    lightningHits: saved?.lightningHits ?? 0,
    lightning: (mission.stormCells ?? [])
      .filter((c) => c.lightning)
      .map((c, i) => ({
        cellId: c.id,
        nextStrikeAt: 2.5 + i * 1.7 + Math.random() * 2,
        warnStart: -1,
        strikeX: c.x + c.width / 2,
        boltUntil: -1,
      })),
    turbPitch: 0,
    turbVy: 0,
    turbTimer: 0,
    shake: 0,
    predators: createPredatorStates(mission, saved?.boarded ?? {}),
  };
}

export function toSavedRuntime(rt: MissionRuntime): SavedRuntime {
  return {
    boarded: { ...rt.boarded },
    passengers: rt.passengers,
    delivered: rt.delivered,
    lightningHits: rt.lightningHits,
  };
}

export function getCapacity(mission: MissionConfig): number {
  return mission.capacity ?? DEFAULT_CAPACITY;
}

export function isRescueObjective(obj: MissionObjective): boolean {
  return obj.type === 'rescue' || obj.type === 'raft';
}

export function missionHasRescue(mission: MissionConfig): boolean {
  return mission.objectives.some(isRescueObjective);
}

export function getTotalSurvivors(mission: MissionConfig): number {
  return mission.objectives
    .filter(isRescueObjective)
    .reduce((sum, o) => sum + (o.survivors ?? 0), 0);
}

/** Survivors still waiting at a Rescue Site. */
export function getSiteRemaining(obj: MissionObjective, rt: MissionRuntime): number {
  return Math.max(0, (obj.survivors ?? 0) - (rt.boarded[obj.id] ?? 0));
}

export function getStormCellsAt(mission: MissionConfig, x: number, y: number): StormCell[] {
  return (mission.stormCells ?? []).filter(
    (c) => x >= c.x && x <= c.x + c.width && y >= c.y && y <= c.y + c.height
  );
}

/** 1 = perfectly clear, lower = Rain / Ash Cloud / snow hide the view. */
export function getVisibility(mission: MissionConfig, x: number, y: number): number {
  let loss = (mission.rain ?? 0) * 0.28;
  for (const c of getStormCellsAt(mission, x, y)) {
    loss = Math.max(loss, c.intensity * (c.kind === 'storm' ? 0.55 : 0.7));
  }
  return Math.max(0.25, 1 - loss);
}

/** Braking/rolling friction multiplier on the ground at x (1 = dry). */
export function getRunwayGrip(mission: MissionConfig, x: number): number {
  let grip = 1;
  if (mission.icyRunways) grip = Math.min(grip, 0.42);
  if (mission.rain) grip = Math.min(grip, 1 - 0.38 * mission.rain);
  for (const c of mission.stormCells ?? []) {
    if (c.kind === 'storm' && x >= c.x && x <= c.x + c.width) {
      grip = Math.min(grip, 1 - 0.4 * c.intensity);
    }
  }
  return grip;
}

/** Which payload the drop button releases: the nearest open drop-type objective decides. */
export function getDropKind(mission: MissionConfig, x: number, completedIds: Set<string>): DropKind {
  let best: MissionObjective | null = null;
  for (const o of mission.objectives) {
    if (o.type !== 'drop' && o.type !== 'fire' && o.type !== 'raft') continue;
    if (completedIds.has(o.id)) continue;
    if (!best || Math.abs(o.x - x) < Math.abs(best.x - x)) best = o;
  }
  const t = best?.type ?? mission.objectives.find((o) => o.type === 'fire' || o.type === 'raft' || o.type === 'drop')?.type;
  return t === 'fire' ? 'water' : t === 'raft' ? 'raft' : 'crate';
}

/** Where the off-screen guide arrow points next. */
export function getGuideTarget(
  mission: MissionConfig,
  rt: MissionRuntime,
  completedIds: Set<string>
): GuideTarget {
  const capacity = getCapacity(mission);
  const landing: GuideTarget = {
    x: (mission.landingRunway.xStart + mission.landingRunway.xEnd) * 0.5,
    y: mission.landingRunway.y + 90,
    label: 'مدرج الهبوط',
    color: '#10B981',
  };

  // Full plane: head to the Hospital Strip (or the final runway) to unload.
  if (rt.passengers >= capacity && capacity < DEFAULT_CAPACITY) {
    const h = mission.hospitalRunway;
    if (h) {
      return { x: (h.xStart + h.xEnd) * 0.5, y: h.y + 90, label: h.name, color: '#F87171' };
    }
    return landing;
  }

  const next = mission.objectives.find((o) => !completedIds.has(o.id));
  if (!next) return landing;
  const groundType = next.type === 'drop' || next.type === 'fire' || next.type === 'raft';
  return {
    x: next.x,
    y: groundType ? next.y + 180 : next.type === 'rescue' ? next.y + 70 : next.y,
    label: next.label,
    color: next.type === 'rescue' || next.type === 'raft' ? '#FB923C' : '#F59E0B',
  };
}

export function getRescueHudInfo(
  mission: MissionConfig,
  rt: MissionRuntime,
  elapsedTime: number,
  onGroundStoppedAtStripKind: 'rescue' | 'hospital' | null
): RescueHudInfo {
  return {
    hasRescue: missionHasRescue(mission),
    passengers: rt.passengers,
    capacity: getCapacity(mission),
    delivered: rt.delivered,
    totalSurvivors: getTotalSurvivors(mission),
    boardProgress: onGroundStoppedAtStripKind === 'rescue' && rt.boardTimer > 0 ? Math.min(1, rt.boardTimer / BOARD_TIME) : -1,
    unloadProgress: onGroundStoppedAtStripKind === 'hospital' && rt.unloadTimer > 0 ? Math.min(1, rt.unloadTimer / UNLOAD_TIME) : -1,
    deadlineLeft: mission.rescueDeadline != null ? Math.max(0, mission.rescueDeadline - elapsedTime) : null,
    engineOut: rt.engineOutTimer > 0,
    lightningHits: rt.lightningHits,
    predator: getPredatorHud(mission, rt),
  };
}

export { getStripAt };
