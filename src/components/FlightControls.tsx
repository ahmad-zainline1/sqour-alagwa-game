import {
  ArrowDown,
  ArrowLeftRight,
  ArrowUp,
  CircleDot,
  Droplets,
  Gauge,
  LifeBuoy,
  Minus,
  Package,
  Plus,
} from 'lucide-react';
import { DropKind } from '../game/runtime';
import { AircraftState, ControlInput, MissionConfig } from '../types/game';

interface FlightControlsProps {
  mission: MissionConfig;
  aircraft: AircraftState;
  nearDropTarget: boolean;
  dropKind: DropKind;
  onControlChange: (key: keyof ControlInput, pressed: boolean) => void;
  onSetThrottlePreset: (value: number) => void;
  onToggleGear: () => void;
  onFlipDirection: () => void;
  onTriggerDrop: () => void;
}

export function FlightControls({
  mission,
  aircraft,
  nearDropTarget,
  dropKind,
  onControlChange,
  onSetThrottlePreset,
  onToggleGear,
  onFlipDirection,
  onTriggerDrop,
}: FlightControlsProps) {
  const bindHold = (key: keyof ControlInput) => ({
    onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      onControlChange(key, true);
    },
    onPointerUp: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      onControlChange(key, false);
    },
    onPointerCancel: () => onControlChange(key, false),
    onLostPointerCapture: () => onControlChange(key, false),
  });

  const throttlePct = Math.round(aircraft.throttle);
  const dropLabel =
    dropKind === 'water'
      ? nearDropTarget
        ? 'أطلق الماء الآن!'
        : 'إطلاق الماء'
      : dropKind === 'raft'
        ? nearDropTarget
          ? 'ألقِ القارب الآن!'
          : 'إلقاء قارب النجاة'
        : nearDropTarget
          ? 'أسقط الحمولة الآن!'
          : 'إنزال الحمولة';

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-20 flex items-end justify-between gap-2 p-2 sm:p-5">
      {/* Right side in RTL: Direction Controls (Pitch Up, Pitch Down, Reverse Heading) */}
      <div className="pointer-events-auto flex flex-col items-center gap-2 rounded-2xl border border-slate-700/80 bg-[#0B1320]/84 p-2.5 backdrop-blur-md sm:p-3">
        <div className="text-[11px] font-bold text-slate-300">التحكم بالاتجاه</div>

        <button
          type="button"
          {...bindHold('pitchUp')}
          className="touch-control flex h-14 w-24 items-center justify-center gap-1.5 rounded-xl border border-slate-600 bg-slate-800/95 text-sm font-bold text-white shadow-sm transition-transform active:scale-95 active:border-amber-400 active:bg-amber-500/25 sm:h-15 sm:w-28"
          aria-label="صعود"
        >
          <ArrowUp className="h-5 w-5 text-amber-400" />
          <span>صعود</span>
        </button>

        <button
          type="button"
          {...bindHold('pitchDown')}
          className="touch-control flex h-14 w-24 items-center justify-center gap-1.5 rounded-xl border border-slate-600 bg-slate-800/95 text-sm font-bold text-white shadow-sm transition-transform active:scale-95 active:border-sky-400 active:bg-sky-500/25 sm:h-15 sm:w-28"
          aria-label="هبوط"
        >
          <ArrowDown className="h-5 w-5 text-sky-400" />
          <span>نزول</span>
        </button>

        <button
          type="button"
          onClick={onFlipDirection}
          className="touch-control flex h-11 w-24 items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900/90 text-xs font-bold text-slate-200 transition-colors hover:border-slate-500 active:scale-95 sm:w-28"
          title="عكس اتجاه الطيران (يمين / يسار)"
        >
          <ArrowLeftRight className="h-4 w-4 text-slate-300" />
          <span>عكس المسار</span>
        </button>
      </div>

      {/* Left side in RTL: Speed / Throttle + Gear + Brake / Payload Drop */}
      <div className="pointer-events-auto flex items-end gap-2 sm:gap-2.5">
        {/* Gear + Brakes + Payload Drop Column */}
        <div className="flex flex-col gap-2">
          {mission.hasDropAction && (
            <button
              type="button"
              onClick={onTriggerDrop}
              disabled={aircraft.onGround}
              className={`touch-control flex h-13 items-center justify-center gap-1.5 rounded-xl border px-3.5 text-xs font-bold transition-transform active:scale-95 disabled:opacity-40 sm:h-14 sm:px-4 sm:text-sm whitespace-nowrap ${
                nearDropTarget
                  ? 'border-amber-400 bg-amber-500 text-slate-950 shadow-lg shadow-amber-500/25'
                  : 'border-slate-600 bg-[#0B1320]/88 text-slate-100 hover:border-amber-400/60'
              }`}
            >
              {dropKind === 'water' ? (
                <Droplets className="h-4 w-4" />
              ) : dropKind === 'raft' ? (
                <LifeBuoy className="h-4 w-4" />
              ) : (
                <Package className="h-4 w-4" />
              )}
              <span className="hidden sm:inline">{dropLabel}</span>
              <span className="sm:hidden">{nearDropTarget ? 'الآن!' : 'إسقاط'}</span>
            </button>
          )}

          <div className="flex flex-col gap-2 sm:flex-row">
            <button
              type="button"
              onClick={onToggleGear}
              disabled={aircraft.onGround}
              className={`touch-control flex h-12 min-w-[76px] items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-bold transition-colors active:scale-95 disabled:opacity-60 whitespace-nowrap ${
                aircraft.gearDown
                  ? 'border-emerald-500/70 bg-emerald-950/85 text-emerald-200'
                  : 'border-slate-700 bg-[#0B1320]/88 text-slate-300 hover:border-slate-500'
              }`}
            >
              <CircleDot className="h-4 w-4" />
              <span className="hidden sm:inline">
                {aircraft.gearDown ? 'العجلات: منزلة' : 'العجلات: مرفوعة'}
              </span>
              <span className="sm:hidden">{aircraft.gearDown ? 'منزلة' : 'مرفوعة'}</span>
            </button>

            <button
              type="button"
              {...bindHold('brake')}
              className="touch-control flex h-12 min-w-[70px] items-center justify-center rounded-xl border border-slate-700 bg-[#0B1320]/88 px-3 text-xs font-bold text-slate-200 transition-transform active:scale-95 active:border-red-400 active:bg-red-500/25 whitespace-nowrap"
            >
              مكابح
            </button>
          </div>
        </div>

        {/* Speed / Throttle Control Panel */}
        <div className="flex flex-col items-center gap-2 rounded-2xl border border-slate-700/80 bg-[#0B1320]/84 p-2.5 backdrop-blur-md sm:p-3">
          <div className="flex items-center gap-1 text-[11px] font-bold text-slate-300">
            <Gauge className="h-3.5 w-3.5 text-amber-400" />
            <span>السرعة</span>
            <span className="cockpit-num text-amber-400">{throttlePct}%</span>
          </div>

          <button
            type="button"
            {...bindHold('throttleUp')}
            className="touch-control flex h-14 w-24 items-center justify-center gap-1.5 rounded-xl border border-amber-500/60 bg-amber-500/20 text-sm font-bold text-amber-200 transition-transform active:scale-95 active:bg-amber-500/40 sm:h-15 sm:w-28"
            aria-label="زيادة السرعة"
          >
            <Plus className="h-5 w-5" />
            <span>تسريع</span>
          </button>

          {/* Visual Throttle Level Bar (Clickable for quick throttle setting) */}
          <div className="grid w-full grid-cols-3 gap-1">
            {[0, 50, 100].map((val) => (
              <button
                key={val}
                type="button"
                onClick={() => onSetThrottlePreset(val)}
                className={`touch-control cockpit-num rounded-md py-1 text-[10px] font-bold transition-colors ${
                  Math.abs(throttlePct - val) <= 12
                    ? 'bg-amber-500 text-slate-950'
                    : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                }`}
              >
                {val}%
              </button>
            ))}
          </div>

          <button
            type="button"
            {...bindHold('throttleDown')}
            className="touch-control flex h-14 w-24 items-center justify-center gap-1.5 rounded-xl border border-slate-600 bg-slate-800/95 text-sm font-bold text-white transition-transform active:scale-95 active:border-sky-400 active:bg-sky-500/25 sm:h-15 sm:w-28"
            aria-label="تقليل السرعة"
          >
            <Minus className="h-5 w-5" />
            <span>إبطاء</span>
          </button>
        </div>
      </div>
    </div>
  );
}
