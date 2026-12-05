import { MissionConfig, MissionRuntime, PredatorState } from '../types/game';
import { drawPounceCloud, drawPredator, PredatorPose } from './predatorArt';
import { getSurvivorGroupX, POUNCE_TIME } from './predators';
import { getTerrainHeight } from './terrain';

function poseFor(p: PredatorState): PredatorPose {
  switch (p.status) {
    case 'waiting':
      return 'idle';
    case 'chasing':
      return 'run';
    case 'scared':
    case 'gaveUp':
      return 'retreat';
    case 'caught':
      return p.catchAnim < POUNCE_TIME ? 'pounce' : 'idle';
  }
}

/** Draws every Predator on screen, and the pounce cloud over Survivors that were caught. */
export function drawPredators(
  ctx: CanvasRenderingContext2D,
  mission: MissionConfig,
  rt: MissionRuntime,
  toScreenX: (wx: number) => number,
  toScreenY: (wy: number) => number,
  zoom: number,
  timeSec: number,
  width: number
): void {
  for (const p of rt.predators) {
    const sx = toScreenX(p.x);
    if (sx < -160 || sx > width + 160) continue;
    const groundY = toScreenY(getTerrainHeight(mission, p.x));
    drawPredator(ctx, p.kind, sx, groundY, zoom, p.facing, timeSec, poseFor(p));

    if (p.status === 'caught' && p.catchAnim < POUNCE_TIME) {
      const site = mission.objectives.find((o) => o.id === p.siteId);
      if (!site) continue;
      const gx = getSurvivorGroupX(site);
      drawPounceCloud(
        ctx,
        toScreenX((gx + p.x) / 2),
        toScreenY(site.y),
        zoom,
        p.catchAnim / POUNCE_TIME
      );
    }
  }
}
