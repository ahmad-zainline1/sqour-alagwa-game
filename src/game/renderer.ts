import { getTerrainHeight } from '../data/missions';
import {
  AircraftState,
  DroppedPayload,
  FlightPhase,
  MissionConfig,
  MissionObjective,
  Particle,
} from '../types/game';

interface CameraState {
  x: number;
  y: number;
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
  camera: CameraState
): void {
  // Smooth camera tracking with slight look-ahead in facing direction
  const zoom = width < 768 ? 0.72 : width < 1100 ? 0.85 : 0.96;
  const viewW = width / zoom;
  const viewH = height / zoom;

  const lookAheadX = aircraft.facing * Math.min(220, 90 + aircraft.speed * 0.42);
  const targetCamX = Math.max(
    0,
    Math.min(mission.worldWidth - viewW, aircraft.x + lookAheadX - viewW * 0.5)
  );
  const targetCamY = Math.max(
    -35,
    Math.min(mission.ceiling - viewH * 0.65, aircraft.y - viewH * 0.42)
  );

  camera.x += (targetCamX - camera.x) * 0.1;
  camera.y += (targetCamY - camera.y) * 0.1;

  const toScreenX = (wx: number) => (wx - camera.x) * zoom;
  const toScreenY = (wy: number) => height - (wy - camera.y) * zoom;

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

  // 3. Parallax Distant Mountains (skip on open ocean except soft horizon)
  if (!mission.isOcean) {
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

  // 5. Wind / Storm Zones
  for (const wz of mission.windZones) {
    const x1 = toScreenX(wz.x);
    const yTop = toScreenY(wz.y + wz.height);
    const wPx = wz.width * zoom;
    const hPx = wz.height * zoom;
    if (x1 + wPx < -40 || x1 > width + 40) continue;

    ctx.save();
    ctx.fillStyle =
      wz.kind === 'storm'
        ? 'rgba(30, 41, 59, 0.32)'
        : 'rgba(226, 232, 240, 0.14)';
    ctx.beginPath();
    ctx.roundRect(x1, yTop, wPx, hPx, 18);
    ctx.fill();

    // Animated wind streaks
    ctx.strokeStyle =
      wz.kind === 'storm'
        ? 'rgba(148, 163, 184, 0.5)'
        : 'rgba(255, 255, 255, 0.38)';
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
    ctx.restore();
  }

  // 6. Ocean Water Layer (for ocean mission)
  if (mission.isOcean && mission.sky.waterColor) {
    const seaY = toScreenY(28);
    ctx.fillStyle = mission.sky.waterColor;
    ctx.fillRect(0, seaY, width, height - seaY + 20);
    // Animated wave crests
    ctx.strokeStyle = 'rgba(186, 230, 253, 0.35)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let sx = 0; sx <= width; sx += 22) {
      const wave = Math.sin((sx + camera.x * zoom) * 0.04 + timeSec * 3) * 3;
      if (sx === 0) ctx.moveTo(sx, seaY + wave);
      else ctx.lineTo(sx, seaY + wave);
    }
    ctx.stroke();
  }

  // 7. Terrain Polygon
  const stepWorld = 32;
  const startWx = Math.max(0, Math.floor(camera.x / stepWorld) * stepWorld - stepWorld);
  const endWx = Math.min(mission.worldWidth, camera.x + viewW + stepWorld * 2);

  ctx.beginPath();
  ctx.moveTo(toScreenX(startWx), height + 10);
  for (let wx = startWx; wx <= endWx; wx += stepWorld) {
    const gy = getTerrainHeight(mission, wx);
    ctx.lineTo(toScreenX(wx), toScreenY(gy));
  }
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
  for (let wx = startWx; wx <= endWx; wx += stepWorld) {
    const gy = getTerrainHeight(mission, wx);
    const sx = toScreenX(wx);
    const sy = toScreenY(gy);
    if (wx === startWx) ctx.moveTo(sx, sy);
    else ctx.lineTo(sx, sy);
  }
  ctx.stroke();

  // 8. Departure & Landing Runways (or Aircraft Carrier)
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

  // 9. Mission Objectives
  for (const obj of objectives) {
    const done = completedIds.has(obj.id);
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
    }
  }

  // 10. Dropped Payloads
  for (const p of payloads) {
    if (!p.active) continue;
    const sx = toScreenX(p.x);
    const sy = toScreenY(p.y);
    if (p.kind === 'crate') {
      // Parachute canopy + crate
      ctx.strokeStyle = '#E2E8F0';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(sx - 8 * zoom, sy - 14 * zoom);
      ctx.lineTo(sx, sy);
      ctx.lineTo(sx + 8 * zoom, sy - 14 * zoom);
      ctx.stroke();

      ctx.fillStyle = '#F59E0B';
      ctx.beginPath();
      ctx.arc(sx, sy - 14 * zoom, 11 * zoom, Math.PI, 0);
      ctx.fill();

      ctx.fillStyle = '#F8FAFC';
      ctx.fillRect(sx - 6 * zoom, sy - 4 * zoom, 12 * zoom, 10 * zoom);
      ctx.fillStyle = '#EF4444';
      ctx.fillRect(sx - 1.5 * zoom, sy - 2 * zoom, 3 * zoom, 6 * zoom);
      ctx.fillRect(sx - 3 * zoom, sy - 0.5 * zoom, 6 * zoom, 3 * zoom);
    } else {
      ctx.fillStyle = 'rgba(56, 189, 248, 0.85)';
      ctx.beginPath();
      ctx.ellipse(sx, sy, 9 * zoom, 14 * zoom, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // 11. Particles
  for (const pt of particles) {
    const sx = toScreenX(pt.x);
    const sy = toScreenY(pt.y);
    const alpha = Math.max(0, pt.life / pt.maxLife);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = pt.color;
    ctx.beginPath();
    ctx.arc(sx, sy, pt.size * zoom * (1.2 - alpha * 0.4), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // 12. Aircraft Sprite
  drawAircraft(
    ctx,
    toScreenX(aircraft.x),
    toScreenY(aircraft.y + 11),
    aircraft,
    zoom,
    mission.nightMode
  );

  // 13. Next Target Off-Screen Guidance Arrow
  const nextObj = objectives.find((o) => !completedIds.has(o.id));
  const guideX = nextObj
    ? nextObj.x
    : (mission.landingRunway.xStart + mission.landingRunway.xEnd) * 0.5;
  const guideY = nextObj
    ? nextObj.type === 'drop' || nextObj.type === 'fire'
      ? nextObj.y + 180
      : nextObj.y
    : mission.landingRunway.y + 90;
  const guideLabel = nextObj ? nextObj.label : 'مدرج الهبوط';
  const guideColor = nextObj ? '#F59E0B' : '#10B981';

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
  plane: AircraftState,
  zoom: number,
  nightMode: boolean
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
  ctx.fillStyle = '#F59E0B';
  ctx.beginPath();
  ctx.moveTo(-26, -1);
  ctx.lineTo(-34, -17);
  ctx.lineTo(-22, -17);
  ctx.lineTo(-14, -2);
  ctx.closePath();
  ctx.fill();

  // Main Fuselage
  ctx.fillStyle = '#F8FAFC';
  ctx.beginPath();
  ctx.moveTo(-28, -2);
  ctx.quadraticCurveTo(0, -11, 26, -2);
  ctx.quadraticCurveTo(32, 2, 26, 6);
  ctx.lineTo(-26, 5);
  ctx.closePath();
  ctx.fill();

  // Aviation Navy Stripe
  ctx.fillStyle = '#1D4ED8';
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
  ctx.fillStyle = '#CBD5E1';
  ctx.beginPath();
  ctx.moveTo(-8, 1);
  ctx.lineTo(10, 1);
  ctx.lineTo(4, 7);
  ctx.lineTo(-12, 6);
  ctx.closePath();
  ctx.fill();

  // Nose Spinner
  ctx.fillStyle = '#F59E0B';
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
