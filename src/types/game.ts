export type Difficulty = 'easy' | 'medium' | 'hard';

export type ObjectiveType = 'ring' | 'drop' | 'fire' | 'beacon';

export interface MissionObjective {
  id: string;
  type: ObjectiveType;
  x: number;
  y: number; // Altitude above sea level; for drop/fire, sits on terrain
  radius: number;
  label: string;
  completed?: boolean;
}

export interface WindZone {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  forceX: number; // Wind horizontal push
  forceY: number; // Updraft/downdraft
  kind: 'gust' | 'storm';
}

export interface RunwayConfig {
  xStart: number;
  xEnd: number;
  y: number;
  name: string;
  isCarrier?: boolean;
}

export interface SkyPalette {
  top: string;
  mid: string;
  horizon: string;
  sunColor: string;
  sunXRatio: number;
  sunYRatio: number;
  mountainFar: string;
  mountainNear: string;
  terrainTop: string;
  terrainFill: string;
  waterColor?: string;
  cloudColor: string;
}

export interface TerrainPoint {
  x: number;
  y: number;
}

export interface MissionConfig {
  id: number;
  title: string;
  subtitle: string;
  briefing: string;
  difficulty: Difficulty;
  maxAttempts: number;
  worldWidth: number;
  ceiling: number;
  windBaseX: number; // Steady ambient wind
  nightMode: boolean;
  isOcean?: boolean;
  maxSafeLandingSpeed: number; // km/h
  fuelDrainRate: number; // per second at full throttle
  departureRunway: RunwayConfig;
  landingRunway: RunwayConfig;
  terrainPoints: TerrainPoint[];
  objectives: MissionObjective[];
  windZones: WindZone[];
  sky: SkyPalette;
  hasDropAction: boolean;
}

export interface AircraftState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  speed: number; // km/h (0 - 420)
  throttle: number; // 0 - 100
  pitch: number; // radians, positive = nose up
  facing: 1 | -1; // 1 = right, -1 = left
  gearDown: boolean;
  onGround: boolean;
  braking: boolean;
  fuel: number; // 0 - 100
  propAngle: number;
  stallWarning: boolean;
  lowAltWarning: boolean;
  touchdownSpeed: number | null;
  touchdownRate: number | null;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
  kind: 'smoke' | 'water' | 'crate' | 'spark' | 'steam';
}

export interface DroppedPayload {
  id: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  kind: 'crate' | 'water';
  active: boolean;
}

export type FlightPhase = 'TAKEOFF' | 'MISSION' | 'APPROACH' | 'LANDED';

export type GameScreen =
  | 'MENU'
  | 'PLAYING'
  | 'PAUSED'
  | 'CRASHED'
  | 'VICTORY'
  | 'OUT_OF_ATTEMPTS';

export interface ControlInput {
  pitchUp: boolean;
  pitchDown: boolean;
  throttleUp: boolean;
  throttleDown: boolean;
  brake: boolean;
}

export interface LandingReport {
  ratingLabel: string;
  stars: 1 | 2 | 3;
  score: number;
  touchdownSpeed: number;
  fuelRemaining: number;
  elapsedTime: number;
  attemptsUsed: number;
}

export interface SavedCheckpoint {
  missionId: number;
  attemptsLeft: number;
  aircraft: AircraftState;
  completedObjectiveIds: string[];
  elapsedTime: number;
  phase: FlightPhase;
  savedAt: string;
}

export interface MissionRecord {
  completed: boolean;
  bestStars: number;
  bestScore: number;
  bestTime: number;
  bestLandingRating: string;
}

export interface PlayerSaveData {
  unlockedMissionId: number;
  records: Record<number, MissionRecord>;
  checkpoint: SavedCheckpoint | null;
}
