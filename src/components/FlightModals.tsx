import {
  AlertTriangle,
  BookmarkCheck,
  ChevronLeft,
  Home,
  Play,
  RotateCcw,
  Star,
  Trophy,
} from 'lucide-react';
import {
  GameScreen,
  LandingReport,
  MissionConfig,
  SavedCheckpoint,
} from '../types/game';

interface FlightModalsProps {
  screen: GameScreen;
  mission: MissionConfig;
  attemptsLeft: number;
  crashReason: string | null;
  victoryReport: LandingReport | null;
  hasNextMission: boolean;
  checkpointForThisMission: SavedCheckpoint | null;
  onResume: () => void;
  onSaveStage: () => void;
  onRetryAttempt: () => void;
  onRestartMissionFresh: () => void;
  onRestoreCheckpoint: () => void;
  onNextMission: () => void;
  onBackToMenu: () => void;
}

export function FlightModals({
  screen,
  mission,
  attemptsLeft,
  crashReason,
  victoryReport,
  hasNextMission,
  checkpointForThisMission,
  onResume,
  onSaveStage,
  onRetryAttempt,
  onRestartMissionFresh,
  onRestoreCheckpoint,
  onNextMission,
  onBackToMenu,
}: FlightModalsProps) {
  if (screen === 'PLAYING' || screen === 'MENU') return null;

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm">
      {/* PAUSE MODAL */}
      {screen === 'PAUSED' && (
        <div className="w-full max-w-md rounded-2xl border border-slate-700 bg-[#141F32] p-6 shadow-2xl">
          <h2 className="text-xl font-extrabold text-white">إيقاف مؤقت للرحلة</h2>
          <p className="mt-1 text-sm text-slate-300">
            المرحلة {mission.id}: {mission.title}
          </p>

          <div className="mt-4 rounded-xl border border-slate-700/80 bg-[#0B1320] p-3.5 text-xs leading-relaxed text-slate-300">
            <div className="font-bold text-slate-100">اختصارات لوحة المفاتيح (للكمبيوتر):</div>
            <div className="mt-1.5 grid grid-cols-2 gap-x-3 gap-y-1">
              <span>صعود / نزول: ▲ ▼ أو W / S</span>
              <span>تسريع / إبطاء: E / Q أو + / -</span>
              <span>عكس الاتجاه: ◄ ► أو A / D</span>
              <span>عجلات الهبوط: G</span>
              <span>مكابح المدرج: B</span>
              <span>إلقاء الحمولة: Space</span>
            </div>
          </div>

          <div className="mt-5 flex flex-col gap-2.5">
            <button
              type="button"
              onClick={onResume}
              className="flex h-12 items-center justify-center gap-2 rounded-xl bg-amber-500 px-5 text-sm font-extrabold text-slate-950 transition-colors hover:bg-amber-400"
            >
              <Play className="h-4 w-4" />
              <span>متابعة الطيران</span>
            </button>

            <button
              type="button"
              onClick={onSaveStage}
              className="flex h-11 items-center justify-center gap-2 rounded-xl border border-emerald-500/50 bg-emerald-950/50 px-5 text-sm font-bold text-emerald-200 transition-colors hover:bg-emerald-900/60"
            >
              <BookmarkCheck className="h-4 w-4" />
              <span>حفظ المرحلة والموقع الحالي</span>
            </button>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={onRestartMissionFresh}
                className="flex h-11 items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800/80 px-4 text-xs font-bold text-slate-200 hover:bg-slate-700"
              >
                <RotateCcw className="h-4 w-4" />
                <span>إعادة من البداية</span>
              </button>
              <button
                type="button"
                onClick={onBackToMenu}
                className="flex h-11 items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800/80 px-4 text-xs font-bold text-slate-200 hover:bg-slate-700"
              >
                <Home className="h-4 w-4" />
                <span>قائمة المراحل</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* CRASHED (ATTEMPTS STILL AVAILABLE) */}
      {screen === 'CRASHED' && (
        <div className="w-full max-w-md rounded-2xl border border-red-500/40 bg-[#141F32] p-6 shadow-2xl">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-red-500/15 text-red-400">
              <AlertTriangle className="h-6 w-6" />
            </div>
            <div>
              <h2 className="text-xl font-extrabold text-white">تعذّر إكمال المحاولة</h2>
              <p className="text-xs text-slate-400">
                المحاولات المتبقية:{' '}
                <strong className="cockpit-num text-amber-400">
                  {attemptsLeft} / {mission.maxAttempts}
                </strong>
              </p>
            </div>
          </div>

          <p className="mt-4 rounded-xl border border-red-500/30 bg-red-950/30 p-3.5 text-sm font-semibold leading-relaxed text-red-200">
            {crashReason ?? 'حدث خلل أثناء التحليق أو الهبوط.'}
          </p>

          <div className="mt-5 flex flex-col gap-2.5">
            <button
              type="button"
              onClick={onRetryAttempt}
              className="flex h-12 items-center justify-center gap-2 rounded-xl bg-amber-500 px-5 text-sm font-extrabold text-slate-950 transition-colors hover:bg-amber-400"
            >
              <RotateCcw className="h-4 w-4" />
              <span>محاولة جديدة من المدرج</span>
            </button>

            {checkpointForThisMission && (
              <button
                type="button"
                onClick={onRestoreCheckpoint}
                className="flex h-11 items-center justify-center gap-2 rounded-xl border border-emerald-500/50 bg-emerald-950/50 px-5 text-sm font-bold text-emerald-200 transition-colors hover:bg-emerald-900/60"
              >
                <BookmarkCheck className="h-4 w-4" />
                <span>العودة لآخر نقطة محفوظة</span>
              </button>
            )}

            <button
              type="button"
              onClick={onBackToMenu}
              className="flex h-11 items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-800/80 px-5 text-xs font-bold text-slate-200 hover:bg-slate-700"
            >
              <Home className="h-4 w-4" />
              <span>العودة لقائمة المراحل</span>
            </button>
          </div>
        </div>
      )}

      {/* OUT OF ATTEMPTS */}
      {screen === 'OUT_OF_ATTEMPTS' && (
        <div className="w-full max-w-md rounded-2xl border border-red-500/40 bg-[#141F32] p-6 shadow-2xl">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-red-500/15 text-red-400">
              <AlertTriangle className="h-6 w-6" />
            </div>
            <div>
              <h2 className="text-xl font-extrabold text-white">انتهت جميع المحاولات</h2>
              <p className="text-xs text-slate-400">
                المرحلة {mission.id}: {mission.title}
              </p>
            </div>
          </div>

          <p className="mt-4 rounded-xl border border-slate-700 bg-[#0B1320] p-3.5 text-sm leading-relaxed text-slate-300">
            {crashReason ?? 'استنفدت جميع المحاولات المخصصة لهذه المرحلة. يمكنك إعادة المرحلة بكامل محاولاتها.'}
          </p>

          <div className="mt-5 flex flex-col gap-2.5">
            <button
              type="button"
              onClick={onRestartMissionFresh}
              className="flex h-12 items-center justify-center gap-2 rounded-xl bg-amber-500 px-5 text-sm font-extrabold text-slate-950 transition-colors hover:bg-amber-400"
            >
              <RotateCcw className="h-4 w-4" />
              <span>إعادة المرحلة ({mission.maxAttempts} محاولات جديدة)</span>
            </button>
            <button
              type="button"
              onClick={onBackToMenu}
              className="flex h-11 items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-800/80 px-5 text-xs font-bold text-slate-200 hover:bg-slate-700"
            >
              <Home className="h-4 w-4" />
              <span>قائمة المراحل</span>
            </button>
          </div>
        </div>
      )}

      {/* VICTORY MODAL */}
      {screen === 'VICTORY' && victoryReport && (
        <div className="w-full max-w-md rounded-2xl border border-emerald-500/50 bg-[#141F32] p-6 shadow-2xl">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400">
                <Trophy className="h-6 w-6" />
              </div>
              <div>
                <h2 className="text-xl font-extrabold text-white">
                  نجاح المهمة والهبوط!
                </h2>
                <p className="text-xs font-semibold text-emerald-400">
                  {victoryReport.ratingLabel}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1" aria-label={`التقييم ${victoryReport.stars} من 3 نجوم`}>
              {[1, 2, 3].map((s) => (
                <Star
                  key={s}
                  className={`h-6 w-6 ${
                    s <= victoryReport.stars
                      ? 'fill-amber-400 text-amber-400'
                      : 'text-slate-600'
                  }`}
                />
              ))}
            </div>
          </div>

          <div className="mt-5 grid grid-cols-2 gap-3 rounded-xl border border-slate-700/80 bg-[#0B1320] p-4 text-sm">
            <div>
              <div className="text-xs text-slate-400">النقاط النهائية</div>
              <div className="cockpit-num mt-0.5 text-lg font-bold text-amber-400">
                {victoryReport.score.toLocaleString('en-US')}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-400">سرعة ملامسة المدرج</div>
              <div className="cockpit-num mt-0.5 text-lg font-bold text-white">
                {victoryReport.touchdownSpeed}{' '}
                <span className="font-sans text-xs text-slate-400">كم/س</span>
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-400">الوقود المتبقي</div>
              <div className="cockpit-num mt-0.5 text-base font-bold text-emerald-300">
                {victoryReport.fuelRemaining}%
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-400">زمن الرحلة</div>
              <div className="cockpit-num mt-0.5 text-base font-bold text-slate-100">
                {victoryReport.elapsedTime}{' '}
                <span className="font-sans text-xs text-slate-400">ثانية</span>
              </div>
            </div>
            {victoryReport.survivorsRescued !== undefined && (
              <>
                <div>
                  <div className="text-xs text-slate-400">الناجون الذين تم إنقاذهم</div>
                  <div className="cockpit-num mt-0.5 text-base font-bold text-orange-300">
                    {victoryReport.survivorsRescued}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-400">مكافأة الإنقاذ</div>
                  <div className="cockpit-num mt-0.5 text-base font-bold text-amber-300">
                    +{(victoryReport.rescueBonus ?? 0).toLocaleString('en-US')}
                  </div>
                </div>
              </>
            )}
            {(victoryReport.lightningHits ?? 0) > 0 && (
              <div>
                <div className="text-xs text-slate-400">الصواعق</div>
                <div className="cockpit-num mt-0.5 text-base font-bold text-yellow-300">
                  ⚡ {victoryReport.lightningHits}
                </div>
              </div>
            )}
          </div>

          <p className="mt-3 text-center text-xs text-slate-400">
            {hasNextMission
              ? 'تم حفظ تقدمك وفتح المرحلة التالية تلقائياً في المتصفح.'
              : 'أنهيت آخر مراحل هذه المنطقة! عُد إلى الخريطة لترى ما فُتح.'}
          </p>

          <div className="mt-5 flex flex-col gap-2.5">
            {hasNextMission && (
              <button
                type="button"
                onClick={onNextMission}
                className="flex h-12 items-center justify-center gap-2 rounded-xl bg-amber-500 px-5 text-sm font-extrabold text-slate-950 transition-colors hover:bg-amber-400"
              >
                <span>الانتقال للمرحلة التالية</span>
                <ChevronLeft className="h-4 w-4" />
              </button>
            )}
            {!hasNextMission && (
              <button
                type="button"
                onClick={onNextMission}
                className="flex h-12 items-center justify-center gap-2 rounded-xl bg-amber-500 px-5 text-sm font-extrabold text-slate-950 transition-colors hover:bg-amber-400"
              >
                <span>العودة إلى خريطة العالم</span>
                <ChevronLeft className="h-4 w-4" />
              </button>
            )}

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={onRestartMissionFresh}
                className="flex h-11 items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800/80 px-4 text-xs font-bold text-slate-200 hover:bg-slate-700"
              >
                <RotateCcw className="h-4 w-4" />
                <span>إعادة المرحلة</span>
              </button>
              <button
                type="button"
                onClick={onBackToMenu}
                className="flex h-11 items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800/80 px-4 text-xs font-bold text-slate-200 hover:bg-slate-700"
              >
                <Home className="h-4 w-4" />
                <span>خريطة العالم</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
