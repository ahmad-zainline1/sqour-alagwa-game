import { useCallback, useState } from 'react';
import { GameCanvas } from './components/GameCanvas';
import { MainMenu } from './components/MainMenu';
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

export default function App() {
  const [saveData, setSaveData] = useState<PlayerSaveData>(() => loadSaveData());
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
    />
  );
}
