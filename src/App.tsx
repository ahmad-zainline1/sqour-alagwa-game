import { useCallback, useMemo, useRef, useState } from 'react';
import { GameCanvas } from './components/GameCanvas';
import { Hangar } from './components/Hangar';
import { Lobby } from './components/Lobby';
import { MainMenu } from './components/MainMenu';
import { GiftCard } from './components/GiftCard';
import { PilotModal } from './components/PilotModal';
import { normalizeRoomCode } from './net/session';
import { MatchConfig, MultiplayerSession } from './net/types';
import { getMissionById, MISSIONS } from './data/missions';
import { getNewlyOpenedRegions, getNextStageInRegion, getRegionForStage } from './data/regions';
import {
  CoinAward,
  LandingReport,
  MissionRecord,
  PlayerSaveData,
  SavedCheckpoint,
  UpgradeId,
} from './types/game';
import { applyUpgradesToMission, cheapestAffordableUpgrade, STOCK_UPGRADES } from './game/upgrades';
import {
  addGiftCoins,
  awardStageCoins,
  clearCheckpointData,
  loadSaveData,
  purchaseUpgrade,
  recordMissionVictory,
  resetAllProgress,
  saveCheckpointData,
} from './utils/storage';
import { track } from './utils/analytics';
import { usePilotGifts } from './utils/usePilotGifts';
import { isApiConfigured } from './net/api';
import { getNextUpgradePrice } from './game/upgrades';

type AppView = 'menu' | 'lobby' | 'match' | 'hangar';

/** Reads an invite link's ?room=CODE once, then strips it from the address bar. */
function takeRoomCodeFromUrl(): string | null {
  try {
    const url = new URL(window.location.href);
    const raw = url.searchParams.get('room');
    if (!raw) return null;
    url.searchParams.delete('room');
    window.history.replaceState(null, '', url.pathname + url.search + url.hash);
    const code = normalizeRoomCode(raw);
    return code.length > 0 ? code : null;
  } catch {
    return null;
  }
}

export default function App() {
  const [saveData, setSaveData] = useState<PlayerSaveData>(() => loadSaveData());
  const [pendingRoomCode, setPendingRoomCode] = useState<string | null>(() => takeRoomCodeFromUrl());
  const [view, setView] = useState<AppView>(() => (pendingRoomCode ? 'lobby' : 'menu'));
  const [session, setSession] = useState<MultiplayerSession | null>(null);
  const [matchConfig, setMatchConfig] = useState<MatchConfig | null>(null);
  const [matchKey, setMatchKey] = useState<number>(0);
  const [activeMissionId, setActiveMissionId] = useState<number | null>(null);
  const [launchCheckpoint, setLaunchCheckpoint] =
    useState<SavedCheckpoint | null>(null);
  const [sessionKey, setSessionKey] = useState<number>(0);
  /** Regions opened by the latest wins, announced on the World Map until dismissed. */
  const [newRegionIds, setNewRegionIds] = useState<number[]>([]);
  /** The Region the World Map zooms to when coming back from a Stage. */
  const [mapFocusRegionId, setMapFocusRegionId] = useState<number | null>(null);
  // Read in handleVictory without making it change identity (GameCanvas restarts its loop when it does)
  const recordsRef = useRef(saveData.records);
  recordsRef.current = saveData.records;
  const [pilotModalOpen, setPilotModalOpen] = useState(false);
  // Coin Gifts are credited whatever the statistics opt-out says: receiving one is a deliberate act
  const creditGift = useCallback((amount: number) => {
    setSaveData((prev) => addGiftCoins(prev, amount));
  }, []);
  const { pilot, gifts, onRegistered, collect } = usePilotGifts(creditGift);

  const handleStartMission = useCallback((missionId: number) => {
    setLaunchCheckpoint(null);
    setActiveMissionId(missionId);
    setSessionKey((k) => k + 1);
  }, []);

  const handleResumeCheckpoint = useCallback(() => {
    if (!saveData.checkpoint) return;
    setLaunchCheckpoint(saveData.checkpoint);
    setActiveMissionId(saveData.checkpoint.missionId);
    setSessionKey((k) => k + 1);
  }, [saveData.checkpoint]);

  const handleSaveCheckpoint = useCallback((checkpoint: SavedCheckpoint) => {
    setSaveData((prev) => saveCheckpointData(prev, checkpoint));
  }, []);

  const handleClearCheckpoint = useCallback(() => {
    setSaveData((prev) => clearCheckpointData(prev));
  }, []);

  const handleVictory = useCallback(
    (report: LandingReport, coins?: { award: CoinAward; pickupKeys: string[] }) => {
      if (activeMissionId === null) return;
      const before = recordsRef.current;
      const after: Record<number, MissionRecord> = {
        ...before,
        [activeMissionId]: { ...before[activeMissionId], completed: true } as MissionRecord,
      };
      const opened = getNewlyOpenedRegions(before, after).map((r) => r.id);
      opened.forEach((regionId) => track('region_open', undefined, { regionId }));
      if (coins) track('coins_earned', activeMissionId, { amount: coins.award.total, pickups: coins.award.pickupCount });
      if (opened.length > 0) {
        setNewRegionIds((ids) => [...ids.filter((id) => !opened.includes(id)), ...opened]);
      }
      setSaveData((prev) => {
        const withCoins = coins ? awardStageCoins(prev, coins.award, coins.pickupKeys) : prev;
        return recordMissionVictory(withCoins, activeMissionId, MISSIONS.length, report);
      });
    },
    [activeMissionId]
  );

  const handleOpenHangar = useCallback(() => {
    setActiveMissionId(null);
    setView('hangar');
  }, []);

  const handlePurchaseUpgrade = useCallback((id: UpgradeId) => {
    setSaveData((prev) => {
      const next = purchaseUpgrade(prev, id);
      if (next !== prev) track('upgrade_bought', undefined, { upgrade: id, level: next.upgrades[id], price: getNextUpgradePrice(prev.upgrades, id) ?? 0 });
      return next;
    });
  }, []);

  // The Stage as flown: own Upgrades in single-player and Team, the Stock Plane in Race
  const activeMission = useMemo(
    () =>
      activeMissionId === null
        ? null
        : applyUpgradesToMission(getMissionById(activeMissionId), saveData.upgrades),
    [activeMissionId, saveData.upgrades]
  );
  // Predators are single-player only, so a two-player game never carries them
  const matchMission = useMemo(
    () =>
      matchConfig
        ? {
            ...applyUpgradesToMission(
              getMissionById(matchConfig.stageId),
              matchConfig.mode === 'race' ? STOCK_UPGRADES : saveData.upgrades
            ),
            predators: undefined,
          }
        : null,
    [matchConfig, saveData.upgrades]
  );

  const handleBackToMap = useCallback(() => {
    setMapFocusRegionId(activeMissionId !== null ? getRegionForStage(activeMissionId)?.id ?? null : null);
    setActiveMissionId(null);
  }, [activeMissionId]);

  // "Next stage" stays inside the Region; at the end of a Region, go back to the World Map
  const handleNextMission = useCallback(() => {
    if (activeMissionId === null) return;
    const nextId = getNextStageInRegion(activeMissionId);
    if (nextId !== null) {
      setLaunchCheckpoint(null);
      setActiveMissionId(nextId);
      setSessionKey((k) => k + 1);
    } else {
      handleBackToMap();
    }
  }, [activeMissionId, handleBackToMap]);

  const handleImportSave = useCallback((imported: PlayerSaveData) => {
    setSaveData(imported);
  }, []);

  const handleResetAll = useCallback(() => {
    setSaveData(resetAllProgress());
    setNewRegionIds([]);
    setMapFocusRegionId(null);
  }, []);

  const handleOpenMultiplayer = useCallback(() => {
    setSession(null);
    setView('lobby');
  }, []);

  const handleMatchStart = useCallback((config: MatchConfig) => {
    setPendingRoomCode(null);
    setSession(config.session);
    setMatchConfig(config);
    setMatchKey((k) => k + 1);
    setView('match');
  }, []);

  const handleLobbyExit = useCallback(() => {
    setPendingRoomCode(null);
    setSession(null);
    setMatchConfig(null);
    setView('menu');
  }, []);

  const handleMatchBackToLobby = useCallback(() => {
    // Keep matchConfig so the lobby reopens with the same stage and Mode
    setView('lobby');
  }, []);

  const handleMatchBackToMenu = useCallback(() => {
    session?.close();
    setSession(null);
    setMatchConfig(null);
    setView('menu');
  }, [session]);

  const noop = useCallback(() => {}, []);

  if (view === 'hangar') {
    return (
      <Hangar
        saveData={saveData}
        onPurchase={handlePurchaseUpgrade}
        onBack={() => setView('menu')}
      />
    );
  }

  if (view === 'match' && matchConfig && matchMission) {
    return (
      <GameCanvas
        key={`mp-${matchConfig.stageId}-${matchKey}`}
        mission={matchMission}
        initialCheckpoint={null}
        checkpointForThisMission={null}
        hasNextMission={false}
        onSaveCheckpoint={noop}
        onVictory={noop}
        onNextMission={noop}
        onBackToMenu={handleMatchBackToMenu}
        multiplayer={matchConfig}
        onBackToLobby={handleMatchBackToLobby}
      />
    );
  }

  if (view === 'lobby') {
    return (
      <Lobby
        key={session ? `lobby-${session.roomCode}-${matchKey}` : 'lobby-new'}
        saveData={saveData}
        initialRoomCode={session ? null : pendingRoomCode}
        existingSession={session}
        lastMatch={session && matchConfig ? { stageId: matchConfig.stageId, mode: matchConfig.mode } : null}
        onStart={handleMatchStart}
        onExit={handleLobbyExit}
      />
    );
  }

  if (activeMission !== null) {
    const mission = activeMission;
    const matchingCheckpoint =
      saveData.checkpoint?.missionId === mission.id ? saveData.checkpoint : null;

    return (
      <GameCanvas
        key={`${mission.id}-${sessionKey}`}
        mission={mission}
        initialCheckpoint={launchCheckpoint}
        checkpointForThisMission={matchingCheckpoint}
        hasNextMission={getNextStageInRegion(mission.id) !== null}
        onSaveCheckpoint={handleSaveCheckpoint}
        onVictory={handleVictory}
        onNextMission={handleNextMission}
        onBackToMenu={handleBackToMap}
        keptCoinIds={saveData.collectedCoinIds}
        previousRecord={saveData.records[mission.id] ?? null}
        onOpenHangar={
          cheapestAffordableUpgrade(saveData.upgrades, saveData.coins) ? handleOpenHangar : undefined
        }
      />
    );
  }

  return (
    <>
    <MainMenu
      saveData={saveData}
      onStartMission={handleStartMission}
      onResumeCheckpoint={handleResumeCheckpoint}
      onClearCheckpoint={handleClearCheckpoint}
      onImportSave={handleImportSave}
      onResetAll={handleResetAll}
      onOpenMultiplayer={handleOpenMultiplayer}
      coins={saveData.coins}
      onOpenHangar={handleOpenHangar}
      newRegionIds={newRegionIds}
      onDismissNewRegions={() => setNewRegionIds([])}
      mapFocusRegionId={newRegionIds.length > 0 ? null : mapFocusRegionId}
      pilotName={pilot?.pilotName ?? null}
      onOpenPilot={isApiConfigured() ? () => setPilotModalOpen(true) : undefined}
    />
    {pilotModalOpen && (
      <PilotModal pilot={pilot} onClose={() => setPilotModalOpen(false)} onRegistered={onRegistered} />
    )}
    {/* Gifts wait for the menu so they never interrupt a flight */}
    {gifts.length > 0 && !pilotModalOpen && (
      <GiftCard gift={gifts[0]} remaining={gifts.length - 1} onCollect={collect} />
    )}
    </>
  );
}
