import { MutableRefObject, useCallback, useEffect, useRef, useState } from 'react';
import { SnapshotBuffer } from '../net/interpolation';
import {
  COUNTDOWN_SECONDS,
  MatchConfig,
  MatchResultKind,
  MultiplayerHudInfo,
  NetMessage,
  PlaneSnapshot,
  RACE_RESPAWN_DELAY,
  RemotePlaneView,
  STATE_SEND_INTERVAL_MS,
  TEAM_RESPAWN_DELAY,
} from '../net/types';
import { AircraftState, MissionConfig, MissionRuntime } from '../types/game';
import { createInitialAircraft, PhysicsStepResult } from './physics';

/*
 * Match rules for the two-player Modes (see CONTEXT.md: Team, Race, Respawn).
 * Each client simulates only its own plane and is the authority for its own events.
 */

interface MatchRefs {
  aircraftRef: MutableRefObject<AircraftState>;
  completedIdsRef: MutableRefObject<Set<string>>;
  runtimeRef: MutableRefObject<MissionRuntime>;
  elapsedRef: MutableRefObject<number>;
}

interface UseMatchOptions extends MatchRefs {
  config: MatchConfig | undefined;
  mission: MissionConfig;
  showNotice: (msg: string) => void;
  onSharedProgress: () => void; // refresh HUD after the partner changed shared state
  onBackToLobby?: () => void;
}

export interface MatchApi {
  active: boolean;
  countdownLeft: number | null;
  hudInfo: MultiplayerHudInfo | null;
  result: MatchResultKind | null;
  resultReason: string | null;
  myTime: number | null;
  peerTime: number | null;
  peerConnected: boolean;
  menuOpen: boolean;
  setMenuOpen: (open: boolean) => void;
  peerToast: string | null;
  /** True while the local plane must not be simulated (countdown, Respawn, waiting, finished). */
  isFrozen: (now: number) => boolean;
  /** Call right before stepFlightPhysics. */
  beforeStep: () => void;
  /** Call right after stepFlightPhysics. Returns true when the match consumed a crash/victory. */
  afterStep: (result: PhysicsStepResult) => boolean;
  /** Call every frame: sends my state and returns the partner's plane to draw. */
  tick: (now: number) => RemotePlaneView | null;
  refreshHud: () => void;
  backToLobby: () => void;
}

export function useMultiplayerMatch(opts: UseMatchOptions): MatchApi {
  const { config } = opts;
  const active = !!config;
  const optsRef = useRef(opts);
  optsRef.current = opts;

  const countdownEndRef = useRef<number>(performance.now() + COUNTDOWN_SECONDS * 1000);
  const [countdownLeft, setCountdownLeft] = useState<number | null>(active ? COUNTDOWN_SECONDS : null);
  const bufferRef = useRef(new SnapshotBuffer());
  const lastSendRef = useRef(0);
  const peerConnectedRef = useRef(true);
  const [peerConnected, setPeerConnected] = useState(true);
  const disconnectAtRef = useRef<number | null>(null);
  const peerCompletedRef = useRef(0);
  const peerXRef = useRef<number | null>(null);
  const remotePropRef = useRef(0);

  const respawnUntilRef = useRef<number | null>(null);
  const sharedAttemptsRef = useRef<number>(opts.mission.maxAttempts);
  const waitingRef = useRef(false); // Team: I landed and wait for the partner
  const peerLandedRef = useRef(false);
  const eliminatedRef = useRef(false); // Race: I missed the Rescue Deadline
  const peerEliminatedRef = useRef(false);
  const myFinishRef = useRef<number | null>(null);
  const peerFinishRef = useRef<number | null>(null);
  const resultRef = useRef<MatchResultKind | null>(null);

  const [result, setResult] = useState<MatchResultKind | null>(null);
  const [resultReason, setResultReason] = useState<string | null>(null);
  const [myTime, setMyTime] = useState<number | null>(null);
  const [peerTime, setPeerTime] = useState<number | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [peerToast, setPeerToast] = useState<string | null>(null);
  const [hudInfo, setHudInfo] = useState<MultiplayerHudInfo | null>(null);

  const prevBoardedRef = useRef<Record<string, number>>({});
  const prevDeliveredRef = useRef(0);

  const toast = useCallback((msg: string) => {
    setPeerToast(msg);
    window.setTimeout(() => setPeerToast((p) => (p === msg ? null : p)), 3500);
  }, []);

  const finish = useCallback((kind: MatchResultKind, reason: string | null = null) => {
    if (resultRef.current) return;
    resultRef.current = kind;
    setResult(kind);
    setResultReason(reason);
    setMyTime(myFinishRef.current);
    setPeerTime(peerFinishRef.current);
    setMenuOpen(false);
  }, []);

  const send = useCallback((msg: NetMessage) => {
    const s = optsRef.current.config?.session;
    if (s && peerConnectedRef.current) s.send(msg);
  }, []);

  const refreshHud = useCallback(() => {
    const o = optsRef.current;
    if (!o.config) return;
    const now = performance.now();
    setHudInfo({
      mode: o.config.mode,
      myName: o.config.session.myName,
      peerName: o.config.session.getPeerName(),
      peerConnected: peerConnectedRef.current,
      myX: o.aircraftRef.current.x,
      peerX: peerXRef.current,
      worldWidth: o.mission.worldWidth,
      myCompleted: o.completedIdsRef.current.size,
      peerCompleted: o.config.mode === 'team' ? o.completedIdsRef.current.size : peerCompletedRef.current,
      totalObjectives: o.mission.objectives.length,
      matchTime: o.elapsedRef.current,
      sharedAttemptsLeft: o.config.mode === 'team' ? sharedAttemptsRef.current : null,
      respawnIn:
        respawnUntilRef.current !== null
          ? Math.max(0, Math.ceil((respawnUntilRef.current - now) / 1000))
          : null,
      waitingForPartner: waitingRef.current,
    });
  }, []);

  // Countdown ticker
  useEffect(() => {
    if (!active) return;
    countdownEndRef.current = performance.now() + COUNTDOWN_SECONDS * 1000;
    const id = window.setInterval(() => {
      const left = (countdownEndRef.current - performance.now()) / 1000;
      if (left <= -0.8) {
        setCountdownLeft(null);
        window.clearInterval(id);
      } else {
        setCountdownLeft(Math.ceil(left));
      }
    }, 100);
    return () => window.clearInterval(id);
  }, [active]);

  // Network messages from the partner
  useEffect(() => {
    if (!config) return;
    const { session, mode } = config;
    const unsub = session.subscribe((msg) => {
      const o = optsRef.current;
      switch (msg.type) {
        case 'state':
          bufferRef.current.push(msg.s);
          peerCompletedRef.current = msg.s.completed;
          peerXRef.current = msg.s.x;
          break;
        case 'objective':
          if (mode === 'team' && !o.completedIdsRef.current.has(msg.id)) {
            o.completedIdsRef.current.add(msg.id);
            o.onSharedProgress();
          }
          break;
        case 'boarded':
          if (mode === 'team') {
            const rt = o.runtimeRef.current;
            rt.boarded[msg.siteId] = (rt.boarded[msg.siteId] ?? 0) + msg.count;
            prevBoardedRef.current[msg.siteId] = rt.boarded[msg.siteId];
            o.onSharedProgress();
          }
          break;
        case 'delivered':
          if (mode === 'team') {
            o.runtimeRef.current.delivered += msg.count;
            prevDeliveredRef.current = o.runtimeRef.current.delivered;
            o.onSharedProgress();
          }
          break;
        case 'crashed':
          if (mode === 'team') {
            sharedAttemptsRef.current = Math.max(0, sharedAttemptsRef.current - 1);
            toast(`تحطمت طائرة ${session.getPeerName()} — ستعود قريباً`);
            if (sharedAttemptsRef.current <= 0) finish('team-lost', msg.reason);
          }
          break;
        case 'landed':
          if (mode === 'team') {
            peerLandedRef.current = true;
            if (waitingRef.current) finish('team-won');
            else toast(`هبط ${session.getPeerName()} بنجاح — أكمل وهبط أنت أيضاً`);
          }
          break;
        case 'finished':
          if (mode === 'race') {
            peerFinishRef.current = msg.time;
            if (myFinishRef.current === null) {
              finish('lost');
            } else if (msg.time < myFinishRef.current) {
              // Both finished almost together: the faster clock wins
              resultRef.current = null;
              finish('lost');
            }
          }
          break;
        case 'eliminated':
          if (mode === 'race') {
            peerEliminatedRef.current = true;
            toast(`انتهت مهلة ${session.getPeerName()}`);
            if (eliminatedRef.current) finish('no-winner', 'انتهت مهلة الإنقاذ للاعبين معاً');
          }
          break;
        case 'backToLobby':
          o.onBackToLobby?.();
          break;
        default:
          break;
      }
    });
    const unsubDisc = session.onDisconnect(() => {
      peerConnectedRef.current = false;
      setPeerConnected(false);
      disconnectAtRef.current = performance.now();
      toast(`انقطع اتصال ${session.getPeerName()}`);
      if (mode === 'race') {
        finish('no-winner', 'غادر المنافس السباق');
      } else if (waitingRef.current) {
        finish('team-won');
      }
    });
    return () => {
      unsub();
      unsubDisc();
    };
  }, [config, finish, toast]);

  const isFrozen = useCallback((now: number) => {
    if (!optsRef.current.config) return false;
    if (resultRef.current || waitingRef.current || eliminatedRef.current) return true;
    if (now < countdownEndRef.current) return true;
    if (respawnUntilRef.current !== null) {
      if (now < respawnUntilRef.current) return true;
      respawnUntilRef.current = null;
    }
    return false;
  }, []);

  const beforeStep = useCallback(() => {
    const rt = optsRef.current.runtimeRef.current;
    prevBoardedRef.current = { ...rt.boarded };
    prevDeliveredRef.current = rt.delivered;
  }, []);

  const startRespawn = useCallback((delay: number) => {
    const o = optsRef.current;
    respawnUntilRef.current = performance.now() + delay * 1000;
    // Survivors already aboard stay with the pilot through a Respawn
    o.aircraftRef.current = createInitialAircraft(o.mission);
    o.runtimeRef.current.engineOutTimer = 0;
  }, []);

  const afterStep = useCallback(
    (res: PhysicsStepResult): boolean => {
      const o = optsRef.current;
      if (!o.config) return false;
      const { mode } = o.config;
      const rt = o.runtimeRef.current;

      if (mode === 'team') {
        for (const id of res.newlyCompletedObjectiveIds) send({ type: 'objective', id });
        for (const [siteId, n] of Object.entries(rt.boarded)) {
          const diff = n - (prevBoardedRef.current[siteId] ?? 0);
          if (diff > 0) send({ type: 'boarded', siteId, count: diff });
        }
        const dDelivered = rt.delivered - prevDeliveredRef.current;
        if (dDelivered > 0) send({ type: 'delivered', count: dDelivered });
      }

      if (res.crashReason) {
        const deadlineMissed =
          o.mission.rescueDeadline != null && o.elapsedRef.current > o.mission.rescueDeadline;
        if (deadlineMissed) {
          if (mode === 'team') {
            finish('team-lost', res.crashReason);
          } else {
            eliminatedRef.current = true;
            send({ type: 'eliminated' });
            if (peerEliminatedRef.current || !peerConnectedRef.current) {
              finish('no-winner', res.crashReason);
            } else {
              o.showNotice('انتهت مهلتك — إن لم يُكمل منافسك المهمة ينتهي السباق بلا فائز');
            }
          }
          return true;
        }
        if (mode === 'team') {
          sharedAttemptsRef.current = Math.max(0, sharedAttemptsRef.current - 1);
          send({ type: 'crashed', reason: res.crashReason });
          if (sharedAttemptsRef.current <= 0) {
            finish('team-lost', res.crashReason);
            return true;
          }
          o.showNotice(res.crashReason);
          startRespawn(TEAM_RESPAWN_DELAY);
        } else {
          o.showNotice(res.crashReason);
          startRespawn(RACE_RESPAWN_DELAY);
        }
        return true;
      }

      if (res.victoryReport) {
        if (mode === 'team') {
          waitingRef.current = true;
          send({ type: 'landed' });
          if (peerLandedRef.current || !peerConnectedRef.current) finish('team-won');
        } else {
          myFinishRef.current = o.elapsedRef.current;
          send({ type: 'finished', time: o.elapsedRef.current });
          if (peerFinishRef.current !== null && peerFinishRef.current < o.elapsedRef.current) {
            finish('lost');
          } else {
            finish('won');
          }
        }
        return true;
      }
      return false;
    },
    [finish, send, startRespawn]
  );

  const tick = useCallback(
    (now: number): RemotePlaneView | null => {
      const o = optsRef.current;
      if (!o.config) return null;
      if (now - lastSendRef.current >= STATE_SEND_INTERVAL_MS) {
        lastSendRef.current = now;
        const a = o.aircraftRef.current;
        const snap: PlaneSnapshot = {
          x: a.x,
          y: a.y,
          pitch: a.pitch,
          facing: a.facing,
          gearDown: a.gearDown,
          onGround: a.onGround,
          speed: a.speed,
          throttle: a.throttle,
          passengers: o.runtimeRef.current.passengers,
          completed: o.completedIdsRef.current.size,
          respawning: respawnUntilRef.current !== null,
          t: o.elapsedRef.current,
        };
        send({ type: 'state', s: snap });
      }
      const s = bufferRef.current.sample(now);
      if (!s) return null;
      let alpha = 1;
      if (disconnectAtRef.current !== null) {
        alpha = Math.max(0, 1 - (now - disconnectAtRef.current) / 1500);
      }
      remotePropRef.current = (remotePropRef.current + (0.3 + s.throttle / 60) * 0.5) % (Math.PI * 2);
      return {
        x: s.x,
        y: s.y,
        pitch: s.pitch,
        facing: s.facing,
        gearDown: s.gearDown,
        onGround: s.onGround,
        propAngle: remotePropRef.current,
        name: o.config.session.getPeerName(),
        passengers: s.passengers,
        alpha,
        respawning: s.respawning,
      };
    },
    [send]
  );

  const backToLobby = useCallback(() => {
    send({ type: 'backToLobby' });
    optsRef.current.onBackToLobby?.();
  }, [send]);

  return {
    active,
    countdownLeft,
    hudInfo,
    result,
    resultReason,
    myTime,
    peerTime,
    peerConnected,
    menuOpen,
    setMenuOpen,
    peerToast,
    isFrozen,
    beforeStep,
    afterStep,
    tick,
    refreshHud,
    backToLobby,
  };
}
