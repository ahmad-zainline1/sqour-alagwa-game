import {
  AircraftState,
  ControlInput,
  DroppedPayload,
  FlightPhase,
  LandingReport,
  MissionConfig,
  MissionObjective,
  MissionRuntime,
  Particle,
  PredatorKind,
} from '../types/game';
import {
  BOARD_TIME,
  ENGINE_OUT_TIME,
  getCapacity,
  getRunwayGrip,
  getSiteRemaining,
  getStormCellsAt,
  isRescueObjective,
  LIGHTNING_BOLT_TIME,
  LIGHTNING_STRIKE_RADIUS,
  LIGHTNING_WARN_TIME,
  missionHasRescue,
  UNLOAD_TIME,
} from './runtime';
import { getStripAt, getTerrainHeight } from './terrain';
import { getCatchReason, getChaseStartNotice, getScareNotice, stepPredators } from './predators';

const WORLD_SPEED_FACTOR = 0.65; // Converts km/h to world meters/sec
const MAX_PITCH = 0.72; // ~41 deg
const MIN_PITCH = -0.68; // ~-39 deg
const STALL_SPEED = 108; // km/h
const LIFTOFF_SPEED = 138; // km/h

export function createInitialAircraft(mission: MissionConfig): AircraftState {
  return {
    x: mission.departureRunway.xStart + 110,
    y: mission.departureRunway.y,
    vx: 0,
    vy: 0,
    speed: 0,
    throttle: 0,
    pitch: 0,
    facing: 1,
    gearDown: true,
    onGround: true,
    braking: false,
    fuel: 100,
    propAngle: 0,
    stallWarning: false,
    lowAltWarning: false,
    touchdownSpeed: null,
    touchdownRate: null,
  };
}

/** Why an attempt failed: a physical crash, or a rule such as the Rescue Deadline running out. */
export type FailKind = 'crash' | 'deadline' | 'predator';

export interface PhysicsStepResult {
  aircraft: AircraftState;
  phase: FlightPhase;
  crashReason: string | null;
  /** Set together with crashReason. Only 'crash' gets explosion effects. */
  failKind: FailKind | null;
  victoryReport: LandingReport | null;
  newlyCompletedObjectiveIds: string[];
  justTouchedDown: boolean;
  /** The wheels left the runway this step. */
  justLifted: boolean;
  noticeText: string | null;
  lightningHit: boolean;
  rescueUpdated: boolean;
  /** A Predator started chasing this step (its kind), for the growl. */
  predatorChaseStarted: PredatorKind | null;
  /** A low pass scared a Predator off this step. */
  predatorScared: boolean;
}

export function isOnRunway(
  x: number,
  runway: { xStart: number; xEnd: number }
): boolean {
  return x >= runway.xStart && x <= runway.xEnd;
}

export function computeLandingReport(
  mission: MissionConfig,
  aircraft: AircraftState,
  elapsedTime: number,
  attemptsUsed: number,
  runtime?: MissionRuntime
): LandingReport {
  const tdSpeed = aircraft.touchdownSpeed ?? 155;
  const tdRate = Math.abs(aircraft.touchdownRate ?? 18);

  let ratingLabel = 'هبوط آمن';
  let smoothnessBonus = 300;
  if (tdSpeed <= mission.maxSafeLandingSpeed - 35 && tdRate <= 24) {
    ratingLabel = 'هبوط مثالي';
    smoothnessBonus = 800;
  } else if (tdSpeed <= mission.maxSafeLandingSpeed - 15 && tdRate <= 38) {
    ratingLabel = 'هبوط ممتاز';
    smoothnessBonus = 550;
  }

  const difficultyMultiplier =
    mission.difficulty === 'expert'
      ? 1.8
      : mission.difficulty === 'hard'
        ? 1.5
        : mission.difficulty === 'medium'
          ? 1.25
          : 1;
  const fuelBonus = Math.round(aircraft.fuel * 8);
  const attemptBonus = Math.max(0, (mission.maxAttempts - attemptsUsed) * 200);
  const hasRescue = missionHasRescue(mission);
  const delivered = runtime?.delivered ?? 0;
  const deadlineLeft =
    mission.rescueDeadline != null ? Math.max(0, mission.rescueDeadline - elapsedTime) : 0;
  const rescueBonus = hasRescue ? delivered * 150 + Math.round(deadlineLeft * 10) : 0;
  const lightningHits = runtime?.lightningHits ?? 0;
  const rawScore = Math.round(
    (1000 + smoothnessBonus + fuelBonus + attemptBonus + rescueBonus) * difficultyMultiplier
  );

  let stars: 1 | 2 | 3 = 1;
  if (ratingLabel === 'هبوط مثالي' && attemptsUsed <= 1) {
    stars = 3;
  } else if (ratingLabel !== 'هبوط آمن' || attemptsUsed <= 2) {
    stars = 2;
  }
  if (ratingLabel === 'هبوط ممتاز' && attemptsUsed === 1 && aircraft.fuel >= 25) {
    stars = 3;
  }
  // More than two Lightning Strikes rules out a perfect rating
  if (lightningHits > 2 && stars === 3) {
    stars = 2;
  }

  return {
    ratingLabel,
    stars,
    score: rawScore,
    touchdownSpeed: Math.round(tdSpeed),
    fuelRemaining: Math.round(aircraft.fuel),
    elapsedTime: Math.round(elapsedTime),
    attemptsUsed,
    survivorsRescued: hasRescue ? delivered : undefined,
    rescueBonus: hasRescue ? rescueBonus : undefined,
    lightningHits: lightningHits > 0 ? lightningHits : undefined,
  };
}

export function stepFlightPhysics(
  mission: MissionConfig,
  prev: AircraftState,
  input: ControlInput,
  objectives: MissionObjective[],
  completedIds: Set<string>,
  payloads: DroppedPayload[],
  particles: Particle[],
  dt: number,
  elapsedTime: number,
  attemptsUsed: number,
  rt: MissionRuntime
): PhysicsStepResult {
  const plane: AircraftState = { ...prev };
  const newlyCompletedObjectiveIds: string[] = [];
  let crashReason: string | null = null;
  let victoryReport: LandingReport | null = null;
  let justTouchedDown = false;
  let justLifted = false;
  let deadlineFailed = false;
  let predatorFailed = false;
  let predatorChaseStarted: PredatorKind | null = null;
  let predatorScared = false;
  let noticeText: string | null = null;
  let lightningHit = false;
  let rescueUpdated = false;
  const capacity = getCapacity(mission);
  const perf = mission.perf; // Upgrades (undefined = Stock Plane)

  rt.clock += dt;
  if (rt.engineOutTimer > 0) rt.engineOutTimer = Math.max(0, rt.engineOutTimer - dt);
  const engineOut = rt.engineOutTimer > 0;

  // 1. Throttle control
  const throttleRate = 62; // % per second
  if (input.throttleUp && plane.fuel > 0) {
    plane.throttle = Math.min(100, plane.throttle + throttleRate * dt);
  }
  if (input.throttleDown) {
    plane.throttle = Math.max(0, plane.throttle - throttleRate * dt);
  }
  if (plane.fuel <= 0) {
    plane.throttle = 0;
  }

  plane.braking = input.brake;

  // Engine stops for a moment after a Lightning Strike
  const thrust = engineOut ? 0 : plane.throttle;

  // 2. Fuel consumption
  if (!plane.onGround || plane.throttle > 8) {
    const drain =
      mission.fuelDrainRate * (0.18 + (plane.throttle / 100) * 0.82) * dt;
    plane.fuel = Math.max(0, plane.fuel - drain);
  }

  // 3. Propeller spin
  plane.propAngle =
    (plane.propAngle + (0.25 + (thrust / 100) * 1.4 + plane.speed * 0.005) * dt * 28) %
    (Math.PI * 2);

  const onDepRunway = isOnRunway(plane.x, mission.departureRunway);
  const onLandRunway = isOnRunway(plane.x, mission.landingRunway);
  const onAnyRunway = getStripAt(mission, plane.x) !== null;

  // 4. Wind calculation
  let windX = mission.windBaseX;
  let windY = 0;
  if (!plane.onGround) {
    for (const wz of mission.windZones) {
      if (
        plane.x >= wz.x &&
        plane.x <= wz.x + wz.width &&
        plane.y >= wz.y &&
        plane.y <= wz.y + wz.height
      ) {
        windX += wz.forceX;
        windY += wz.forceY;
      }
    }
  }

  // 4b. Turbulence inside Storm Cells
  let turbulence = 0;
  if (!plane.onGround) {
    for (const c of getStormCellsAt(mission, plane.x, plane.y)) {
      turbulence = Math.max(turbulence, c.turbulence);
    }
    turbulence *= perf?.turbulence ?? 1;
  }
  if (turbulence > 0) {
    rt.turbTimer -= dt;
    if (rt.turbTimer <= 0) {
      rt.turbTimer = 0.3 + Math.random() * 0.4;
      rt.turbPitch = (Math.random() - 0.5) * 1.5 * turbulence;
      rt.turbVy = (Math.random() - 0.5) * 100 * turbulence;
    }
    rt.shake = Math.max(rt.shake, turbulence);
  } else {
    rt.turbPitch = 0;
    rt.turbVy = 0;
  }
  rt.shake = Math.max(0, rt.shake - dt * 1.6);

  // 4c. Lightning cycle: warning flash, then the strike lands at strikeX
  for (const ls of rt.lightning) {
    const cell = mission.stormCells?.find((c) => c.id === ls.cellId);
    if (!cell) continue;
    if (ls.warnStart < 0 && rt.clock >= ls.nextStrikeAt) {
      ls.warnStart = rt.clock;
      const planeInCellX = plane.x >= cell.x - 150 && plane.x <= cell.x + cell.width + 150;
      if (planeInCellX && !plane.onGround && Math.random() < 0.55) {
        // Aim near where the plane is heading, so the pilot has to react
        const lead = plane.vx * LIGHTNING_WARN_TIME * (0.75 + Math.random() * 0.35);
        ls.strikeX = plane.x + lead;
      } else {
        ls.strikeX = cell.x + 60 + Math.random() * (cell.width - 120);
      }
      ls.strikeX = Math.max(cell.x + 30, Math.min(cell.x + cell.width - 30, ls.strikeX));
    } else if (ls.warnStart >= 0 && rt.clock >= ls.warnStart + LIGHTNING_WARN_TIME) {
      ls.boltUntil = rt.clock + LIGHTNING_BOLT_TIME;
      ls.warnStart = -1;
      ls.nextStrikeAt = rt.clock + 3.2 + Math.random() * 3.3;
      const underCellTop = plane.y <= cell.y + cell.height;
      if (
        !plane.onGround &&
        underCellTop &&
        Math.abs(plane.x - ls.strikeX) <= LIGHTNING_STRIKE_RADIUS
      ) {
        rt.engineOutTimer = ENGINE_OUT_TIME * (perf?.engineOut ?? 1);
        rt.lightningHits += 1;
        rt.shake = 1;
        lightningHit = true;
        noticeText = '⚡ صاعقة! توقف المحرك مؤقتاً — حافظ على ارتفاعك';
      }
    }
  }

  // 5. Ground vs Air Dynamics
  if (plane.onGround) {
    plane.stallWarning = false;
    plane.lowAltWarning = false;

    const targetGroundSpeed = thrust * 2.85 * (perf?.thrust ?? 1);
    const onCarrier = mission.landingRunway.isCarrier && onLandRunway;
    const grip = onCarrier
      ? Math.max(0.75, getRunwayGrip(mission, plane.x))
      : getRunwayGrip(mission, plane.x);
    if (plane.speed < targetGroundSpeed && !plane.braking) {
      plane.speed = Math.min(targetGroundSpeed, plane.speed + 92 * (perf?.thrust ?? 1) * dt);
    } else {
      const decel = plane.braking
        ? (onCarrier ? 165 : 115) * (perf?.brake ?? 1)
        : plane.throttle <= 12
          ? onCarrier
            ? 130
            : 68
          : 28;
      plane.speed = Math.max(0, plane.speed - decel * grip * dt);
    }

    // Pitch on runway for takeoff rotation
    if (input.pitchUp && plane.speed >= LIFTOFF_SPEED - 18) {
      plane.pitch = Math.min(0.28, plane.pitch + 1.15 * dt);
    } else if (input.pitchDown) {
      plane.pitch = Math.max(0, plane.pitch - 1.4 * dt);
    } else {
      // Settle nose gently toward level on ground
      plane.pitch = Math.max(0, plane.pitch - 0.9 * dt);
    }

    plane.vx = plane.facing * plane.speed * WORLD_SPEED_FACTOR;
    plane.vy = 0;
    plane.x += plane.vx * dt;

    // Check liftoff
    if (plane.speed >= LIFTOFF_SPEED && plane.pitch > 0.055) {
      plane.onGround = false;
      justLifted = true;
      plane.vy = Math.max(24, Math.sin(plane.pitch) * plane.speed * WORLD_SPEED_FACTOR);
      plane.y += plane.vy * dt + 2;
      plane.touchdownSpeed = null;
      plane.touchdownRate = null;
    } else {
      const newGroundY = getTerrainHeight(mission, plane.x);
      const stillOnAnyRunway = getStripAt(mission, plane.x) !== null;

      if (!stillOnAnyRunway) {
        if (plane.speed > 75) {
          crashReason =
            'تجاوزت نهاية المدرج قبل الإقلاع أو التوقف! تحكم بالسرعة والارتفاع مبكراً.';
        } else {
          // Gentle stop at runway edge if crawling slowly
          plane.x = prev.x;
          plane.speed = 0;
          plane.vx = 0;
        }
      } else {
        plane.y = newGroundY;
        // Refuel gently when parked on the departure runway or the Hospital Strip
        const parkedStrip = getStripAt(mission, plane.x);
        if (
          (parkedStrip?.kind === 'departure' || parkedStrip?.kind === 'hospital') &&
          plane.speed < 5 &&
          plane.fuel < 100
        ) {
          plane.fuel = Math.min(100, plane.fuel + 25 * dt);
        }
      }
    }
  } else {
    // AIRBORNE PHYSICS
    const pitchRate = 1.42; // rad/s
    if (input.pitchUp) {
      plane.pitch = Math.min(MAX_PITCH, plane.pitch + pitchRate * dt);
    } else if (input.pitchDown) {
      plane.pitch = Math.max(MIN_PITCH, plane.pitch - pitchRate * dt);
    } else {
      // Gentle aerodynamic trim toward slight level
      if (Math.abs(plane.pitch) < 0.02 && rt.turbPitch === 0) {
        plane.pitch = 0;
      } else {
        plane.pitch -= Math.sign(plane.pitch) * 0.14 * dt;
      }
    }

    // Target cruise speed based on throttle, pitch climb/dive, and gear drag
    const gearDrag = plane.gearDown ? 32 : 0;
    const brakeDrag = plane.braking ? 38 : 0;
    const climbGravity = -Math.sin(plane.pitch) * 115;
    const targetAirSpeed = Math.max(
      60,
      Math.min(
        400,
        58 + thrust * 3.2 * (perf?.thrust ?? 1) - gearDrag - brakeDrag + climbGravity
      )
    );

    // With the engine out the plane glides, so it loses speed more slowly
    const speedResponse = engineOut ? 0.45 : plane.speed < targetAirSpeed ? 0.95 : 1.15;
    plane.speed += (targetAirSpeed - plane.speed) * Math.min(1, speedResponse * dt);

    // Stall check
    plane.stallWarning = plane.speed < STALL_SPEED;
    let stallSink = 0;
    if (plane.stallWarning) {
      const deficit = (STALL_SPEED - plane.speed) / STALL_SPEED;
      stallSink = -55 * (0.4 + deficit * 1.4);
      plane.pitch = Math.max(MIN_PITCH * 0.7, plane.pitch - 0.55 * dt);
    }

    const worldSpd = plane.speed * WORLD_SPEED_FACTOR;
    plane.vx = Math.cos(plane.pitch) * worldSpd * plane.facing + windX * 0.35;
    if (rt.turbPitch !== 0) {
      plane.pitch = Math.max(MIN_PITCH, Math.min(MAX_PITCH, plane.pitch + rt.turbPitch * dt));
    }
    plane.vy =
      Math.sin(plane.pitch) * worldSpd + stallSink + windY * 0.45 + rt.turbVy * 0.5;

    plane.x += plane.vx * dt;
    plane.y += plane.vy * dt;

    // World ceiling clamp
    if (plane.y > mission.ceiling) {
      plane.y = mission.ceiling;
      if (plane.pitch > 0) plane.pitch = Math.max(-0.08, plane.pitch - 1.2 * dt);
      plane.vy = Math.min(0, plane.vy);
    }

    // World horizontal boundary auto-turnaround so players never fly off-map
    if (plane.x < 65) {
      plane.x = 65;
      plane.facing = 1;
      plane.pitch = Math.max(-0.1, Math.min(0.15, plane.pitch));
      noticeText = 'تم تعديل المسار تلقائياً للبقاء داخل المجال الجوي';
    } else if (plane.x > mission.worldWidth - 65) {
      plane.x = mission.worldWidth - 65;
      plane.facing = -1;
      plane.pitch = Math.max(-0.1, Math.min(0.15, plane.pitch));
      noticeText = 'تم تعديل المسار تلقائياً للبقاء داخل المجال الجوي';
    }

    const curGround = getTerrainHeight(mission, plane.x);
    const agl = plane.y - curGround;
    plane.lowAltWarning = agl < 52 && !onAnyRunway && plane.vy < -15;

    // Ground contact / landing check
    if (plane.y <= curGround + 2) {
      const touchedStrip = getStripAt(mission, plane.x);
      const touchedLand = touchedStrip?.kind === 'landing';

      if (touchedStrip) {
        const pitchDeg = (plane.pitch * 180) / Math.PI;
        if (!plane.gearDown) {
          crashReason = 'هبطت على المدرج بدون إنزال عجلات الهبوط!';
        } else if (plane.speed > mission.maxSafeLandingSpeed) {
          crashReason = `سرعة الهبوط كانت مرتفعة جداً (${Math.round(
            plane.speed
          )} كم/س). الحد الآمن ${mission.maxSafeLandingSpeed} كم/س.`;
        } else if (pitchDeg < -16 || pitchDeg > 24 || plane.vy < -68 - (perf?.sinkTolerance ?? 0)) {
          crashReason = 'زاوية الارتطام كانت حادة أو سرعة الهبوط العمودي مرتفعة جداً.';
        } else {
          // Safe touchdown!
          plane.onGround = true;
          plane.y = curGround;
          plane.touchdownSpeed = plane.speed;
          plane.touchdownRate = plane.vy;
          plane.vy = 0;
          plane.pitch = 0;
          justTouchedDown = true; // tire smoke comes from effects.ts

          if (touchedLand && completedIds.size < objectives.length) {
            noticeText = 'هبطت بنجاح لكن لم تكتمل كل المهام بعد — يمكنك الإقلاع مجدداً لإكمالها!';
          }
        }
      } else {
        if (mission.isOcean && curGround <= 34) {
          crashReason = 'سقطت الطائرة في مياه المحيط!';
        } else {
          crashReason = 'اصطدمت الطائرة بالتضاريس خارج المدرج!';
        }
      }
    }
  }

  // 6. Exhaust trail particles
  if (!crashReason && plane.throttle > 18 && Math.random() < 0.45) {
    particles.push({
      x: plane.x - plane.facing * 24,
      y: plane.y + 8 - Math.sin(plane.pitch) * 10,
      vx: -plane.facing * 18 + (Math.random() - 0.5) * 6,
      vy: (Math.random() - 0.5) * 8,
      life: 0.45,
      maxLife: 0.45,
      size: 2.5 + (plane.throttle / 100) * 3,
      color: 'rgba(241, 245, 249, 0.45)',
      kind: 'smoke',
    });
  }

  // 7. Objective Checks (Rings & Beacons auto-capture on fly-through)
  for (const obj of objectives) {
    if (completedIds.has(obj.id)) continue;
    if (obj.type === 'ring' || obj.type === 'beacon') {
      const dx = plane.x - obj.x;
      const dy = plane.y + 10 - obj.y;
      if (Math.hypot(dx, dy) <= obj.radius) {
        completedIds.add(obj.id);
        newlyCompletedObjectiveIds.push(obj.id);
      }
    }
  }

  // 8. Update Dropped Payloads (Crates & Water drops)
  for (let i = payloads.length - 1; i >= 0; i--) {
    const p = payloads[i];
    if (!p.active) continue;
    p.vy -= (p.kind === 'water' ? 135 : 68) * dt;
    if (p.kind !== 'water') {
      p.vy = Math.max(-55, p.vy); // Parachute terminal velocity
      p.vx *= 1 - 0.8 * dt;
    }
    p.x += p.vx * dt;
    p.y += p.vy * dt;

    // Check against uncompleted drop / fire objectives
    for (const obj of objectives) {
      if (completedIds.has(obj.id)) continue;
      if (
        (obj.type === 'drop' && p.kind === 'crate') ||
        (obj.type === 'fire' && p.kind === 'water') ||
        (obj.type === 'raft' && p.kind === 'raft')
      ) {
        const dx = Math.abs(p.x - obj.x);
        const dy = Math.abs(p.y - (obj.y + 18));
        if (dx <= obj.radius * 1.15 && dy <= 55) {
          completedIds.add(obj.id);
          newlyCompletedObjectiveIds.push(obj.id);
          p.active = false;
          if (obj.type === 'raft') {
            rt.delivered += obj.survivors ?? 0;
            rescueUpdated = true;
            noticeText = `وصل قارب النجاة إلى ${obj.label} — تم إنقاذ ${obj.survivors ?? 0} ناجين`;
          }

          for (let k = 0; k < 14; k++) {
            particles.push({
              x: obj.x + (Math.random() - 0.5) * 38,
              y: obj.y + 12,
              vx: (Math.random() - 0.5) * 45,
              vy: 18 + Math.random() * 40,
              life: 0.9,
              maxLife: 0.9,
              size: 5 + Math.random() * 6,
              color:
                obj.type === 'drop'
                  ? 'rgba(16, 185, 129, 0.85)'
                  : 'rgba(224, 242, 254, 0.85)',
              kind: 'steam',
            });
          }
          break;
        }
      }
    }

    const pGround = getTerrainHeight(mission, p.x);
    if (p.y <= pGround) {
      p.active = false;
      for (let k = 0; k < 6; k++) {
        particles.push({
          x: p.x,
          y: pGround + 3,
          vx: (Math.random() - 0.5) * 30,
          vy: 10 + Math.random() * 20,
          life: 0.4,
          maxLife: 0.4,
          size: 3.5,
          color:
            p.kind === 'water'
              ? 'rgba(125, 211, 252, 0.8)'
              : 'rgba(251, 191, 36, 0.8)',
          kind: p.kind === 'water' ? 'water' : 'smoke',
        });
      }
    }
  }

  // Prune inactive payloads
  for (let i = payloads.length - 1; i >= 0; i--) {
    if (!payloads[i].active) payloads.splice(i, 1);
  }

  // 9. Update Particles
  for (let i = particles.length - 1; i >= 0; i--) {
    const pt = particles[i];
    pt.x += pt.vx * dt;
    pt.y += pt.vy * dt;
    pt.life -= dt;
    if (pt.life <= 0) {
      particles.splice(i, 1);
    }
  }

  // 9b. Rescue: board Survivors at Rescue Sites, unload at the Hospital Strip
  const stoppedStrip =
    !crashReason && plane.onGround && plane.speed < 6 ? getStripAt(mission, plane.x) : null;
  if (stoppedStrip?.kind === 'rescue' && stoppedStrip.objective) {
    const site = stoppedStrip.objective;
    const remaining = getSiteRemaining(site, rt);
    if (remaining > 0 && !completedIds.has(site.id)) {
      if (rt.passengers >= capacity) {
        if (rt.boardTimer === 0) {
          noticeText = 'الطائرة ممتلئة — أنزل الناجين في مهبط المستشفى أولاً';
          rt.boardTimer = -1;
        }
      } else if (rt.boardTimer >= 0) {
        rt.boardTimer += dt;
        if (rt.boardTimer >= BOARD_TIME) {
          const n = Math.min(remaining, capacity - rt.passengers);
          rt.boarded[site.id] = (rt.boarded[site.id] ?? 0) + n;
          rt.passengers += n;
          rt.boardTimer = 0;
          rescueUpdated = true;
          if (remaining - n <= 0) {
            completedIds.add(site.id);
            newlyCompletedObjectiveIds.push(site.id);
            noticeText = `صعد ${n} ناجين من ${site.label} — أقلع الآن!`;
          } else {
            rt.boardTimer = -1;
            noticeText = `صعد ${n} ناجين وبقي ${remaining - n} — الطائرة ممتلئة، توجه لمهبط المستشفى`;
          }
        }
      }
    }
  } else {
    rt.boardTimer = 0;
  }
  const unloadHere = stoppedStrip?.kind === 'hospital' || stoppedStrip?.kind === 'landing';
  if (unloadHere && rt.passengers > 0) {
    rt.unloadTimer += dt;
    if (rt.unloadTimer >= UNLOAD_TIME) {
      const placeName =
        stoppedStrip?.kind === 'hospital'
          ? mission.hospitalRunway?.name ?? 'المستشفى'
          : mission.landingRunway.name;
      noticeText = `تم إنزال ${rt.passengers} ناجين في ${placeName}`;
      rt.delivered += rt.passengers;
      rt.passengers = 0;
      rt.unloadTimer = 0;
      rescueUpdated = true;
    }
  } else {
    rt.unloadTimer = 0;
  }

  // 9b2. Predators close in on Survivors still waiting at their Rescue Site
  if (!crashReason && rt.predators.length > 0) {
    const pe = stepPredators(mission, rt, plane, completedIds, dt);
    if (pe.started) {
      predatorChaseStarted = pe.started.kind;
      noticeText = getChaseStartNotice(mission, pe.started);
    }
    if (pe.scared) {
      predatorScared = true;
      noticeText = getScareNotice(pe.scared);
    }
    if (pe.caught) {
      crashReason = getCatchReason(mission, pe.caught);
      predatorFailed = true;
    }
  }

  // 9c. Rescue Deadline
  if (
    !crashReason &&
    mission.rescueDeadline != null &&
    elapsedTime > mission.rescueDeadline &&
    objectives.some((o) => isRescueObjective(o) && !completedIds.has(o.id))
  ) {
    crashReason = 'انتهت مهلة الإنقاذ! لم يتم إجلاء جميع الناجين في الوقت المحدد.';
    deadlineFailed = true;
  }

  // 10. Determine Phase & Check Victory
  const allDone = completedIds.size >= objectives.length;
  let phase: FlightPhase = 'MISSION';
  if (plane.onGround && onDepRunway && !allDone && elapsedTime < 15) {
    phase = 'TAKEOFF';
  } else if (plane.onGround && onDepRunway && !allDone) {
    phase = 'TAKEOFF';
  } else if (allDone) {
    phase = 'APPROACH';
  }

  if (
    !crashReason &&
    allDone &&
    plane.onGround &&
    isOnRunway(plane.x, mission.landingRunway) &&
    plane.speed <= 14
  ) {
    plane.speed = 0;
    plane.vx = 0;
    phase = 'LANDED';
    if (rt.passengers > 0) {
      rt.delivered += rt.passengers;
      rt.passengers = 0;
      rescueUpdated = true;
    }
    victoryReport = computeLandingReport(mission, plane, elapsedTime, attemptsUsed, rt);
  }

  return {
    aircraft: plane,
    phase,
    crashReason,
    failKind: crashReason
      ? predatorFailed
        ? 'predator'
        : deadlineFailed
          ? 'deadline'
          : 'crash'
      : null,
    victoryReport,
    newlyCompletedObjectiveIds,
    justTouchedDown,
    justLifted,
    noticeText,
    lightningHit,
    rescueUpdated,
    predatorChaseStarted,
    predatorScared,
  };
}
