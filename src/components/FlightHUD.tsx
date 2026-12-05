import {
  BookmarkCheck,
  Check,
  Menu,
  Pause,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { MultiplayerHudInfo } from '../net/types';
import { getTerrainHeight } from '../data/missions';
import { RescueHudInfo } from '../game/runtime';
import {
  AircraftState,
  FlightPhase,
  MissionConfig,
  MissionObjective,
} from '../types/game';

interface FlightHUDProps {
  mission: MissionConfig;
  aircraft: AircraftState;
  phase: FlightPhase;
  objectives: MissionObjective[];
  completedCount: number;
  completedIds: Set<string>;
  attemptsLeft: number;
  muted: boolean;
  notice: string | null;
  saveToast: boolean;
  rescue: RescueHudInfo;
  multiplayer?: MultiplayerHudInfo;
  /** Value of Coin Pickups collected this attempt (single-player only). */
  attemptCoins?: number;
  onSaveStage: () => void;
  onToggleMute: () => void;
  onPause: () => void;
}

function getSpeedState(
  aircraft: AircraftState,
  mission: MissionConfig
): { label: string; colorClass: string; stroke: string } {
  if (aircraft.onGround && aircraft.speed < 8) {
    return {
      label: 'توقف على المدرج',
      colorClass: 'text-slate-300',
      stroke: '#94A3B8',
    };
  }
  if (aircraft.onGround && aircraft.speed < 138) {
    return {
      label: 'تسارع للإقلاع',
      colorClass: 'text-amber-400',
      stroke: '#F59E0B',
    };
  }
  if (aircraft.onGround) {
    return {
      label: 'جاهز للإقلاع ▲',
      colorClass: 'text-emerald-400',
      stroke: '#10B981',
    };
  }
  if (aircraft.stallWarning) {
    return {
      label: 'خطر انهيار — زِد السرعة',
      colorClass: 'text-red-400',
      stroke: '#EF4444',
    };
  }
  if (aircraft.speed <= mission.maxSafeLandingSpeed) {
    return {
      label: 'سرعة هبوط آمنة',
      colorClass: 'text-emerald-400',
      stroke: '#10B981',
    };
  }
  if (aircraft.speed <= 330) {
    return {
      label: 'سرعة تحليق',
      colorClass: 'text-sky-300',
      stroke: '#38BDF8',
    };
  }
  return {
    label: 'سرعة قصوى',
    colorClass: 'text-amber-400',
    stroke: '#F59E0B',
  };
}

function formatClock(totalSec: number): string {
  const sec = Math.max(0, Math.ceil(totalSec));
  const m = Math.floor(sec / 60);
  const r = sec % 60;
  return `${m}:${r.toString().padStart(2, '0')}`;
}

function getPhaseLabel(phase: FlightPhase, hasDrop: boolean, hasRescue: boolean): string {
  if (phase === 'TAKEOFF') return 'المرحلة 1: ارفع السرعة ثم ارفع المقدمة للإقلاع';
  if (phase === 'MISSION') {
    if (hasRescue) return 'المرحلة 2: اهبط في مواقع الإنقاذ وتوقف حتى يصعد الناجون';
    return hasDrop
      ? 'المرحلة 2: نفّذ المهام وأسقط الحمولة فوق الأهداف'
      : 'المرحلة 2: اعبر جميع النقاط والأهداف الجوية';
  }
  if (phase === 'APPROACH') {
    return 'المرحلة 3: أنزل العجلات وخفّض السرعة للهبوط على المدرج';
  }
  return 'تم الهبوط بنجاح';
}

export function FlightHUD({
  mission,
  aircraft,
  phase,
  objectives,
  completedCount,
  completedIds,
  attemptsLeft,
  muted,
  notice,
  saveToast,
  rescue,
  multiplayer,
  attemptCoins,
  onSaveStage,
  onToggleMute,
  onPause,
}: FlightHUDProps) {
  const mp = multiplayer;
  const coinItem =
    attemptCoins !== undefined ? (
      <>
        <span aria-hidden="true" className="text-slate-600">
          ·
        </span>
        <span title="عملات هذه المحاولة: تُحفظ عند الفوز">
          <span aria-hidden="true">🪙</span>{' '}
          <strong className="cockpit-num text-yellow-300">{attemptCoins}</strong>
        </span>
      </>
    ) : null;
  // Race hides the attempts counter; Team shows the shared pool
  const attemptsDisplay =
    mp?.mode === 'team' ? mp.sharedAttemptsLeft ?? attemptsLeft : attemptsLeft;
  const showAttempts = mp?.mode !== 'race';
  const showCapacity = rescue.capacity < 99;
  const hasRescueSites = mission.objectives.some((o) => o.type === 'rescue');
  const deadlineUrgent = rescue.deadlineLeft !== null && rescue.deadlineLeft < 30;
  // HUD re-renders ~15 times a second in flight, so a time-based opacity gives a flicker.
  const flickerOpacity = rescue.engineOut ? (Math.floor(Date.now() / 90) % 2 === 0 ? 0.35 : 1) : 1;
  const rescueItems = rescue.hasRescue ? (
    <>
      <span aria-hidden="true" className="text-slate-600">
        ·
      </span>
      {hasRescueSites && (
        <>
          <span>
            الركاب{' '}
            <strong className="cockpit-num text-orange-300">
              {rescue.passengers}
              {showCapacity ? `/${rescue.capacity}` : ''}
            </strong>
          </span>
          <span aria-hidden="true" className="text-slate-600">
            ·
          </span>
        </>
      )}
      <span>
        تم إنقاذ{' '}
        <strong className="cockpit-num text-emerald-300">
          {rescue.delivered}/{rescue.totalSurvivors}
        </strong>
      </span>
    </>
  ) : null;
  const deadlineItem =
    rescue.deadlineLeft !== null ? (
      <>
        <span aria-hidden="true" className="text-slate-600">
          ·
        </span>
        <span className={deadlineUrgent ? 'animate-pulse text-red-400' : ''}>
          المهلة{' '}
          <strong className={`cockpit-num ${deadlineUrgent ? 'text-red-400' : 'text-white'}`}>
            {formatClock(rescue.deadlineLeft)}
          </strong>
        </span>
      </>
    ) : null;
  const speedInt = Math.round(aircraft.speed);
  const altInt = Math.max(0, Math.round(aircraft.y - 28));
  const fuelInt = Math.round(aircraft.fuel);
  const pitchDeg = Math.round((aircraft.pitch * 180) / Math.PI);
  const speedInfo = getSpeedState(aircraft, mission);

  // Speedometer arc math (0 - 400 km/h across 220deg)
  const ratio = Math.min(1, Math.max(0, aircraft.speed / 400));
  const radius = 26;
  const circumference = 2 * Math.PI * radius;
  const arcLen = circumference * 0.68;
  const dashOffset = arcLen * (1 - ratio);

  // Show live landing checklist when all tasks done and within 2200m of destination runway
  const distToRunway = Math.abs(
    aircraft.x - (mission.landingRunway.xStart + mission.landingRunway.xEnd) * 0.5
  );
  const showApproachHelper =
    phase === 'APPROACH' && !aircraft.onGround && distToRunway < 2300;
  const speedSafe = aircraft.speed <= mission.maxSafeLandingSpeed;
  const pitchSafe = pitchDeg >= -15 && pitchDeg <= 22;

  return (
    <>
      {/* Top Cockpit Bar */}
      <div className="pointer-events-none fixed inset-x-0 top-0 z-20 flex items-start justify-between gap-2 p-2.5 sm:p-4">
        {/* Right side in RTL: Primary Airspeed Indicator + Flight Instruments */}
        <div
          className={`pointer-events-auto flex items-center gap-3 rounded-xl border bg-[#0B1320]/88 px-3 py-2 backdrop-blur-md sm:gap-4 sm:px-4 ${
            rescue.engineOut ? 'border-red-500/80' : 'border-slate-700/80'
          }`}
          style={{ opacity: flickerOpacity }}
        >
          {/* Speedometer Arc + Live Numeric Speed */}
          <div className="flex items-center gap-2.5">
            <div className="relative h-14 w-14 shrink-0 sm:h-16 sm:w-16">
              <svg
                viewBox="0 0 64 64"
                className="h-full w-full -rotate-[212deg]"
                aria-hidden="true"
              >
                <circle
                  cx="32"
                  cy="32"
                  r={radius}
                  fill="none"
                  stroke="#1E293B"
                  strokeWidth="5"
                  strokeDasharray={`${arcLen} ${circumference}`}
                  strokeLinecap="round"
                />
                <circle
                  cx="32"
                  cy="32"
                  r={radius}
                  fill="none"
                  stroke={speedInfo.stroke}
                  strokeWidth="5"
                  strokeDasharray={`${arcLen} ${circumference}`}
                  strokeDashoffset={dashOffset}
                  strokeLinecap="round"
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="cockpit-num text-base font-bold leading-none text-white sm:text-lg">
                  {speedInt}
                </span>
                <span className="mt-0.5 text-[10px] font-semibold text-slate-400">
                  كم/س
                </span>
              </div>
            </div>
            <div className="min-w-0">
              <div className="text-[11px] font-medium text-slate-400">
                سرعة الحركة
              </div>
              <div
                className={`whitespace-nowrap text-xs font-bold sm:text-sm ${speedInfo.colorClass}`}
              >
                {speedInfo.label}
              </div>
              <div className="mt-0.5 flex items-center gap-2 text-[11px] text-slate-300">
                <span>
                  الميل{' '}
                  <strong className="cockpit-num text-white">
                    {pitchDeg > 0 ? `+${pitchDeg}°` : `${pitchDeg}°`}
                  </strong>
                </span>
                <span aria-hidden="true" className="text-slate-600">
                  ·
                </span>
                <span>
                  الاتجاه{' '}
                  <strong className="text-white">
                    {aircraft.facing === 1 ? 'شرق ►' : '◄ غرب'}
                  </strong>
                </span>
              </div>
            </div>
          </div>

          <div className="hidden h-10 w-px bg-slate-700/80 sm:block" />

          {/* Secondary Telemetry: Altitude, Fuel, Gear */}
          <div className="hidden items-center gap-4 text-xs sm:flex">
            <div>
              <div className="text-[11px] text-slate-400">الارتفاع</div>
              <div className="cockpit-num text-sm font-bold text-white">
                {altInt} <span className="font-sans text-[11px] text-slate-400">م</span>
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-400">الوقود</div>
              <div
                className={`cockpit-num text-sm font-bold ${
                  fuelInt < 20 ? 'text-red-400' : 'text-white'
                }`}
              >
                {fuelInt}%
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-400">العجلات</div>
              <div
                className={`text-xs font-bold ${
                  aircraft.gearDown ? 'text-emerald-400' : 'text-slate-300'
                }`}
              >
                {aircraft.gearDown ? 'منزلة' : 'مرفوعة'}
              </div>
            </div>
          </div>
        </div>

        {/* Center Mission Objective Strip (desktop & tablet) */}
        <div className="hidden flex-col items-center rounded-xl border border-slate-700/80 bg-[#0B1320]/85 px-4 py-2 text-center backdrop-blur-md lg:flex">
          <div className="flex items-center gap-2.5 text-xs text-slate-300">
            <span className="font-bold text-white">
              {mission.id}. {mission.title}
            </span>
            <span aria-hidden="true" className="text-slate-600">
              ·
            </span>
            <span>
              الأهداف{' '}
              <strong className="cockpit-num text-amber-400">
                {completedCount}/{objectives.length}
              </strong>
            </span>
            {showAttempts && (
              <>
                <span aria-hidden="true" className="text-slate-600">
                  ·
                </span>
                <span>
                  {mp ? 'محاولات الفريق' : 'المحاولات'}{' '}
                  <strong className="cockpit-num text-white">
                    {attemptsDisplay}/{mission.maxAttempts}
                  </strong>
                </span>
              </>
            )}
            {rescueItems}
            {deadlineItem}
            {coinItem}
          </div>
          <div className="mt-1 text-xs font-medium text-slate-300">
            {getPhaseLabel(phase, mission.hasDropAction, hasRescueSites)}
          </div>
        </div>

        {/* Left side in RTL: Actions (Save Stage, Mute, Pause) */}
        <div className="pointer-events-auto flex items-center gap-1.5 sm:gap-2">
          {!mp && (
            <button
              type="button"
              onClick={onSaveStage}
              className="flex h-11 items-center gap-1.5 rounded-xl border border-slate-700/80 bg-[#0B1320]/88 px-3 text-xs font-bold text-slate-100 backdrop-blur-md transition-colors hover:border-amber-500/70 hover:text-amber-300 focus-visible:outline-2 focus-visible:outline-amber-400 whitespace-nowrap shrink-0"
              title="حفظ التقدم الحالي للمرحلة"
            >
              <BookmarkCheck className="h-4 w-4 text-amber-400" />
              <span className="hidden sm:inline">حفظ المرحلة</span>
            </button>
          )}

          <button
            type="button"
            onClick={onToggleMute}
            aria-label={muted ? 'تشغيل الصوت' : 'كتم الصوت'}
            className="flex h-11 w-11 items-center justify-center rounded-xl border border-slate-700/80 bg-[#0B1320]/88 text-slate-200 backdrop-blur-md transition-colors hover:border-slate-500 focus-visible:outline-2 focus-visible:outline-amber-400 shrink-0"
          >
            {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>

          <button
            type="button"
            onClick={onPause}
            aria-label={mp ? 'قائمة المباراة' : 'إيقاف مؤقت'}
            className="flex h-11 items-center gap-1.5 rounded-xl border border-slate-700/80 bg-[#0B1320]/88 px-3 text-xs font-bold text-slate-100 backdrop-blur-md transition-colors hover:border-slate-500 focus-visible:outline-2 focus-visible:outline-amber-400 whitespace-nowrap shrink-0"
          >
            {mp ? <Menu className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
            <span className="hidden sm:inline">{mp ? 'القائمة' : 'إيقاف'}</span>
          </button>
        </div>
      </div>

      {/* Compact Mobile/Tablet Status Sub-row */}
      <div className="pointer-events-none fixed inset-x-0 top-[76px] z-20 flex justify-center px-3 sm:top-[104px] lg:hidden">
        <div className="flex max-w-full flex-wrap items-center justify-center gap-x-2.5 gap-y-0.5 rounded-lg border border-slate-700/70 bg-[#0B1320]/80 px-3 py-1 text-[11px] text-slate-200 backdrop-blur-sm">
          <span>
            الأهداف{' '}
            <strong className="cockpit-num text-amber-400">
              {completedCount}/{objectives.length}
            </strong>
          </span>
          <span aria-hidden="true" className="text-slate-600">
            ·
          </span>
          <span>
            الارتفاع <strong className="cockpit-num">{altInt} م</strong>
          </span>
          <span aria-hidden="true" className="text-slate-600">
            ·
          </span>
          <span>
            الوقود <strong className="cockpit-num">{fuelInt}%</strong>
          </span>
          {showAttempts && (
            <>
              <span aria-hidden="true" className="text-slate-600">
                ·
              </span>
              <span>
                {mp ? 'محاولات الفريق' : 'المحاولات'}{' '}
                <strong className="cockpit-num">{attemptsDisplay}</strong>
              </span>
            </>
          )}
          {rescueItems}
          {deadlineItem}
          {coinItem}
        </div>
      </div>

      {/* Two-player strip map (below the top HUD rows) */}
      {mp && (
        <div className="pointer-events-none fixed inset-x-0 top-[118px] z-20 flex justify-center px-3 sm:top-[146px] lg:top-[100px]">
          <MatchStripMap mission={mission} mp={mp} />
        </div>
      )}

      {/* Live Warnings / Notices / Save Confirmation */}
      <div
        className={`pointer-events-none fixed inset-x-0 z-20 flex flex-col items-center gap-2 px-4 ${
          mp
            ? 'top-[176px] sm:top-[204px] lg:top-[158px]'
            : 'top-[112px] sm:top-[150px] lg:top-[100px]'
        }`}
      >
        {mp && mp.respawnIn != null && (
          <div className="rounded-lg border border-amber-500/70 bg-amber-950/90 px-4 py-1.5 text-xs font-bold text-amber-100 backdrop-blur-md">
            تحطمت الطائرة — ستعود بعد{' '}
            <span className="cockpit-num">{Math.max(0, Math.ceil(mp.respawnIn))}</span> ث
          </div>
        )}

        {mp?.waitingForPartner && (
          <div className="rounded-lg border border-emerald-500/70 bg-emerald-950/90 px-4 py-1.5 text-xs font-bold text-emerald-100 backdrop-blur-md">
            هبطت بنجاح — بانتظار شريكك…
          </div>
        )}

        {saveToast && (
          <div className="rounded-lg border border-emerald-500/60 bg-emerald-950/90 px-4 py-1.5 text-xs font-bold text-emerald-200 backdrop-blur-md">
            تم حفظ المرحلة والموقع الحالي بنجاح
          </div>
        )}

        {rescue.engineOut && (
          <div className="rounded-lg border border-red-500/80 bg-red-950/90 px-4 py-1.5 text-xs font-bold text-red-100 backdrop-blur-md">
            ⚡ صاعقة! توقف المحرك مؤقتاً
          </div>
        )}

        {rescue.predator &&
          (rescue.predator.scared ? (
            <div className="rounded-lg border border-emerald-500/70 bg-emerald-950/90 px-4 py-1.5 text-xs font-bold text-emerald-100 backdrop-blur-md">
              🐾 {rescue.predator.label}
            </div>
          ) : (
            <HudProgress
              label={`🐾 ${rescue.predator.label}`}
              progress={rescue.predator.progress}
              colorClass={rescue.predator.progress > 0.7 ? 'bg-red-500 animate-pulse' : 'bg-red-400'}
              borderClass="border-red-500/70"
            />
          ))}

        {rescue.boardProgress >= 0 && (
          <HudProgress
            label="جارٍ صعود الناجين…"
            progress={rescue.boardProgress}
            colorClass="bg-orange-400"
            borderClass="border-orange-500/60"
          />
        )}

        {rescue.unloadProgress >= 0 && (
          <HudProgress
            label="جارٍ إنزال الناجين في المستشفى…"
            progress={rescue.unloadProgress}
            colorClass="bg-emerald-400"
            borderClass="border-emerald-500/60"
          />
        )}

        {aircraft.stallWarning && !aircraft.onGround && (
          <div className="rounded-lg border border-red-500/70 bg-red-950/90 px-4 py-1.5 text-xs font-bold text-red-200 backdrop-blur-md">
            تحذير: سرعة الطائرة منخفضة جداً — ارفع السرعة الآن لتجنب السقوط!
          </div>
        )}

        {aircraft.lowAltWarning && !aircraft.onGround && (
          <div className="rounded-lg border border-amber-500/70 bg-amber-950/90 px-4 py-1.5 text-xs font-bold text-amber-200 backdrop-blur-md">
            تحذير: ارتفاع منخفض عن التضاريس — ارفع مقدمة الطائرة ▲
          </div>
        )}

        {aircraft.fuel <= 15 && aircraft.fuel > 0 && (
          <div className="rounded-lg border border-red-500/60 bg-red-950/85 px-4 py-1 text-xs font-bold text-red-200">
            الوقود منخفض ({fuelInt}%) — توجه للهبوط!
          </div>
        )}

        {notice && (
          <div className="rounded-lg border border-slate-600 bg-[#0B1320]/90 px-4 py-1.5 text-xs font-semibold text-slate-100 backdrop-blur-md">
            {notice}
          </div>
        )}

        {/* Live Landing Checklist Assistant */}
        {showApproachHelper && (
          <div className="flex flex-wrap items-center justify-center gap-3 rounded-xl border border-emerald-500/50 bg-[#0B1320]/90 px-4 py-2 text-xs backdrop-blur-md">
            <span className="font-bold text-emerald-400">فحص الهبوط:</span>
            <span
              className={`flex items-center gap-1 font-semibold ${
                aircraft.gearDown ? 'text-emerald-300' : 'text-red-300'
              }`}
            >
              {aircraft.gearDown ? (
                <Check className="h-3.5 w-3.5" />
              ) : (
                <X className="h-3.5 w-3.5" />
              )}
              العجلات {aircraft.gearDown ? 'منزلة' : 'مرفوعة'}
            </span>
            <span aria-hidden="true" className="text-slate-600">
              ·
            </span>
            <span
              className={`flex items-center gap-1 font-semibold ${
                speedSafe ? 'text-emerald-300' : 'text-amber-300'
              }`}
            >
              {speedSafe ? (
                <Check className="h-3.5 w-3.5" />
              ) : (
                <X className="h-3.5 w-3.5" />
              )}
              السرعة ≤ {mission.maxSafeLandingSpeed} كم/س
            </span>
            <span aria-hidden="true" className="text-slate-600">
              ·
            </span>
            <span
              className={`flex items-center gap-1 font-semibold ${
                pitchSafe ? 'text-emerald-300' : 'text-amber-300'
              }`}
            >
              {pitchSafe ? (
                <Check className="h-3.5 w-3.5" />
              ) : (
                <X className="h-3.5 w-3.5" />
              )}
              توازن الزاوية
            </span>
          </div>
        )}
      </div>

      {/* Bottom Center Minimap / Flight Path Radar */}
      <div className="pointer-events-none fixed bottom-3 left-1/2 z-20 hidden -translate-x-1/2 md:block">
        <FlightMinimap
          mission={mission}
          aircraft={aircraft}
          objectives={objectives}
          completedIds={completedIds}
        />
      </div>
    </>
  );
}

function HudProgress({
  label,
  progress,
  colorClass,
  borderClass,
}: {
  label: string;
  progress: number;
  colorClass: string;
  borderClass: string;
}) {
  return (
    <div
      className={`w-56 rounded-lg border bg-[#0B1320]/90 px-3 py-1.5 text-xs font-bold text-slate-100 backdrop-blur-md ${borderClass}`}
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(progress * 100)}
      aria-label={label}
    >
      <div className="text-center">{label}</div>
      <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
        <div
          className={`h-full rounded-full ${colorClass}`}
          style={{ width: `${Math.round(progress * 100)}%` }}
        />
      </div>
    </div>
  );
}

function FlightMinimap({
  mission,
  aircraft,
  objectives,
  completedIds,
}: {
  mission: MissionConfig;
  aircraft: AircraftState;
  objectives: MissionObjective[];
  completedIds: Set<string>;
}) {
  const mapW = 280;
  const mapH = 54;
  const sx = (wx: number) => (wx / mission.worldWidth) * mapW;
  const sy = (wy: number) => mapH - (wy / mission.ceiling) * (mapH - 8) - 4;

  // Build simplified terrain SVG path
  const points: string[] = [`0,${mapH}`];
  for (let i = 0; i <= 36; i++) {
    const wx = (i / 36) * mission.worldWidth;
    const wy = getTerrainHeight(mission, wx);
    points.push(`${sx(wx).toFixed(1)},${sy(wy).toFixed(1)}`);
  }
  points.push(`${mapW},${mapH}`);

  return (
    <div className="rounded-xl border border-slate-700/80 bg-[#0B1320]/85 px-2.5 py-1.5 backdrop-blur-md">
      <svg width={mapW} height={mapH} className="block overflow-visible">
        {/* Terrain silhouette */}
        <polygon points={points.join(' ')} fill="#1E293B" stroke="#475569" strokeWidth="1" />

        {/* Storm Cells */}
        {(mission.stormCells ?? []).map((c) => (
          <rect
            key={c.id}
            x={sx(c.x)}
            y={sy(c.y + c.height)}
            width={Math.max(1, sx(c.x + c.width) - sx(c.x))}
            height={Math.max(1, sy(c.y) - sy(c.y + c.height))}
            fill={c.kind === 'ash' ? '#78716C' : c.kind === 'snow' ? '#E2E8F0' : '#64748B'}
            opacity={0.28}
            rx={2}
          />
        ))}

        {/* Hospital Strip */}
        {mission.hospitalRunway && (
          <line
            x1={sx(mission.hospitalRunway.xStart)}
            y1={sy(mission.hospitalRunway.y)}
            x2={sx(mission.hospitalRunway.xEnd)}
            y2={sy(mission.hospitalRunway.y)}
            stroke="#F87171"
            strokeWidth="3"
          />
        )}

        {/* Departure & Landing Runways */}
        <line
          x1={sx(mission.departureRunway.xStart)}
          y1={sy(mission.departureRunway.y)}
          x2={sx(mission.departureRunway.xEnd)}
          y2={sy(mission.departureRunway.y)}
          stroke="#F59E0B"
          strokeWidth="3"
        />
        <line
          x1={sx(mission.landingRunway.xStart)}
          y1={sy(mission.landingRunway.y)}
          x2={sx(mission.landingRunway.xEnd)}
          y2={sy(mission.landingRunway.y)}
          stroke="#10B981"
          strokeWidth="3"
        />

        {/* Objectives */}
        {objectives.map((obj) => {
          const done = completedIds.has(obj.id);
          if (obj.type === 'rescue') {
            return (
              <rect
                key={obj.id}
                x={sx(obj.x) - 3.5}
                y={sy(obj.y) - 7}
                width={7}
                height={7}
                fill={done ? '#10B981' : '#FB923C'}
                opacity={done ? 0.45 : 1}
              />
            );
          }
          return (
            <circle
              key={obj.id}
              cx={sx(obj.x)}
              cy={sy(obj.y + 20)}
              r={done ? 2.5 : 3.5}
              fill={done ? '#10B981' : '#F59E0B'}
              opacity={done ? 0.45 : 1}
            />
          );
        })}

        {/* Aircraft marker */}
        <circle
          cx={sx(aircraft.x)}
          cy={sy(aircraft.y)}
          r={4}
          fill="#FFFFFF"
          stroke="#38BDF8"
          strokeWidth="2"
        />
      </svg>
    </div>
  );
}

function MatchStripMap({ mission, mp }: { mission: MissionConfig; mp: MultiplayerHudInfo }) {
  const w = Math.max(1, mp.worldWidth);
  const pct = (x: number) => `${Math.max(0, Math.min(100, (x / w) * 100)).toFixed(2)}%`;
  const total = mp.totalObjectives;
  return (
    <div className="w-[min(92vw,520px)] rounded-xl border border-slate-700/80 bg-[#0B1320]/85 px-3 pb-1.5 pt-1 backdrop-blur-md">
      <div className="flex items-center justify-between gap-2 text-[11px] text-slate-300">
        {mp.mode === 'race' ? (
          <span className="truncate">
            <span className="font-bold text-sky-300">أنت</span>{' '}
            <strong className="cockpit-num text-white">
              {mp.myCompleted}/{total}
            </strong>
            <span aria-hidden="true" className="mx-1.5 text-slate-600">
              ·
            </span>
            <span className={`font-bold ${mp.peerConnected ? 'text-teal-300' : 'text-slate-500'}`}>
              {mp.peerName}
            </span>{' '}
            <strong className="cockpit-num text-white">
              {mp.peerCompleted}/{total}
            </strong>
          </span>
        ) : (
          <span className="truncate">
            <span className="font-bold text-emerald-300">الفريق</span>{' '}
            <strong className="cockpit-num text-white">
              {mp.myCompleted}/{total}
            </strong>
            {mp.sharedAttemptsLeft != null && (
              <>
                <span aria-hidden="true" className="mx-1.5 text-slate-600">
                  ·
                </span>
                المحاولات{' '}
                <strong className="cockpit-num text-white">{mp.sharedAttemptsLeft}</strong>
              </>
            )}
          </span>
        )}
        <span className="shrink-0">
          {!mp.peerConnected && <span className="ml-2 font-bold text-red-300">انقطع الاتصال</span>}
          <strong className="cockpit-num text-amber-300">{formatClock(mp.matchTime)}</strong>
        </span>
      </div>
      {/* World track: always left→right like the world itself */}
      <div dir="ltr" className="relative mt-1 h-4">
        <div className="absolute inset-x-0 top-1/2 h-0.5 -translate-y-1/2 rounded bg-slate-600/80" />
        <div
          className="absolute top-1/2 h-1.5 -translate-y-1/2 rounded bg-amber-500"
          style={{
            left: pct(mission.departureRunway.xStart),
            width: `calc(${pct(mission.departureRunway.xEnd)} - ${pct(mission.departureRunway.xStart)})`,
          }}
        />
        <div
          className="absolute top-1/2 h-1.5 -translate-y-1/2 rounded bg-emerald-500"
          style={{
            left: pct(mission.landingRunway.xStart),
            width: `calc(${pct(mission.landingRunway.xEnd)} - ${pct(mission.landingRunway.xStart)})`,
          }}
        />
        {mp.peerX != null && (
          <div
            className="absolute top-1/2 flex -translate-x-1/2 -translate-y-1/2 flex-col items-center"
            style={{ left: pct(mp.peerX) }}
          >
            <span
              className={`h-3 w-3 rounded-full border-2 border-[#0B1320] ${
                mp.peerConnected ? 'bg-teal-400' : 'bg-slate-500'
              }`}
            />
          </div>
        )}
        <div
          className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2"
          style={{ left: pct(mp.myX) }}
        >
          <span className="block h-3 w-3 rounded-full border-2 border-sky-400 bg-white" />
        </div>
      </div>
      <div dir="ltr" className="relative h-3 text-[9px] font-bold leading-none">
        <span
          className="absolute -translate-x-1/2 whitespace-nowrap text-sky-300"
          style={{ left: pct(mp.myX) }}
        >
          أنت
        </span>
        {mp.peerX != null && Math.abs(mp.peerX - mp.myX) / w > 0.06 && (
          <span
            className={`absolute -translate-x-1/2 whitespace-nowrap ${
              mp.peerConnected ? 'text-teal-300' : 'text-slate-500'
            }`}
            style={{ left: pct(mp.peerX) }}
          >
            {mp.peerName}
          </span>
        )}
      </div>
    </div>
  );
}
