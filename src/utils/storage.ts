import {
  CoinAward,
  LandingReport,
  PlayerSaveData,
  SavedCheckpoint,
  UpgradeId,
} from '../types/game';
import { MISSIONS } from '../data/missions';
import { firstClearReward } from '../game/coins';
import { getNextUpgradePrice, sanitizeUpgrades, STOCK_UPGRADES } from '../game/upgrades';

const STORAGE_KEY = 'skyfalcon_flight_save_v1';

export function getDefaultSaveData(): PlayerSaveData {
  return {
    unlockedMissionId: 1,
    records: {},
    checkpoint: null,
    coins: 0,
    upgrades: { ...STOCK_UPGRADES },
    collectedCoinIds: [],
    coinRewardsGranted: true,
  };
}

/** Reads the Coin and Upgrade fields of a parsed save onto an already-sanitized one. */
function withCoinFields(parsed: Partial<PlayerSaveData>, base: PlayerSaveData): PlayerSaveData {
  const coins =
    typeof parsed.coins === 'number' && Number.isFinite(parsed.coins)
      ? Math.max(0, Math.floor(parsed.coins))
      : 0;
  const collectedCoinIds = Array.isArray(parsed.collectedCoinIds)
    ? Array.from(new Set(parsed.collectedCoinIds.filter((k): k is string => typeof k === 'string')))
    : [];
  return grantRetroactiveCoins({
    ...base,
    coins,
    upgrades: sanitizeUpgrades(parsed.upgrades),
    collectedCoinIds,
    coinRewardsGranted: parsed.coinRewardsGranted === true,
  });
}

/** Saves from before Coins existed get the first-clear Stage Reward for each Stage already won. */
function grantRetroactiveCoins(data: PlayerSaveData): PlayerSaveData {
  if (data.coinRewardsGranted) return data;
  let granted = 0;
  for (const mission of MISSIONS) {
    const rec = data.records[mission.id];
    if (rec?.completed) granted += firstClearReward(mission.difficulty, rec.bestStars);
  }
  return { ...data, coins: data.coins + granted, coinRewardsGranted: true };
}

/** Unlock the stage after any completed one, e.g. stage 7 for players who finished stage 6 before it existed. */
function migrateUnlocked(data: PlayerSaveData): PlayerSaveData {
  let unlocked = Math.max(1, Math.min(MISSIONS.length, Math.floor(data.unlockedMissionId)));
  while (data.records[unlocked]?.completed && unlocked < MISSIONS.length) {
    unlocked++;
  }
  return { ...data, unlockedMissionId: unlocked };
}

export function loadSaveData(): PlayerSaveData {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return getDefaultSaveData();
    const parsed = JSON.parse(raw) as Partial<PlayerSaveData>;
    const loaded = withCoinFields(parsed, migrateUnlocked({
      unlockedMissionId:
        typeof parsed.unlockedMissionId === 'number' && parsed.unlockedMissionId >= 1
          ? parsed.unlockedMissionId
          : 1,
      records: parsed.records && typeof parsed.records === 'object' ? parsed.records : {},
      checkpoint: parsed.checkpoint ?? null,
    } as PlayerSaveData));
    if (!parsed.coinRewardsGranted) persistSaveData(loaded);
    return loaded;
  } catch {
    return getDefaultSaveData();
  }
}

export function persistSaveData(data: PlayerSaveData): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage quota errors in restricted browsing modes
  }
}

export function saveCheckpointData(
  current: PlayerSaveData,
  checkpoint: SavedCheckpoint
): PlayerSaveData {
  const next: PlayerSaveData = {
    ...current,
    checkpoint,
  };
  persistSaveData(next);
  return next;
}

export function clearCheckpointData(current: PlayerSaveData): PlayerSaveData {
  const next: PlayerSaveData = {
    ...current,
    checkpoint: null,
  };
  persistSaveData(next);
  return next;
}

export function recordMissionVictory(
  current: PlayerSaveData,
  missionId: number,
  totalMissions: number,
  report: LandingReport
): PlayerSaveData {
  const prev = current.records[missionId];
  const updatedRecord = {
    completed: true,
    bestStars: Math.max(prev?.bestStars ?? 0, report.stars),
    bestScore: Math.max(prev?.bestScore ?? 0, report.score),
    bestTime:
      prev && prev.bestTime > 0
        ? Math.min(prev.bestTime, report.elapsedTime)
        : report.elapsedTime,
    bestLandingRating:
      !prev || report.score >= prev.bestScore
        ? report.ratingLabel
        : prev.bestLandingRating,
  };

  const nextUnlocked = Math.min(
    totalMissions,
    Math.max(current.unlockedMissionId, missionId + 1)
  );

  const next: PlayerSaveData = {
    ...current,
    unlockedMissionId: nextUnlocked,
    records: {
      ...current.records,
      [missionId]: updatedRecord,
    },
    checkpoint:
      current.checkpoint?.missionId === missionId ? null : current.checkpoint,
  };

  persistSaveData(next);
  return next;
}

/** Adds a won attempt's Coins and keeps its Coin Pickups forever. */
export function awardStageCoins(
  current: PlayerSaveData,
  award: CoinAward,
  pickupKeys: string[]
): PlayerSaveData {
  const kept = new Set(current.collectedCoinIds);
  for (const k of pickupKeys) kept.add(k);
  const next: PlayerSaveData = {
    ...current,
    coins: current.coins + Math.max(0, Math.floor(award.total)),
    collectedCoinIds: Array.from(kept),
  };
  persistSaveData(next);
  return next;
}

/** Adds a received Coin Gift's Coins (CONTEXT.md: Coin Gift). */
export function addGiftCoins(current: PlayerSaveData, amount: number): PlayerSaveData {
  const add = Math.max(0, Math.floor(Number.isFinite(amount) ? amount : 0));
  if (add === 0) return current;
  const next: PlayerSaveData = { ...current, coins: current.coins + add };
  persistSaveData(next);
  return next;
}

/** Buys the next level of an Upgrade; returns the save unchanged if it can't be bought. */
export function purchaseUpgrade(current: PlayerSaveData, id: UpgradeId): PlayerSaveData {
  const price = getNextUpgradePrice(current.upgrades, id);
  if (price == null || current.coins < price) return current;
  const next: PlayerSaveData = {
    ...current,
    coins: current.coins - price,
    upgrades: { ...current.upgrades, [id]: current.upgrades[id] + 1 },
  };
  persistSaveData(next);
  return next;
}

export function exportSaveCode(data: PlayerSaveData): string {
  const json = JSON.stringify(data);
  const bytes = new TextEncoder().encode(json);
  let binary = '';
  bytes.forEach((b) => {
    binary += String.fromCharCode(b);
  });
  return btoa(binary);
}

export function importSaveCode(code: string): PlayerSaveData | null {
  try {
    const clean = code.trim();
    if (!clean) return null;
    const binary = atob(clean);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    const json = new TextDecoder().decode(bytes);
    const parsed = JSON.parse(json) as Partial<PlayerSaveData>;
    if (typeof parsed.unlockedMissionId !== 'number') return null;
    const sanitized: PlayerSaveData = withCoinFields(parsed, migrateUnlocked({
      unlockedMissionId: Math.max(1, Math.min(MISSIONS.length, Math.floor(parsed.unlockedMissionId))),
      records: parsed.records && typeof parsed.records === 'object' ? parsed.records : {},
      checkpoint: parsed.checkpoint ?? null,
    } as PlayerSaveData));
    persistSaveData(sanitized);
    return sanitized;
  } catch {
    return null;
  }
}

export function resetAllProgress(): PlayerSaveData {
  const fresh = getDefaultSaveData();
  persistSaveData(fresh);
  return fresh;
}
