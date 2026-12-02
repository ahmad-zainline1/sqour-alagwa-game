import { MissionConfig, MissionObjective, TerrainPoint } from '../types/game';

/** A flat surface the plane can land on: runways, the Hospital Strip and Rescue Sites. */
export interface LandingStrip {
  kind: 'departure' | 'landing' | 'hospital' | 'rescue';
  xStart: number;
  xEnd: number;
  y: number;
  objective?: MissionObjective;
}

export function getRescueSiteBounds(obj: MissionObjective): { xStart: number; xEnd: number } {
  return { xStart: obj.x - obj.radius, xEnd: obj.x + obj.radius };
}

export function getLandingStrips(mission: MissionConfig): LandingStrip[] {
  const strips: LandingStrip[] = [
    { kind: 'departure', ...mission.departureRunway },
    { kind: 'landing', ...mission.landingRunway },
  ];
  if (mission.hospitalRunway) {
    strips.push({ kind: 'hospital', ...mission.hospitalRunway });
  }
  for (const obj of mission.objectives) {
    if (obj.type === 'rescue') {
      strips.push({ kind: 'rescue', ...getRescueSiteBounds(obj), y: obj.y, objective: obj });
    }
  }
  return strips;
}

export function getStripAt(mission: MissionConfig, x: number): LandingStrip | null {
  for (const s of getLandingStrips(mission)) {
    if (x >= s.xStart && x <= s.xEnd) return s;
  }
  return null;
}

export function getTerrainHeight(mission: MissionConfig, x: number): number {
  const { departureRunway, landingRunway, hospitalRunway, terrainPoints } = mission;

  // Flat exact surface on runways (including aircraft carrier deck)
  if (x >= departureRunway.xStart - 25 && x <= departureRunway.xEnd + 25) {
    return departureRunway.y;
  }
  if (x >= landingRunway.xStart && x <= landingRunway.xEnd) {
    return landingRunway.y;
  }
  if (hospitalRunway && x >= hospitalRunway.xStart && x <= hospitalRunway.xEnd) {
    return hospitalRunway.y;
  }
  for (const obj of mission.objectives) {
    if (obj.type === 'rescue' && x >= obj.x - obj.radius && x <= obj.x + obj.radius) {
      return obj.y;
    }
  }

  if (x <= terrainPoints[0].x) return terrainPoints[0].y;
  const last = terrainPoints[terrainPoints.length - 1];
  if (x >= last.x) return last.y;

  for (let i = 0; i < terrainPoints.length - 1; i++) {
    const p1: TerrainPoint = terrainPoints[i];
    const p2: TerrainPoint = terrainPoints[i + 1];
    if (x >= p1.x && x <= p2.x) {
      if (p2.x === p1.x) return Math.max(p1.y, p2.y);
      const t = (x - p1.x) / (p2.x - p1.x);
      // Smooth cosine interpolation for rolling hills
      const smoothT = (1 - Math.cos(t * Math.PI)) * 0.5;
      return p1.y + (p2.y - p1.y) * smoothT;
    }
  }
  return 60;
}

/**
 * Rewrites terrain so every landing strip sits on flat ground at its own height,
 * with smooth slopes into the surrounding terrain. Ground objectives (drop, fire,
 * raft) are then snapped onto the terrain surface.
 */
export function finalizeMissionTerrain(mission: MissionConfig): MissionConfig {
  const strips = getLandingStrips(mission);
  let points = [...mission.terrainPoints].sort((a, b) => a.x - b.x);
  for (const s of strips) {
    const pad = 40;
    points = points.filter((p) => p.x < s.xStart - pad || p.x > s.xEnd + pad);
    points.push({ x: s.xStart, y: s.y }, { x: s.xEnd, y: s.y });
  }
  points.sort((a, b) => a.x - b.x);
  const finalized: MissionConfig = { ...mission, terrainPoints: points };
  finalized.objectives = mission.objectives.map((obj) =>
    obj.type === 'drop' || obj.type === 'fire' || obj.type === 'raft'
      ? { ...obj, y: Math.round(getTerrainHeight(finalized, obj.x)) }
      : obj
  );
  return finalized;
}
