import { drawPredators } from './predatorRender';
import { isSiteCaught } from './predators';
import {
  AircraftState,
  DroppedPayload,
  FlightPhase,
  MissionConfig,
  MissionObjective,
  MissionRuntime,
  Particle,
  StormCell,
  TerrainPoint,
} from '../types/game';
import {
  getGuideTarget,
  getSiteRemaining,
  getStormCellsAt,
  getVisibility,
  LIGHTNING_BOLT_TIME,
  LIGHTNING_STRIKE_RADIUS,
  LIGHTNING_WARN_TIME,
} from './runtime';
import { getTerrainHeight } from './terrain';
import {
  drawEffectsOverlay,
  drawEffectsWorld,
  EffectsState,
  getCrashFocus,
  getEffectsShake,
  isPlaneWrecked,
} from './effects';
import type { RemotePlaneView } from '../net/types';
import { CoinAttemptState, drawCoinPickups } from './coins';

interface CameraState {
  x: number;
  y: number;
}

type ToScreen = (v: number) => number;

const SHIRT_COLORS = ['#F87171', '#60A5FA', '#FBBF24', '#34D399', '#A78BFA', '#F472B6'];

interface AircraftLivery {
  body: string;
  stripe: string;
  tail: string;
  spinner: string;
  wing: string;
}

const OWN_LIVERY: AircraftLivery = {
  body: '#F8FAFC',
  stripe: '#1D4ED8',
  tail: '#F59E0B',
  spinner: '#F59E0B',
  wing: '#CBD5E1',
};

/** The partner's plane in two-player games: teal stripe, red tail, tinted body. */
const PARTNER_LIVERY: AircraftLivery = {
  body: '#D9F4F1',
  stripe: '#14B8A6',
  tail: '#DC2626',
  spinner: '#DC2626',
  wing: '#A7D8D2',
};

/** The subset of plane state the sprite needs (own AircraftState or a RemotePlaneView). */
interface PlaneSprite {
  facing: 1 | -1;
  pitch: number;
  gearDown: boolean;
  propAngle: number;
}

/** Deterministic pseudo-random in [0, 1) for stable scenery details. */
function hash01(n: number): number {
  const s = Math.sin(n * 12.9898 + 78.233) * 43758.5453;
  return s - Math.floor(s);
}

function frac(n: number): number {
  return n - Math.floor(n);
}

export function renderFlightScene(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  mission: MissionConfig,
  aircraft: AircraftState,
  objectives: MissionObjective[],
  completedIds: Set<string>,
  payloads: DroppedPayload[],
  particles: Particle[],
  phase: FlightPhase,
  timeSec: number,
  camera: CameraState,
  runtime: MissionRuntime,
  remote: RemotePlaneView | null = null,
  fx: EffectsState | null = null,
  coins: CoinAttemptState | null = null
): void {
  // Smooth camera tracking with slight look-ahead in facing direction
  const zoom = width < 768 ? 0.72 : width < 1100 ? 0.85 : 0.96;
  const viewW = width / zoom;
  const viewH = height / zoom;

  // Right after a crash the camera stays on the crash site (the plane may already be respawning)
  const crashFocus = getCrashFocus(fx);
  const focusX = crashFocus?.x ?? aircraft.x;
  const focusY = crashFocus?.y ?? aircraft.y;
  const lookAheadX = crashFocus ? 0 : aircraft.facing * Math.min(220, 90 + aircraft.speed * 0.42);
  const targetCamX = Math.max(
    0,
    Math.min(mission.worldWidth - viewW, focusX + lookAheadX - viewW * 0.5)
  );
  const targetCamY = Math.max(
    -35,
    Math.min(mission.ceiling - viewH * 0.65, focusY - viewH * 0.42)
  );

  camera.x += (targetCamX - camera.x) * 0.1;
  camera.y += (targetCamY - camera.y) * 0.1;

  // Turbulence camera shake: affects this frame's drawing only, never the stored camera.
  const shakePx = Math.max(runtime.shake * 6, getEffectsShake(fx));
  const shakeX = shakePx > 0 ? (Math.random() * 2 - 1) * shakePx : 0;
  const shakeY = shakePx > 0 ? (Math.random() * 2 - 1) * shakePx : 0;

  const toScreenX = (wx: number) => (wx - camera.x) * zoom + shakeX;
  const toScreenY = (wy: number) => height - (wy - camera.y) * zoom + shakeY;

  // 1. Sky Gradient
  const skyGrad = ctx.createLinearGradient(0, 0, 0, height);
  skyGrad.addColorStop(0, mission.sky.top);
  skyGrad.addColorStop(0.58, mission.sky.mid);
  skyGrad.addColorStop(1, mission.sky.horizon);
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, width, height);

  // 2. Stars (Night Mode) or Sun/Moon
  if (mission.nightMode) {
    ctx.fillStyle = 'rgba(241, 245, 249, 0.75)';
    for (let i = 0; i < 60; i++) {
      const sx = ((i * 217 + 73) % width);
      const sy = ((i * 131 + 29) % Math.floor(height * 0.58));
      const twinkle = 0.45 + 0.55 * Math.sin(timeSec * 2.2 + i);
      ctx.globalAlpha = twinkle;
      ctx.fillRect(sx, sy, i % 3 === 0 ? 2 : 1.3, i % 3 === 0 ? 2 : 1.3);
    }
    ctx.globalAlpha = 1;
  }

  const sunX = width * mission.sky.sunXRatio;
  const sunY = height * mission.sky.sunYRatio;
  const sunGlow = ctx.createRadialGradient(sunX, sunY, 8, sunX, sunY, 120);
  sunGlow.addColorStop(0, mission.sky.sunColor);
  sunGlow.addColorStop(0.35, 'rgba(255, 236, 179, 0.25)');
  sunGlow.addColorStop(1, 'rgba(255, 236, 179, 0)');
  ctx.fillStyle = sunGlow;
  ctx.beginPath();
  ctx.arc(sunX, sunY, 120, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = mission.sky.sunColor;
  ctx.beginPath();
  ctx.arc(sunX, sunY, mission.nightMode ? 22 : 28, 0, Math.PI * 2);
  ctx.fill();

  // 3. Parallax background: city skyline, or distant mountains (none on open ocean)
  if (mission.scenery === 'city') {
    drawParallaxSkyline(ctx, width, height, camera.x * 0.14, 150, 230, mission.sky.mountainFar, 'rgba(253, 230, 138, 0.55)', 11);
    drawParallaxSkyline(ctx, width, height, camera.x * 0.3, 95, 170, mission.sky.mountainNear, 'rgba(254, 240, 138, 0.8)', 37);
  } else if (!mission.isOcean) {
    drawParallaxRidge(ctx, width, height, camera.x * 0.14, 210, 95, mission.sky.mountainFar, 0.0022);
    drawParallaxRidge(ctx, width, height, camera.x * 0.3, 145, 70, mission.sky.mountainNear, 0.0034);
  }

  // 4. Drifting Clouds
  ctx.fillStyle = mission.sky.cloudColor;
  for (let i = 0; i < 16; i++) {
    const cloudWorldX = ((i * 640 + timeSec * 8) % (mission.worldWidth + 600)) - 300;
    const cloudWorldY = 480 + (i % 5) * 165;
    const cx = toScreenX(cloudWorldX);
    const cy = toScreenY(cloudWorldY);
    if (cx < -160 || cx > width + 160) continue;
    const r = (34 + (i % 3) * 14) * zoom;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.arc(cx + r * 0.9, cy - r * 0.2, r * 0.85, 0, Math.PI * 2);
    ctx.arc(cx + r * 1.8, cy + r * 0.05, r * 0.72, 0, Math.PI * 2);
    ctx.arc(cx - r * 0.8, cy + r * 0.12, r * 0.68, 0, Math.PI * 2);
    ctx.fill();
  }

  // 5. Wind Zones (gust, strong, updraft)
  for (const wz of mission.windZones) {
    const x1 = toScreenX(wz.x);
    const yTop = toScreenY(wz.y + wz.height);
    const wPx = wz.width * zoom;
    const hPx = wz.height * zoom;
    if (x1 + wPx < -40 || x1 > width + 40) continue;

    ctx.save();
    if (wz.kind === 'updraft') {
      const colGrad = ctx.createLinearGradient(0, yTop + hPx, 0, yTop);
      colGrad.addColorStop(0, 'rgba(239, 68, 68, 0.26)');
      colGrad.addColorStop(1, 'rgba(249, 115, 22, 0.06)');
      ctx.fillStyle = colGrad;
      ctx.beginPath();
      ctx.roundRect(x1, yTop, wPx, hPx, 18);
      ctx.fill();

      // Rising heat streaks
      ctx.strokeStyle = 'rgba(254, 215, 170, 0.55)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      for (let s = 0; s < 7; s++) {
        const prog = (timeSec * 1.1 + s * 0.17) % 1;
        const sx = x1 + ((s + 0.5) / 7) * wPx;
        const sy = yTop + hPx - prog * hPx;
        ctx.moveTo(sx, sy);
        ctx.lineTo(sx + Math.sin(timeSec * 3 + s) * 4 * zoom, sy - 30 * zoom);
      }
      ctx.stroke();

      // Heat shimmer: wavy bands rising from the bottom of the column
      ctx.strokeStyle = 'rgba(255, 237, 213, 0.2)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      const bottom = yTop + hPx;
      for (let j = 0; j < 5; j++) {
        const rise = frac(timeSec * 0.7 + j / 5);
        const by = bottom - 6 * zoom - rise * hPx * 0.28;
        for (let bx = 0; bx <= wPx; bx += 6) {
          const wy = by + Math.sin(bx * 0.18 + timeSec * 6 + j * 1.3) * 2.2 * zoom;
          if (bx === 0) ctx.moveTo(x1 + bx, wy);
          else ctx.lineTo(x1 + bx, wy);
        }
      }
      ctx.stroke();
    } else {
      const strong = wz.kind === 'strong';
      ctx.fillStyle = strong ? 'rgba(30, 41, 59, 0.32)' : 'rgba(226, 232, 240, 0.14)';
      ctx.beginPath();
      ctx.roundRect(x1, yTop, wPx, hPx, 18);
      ctx.fill();

      // Animated wind streaks
      ctx.strokeStyle = strong ? 'rgba(148, 163, 184, 0.5)' : 'rgba(255, 255, 255, 0.38)';
      ctx.lineWidth = 1.6;
      for (let s = 0; s < 7; s++) {
        const prog = ((timeSec * 1.4 + s * 0.23) % 1);
        const sx = x1 + (1 - prog) * wPx;
        const sy = yTop + ((s + 0.5) / 7) * hPx;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(sx - 34 * zoom, sy - wz.forceY * 0.35 * zoom);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  // 5b. Storm Cells: cloud mass, body, rain / ash / snow
  const cells = mission.stormCells ?? [];
  for (const cell of cells) {
    drawStormCellBody(ctx, mission, cell, runtime, toScreenX, toScreenY, zoom, width, timeSec);
  }

  // 7. Terrain Polygon (32m samples merged with exact terrain points for crisp towers)
  const stepWorld = 32;
  const startWx = Math.max(0, Math.floor(camera.x / stepWorld) * stepWorld - stepWorld);
  const endWx = Math.min(mission.worldWidth, camera.x + viewW + stepWorld * 2);
  const points = mission.terrainPoints;

  ctx.beginPath();
  ctx.moveTo(toScreenX(startWx), height + 10);
  forEachTerrainX(points, startWx, endWx, stepWorld, (wx) => {
    ctx.lineTo(toScreenX(wx), toScreenY(getTerrainHeight(mission, wx)));
  });
  ctx.lineTo(toScreenX(endWx), height + 10);
  ctx.closePath();

  const terrGrad = ctx.createLinearGradient(0, toScreenY(420), 0, height);
  terrGrad.addColorStop(0, mission.sky.terrainTop);
  terrGrad.addColorStop(0.38, mission.sky.terrainFill);
  terrGrad.addColorStop(1, '#0F172A');
  ctx.fillStyle = terrGrad;
  ctx.fill();

  // Terrain surface ridge highlight
  ctx.strokeStyle = mission.sky.terrainTop;
  ctx.lineWidth = 3;
  ctx.beginPath();
  let firstRidge = true;
  forEachTerrainX(points, startWx, endWx, stepWorld, (wx) => {
    const sx = toScreenX(wx);
    const sy = toScreenY(getTerrainHeight(mission, wx));
    if (firstRidge) {
      ctx.moveTo(sx, sy);
      firstRidge = false;
    } else {
      ctx.lineTo(sx, sy);
    }
  });
  ctx.stroke();

  // 7a. Ocean water, drawn over the terrain wherever the ground sits at sea level
  if (mission.isOcean && mission.sky.waterColor) {
    drawOceanWater(
      ctx,
      mission,
      startWx,
      endWx,
      stepWorld,
      toScreenX,
      toScreenY,
      zoom,
      width,
      height,
      timeSec,
      camera.x
    );
  }

  if (mission.scenery === 'city') {
    drawTowerWindows(ctx, points, toScreenX, toScreenY, zoom, width);
  }

  // 7b. Canyon: rocky overhang above the low ceiling
  if (mission.scenery === 'canyon') {
    drawCanyonCeiling(ctx, mission, toScreenY, zoom, width, camera.x);
  }

  // 8. Departure & Landing Runways (or Aircraft Carrier), plus the Hospital Strip
  const hasWeather = (mission.rain ?? 0) > 0 || (mission.stormCells ?? []).some((c) => c.kind === 'storm');
  const icy = !!mission.icyRunways;
  const sheen = (xStart: number, xEnd: number, wy: number) => {
    const sx1 = toScreenX(xStart);
    const sx2 = toScreenX(xEnd);
    if (sx2 < -40 || sx1 > width + 40) return;
    const wet = hasWeather ? wetnessAt(mission, (xStart + xEnd) / 2) : 0;
    if (wet <= 0.02 && !icy) return;
    drawSurfaceSheen(ctx, sx1, sx2, toScreenY(wy), zoom, wet, icy, mission.nightMode, timeSec);
  };

  drawRunway(
    ctx,
    mission.departureRunway,
    toScreenX,
    toScreenY,
    zoom,
    false,
    false,
    timeSec,
    mission.nightMode
  );
  sheen(mission.departureRunway.xStart, mission.departureRunway.xEnd, mission.departureRunway.y);
  drawRunway(
    ctx,
    mission.landingRunway,
    toScreenX,
    toScreenY,
    zoom,
    true,
    phase === 'APPROACH' || phase === 'LANDED',
    timeSec,
    mission.nightMode
  );
  sheen(mission.landingRunway.xStart, mission.landingRunway.xEnd, mission.landingRunway.y);
  if (mission.hospitalRunway) {
    const h = mission.hospitalRunway;
    if (toScreenX(h.xEnd) > -140 && toScreenX(h.xStart) < width + 140) {
      drawRunway(ctx, h, toScreenX, toScreenY, zoom, true, false, timeSec, mission.nightMode);
      sheen(h.xStart, h.xEnd, h.y);
      drawHospitalSign(ctx, h, toScreenX, toScreenY, zoom);
    }
  }

  // 9. Mission Objectives
  for (const obj of objectives) {
    const done = completedIds.has(obj.id);

    if (obj.type === 'rescue') {
      const x1 = toScreenX(obj.x - obj.radius);
      const x2 = toScreenX(obj.x + obj.radius);
      if (x2 < -140 || x1 > width + 140) continue;
      drawRescueSite(
        ctx,
        obj,
        x1,
        x2,
        toScreenY(obj.y),
        zoom,
        done,
        isSiteCaught(runtime, obj.id) ? 0 : getSiteRemaining(obj, runtime),
        timeSec,
        mission.nightMode
      );
      sheen(obj.x - obj.radius, obj.x + obj.radius, obj.y);
      continue;
    }

    const sx = toScreenX(obj.x);
    const sy = toScreenY(obj.y);
    if (sx < -140 || sx > width + 140) continue;

    if (obj.type === 'ring') {
      drawRingObjective(ctx, sx, sy, obj.radius * zoom, done, timeSec);
    } else if (obj.type === 'beacon') {
      drawBeaconObjective(ctx, sx, sy, obj.radius * zoom, done, timeSec);
    } else if (obj.type === 'drop') {
      drawDropZoneObjective(ctx, sx, sy, obj.radius * zoom, done, timeSec);
    } else if (obj.type === 'fire') {
      drawFireObjective(ctx, sx, sy, obj.radius * zoom, done, timeSec);
    } else if (obj.type === 'raft') {
      drawRaftObjective(ctx, sx, sy, obj.radius * zoom, zoom, done, obj.survivors ?? 2, timeSec);
    }
  }

  // 9a. Predators (Savanna Stages)
  if (runtime.predators.length > 0) {
    drawPredators(ctx, mission, runtime, toScreenX, toScreenY, zoom, timeSec, width);
  }

  // 9b. Rain splashes on the ground, water and runways
  if (hasWeather) {
    drawRainSplashes(ctx, mission, camera.x, viewW, toScreenX, toScreenY, zoom, timeSec);
  }

  // 9c. Coin Pickups
  if (coins) drawCoinPickups(ctx, coins, toScreenX, toScreenY, zoom, width, height, timeSec);

  // 10. Dropped Payloads
  for (const p of payloads) {
    if (!p.active) continue;
    const sx = toScreenX(p.x);
    const sy = toScreenY(p.y);
    if (p.kind === 'crate' || p.kind === 'raft') {
      // Parachute canopy + crate / raft
      ctx.strokeStyle = '#E2E8F0';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(sx - 8 * zoom, sy - 14 * zoom);
      ctx.lineTo(sx, sy);
      ctx.lineTo(sx + 8 * zoom, sy - 14 * zoom);
      ctx.stroke();

      ctx.fillStyle = p.kind === 'raft' ? '#FB923C' : '#F59E0B';
      ctx.beginPath();
      ctx.arc(sx, sy - 14 * zoom, 11 * zoom, Math.PI, 0);
      ctx.fill();

      if (p.kind === 'raft') {
        ctx.fillStyle = '#EA580C';
        ctx.beginPath();
        ctx.roundRect(sx - 10 * zoom, sy - 3 * zoom, 20 * zoom, 7 * zoom, 3 * zoom);
        ctx.fill();
        ctx.fillStyle = '#FDE047';
        ctx.fillRect(sx - 8 * zoom, sy - 0.5 * zoom, 16 * zoom, 1.6 * zoom);
      } else {
        ctx.fillStyle = '#F8FAFC';
        ctx.fillRect(sx - 6 * zoom, sy - 4 * zoom, 12 * zoom, 10 * zoom);
        ctx.fillStyle = '#EF4444';
        ctx.fillRect(sx - 1.5 * zoom, sy - 2 * zoom, 3 * zoom, 6 * zoom);
        ctx.fillRect(sx - 3 * zoom, sy - 0.5 * zoom, 6 * zoom, 3 * zoom);
      }
    } else {
      ctx.fillStyle = 'rgba(56, 189, 248, 0.85)';
      ctx.beginPath();
      ctx.ellipse(sx, sy, 9 * zoom, 14 * zoom, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // 11. Particles (ground-level smoke becomes water spray on wet surfaces)
  for (const pt of particles) {
    const sx = toScreenX(pt.x);
    const sy = toScreenY(pt.y);
    const alpha = Math.max(0, pt.life / pt.maxLife);
    let color = pt.color;
    let size = pt.size;
    if (
      hasWeather &&
      pt.kind === 'smoke' &&
      pt.y - getTerrainHeight(mission, pt.x) < 16 &&
      wetnessAt(mission, pt.x) > 0.15
    ) {
      color = 'rgba(191, 219, 254, 0.75)';
      size = pt.size * 1.35;
    }
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(sx, sy, size * zoom * (1.2 - alpha * 0.4), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // 11b. Lightning warnings and bolts (drawn over terrain so the danger column is readable)
  let flashAlpha = 0;
  for (const cell of cells) {
    if (!cell.lightning) continue;
    const ls = findLightning(runtime, cell.id);
    if (!ls) continue;
    const a = drawLightning(ctx, mission, cell, ls, runtime.clock, toScreenX, toScreenY, zoom, width);
    if (a > flashAlpha) flashAlpha = a;
  }

  // 11c. Takeoff/landing/crash effects and the wreck
  if (fx) drawEffectsWorld(ctx, fx, toScreenX, toScreenY, zoom);

  // 12. Aircraft Sprites: the partner's plane first, then mine on top
  const remoteVisible = !!remote && !remote.respawning && remote.alpha > 0.02;
  let remoteSx = 0;
  let remoteSy = 0;
  if (remote && remoteVisible) {
    remoteSx = toScreenX(remote.x);
    remoteSy = toScreenY(remote.y + 11);
    if (remoteSx > -120 && remoteSx < width + 120 && remoteSy > -120 && remoteSy < height + 120) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, remote.alpha);
      drawAircraft(ctx, remoteSx, remoteSy, remote, zoom, mission.nightMode, PARTNER_LIVERY);
      drawRemoteNameTag(ctx, remoteSx, remoteSy - 50 * zoom, remote);
      ctx.restore();
    }
  }

  const planeSx = toScreenX(aircraft.x);
  const planeSy = toScreenY(aircraft.y + 11);
  const wrecked = isPlaneWrecked(fx, aircraft);
  if (!wrecked) {
    drawAircraft(ctx, planeSx, planeSy, aircraft, zoom, mission.nightMode, OWN_LIVERY);
  }

  if (runtime.passengers > 0 && !wrecked) {
    ctx.save();
    ctx.font = '700 11px Cairo, sans-serif';
    ctx.textAlign = 'center';
    const text = `ركاب ${runtime.passengers}`;
    const tw = ctx.measureText(text).width + 12;
    ctx.fillStyle = 'rgba(11, 19, 32, 0.8)';
    ctx.beginPath();
    ctx.roundRect(planeSx - tw / 2, planeSy - 50 * zoom - 16, tw, 18, 5);
    ctx.fill();
    ctx.fillStyle = '#FDBA74';
    ctx.fillText(text, planeSx, planeSy - 50 * zoom - 3);
    ctx.restore();
  }

  // 12b. Stage-wide Rain (screen space)
  if (mission.rain && mission.rain > 0) {
    drawScreenRain(ctx, width, height, mission.rain, timeSec, camera.x * zoom);
  }

  // 12c. Visibility overlay (Rain, Ash Cloud, snow)
  const vis = getVisibility(mission, aircraft.x, aircraft.y);
  if (vis <= 0.97) {
    let fog = '45, 55, 72';
    for (const c of getStormCellsAt(mission, aircraft.x, aircraft.y)) {
      if (c.kind === 'ash') {
        fog = '68, 60, 52';
        break;
      }
      if (c.kind === 'snow') fog = '148, 163, 184';
    }
    const fogA = Math.min(0.85, (1 - vis) * 1.15);
    const inner = Math.max(width, height) * (0.14 + 0.5 * vis);
    const outer = inner * 1.9;
    const fogGrad = ctx.createRadialGradient(planeSx, planeSy, inner * 0.35, planeSx, planeSy, outer);
    fogGrad.addColorStop(0, `rgba(${fog}, 0)`);
    fogGrad.addColorStop(0.45, `rgba(${fog}, ${(fogA * 0.45).toFixed(3)})`);
    fogGrad.addColorStop(1, `rgba(${fog}, ${fogA.toFixed(3)})`);
    ctx.fillStyle = fogGrad;
    ctx.fillRect(0, 0, width, height);
  }

  // 12d. Lightning flash
  if (flashAlpha > 0) {
    ctx.fillStyle = `rgba(255, 255, 255, ${flashAlpha.toFixed(3)})`;
    ctx.fillRect(0, 0, width, height);
  }

  // 12e. Explosion flash
  if (fx) drawEffectsOverlay(ctx, fx, width, height);

  // 13. Next Target Off-Screen Guidance Arrow
  const guide = getGuideTarget(mission, runtime, completedIds);
  const guideX = guide.x;
  const guideY = guide.y;
  const guideLabel = guide.label;
  const guideColor = guide.color;

  const gx = toScreenX(guideX);
  const gy = toScreenY(guideY);
  const margin = 64;
  if (gx < margin || gx > width - margin || gy < 92 || gy > height - 110) {
    const distMeters = Math.round(
      Math.hypot(guideX - aircraft.x, guideY - aircraft.y)
    );
    const clampedX = Math.max(margin, Math.min(width - margin, gx));
    const clampedY = Math.max(110, Math.min(height - 150, gy));
    const angle = Math.atan2(gy - clampedY, gx - clampedX);

    ctx.save();
    ctx.translate(clampedX, clampedY);

    // Directional chevron
    ctx.save();
    ctx.rotate(angle);
    ctx.fillStyle = guideColor;
    ctx.beginPath();
    ctx.moveTo(14, 0);
    ctx.lineTo(-8, -9);
    ctx.lineTo(-4, 0);
    ctx.lineTo(-8, 9);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Compact label next to arrow
    ctx.font = '700 12px Cairo, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(11, 19, 32, 0.82)';
    const text = `${guideLabel} · ${distMeters} م`;
    const tw = ctx.measureText(text).width + 14;
    ctx.beginPath();
    ctx.roundRect(-tw / 2, 14, tw, 22, 6);
    ctx.fill();
    ctx.fillStyle = '#F8FAFC';
    ctx.fillText(text, 0, 29);
    ctx.restore();
  }

  // 14. Partner off-screen indicator (pinned near the top so it never overlaps the guide arrow)
  if (remote && remoteVisible) {
    const edge = 56;
    const offScreen =
      remoteSx < edge || remoteSx > width - edge || remoteSy < 70 || remoteSy > height - 40;
    if (offScreen) {
      drawPartnerIndicator(ctx, width, height, remoteSx, remoteSy, remote, aircraft);
    }
  }
}

function drawRemoteNameTag(
  ctx: CanvasRenderingContext2D,
  sx: number,
  sy: number,
  remote: RemotePlaneView
): void {
  ctx.save();
  ctx.font = '700 11px Cairo, sans-serif';
  ctx.textAlign = 'center';
  const text = remote.passengers > 0 ? `${remote.name} · ركاب ${remote.passengers}` : remote.name;
  const tw = ctx.measureText(text).width + 16;
  ctx.fillStyle = 'rgba(11, 19, 32, 0.82)';
  ctx.strokeStyle = 'rgba(45, 212, 191, 0.85)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.roundRect(sx - tw / 2, sy - 16, tw, 19, 9.5);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#99F6E4';
  ctx.fillText(text, sx, sy - 2.5);
  ctx.restore();
}

function drawPartnerIndicator(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  rx: number,
  ry: number,
  remote: RemotePlaneView,
  aircraft: AircraftState
): void {
  const margin = 70;
  const cx = width / 2;
  const cy = height / 2;
  // Horizontal side decides which edge; vertically pinned to the top band (150-200px)
  const onRight = rx >= cx;
  const px = Math.max(margin, Math.min(width - margin, rx));
  const verticalBias = ry < cy ? 150 : ry > height ? 200 : 175;
  const py = Math.min(Math.max(150, verticalBias), Math.max(150, height - 200));
  const angle = Math.atan2(ry - py, rx - px);
  const dist = Math.round(Math.hypot(remote.x - aircraft.x, remote.y - aircraft.y));

  ctx.save();
  ctx.globalAlpha = Math.min(1, remote.alpha);
  ctx.translate(px, py);

  ctx.save();
  ctx.rotate(angle);
  ctx.fillStyle = '#2DD4BF';
  ctx.strokeStyle = 'rgba(11, 19, 32, 0.9)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(15, 0);
  ctx.lineTo(-8, -10);
  ctx.lineTo(-3, 0);
  ctx.lineTo(-8, 10);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  ctx.font = '700 12px Cairo, sans-serif';
  ctx.textAlign = 'center';
  const text = `${remote.name} · ${dist} م`;
  const tw = ctx.measureText(text).width + 16;
  const labelX = onRight ? -tw / 2 - 6 : tw / 2 + 6;
  const labelXClamped = Math.max(-px + tw / 2 + 4, Math.min(width - px - tw / 2 - 4, labelX));
  ctx.fillStyle = 'rgba(11, 19, 32, 0.85)';
  ctx.strokeStyle = 'rgba(45, 212, 191, 0.7)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(labelXClamped - tw / 2, 14, tw, 22, 7);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#CCFBF1';
  ctx.fillText(text, labelXClamped, 29);
  ctx.restore();
}

/** Calls cb for every 32m sample plus every terrain point x inside [startWx, endWx], in order. */
function forEachTerrainX(
  points: TerrainPoint[],
  startWx: number,
  endWx: number,
  step: number,
  cb: (wx: number) => void
): void {
  let pi = 0;
  while (pi < points.length && points[pi].x <= startWx) pi++;
  for (let wx = startWx; wx <= endWx; wx += step) {
    while (pi < points.length && points[pi].x < wx) {
      cb(points[pi].x);
      pi++;
    }
    cb(wx);
  }
}

function drawParallaxRidge(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  offsetX: number,
  baseFromBottom: number,
  amp: number,
  color: string,
  freq: number
): void {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, height);
  for (let x = 0; x <= width + 20; x += 20) {
    const worldSample = x + offsetX;
    const h =
      Math.sin(worldSample * freq) * amp * 0.55 +
      Math.sin(worldSample * freq * 2.1 + 1.4) * amp * 0.3 +
      Math.cos(worldSample * freq * 0.55) * amp * 0.25;
    ctx.lineTo(x, height - baseFromBottom - h);
  }
  ctx.lineTo(width, height);
  ctx.closePath();
  ctx.fill();
}

function drawRunway(
  ctx: CanvasRenderingContext2D,
  runway: MissionConfig['landingRunway'],
  toScreenX: (x: number) => number,
  toScreenY: (y: number) => number,
  zoom: number,
  isDestination: boolean,
  isActiveLanding: boolean,
  timeSec: number,
  nightMode: boolean
): void {
  const x1 = toScreenX(runway.xStart);
  const x2 = toScreenX(runway.xEnd);
  const y = toScreenY(runway.y);
  const rwWidth = x2 - x1;

  if (runway.isCarrier) {
    // Aircraft Carrier hull + island superstructure
    const hullH = 54 * zoom;
    ctx.fillStyle = '#334155';
    ctx.beginPath();
    ctx.moveTo(x1 - 16 * zoom, y);
    ctx.lineTo(x2 + 24 * zoom, y);
    ctx.lineTo(x2 + 6 * zoom, y + hullH);
    ctx.lineTo(x1 - 4 * zoom, y + hullH);
    ctx.closePath();
    ctx.fill();

    // Waterline red stripe
    ctx.fillStyle = '#991B1B';
    ctx.fillRect(x1, y + hullH - 10 * zoom, rwWidth + 8 * zoom, 10 * zoom);

    // Control Island Tower
    const towerX = x2 - 95 * zoom;
    ctx.fillStyle = '#475569';
    ctx.fillRect(towerX, y - 48 * zoom, 44 * zoom, 48 * zoom);
    ctx.fillStyle = '#0EA5E9';
    ctx.fillRect(towerX + 5 * zoom, y - 38 * zoom, 32 * zoom, 10 * zoom);
    // Radar mast
    ctx.strokeStyle = '#CBD5E1';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(towerX + 22 * zoom, y - 48 * zoom);
    ctx.lineTo(towerX + 22 * zoom, y - 70 * zoom);
    ctx.stroke();
  } else {
    // Concrete base & asphalt deck
    ctx.fillStyle = '#1E293B';
    ctx.fillRect(x1 - 8 * zoom, y, rwWidth + 16 * zoom, 14 * zoom);

    // Control Tower at far end
    const towerX = isDestination ? x2 - 55 * zoom : x1 + 25 * zoom;
    ctx.fillStyle = '#334155';
    ctx.fillRect(towerX, y - 54 * zoom, 22 * zoom, 54 * zoom);
    ctx.fillStyle = '#475569';
    ctx.fillRect(towerX - 6 * zoom, y - 66 * zoom, 34 * zoom, 14 * zoom);
    ctx.fillStyle = nightMode ? '#38BDF8' : '#BAE6FD';
    ctx.fillRect(towerX - 3 * zoom, y - 63 * zoom, 28 * zoom, 8 * zoom);
  }

  // Asphalt top surface
  ctx.fillStyle = '#0F172A';
  ctx.fillRect(x1, y - 3 * zoom, rwWidth, 7 * zoom);

  // White centerline dashes
  ctx.fillStyle = '#F8FAFC';
  for (let px = x1 + 24 * zoom; px < x2 - 24 * zoom; px += 34 * zoom) {
    ctx.fillRect(px, y - 1 * zoom, 16 * zoom, 2.2 * zoom);
  }

  // Threshold bars
  ctx.fillStyle = isDestination ? '#10B981' : '#F59E0B';
  ctx.fillRect(x1, y - 4 * zoom, 8 * zoom, 8 * zoom);
  ctx.fillRect(x2 - 8 * zoom, y - 4 * zoom, 8 * zoom, 8 * zoom);

  // Runway beacon lights (especially visible in night mode or active landing)
  if (nightMode || isActiveLanding) {
    const pulse = 0.55 + 0.45 * Math.sin(timeSec * 5);
    ctx.fillStyle = isActiveLanding
      ? `rgba(16, 185, 129, ${pulse})`
      : 'rgba(245, 158, 11, 0.85)';
    for (let lx = x1; lx <= x2; lx += 48 * zoom) {
      ctx.beginPath();
      ctx.arc(lx, y - 5 * zoom, 3.5 * zoom, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Active Landing Glide Slope Guide Beam
  if (isDestination && isActiveLanding) {
    ctx.save();
    const grad = ctx.createLinearGradient(x1, y, x1 - 240 * zoom, y - 110 * zoom);
    grad.addColorStop(0, 'rgba(16, 185, 129, 0.34)');
    grad.addColorStop(1, 'rgba(16, 185, 129, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(x1 + 30 * zoom, y);
    ctx.lineTo(x1 - 240 * zoom, y - 125 * zoom);
    ctx.lineTo(x1 - 240 * zoom, y - 65 * zoom);
    ctx.closePath();
    ctx.fill();

    // Floating landing marker text
    ctx.font = '700 13px Cairo, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#10B981';
    ctx.fillText('منطقة الهبوط المصرّح بها', (x1 + x2) * 0.5, y - 24 * zoom);
    ctx.restore();
  }
}

function drawRingObjective(
  ctx: CanvasRenderingContext2D,
  sx: number,
  sy: number,
  r: number,
  done: boolean,
  timeSec: number
): void {
  ctx.save();
  const color = done ? '#10B981' : '#F59E0B';
  const pulse = done ? 1 : 0.94 + 0.06 * Math.sin(timeSec * 4.5);

  ctx.strokeStyle = color;
  ctx.lineWidth = done ? 3 : 5;
  ctx.globalAlpha = done ? 0.35 : 0.92;
  ctx.beginPath();
  ctx.ellipse(sx, sy, r * 0.36 * pulse, r * 0.86 * pulse, 0, 0, Math.PI * 2);
  ctx.stroke();

  if (!done) {
    ctx.strokeStyle = 'rgba(255, 251, 235, 0.85)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(sx, sy, r * 0.28 * pulse, r * 0.72 * pulse, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

function drawBeaconObjective(
  ctx: CanvasRenderingContext2D,
  sx: number,
  sy: number,
  r: number,
  done: boolean,
  timeSec: number
): void {
  ctx.save();
  const pulseR = r * (0.45 + ((timeSec * 0.8) % 0.65));
  if (!done) {
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.55)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(sx, sy, pulseR, 0, Math.PI * 2);
    ctx.stroke();
  }

  ctx.fillStyle = done ? 'rgba(16, 185, 129, 0.45)' : '#0EA5E9';
  ctx.beginPath();
  ctx.arc(sx, sy, 12, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#F8FAFC';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(sx - 16, sy);
  ctx.lineTo(sx + 16, sy);
  ctx.moveTo(sx, sy - 16);
  ctx.lineTo(sx, sy + 16);
  ctx.stroke();
  ctx.restore();
}

function drawDropZoneObjective(
  ctx: CanvasRenderingContext2D,
  sx: number,
  sy: number,
  r: number,
  done: boolean,
  timeSec: number
): void {
  ctx.save();
  const color = done ? '#10B981' : '#F59E0B';

  // Vertical sky guide column
  if (!done) {
    const beamGrad = ctx.createLinearGradient(sx, sy, sx, sy - 260);
    beamGrad.addColorStop(0, 'rgba(245, 158, 11, 0.35)');
    beamGrad.addColorStop(1, 'rgba(245, 158, 11, 0)');
    ctx.fillStyle = beamGrad;
    ctx.fillRect(sx - r * 0.45, sy - 260, r * 0.9, 260);
  }

  // Ground pad
  ctx.fillStyle = '#1E293B';
  ctx.fillRect(sx - r * 0.5, sy - 5, r, 10);
  ctx.fillStyle = color;
  ctx.fillRect(sx - r * 0.36, sy - 3, r * 0.72, 5);

  if (!done) {
    const bob = Math.sin(timeSec * 4) * 5;
    ctx.fillStyle = '#F59E0B';
    ctx.beginPath();
    ctx.moveTo(sx, sy - 30 + bob);
    ctx.lineTo(sx - 10, sy - 46 + bob);
    ctx.lineTo(sx + 10, sy - 46 + bob);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

function drawFireObjective(
  ctx: CanvasRenderingContext2D,
  sx: number,
  sy: number,
  r: number,
  done: boolean,
  timeSec: number
): void {
  ctx.save();
  if (done) {
    // Extinguished gentle steam wisps
    ctx.fillStyle = 'rgba(203, 213, 225, 0.35)';
    ctx.beginPath();
    ctx.arc(sx, sy - 14 - ((timeSec * 14) % 24), 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  // Water target guide beam
  const beamGrad = ctx.createLinearGradient(sx, sy, sx, sy - 240);
  beamGrad.addColorStop(0, 'rgba(239, 68, 68, 0.28)');
  beamGrad.addColorStop(1, 'rgba(239, 68, 68, 0)');
  ctx.fillStyle = beamGrad;
  ctx.fillRect(sx - r * 0.42, sy - 240, r * 0.84, 240);

  // Flickering flames
  for (let i = -2; i <= 2; i++) {
    const fx = sx + i * 14;
    const flick = 24 + Math.sin(timeSec * 12 + i * 1.7) * 9;
    ctx.fillStyle = '#EF4444';
    ctx.beginPath();
    ctx.moveTo(fx - 10, sy);
    ctx.quadraticCurveTo(fx, sy - flick * 1.4, fx + 10, sy);
    ctx.fill();

    ctx.fillStyle = '#FBBF24';
    ctx.beginPath();
    ctx.moveTo(fx - 5, sy);
    ctx.quadraticCurveTo(fx, sy - flick * 0.85, fx + 5, sy);
    ctx.fill();
  }
  ctx.restore();
}

function drawAircraft(
  ctx: CanvasRenderingContext2D,
  sx: number,
  sy: number,
  plane: PlaneSprite,
  zoom: number,
  nightMode: boolean,
  livery: AircraftLivery
): void {
  ctx.save();
  ctx.translate(sx, sy);
  ctx.scale(plane.facing * zoom, zoom);
  ctx.rotate(-plane.pitch);

  // Night landing headlight cone
  if (nightMode) {
    const lightGrad = ctx.createLinearGradient(28, 2, 260, 28);
    lightGrad.addColorStop(0, 'rgba(254, 249, 195, 0.42)');
    lightGrad.addColorStop(1, 'rgba(254, 249, 195, 0)');
    ctx.fillStyle = lightGrad;
    ctx.beginPath();
    ctx.moveTo(28, 1);
    ctx.lineTo(260, -34);
    ctx.lineTo(260, 56);
    ctx.closePath();
    ctx.fill();
  }

  // Landing Gear (when deployed)
  if (plane.gearDown) {
    ctx.strokeStyle = '#94A3B8';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(8, 5);
    ctx.lineTo(12, 14);
    ctx.moveTo(-14, 5);
    ctx.lineTo(-16, 13);
    ctx.stroke();

    ctx.fillStyle = '#0F172A';
    ctx.beginPath();
    ctx.arc(12, 15, 4, 0, Math.PI * 2);
    ctx.arc(-16, 14, 3.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#CBD5E1';
    ctx.beginPath();
    ctx.arc(12, 15, 1.5, 0, Math.PI * 2);
    ctx.fill();
  }

  // Tailfin
  ctx.fillStyle = livery.tail;
  ctx.beginPath();
  ctx.moveTo(-26, -1);
  ctx.lineTo(-34, -17);
  ctx.lineTo(-22, -17);
  ctx.lineTo(-14, -2);
  ctx.closePath();
  ctx.fill();

  // Main Fuselage
  ctx.fillStyle = livery.body;
  ctx.beginPath();
  ctx.moveTo(-28, -2);
  ctx.quadraticCurveTo(0, -11, 26, -2);
  ctx.quadraticCurveTo(32, 2, 26, 6);
  ctx.lineTo(-26, 5);
  ctx.closePath();
  ctx.fill();

  // Aviation Navy Stripe
  ctx.fillStyle = livery.stripe;
  ctx.fillRect(-24, 0, 48, 3.5);

  // Cockpit Windshield
  ctx.fillStyle = '#38BDF8';
  ctx.beginPath();
  ctx.moveTo(3, -8);
  ctx.quadraticCurveTo(15, -8, 19, -2);
  ctx.lineTo(3, -2);
  ctx.closePath();
  ctx.fill();

  // Wing
  ctx.fillStyle = livery.wing;
  ctx.beginPath();
  ctx.moveTo(-8, 1);
  ctx.lineTo(10, 1);
  ctx.lineTo(4, 7);
  ctx.lineTo(-12, 6);
  ctx.closePath();
  ctx.fill();

  // Nose Spinner
  ctx.fillStyle = livery.spinner;
  ctx.beginPath();
  ctx.ellipse(29, 2, 4, 3.5, 0, 0, Math.PI * 2);
  ctx.fill();

  // Spinning Propeller Blur
  const propSpan = 10 + Math.abs(Math.sin(plane.propAngle)) * 7;
  ctx.strokeStyle = 'rgba(226, 232, 240, 0.85)';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(31, 2 - propSpan);
  ctx.lineTo(31, 2 + propSpan);
  ctx.stroke();

  ctx.restore();
}

function findLightning(runtime: MissionRuntime, cellId: string) {
  for (const ls of runtime.lightning) {
    if (ls.cellId === cellId) return ls;
  }
  return null;
}

function isWarning(ls: MissionRuntime['lightning'][number], clock: number): boolean {
  return ls.warnStart >= 0 && clock >= ls.warnStart && clock < ls.warnStart + LIGHTNING_WARN_TIME;
}

function drawStormCellBody(
  ctx: CanvasRenderingContext2D,
  mission: MissionConfig,
  cell: StormCell,
  runtime: MissionRuntime,
  toScreenX: ToScreen,
  toScreenY: ToScreen,
  zoom: number,
  width: number,
  timeSec: number
): void {
  const x1 = toScreenX(cell.x);
  const wPx = cell.width * zoom;
  if (x1 + wPx < -80 || x1 > width + 80) return;
  const yTop = toScreenY(cell.y + cell.height);
  const hPx = cell.height * zoom;
  const intensity = Math.max(0, Math.min(1, cell.intensity));

  ctx.save();
  if (cell.kind === 'storm') {
    // Translucent dark body
    ctx.fillStyle = `rgba(30, 41, 59, ${(0.18 + 0.2 * intensity).toFixed(3)})`;
    ctx.beginPath();
    ctx.roundRect(x1, yTop, wPx, hPx, 24 * zoom);
    ctx.fill();

    // Lightning warning: the whole cell flickers brighter
    const ls = cell.lightning ? findLightning(runtime, cell.id) : null;
    if (ls && isWarning(ls, runtime.clock)) {
      const flicker = 0.5 + 0.5 * Math.sin(runtime.clock * 40);
      ctx.fillStyle = `rgba(254, 240, 138, ${(0.06 + 0.12 * flicker).toFixed(3)})`;
      ctx.beginPath();
      ctx.roundRect(x1, yTop, wPx, hPx, 24 * zoom);
      ctx.fill();
    }

    // Rain streaks from the cloud base down to the ground
    const groundY = toScreenY(getTerrainHeight(mission, cell.x + cell.width / 2));
    const rainTop = yTop + 30 * zoom;
    const rainH = Math.max(40, groundY - rainTop);
    const count = Math.floor(22 + 70 * intensity);
    ctx.strokeStyle = `rgba(186, 214, 240, ${(0.3 + 0.3 * intensity).toFixed(3)})`;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    for (let i = 0; i < count; i++) {
      const prog = frac(timeSec * 1.7 + hash01(i * 3.1));
      const sx = x1 + hash01(i * 7.7 + 1) * wPx - prog * 18 * zoom;
      const sy = rainTop + prog * rainH;
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx - 5 * zoom, sy + 15 * zoom);
    }
    ctx.stroke();

    // Dark cloud mass along the top
    ctx.fillStyle = mission.nightMode ? 'rgba(15, 23, 42, 0.92)' : 'rgba(51, 65, 85, 0.88)';
    const puffR = 46 * zoom;
    const puffs = Math.max(3, Math.ceil(wPx / (puffR * 1.3)));
    const cloudPath = new Path2D();
    for (let p = 0; p <= puffs; p++) {
      const px = x1 + (p / puffs) * wPx;
      const r = puffR * (0.8 + 0.45 * hash01(p + cell.x));
      cloudPath.moveTo(px + r, yTop + 18 * zoom);
      cloudPath.arc(px, yTop + 18 * zoom, r, 0, Math.PI * 2);
    }
    ctx.fill(cloudPath);

    // A bolt lights the cloud mass and the cell body from inside
    if (ls && runtime.clock < ls.boltUntil) {
      const rem = Math.min(1, Math.max(0, ls.boltUntil - runtime.clock) / LIGHTNING_BOLT_TIME);
      ctx.fillStyle = `rgba(254, 249, 195, ${(0.14 * rem).toFixed(3)})`;
      ctx.beginPath();
      ctx.roundRect(x1, yTop, wPx, hPx, 24 * zoom);
      ctx.fill();
      ctx.fillStyle = `rgba(241, 245, 249, ${(0.55 * rem).toFixed(3)})`;
      ctx.fill(cloudPath);
    }
  } else if (cell.kind === 'ash') {
    ctx.fillStyle = `rgba(87, 83, 78, ${(0.22 + 0.3 * intensity).toFixed(3)})`;
    ctx.beginPath();
    ctx.roundRect(x1, yTop, wPx, hPx, 40 * zoom);
    ctx.fill();

    const count = Math.floor(30 + 40 * intensity);
    ctx.fillStyle = 'rgba(168, 162, 158, 0.7)';
    for (let i = 0; i < count; i++) {
      const sx = x1 + frac(hash01(i * 5.3) + timeSec * 0.04) * wPx;
      const sy = yTop + frac(hash01(i * 9.1) - timeSec * 0.06) * hPx;
      ctx.fillRect(sx, sy, 2 * zoom, 2 * zoom);
    }
  } else {
    // snow
    ctx.fillStyle = `rgba(226, 232, 240, ${(0.1 + 0.16 * intensity).toFixed(3)})`;
    ctx.beginPath();
    ctx.roundRect(x1, yTop, wPx, hPx, 40 * zoom);
    ctx.fill();

    const count = Math.floor(40 + 80 * intensity);
    ctx.fillStyle = 'rgba(248, 250, 252, 0.85)';
    ctx.beginPath();
    for (let i = 0; i < count; i++) {
      const prog = frac(timeSec * 0.35 + hash01(i * 2.3));
      const sx =
        x1 +
        frac(hash01(i * 6.1) - prog * 0.25) * wPx +
        Math.sin(timeSec * 2 + i) * 3 * zoom;
      const sy = yTop + prog * hPx;
      const r = (1.2 + hash01(i) * 1.6) * zoom;
      ctx.moveTo(sx + r, sy);
      ctx.arc(sx, sy, r, 0, Math.PI * 2);
    }
    ctx.fill();
  }
  ctx.restore();
}

/** Draws the warning column or bolt; returns the full-screen flash alpha to apply. */
function drawLightning(
  ctx: CanvasRenderingContext2D,
  mission: MissionConfig,
  cell: StormCell,
  ls: MissionRuntime['lightning'][number],
  clock: number,
  toScreenX: ToScreen,
  toScreenY: ToScreen,
  zoom: number,
  width: number
): number {
  const warning = isWarning(ls, clock);
  const bolt = clock < ls.boltUntil;
  if (!warning && !bolt) return 0;

  const sx = toScreenX(ls.strikeX);
  const halfW = LIGHTNING_STRIKE_RADIUS * zoom;
  const topY = toScreenY(cell.y + cell.height) + 22 * zoom;
  const groundY = toScreenY(getTerrainHeight(mission, ls.strikeX));
  const onScreen = sx + halfW > -20 && sx - halfW < width + 20;

  if (warning && onScreen) {
    const flicker = 0.5 + 0.5 * Math.sin(clock * 30);
    ctx.save();
    ctx.fillStyle = `rgba(250, 204, 21, ${(0.1 + 0.1 * flicker).toFixed(3)})`;
    ctx.fillRect(sx - halfW, topY, halfW * 2, groundY - topY);
    ctx.strokeStyle = `rgba(250, 204, 21, ${(0.55 + 0.35 * flicker).toFixed(3)})`;
    ctx.lineWidth = 2;
    ctx.setLineDash([8, 6]);
    ctx.beginPath();
    ctx.moveTo(sx - halfW, topY);
    ctx.lineTo(sx - halfW, groundY);
    ctx.moveTo(sx + halfW, topY);
    ctx.lineTo(sx + halfW, groundY);
    ctx.stroke();
    ctx.setLineDash([]);

    // ⚡ zigzag marker
    const my = topY + 26;
    ctx.fillStyle = '#FACC15';
    ctx.beginPath();
    ctx.moveTo(sx + 4, my - 14);
    ctx.lineTo(sx - 7, my + 2);
    ctx.lineTo(sx - 1, my + 2);
    ctx.lineTo(sx - 5, my + 15);
    ctx.lineTo(sx + 7, my - 2);
    ctx.lineTo(sx + 1, my - 2);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  if (!bolt) return 0;

  if (onScreen) {
    ctx.save();
    const segs = 9;
    const drawPath = () => {
      ctx.beginPath();
      ctx.moveTo(sx, topY);
      for (let k = 1; k < segs; k++) {
        const t = k / segs;
        const jitter = Math.sin(ls.strikeX * 0.37 + k * 1.9 + ls.boltUntil * 3) * 16 * zoom;
        ctx.lineTo(sx + jitter, topY + (groundY - topY) * t);
      }
      ctx.lineTo(sx, groundY);
    };
    ctx.strokeStyle = 'rgba(253, 224, 71, 0.5)';
    ctx.lineWidth = 7;
    drawPath();
    ctx.stroke();
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 2.4;
    drawPath();
    ctx.stroke();

    // Soft additive glow where the bolt hits the ground
    const rem = Math.min(1, Math.max(0, ls.boltUntil - clock) / LIGHTNING_BOLT_TIME);
    const glowR = 170 * zoom;
    const glow = ctx.createRadialGradient(sx, groundY, 0, sx, groundY, glowR);
    glow.addColorStop(0, `rgba(254, 240, 138, ${(0.38 * rem).toFixed(3)})`);
    glow.addColorStop(1, 'rgba(254, 240, 138, 0)');
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = glow;
    ctx.fillRect(sx - glowR, groundY - glowR, glowR * 2, glowR * 2);
    ctx.restore();
  }

  const remaining = Math.max(0, ls.boltUntil - clock) / LIGHTNING_BOLT_TIME;
  return Math.min(1, remaining) * (onScreen ? 0.38 : 0.16);
}

function drawScreenRain(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  rain: number,
  timeSec: number,
  camPx: number
): void {
  const count = Math.floor(220 * Math.min(1, rain));
  if (count <= 0) return;
  ctx.save();
  ctx.strokeStyle = `rgba(203, 225, 245, ${(0.22 + 0.25 * rain).toFixed(3)})`;
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  const spanW = width + 80;
  for (let i = 0; i < count; i++) {
    const prog = frac(timeSec * (1.3 + hash01(i) * 0.6) + hash01(i * 3.7));
    const sy = prog * (height + 40) - 20;
    const baseX = hash01(i * 5.9) * spanW - camPx * 0.25;
    const sx = (((baseX - prog * 40) % spanW) + spanW) % spanW - 40;
    ctx.moveTo(sx, sy);
    ctx.lineTo(sx - 5, sy + 16);
  }
  ctx.stroke();
  ctx.restore();
}

function drawParallaxSkyline(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  offsetX: number,
  baseFromBottom: number,
  maxH: number,
  color: string,
  windowColor: string,
  seed: number
): void {
  const cell = 72;
  const startIdx = Math.floor(offsetX / cell) - 1;
  const endIdx = Math.ceil((offsetX + width) / cell) + 1;
  const groundY = height - baseFromBottom;

  ctx.fillStyle = color;
  ctx.fillRect(0, groundY, width, baseFromBottom);
  for (let k = startIdx; k <= endIdx; k++) {
    const bx = k * cell - offsetX;
    const bw = 44 + hash01(k * 1.7 + seed) * 26;
    const bh = 40 + hash01(k * 3.1 + seed) * maxH;
    ctx.fillStyle = color;
    ctx.fillRect(bx, groundY - bh, bw, bh + 1);
  }

  ctx.fillStyle = windowColor;
  for (let k = startIdx; k <= endIdx; k++) {
    const bx = k * cell - offsetX;
    const bw = 44 + hash01(k * 1.7 + seed) * 26;
    const bh = 40 + hash01(k * 3.1 + seed) * maxH;
    for (let r = 0; r * 13 + 10 < bh - 6; r++) {
      for (let c = 0; c * 10 + 6 < bw - 6; c++) {
        if (hash01(k * 13 + r * 7.3 + c * 3.1 + seed) > 0.78) {
          ctx.fillRect(bx + 5 + c * 10, groundY - bh + 8 + r * 13, 3, 4);
        }
      }
    }
  }
}

/** Lit window grids on flat-topped terrain towers (city scenery). */
function drawTowerWindows(
  ctx: CanvasRenderingContext2D,
  points: TerrainPoint[],
  toScreenX: ToScreen,
  toScreenY: ToScreen,
  zoom: number,
  width: number
): void {
  ctx.save();
  for (let i = 0; i < points.length - 1; i++) {
    const p = points[i];
    const q = points[i + 1];
    if (p.y !== q.y || p.y <= 200 || q.x - p.x > 400) continue;
    const x1 = toScreenX(p.x);
    const x2 = toScreenX(q.x);
    if (x2 < -20 || x1 > width + 20) continue;
    const base = i > 0 ? points[i - 1].y : 90;
    const top = toScreenY(p.y);
    const bottom = toScreenY(base);
    const colStep = 14 * zoom;
    const rowStep = 18 * zoom;
    const winW = 6 * zoom;
    const winH = 8 * zoom;
    let r = 0;
    for (let wy = top + 10 * zoom; wy < bottom - 10 * zoom; wy += rowStep, r++) {
      let c = 0;
      for (let wx = x1 + 6 * zoom; wx < x2 - 6 * zoom - winW * 0.5; wx += colStep, c++) {
        const lit = hash01(i * 31 + r * 7 + c * 3) > 0.45;
        ctx.fillStyle = lit ? 'rgba(253, 230, 138, 0.85)' : 'rgba(30, 41, 59, 0.9)';
        ctx.fillRect(wx, wy, winW, winH);
      }
    }
    // Roof antenna light
    ctx.fillStyle = 'rgba(248, 113, 113, 0.9)';
    ctx.fillRect((x1 + x2) / 2 - 1.5 * zoom, top - 10 * zoom, 3 * zoom, 10 * zoom);
  }
  ctx.restore();
}

function drawCanyonCeiling(
  ctx: CanvasRenderingContext2D,
  mission: MissionConfig,
  toScreenY: ToScreen,
  zoom: number,
  width: number,
  cameraX: number
): void {
  const edgeBase = toScreenY(mission.ceiling + 30);
  if (edgeBase <= 0) return;
  ctx.save();
  const grad = ctx.createLinearGradient(0, 0, 0, edgeBase + 20);
  grad.addColorStop(0, mission.sky.terrainFill);
  grad.addColorStop(1, mission.sky.terrainTop);
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(width, 0);
  for (let x = width; x >= -24; x -= 24) {
    const wx = x / zoom + cameraX;
    const jag = (Math.sin(wx * 0.05) * 0.5 + 0.5) * 9 + (Math.sin(wx * 0.13 + 1.3) * 0.5 + 0.5) * 6;
    ctx.lineTo(x, edgeBase - jag * zoom);
  }
  ctx.closePath();
  ctx.fill();

  // Rock strata lines
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.18)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (let band = 1; band <= 3; band++) {
    const y = edgeBase - band * 26 * zoom;
    if (y < 0) break;
    ctx.moveTo(0, y);
    ctx.lineTo(width, y + Math.sin(band + cameraX * 0.002) * 4);
  }
  ctx.stroke();
  ctx.restore();
}

function drawHospitalSign(
  ctx: CanvasRenderingContext2D,
  runway: NonNullable<MissionConfig['hospitalRunway']>,
  toScreenX: ToScreen,
  toScreenY: ToScreen,
  zoom: number
): void {
  const x1 = toScreenX(runway.xStart);
  const x2 = toScreenX(runway.xEnd);
  const y = toScreenY(runway.y);
  const towerX = x2 - 55 * zoom;
  const signX = towerX + 11 * zoom;
  const signY = y - 84 * zoom;
  const s = 16 * zoom;

  ctx.save();
  ctx.fillStyle = '#F8FAFC';
  ctx.beginPath();
  ctx.roundRect(signX - s / 2, signY - s / 2, s, s, 3 * zoom);
  ctx.fill();
  ctx.fillStyle = '#DC2626';
  ctx.fillRect(signX - s * 0.12, signY - s * 0.36, s * 0.24, s * 0.72);
  ctx.fillRect(signX - s * 0.36, signY - s * 0.12, s * 0.72, s * 0.24);

  ctx.font = '700 12px Cairo, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#F87171';
  ctx.fillText(runway.name, (x1 + x2) * 0.5, y - 28 * zoom);
  ctx.restore();
}

function drawSurvivorFigure(
  ctx: CanvasRenderingContext2D,
  x: number,
  groundY: number,
  zoom: number,
  index: number,
  timeSec: number
): void {
  const headY = groundY - 15 * zoom;
  ctx.strokeStyle = '#1E293B';
  ctx.lineWidth = 1.6 * zoom;
  // legs
  ctx.beginPath();
  ctx.moveTo(x, groundY - 6 * zoom);
  ctx.lineTo(x - 2.5 * zoom, groundY);
  ctx.moveTo(x, groundY - 6 * zoom);
  ctx.lineTo(x + 2.5 * zoom, groundY);
  ctx.stroke();
  // body
  ctx.strokeStyle = SHIRT_COLORS[index % SHIRT_COLORS.length];
  ctx.lineWidth = 3 * zoom;
  ctx.beginPath();
  ctx.moveTo(x, groundY - 12 * zoom);
  ctx.lineTo(x, groundY - 6 * zoom);
  ctx.stroke();
  // waving arm
  const wave = Math.sin(timeSec * 6 + index * 1.3) * 0.6;
  ctx.strokeStyle = '#F5D0A9';
  ctx.lineWidth = 1.5 * zoom;
  ctx.beginPath();
  ctx.moveTo(x, groundY - 11 * zoom);
  ctx.lineTo(x + Math.sin(wave + 0.5) * 6 * zoom, groundY - 11 * zoom - Math.cos(wave + 0.5) * 6 * zoom);
  ctx.moveTo(x, groundY - 11 * zoom);
  ctx.lineTo(x - 3 * zoom, groundY - 7 * zoom);
  ctx.stroke();
  // head
  ctx.fillStyle = '#F5D0A9';
  ctx.beginPath();
  ctx.arc(x, headY, 2.6 * zoom, 0, Math.PI * 2);
  ctx.fill();
}

function drawRescueSite(
  ctx: CanvasRenderingContext2D,
  obj: MissionObjective,
  x1: number,
  x2: number,
  y: number,
  zoom: number,
  done: boolean,
  remaining: number,
  timeSec: number,
  nightMode: boolean
): void {
  ctx.save();
  const w = x2 - x1;

  // Dirt strip
  ctx.fillStyle = '#4A3424';
  ctx.fillRect(x1 - 4 * zoom, y + 4 * zoom, w + 8 * zoom, 7 * zoom);
  ctx.fillStyle = '#7C5A3A';
  ctx.fillRect(x1, y - 3 * zoom, w, 8 * zoom);
  ctx.fillStyle = '#D6B98C';
  for (let px = x1 + 24 * zoom; px < x2 - 24 * zoom; px += 40 * zoom) {
    ctx.fillRect(px, y - 0.5 * zoom, 14 * zoom, 2 * zoom);
  }

  // Edge markers
  ctx.fillStyle = done ? '#10B981' : '#F97316';
  for (const ex of [x1, x2]) {
    ctx.beginPath();
    ctx.moveTo(ex, y - 3 * zoom);
    ctx.lineTo(ex - 5 * zoom, y - 12 * zoom);
    ctx.lineTo(ex + 5 * zoom, y - 12 * zoom);
    ctx.closePath();
    ctx.fill();
  }

  // Night torches
  if (nightMode) {
    for (const tx of [x1 + 6 * zoom, x2 - 6 * zoom]) {
      const flick = 0.7 + 0.3 * Math.sin(timeSec * 13 + tx);
      const glow = ctx.createRadialGradient(tx, y - 10 * zoom, 1, tx, y - 10 * zoom, 22 * zoom);
      glow.addColorStop(0, `rgba(251, 146, 60, ${(0.55 * flick).toFixed(3)})`);
      glow.addColorStop(1, 'rgba(251, 146, 60, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(tx, y - 10 * zoom, 22 * zoom, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FDBA74';
      ctx.beginPath();
      ctx.arc(tx, y - 10 * zoom, 2.6 * zoom * flick, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Flag pole
  const poleX = x1 + 18 * zoom;
  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = 2 * zoom;
  ctx.beginPath();
  ctx.moveTo(poleX, y - 3 * zoom);
  ctx.lineTo(poleX, y - 48 * zoom);
  ctx.stroke();
  const flutter = Math.sin(timeSec * 7) * 3 * zoom;
  ctx.fillStyle = done ? '#10B981' : '#F97316';
  ctx.beginPath();
  ctx.moveTo(poleX, y - 48 * zoom);
  ctx.lineTo(poleX + 20 * zoom, y - 42 * zoom + flutter);
  ctx.lineTo(poleX, y - 35 * zoom);
  ctx.closePath();
  ctx.fill();

  // Survivors waiting beside the flag
  const drawn = Math.min(6, remaining);
  for (let i = 0; i < drawn; i++) {
    drawSurvivorFigure(ctx, poleX + (16 + i * 11) * zoom, y - 3 * zoom, zoom, i, timeSec);
  }

  // Orange smoke signal while open
  if (!done) {
    const smokeX = x2 - 22 * zoom;
    for (let k = 0; k < 5; k++) {
      const t = frac(timeSec * 0.45 + k * 0.2);
      const cx = smokeX + Math.sin(t * 4 + k) * 6 * zoom - t * 26 * zoom;
      const cy = y - 8 * zoom - t * 120 * zoom;
      const r = (5 + t * 13) * zoom;
      ctx.fillStyle = `rgba(251, 146, 60, ${((1 - t) * 0.45).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Label
  ctx.font = '700 12px Cairo, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = done ? '#10B981' : '#FB923C';
  const text = remaining > 0 ? `${obj.label} · ${remaining}` : `${obj.label} ✓`;
  ctx.fillText(text, (x1 + x2) * 0.5, y - 62 * zoom);
  ctx.restore();
}

function drawRaftObjective(
  ctx: CanvasRenderingContext2D,
  sx: number,
  sy: number,
  r: number,
  zoom: number,
  done: boolean,
  survivors: number,
  timeSec: number
): void {
  ctx.save();
  const n = Math.max(1, Math.min(5, survivors));
  const bob = Math.sin(timeSec * 2.6) * 2 * zoom;

  if (!done) {
    // Guide beam
    const beamGrad = ctx.createLinearGradient(sx, sy, sx, sy - 260);
    beamGrad.addColorStop(0, 'rgba(251, 146, 60, 0.32)');
    beamGrad.addColorStop(1, 'rgba(251, 146, 60, 0)');
    ctx.fillStyle = beamGrad;
    ctx.fillRect(sx - r * 0.45, sy - 260, r * 0.9, 260);

    // Orange ring marker on the water
    const pulse = 0.9 + 0.1 * Math.sin(timeSec * 4.5);
    ctx.strokeStyle = '#FB923C';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(sx, sy, r * 0.5 * pulse, r * 0.12 * pulse, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Heads bobbing in the water
    for (let i = 0; i < n; i++) {
      const hx = sx + (i - (n - 1) / 2) * 12 * zoom;
      const hy = sy - 3 * zoom + Math.sin(timeSec * 3 + i * 1.4) * 2 * zoom;
      ctx.fillStyle = '#F5D0A9';
      ctx.beginPath();
      ctx.arc(hx, hy, 3.5 * zoom, 0, Math.PI * 2);
      ctx.fill();
      const wave = Math.sin(timeSec * 6 + i) * 4 * zoom;
      ctx.strokeStyle = '#F5D0A9';
      ctx.lineWidth = 1.4 * zoom;
      ctx.beginPath();
      ctx.moveTo(hx + 3 * zoom, hy + 1 * zoom);
      ctx.lineTo(hx + 6 * zoom, hy - 6 * zoom + wave * 0.4);
      ctx.stroke();
    }
  } else {
    // Orange raft carrying the Survivors
    const rw = Math.max(34, 12 * n + 12) * zoom;
    ctx.fillStyle = '#EA580C';
    ctx.beginPath();
    ctx.roundRect(sx - rw / 2, sy - 5 * zoom + bob, rw, 9 * zoom, 4 * zoom);
    ctx.fill();
    ctx.fillStyle = '#FDE047';
    ctx.fillRect(sx - rw / 2 + 3 * zoom, sy - 1.5 * zoom + bob, rw - 6 * zoom, 1.6 * zoom);
    for (let i = 0; i < n; i++) {
      const hx = sx + (i - (n - 1) / 2) * 10 * zoom;
      ctx.strokeStyle = SHIRT_COLORS[i % SHIRT_COLORS.length];
      ctx.lineWidth = 3 * zoom;
      ctx.beginPath();
      ctx.moveTo(hx, sy - 5 * zoom + bob);
      ctx.lineTo(hx, sy - 10 * zoom + bob);
      ctx.stroke();
      ctx.fillStyle = '#F5D0A9';
      ctx.beginPath();
      ctx.arc(hx, sy - 13 * zoom + bob, 2.6 * zoom, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

/* ───────────── Weather & water polish ───────────── */

const SEA_LEVEL = 28;
const WATER_LIMIT = 30.5;

/** Rain wetness at x: stage-wide Rain or a storm Storm Cell overhead (0-1). */
function wetnessAt(mission: MissionConfig, x: number): number {
  let w = mission.rain ?? 0;
  for (const c of mission.stormCells ?? []) {
    if (c.kind === 'storm' && x >= c.x && x <= c.x + c.width && c.intensity > w) w = c.intensity;
  }
  return w;
}

function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function drawOceanWater(
  ctx: CanvasRenderingContext2D,
  mission: MissionConfig,
  startWx: number,
  endWx: number,
  step: number,
  toScreenX: ToScreen,
  toScreenY: ToScreen,
  zoom: number,
  width: number,
  height: number,
  timeSec: number,
  cameraX: number
): void {
  const seaY = toScreenY(SEA_LEVEL);
  if (seaY > height + 10) return;
  const lr = mission.landingRunway;
  // The carrier floats on the sea: treat the water under its deck as open sea.
  const effHeight = (wx: number) =>
    lr.isCarrier && wx >= lr.xStart - 30 && wx <= lr.xEnd + 40
      ? SEA_LEVEL
      : getTerrainHeight(mission, wx);

  // Build the water spans (where the ground is at sea level) as one clip path.
  const clip = new Path2D();
  let spanCount = 0;
  let spanStart: number | null = null;
  let prevX = startWx;
  let prevH = effHeight(startWx);
  const pushSpan = (a: number, b: number) => {
    const sa = toScreenX(a);
    const sb = toScreenX(b);
    if (sb < -10 || sa > width + 10 || sb - sa < 0.5) return;
    clip.rect(sa, seaY - 10, sb - sa, height - seaY + 40);
    spanCount++;
  };
  if (prevH <= WATER_LIMIT) spanStart = startWx;
  forEachTerrainX(mission.terrainPoints, startWx + step, endWx, step, (wx) => {
    const h = effHeight(wx);
    const wasWater = prevH <= WATER_LIMIT;
    const isWater = h <= WATER_LIMIT;
    if (wasWater !== isWater) {
      const t = h !== prevH ? (WATER_LIMIT - prevH) / (h - prevH) : 0.5;
      const cross = prevX + Math.max(0, Math.min(1, t)) * (wx - prevX);
      if (isWater) spanStart = cross;
      else if (spanStart !== null) {
        pushSpan(spanStart, cross);
        spanStart = null;
      }
    }
    prevX = wx;
    prevH = h;
  });
  if (spanStart !== null) pushSpan(spanStart, endWx + step);
  if (spanCount === 0) return;

  const [r, g, b] = hexToRgb(mission.sky.waterColor ?? '#0E3A5D');
  const muddy = r > b; // flood water is brown
  ctx.save();
  ctx.clip(clip);

  // Water body with a depth gradient
  const depth = ctx.createLinearGradient(0, seaY, 0, height);
  depth.addColorStop(0, `rgb(${Math.min(255, r + 18)}, ${Math.min(255, g + 18)}, ${Math.min(255, b + 18)})`);
  depth.addColorStop(0.35, `rgb(${r}, ${g}, ${b})`);
  depth.addColorStop(1, `rgb(${Math.round(r * 0.45)}, ${Math.round(g * 0.45)}, ${Math.round(b * 0.5)})`);
  ctx.fillStyle = depth;
  ctx.fillRect(0, seaY, width, height - seaY + 20);

  // Sun / moon reflection column and scattered glints
  const glint = mission.nightMode
    ? '226, 232, 240'
    : muddy
      ? '231, 214, 180'
      : '255, 247, 214';
  const glintBase = muddy ? 0.22 : 0.42;
  const sunX = width * mission.sky.sunXRatio;
  for (let j = 0; j < 7; j++) {
    const a = glintBase * (1 - j / 8) * (0.65 + 0.35 * Math.sin(timeSec * 2.4 + j * 1.7));
    if (a <= 0.02) continue;
    const gw = (34 - j * 3.5) * zoom * (0.75 + 0.25 * Math.sin(timeSec * 3 + j));
    ctx.fillStyle = `rgba(${glint}, ${a.toFixed(3)})`;
    ctx.fillRect(sunX - gw / 2 + Math.sin(timeSec * 1.3 + j) * 4, seaY + (5 + j * 7) * zoom, gw, 1.8 * zoom);
  }
  const cell = 130;
  const firstK = Math.floor(cameraX / cell);
  const lastK = Math.ceil((cameraX + width / zoom) / cell);
  for (let k = firstK; k <= lastK; k++) {
    const tw = Math.sin(timeSec * 2.1 + hash01(k * 3.7) * 6.28);
    if (tw < 0.2) continue;
    const gx = toScreenX(k * cell + hash01(k * 1.3) * 90);
    const gy = seaY + (6 + hash01(k * 5.9) * 40) * zoom;
    ctx.fillStyle = `rgba(${glint}, ${(glintBase * 0.7 * tw).toFixed(3)})`;
    ctx.fillRect(gx, gy, (8 + hash01(k * 2.2) * 14) * zoom, 1.4 * zoom);
  }

  // Animated wave crests (bright surface line + a softer one below)
  ctx.lineWidth = 2;
  ctx.strokeStyle = muddy ? 'rgba(214, 196, 160, 0.4)' : 'rgba(186, 230, 253, 0.42)';
  ctx.beginPath();
  for (let sx = 0; sx <= width + 22; sx += 22) {
    const wave = Math.sin((sx + cameraX * zoom) * 0.04 + timeSec * 3) * 3;
    if (sx === 0) ctx.moveTo(sx, seaY + wave);
    else ctx.lineTo(sx, seaY + wave);
  }
  ctx.stroke();
  ctx.lineWidth = 1.2;
  ctx.strokeStyle = muddy ? 'rgba(120, 98, 66, 0.45)' : 'rgba(125, 211, 252, 0.18)';
  ctx.beginPath();
  for (let sx = 0; sx <= width + 30; sx += 30) {
    const wave = Math.sin((sx + cameraX * zoom * 0.8) * 0.03 - timeSec * 2) * 2.5;
    const wy = seaY + 14 * zoom + wave;
    if (sx === 0) ctx.moveTo(sx, wy);
    else ctx.lineTo(sx, wy);
  }
  ctx.stroke();
  ctx.restore();
}

/** Small animated splash ticks where rain hits the ground, water and runways. */
function drawRainSplashes(
  ctx: CanvasRenderingContext2D,
  mission: MissionConfig,
  cameraX: number,
  viewW: number,
  toScreenX: ToScreen,
  toScreenY: ToScreen,
  zoom: number,
  timeSec: number
): void {
  const spacing = 38;
  const firstK = Math.floor(cameraX / spacing) - 1;
  const lastK = Math.ceil((cameraX + viewW) / spacing) + 1;
  ctx.save();
  ctx.strokeStyle = 'rgba(203, 225, 245, 0.75)';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  for (let k = firstK; k <= lastK; k++) {
    const wx = k * spacing + hash01(k * 1.91) * 26;
    const wet = wetnessAt(mission, wx);
    if (wet <= 0.02 || hash01(k * 3.33) > wet * 1.15) continue;
    const phase = frac(timeSec * 2.3 + hash01(k * 7.07));
    if (phase > 0.4) continue;
    const t = phase / 0.4; // 0 → 1 over the splash life
    const sx = toScreenX(wx);
    const sy = toScreenY(getTerrainHeight(mission, wx)) - 1;
    const spread = (2 + 5 * t) * zoom;
    const lift = (1.5 + 4 * (1 - Math.abs(t - 0.4) * 1.4)) * zoom;
    ctx.moveTo(sx - 1 * zoom, sy);
    ctx.lineTo(sx - spread, sy - lift);
    ctx.moveTo(sx + 1 * zoom, sy);
    ctx.lineTo(sx + spread, sy - lift);
  }
  ctx.stroke();
  ctx.restore();
}

/** Wet gloss (with reflected lights at night) or an icy tint on a runway or strip. */
function drawSurfaceSheen(
  ctx: CanvasRenderingContext2D,
  x1: number,
  x2: number,
  y: number,
  zoom: number,
  wet: number,
  icy: boolean,
  nightMode: boolean,
  timeSec: number
): void {
  const w = x2 - x1;
  if (w <= 0) return;
  ctx.save();
  if (icy) {
    ctx.fillStyle = 'rgba(186, 230, 253, 0.32)';
    ctx.fillRect(x1, y - 3 * zoom, w, 8 * zoom);
    ctx.fillStyle = 'rgba(240, 249, 255, 0.55)';
    for (let px = x1 + 10 * zoom; px < x2 - 10 * zoom; px += 57 * zoom) {
      ctx.fillRect(px, y - 2.6 * zoom, 18 * zoom, 0.9 * zoom);
    }
  }
  if (wet > 0.02) {
    // Glossy band along the asphalt
    ctx.fillStyle = `rgba(203, 213, 225, ${(0.08 + 0.14 * wet).toFixed(3)})`;
    ctx.fillRect(x1, y - 3 * zoom, w, 2.2 * zoom);
    // Slow sheen sweeping along the surface
    const sweepW = Math.min(w, 140 * zoom);
    const sweepX = x1 + frac(timeSec * 0.12) * (w + sweepW) - sweepW;
    const sx1 = Math.max(x1, sweepX);
    const sx2 = Math.min(x2, sweepX + sweepW);
    if (sx2 > sx1) {
      ctx.fillStyle = `rgba(255, 255, 255, ${(0.1 * wet).toFixed(3)})`;
      ctx.fillRect(sx1, y - 3 * zoom, sx2 - sx1, 6 * zoom);
    }
    // Reflected runway lights at night
    if (nightMode) {
      ctx.fillStyle = `rgba(253, 224, 71, ${(0.28 * wet + 0.06).toFixed(3)})`;
      for (let lx = x1; lx <= x2; lx += 48 * zoom) {
        ctx.beginPath();
        ctx.ellipse(lx, y + 2 * zoom, 2.4 * zoom, 5.5 * zoom, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  ctx.restore();
}
