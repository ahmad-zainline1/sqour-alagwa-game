import {
  LandingReport,
  PlayerSaveData,
  SavedCheckpoint,
} from '../types/game';
import { MISSIONS } from '../data/missions';

const STORAGE_KEY = 'skyfalcon_flight_save_v1';

export function getDefaultSaveData(): PlayerSaveData {
  return {
    unlockedMissionId: 1,
    records: {},
    checkpoint: null,
  };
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
    return migrateUnlocked({
      unlockedMissionId:
        typeof parsed.unlockedMissionId === 'number' && parsed.unlockedMissionId >= 1
          ? parsed.unlockedMissionId
          : 1,
      records: parsed.records && typeof parsed.records === 'object' ? parsed.records : {},
      checkpoint: parsed.checkpoint ?? null,
    });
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
    const sanitized: PlayerSaveData = migrateUnlocked({
      unlockedMissionId: Math.max(1, Math.min(MISSIONS.length, Math.floor(parsed.unlockedMissionId))),
      records: parsed.records && typeof parsed.records === 'object' ? parsed.records : {},
      checkpoint: parsed.checkpoint ?? null,
    });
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
