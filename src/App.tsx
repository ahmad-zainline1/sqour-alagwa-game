import { useCallback, useState } from 'react';
import { GameCanvas } from './components/GameCanvas';
import { Lobby } from './components/Lobby';
import { MainMenu } from './components/MainMenu';
import { normalizeRoomCode } from './net/session';
import { MatchConfig, MultiplayerSession } from './net/types';
import { getMissionById, MISSIONS } from './data/missions';
import {
  LandingReport,
  PlayerSaveData,
  SavedCheckpoint,
} from './types/game';
import {
  clearCheckpointData,
  loadSaveData,
  recordMissionVictory,
  resetAllProgress,
  saveCheckpointData,
} from './utils/storage';

type AppView = 'menu' | 'lobby' | 'match';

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
    (report: LandingReport) => {
      if (activeMissionId === null) return;
      setSaveData((prev) =>
        recordMissionVictory(prev, activeMissionId, MISSIONS.length, report)
      );
    },
    [activeMissionId]
  );

  const handleNextMission = useCallback(() => {
    if (activeMissionId === null) return;
    const nextId = activeMissionId + 1;
    if (nextId <= MISSIONS.length) {
      setLaunchCheckpoint(null);
      setActiveMissionId(nextId);
      setSessionKey((k) => k + 1);
    } else {
      setActiveMissionId(null);
    }
  }, [activeMissionId]);

  const handleImportSave = useCallback((imported: PlayerSaveData) => {
    setSaveData(imported);
  }, []);

  const handleResetAll = useCallback(() => {
    setSaveData(resetAllProgress());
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

  if (view === 'match' && matchConfig) {
    return (
      <GameCanvas
        key={`mp-${matchConfig.stageId}-${matchKey}`}
        mission={getMissionById(matchConfig.stageId)}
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

  if (activeMissionId !== null) {
    const mission = getMissionById(activeMissionId);
    const matchingCheckpoint =
      saveData.checkpoint?.missionId === mission.id ? saveData.checkpoint : null;

    return (
      <GameCanvas
        key={`${mission.id}-${sessionKey}`}
        mission={mission}
        initialCheckpoint={launchCheckpoint}
        checkpointForThisMission={matchingCheckpoint}
        hasNextMission={mission.id < MISSIONS.length}
        onSaveCheckpoint={handleSaveCheckpoint}
        onVictory={handleVictory}
        onNextMission={handleNextMission}
        onBackToMenu={() => setActiveMissionId(null)}
      />
    );
  }

  return (
    <MainMenu
      saveData={saveData}
      onStartMission={handleStartMission}
      onResumeCheckpoint={handleResumeCheckpoint}
      onClearCheckpoint={handleClearCheckpoint}
      onImportSave={handleImportSave}
      onResetAll={handleResetAll}
      onOpenMultiplayer={handleOpenMultiplayer}
    />
  );
}
