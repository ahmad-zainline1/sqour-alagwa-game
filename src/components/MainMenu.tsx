import { useState } from 'react';
import {
  BookmarkCheck,
  Check,
  CloudLightning,
  Copy,
  Download,
  Lock,
  PlaneTakeoff,
  RotateCcw,
  Star,
  Timer,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { CHAPTERS } from '../data/chapters';
import { DIFFICULTY_LABELS, getMissionById, MISSIONS } from '../data/missions';
import { Difficulty, MissionConfig, PlayerSaveData } from '../types/game';
import { exportSaveCode, importSaveCode } from '../utils/storage';
import hangarBackdropUrl from '../assets/images/hangar_sky_backdrop_1796131643419.jpg';

const BACKDROP_URL = hangarBackdropUrl;

const DIFFICULTY_COLORS: Record<Difficulty, string> = {
  easy: 'text-emerald-400',
  medium: 'text-amber-400',
  hard: 'text-red-400',
  expert: 'text-fuchsia-400',
};

function getSurvivorCount(mission: MissionConfig): number {
  return mission.objectives
    .filter((o) => o.type === 'rescue' || o.type === 'raft')
    .reduce((sum, o) => sum + (o.survivors ?? 0), 0);
}

function hasWeather(mission: MissionConfig): boolean {
  return (mission.stormCells?.length ?? 0) > 0 || (mission.rain ?? 0) > 0;
}

interface MainMenuProps {
  saveData: PlayerSaveData;
  onStartMission: (missionId: number) => void;
  onResumeCheckpoint: () => void;
  onClearCheckpoint: () => void;
  onImportSave: (data: PlayerSaveData) => void;
  onResetAll: () => void;
  onOpenMultiplayer: () => void;
  coins?: number;
  onOpenHangar?: () => void;
}

export function MainMenu({
  saveData,
  onStartMission,
  onResumeCheckpoint,
  onClearCheckpoint,
  onImportSave,
  onResetAll,
  onOpenMultiplayer,
  coins,
  onOpenHangar,
}: MainMenuProps) {
  const [filter, setFilter] = useState<'all' | Difficulty>('all');
  const [saveModalOpen, setSaveModalOpen] = useState(false);
  const [importText, setImportText] = useState('');
  const [saveFeedback, setSaveFeedback] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);

  const chapterGroups = CHAPTERS.map((chapter) => {
    const stages = MISSIONS.filter(
      (m) => m.id >= chapter.firstStageId && m.id <= chapter.lastStageId
    );
    return {
      chapter,
      stages,
      visible: filter === 'all' ? stages : stages.filter((m) => m.difficulty === filter),
      completed: stages.filter((m) => saveData.records[m.id]?.completed).length,
    };
  }).filter((g) => g.visible.length > 0);

  const completedCount = Object.values(saveData.records).filter(
    (r) => r.completed
  ).length;
  const totalStars = Object.values(saveData.records).reduce(
    (sum, r) => sum + (r.bestStars ?? 0),
    0
  );

  const savedMission = saveData.checkpoint
    ? getMissionById(saveData.checkpoint.missionId)
    : null;

  const handleCopySaveCode = async () => {
    const code = exportSaveCode(saveData);
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setSaveFeedback('تم نسخ رمز الحفظ بنجاح — يمكنك لصقه على أي جهاز آخر.');
      setTimeout(() => setCopied(false), 2200);
    } catch {
      setSaveFeedback('انسخ الرمز يدوياً من الحقل أدناه.');
    }
  };

  const handleImportSubmit = () => {
    const imported = importSaveCode(importText);
    if (!imported) {
      setSaveFeedback('رمز الحفظ غير صالح. تأكد من نسخه بالكامل.');
      return;
    }
    onImportSave(imported);
    setImportText('');
    setSaveFeedback('تمت استعادة المراحل والتقدم المحفوظ بنجاح!');
  };

  const handleConfirmReset = () => {
    onResetAll();
    setConfirmReset(false);
    setSaveModalOpen(false);
  };

  return (
    <div className="relative min-h-dvh w-full overflow-x-hidden bg-[#0B1320] text-slate-100">
      {/* Full-width Atmospheric Aviation Backdrop with Measured Dark Scrim */}
      <div className="pointer-events-none fixed inset-0 z-0">
        <img
          src={BACKDROP_URL}
          alt=""
          referrerPolicy="no-referrer"
          className="h-full w-full object-cover object-center opacity-35"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-[#0B1320]/80 via-[#0B1320]/85 to-[#0B1320]" />
      </div>

      {/* Main Content Shell */}
      <div className="relative z-10 mx-auto flex min-h-dvh max-w-6xl flex-col px-4 pb-12 sm:px-6 lg:px-8">
        {/* Clean 3-Zone Top Bar */}
        <header className="flex items-center justify-between gap-6 border-b border-slate-800/90 py-4">
          <a
            href="#missions"
            className="text-xl font-extrabold tracking-tight text-white whitespace-nowrap shrink-0"
          >
            صقور الأجواء
          </a>

          <nav className="hidden items-center gap-6 text-sm font-semibold text-slate-300 md:flex">
            <a
              href="#missions"
              className="transition-colors hover:text-white whitespace-nowrap shrink-0"
            >
              المراحل
            </a>
            <a
              href="#controls-guide"
              className="transition-colors hover:text-white whitespace-nowrap shrink-0"
            >
              أسلوب التحكم
            </a>
            <button
              type="button"
              onClick={() => {
                setSaveFeedback(null);
                setConfirmReset(false);
                setSaveModalOpen(true);
              }}
              className="transition-colors hover:text-white whitespace-nowrap shrink-0"
            >
              حفظ ونقل التقدم
            </button>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
          {onOpenHangar && (
            <button
              type="button"
              onClick={onOpenHangar}
              aria-label={`الحظيرة: ${coins ?? 0} عملة`}
              className="flex items-center gap-2 rounded-xl border border-yellow-400/60 bg-yellow-400/10 px-3 py-2.5 text-xs font-extrabold text-yellow-200 transition-colors hover:bg-yellow-400/20 sm:px-4 sm:text-sm whitespace-nowrap shrink-0"
            >
              <span aria-hidden="true">🪙</span>
              <span className="cockpit-num">{coins ?? 0}</span>
              <span className="hidden sm:inline">· الحظيرة</span>
            </button>
          )}
          <button
            type="button"
            onClick={onOpenMultiplayer}
            aria-label="العب مع صديق"
            className="flex items-center gap-2 rounded-xl border border-amber-500/60 bg-amber-500/10 px-3 py-2.5 text-xs font-extrabold text-amber-200 transition-colors hover:bg-amber-500/20 sm:px-4 sm:text-sm whitespace-nowrap shrink-0"
          >
            <Users className="h-4 w-4" />
            <span className="hidden sm:inline">العب مع صديق</span>
          </button>
          <button
            type="button"
            onClick={() =>
              saveData.checkpoint
                ? onResumeCheckpoint()
                : onStartMission(saveData.unlockedMissionId)
            }
            className="flex items-center gap-2 rounded-xl bg-amber-500 px-4 py-2.5 text-xs font-extrabold text-slate-950 transition-colors hover:bg-amber-400 sm:text-sm whitespace-nowrap shrink-0"
          >
            <PlaneTakeoff className="h-4 w-4" />
            <span>
              {saveData.checkpoint ? 'متابعة المرحلة المحفوظة' : 'ابدأ الرحلة'}
            </span>
          </button>
          </div>
        </header>

        {/* Hero Section */}
        <section className="grid items-end gap-6 py-8 lg:grid-cols-12 lg:py-10">
          <div className="lg:col-span-8">
            <h1 className="max-w-2xl text-3xl font-extrabold leading-tight text-white [text-wrap:balance] sm:text-4xl lg:text-5xl">
              قُد طائرتك، نفّذ المهام الجوية، واهبط بسلام على المدرج
            </h1>
            <p className="mt-3 max-w-2xl text-sm leading-relaxed text-slate-300 sm:text-base">
              تحكم كامل بالاتجاه والسرعة ومؤشر الحركة المباشر على الكمبيوتر والتابلت.
              تحدَّ الرياح والعواصف وأنقذ الناجين عبر {MISSIONS.length} مرحلة في {CHAPTERS.length} فصول متدرجة الصعوبة مع حفظ تلقائي وفوري لتقدمك.
            </p>
            <div className="mt-4 flex flex-wrap items-center gap-3 text-xs font-semibold text-slate-400 sm:text-sm">
              <span>
                المراحل المكتملة:{' '}
                <strong className="cockpit-num text-white">
                  {completedCount}/{MISSIONS.length}
                </strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                النجوم:{' '}
                <strong className="cockpit-num text-amber-400">
                  {totalStars}/{MISSIONS.length * 3}
                </strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>يعمل باللمس ولوحة المفاتيح</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-start gap-2.5 lg:col-span-4 lg:justify-end">
            <button
              type="button"
              onClick={onOpenMultiplayer}
              className="flex h-11 items-center gap-2 rounded-xl bg-amber-500 px-4 text-xs font-extrabold text-slate-950 transition-colors hover:bg-amber-400 whitespace-nowrap"
            >
              <Users className="h-4 w-4" />
              <span>العب مع صديق — فريق أو سباق</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setSaveFeedback(null);
                setConfirmReset(false);
                setSaveModalOpen(true);
              }}
              className="flex h-11 items-center gap-2 rounded-xl border border-slate-700 bg-[#141F32]/90 px-4 text-xs font-bold text-slate-200 transition-colors hover:border-slate-500 whitespace-nowrap"
            >
              <Download className="h-4 w-4 text-amber-400" />
              <span>إدارة حفظ المراحل</span>
            </button>
          </div>
        </section>

        {/* Saved Mid-Flight Checkpoint Banner */}
        {saveData.checkpoint && savedMission && (
          <section className="mb-7 flex flex-col items-start justify-between gap-4 rounded-2xl border border-emerald-500/45 bg-[#11222C]/90 p-5 sm:flex-row sm:items-center">
            <div className="flex items-start gap-3.5">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400">
                <BookmarkCheck className="h-6 w-6" />
              </div>
              <div>
                <h2 className="text-base font-extrabold text-white">
                  لديك رحلة محفوظة: {savedMission.id}. {savedMission.title}
                </h2>
                <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-300">
                  <span>
                    الأهداف المنجزة:{' '}
                    <strong className="cockpit-num text-emerald-300">
                      {saveData.checkpoint.completedObjectiveIds.length}/
                      {savedMission.objectives.length}
                    </strong>
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    المحاولات المتبقية:{' '}
                    <strong className="cockpit-num text-white">
                      {saveData.checkpoint.attemptsLeft}
                    </strong>
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    الوقود:{' '}
                    <strong className="cockpit-num text-white">
                      {Math.round(saveData.checkpoint.aircraft.fuel)}%
                    </strong>
                  </span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={onResumeCheckpoint}
                className="flex h-11 items-center gap-2 rounded-xl bg-emerald-500 px-5 text-xs font-extrabold text-slate-950 transition-colors hover:bg-emerald-400 sm:text-sm whitespace-nowrap"
              >
                <PlaneTakeoff className="h-4 w-4" />
                <span>استكمال الرحلة</span>
              </button>
              <button
                type="button"
                onClick={onClearCheckpoint}
                aria-label="حذف النقطة المحفوظة"
                className="flex h-11 w-11 items-center justify-center rounded-xl border border-slate-700 bg-slate-900/80 text-slate-400 transition-colors hover:text-red-300"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          </section>
        )}

        {/* Missions Section Header + Interactive Difficulty Filter Tabs */}
        <section id="missions" className="scroll-mt-6">
          <div className="mb-5 flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <h2 className="text-xl font-extrabold text-white">
              خريطة المهام والمراحل
            </h2>

            <div
              role="tablist"
              aria-label="تصفية حسب الصعوبة"
              className="flex items-center gap-1 rounded-xl border border-slate-800 bg-[#141F32] p-1"
            >
              {(
                [
                  ['all', 'الكل'],
                  ['easy', 'سهل'],
                  ['medium', 'متوسط'],
                  ['hard', 'صعب'],
                  ['expert', 'خبير'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={filter === key}
                  onClick={() => setFilter(key)}
                  className={`rounded-lg px-3.5 py-1.5 text-xs font-bold transition-colors whitespace-nowrap ${
                    filter === key
                      ? 'bg-amber-500 text-slate-950'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-9">
            {chapterGroups.map(({ chapter, stages, visible, completed }) => (
              <div key={chapter.id}>
                <div className="mb-4 flex flex-col justify-between gap-1 border-b border-slate-800/80 pb-3 sm:flex-row sm:items-end">
                  <div>
                    <h3 className="text-lg font-extrabold text-white">
                      الفصل {chapter.id}: {chapter.title}
                    </h3>
                    <p className="mt-0.5 text-xs text-slate-400">{chapter.subtitle}</p>
                  </div>
                  <span className="text-xs font-semibold text-slate-400 whitespace-nowrap">
                    المكتملة:{' '}
                    <strong className="cockpit-num text-white">
                      {completed}/{stages.length}
                    </strong>
                  </span>
                </div>

                {/* 3-Column Mission Grid */}
                <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                  {visible.map((mission) => {
                    const unlocked = mission.id <= saveData.unlockedMissionId;
                    const record = saveData.records[mission.id];
                    const diffColor = DIFFICULTY_COLORS[mission.difficulty];
                    const survivors = getSurvivorCount(mission);
                    const weather = hasWeather(mission);

                    return (
                      <article
                        key={mission.id}
                        className={`flex flex-col justify-between rounded-2xl border p-5 transition-colors ${
                          unlocked
                            ? 'border-slate-700/80 bg-[#141F32]/92 hover:border-slate-500'
                            : 'border-slate-800/80 bg-[#101928]/70 opacity-75'
                        }`}
                      >
                        <div>
                          <div className="flex items-center justify-between gap-2 text-xs font-semibold">
                            <div className="flex items-center gap-2 text-slate-400">
                              <span className={diffColor}>
                                {DIFFICULTY_LABELS[mission.difficulty]}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span>{mission.objectives.length} أهداف</span>
                              <span aria-hidden="true">·</span>
                              <span>{mission.maxAttempts} محاولات</span>
                            </div>

                            <div className="flex items-center gap-0.5">
                              {[1, 2, 3].map((s) => (
                                <Star
                                  key={s}
                                  className={`h-3.5 w-3.5 ${
                                    s <= (record?.bestStars ?? 0)
                                      ? 'fill-amber-400 text-amber-400'
                                      : 'text-slate-700'
                                  }`}
                                />
                              ))}
                            </div>
                          </div>

                          <h3 className="mt-2.5 text-lg font-extrabold text-white">
                            {mission.id}. {mission.title}
                          </h3>

                          {(survivors > 0 || mission.rescueDeadline || weather) && (
                            <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
                              {survivors > 0 && (
                                <span className="flex items-center gap-1 rounded-md border border-orange-500/40 bg-orange-500/10 px-2 py-0.5 text-orange-300">
                                  <Users className="h-3 w-3" />
                                  <span>{survivors} ناجين</span>
                                </span>
                              )}
                              {mission.rescueDeadline && (
                                <span className="flex items-center gap-1 rounded-md border border-red-500/40 bg-red-500/10 px-2 py-0.5 text-red-300">
                                  <Timer className="h-3 w-3" />
                                  <span>مهلة</span>
                                </span>
                              )}
                              {weather && (
                                <span className="flex items-center gap-1 rounded-md border border-sky-500/40 bg-sky-500/10 px-2 py-0.5 text-sky-300">
                                  <CloudLightning className="h-3 w-3" />
                                  <span>طقس عاصف</span>
                                </span>
                              )}
                            </div>
                          )}

                          <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
                            {mission.briefing}
                          </p>
                        </div>

                        <div className="mt-5 flex items-center justify-between border-t border-slate-800 pt-4">
                          <div className="text-xs text-slate-400">
                            {record?.completed ? (
                              <span>
                                أفضل نتيجة:{' '}
                                <strong className="cockpit-num text-slate-100">
                                  {record.bestScore.toLocaleString('en-US')}
                                </strong>
                              </span>
                            ) : (
                              <span>
                                حد الهبوط:{' '}
                                <strong className="cockpit-num text-slate-200">
                                  {mission.maxSafeLandingSpeed} كم/س
                                </strong>
                              </span>
                            )}
                          </div>

                          {unlocked ? (
                            <button
                              type="button"
                              onClick={() => onStartMission(mission.id)}
                              className="flex h-10 items-center gap-1.5 rounded-xl bg-amber-500 px-4 text-xs font-extrabold text-slate-950 transition-colors hover:bg-amber-400 whitespace-nowrap shrink-0"
                            >
                              <PlaneTakeoff className="h-3.5 w-3.5" />
                              <span>{record?.completed ? 'إعادة اللعب' : 'ابدأ المرحلة'}</span>
                            </button>
                          ) : (
                            <span className="flex h-10 items-center gap-1.5 text-xs font-bold text-slate-500 whitespace-nowrap">
                              <Lock className="h-3.5 w-3.5" />
                              <span>أكمل المرحلة السابقة</span>
                            </span>
                          )}
                        </div>
                      </article>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Flight Rules & Controls Overview */}
        <section
          id="controls-guide"
          className="mt-10 grid gap-6 border-t border-slate-800/90 pt-8 md:grid-cols-2 lg:grid-cols-4"
        >
          <div>
            <h3 className="text-base font-extrabold text-white">
              01. الإقلاع والتحكم بالسرعة
            </h3>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
              ارفع السرعة عبر زر «تسريع» أو المفتاح <strong className="cockpit-num text-slate-100">E</strong> حتى تتجاوز{' '}
              <strong className="cockpit-num text-amber-400">140 كم/س</strong>، ثم اضغط «صعود» لرفع الطائرة عن المدرج وارفع العجلات لتسريع التحليق وتوفير الوقود.
            </p>
          </div>
          <div>
            <h3 className="text-base font-extrabold text-white">
              02. تنفيذ المهام وعكس المسار
            </h3>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
              اتبع سهم التوجيه الجوي للوصول إلى الحلقات أو نقاط الإنزال وإطفاء الحرائق. إن تجاوزت هدفاً أو مدرجاً، استخدم زر «عكس المسار» أو الأسهم للالتفاف والعودة بسهولة.
            </p>
          </div>
          <div>
            <h3 className="text-base font-extrabold text-white">
              03. شروط الهبوط الناجح
            </h3>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
              بعد إتمام كل الأهداف، أنزل عجلات الهبوط (<strong className="cockpit-num text-slate-100">G</strong>)، خفّض السرعة داخل النطاق الأخضر الآمن، وحافظ على توازن الطائرة حتى تتوقف تماماً فوق المدرج.
            </p>
          </div>
          <div>
            <h3 className="text-base font-extrabold text-white">
              04. الإنقاذ والعواصف
            </h3>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
              اهبط في موقع الإنقاذ وتوقف تماماً حتى يصعد الناجون، وأنزلهم في مهبط المستشفى إن امتلأت الطائرة. ألقِ قوارب النجاة للعالقين في البحر، وابتعد عن العمود الأصفر قبل الصاعقة، وابدأ الكبح مبكراً على المدارج الزلقة تحت المطر أو الجليد.
            </p>
          </div>
        </section>
      </div>

      {/* Save Manager Modal */}
      {saveModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-2xl border border-slate-700 bg-[#141F32] p-6 shadow-2xl">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-extrabold text-white">
                إدارة حفظ المراحل ونقل التقدم
              </h2>
              <button
                type="button"
                onClick={() => setSaveModalOpen(false)}
                aria-label="إغلاق"
                className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <p className="mt-2 text-xs leading-relaxed text-slate-300">
              يُحفظ تقدمك تلقائياً في المتصفح. يمكنك أيضاً نسخ رمز الحفظ أدناه لنقل مراحلك بين الكمبيوتر والتابلت.
            </p>

            {/* Export Save Code */}
            <div className="mt-4">
              <label className="block text-xs font-bold text-slate-200">
                نسخ رمز التقدم الحالي
              </label>
              <div className="mt-1.5 flex gap-2">
                <input
                  type="text"
                  readOnly
                  value={exportSaveCode(saveData)}
                  dir="ltr"
                  className="cockpit-num w-full rounded-xl border border-slate-700 bg-[#0B1320] px-3 py-2 text-xs text-slate-300 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handleCopySaveCode}
                  className="flex h-10 items-center gap-1.5 rounded-xl bg-amber-500 px-4 text-xs font-extrabold text-slate-950 hover:bg-amber-400 whitespace-nowrap shrink-0"
                >
                  {copied ? (
                    <Check className="h-4 w-4" />
                  ) : (
                    <Copy className="h-4 w-4" />
                  )}
                  <span>{copied ? 'تم النسخ' : 'نسخ'}</span>
                </button>
              </div>
            </div>

            {/* Import Save Code */}
            <div className="mt-4">
              <label
                htmlFor="import-code-input"
                className="block text-xs font-bold text-slate-200"
              >
                استعادة رمز حفظ من جهاز آخر
              </label>
              <div className="mt-1.5 flex gap-2">
                <input
                  id="import-code-input"
                  type="text"
                  dir="ltr"
                  value={importText}
                  onChange={(e) => setImportText(e.target.value)}
                  placeholder="ألصق رمز الحفظ هنا..."
                  className="cockpit-num w-full rounded-xl border border-slate-700 bg-[#0B1320] px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-amber-500 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handleImportSubmit}
                  className="flex h-10 items-center rounded-xl border border-emerald-500/60 bg-emerald-950/60 px-4 text-xs font-bold text-emerald-200 hover:bg-emerald-900/70 whitespace-nowrap shrink-0"
                >
                  استعادة
                </button>
              </div>
            </div>

            {saveFeedback && (
              <p className="mt-3 text-xs font-semibold text-amber-300">
                {saveFeedback}
              </p>
            )}

            {/* Reset All Progress */}
            <div className="mt-6 flex items-center justify-between border-t border-slate-800 pt-4">
              {!confirmReset ? (
                <button
                  type="button"
                  onClick={() => setConfirmReset(true)}
                  className="flex items-center gap-1.5 text-xs font-bold text-red-400 hover:text-red-300"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>مسح التقدم والبدء من جديد</span>
                </button>
              ) : (
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-red-300">
                    هل أنت متأكد؟
                  </span>
                  <button
                    type="button"
                    onClick={handleConfirmReset}
                    className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-red-500"
                  >
                    نعم، مسح الكل
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmReset(false)}
                    className="rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-bold text-slate-300 hover:bg-slate-700"
                  >
                    إلغاء
                  </button>
                </div>
              )}

              <button
                type="button"
                onClick={() => setSaveModalOpen(false)}
                className="rounded-xl bg-slate-800 px-4 py-2 text-xs font-bold text-slate-200 hover:bg-slate-700"
              >
                إغلاق
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
