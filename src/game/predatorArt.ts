/*
 * Cartoon Predator drawings for the Savanna Stages.
 *
 * Everything is drawn in a local frame: the origin is the ground point under the animal,
 * +x points the way it faces, and negative y is up. One unit = one world metre at zoom 1,
 * the same units drawSurvivorFigure uses (a Survivor is about 18 units tall).
 * The look is friendly and readable for children: flat shapes, round eyes, no teeth or gore.
 */

export type PredatorKind = 'lion' | 'wolves' | 'crocodile' | 'hyena';
export type PredatorPose = 'idle' | 'run' | 'retreat' | 'pounce';

const TAU = Math.PI * 2;
const OUTLINE = 'rgba(30, 41, 59, 0.55)';

interface Motion {
  /** Leg cycle phase (radians). */
  phase: number;
  /** Upward body bob in units (>= 0). */
  bob: number;
  /** 0-1 breathing pulse used in idle. */
  breath: number;
  running: boolean;
  pounce: boolean;
  earsBack: boolean;
}

function motionFor(pose: PredatorPose, timeSec: number, runRate: number, seed: number): Motion {
  const rate = pose === 'retreat' ? runRate * 1.2 : runRate;
  const running = pose === 'run' || pose === 'retreat';
  const phase = timeSec * rate + seed;
  return {
    phase,
    bob: running ? Math.abs(Math.sin(phase)) * 1.6 : 0,
    breath: 0.5 + 0.5 * Math.sin(timeSec * 2.2 + seed),
    running,
    pounce: pose === 'pounce',
    earsBack: pose === 'retreat' || pose === 'pounce',
  };
}

/** Angle of a leg from vertical: positive swings it forward. */
function legAngle(m: Motion, front: boolean, near: boolean): number {
  if (m.pounce) return front ? 1.05 : -1.0;
  if (!m.running) return 0;
  const offset = (front ? 0 : Math.PI) + (near ? 0 : 0.9);
  return Math.sin(m.phase + offset) * 0.62;
}

function drawLeg(
  ctx: CanvasRenderingContext2D,
  hipX: number,
  hipY: number,
  len: number,
  angle: number,
  width: number,
  color: string,
  pawColor: string
): void {
  const fx = hipX + Math.sin(angle) * len;
  const fy = hipY + Math.cos(angle) * len;
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(hipX, hipY);
  ctx.lineTo(fx, fy);
  ctx.stroke();
  ctx.fillStyle = pawColor;
  ctx.beginPath();
  ctx.ellipse(fx + 0.6, fy, width * 0.62, width * 0.42, 0, 0, TAU);
  ctx.fill();
}

function ellipse(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  rot: number,
  fill: string,
  outline = true
): void {
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx, ry, rot, 0, TAU);
  ctx.fill();
  if (outline) {
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 0.6;
    ctx.stroke();
  }
}

/** Friendly cartoon eye: white with a dark pupil looking forward. */
function eye(ctx: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#1E293B';
  ctx.beginPath();
  ctx.arc(x + r * 0.3, y + r * 0.05, r * 0.55, 0, TAU);
  ctx.fill();
}

/** Lift and tilt for the pounce: a mid-leap arc, nose up. */
function applyPounce(ctx: CanvasRenderingContext2D, m: Motion, timeSec: number, lift: number): void {
  if (m.pounce) {
    const hop = lift + Math.sin(timeSec * 9) * 1.2;
    ctx.translate(0, -hop);
    ctx.rotate(-0.22);
  } else if (m.bob > 0) {
    ctx.translate(0, -m.bob);
  }
}

function groundShadow(ctx: CanvasRenderingContext2D, rx: number, m: Motion): void {
  const shrink = m.pounce ? 0.6 : 1;
  ctx.fillStyle = 'rgba(15, 23, 42, 0.22)';
  ctx.beginPath();
  ctx.ellipse(0, 0.4, rx * shrink, 1.6 * shrink, 0, 0, TAU);
  ctx.fill();
}

/* ───────────── Lion ───────────── */

function drawLion(ctx: CanvasRenderingContext2D, timeSec: number, pose: PredatorPose): void {
  const m = motionFor(pose, timeSec, 15, 0);
  const body = '#D9A441';
  const dark = '#B9832C';
  const mane = '#8A4B1E';
  groundShadow(ctx, 13, m);
  ctx.save();
  applyPounce(ctx, m, timeSec, 9);
  ctx.lineCap = 'round';

  // Far legs (darker), then tail, body, near legs
  drawLeg(ctx, 6.5, -8, 7.5, legAngle(m, true, false), 2.6, dark, dark);
  drawLeg(ctx, -6.5, -8, 7.5, legAngle(m, false, false), 2.6, dark, dark);

  // Tail with tuft: flicks in idle, streams back when running
  const flick = m.running || m.pounce ? -0.35 : Math.sin(timeSec * 3) * 0.35;
  const tx = -10;
  const ty = -12;
  const endX = tx - 7;
  const endY = ty - 3 + flick * 6;
  ctx.strokeStyle = body;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(tx, ty);
  ctx.quadraticCurveTo(tx - 4, ty + 3, endX, endY);
  ctx.stroke();
  ellipse(ctx, endX - 0.6, endY - 0.4, 1.8, 1.5, 0, mane, false);

  const breathe = 1 + m.breath * 0.04;
  ellipse(ctx, 0, -12, 10.5, 5.2 * breathe, 0, body);
  ellipse(ctx, 0.5, -9.4, 7, 2, 0, '#E8C27A', false); // belly

  drawLeg(ctx, 7.5, -8, 7.5, legAngle(m, true, true), 2.8, body, '#E8C27A');
  drawLeg(ctx, -5.5, -8, 7.5, legAngle(m, false, true), 2.8, body, '#E8C27A');

  // Mane, ears, face
  const hx = 11;
  const hy = -16;
  ctx.fillStyle = mane;
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * TAU;
    const r = 6.6 + (i % 2 === 0 ? 0.9 : 0);
    ctx.lineTo(hx - 0.8 + Math.cos(a) * r, hy + Math.sin(a) * r);
  }
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 0.6;
  ctx.stroke();

  const earRot = m.earsBack ? 0.9 : 0;
  ellipse(ctx, hx - 2.4 - earRot * 1.5, hy - 3.6 + earRot * 1.2, 1.4, 1.2, 0, body, false);
  ellipse(ctx, hx + 1.8 - earRot * 1.5, hy - 3.9 + earRot * 1.2, 1.4, 1.2, 0, body, false);
  ellipse(ctx, hx, hy, 4.2, 4, 0, body);
  ellipse(ctx, hx + 2.6, hy + 1.4, 2.2, 1.6, 0, '#F3DDB0', false); // muzzle
  ctx.fillStyle = '#5B3A1E';
  ctx.beginPath();
  ctx.ellipse(hx + 4.1, hy + 0.6, 0.9, 0.7, 0, 0, TAU); // nose
  ctx.fill();
  // Smile
  ctx.strokeStyle = '#5B3A1E';
  ctx.lineWidth = 0.5;
  ctx.beginPath();
  ctx.arc(hx + 3.2, hy + 1.6, 1.1, 0.2, Math.PI - 0.6);
  ctx.stroke();
  eye(ctx, hx + 1.3, hy - 1.2, 1.05);
  ctx.restore();
}

/* ───────────── Wolves (a pack of three) ───────────── */

function drawOneWolf(
  ctx: CanvasRenderingContext2D,
  timeSec: number,
  pose: PredatorPose,
  seed: number,
  shade: number
): void {
  const m = motionFor(pose, timeSec, 13, seed);
  const mix = (hex: string): string => shadeHex(hex, shade);
  const fur = mix('#8B95A5');
  const dark = mix('#5B6472');
  const belly = mix('#CBD5E1');
  groundShadow(ctx, 9, m);
  ctx.save();
  applyPounce(ctx, m, timeSec + seed, 7);
  ctx.lineCap = 'round';

  drawLeg(ctx, 5, -6.5, 6.2, legAngle(m, true, false), 1.8, dark, dark);
  drawLeg(ctx, -5, -6.5, 6.2, legAngle(m, false, false), 1.8, dark, dark);

  // Bushy tail: down and wagging in idle, straight back when running
  const wag = m.running || m.pounce ? -0.15 : 0.55 + Math.sin(timeSec * 4 + seed) * 0.2;
  ctx.save();
  ctx.translate(-7.5, -10);
  ctx.rotate(Math.PI + wag);
  ellipse(ctx, 4, 0, 4.6, 1.7, 0, fur);
  ellipse(ctx, 7.6, 0, 1.4, 1.1, 0, belly, false);
  ctx.restore();

  ellipse(ctx, 0, -10, 8.5, 3.8 * (1 + m.breath * 0.04), 0, fur);
  ellipse(ctx, 0.5, -8, 6, 1.4, 0, belly, false);

  drawLeg(ctx, 6, -6.5, 6.2, legAngle(m, true, true), 2, fur, belly);
  drawLeg(ctx, -4, -6.5, 6.2, legAngle(m, false, true), 2, fur, belly);

  // Head with a pointed snout
  const hx = 9;
  const hy = -13;
  // Ears: up and alert, flattened back when retreating
  ctx.fillStyle = dark;
  for (const ex of [-1.6, 0.8]) {
    ctx.beginPath();
    if (m.earsBack) {
      ctx.moveTo(hx + ex - 1, hy - 1.8);
      ctx.lineTo(hx + ex - 4.6, hy - 2.6);
      ctx.lineTo(hx + ex + 0.6, hy - 2.8);
    } else {
      ctx.moveTo(hx + ex - 1.3, hy - 2);
      ctx.lineTo(hx + ex - 0.2, hy - 6.2);
      ctx.lineTo(hx + ex + 1.2, hy - 2.2);
    }
    ctx.closePath();
    ctx.fill();
  }
  ellipse(ctx, hx, hy, 3.4, 3, 0, fur);
  ctx.fillStyle = belly;
  ctx.beginPath();
  ctx.moveTo(hx + 1.2, hy - 0.6);
  ctx.lineTo(hx + 6.2, hy + 0.7);
  ctx.lineTo(hx + 1.2, hy + 2.4);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#1E293B';
  ctx.beginPath();
  ctx.arc(hx + 6, hy + 0.6, 0.75, 0, TAU);
  ctx.fill();
  eye(ctx, hx + 1, hy - 0.9, 0.85);
  ctx.restore();
}

function drawWolves(ctx: CanvasRenderingContext2D, timeSec: number, pose: PredatorPose): void {
  // Back of the pack first, slightly smaller and darker for depth
  const pack: Array<[number, number, number, number]> = [
    // [x offset, y offset, scale, shade]
    [-15, -2.2, 0.86, -0.22],
    [13, -1.2, 0.92, -0.12],
    [0, 0, 1, 0],
  ];
  pack.forEach(([dx, dy, s, shade], i) => {
    ctx.save();
    ctx.translate(dx, dy);
    ctx.scale(s, s);
    drawOneWolf(ctx, timeSec, pose, i * 1.7, shade);
    ctx.restore();
  });
}

/* ───────────── Crocodile ───────────── */

function drawCrocodile(ctx: CanvasRenderingContext2D, timeSec: number, pose: PredatorPose): void {
  const m = motionFor(pose, timeSec, 10, 0);
  const skin = '#3F7D3A';
  const dark = '#2B5A28';
  const belly = '#A3C47A';
  groundShadow(ctx, 22, m);
  ctx.save();
  if (m.pounce) {
    ctx.translate(0, -5 - Math.sin(timeSec * 9) * 0.8);
    ctx.rotate(-0.16);
  } else if (m.running) {
    ctx.translate(0, -m.bob * 0.4);
  }
  ctx.lineCap = 'round';

  // Short splayed legs (far pair)
  const legLen = 3.6;
  drawLeg(ctx, 7, -2.6, legLen, legAngle(m, true, false) * 1.3, 2, dark, dark);
  drawLeg(ctx, -8, -2.6, legLen, legAngle(m, false, false) * 1.3, 2, dark, dark);

  // Tail tapering back, swaying
  const sway = Math.sin(timeSec * (m.running ? 9 : 2.5)) * (m.running ? 1.6 : 0.8);
  ctx.fillStyle = skin;
  ctx.beginPath();
  ctx.moveTo(-12, -6.5);
  ctx.quadraticCurveTo(-21, -5 + sway, -29, -2.6 + sway * 1.3);
  ctx.quadraticCurveTo(-21, -1.2 + sway, -12, -1.4);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 0.6;
  ctx.stroke();

  // Body
  ellipse(ctx, 0, -4.2, 14, 3.6, 0, skin);
  ellipse(ctx, 1, -2.2, 11, 1.2, 0, belly, false);

  // Back ridges
  ctx.fillStyle = dark;
  for (let i = 0; i < 9; i++) {
    const rx = -18 + i * 3.6;
    const top = rx < -12 ? -5.6 + (rx + 12) * -0.12 + sway * ((-12 - rx) / 17) : -7.6;
    ctx.beginPath();
    ctx.moveTo(rx - 1.1, top + 0.9);
    ctx.lineTo(rx, top - 1.1);
    ctx.lineTo(rx + 1.1, top + 0.9);
    ctx.closePath();
    ctx.fill();
  }

  // Snout: upper and lower jaw; the mouth opens a little in the pounce (no teeth)
  const open = m.pounce ? 0.28 : m.running ? 0.05 + Math.abs(Math.sin(m.phase)) * 0.04 : 0;
  const sx = 12;
  const sy = -4.6;
  ctx.save();
  ctx.translate(sx, sy);
  ctx.rotate(-open);
  ctx.fillStyle = skin;
  ctx.beginPath();
  ctx.moveTo(0, -2.6);
  ctx.quadraticCurveTo(7, -2.4, 12.5, -0.6);
  ctx.quadraticCurveTo(13.2, 0.4, 12, 0.6);
  ctx.lineTo(0, 0.6);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 0.6;
  ctx.stroke();
  // Nostril bump
  ellipse(ctx, 11.4, -1.4, 0.9, 0.7, 0, dark, false);
  ctx.restore();
  ctx.save();
  ctx.translate(sx, sy);
  ctx.rotate(open * 0.6);
  ctx.fillStyle = belly;
  ctx.beginPath();
  ctx.moveTo(0, 0.6);
  ctx.lineTo(11.6, 0.8);
  ctx.quadraticCurveTo(12, 2, 10.6, 2.2);
  ctx.quadraticCurveTo(5, 2.6, 0, 2.4);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Eye bump on top of the head
  ellipse(ctx, 13.6, -7.6, 2.2, 1.7, 0, skin);
  eye(ctx, 14.1, -7.9, 1.05);

  // Near legs
  drawLeg(ctx, 9, -2.6, legLen, legAngle(m, true, true) * 1.3, 2.2, skin, belly);
  drawLeg(ctx, -6, -2.6, legLen, legAngle(m, false, true) * 1.3, 2.2, skin, belly);
  ctx.restore();
}

/* ───────────── Hyena ───────────── */

function drawHyena(ctx: CanvasRenderingContext2D, timeSec: number, pose: PredatorPose): void {
  const m = motionFor(pose, timeSec, 13, 0.6);
  const fur = '#B89466';
  const dark = '#8C6A42';
  const spot = '#5A4632';
  groundShadow(ctx, 11, m);
  ctx.save();
  applyPounce(ctx, m, timeSec, 8);
  ctx.lineCap = 'round';

  // Front legs longer than back legs: the sloped back
  drawLeg(ctx, 6, -10, 9.4, legAngle(m, true, false), 2.2, dark, dark);
  drawLeg(ctx, -6, -7, 6.4, legAngle(m, false, false), 2.2, dark, dark);

  // Short tail with a dark tuft
  const flick = m.running || m.pounce ? 0.2 : Math.sin(timeSec * 3.4) * 0.3;
  ctx.strokeStyle = fur;
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.moveTo(-9.5, -9);
  ctx.lineTo(-13, -6.5 - flick * 4);
  ctx.stroke();
  ellipse(ctx, -13.4, -6.2 - flick * 4, 1.4, 1.2, 0, spot, false);

  // Body tilted: shoulders high, hips low
  const tilt = -0.2;
  ellipse(ctx, 0, -11, 10, 4.6 * (1 + m.breath * 0.04), tilt, fur);
  // Spots
  ctx.save();
  ctx.translate(0, -11);
  ctx.rotate(tilt);
  ctx.fillStyle = spot;
  const spots: Array<[number, number, number]> = [
    [-6, -1, 1], [-3, 1.5, 0.9], [-1, -1.8, 1.1], [2, 0.8, 0.9], [4.5, -1.6, 0.8], [-6.5, 1.8, 0.7],
  ];
  for (const [sx, sy, r] of spots) {
    ctx.beginPath();
    ctx.arc(sx, sy, r, 0, TAU);
    ctx.fill();
  }
  // Mane stripe along the back
  ctx.strokeStyle = spot;
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.moveTo(-5, -4.2);
  ctx.quadraticCurveTo(2, -5.4, 8, -3.4);
  ctx.stroke();
  ctx.restore();

  drawLeg(ctx, 7, -10, 9.4, legAngle(m, true, true), 2.4, fur, dark);
  drawLeg(ctx, -5, -7, 6.4, legAngle(m, false, true), 2.4, fur, dark);

  // Head, low and forward, with round ears
  const hx = 11.5;
  const hy = -15;
  const earDrop = m.earsBack ? 1.8 : 0;
  ellipse(ctx, hx - 2.2 - earDrop, hy - 3 + earDrop * 0.8, 1.6, 1.6, 0, fur);
  ellipse(ctx, hx - 0.2 - earDrop, hy - 3.4 + earDrop * 0.8, 1.6, 1.6, 0, fur);
  ellipse(ctx, hx, hy, 3.6, 3.2, 0, fur);
  ellipse(ctx, hx + 3, hy + 1, 2.2, 1.6, 0, dark, false); // muzzle
  ctx.fillStyle = '#1E293B';
  ctx.beginPath();
  ctx.arc(hx + 4.8, hy + 0.6, 0.7, 0, TAU);
  ctx.fill();
  eye(ctx, hx + 1, hy - 1, 0.95);
  ctx.restore();
}

/** Darken (negative) or lighten (positive) a #RRGGBB colour by a fraction. */
function shadeHex(hex: string, amount: number): string {
  if (amount === 0) return hex;
  const n = parseInt(hex.slice(1), 16);
  const ch = (v: number) => {
    const out = amount < 0 ? v * (1 + amount) : v + (255 - v) * amount;
    return Math.max(0, Math.min(255, Math.round(out)));
  };
  const r = ch((n >> 16) & 255);
  const g = ch((n >> 8) & 255);
  const b = ch(n & 255);
  return `rgb(${r}, ${g}, ${b})`;
}

/**
 * Draw a Predator with its feet at screen point (x, y).
 * scale is the world-to-screen zoom; facing 1 = looking right.
 */
export function drawPredator(
  ctx: CanvasRenderingContext2D,
  kind: PredatorKind,
  x: number,
  y: number,
  scale: number,
  facing: 1 | -1,
  timeSec: number,
  pose: PredatorPose
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(facing * scale, scale);
  switch (kind) {
    case 'lion':
      drawLion(ctx, timeSec, pose);
      break;
    case 'wolves':
      drawWolves(ctx, timeSec, pose);
      break;
    case 'crocodile':
      drawCrocodile(ctx, timeSec, pose);
      break;
    case 'hyena':
      drawHyena(ctx, timeSec, pose);
      break;
  }
  ctx.restore();
}

/* ───────────── Pounce cloud ───────────── */

// Fixed puff layout (units): x, y, radius, layer (0 = back/darker, 1 = front/lighter)
const PUFFS: ReadonlyArray<readonly [number, number, number, number]> = [
  [-38, -10, 13, 0], [-20, -22, 15, 0], [2, -26, 16, 0], [24, -21, 15, 0], [40, -10, 13, 0],
  [-30, -4, 14, 1], [-12, -12, 16, 1], [10, -13, 17, 1], [30, -5, 14, 1],
  [-2, -2, 14, 1], [-44, 0, 9, 1], [46, 0, 9, 1],
];

const MOTION_LINES: ReadonlyArray<readonly [number, number]> = [
  // angle (radians, 0 = right), distance from centre where the line starts
  [-0.3, 44], [-1.1, 36], [-2.0, 38], [-2.8, 44], [0.15, 50], [Math.PI - 0.15, 50],
];

function drawStar(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, rot: number): void {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = rot + (i * Math.PI) / 5 - Math.PI / 2;
    const rr = i % 2 === 0 ? r : r * 0.45;
    ctx.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
  }
  ctx.closePath();
  ctx.fill();
}

/**
 * A cartoon dust cloud that hides the catch. Centre it on the Survivors' ground point.
 * progress 0..1: it pops up over 0-0.2, stays fully opaque (boiling) for 0.2-0.8, then fades.
 */
export function drawPounceCloud(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale: number,
  progress: number
): void {
  const p = Math.max(0, Math.min(1, progress));
  if (p <= 0 || p >= 1) return;
  const grow = p < 0.2 ? 1 - Math.pow(1 - p / 0.2, 3) : 1;
  const alpha = p > 0.8 ? 1 - (p - 0.8) / 0.2 : 1;

  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.globalAlpha *= alpha;

  // Puffs, back layer first. They boil while the cloud is up.
  for (let layer = 0; layer < 2; layer++) {
    ctx.fillStyle = layer === 0 ? '#B9AD98' : '#E7D8B8';
    for (let i = 0; i < PUFFS.length; i++) {
      const [px, py, r, l] = PUFFS[i];
      if (l !== layer) continue;
      const boil = 1 + 0.09 * Math.sin(p * 38 + i * 1.9);
      const rr = r * grow * boil;
      const jx = Math.sin(p * 27 + i) * 1.4;
      ctx.beginPath();
      ctx.arc(px * (0.55 + 0.45 * grow) + jx, py * grow, rr, 0, TAU);
      ctx.fill();
    }
  }
  // Soft highlight on the front puffs
  ctx.fillStyle = 'rgba(255, 250, 235, 0.55)';
  for (const [px, py, r, l] of PUFFS) {
    if (l !== 1) continue;
    ctx.beginPath();
    ctx.arc(px * (0.55 + 0.45 * grow) - r * 0.25, py * grow - r * 0.3, r * grow * 0.38, 0, TAU);
    ctx.fill();
  }

  // Speed lines flying out of the scuffle
  if (p > 0.08) {
    ctx.strokeStyle = '#8A7F6C';
    ctx.lineWidth = 1.6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (let i = 0; i < MOTION_LINES.length; i++) {
      const [a, d] = MOTION_LINES[i];
      const pulse = (p * 5 + i * 0.37) % 1;
      const start = d * grow + pulse * 8;
      const len = 7 * (1 - pulse);
      ctx.moveTo(Math.cos(a) * start, -16 + Math.sin(a) * start);
      ctx.lineTo(Math.cos(a) * (start + len), -16 + Math.sin(a) * (start + len));
    }
    ctx.stroke();
  }

  // Cartoon stars spinning above the cloud
  if (p > 0.15) {
    ctx.fillStyle = '#FACC15';
    for (let i = 0; i < 4; i++) {
      const a = p * 9 + (i * TAU) / 4;
      const sx = Math.cos(a) * 30;
      const sy = -40 + Math.sin(a) * 6;
      drawStar(ctx, sx, sy, 4.2, p * 12 + i);
    }
  }

  ctx.restore();
}
