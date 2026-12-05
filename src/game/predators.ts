import {
  AircraftState,
  MissionConfig,
  MissionObjective,
  MissionRuntime,
  PredatorKind,
  PredatorState,
} from '../types/game';
import { getTerrainHeight } from './terrain';

/* Predator rules: the chase, the Scare and the catch. Single-player only. */

/** The chase starts when the plane is this close (horizontally) to the Rescue Site. */
export const CHASE_TRIGGER_DISTANCE = 1300;
/** A Scare needs the plane airborne and at most this high above the ground… */
export const SCARE_ALTITUDE = 120;
/** …and at most this far, horizontally, from the Predator. */
export const SCARE_RADIUS = 160;
/** How long a Scare drives the Predator back. */
export const SCARE_DURATION = 4;
/** After a Scare ends, the Predator can't be scared again for this long. */
export const SCARE_COOLDOWN = 2.5;
/** The Predator reaches the Survivors when it is this close to them. */
export const CATCH_DISTANCE = 8;
/** Length of the pounce animation, in seconds. */
export const POUNCE_TIME = 1.2;

/** Default chase speeds (world units/s): the kinds differ only in look and speed. */
export const PREDATOR_SPEED: Record<PredatorKind, number> = {
  lion: 46,
  wolves: 38,
  hyena: 34,
  crocodile: 22,
};

interface PredatorText {
  approach: string;
  fled: string;
  reached: string;
}

export const PREDATOR_TEXT: Record<PredatorKind, PredatorText> = {
  lion: { approach: 'الأسد يقترب من الناجين!', fled: 'هرب الأسد!', reached: 'وصل الأسد إلى' },
  wolves: { approach: 'الذئاب تقترب من الناجين!', fled: 'هربت الذئاب!', reached: 'وصلت الذئاب إلى' },
  crocodile: { approach: 'التمساح يقترب من الناجين!', fled: 'هرب التمساح!', reached: 'وصل التمساح إلى' },
  hyena: { approach: 'الضباع تقترب من الناجين!', fled: 'هربت الضباع!', reached: 'وصلت الضباع إلى' },
};

/** World x of the Survivor group: they wait beside the flag at the start of the strip. */
export function getSurvivorGroupX(site: MissionObjective): number {
  return site.x - site.radius + 60;
}

function findSite(mission: MissionConfig, siteId: string): MissionObjective | undefined {
  return mission.objectives.find((o) => o.id === siteId);
}

function siteRemaining(site: MissionObjective, boarded: Record<string, number>): number {
  return Math.max(0, (site.survivors ?? 0) - (boarded[site.id] ?? 0));
}

/** Away from the Survivors, toward (and past) where the Predator started. */
function awayDir(p: PredatorState, groupX: number): 1 | -1 {
  return p.startX >= groupX ? 1 : -1;
}

/**
 * Fresh Predator states. Predators at sites that still hold Survivors wait at their
 * start; the rest have already given up (used when restoring a checkpoint too).
 */
export function createPredatorStates(
  mission: MissionConfig,
  boarded: Record<string, number>
): PredatorState[] {
  return (mission.predators ?? []).map((cfg) => {
    const site = findSite(mission, cfg.siteId);
    const groupX = site ? getSurvivorGroupX(site) : cfg.startX;
    const open = site ? siteRemaining(site, boarded) > 0 : false;
    return {
      id: cfg.id,
      siteId: cfg.siteId,
      kind: cfg.kind,
      startX: cfg.startX,
      speed: cfg.speed,
      x: cfg.startX,
      facing: groupX >= cfg.startX ? 1 : -1,
      status: open ? 'waiting' : 'gaveUp',
      scaredUntil: 0,
      scareCooldownUntil: 0,
      chaseDistance: Math.max(1, Math.abs(groupX - cfg.startX)),
      catchAnim: 0,
    };
  });
}

export interface PredatorStepEvents {
  started: PredatorState | null;
  scared: PredatorState | null;
  caught: PredatorState | null;
}

/** Moves every Predator one physics step. Call only while the attempt is still running. */
export function stepPredators(
  mission: MissionConfig,
  rt: MissionRuntime,
  plane: AircraftState,
  completedIds: Set<string>,
  dt: number
): PredatorStepEvents {
  const events: PredatorStepEvents = { started: null, scared: null, caught: null };
  if (rt.predators.length === 0) return events;
  const agl = plane.y - getTerrainHeight(mission, plane.x);
  const canScare = !plane.onGround && agl <= SCARE_ALTITUDE;

  for (const p of rt.predators) {
    if (p.status === 'caught') continue;
    const site = findSite(mission, p.siteId);
    if (!site) continue;
    const groupX = getSurvivorGroupX(site);
    const open = siteRemaining(site, rt.boarded) > 0 && !completedIds.has(site.id);

    if (!open && p.status !== 'gaveUp') {
      p.status = 'gaveUp';
    }

    switch (p.status) {
      case 'waiting': {
        if (Math.abs(plane.x - site.x) <= CHASE_TRIGGER_DISTANCE) {
          p.status = 'chasing';
          p.chaseDistance = Math.max(1, Math.abs(groupX - p.x));
          events.started = events.started ?? p;
        }
        break;
      }
      case 'chasing': {
        const dir: 1 | -1 = groupX >= p.x ? 1 : -1;
        p.facing = dir;
        p.x += dir * p.speed * dt;
        if (canScare && rt.clock >= p.scareCooldownUntil && Math.abs(plane.x - p.x) <= SCARE_RADIUS) {
          p.status = 'scared';
          p.scaredUntil = rt.clock + SCARE_DURATION;
          events.scared = events.scared ?? p;
        } else if (Math.abs(groupX - p.x) <= CATCH_DISTANCE || (groupX - p.x) * dir < 0) {
          p.x = groupX - dir * CATCH_DISTANCE;
          p.status = 'caught';
          p.catchAnim = 0;
          events.caught = events.caught ?? p;
        }
        break;
      }
      case 'scared': {
        const away = awayDir(p, groupX);
        p.facing = away;
        // Run back, but not much further than where it started
        const limit = p.startX + away * 200;
        if ((limit - p.x) * away > 0) p.x += away * p.speed * 1.1 * dt;
        if (rt.clock >= p.scaredUntil) {
          p.status = 'chasing';
          p.scareCooldownUntil = rt.clock + SCARE_COOLDOWN;
        }
        break;
      }
      case 'gaveUp': {
        const away = awayDir(p, groupX);
        p.facing = away;
        p.x += away * p.speed * 0.5 * dt;
        break;
      }
    }
  }
  return events;
}

/** Visual only: advances the pounce animation, also while the crash screen is pending. */
export function advancePredatorVisuals(rt: MissionRuntime, dt: number): void {
  for (const p of rt.predators) {
    if (p.status === 'caught') p.catchAnim += dt;
  }
}

/** True once a Predator has reached this site's Survivors. */
export function isSiteCaught(rt: MissionRuntime, siteId: string): boolean {
  return rt.predators.some((p) => p.siteId === siteId && p.status === 'caught');
}

export function getCatchReason(mission: MissionConfig, p: PredatorState): string {
  const site = findSite(mission, p.siteId);
  return `${PREDATOR_TEXT[p.kind].reached} الناجين في ${site?.label ?? 'موقع الإنقاذ'} قبل إجلائهم! اهبط أسرع، أو حلّق منخفضاً فوقه لإخافته.`;
}

export function getChaseStartNotice(mission: MissionConfig, p: PredatorState): string {
  const site = findSite(mission, p.siteId);
  return `🐾 ${PREDATOR_TEXT[p.kind].approach} أسرع إلى ${site?.label ?? 'موقع الإنقاذ'}`;
}

export function getScareNotice(p: PredatorState): string {
  return `${PREDATOR_TEXT[p.kind].fled} عُد إلى الناجين بسرعة قبل أن يرجع`;
}

export interface PredatorHudInfo {
  kind: PredatorKind;
  label: string;
  progress: number; // 0 = just started, 1 = at the Survivors
  scared: boolean;
}

/** The most urgent chase, for the HUD, or null when no Predator is chasing. */
export function getPredatorHud(mission: MissionConfig, rt: MissionRuntime): PredatorHudInfo | null {
  let best: PredatorHudInfo | null = null;
  let bestTime = Infinity;
  for (const p of rt.predators) {
    if (p.status !== 'chasing' && p.status !== 'scared') continue;
    const site = findSite(mission, p.siteId);
    if (!site) continue;
    const dist = Math.abs(getSurvivorGroupX(site) - p.x);
    const time = dist / p.speed + (p.status === 'scared' ? 100 : 0);
    if (time < bestTime) {
      bestTime = time;
      best = {
        kind: p.kind,
        label: p.status === 'scared' ? PREDATOR_TEXT[p.kind].fled : PREDATOR_TEXT[p.kind].approach,
        progress: Math.max(0, Math.min(1, 1 - dist / p.chaseDistance)),
        scared: p.status === 'scared',
      };
    }
  }
  return best;
}
