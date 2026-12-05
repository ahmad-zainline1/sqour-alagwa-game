import { AircraftPerf, MissionConfig, UpgradeId, UpgradeLevels } from '../types/game';

/* Upgrades: permanent plane improvements bought in the Hangar (see CONTEXT.md).
 * Each one has three levels. They only ever make a Stage easier, so every Stage
 * stays winnable with the Stock Plane. */

export const MAX_UPGRADE_LEVEL = 3;

export interface UpgradeDef {
  id: UpgradeId;
  name: string;
  icon: string;
  summary: string;
  /** What each level gives, index 0 = level 1. */
  levelText: [string, string, string];
  /** Price of each level, index 0 = level 1. */
  prices: [number, number, number];
}

// Economy: 6 Upgrades × (120 + 220 + 340) = 4080 Coins for everything (see coins.ts for income).
const PRICES: [number, number, number] = [120, 220, 340];

export const UPGRADES: UpgradeDef[] = [
  {
    id: 'engine',
    name: 'المحرك',
    icon: '🔥',
    summary: 'دفع أقوى: تسارع وتسلق أسرع.',
    levelText: ['دفع +6%', 'دفع +12%', 'دفع +18%'],
    prices: PRICES,
  },
  {
    id: 'fuel',
    name: 'خزان الوقود',
    icon: '⛽',
    summary: 'استهلاك أقل للوقود في الرحلات الطويلة.',
    levelText: ['استهلاك -12%', 'استهلاك -24%', 'استهلاك -36%'],
    prices: PRICES,
  },
  {
    id: 'gear',
    name: 'عجلات الهبوط',
    icon: '🛞',
    summary: 'تتحمل هبوطاً أسرع وأقسى.',
    levelText: ['حد الهبوط +8 كم/س', 'حد الهبوط +16 كم/س', 'حد الهبوط +24 كم/س'],
    prices: PRICES,
  },
  {
    id: 'brakes',
    name: 'المكابح',
    icon: '🛑',
    summary: 'توقف أقصر، خاصة على المدارج المبللة والجليدية.',
    levelText: ['كبح +20%', 'كبح +40%', 'كبح +60%'],
    prices: PRICES,
  },
  {
    id: 'cabin',
    name: 'المقصورة',
    icon: '🧑‍🤝‍🧑',
    summary: 'مقاعد إضافية للناجين في مراحل الإنقاذ.',
    levelText: ['+1 ناجٍ', '+2 ناجين', '+3 ناجين'],
    prices: PRICES,
  },
  {
    id: 'shield',
    name: 'الدرع',
    icon: '🛡️',
    summary: 'حماية من الصواعق والاضطرابات.',
    levelText: [
      'توقف المحرك -20%، اضطراب -15%',
      'توقف المحرك -40%، اضطراب -30%',
      'توقف المحرك -60%، اضطراب -45%',
    ],
    prices: PRICES,
  },
];

export const STOCK_UPGRADES: UpgradeLevels = {
  engine: 0,
  fuel: 0,
  gear: 0,
  brakes: 0,
  cabin: 0,
  shield: 0,
};

export const UPGRADE_IDS: UpgradeId[] = UPGRADES.map((u) => u.id);

export function getUpgradeDef(id: UpgradeId): UpgradeDef {
  return UPGRADES.find((u) => u.id === id) ?? UPGRADES[0];
}

function lvl(levels: UpgradeLevels, id: UpgradeId): number {
  const v = levels[id] ?? 0;
  return Math.max(0, Math.min(MAX_UPGRADE_LEVEL, Math.floor(v)));
}

/** Price of the next level, or null when the Upgrade is maxed. */
export function getNextUpgradePrice(levels: UpgradeLevels, id: UpgradeId): number | null {
  const current = lvl(levels, id);
  if (current >= MAX_UPGRADE_LEVEL) return null;
  return getUpgradeDef(id).prices[current];
}

/** The cheapest Upgrade level the pilot could buy right now, or null. */
export function cheapestAffordableUpgrade(levels: UpgradeLevels, coins: number): UpgradeId | null {
  let best: { id: UpgradeId; price: number } | null = null;
  for (const id of UPGRADE_IDS) {
    const price = getNextUpgradePrice(levels, id);
    if (price != null && price <= coins && (!best || price < best.price)) best = { id, price };
  }
  return best?.id ?? null;
}

export function sanitizeUpgrades(raw: unknown): UpgradeLevels {
  const out: UpgradeLevels = { ...STOCK_UPGRADES };
  if (raw && typeof raw === 'object') {
    for (const id of UPGRADE_IDS) {
      const v = (raw as Record<string, unknown>)[id];
      if (typeof v === 'number' && Number.isFinite(v)) {
        out[id] = Math.max(0, Math.min(MAX_UPGRADE_LEVEL, Math.floor(v)));
      }
    }
  }
  return out;
}

export function getAircraftPerf(levels: UpgradeLevels): AircraftPerf {
  const engine = lvl(levels, 'engine');
  const fuel = lvl(levels, 'fuel');
  const gear = lvl(levels, 'gear');
  const brakes = lvl(levels, 'brakes');
  const cabin = lvl(levels, 'cabin');
  const shield = lvl(levels, 'shield');
  return {
    thrust: 1 + 0.06 * engine,
    fuelDrain: 1 - 0.12 * fuel,
    safeLandingBonus: 8 * gear,
    sinkTolerance: 6 * gear,
    brake: 1 + 0.2 * brakes,
    extraCapacity: cabin,
    engineOut: 1 - 0.2 * shield,
    turbulence: 1 - 0.15 * shield,
  };
}

/** The Stage as flown with these Upgrades. Stock levels return the mission unchanged. */
export function applyUpgradesToMission(mission: MissionConfig, levels: UpgradeLevels): MissionConfig {
  if (UPGRADE_IDS.every((id) => lvl(levels, id) === 0)) return mission;
  const perf = getAircraftPerf(levels);
  return {
    ...mission,
    fuelDrainRate: mission.fuelDrainRate * perf.fuelDrain,
    maxSafeLandingSpeed: mission.maxSafeLandingSpeed + perf.safeLandingBonus,
    capacity: mission.capacity != null ? mission.capacity + perf.extraCapacity : undefined,
    perf,
  };
}
