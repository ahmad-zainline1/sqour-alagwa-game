import {
  DoorOpen,
  Home,
  Play,
  Swords,
  Trophy,
  Users,
  Volume2,
  VolumeX,
  WifiOff,
  X,
} from 'lucide-react';
import type { MatchMode, MatchResultKind } from '../net/types';

const MODE_LABELS: Record<MatchMode, string> = {
  team: 'فريق واحد',
  race: 'سباق',
};

function formatMatchTime(sec: number): string {
  const s = Math.max(0, sec);
  const m = Math.floor(s / 60);
  const rest = s - m * 60;
  return `${m}:${rest.toFixed(1).padStart(4, '0')}`;
}

/* ───────────── Countdown ───────────── */

export function CountdownOverlay({ secondsLeft }: { secondsLeft: number }) {
  const go = secondsLeft <= 0;
  const label = go ? 'انطلق!' : String(Math.ceil(secondsLeft));
  return (
    <div className="pointer-events-none fixed inset-x-0 top-1/2 z-30 flex -translate-y-1/2 justify-center">
      <div
        key={label}
        className={`flex min-w-[9rem] items-center justify-center rounded-3xl border px-8 py-4 backdrop-blur-md ${
          go
            ? 'border-emerald-400/70 bg-emerald-950/80 text-emerald-200'
            : 'border-amber-400/70 bg-[#0B1320]/80 text-amber-300'
        }`}
      >
        <span className={`font-extrabold leading-none ${go ? 'text-5xl' : 'cockpit-num text-7xl'}`}>
          {label}
        </span>
      </div>
    </div>
  );
}

/* ───────────── In-match menu (does not pause) ───────────── */

export interface MatchMenuProps {
  open: boolean;
  mode: MatchMode;
  roomCode: string;
  peerName: string;
  muted: boolean;
  onClose: () => void;
  onToggleMute: () => void;
  onBackToLobby: () => void;
  onLeave: () => void;
}

export function MatchMenu({
  open,
  mode,
  roomCode,
  peerName,
  muted,
  onClose,
  onToggleMute,
  onBackToLobby,
  onLeave,
}: MatchMenuProps) {
  if (!open) return null;
  return (
    <aside
      className="fixed left-3 top-[76px] z-40 w-[min(88vw,300px)] rounded-2xl border border-slate-700 bg-[#141F32]/95 p-4 shadow-2xl backdrop-blur-md sm:left-4 sm:top-[90px]"
      aria-label="قائمة المباراة"
    >
      <div className="flex items-center justify-between">
        <h2 className="text-base font-extrabold text-white">قائمة المباراة</h2>
        <button
          type="button"
          onClick={onClose}
          aria-label="إغلاق"
          className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800 hover:text-white"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <p className="mt-2 rounded-lg border border-amber-500/40 bg-amber-950/40 px-3 py-2 text-xs font-semibold text-amber-200">
        اللعبة لا تتوقف في اللعب الجماعي
      </p>

      <dl className="mt-3 grid grid-cols-2 gap-2 text-xs">
        <div className="rounded-lg border border-slate-700/80 bg-[#0B1320] px-3 py-2">
          <dt className="text-slate-400">رمز الغرفة</dt>
          <dd dir="ltr" className="cockpit-num mt-0.5 text-right text-sm font-bold tracking-widest text-white">
            {roomCode}
          </dd>
        </div>
        <div className="rounded-lg border border-slate-700/80 bg-[#0B1320] px-3 py-2">
          <dt className="text-slate-400">نمط اللعب</dt>
          <dd className="mt-0.5 flex items-center gap-1 text-sm font-bold text-white">
            {mode === 'team' ? (
              <Users className="h-3.5 w-3.5 text-emerald-400" />
            ) : (
              <Swords className="h-3.5 w-3.5 text-amber-400" />
            )}
            {MODE_LABELS[mode]}
          </dd>
        </div>
        <div className="col-span-2 rounded-lg border border-slate-700/80 bg-[#0B1320] px-3 py-2">
          <dt className="text-slate-400">اللاعب الآخر</dt>
          <dd className="mt-0.5 truncate text-sm font-bold text-teal-300">{peerName}</dd>
        </div>
      </dl>

      <div className="mt-4 flex flex-col gap-2">
        <button
          type="button"
          onClick={onClose}
          className="flex h-11 items-center justify-center gap-2 rounded-xl bg-amber-500 px-4 text-sm font-extrabold text-slate-950 transition-colors hover:bg-amber-400"
        >
          <Play className="h-4 w-4" />
          <span>متابعة الطيران</span>
        </button>
        <button
          type="button"
          onClick={onToggleMute}
          className="flex h-10 items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-800/80 px-4 text-xs font-bold text-slate-200 hover:bg-slate-700"
        >
          {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          <span>{muted ? 'تشغيل الصوت' : 'كتم الصوت'}</span>
        </button>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={onBackToLobby}
            className="flex h-10 items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800/80 px-3 text-xs font-bold text-slate-200 hover:bg-slate-700"
          >
            <DoorOpen className="h-4 w-4" />
            <span>العودة إلى الغرفة</span>
          </button>
          <button
            type="button"
            onClick={onLeave}
            className="flex h-10 items-center justify-center gap-1.5 rounded-xl border border-red-500/50 bg-red-950/40 px-3 text-xs font-bold text-red-200 hover:bg-red-900/50"
          >
            <Home className="h-4 w-4" />
            <span>مغادرة المباراة</span>
          </button>
        </div>
      </div>
    </aside>
  );
}

/* ───────────── Match result ───────────── */

export interface MatchResultModalProps {
  result: MatchResultKind;
  mode: MatchMode;
  myName: string;
  peerName: string;
  myTime: number | null;
  peerTime: number | null;
  reason: string | null;
  peerConnected: boolean;
  onBackToLobby: () => void;
  onLeave: () => void;
}

export function MatchResultModal({
  result,
  mode,
  myName,
  peerName,
  myTime,
  peerTime,
  reason,
  peerConnected,
  onBackToLobby,
  onLeave,
}: MatchResultModalProps) {
  const good = result === 'won' || result === 'team-won';
  const title =
    result === 'won'
      ? 'فزت بالسباق!'
      : result === 'lost'
        ? `فاز ${peerName} بالسباق`
        : result === 'team-won'
          ? 'نجح الفريق في المهمة!'
          : result === 'team-lost'
            ? 'انتهت محاولات الفريق'
            : 'انتهى السباق بدون فائز';

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm">
      <div
        className={`w-full max-w-md rounded-2xl border bg-[#141F32] p-6 shadow-2xl ${
          good ? 'border-emerald-500/50' : 'border-slate-600'
        }`}
      >
        <div className="flex items-center gap-3">
          <div
            className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl ${
              good ? 'bg-emerald-500/15 text-emerald-400' : 'bg-slate-700/40 text-slate-300'
            }`}
          >
            {good ? (
              <Trophy className="h-6 w-6" />
            ) : mode === 'team' ? (
              <Users className="h-6 w-6" />
            ) : (
              <Swords className="h-6 w-6" />
            )}
          </div>
          <div>
            <h2 className="text-xl font-extrabold text-white">{title}</h2>
            <p className="text-xs font-semibold text-slate-400">{MODE_LABELS[mode]}</p>
          </div>
        </div>

        {(myTime != null || peerTime != null) && (
          <div className="mt-5 grid grid-cols-2 gap-3 rounded-xl border border-slate-700/80 bg-[#0B1320] p-4 text-sm">
            <div>
              <div className="truncate text-xs text-sky-300">{myName} (أنت)</div>
              <div className="cockpit-num mt-0.5 text-lg font-bold text-white">
                {myTime != null ? formatMatchTime(myTime) : '—'}
              </div>
            </div>
            <div>
              <div className="truncate text-xs text-teal-300">{peerName}</div>
              <div className="cockpit-num mt-0.5 text-lg font-bold text-white">
                {peerTime != null ? formatMatchTime(peerTime) : '—'}
              </div>
            </div>
          </div>
        )}

        {reason && (
          <p className="mt-4 rounded-xl border border-slate-700 bg-[#0B1320] p-3.5 text-sm leading-relaxed text-slate-300">
            {reason}
          </p>
        )}

        <p className="mt-3 text-center text-xs text-slate-500">
          نتائج اللعب الجماعي لا تؤثر على تقدّمك في المراحل الفردية.
        </p>

        <div className="mt-5 flex flex-col gap-2.5">
          <button
            type="button"
            onClick={onBackToLobby}
            disabled={!peerConnected}
            className="flex h-12 items-center justify-center gap-2 rounded-xl bg-amber-500 px-5 text-sm font-extrabold text-slate-950 transition-colors hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <DoorOpen className="h-4 w-4" />
            <span>العودة إلى الغرفة</span>
          </button>
          {!peerConnected && (
            <p className="flex items-center justify-center gap-1.5 text-xs font-semibold text-red-300">
              <WifiOff className="h-3.5 w-3.5" />
              <span>انقطع اتصال {peerName} — لا يمكن العودة إلى الغرفة</span>
            </p>
          )}
          <button
            type="button"
            onClick={onLeave}
            className="flex h-11 items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-800/80 px-5 text-xs font-bold text-slate-200 hover:bg-slate-700"
          >
            <Home className="h-4 w-4" />
            <span>القائمة الرئيسية</span>
          </button>
        </div>
      </div>
    </div>
  );
}

/* ───────────── Peer toast ───────────── */

export function PeerToast({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 top-3 z-50 flex justify-center px-4">
      <div className="rounded-xl border border-teal-500/60 bg-[#0B1320]/92 px-4 py-2 text-xs font-bold text-teal-100 shadow-lg backdrop-blur-md">
        {message}
      </div>
    </div>
  );
}
