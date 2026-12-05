import { useCallback, useEffect, useRef, useState } from 'react';
import {
  createInitialAircraft,
  stepFlightPhysics,
} from '../game/physics';
import { renderFlightScene } from '../game/renderer';
import { track } from '../utils/analytics';
import { rememberLastStage } from '../utils/feedback';
import {
  createEffects,
  resetEffects,
  spawnCrash,
  spawnLiftoff,
  spawnTouchdown,
  touchdownHardness,
  trackPlane,
  updateEffects,
} from '../game/effects';
import {
  attemptPickupKeys,
  attemptPickupTotals,
  CoinAttemptState,
  computeCoinAward,
  createCoinAttempt,
  stepCoinPickups,
} from '../game/coins';
import {
  createRuntime,
  DropKind,
  getDropKind,
  getRescueHudInfo,
  RescueHudInfo,
  toSavedRuntime,
} from '../game/runtime';
import { getStripAt } from '../game/terrain';
import { advancePredatorVisuals } from '../game/predators';
import { useMultiplayerMatch } from '../game/useMultiplayerMatch';
import { MatchConfig } from '../net/types';
import {
  AircraftState,
  CoinAward,
  ControlInput,
  DroppedPayload,
  FlightPhase,
  GameScreen,
  LandingReport,
  MissionConfig,
  MissionRecord,
  MissionRuntime,
  Particle,
  SavedCheckpoint,
} from '../types/game';
import { flightAudio } from '../utils/audio';
import { FlightControls } from './FlightControls';
import { FlightHUD } from './FlightHUD';
import { FlightModals } from './FlightModals';
import {
  CountdownOverlay,
  MatchMenu,
  MatchResultModal,
  PeerToast,
} from './MultiplayerOverlays';

/** Single-player: the crash modal appears this long after the crash. */
const CRASH_SCREEN_DELAY_MS = 1500;
/** Single-player: effects run at 0.3x speed for this long after a physical crash. */
const CRASH_SLOWMO_MS = 800;

interface GameCanvasProps {
  mission: MissionConfig;
  initialCheckpoint: SavedCheckpoint | null;
  checkpointForThisMission: SavedCheckpoint | null;
  hasNextMission: boolean;
  onSaveCheckpoint: (checkpoint: SavedCheckpoint) => void;
  onVictory: (report: LandingReport, coins?: { award: CoinAward; pickupKeys: string[] }) => void;
  onNextMission: () => void;
  onBackToMenu: () => void;
  /** Saved keys of Coin Pickups kept in earlier wins (not drawn again). */
  keptCoinIds?: string[];
  /** This Stage's record before the current attempt, for the Stage Reward. */
  previousRecord?: MissionRecord | null;
  /** Offered after running out of attempts when an Upgrade is affordable. */
  onOpenHangar?: () => void;
  /** Present for an online two-player match; single-player progress is never touched then. */
  multiplayer?: MatchConfig;
  onBackToLobby?: () => void;
}

export function GameCanvas({
  mission,
  initialCheckpoint,
  checkpointForThisMission,
  hasNextMission,
  onSaveCheckpoint,
  onVictory,
  onNextMission,
  onBackToMenu,
  multiplayer,
  onBackToLobby,
  keptCoinIds,
  previousRecord,
  onOpenHangar,
}: GameCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // Coin Pickups: single-player only; kept only if this attempt wins
  const coinsEnabled = !multiplayer;
  const keptCoinIdsRef = useRef<string[]>(keptCoinIds ?? []);
  keptCoinIdsRef.current = keptCoinIds ?? [];
  const previousRecordRef = useRef<MissionRecord | null>(previousRecord ?? null);
  previousRecordRef.current = previousRecord ?? null;
  const coinStateRef = useRef<CoinAttemptState>(
    createCoinAttempt(mission, keptCoinIds ?? [], initialCheckpoint?.collectedCoinIds, coinsEnabled)
  );
  const [attemptCoins, setAttemptCoins] = useState<number>(
    () => attemptPickupTotals(coinStateRef.current).value
  );
  const [coinAward, setCoinAward] = useState<CoinAward | null>(null);
  const resetCoins = useCallback(
    (carried?: string[]) => {
      coinStateRef.current = createCoinAttempt(mission, keptCoinIdsRef.current, carried, coinsEnabled);
      setAttemptCoins(attemptPickupTotals(coinStateRef.current).value);
      setCoinAward(null);
    },
    [mission, coinsEnabled]
  );

  // Core simulation refs (60fps loop without React GC overhead)
  const aircraftRef = useRef<AircraftState>(
    initialCheckpoint ? { ...initialCheckpoint.aircraft } : createInitialAircraft(mission)
  );
  const completedIdsRef = useRef<Set<string>>(
    new Set(initialCheckpoint?.completedObjectiveIds ?? [])
  );
  const runtimeRef = useRef<MissionRuntime>(
    createRuntime(mission, initialCheckpoint?.runtime)
  );
  const payloadsRef = useRef<DroppedPayload[]>([]);
  const particlesRef = useRef<Particle[]>([]);
  const cameraRef = useRef<{ x: number; y: number }>({
    x: Math.max(0, aircraftRef.current.x - 220),
    y: Math.max(0, aircraftRef.current.y - 160),
  });
  const controlRef = useRef<ControlInput>({
    pitchUp: false,
    pitchDown: false,
    throttleUp: false,
    throttleDown: false,
    brake: false,
  });
  const elapsedRef = useRef<number>(initialCheckpoint?.elapsedTime ?? 0);
  const timeSecRef = useRef<number>(0);
  const lastHudSyncRef = useRef<number>(0);
  const lastDropTimeRef = useRef<number>(0);
  const lastMatchHudSyncRef = useRef<number>(0);
  const lastWeatherSyncRef = useRef<number>(0);
  // Takeoff/landing/crash effects. Single-player crashes hold the modal back briefly
  // (CRASH_SCREEN_DELAY) so the crash can be seen, with a short slow-motion beat.
  const fxRef = useRef(createEffects());
  const crashPendingRef = useRef<{ until: number; next: GameScreen } | null>(null);
  const slowmoUntilRef = useRef<number>(0);
  // Last-seen lightning timestamps per Storm Cell, to play each warning/thunder once
  const lightningSeenRef = useRef<Record<string, { warn: number; bolt: number }>>({});

  // React UI state synced cleanly
  const [screen, setScreen] = useState<GameScreen>('PLAYING');
  const screenRef = useRef<GameScreen>('PLAYING');
  const [attemptsLeft, setAttemptsLeft] = useState<number>(
    initialCheckpoint?.attemptsLeft ?? mission.maxAttempts
  );
  const attemptsLeftRef = useRef<number>(
    initialCheckpoint?.attemptsLeft ?? mission.maxAttempts
  );
  const [phase, setPhase] = useState<FlightPhase>(
    initialCheckpoint?.phase ?? 'TAKEOFF'
  );
  const [hudAircraft, setHudAircraft] = useState<AircraftState>(
    () => ({ ...aircraftRef.current })
  );
  const [completedSnapshot, setCompletedSnapshot] = useState<string[]>(
    () => Array.from(completedIdsRef.current)
  );
  const [crashReason, setCrashReason] = useState<string | null>(null);
  const [crashing, setCrashing] = useState<boolean>(false);
  const [victoryReport, setVictoryReport] = useState<LandingReport | null>(null);
  const [muted, setMuted] = useState<boolean>(() => flightAudio.isMuted());
  const [notice, setNotice] = useState<string | null>(null);
  const [saveToast, setSaveToast] = useState<boolean>(false);
  const [nearDropTarget, setNearDropTarget] = useState<boolean>(false);
  const [dropKind, setDropKind] = useState<DropKind>(() =>
    getDropKind(mission, aircraftRef.current.x, completedIdsRef.current)
  );
  const [rescueInfo, setRescueInfo] = useState<RescueHudInfo>(() =>
    getRescueHudInfo(mission, runtimeRef.current, elapsedRef.current, null)
  );

  const syncRescueHud = useCallback(() => {
    const plane = aircraftRef.current;
    const strip =
      plane.onGround && plane.speed < 6 ? getStripAt(mission, plane.x) : null;
    const stripKind =
      strip?.kind === 'rescue'
        ? 'rescue'
        : strip?.kind === 'hospital' || strip?.kind === 'landing'
          ? 'hospital'
          : null;
    setRescueInfo(
      getRescueHudInfo(mission, runtimeRef.current, elapsedRef.current, stripKind)
    );
  }, [mission]);

  const showNotice = useCallback((msg: string) => {
    setNotice(msg);
    window.setTimeout(() => {
      setNotice((prev) => (prev === msg ? null : prev));
    }, 3200);
  }, []);

  const match = useMultiplayerMatch({
    config: multiplayer,
    mission,
    aircraftRef,
    completedIdsRef,
    runtimeRef,
    elapsedRef,
    showNotice,
    onSharedProgress: () => {
      setCompletedSnapshot(Array.from(completedIdsRef.current));
      syncRescueHud();
    },
    onBackToLobby,
  });
  const matchRef = useRef(match);
  matchRef.current = match;
  const isMultiplayer = !!multiplayer;

  const resetControlInputs = useCallback(() => {
    controlRef.current = {
      pitchUp: false,
      pitchDown: false,
      throttleUp: false,
      throttleDown: false,
      brake: false,
    };
  }, []);

  const clearEffects = useCallback(() => {
    resetEffects(fxRef.current);
    crashPendingRef.current = null;
    slowmoUntilRef.current = 0;
    setCrashing(false);
  }, []);

  const syncScreen = useCallback(
    (next: GameScreen) => {
      screenRef.current = next;
      setScreen(next);
      if (next !== 'PLAYING') {
        resetControlInputs();
        flightAudio.stopEngine();
      }
    },
    [resetControlInputs]
  );

  // Reset entire mission state whenever mission prop changes
  useEffect(() => {
    const startPlane = initialCheckpoint
      ? { ...initialCheckpoint.aircraft }
      : createInitialAircraft(mission);
    aircraftRef.current = startPlane;
    completedIdsRef.current = new Set(initialCheckpoint?.completedObjectiveIds ?? []);
    runtimeRef.current = createRuntime(mission, initialCheckpoint?.runtime);
    payloadsRef.current = [];
    particlesRef.current = [];
    elapsedRef.current = initialCheckpoint?.elapsedTime ?? 0;
    cameraRef.current = {
      x: Math.max(0, startPlane.x - 220),
      y: Math.max(0, startPlane.y - 160),
    };
    syncRescueHud();
    resetCoins(initialCheckpoint?.collectedCoinIds);
    if (!multiplayer) {
      track('stage_start', mission.id, { fromCheckpoint: !!initialCheckpoint });
      rememberLastStage(mission.id);
    }
    const initAttempts = initialCheckpoint?.attemptsLeft ?? mission.maxAttempts;
    attemptsLeftRef.current = initAttempts;
    setAttemptsLeft(initAttempts);
    setPhase(initialCheckpoint?.phase ?? 'TAKEOFF');
    setHudAircraft({ ...startPlane });
    setCompletedSnapshot(Array.from(completedIdsRef.current));
    setCrashReason(null);
    setVictoryReport(null);
    clearEffects();
    syncScreen('PLAYING');
  }, [mission, initialCheckpoint, syncScreen, syncRescueHud, clearEffects, resetCoins]);

  // Actions
  const handleControlChange = useCallback(
    (key: keyof ControlInput, pressed: boolean) => {
      controlRef.current[key] = pressed;
    },
    []
  );

  const handleSetThrottlePreset = useCallback((value: number) => {
    if (aircraftRef.current.fuel <= 0) return;
    aircraftRef.current.throttle = Math.max(0, Math.min(100, value));
    setHudAircraft({ ...aircraftRef.current });
  }, []);

  const handleToggleGear = useCallback(() => {
    const plane = aircraftRef.current;
    if (plane.onGround) return;
    plane.gearDown = !plane.gearDown;
    flightAudio.playGearToggle();
    setHudAircraft({ ...plane });
    showNotice(plane.gearDown ? 'تم إنزال عجلات الهبوط' : 'تم رفع عجلات الهبوط');
  }, [showNotice]);

  const handleFlipDirection = useCallback(
    (forcedFacing?: 1 | -1) => {
      const plane = aircraftRef.current;
      if (plane.onGround && plane.speed > 18) {
        showNotice('أوقف الطائرة أولاً أو أقلع لتغيير الاتجاه');
        return;
      }
      const nextFacing: 1 | -1 = forcedFacing ?? (plane.facing === 1 ? -1 : 1);
      if (plane.facing === nextFacing) return;
      plane.facing = nextFacing;
      if (!plane.onGround) {
        plane.pitch = Math.max(-0.08, Math.min(0.16, plane.pitch));
      }
      setHudAircraft({ ...plane });
      showNotice(nextFacing === 1 ? 'اتجاه الطيران: شرق ►' : 'اتجاه الطيران: ◄ غرب');
    },
    [showNotice]
  );

  const handleTriggerDrop = useCallback(() => {
    if (!mission.hasDropAction) return;
    const plane = aircraftRef.current;
    if (plane.onGround) return;
    const now = performance.now();
    if (now - lastDropTimeRef.current < 450) return;
    lastDropTimeRef.current = now;

    payloadsRef.current.push({
      id: `p-${now}`,
      x: plane.x,
      y: plane.y - 6,
      vx: plane.vx * 0.45,
      vy: -24,
      kind: getDropKind(mission, plane.x, completedIdsRef.current),
      active: true,
    });
    flightAudio.playDrop();
  }, [mission]);

  const handleSaveStage = useCallback(() => {
    if (crashPendingRef.current) return; // never checkpoint a plane that just crashed
    const cp: SavedCheckpoint = {
      missionId: mission.id,
      attemptsLeft: attemptsLeftRef.current,
      aircraft: { ...aircraftRef.current },
      completedObjectiveIds: Array.from(completedIdsRef.current),
      elapsedTime: elapsedRef.current,
      phase,
      savedAt: new Date().toISOString(),
      runtime: toSavedRuntime(runtimeRef.current),
      collectedCoinIds: coinsEnabled ? Array.from(coinStateRef.current.collected) : undefined,
    };
    onSaveCheckpoint(cp);
    setSaveToast(true);
    window.setTimeout(() => setSaveToast(false), 2400);
  }, [mission.id, onSaveCheckpoint, phase, coinsEnabled]);

  const handleToggleMute = useCallback(() => {
    const next = !flightAudio.isMuted();
    flightAudio.setMuted(next);
    setMuted(next);
  }, []);

  const handleRetryAttempt = useCallback(() => {
    const freshPlane = createInitialAircraft(mission);
    aircraftRef.current = freshPlane;
    completedIdsRef.current = new Set();
    runtimeRef.current = createRuntime(mission);
    payloadsRef.current = [];
    particlesRef.current = [];
    elapsedRef.current = 0;
    cameraRef.current = {
      x: Math.max(0, freshPlane.x - 220),
      y: Math.max(0, freshPlane.y - 160),
    };
    setPhase('TAKEOFF');
    setHudAircraft({ ...freshPlane });
    setCompletedSnapshot([]);
    setCrashReason(null);
    clearEffects();
    resetCoins();
    if (!isMultiplayer) track('stage_start', mission.id, { fromCheckpoint: false });
    syncRescueHud();
    syncScreen('PLAYING');
  }, [mission, syncScreen, syncRescueHud, clearEffects, resetCoins, isMultiplayer]);

  const handleRestartMissionFresh = useCallback(() => {
    attemptsLeftRef.current = mission.maxAttempts;
    setAttemptsLeft(mission.maxAttempts);
    setVictoryReport(null);
    handleRetryAttempt();
  }, [mission.maxAttempts, handleRetryAttempt]);

  const handleRestoreCheckpoint = useCallback(() => {
    if (!checkpointForThisMission) return;
    aircraftRef.current = { ...checkpointForThisMission.aircraft };
    completedIdsRef.current = new Set(
      checkpointForThisMission.completedObjectiveIds
    );
    runtimeRef.current = createRuntime(mission, checkpointForThisMission.runtime);
    payloadsRef.current = [];
    particlesRef.current = [];
    elapsedRef.current = checkpointForThisMission.elapsedTime;
    cameraRef.current = {
      x: Math.max(0, aircraftRef.current.x - 220),
      y: Math.max(0, aircraftRef.current.y - 160),
    };
    setPhase(checkpointForThisMission.phase);
    setHudAircraft({ ...aircraftRef.current });
    setCompletedSnapshot(Array.from(completedIdsRef.current));
    setCrashReason(null);
    clearEffects();
    resetCoins(checkpointForThisMission.collectedCoinIds);
    track('stage_start', mission.id, { fromCheckpoint: true });
    syncRescueHud();
    syncScreen('PLAYING');
  }, [checkpointForThisMission, mission, syncScreen, syncRescueHud, clearEffects, resetCoins]);

  // Leaving from the pause menu abandons the attempt (wins and fails are already counted)
  const handleLeaveStage = useCallback(() => {
    if (screenRef.current === 'PAUSED') track('stage_quit', mission.id, { timeSec: Math.round(elapsedRef.current) });
    onBackToMenu();
  }, [mission.id, onBackToMenu]);

  // Keyboard Controls (PC Support)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (crashPendingRef.current) return; // crash playing out; the modal follows
      if (e.code === 'Escape' || e.code === 'KeyP') {
        if (matchRef.current.active) {
          // No pause in two-player games: open the match menu instead
          matchRef.current.setMenuOpen(!matchRef.current.menuOpen);
          return;
        }
        if (screenRef.current === 'PLAYING') {
          syncScreen('PAUSED');
        } else if (screenRef.current === 'PAUSED') {
          syncScreen('PLAYING');
        }
        return;
      }

      if (screenRef.current !== 'PLAYING') return;

      if (
        ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(
          e.code
        )
      ) {
        e.preventDefault();
      }

      if (e.code === 'ArrowUp' || e.code === 'KeyW') {
        controlRef.current.pitchUp = true;
      } else if (e.code === 'ArrowDown' || e.code === 'KeyS') {
        controlRef.current.pitchDown = true;
      } else if (
        e.code === 'KeyE' ||
        e.code === 'Equal' ||
        e.code === 'NumpadAdd' ||
        e.code === 'ShiftLeft' ||
        e.code === 'ShiftRight'
      ) {
        controlRef.current.throttleUp = true;
      } else if (
        e.code === 'KeyQ' ||
        e.code === 'Minus' ||
        e.code === 'NumpadSubtract' ||
        e.code === 'ControlLeft'
      ) {
        controlRef.current.throttleDown = true;
      } else if (e.code === 'KeyB') {
        controlRef.current.brake = true;
      } else if (e.code === 'ArrowRight' || e.code === 'KeyD') {
        handleFlipDirection(1);
      } else if (e.code === 'ArrowLeft' || e.code === 'KeyA') {
        handleFlipDirection(-1);
      } else if (e.code === 'KeyG' && !e.repeat) {
        handleToggleGear();
      } else if (e.code === 'Space' && !e.repeat) {
        handleTriggerDrop();
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'ArrowUp' || e.code === 'KeyW') {
        controlRef.current.pitchUp = false;
      } else if (e.code === 'ArrowDown' || e.code === 'KeyS') {
        controlRef.current.pitchDown = false;
      } else if (
        e.code === 'KeyE' ||
        e.code === 'Equal' ||
        e.code === 'NumpadAdd' ||
        e.code === 'ShiftLeft' ||
        e.code === 'ShiftRight'
      ) {
        controlRef.current.throttleUp = false;
      } else if (
        e.code === 'KeyQ' ||
        e.code === 'Minus' ||
        e.code === 'NumpadSubtract' ||
        e.code === 'ControlLeft'
      ) {
        controlRef.current.throttleDown = false;
      } else if (e.code === 'KeyB') {
        controlRef.current.brake = false;
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [handleFlipDirection, handleToggleGear, handleTriggerDrop, syncScreen]);

  // Main 60fps Canvas Loop
  useEffect(() => {
    let rafId = 0;
    let lastTs = performance.now();

    const loop = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;
      timeSecRef.current += dt;

      const canvas = canvasRef.current;
      if (canvas) {
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const rect = canvas.getBoundingClientRect();
        const targetW = Math.max(1, Math.floor(rect.width * dpr));
        const targetH = Math.max(1, Math.floor(rect.height * dpr));
        if (canvas.width !== targetW || canvas.height !== targetH) {
          canvas.width = targetW;
          canvas.height = targetH;
        }

        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.save();
          ctx.scale(dpr, dpr);

          const mp = matchRef.current;
          const frozen = mp.active && mp.isFrozen(now);
          if (frozen) {
            flightAudio.stopEngine();
          }
          const pending = crashPendingRef.current;
          if (pending && now >= pending.until) {
            crashPendingRef.current = null;
            setCrashing(false);
            syncScreen(pending.next);
          }
          updateEffects(fxRef.current, mission, now < slowmoUntilRef.current ? dt * 0.3 : dt);
          advancePredatorVisuals(runtimeRef.current, dt);
          if (screenRef.current === 'PLAYING' && !frozen && !crashPendingRef.current) {
            elapsedRef.current += dt;
            if (mp.active) mp.beforeStep();
            const passengersBefore = runtimeRef.current.passengers;
            const deliveredBefore = runtimeRef.current.delivered;
            const attemptsUsed =
              mission.maxAttempts - attemptsLeftRef.current + 1;

            const result = stepFlightPhysics(
              mission,
              aircraftRef.current,
              controlRef.current,
              mission.objectives,
              completedIdsRef.current,
              payloadsRef.current,
              particlesRef.current,
              dt,
              elapsedRef.current,
              attemptsUsed,
              runtimeRef.current
            );

            aircraftRef.current = result.aircraft;

            if (coinsEnabled && !result.crashReason) {
              const got = stepCoinPickups(coinStateRef.current, result.aircraft, timeSecRef.current);
              if (got.length > 0) {
                flightAudio.playCoin();
                setAttemptCoins(attemptPickupTotals(coinStateRef.current).value);
              }
            }

            flightAudio.updateEngine(
              result.aircraft.throttle,
              result.aircraft.speed,
              true,
              result.aircraft.onGround
            );
            flightAudio.updateRoll(
              result.aircraft.speed,
              result.aircraft.onGround,
              result.aircraft.braking
            );
            trackPlane(fxRef.current, mission, result.aircraft, dt);
            if (result.justLifted) {
              spawnLiftoff(fxRef.current, mission, result.aircraft);
              flightAudio.playLiftoff();
            }

            if (result.aircraft.stallWarning || result.aircraft.lowAltWarning) {
              flightAudio.playWarningBeep();
            }

            if (result.justTouchedDown) {
              const hardness = touchdownHardness(mission, result.aircraft);
              spawnTouchdown(fxRef.current, mission, result.aircraft, hardness);
              flightAudio.playTouchdown();
              flightAudio.playTireScreech(hardness);
            }

            // Explosion effects only for a physical crash, not a failed rule like the Rescue Deadline
            if (result.crashReason) {
              if (result.failKind === 'crash') {
                spawnCrash(fxRef.current, mission, result.aircraft);
                flightAudio.playExplosion(!!fxRef.current.crash?.inWater);
              } else {
                if (result.failKind === 'predator') flightAudio.playPounce();
                flightAudio.playFailTone();
              }
            }

            if (result.predatorChaseStarted) {
              flightAudio.playPredatorGrowl(result.predatorChaseStarted);
              syncRescueHud();
            }
            if (result.predatorScared) {
              flightAudio.playPredatorScare();
              syncRescueHud();
            }

            if (result.lightningHit) {
              flightAudio.playWarningBeep();
              syncRescueHud();
            }

            if (result.rescueUpdated) {
              syncRescueHud();
              const rt = runtimeRef.current;
              if (rt.passengers > passengersBefore) {
                flightAudio.playBoarding();
              } else if (rt.delivered > deliveredBefore) {
                if (rt.passengers < passengersBefore) flightAudio.playUnload();
                else flightAudio.playRaftSplash();
              }
            }

            if (result.newlyCompletedObjectiveIds.length > 0) {
              flightAudio.playObjectiveComplete();
              setCompletedSnapshot(Array.from(completedIdsRef.current));
              if (completedIdsRef.current.size >= mission.objectives.length) {
                showNotice(
                  'أنجزت جميع المهام! توجه الآن إلى مدرج الهبوط وأنزل العجلات.'
                );
              }
            }

            if (result.noticeText) {
              showNotice(result.noticeText);
            }

            const consumedByMatch = mp.active && mp.afterStep(result);
            if (consumedByMatch) {
              if (result.victoryReport) flightAudio.playVictory();
              setHudAircraft({ ...aircraftRef.current });
              setCompletedSnapshot(Array.from(completedIdsRef.current));
              syncRescueHud();
            } else if (result.crashReason) {
              // Attempts are counted now; only the modal waits so the crash can be seen
              const remaining = Math.max(0, attemptsLeftRef.current - 1);
              attemptsLeftRef.current = remaining;
              setAttemptsLeft(remaining);
              if (!mp.active) track('stage_fail', mission.id, { failKind: result.failKind ?? 'crash', attemptsLeft: remaining });
              setCrashReason(result.crashReason);
              setHudAircraft({ ...result.aircraft });
              resetControlInputs();
              flightAudio.stopEngine();
              if (result.failKind === 'crash') slowmoUntilRef.current = now + CRASH_SLOWMO_MS;
              crashPendingRef.current = {
                until: now + CRASH_SCREEN_DELAY_MS,
                next: remaining > 0 ? 'CRASHED' : 'OUT_OF_ATTEMPTS',
              };
              setCrashing(true);
            } else if (result.victoryReport) {
              flightAudio.playVictory();
              setPhase('LANDED');
              setHudAircraft({ ...result.aircraft });
              setVictoryReport(result.victoryReport);
              if (!mp.active) track('stage_win', mission.id, { stars: result.victoryReport.stars, score: result.victoryReport.score, attemptsUsed: result.victoryReport.attemptsUsed, timeSec: result.victoryReport.elapsedTime });
              if (coinsEnabled) {
                const award = computeCoinAward(
                  mission,
                  previousRecordRef.current,
                  result.victoryReport,
                  attemptPickupTotals(coinStateRef.current)
                );
                setCoinAward(award);
                onVictory(result.victoryReport, {
                  award,
                  pickupKeys: attemptPickupKeys(coinStateRef.current),
                });
              } else {
                onVictory(result.victoryReport);
              }
              syncScreen('VICTORY');
            } else if (now - lastHudSyncRef.current >= 65) {
              lastHudSyncRef.current = now;
              setHudAircraft({ ...result.aircraft });
              setPhase(result.phase);
              syncRescueHud();

              if (mission.hasDropAction) {
                setDropKind(
                  getDropKind(mission, result.aircraft.x, completedIdsRef.current)
                );
                const isNear = mission.objectives.some(
                  (obj) =>
                    !completedIdsRef.current.has(obj.id) &&
                    (obj.type === 'drop' || obj.type === 'fire' || obj.type === 'raft') &&
                    Math.abs(result.aircraft.x - obj.x) <= obj.radius * 1.45 &&
                    result.aircraft.y > obj.y + 20 &&
                    result.aircraft.y < obj.y + 390
                );
                setNearDropTarget(isNear);
              }
            }
          }

          // Weather ambience and lightning sounds follow the plane's position
          if (now - lastWeatherSyncRef.current >= 100) {
            lastWeatherSyncRef.current = now;
            const plane = aircraftRef.current;
            let rainLevel = mission.rain ?? 0;
            let stormLevel = 0;
            for (const c of mission.stormCells ?? []) {
              if (c.kind !== 'storm') continue;
              const dx = Math.max(0, Math.abs(plane.x - (c.x + c.width / 2)) - c.width / 2);
              const near = Math.max(0, 1 - dx / 900);
              rainLevel = Math.max(rainLevel, c.intensity * near);
              const inside = plane.y >= c.y && plane.y <= c.y + c.height ? 1 : 0.5;
              stormLevel = Math.max(stormLevel, c.turbulence * near * inside);
            }
            flightAudio.setWeather(rainLevel, stormLevel);
          }
          for (const ls of runtimeRef.current.lightning) {
            const seen = (lightningSeenRef.current[ls.cellId] ??= { warn: -1, bolt: -1 });
            const dist = Math.abs(aircraftRef.current.x - ls.strikeX);
            if (ls.warnStart >= 0 && ls.warnStart !== seen.warn) {
              seen.warn = ls.warnStart;
              if (dist < 900) flightAudio.playLightningWarning();
            }
            if (ls.boltUntil > 0 && ls.boltUntil !== seen.bolt) {
              seen.bolt = ls.boltUntil;
              if (dist < 3000) flightAudio.playThunder(Math.min(1, dist / 2500));
            }
          }

          const remotePlane = mp.active ? mp.tick(now) : null;
          if (mp.active && now - lastMatchHudSyncRef.current >= 100) {
            lastMatchHudSyncRef.current = now;
            mp.refreshHud();
            if (frozen) setHudAircraft({ ...aircraftRef.current });
          }

          renderFlightScene(
            ctx,
            rect.width,
            rect.height,
            mission,
            aircraftRef.current,
            mission.objectives,
            completedIdsRef.current,
            payloadsRef.current,
            particlesRef.current,
            completedIdsRef.current.size >= mission.objectives.length
              ? 'APPROACH'
              : 'MISSION',
            timeSecRef.current,
            cameraRef.current,
            runtimeRef.current,
            remotePlane,
            fxRef.current,
            coinsEnabled ? coinStateRef.current : null
          );

          ctx.restore();
        }
      }

      rafId = window.requestAnimationFrame(loop);
    };

    rafId = window.requestAnimationFrame(loop);
    return () => {
      window.cancelAnimationFrame(rafId);
      flightAudio.stopAll();
    };
  }, [mission, onVictory, showNotice, syncScreen, syncRescueHud, resetControlInputs, coinsEnabled]);

  // Two-player countdown beeps and result jingles
  useEffect(() => {
    if (match.countdownLeft === null) return;
    if (match.countdownLeft > 0) flightAudio.playCountdownBeep(false);
    else flightAudio.playCountdownBeep(true);
  }, [match.countdownLeft]);

  useEffect(() => {
    if (!match.result) return;
    if (match.result === 'won' || match.result === 'team-won') flightAudio.playMatchWin();
    else flightAudio.playMatchLose();
  }, [match.result]);

  // Dev-only test hook: lets a browser session inspect and move the plane.
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    const w = window as unknown as Record<string, unknown>;
    w.__sqour = { aircraftRef, runtimeRef, completedIdsRef, elapsedRef, mission, coinStateRef };
    return () => {
      delete w.__sqour;
    };
  }, [mission]);

  const completedIdSet = new Set(completedSnapshot);

  return (
    <div className="relative h-dvh w-screen overflow-hidden bg-[#0B1320] select-none">
      <canvas
        ref={canvasRef}
        className="block h-full w-full touch-none"
        aria-label="ساحة الطيران التفاعلية"
      />

      <FlightHUD
        mission={mission}
        aircraft={hudAircraft}
        phase={phase}
        objectives={mission.objectives}
        completedCount={completedSnapshot.length}
        completedIds={completedIdSet}
        attemptsLeft={attemptsLeft}
        rescue={rescueInfo}
        attemptCoins={coinsEnabled ? attemptCoins : undefined}
        multiplayer={match.hudInfo ?? undefined}
        muted={muted}
        notice={notice}
        saveToast={saveToast}
        onSaveStage={handleSaveStage}
        onToggleMute={handleToggleMute}
        onPause={() => {
          if (isMultiplayer) match.setMenuOpen(!match.menuOpen);
          else if (!crashPendingRef.current) syncScreen('PAUSED');
        }}
      />

      {screen === 'PLAYING' && !match.result && !crashing && (
        <FlightControls
          mission={mission}
          aircraft={hudAircraft}
          nearDropTarget={nearDropTarget}
          dropKind={dropKind}
          onControlChange={handleControlChange}
          onSetThrottlePreset={handleSetThrottlePreset}
          onToggleGear={handleToggleGear}
          onFlipDirection={() => handleFlipDirection()}
          onTriggerDrop={handleTriggerDrop}
        />
      )}

      {isMultiplayer && multiplayer && (
        <>
          {match.countdownLeft !== null && (
            <CountdownOverlay secondsLeft={match.countdownLeft} />
          )}
          <PeerToast message={match.peerToast} />
          <MatchMenu
            open={match.menuOpen && !match.result}
            mode={multiplayer.mode}
            roomCode={multiplayer.session.roomCode}
            peerName={multiplayer.session.getPeerName()}
            muted={muted}
            onClose={() => match.setMenuOpen(false)}
            onToggleMute={handleToggleMute}
            onBackToLobby={match.backToLobby}
            onLeave={onBackToMenu}
          />
          {match.result && (
            <MatchResultModal
              result={match.result}
              mode={multiplayer.mode}
              myName={multiplayer.session.myName}
              peerName={multiplayer.session.getPeerName()}
              myTime={match.myTime}
              peerTime={match.peerTime}
              reason={match.resultReason}
              peerConnected={match.peerConnected}
              onBackToLobby={match.backToLobby}
              onLeave={onBackToMenu}
            />
          )}
        </>
      )}

      {!isMultiplayer && (
      <FlightModals
        screen={screen}
        mission={mission}
        attemptsLeft={attemptsLeft}
        crashReason={crashReason}
        victoryReport={victoryReport}
        coinAward={coinAward}
        onOpenHangar={onOpenHangar}
        hasNextMission={hasNextMission}
        checkpointForThisMission={checkpointForThisMission}
        onResume={() => syncScreen('PLAYING')}
        onSaveStage={handleSaveStage}
        onRetryAttempt={handleRetryAttempt}
        onRestartMissionFresh={handleRestartMissionFresh}
        onRestoreCheckpoint={handleRestoreCheckpoint}
        onNextMission={onNextMission}
        onBackToMenu={handleLeaveStage}
      />
      )}
    </div>
  );
}
