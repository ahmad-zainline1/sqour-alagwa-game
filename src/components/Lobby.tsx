import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Check,
  CheckCircle2,
  Circle,
  Copy,
  Crown,
  Handshake,
  Link2,
  Loader2,
  LogIn,
  PlaneTakeoff,
  Share2,
  Trophy,
  Users,
  WifiOff,
} from 'lucide-react';
import { getRegionForStage, getSuggestedStageId, isStageUnlocked, REGIONS } from '../data/regions';
import { DIFFICULTY_LABELS, getMissionById, MISSIONS } from '../data/missions';
import {
  buildInviteLink,
  createHostRoom,
  isValidRoomCode,
  joinRoom,
  normalizeRoomCode,
  PeerSession,
} from '../net/session';
import {
  MatchConfig,
  MatchMode,
  MultiplayerSession,
  NetMessage,
  NICKNAME_STORAGE_KEY,
} from '../net/types';
import { PlayerSaveData } from '../types/game';
import { track } from '../utils/analytics';
import { getStoredPilot } from '../utils/pilot';
import { isApiConfigured } from '../net/api';

interface LobbyProps {
  saveData: PlayerSaveData;
  initialRoomCode: string | null;
  existingSession: MultiplayerSession | null;
  /** The stage and Mode of the match the players just came back from. */
  lastMatch?: { stageId: number; mode: MatchMode } | null;
  onStart: (config: MatchConfig) => void;
  onExit: () => void;
}

type LobbyPhase =
  | 'choose'
  | 'creating'
  | 'waiting' // Host: Room open, no Guest yet
  | 'joining'
  | 'connected'
  | 'disconnected';

const MODE_INFO: Record<MatchMode, { title: string; rule: string }> = {
  team: {
    title: 'فريق واحد',
    rule: 'مهام مشتركة ومحاولات مشتركة — تفوزان عندما تكتمل المهام ويهبط الاثنان.',
  },
  race: {
    title: 'سباق',
    rule: 'لكل لاعب نسخته من المهام — أول من ينهيها ويهبط بسلام يفوز.',
  },
};

function loadNickname(): string {
  try {
    return window.localStorage.getItem(NICKNAME_STORAGE_KEY) ?? '';
  } catch {
    return '';
  }
}

function saveNickname(name: string): void {
  // A Registered Pilot's Nickname is always their Pilot Name; keep the free-typed one untouched
  if (isApiConfigured() && getStoredPilot()) return;
  try {
    window.localStorage.setItem(NICKNAME_STORAGE_KEY, name);
  } catch {
    // Storage blocked; the name still works for this session
  }
}

export function Lobby({ saveData, initialRoomCode, existingSession, lastMatch, onStart, onExit }: LobbyProps) {
  // CONTEXT.md: Nickname. For a Registered Pilot it is always their Pilot Name, and it can't be edited here.
  const [registeredName] = useState<string | null>(() =>
    isApiConfigured() ? getStoredPilot()?.pilotName ?? null : null
  );
  const [nickname, setNickname] = useState<string>(() => registeredName ?? loadNickname());
  const [phase, setPhase] = useState<LobbyPhase>(existingSession ? 'connected' : 'choose');
  const [tab, setTab] = useState<'create' | 'join'>(initialRoomCode ? 'join' : 'create');
  const [joinCode, setJoinCode] = useState<string>(() => normalizeRoomCode(initialRoomCode ?? ''));
  const [session, setSession] = useState<MultiplayerSession | null>(existingSession);
  const [roomCode, setRoomCode] = useState<string>(existingSession?.roomCode ?? '');
  const [error, setError] = useState<string | null>(null);
  const [roomFull, setRoomFull] = useState(false);
  const [peerName, setPeerName] = useState<string>(existingSession?.getPeerName() ?? '');
  const [stageId, setStageId] = useState<number>(
    () => lastMatch?.stageId ?? getSuggestedStageId(saveData.records, (r) => r.twoPlayer)
  );
  const [mode, setMode] = useState<MatchMode>(lastMatch?.mode ?? 'team');
  const [myReady, setMyReady] = useState(false);
  const [peerReady, setPeerReady] = useState(false);
  const [copied, setCopied] = useState<'code' | 'link' | null>(null);

  const startedRef = useRef(false);
  const stageRef = useRef(stageId);
  const modeRef = useRef(mode);
  const myReadyRef = useRef(myReady);
  stageRef.current = stageId;
  modeRef.current = mode;
  myReadyRef.current = myReady;

  const isHost = session?.role === 'host';
  const trimmedName = nickname.trim().slice(0, 20);
  const nameOk = trimmedName.length >= 2;

  // Live link to the other player: names, Host choices, ready states, start.
  useEffect(() => {
    if (!session) return;
    const unsubscribe = session.subscribe((msg: NetMessage) => {
      switch (msg.type) {
        case 'hello':
          setPeerName(session.getPeerName());
          if (session.role === 'host') {
            // Guest just arrived (or reconnected listeners): bring it up to date
            session.send({ type: 'lobby', stageId: stageRef.current, mode: modeRef.current });
            session.send({ type: 'ready', ready: myReadyRef.current });
          }
          break;
        case 'lobby':
          if (session.role === 'guest') {
            setStageId(msg.stageId);
            setMode(msg.mode);
          }
          break;
        case 'ready':
          setPeerReady(msg.ready);
          break;
        case 'backToLobby':
          setPeerReady(false);
          break;
        case 'start':
          if (session.role === 'guest' && !startedRef.current) {
            startedRef.current = true;
            onStart({ session, stageId: msg.stageId, mode: msg.mode });
          }
          break;
      }
    });
    const offDisconnect = session.onDisconnect(() => {
      if (session instanceof PeerSession && session.wasRoomFull()) setRoomFull(true);
      setPhase('disconnected');
      setPeerReady(false);
    });
    let offJoin: (() => void) | undefined;
    if (session instanceof PeerSession && session.role === 'host') {
      offJoin = session.onPeerJoin(() => {
        setPhase('connected');
        setPeerName(session.getPeerName());
      });
    }
    if (!session.isConnected() && phase === 'connected') {
      if (session instanceof PeerSession && session.wasRoomFull()) setRoomFull(true);
      setPhase('disconnected');
    }
    return () => {
      unsubscribe();
      offDisconnect();
      offJoin?.();
    };
  }, [session, onStart]);

  // Returning from a match: fresh ready states, Host re-sends its choices.
  useEffect(() => {
    if (!existingSession) return;
    existingSession.send({ type: 'backToLobby' });
    existingSession.send({ type: 'ready', ready: false });
    if (existingSession.role === 'host') {
      existingSession.send({ type: 'lobby', stageId: stageRef.current, mode: modeRef.current });
    }
  }, [existingSession]);

  // Host broadcasts every change of Stage or Mode.
  useEffect(() => {
    if (!session || session.role !== 'host' || phase !== 'connected') return;
    session.send({ type: 'lobby', stageId, mode });
  }, [session, stageId, mode, phase]);

  const handleCreate = async () => {
    if (!nameOk) return;
    saveNickname(trimmedName);
    setError(null);
    setPhase('creating');
    try {
      const { code, session: s } = await createHostRoom(trimmedName, saveData.unlockedMissionId);
      setRoomCode(code);
      setSession(s);
      setPhase(s.isConnected() ? 'connected' : 'waiting');
      track('room_created', undefined, { mode });
    } catch (e) {
      track('room_failed', undefined, { reason: `create: ${String((e as Error).message).slice(0, 120)}` });
      setError((e as Error).message);
      setPhase('choose');
    }
  };

  const handleJoin = async () => {
    if (!nameOk) return;
    const code = normalizeRoomCode(joinCode);
    if (!isValidRoomCode(code)) {
      setError('رمز الغرفة يتكون من 6 أحرف وأرقام.');
      return;
    }
    saveNickname(trimmedName);
    setError(null);
    setPhase('joining');
    try {
      const s = await joinRoom(code, trimmedName, saveData.unlockedMissionId);
      setRoomCode(code);
      setSession(s);
      setPeerName(s.getPeerName());
      setPhase('connected');
      s.send({ type: 'ready', ready: false });
      track('room_joined');
    } catch (e) {
      track('room_failed', undefined, { reason: `join: ${String((e as Error).message).slice(0, 120)}` });
      setError((e as Error).message);
      setPhase('choose');
    }
  };

  const handleBack = useCallback(() => {
    session?.close();
    onExit();
  }, [session, onExit]);

  const handleToggleReady = () => {
    if (!session) return;
    const next = !myReady;
    setMyReady(next);
    session.send({ type: 'ready', ready: next });
  };

  const handleStart = () => {
    if (!session || !isHost || !myReady || !peerReady || startedRef.current) return;
    startedRef.current = true;
    session.send({ type: 'start', stageId, mode });
    onStart({ session, stageId, mode });
  };

  const copyText = async (text: string, which: 'code' | 'link') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(which);
      window.setTimeout(() => setCopied(null), 2000);
    } catch {
      setError('تعذّر النسخ تلقائياً — انسخ الرمز يدوياً.');
    }
  };

  const handleShare = async () => {
    const link = buildInviteLink(roomCode);
    try {
      await navigator.share({
        title: 'صقور الأجواء',
        text: `انضم إليّ في صقور الأجواء! رمز الغرفة: ${roomCode}`,
        url: link,
      });
    } catch {
      // Share sheet dismissed
    }
  };

  const unlockedStages = useMemo(
    // The Host may pick any unlocked Stage in a Region that allows two players (ADR 0002)
    () =>
      MISSIONS.filter(
        (m) => isStageUnlocked(saveData.records, m.id) && getRegionForStage(m.id)?.twoPlayer
      ),
    [saveData.records]
  );
  const selectedMission = getMissionById(stageId);
  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';
  const busy = phase === 'creating' || phase === 'joining';

  return (
    <div className="relative min-h-dvh w-full overflow-x-hidden bg-[#0B1320] text-slate-100">
      <div className="pointer-events-none fixed inset-0 z-0 bg-[radial-gradient(ellipse_at_top,rgba(245,158,11,0.10),transparent_60%)]" />
      <div className="relative z-10 mx-auto flex min-h-dvh max-w-3xl flex-col px-4 pb-12 sm:px-6">
        <header className="flex items-center justify-between gap-4 border-b border-slate-800/90 py-4">
          <button
            type="button"
            onClick={handleBack}
            className="flex h-10 items-center gap-1.5 rounded-xl border border-slate-700 bg-[#141F32]/90 px-3.5 text-xs font-bold text-slate-200 transition-colors hover:border-slate-500 whitespace-nowrap"
          >
            <ArrowRight className="h-4 w-4" />
            <span>رجوع</span>
          </button>
          <h1 className="flex items-center gap-2 text-lg font-extrabold text-white sm:text-xl">
            <Users className="h-5 w-5 text-amber-400" />
            <span>العب مع صديق</span>
          </h1>
        </header>

        {error && (
          <div
            role="alert"
            className="mt-5 rounded-xl border border-red-500/50 bg-red-950/50 px-4 py-3 text-sm font-semibold leading-relaxed text-red-200"
          >
            {error}
          </div>
        )}

        {/* ── Step 1: nickname + create / join ── */}
        {(phase === 'choose' || busy) && (
          <section className="mt-6 rounded-2xl border border-slate-700/80 bg-[#141F32]/92 p-5 sm:p-6">
            <label htmlFor="lobby-nickname" className="block text-sm font-bold text-slate-200">
              اسمك في اللعبة
            </label>
            <input
              id="lobby-nickname"
              type="text"
              value={nickname}
              maxLength={20}
              readOnly={registeredName !== null}
              aria-describedby={registeredName !== null ? 'lobby-nickname-locked' : undefined}
              onChange={(e) => {
                if (registeredName === null) setNickname(e.target.value);
              }}
              placeholder="مثلاً: صقر الصحراء"
              className={`mt-1.5 w-full rounded-xl border px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:outline-none ${
                registeredName !== null
                  ? 'cursor-default border-sky-500/50 bg-sky-500/10 font-bold'
                  : 'border-slate-700 bg-[#0B1320] focus:border-amber-500'
              }`}
            />
            {registeredName !== null && (
              <p id="lobby-nickname-locked" className="mt-1 text-xs text-sky-300">اسم طيارك المسجّل</p>
            )}
            {!nameOk && nickname.length > 0 && (
              <p className="mt-1 text-xs text-amber-300">الاسم يجب أن يكون حرفين على الأقل.</p>
            )}

            <div role="tablist" className="mt-5 grid grid-cols-2 gap-1 rounded-xl border border-slate-800 bg-[#0B1320] p-1">
              {(
                [
                  ['create', 'إنشاء غرفة'],
                  ['join', 'انضمام'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={tab === key}
                  onClick={() => {
                    setTab(key);
                    setError(null);
                  }}
                  className={`rounded-lg py-2 text-sm font-bold transition-colors ${
                    tab === key ? 'bg-amber-500 text-slate-950' : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {tab === 'create' ? (
              <div className="mt-4">
                <p className="text-xs leading-relaxed text-slate-300">
                  أنشئ غرفة وأرسل الرمز أو الرابط لصديقك. ستختار أنت المرحلة ونمط اللعب.
                </p>
                <button
                  type="button"
                  onClick={handleCreate}
                  disabled={!nameOk || busy}
                  className="mt-3 flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-amber-500 text-sm font-extrabold text-slate-950 transition-colors hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {phase === 'creating' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Crown className="h-4 w-4" />}
                  <span>{phase === 'creating' ? 'جارٍ إنشاء الغرفة…' : 'إنشاء غرفة'}</span>
                </button>
              </div>
            ) : (
              <div className="mt-4">
                <label htmlFor="lobby-code" className="block text-xs font-bold text-slate-300">
                  رمز الغرفة
                </label>
                <input
                  id="lobby-code"
                  type="text"
                  dir="ltr"
                  inputMode="text"
                  autoCapitalize="characters"
                  autoComplete="off"
                  value={joinCode}
                  onChange={(e) => setJoinCode(normalizeRoomCode(e.target.value))}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleJoin();
                  }}
                  placeholder="ABC123"
                  className="cockpit-num mt-1.5 w-full rounded-xl border border-slate-700 bg-[#0B1320] px-3.5 py-2.5 text-center text-2xl font-bold tracking-[0.4em] text-white placeholder:text-slate-600 focus:border-amber-500 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handleJoin}
                  disabled={!nameOk || busy || joinCode.length !== 6}
                  className="mt-3 flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-amber-500 text-sm font-extrabold text-slate-950 transition-colors hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {phase === 'joining' ? <Loader2 className="h-4 w-4 animate-spin" /> : <LogIn className="h-4 w-4" />}
                  <span>{phase === 'joining' ? 'جارٍ الاتصال…' : 'انضمام'}</span>
                </button>
              </div>
            )}
          </section>
        )}

        {/* ── Host waiting for a Guest ── */}
        {phase === 'waiting' && (
          <section className="mt-6 rounded-2xl border border-amber-500/40 bg-[#141F32]/92 p-5 text-center sm:p-6">
            <p className="text-sm font-bold text-slate-200">أرسل هذا الرمز لصديقك</p>
            <div
              dir="ltr"
              className="cockpit-num mt-3 select-all text-4xl font-extrabold tracking-[0.35em] text-amber-400 sm:text-5xl"
              aria-label={`رمز الغرفة ${roomCode.split('').join(' ')}`}
            >
              {roomCode}
            </div>
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => copyText(roomCode, 'code')}
                className="flex h-10 items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900/80 px-3.5 text-xs font-bold text-slate-200 hover:border-slate-500"
              >
                {copied === 'code' ? <Check className="h-4 w-4 text-emerald-400" /> : <Copy className="h-4 w-4" />}
                <span>{copied === 'code' ? 'تم النسخ' : 'نسخ الرمز'}</span>
              </button>
              <button
                type="button"
                onClick={() => copyText(buildInviteLink(roomCode), 'link')}
                className="flex h-10 items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900/80 px-3.5 text-xs font-bold text-slate-200 hover:border-slate-500"
              >
                {copied === 'link' ? <Check className="h-4 w-4 text-emerald-400" /> : <Link2 className="h-4 w-4" />}
                <span>{copied === 'link' ? 'تم النسخ' : 'نسخ رابط الدعوة'}</span>
              </button>
              {canShare && (
                <button
                  type="button"
                  onClick={handleShare}
                  className="flex h-10 items-center gap-1.5 rounded-xl bg-amber-500 px-3.5 text-xs font-extrabold text-slate-950 hover:bg-amber-400"
                >
                  <Share2 className="h-4 w-4" />
                  <span>مشاركة</span>
                </button>
              )}
            </div>
            <p className="mt-5 flex items-center justify-center gap-2 text-xs text-slate-400">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              <span>في انتظار انضمام صديقك…</span>
            </p>
          </section>
        )}

        {/* ── Connected: players, Host choices, ready ── */}
        {phase === 'connected' && session && (
          <>
            <section className="mt-6 grid grid-cols-2 gap-3">
              {[
                { name: session.myName, me: true, host: isHost, ready: myReady },
                { name: peerName || session.getPeerName(), me: false, host: !isHost, ready: peerReady },
              ].map((p) => (
                <div
                  key={p.me ? 'me' : 'peer'}
                  className={`rounded-2xl border p-4 ${
                    p.ready ? 'border-emerald-500/60 bg-emerald-950/30' : 'border-slate-700/80 bg-[#141F32]/92'
                  }`}
                >
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-400">
                    {p.host && <Crown className="h-3.5 w-3.5 text-amber-400" />}
                    <span>{p.host ? 'المضيف' : 'الضيف'}</span>
                    {p.me && <span className="text-slate-500">(أنت)</span>}
                  </div>
                  <div className="mt-1 truncate text-base font-extrabold text-white">{p.name}</div>
                  <div
                    className={`mt-2 flex items-center gap-1 text-xs font-bold ${
                      p.ready ? 'text-emerald-300' : 'text-slate-400'
                    }`}
                  >
                    {p.ready ? <CheckCircle2 className="h-3.5 w-3.5" /> : <Circle className="h-3.5 w-3.5" />}
                    <span>{p.ready ? 'جاهز' : 'غير جاهز'}</span>
                  </div>
                </div>
              ))}
            </section>

            <section className="mt-4 rounded-2xl border border-slate-700/80 bg-[#141F32]/92 p-5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-extrabold text-white">المرحلة</h2>
                {!isHost && <span className="text-[11px] text-slate-400">يختارها المضيف</span>}
              </div>
              {isHost ? (
                <select
                  value={stageId}
                  onChange={(e) => setStageId(Number(e.target.value))}
                  className="mt-2 w-full rounded-xl border border-slate-700 bg-[#0B1320] px-3 py-2.5 text-sm text-white focus:border-amber-500 focus:outline-none"
                >
                  {REGIONS.map((region) => {
                    const stages = unlockedStages.filter(
                      (m) => m.id >= region.firstStageId && m.id <= region.lastStageId
                    );
                    if (stages.length === 0) return null;
                    return (
                      <optgroup key={region.id} label={`منطقة ${region.title}`}>
                        {stages.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.id}. {m.title} — {DIFFICULTY_LABELS[m.difficulty]}
                          </option>
                        ))}
                      </optgroup>
                    );
                  })}
                </select>
              ) : null}
              <div className="mt-2 rounded-xl border border-slate-800 bg-[#0B1320] p-3">
                <div className="text-sm font-bold text-white">
                  {selectedMission.id}. {selectedMission.title}
                </div>
                <div className="mt-0.5 text-xs text-slate-400">
                  {DIFFICULTY_LABELS[selectedMission.difficulty]} · {selectedMission.subtitle}
                </div>
              </div>

              <div className="mt-4 flex items-center justify-between gap-2">
                <h2 className="text-sm font-extrabold text-white">نمط اللعب</h2>
                {!isHost && <span className="text-[11px] text-slate-400">يختاره المضيف</span>}
              </div>
              <div className="mt-2 grid gap-2 sm:grid-cols-2">
                {(['team', 'race'] as const).map((m) => {
                  const selected = mode === m;
                  const Icon = m === 'team' ? Handshake : Trophy;
                  return (
                    <button
                      key={m}
                      type="button"
                      disabled={!isHost}
                      aria-pressed={selected}
                      onClick={() => setMode(m)}
                      className={`rounded-xl border p-3.5 text-right transition-colors disabled:cursor-default ${
                        selected
                          ? 'border-amber-500 bg-amber-500/15'
                          : 'border-slate-700 bg-[#0B1320] enabled:hover:border-slate-500'
                      } ${!isHost && !selected ? 'opacity-50' : ''}`}
                    >
                      <div className="flex items-center gap-2 text-sm font-extrabold text-white">
                        <Icon className={`h-4 w-4 ${selected ? 'text-amber-400' : 'text-slate-400'}`} />
                        <span>{MODE_INFO[m].title}</span>
                      </div>
                      <p className="mt-1 text-xs leading-relaxed text-slate-300">{MODE_INFO[m].rule}</p>
                    </button>
                  );
                })}
              </div>
            </section>

            <section className="mt-4 flex flex-col gap-2.5 sm:flex-row">
              <button
                type="button"
                onClick={handleToggleReady}
                className={`flex h-12 flex-1 items-center justify-center gap-2 rounded-xl border text-sm font-extrabold transition-colors ${
                  myReady
                    ? 'border-emerald-500 bg-emerald-500 text-slate-950 hover:bg-emerald-400'
                    : 'border-emerald-500/60 bg-emerald-950/50 text-emerald-200 hover:bg-emerald-900/60'
                }`}
              >
                {myReady ? <CheckCircle2 className="h-4 w-4" /> : <Circle className="h-4 w-4" />}
                <span>{myReady ? 'جاهز ✓' : 'أنا جاهز'}</span>
              </button>
              {isHost ? (
                <button
                  type="button"
                  onClick={handleStart}
                  disabled={!myReady || !peerReady}
                  className="flex h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-amber-500 text-sm font-extrabold text-slate-950 transition-colors hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <PlaneTakeoff className="h-4 w-4" />
                  <span>ابدأ</span>
                </button>
              ) : (
                <div className="flex h-12 flex-1 items-center justify-center gap-2 rounded-xl border border-slate-700 bg-[#141F32]/90 text-xs font-bold text-slate-300">
                  {myReady && <Loader2 className="h-4 w-4 animate-spin" />}
                  <span>{myReady ? 'في انتظار أن يبدأ المضيف…' : 'اضغط «أنا جاهز» عندما تستعد'}</span>
                </div>
              )}
            </section>
            {isHost && (!myReady || !peerReady) && (
              <p className="mt-2 text-center text-xs text-slate-400">
                يمكنك البدء عندما يكون اللاعبان جاهزين.
              </p>
            )}
            <p className="mt-4 text-center text-[11px] text-slate-500">
              رمز الغرفة: <span className="cockpit-num text-slate-300" dir="ltr">{roomCode}</span> · اللعب الجماعي لا يغيّر تقدمك في المراحل
            </p>
          </>
        )}

        {/* ── Disconnected ── */}
        {phase === 'disconnected' && (
          <section className="mt-6 rounded-2xl border border-red-500/40 bg-[#141F32]/92 p-6 text-center">
            <WifiOff className="mx-auto h-9 w-9 text-red-400" />
            <h2 className="mt-3 text-lg font-extrabold text-white">
              {roomFull ? 'الغرفة ممتلئة' : 'انقطع الاتصال بصديقك'}
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed text-slate-300">
              {roomFull
                ? 'هذه الغرفة فيها لاعبان بالفعل. اطلب من صديقك رمز غرفة جديدة أو أنشئ غرفتك الخاصة.'
                : `غادر ${peerName || 'اللاعب الآخر'} الغرفة أو انقطع اتصاله بالإنترنت. يمكنك إنشاء غرفة جديدة ودعوته مرة أخرى.`}
            </p>
            <button
              type="button"
              onClick={handleBack}
              className="mx-auto mt-5 flex h-11 items-center gap-2 rounded-xl bg-amber-500 px-5 text-sm font-extrabold text-slate-950 hover:bg-amber-400"
            >
              <ArrowRight className="h-4 w-4" />
              <span>العودة للقائمة</span>
            </button>
          </section>
        )}
      </div>
    </div>
  );
}
