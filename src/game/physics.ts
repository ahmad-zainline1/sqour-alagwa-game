import { getTerrainHeight } from '../data/missions';
import {
  AircraftState,
  ControlInput,
  DroppedPayload,
  FlightPhase,
  LandingReport,
  MissionConfig,
  MissionObjective,
  Particle,
} from '../types/game';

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

export interface PhysicsStepResult {
  aircraft: AircraftState;
  phase: FlightPhase;
  crashReason: string | null;
  victoryReport: LandingReport | null;
  newlyCompletedObjectiveIds: string[];
  justTouchedDown: boolean;
  noticeText: string | null;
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
  attemptsUsed: number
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
    mission.difficulty === 'hard' ? 1.5 : mission.difficulty === 'medium' ? 1.25 : 1;
  const fuelBonus = Math.round(aircraft.fuel * 8);
  const attemptBonus = Math.max(0, (mission.maxAttempts - attemptsUsed) * 200);
  const rawScore = Math.round(
    (1000 + smoothnessBonus + fuelBonus + attemptBonus) * difficultyMultiplier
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

  return {
    ratingLabel,
    stars,
    score: rawScore,
    touchdownSpeed: Math.round(tdSpeed),
    fuelRemaining: Math.round(aircraft.fuel),
    elapsedTime: Math.round(elapsedTime),
    attemptsUsed,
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
  attemptsUsed: number
): PhysicsStepResult {
  const plane: AircraftState = { ...prev };
  const newlyCompletedObjectiveIds: string[] = [];
  let crashReason: string | null = null;
  let victoryReport: LandingReport | null = null;
  let justTouchedDown = false;
  let noticeText: string | null = null;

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

  // 2. Fuel consumption
  if (!plane.onGround || plane.throttle > 8) {
    const drain =
      mission.fuelDrainRate * (0.18 + (plane.throttle / 100) * 0.82) * dt;
    plane.fuel = Math.max(0, plane.fuel - drain);
  }

  // 3. Propeller spin
  plane.propAngle =
    (plane.propAngle + (0.25 + (plane.throttle / 100) * 1.4 + plane.speed * 0.005) * dt * 28) %
    (Math.PI * 2);

  const onDepRunway = isOnRunway(plane.x, mission.departureRunway);
  const onLandRunway = isOnRunway(plane.x, mission.landingRunway);
  const onAnyRunway = onDepRunway || onLandRunway;
  const groundY = getTerrainHeight(mission, plane.x);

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

  // 5. Ground vs Air Dynamics
  if (plane.onGround) {
    plane.stallWarning = false;
    plane.lowAltWarning = false;

    const targetGroundSpeed = plane.throttle * 2.85;
    if (plane.speed < targetGroundSpeed && !plane.braking) {
      plane.speed = Math.min(targetGroundSpeed, plane.speed + 92 * dt);
    } else {
      const decel = plane.braking
        ? mission.landingRunway.isCarrier && onLandRunway
          ? 165
          : 115
        : plane.throttle <= 12
          ? mission.landingRunway.isCarrier && onLandRunway
            ? 130
            : 68
          : 28;
      plane.speed = Math.max(0, plane.speed - decel * dt);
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
      plane.vy = Math.max(24, Math.sin(plane.pitch) * plane.speed * WORLD_SPEED_FACTOR);
      plane.y += plane.vy * dt + 2;
      plane.touchdownSpeed = null;
      plane.touchdownRate = null;
    } else {
      const newGroundY = getTerrainHeight(mission, plane.x);
      const stillOnAnyRunway =
        isOnRunway(plane.x, mission.departureRunway) ||
        isOnRunway(plane.x, mission.landingRunway);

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
        // Refuel gently when parked on departure runway
        if (onDepRunway && plane.speed < 5 && plane.fuel < 100) {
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
      if (Math.abs(plane.pitch) < 0.02) {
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
        58 + plane.throttle * 3.2 - gearDrag - brakeDrag + climbGravity
      )
    );

    const speedResponse = plane.speed < targetAirSpeed ? 0.95 : 1.15;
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
    plane.vy = Math.sin(plane.pitch) * worldSpd + stallSink + windY * 0.45;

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
      const touchedDep = isOnRunway(plane.x, mission.departureRunway);
      const touchedLand = isOnRunway(plane.x, mission.landingRunway);

      if (touchedDep || touchedLand) {
        const pitchDeg = (plane.pitch * 180) / Math.PI;
        if (!plane.gearDown) {
          crashReason = 'هبطت على المدرج بدون إنزال عجلات الهبوط!';
        } else if (plane.speed > mission.maxSafeLandingSpeed) {
          crashReason = `سرعة الهبوط كانت مرتفعة جداً (${Math.round(
            plane.speed
          )} كم/س). الحد الآمن ${mission.maxSafeLandingSpeed} كم/س.`;
        } else if (pitchDeg < -16 || pitchDeg > 24 || plane.vy < -68) {
          crashReason = 'زاوية الارتطام كانت حادة أو سرعة الهبوط العمودي مرتفعة جداً.';
        } else {
          // Safe touchdown!
          plane.onGround = true;
          plane.y = curGround;
          plane.touchdownSpeed = plane.speed;
          plane.touchdownRate = plane.vy;
          plane.vy = 0;
          plane.pitch = 0;
          justTouchedDown = true;

          // Tire smoke burst
          for (let i = 0; i < 8; i++) {
            particles.push({
              x: plane.x + (Math.random() - 0.5) * 14,
              y: curGround + 3,
              vx: -plane.facing * (12 + Math.random() * 25),
              vy: 6 + Math.random() * 14,
              life: 0.55,
              maxLife: 0.55,
              size: 4 + Math.random() * 4,
              color: 'rgba(226, 232, 240, 0.7)',
              kind: 'smoke',
            });
          }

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
    p.vy -= (p.kind === 'crate' ? 68 : 135) * dt;
    if (p.kind === 'crate') {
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
        (obj.type === 'fire' && p.kind === 'water')
      ) {
        const dx = Math.abs(p.x - obj.x);
        const dy = Math.abs(p.y - (obj.y + 18));
        if (dx <= obj.radius * 1.15 && dy <= 55) {
          completedIds.add(obj.id);
          newlyCompletedObjectiveIds.push(obj.id);
          p.active = false;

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
                obj.type === 'fire'
                  ? 'rgba(224, 242, 254, 0.85)'
                  : 'rgba(16, 185, 129, 0.85)',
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
    victoryReport = computeLandingReport(mission, plane, elapsedTime, attemptsUsed);
  }

  return {
    aircraft: plane,
    phase,
    crashReason,
    victoryReport,
    newlyCompletedObjectiveIds,
    justTouchedDown,
    noticeText,
  };
}
