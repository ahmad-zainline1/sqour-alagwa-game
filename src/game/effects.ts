import { AircraftState, MissionConfig } from '../types/game';
import { getTerrainHeight } from './terrain';

/*
 * Takeoff, landing and crash effects: their own particles, screen shake and flash,
 * and the wreck left after a crash. Purely visual: nothing here changes the simulation.
 * World coordinates match physics (y is altitude, up is positive).
 */

type FxKind = 'dust' | 'spray' | 'tire' | 'brake' | 'spark' | 'debris' | 'fire' | 'smoke' | 'ember' | 'steam' | 'streak';

interface FxParticle {
  kind: FxKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  rot: number;
  spin: number;
  resting: boolean;
}

interface FxRing {
  x: number;
  y: number;
  r: number;
  maxR: number;
  life: number;
  maxLife: number;
  color: string;
}

export interface CrashSite {
  x: number;
  y: number; // ground height at the crash point
  facing: 1 | -1;
  pitch: number;
  inWater: boolean;
  at: number; // fx clock when it happened
}

export interface EffectsState {
  clock: number;
  particles: FxParticle[];
  rings: FxRing[];
  shake: number; // 0-1, decays
  flash: number; // 0-1 screen flash, decays
  crash: CrashSite | null;
  liftoffUntil: number;
  emitAcc: number;
}

const MAX_PARTICLES = 650;
/** How long the camera stays on the crash site before following the plane again (fx seconds). */
const CRASH_FOCUS_TIME = 2.6;
const FIRE_TIME = 6;
const SMOKE_TIME = 10;

export function createEffects(): EffectsState {
  return { clock: 0, particles: [], rings: [], shake: 0, flash: 0, crash: null, liftoffUntil: -1, emitAcc: 0 };
}

export function resetEffects(fx: EffectsState): void {
  fx.particles.length = 0;
  fx.rings.length = 0;
  fx.shake = 0;
  fx.flash = 0;
  fx.crash = null;
  fx.liftoffUntil = -1;
  fx.emitAcc = 0;
}

function rand(a: number, b: number): number {
  return a + Math.random() * (b - a);
}

function push(fx: EffectsState, p: Omit<FxParticle, 'rot' | 'spin' | 'resting'> & Partial<FxParticle>): void {
  if (fx.particles.length >= MAX_PARTICLES) fx.particles.shift();
  fx.particles.push({ rot: 0, spin: 0, resting: false, ...p });
}

/** Rain-wet surface at x (stage-wide Rain or a storm Storm Cell overhead), or a carrier deck at sea. */
function isWetAt(mission: MissionConfig, x: number): boolean {
  if ((mission.rain ?? 0) > 0.15) return true;
  for (const c of mission.stormCells ?? []) {
    if (c.kind === 'storm' && c.intensity > 0.15 && x >= c.x && x <= c.x + c.width) return true;
  }
  return false;
}

function isWaterAt(mission: MissionConfig, x: number): boolean {
  return !!mission.isOcean && getTerrainHeight(mission, x) <= 34;
}

/**
 * Call every simulated frame with the local plane: wheel dust or spray on the takeoff
 * roll, brake smoke, and wingtip streaks just after lift-off.
 */
export function trackPlane(fx: EffectsState, mission: MissionConfig, plane: AircraftState, dt: number): void {
  if (isPlaneWrecked(fx, plane)) return;
  const ground = getTerrainHeight(mission, plane.x);
  if (plane.onGround && plane.speed > 35) {
    const wet = isWetAt(mission, plane.x) || !!mission.landingRunway.isCarrier;
    const rate = (plane.speed / 160) * 34; // puffs per second
    fx.emitAcc += rate * dt;
    while (fx.emitAcc >= 1) {
      fx.emitAcc -= 1;
      push(fx, {
        kind: wet ? 'spray' : 'dust',
        x: plane.x - plane.facing * rand(4, 16),
        y: ground + rand(1, 4),
        vx: -plane.facing * rand(20, 60) * (plane.speed / 160),
        vy: wet ? rand(18, 46) : rand(4, 16),
        life: wet ? 0.55 : 0.9,
        maxLife: wet ? 0.55 : 0.9,
        size: wet ? rand(1.6, 3) : rand(4, 8),
      });
    }
  }
  if (plane.onGround && plane.braking && plane.speed > 30) {
    if (Math.random() < 0.6) {
      push(fx, {
        kind: 'brake',
        x: plane.x + rand(-6, 6),
        y: ground + 2,
        vx: -plane.facing * rand(10, 30),
        vy: rand(6, 16),
        life: 0.7,
        maxLife: 0.7,
        size: rand(3, 6),
      });
    }
  }
  if (!plane.onGround && fx.clock < fx.liftoffUntil) {
    const fade = (fx.liftoffUntil - fx.clock) / 0.9;
    for (const side of [-1, 1]) {
      if (Math.random() > 0.75 * fade) continue;
      push(fx, {
        kind: 'streak',
        x: plane.x - plane.facing * 6,
        y: plane.y + 10 + side * 9,
        vx: -plane.facing * rand(30, 50),
        vy: 0,
        life: 0.35,
        maxLife: 0.35,
        size: rand(10, 18),
      });
    }
  }
}

/** The wheels leave the runway: a burst of dust (or spray) and a short wingtip-streak window. */
export function spawnLiftoff(fx: EffectsState, mission: MissionConfig, plane: AircraftState): void {
  const ground = getTerrainHeight(mission, plane.x);
  const wet = isWetAt(mission, plane.x) || !!mission.landingRunway.isCarrier;
  for (let i = 0; i < 16; i++) {
    push(fx, {
      kind: wet ? 'spray' : 'dust',
      x: plane.x + rand(-18, 10) * plane.facing,
      y: ground + rand(1, 5),
      vx: -plane.facing * rand(10, 70),
      vy: rand(8, 40),
      life: rand(0.6, 1.1),
      maxLife: 1.1,
      size: wet ? rand(1.8, 3.2) : rand(5, 10),
    });
  }
  fx.rings.push({ x: plane.x, y: ground + 2, r: 6, maxR: 70, life: 0.5, maxLife: 0.5, color: wet ? '191, 219, 254' : '226, 214, 190' });
  fx.liftoffUntil = fx.clock + 0.9;
}

/** Touchdown hardness 0-1 from the vertical rate and how close the speed was to the safe limit. */
export function touchdownHardness(mission: MissionConfig, plane: AircraftState): number {
  const rate = Math.max(0, -(plane.touchdownRate ?? 0)) / 68;
  const speed = (plane.touchdownSpeed ?? plane.speed) / Math.max(1, mission.maxSafeLandingSpeed);
  return Math.max(0, Math.min(1, rate * 0.6 + Math.max(0, speed - 0.45) * 0.75));
}

/** Tire smoke on touchdown; more, plus sparks and a jolt, for a hard landing. */
export function spawnTouchdown(fx: EffectsState, mission: MissionConfig, plane: AircraftState, hardness: number): void {
  const ground = getTerrainHeight(mission, plane.x);
  const wet = isWetAt(mission, plane.x);
  const n = Math.round(8 + hardness * 16);
  for (let i = 0; i < n; i++) {
    push(fx, {
      kind: wet ? 'spray' : 'tire',
      x: plane.x + rand(-8, 8),
      y: ground + rand(1, 4),
      vx: -plane.facing * rand(15, 55) + rand(-8, 8),
      vy: wet ? rand(20, 55) : rand(6, 22),
      life: wet ? 0.6 : rand(0.8, 1.4),
      maxLife: wet ? 0.6 : 1.4,
      size: wet ? rand(1.8, 3.4) : rand(4, 9) * (0.8 + hardness * 0.6),
    });
  }
  if (hardness > 0.55) {
    for (let i = 0; i < Math.round(hardness * 14); i++) {
      push(fx, {
        kind: 'spark',
        x: plane.x + rand(-6, 6),
        y: ground + 2,
        vx: -plane.facing * rand(60, 160),
        vy: rand(20, 80),
        life: rand(0.25, 0.5),
        maxLife: 0.5,
        size: rand(1.2, 2.2),
      });
    }
  }
  fx.shake = Math.max(fx.shake, 0.12 + hardness * 0.45);
}

/** A physical crash (terrain, water or a bad touchdown): flash, explosion, debris, then fire and smoke. */
export function spawnCrash(fx: EffectsState, mission: MissionConfig, plane: AircraftState): void {
  const ground = getTerrainHeight(mission, plane.x);
  const inWater = isWaterAt(mission, plane.x);
  const y = Math.max(ground, Math.min(plane.y, ground + 6));
  fx.crash = { x: plane.x, y: ground, facing: plane.facing, pitch: plane.pitch, inWater, at: fx.clock };
  fx.shake = 1;
  fx.flash = inWater ? 0.45 : 0.9;
  fx.liftoffUntil = -1;

  const vxBias = plane.vx * 0.25;
  if (inWater) {
    for (let i = 0; i < 70; i++) {
      push(fx, {
        kind: 'spray',
        x: plane.x + rand(-20, 20),
        y: ground + rand(0, 6),
        vx: vxBias * 0.5 + rand(-90, 90),
        vy: rand(60, 230),
        life: rand(0.8, 1.6),
        maxLife: 1.6,
        size: rand(2, 4.5),
      });
    }
    fx.rings.push({ x: plane.x, y: ground + 1, r: 10, maxR: 160, life: 1.2, maxLife: 1.2, color: '224, 242, 254' });
    fx.rings.push({ x: plane.x, y: ground + 1, r: 4, maxR: 95, life: 1.6, maxLife: 1.6, color: '186, 230, 253' });
    return;
  }

  // Fireball
  for (let i = 0; i < 46; i++) {
    const a = rand(0, Math.PI);
    const s = rand(30, 150);
    push(fx, {
      kind: 'fire',
      x: plane.x + rand(-10, 10),
      y: y + rand(0, 12),
      vx: Math.cos(a) * s + vxBias * 0.3,
      vy: Math.sin(a) * s * 0.8,
      life: rand(0.5, 1.1),
      maxLife: 1.1,
      size: rand(9, 20),
    });
  }
  // Debris chunks
  for (let i = 0; i < 18; i++) {
    push(fx, {
      kind: 'debris',
      x: plane.x + rand(-12, 12),
      y: y + rand(4, 14),
      vx: vxBias + rand(-140, 140),
      vy: rand(70, 260),
      life: rand(4, 7),
      maxLife: 7,
      size: rand(3, 8),
      rot: rand(0, Math.PI * 2),
      spin: rand(-12, 12),
    });
  }
  // Sparks and embers
  for (let i = 0; i < 30; i++) {
    push(fx, {
      kind: 'spark',
      x: plane.x,
      y: y + 6,
      vx: rand(-220, 220),
      vy: rand(40, 260),
      life: rand(0.4, 0.9),
      maxLife: 0.9,
      size: rand(1.2, 2.4),
    });
  }
  fx.rings.push({ x: plane.x, y: y + 8, r: 10, maxR: 190, life: 0.55, maxLife: 0.55, color: '255, 237, 213' });
}

/** True while the camera should stay on the crash site rather than the plane. */
export function getCrashFocus(fx: EffectsState | null): { x: number; y: number } | null {
  if (!fx?.crash) return null;
  if (fx.clock - fx.crash.at > CRASH_FOCUS_TIME) return null;
  return { x: fx.crash.x, y: fx.crash.y + 40 };
}

/** The local plane is the wreck at the crash site, so the normal sprite must not be drawn. */
export function isPlaneWrecked(fx: EffectsState | null, plane: AircraftState): boolean {
  if (!fx?.crash) return false;
  return Math.abs(plane.x - fx.crash.x) < 40 && Math.abs(plane.y - fx.crash.y) < 60;
}

/** Advance all effects by dt (already scaled for slow motion). */
export function updateEffects(fx: EffectsState, mission: MissionConfig, dt: number): void {
  fx.clock += dt;
  fx.shake = Math.max(0, fx.shake - dt * 1.5);
  fx.flash = Math.max(0, fx.flash - dt * 2.6);

  // Burning wreck keeps feeding fire and a smoke column that leans with the wind
  const c = fx.crash;
  if (c) {
    const age = fx.clock - c.at;
    if (c.inWater) {
      if (age < 2.5 && Math.random() < 0.5) {
        push(fx, { kind: 'steam', x: c.x + rand(-12, 12), y: c.y + 2, vx: rand(-6, 6), vy: rand(14, 30), life: 1.6, maxLife: 1.6, size: rand(6, 11) });
      }
    } else {
      const fireK = Math.max(0, 1 - age / FIRE_TIME);
      const smokeK = Math.max(0, 1 - age / SMOKE_TIME);
      if (Math.random() < fireK * 0.95) {
        push(fx, { kind: 'fire', x: c.x + rand(-16, 16), y: c.y + rand(2, 8), vx: rand(-8, 8), vy: rand(30, 70), life: rand(0.4, 0.8), maxLife: 0.8, size: rand(6, 13) * (0.5 + fireK * 0.5) });
      }
      if (Math.random() < smokeK * 0.55) {
        push(fx, { kind: 'smoke', x: c.x + rand(-10, 10), y: c.y + rand(14, 24), vx: rand(-6, 6), vy: rand(26, 44), life: rand(2.6, 4), maxLife: 4, size: rand(9, 14) });
      }
      if (Math.random() < fireK * 0.25) {
        push(fx, { kind: 'ember', x: c.x + rand(-14, 14), y: c.y + 8, vx: rand(-20, 20), vy: rand(40, 90), life: rand(0.8, 1.5), maxLife: 1.5, size: rand(1, 1.8) });
      }
    }
  }

  const wind = mission.windBaseX ?? 0;
  for (let i = fx.particles.length - 1; i >= 0; i--) {
    const p = fx.particles[i];
    p.life -= dt;
    if (p.life <= 0) {
      fx.particles.splice(i, 1);
      continue;
    }
    if (p.resting) continue;
    switch (p.kind) {
      case 'debris':
      case 'spark':
      case 'spray': {
        p.vy -= (p.kind === 'spark' ? 260 : 330) * dt;
        p.vx *= 1 - 0.6 * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.rot += p.spin * dt;
        const g = getTerrainHeight(mission, p.x);
        if (p.y <= g) {
          if (p.kind === 'debris' && !isWaterAt(mission, p.x)) {
            p.y = g + p.size * 0.3;
            if (Math.abs(p.vy) > 80) {
              p.vy = -p.vy * 0.3;
              p.vx *= 0.5;
              p.spin *= 0.5;
            } else {
              p.resting = true;
            }
          } else {
            p.life = 0;
          }
        }
        break;
      }
      case 'fire':
      case 'ember':
        p.vy += 40 * dt;
        p.vx = p.vx * (1 - 2 * dt) + wind * 0.4 * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        break;
      case 'smoke':
      case 'steam':
        p.vx += (wind * 0.9 - p.vx * 0.4) * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.size += dt * (p.kind === 'smoke' ? 11 : 7);
        break;
      case 'streak':
        p.x += p.vx * dt;
        break;
      default:
        // dust, tire, brake: drift, slow down, rise a little and grow
        p.vx *= 1 - 1.6 * dt;
        p.vy *= 1 - 1.4 * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.size += dt * (p.kind === 'tire' ? 9 : 6);
    }
  }

  for (let i = fx.rings.length - 1; i >= 0; i--) {
    const r = fx.rings[i];
    r.life -= dt;
    if (r.life <= 0) {
      fx.rings.splice(i, 1);
      continue;
    }
    const t = 1 - r.life / r.maxLife;
    r.r = 6 + (r.maxR - 6) * (1 - (1 - t) * (1 - t));
  }
}

/** Camera shake in screen pixels for this frame. */
export function getEffectsShake(fx: EffectsState | null): number {
  return fx ? fx.shake * fx.shake * 18 : 0;
}

type ToScreen = (v: number) => number;

/** Wreck, smoke, dust and debris: drawn in the world, just before the aircraft sprites. */
export function drawEffectsWorld(
  ctx: CanvasRenderingContext2D,
  fx: EffectsState,
  toScreenX: ToScreen,
  toScreenY: ToScreen,
  zoom: number
): void {
  if (fx.crash && !fx.crash.inWater) drawWreck(ctx, fx.crash, fx.clock, toScreenX, toScreenY, zoom);

  for (const r of fx.rings) {
    const a = Math.max(0, r.life / r.maxLife);
    ctx.save();
    ctx.globalAlpha = a * 0.8;
    ctx.strokeStyle = `rgb(${r.color})`;
    ctx.lineWidth = Math.max(1, 4 * a * zoom);
    ctx.beginPath();
    ctx.ellipse(toScreenX(r.x), toScreenY(r.y), r.r * zoom, r.r * zoom * 0.32, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  ctx.save();
  for (const p of fx.particles) {
    if (p.kind === 'fire' || p.kind === 'ember' || p.kind === 'spark') continue;
    const a = Math.max(0, p.life / p.maxLife);
    const sx = toScreenX(p.x);
    const sy = toScreenY(p.y);
    const s = p.size * zoom;
    switch (p.kind) {
      case 'smoke': {
        const age = 1 - a;
        const shade = Math.round(40 + age * 60);
        ctx.globalAlpha = Math.min(0.7, a * 0.9);
        ctx.fillStyle = `rgb(${shade}, ${shade}, ${shade + 6})`;
        ctx.beginPath();
        ctx.arc(sx, sy, s, 0, Math.PI * 2);
        ctx.fill();
        break;
      }
      case 'steam':
        ctx.globalAlpha = a * 0.5;
        ctx.fillStyle = '#E2E8F0';
        ctx.beginPath();
        ctx.arc(sx, sy, s, 0, Math.PI * 2);
        ctx.fill();
        break;
      case 'debris':
        ctx.globalAlpha = Math.min(1, a * 3);
        ctx.fillStyle = p.size > 5.5 ? '#334155' : '#1E293B';
        ctx.save();
        ctx.translate(sx, sy);
        ctx.rotate(p.rot);
        ctx.fillRect(-s / 2, -s / 4, s, s / 2);
        ctx.restore();
        break;
      case 'spray':
        ctx.globalAlpha = a * 0.85;
        ctx.fillStyle = '#DBEAFE';
        ctx.beginPath();
        ctx.arc(sx, sy, s, 0, Math.PI * 2);
        ctx.fill();
        break;
      case 'streak':
        ctx.globalAlpha = a * 0.55;
        ctx.strokeStyle = '#F8FAFC';
        ctx.lineWidth = Math.max(1, 1.4 * zoom);
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(sx + Math.sign(p.vx) * s, sy);
        ctx.stroke();
        break;
      default: {
        // dust (tan), tire and brake smoke (pale grey)
        ctx.globalAlpha = a * (p.kind === 'dust' ? 0.5 : 0.65);
        ctx.fillStyle = p.kind === 'dust' ? '#D6C7A6' : p.kind === 'brake' ? '#CBD5E1' : '#E2E8F0';
        ctx.beginPath();
        ctx.arc(sx, sy, s, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  ctx.restore();

  // Fire, embers and sparks glow additively on top
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (const p of fx.particles) {
    if (p.kind !== 'fire' && p.kind !== 'ember' && p.kind !== 'spark') continue;
    const a = Math.max(0, p.life / p.maxLife);
    const sx = toScreenX(p.x);
    const sy = toScreenY(p.y);
    if (p.kind === 'spark') {
      ctx.globalAlpha = a;
      ctx.strokeStyle = '#FDE68A';
      ctx.lineWidth = Math.max(1, p.size * zoom * 0.8);
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx - p.vx * 0.03 * zoom, sy + p.vy * 0.03 * zoom);
      ctx.stroke();
      continue;
    }
    const s = p.size * zoom * (p.kind === 'fire' ? 0.6 + a * 0.6 : 1);
    const g = ctx.createRadialGradient(sx, sy, 0, sx, sy, s);
    if (p.kind === 'fire') {
      g.addColorStop(0, `rgba(255, 247, 200, ${(0.9 * a).toFixed(3)})`);
      g.addColorStop(0.35, `rgba(251, 146, 60, ${(0.75 * a).toFixed(3)})`);
      g.addColorStop(1, 'rgba(220, 38, 38, 0)');
    } else {
      g.addColorStop(0, `rgba(254, 215, 170, ${a.toFixed(3)})`);
      g.addColorStop(1, 'rgba(249, 115, 22, 0)');
    }
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(sx, sy, s, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/** Charred fuselage and a broken wing lying at the crash site, glowing at first. */
function drawWreck(
  ctx: CanvasRenderingContext2D,
  c: CrashSite,
  clock: number,
  toScreenX: ToScreen,
  toScreenY: ToScreen,
  zoom: number
): void {
  const sx = toScreenX(c.x);
  const sy = toScreenY(c.y);
  const glow = Math.max(0, 1 - (clock - c.at) / FIRE_TIME);
  ctx.save();
  ctx.translate(sx, sy);
  ctx.scale(c.facing * zoom, zoom);
  // Fuselage, nose dug in
  ctx.save();
  ctx.rotate(0.22);
  ctx.fillStyle = '#1F2937';
  ctx.beginPath();
  ctx.roundRect(-30, -12, 46, 11, 5);
  ctx.fill();
  ctx.fillStyle = '#111827';
  ctx.fillRect(-26, -10, 10, 3);
  ctx.restore();
  // Broken wing, tail fin
  ctx.fillStyle = '#374151';
  ctx.save();
  ctx.translate(-8, -4);
  ctx.rotate(-0.35);
  ctx.fillRect(-14, -2, 26, 4);
  ctx.restore();
  ctx.fillStyle = '#292524';
  ctx.beginPath();
  ctx.moveTo(-30, -10);
  ctx.lineTo(-38, -24);
  ctx.lineTo(-27, -13);
  ctx.closePath();
  ctx.fill();
  // Hot glow
  if (glow > 0) {
    ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createRadialGradient(-6, -6, 0, -6, -6, 34);
    g.addColorStop(0, `rgba(251, 146, 60, ${(0.55 * glow).toFixed(3)})`);
    g.addColorStop(1, 'rgba(251, 146, 60, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(-6, -6, 34, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/** Full-screen explosion flash, drawn over everything except the HUD. */
export function drawEffectsOverlay(ctx: CanvasRenderingContext2D, fx: EffectsState, width: number, height: number): void {
  if (fx.flash <= 0.01) return;
  const a = Math.min(1, fx.flash);
  const inWater = fx.crash?.inWater;
  ctx.save();
  ctx.fillStyle = inWater ? `rgba(224, 242, 254, ${(a * 0.55).toFixed(3)})` : `rgba(255, 237, 213, ${(a * 0.7).toFixed(3)})`;
  ctx.fillRect(0, 0, width, height);
  ctx.restore();
}
