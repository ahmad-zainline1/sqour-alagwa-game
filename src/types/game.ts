export type Difficulty = 'easy' | 'medium' | 'hard' | 'expert';

export type UpgradeId = 'engine' | 'fuel' | 'gear' | 'brakes' | 'cabin' | 'shield';

/** Level 0-3 for each Upgrade; all zeros is the Stock Plane. */
export type UpgradeLevels = Record<UpgradeId, number>;

/** Physics multipliers that come from Upgrades (all 1 / 0 for the Stock Plane). */
export interface AircraftPerf {
  thrust: number; // Engine: thrust and climb multiplier
  fuelDrain: number; // Fuel Tank: fuel use multiplier
  safeLandingBonus: number; // Landing Gear: extra km/h on the safe touchdown speed
  sinkTolerance: number; // Landing Gear: extra vertical touchdown speed tolerated (m/s)
  brake: number; // Brakes: braking deceleration multiplier
  extraCapacity: number; // Cabin: extra Survivors carried
  engineOut: number; // Shielding: engine-out duration multiplier after a Lightning Strike
  turbulence: number; // Shielding: turbulence strength multiplier
}

/** A Coin floating along a Stage's route. */
export interface CoinPickup {
  id: string;
  x: number;
  y: number;
  value: number;
}

export type ObjectiveType = 'ring' | 'drop' | 'fire' | 'beacon' | 'rescue' | 'raft';

export interface MissionObjective {
  id: string;
  type: ObjectiveType;
  x: number;
  y: number; // Altitude above sea level; for drop/fire/raft/rescue, sits on terrain
  radius: number; // For rescue: half the length of the Rescue Site strip
  label: string;
  survivors?: number; // rescue / raft: how many Survivors wait here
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
  kind: 'gust' | 'strong' | 'updraft';
}

/** An area of sky with rain/ash/snow, turbulence and optional lightning. */
export interface StormCell {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  kind: 'storm' | 'ash' | 'snow';
  intensity: number; // 0-1: precipitation density and visibility loss
  turbulence: number; // 0-1
  lightning: boolean;
}

/** Predator kinds differ only in look and speed. */
export type PredatorKind = 'lion' | 'wolves' | 'crocodile' | 'hyena';

/** A Predator that closes in on the Survivors at one Rescue Site. */
export interface PredatorConfig {
  id: string;
  siteId: string; // the rescue objective it hunts
  kind: PredatorKind;
  startX: number; // world x where it waits before the chase
  speed: number; // world units per second while chasing
}

export type PredatorStatus = 'waiting' | 'chasing' | 'scared' | 'caught' | 'gaveUp';

export interface PredatorState {
  id: string;
  siteId: string;
  kind: PredatorKind;
  startX: number;
  speed: number;
  x: number;
  facing: 1 | -1;
  status: PredatorStatus;
  scaredUntil: number; // runtime clock
  scareCooldownUntil: number; // runtime clock
  chaseDistance: number; // distance to the Survivors when the chase began (HUD bar)
  catchAnim: number; // seconds since the pounce, advanced every frame (visual only)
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
  hospitalRunway?: RunwayConfig; // Hospital Strip: unload Survivors and refuel mid-route
  terrainPoints: TerrainPoint[];
  objectives: MissionObjective[];
  windZones: WindZone[];
  stormCells?: StormCell[];
  rain?: number; // 0-1 stage-wide Rain: lowers visibility, slippery runways
  icyRunways?: boolean;
  capacity?: number; // Survivors the plane can carry at once
  rescueDeadline?: number; // seconds
  scenery?: 'city' | 'canyon';
  predators?: PredatorConfig[]; // Predator stages (single-player only)
  sky: SkyPalette;
  hasDropAction: boolean;
  coins?: CoinPickup[]; // Coin Pickups along the route
  perf?: AircraftPerf; // Set by applyUpgradesToMission; absent = Stock Plane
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
  kind: 'crate' | 'water' | 'raft';
  active: boolean;
}

export interface LightningState {
  cellId: string;
  nextStrikeAt: number; // runtime clock seconds
  warnStart: number; // when the warning flash began (-1 = none)
  strikeX: number;
  boltUntil: number; // bolt visible until this time
}

/** Per-attempt mutable state for rescue and weather, alongside the aircraft. */
export interface MissionRuntime {
  clock: number;
  boarded: Record<string, number>; // Survivors taken from each Rescue Site
  passengers: number;
  delivered: number; // Survivors carried to safety (incl. Life Raft Drops)
  boardTimer: number;
  unloadTimer: number;
  engineOutTimer: number;
  lightningHits: number;
  lightning: LightningState[];
  turbPitch: number;
  turbVy: number;
  turbTimer: number;
  shake: number;
  predators: PredatorState[];
}

export interface SavedRuntime {
  boarded: Record<string, number>;
  passengers: number;
  delivered: number;
  lightningHits: number;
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
  survivorsRescued?: number;
  rescueBonus?: number;
  lightningHits?: number;
}

export interface SavedCheckpoint {
  missionId: number;
  attemptsLeft: number;
  aircraft: AircraftState;
  completedObjectiveIds: string[];
  elapsedTime: number;
  phase: FlightPhase;
  savedAt: string;
  runtime?: SavedRuntime;
  collectedCoinIds?: string[]; // Coin Pickups collected so far in this attempt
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
  coins: number;
  upgrades: UpgradeLevels;
  collectedCoinIds: string[]; // `${missionId}:${coinId}`: Coin Pickups kept forever
  coinRewardsGranted?: boolean; // Retroactive first-clear Stage Rewards already given
}

/** Coins earned by one won attempt, shown in the Victory modal. */
export interface CoinAward {
  stageReward: number; // First clear or replay amount
  starBonus: number; // Bonus for beating the best stars
  pickups: number; // Value of Coin Pickups kept this win
  pickupCount: number;
  total: number;
  firstClear: boolean;
}
