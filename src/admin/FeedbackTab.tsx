import { useCallback, useEffect, useState } from 'react';
import { Check, Monitor, Smartphone, Star, Tablet, Undo2 } from 'lucide-react';
import type { FeedbackItem } from '../net/apiTypes';
import { MISSIONS } from '../data/missions';
import { FeedbackFilters, getFeedback, setFeedbackHandled } from './adminApi';
import { DEVICE_LABELS, fmtRelative } from './format';

const stageTitle = new Map(MISSIONS.map((m) => [m.id, m.title]));

const STATUS: { key: FeedbackFilters['status']; label: string }[] = [
  { key: 'open', label: 'لم تُعالج' },
  { key: 'handled', label: 'تمت معالجتها' },
  { key: 'all', label: 'الكل' },
];

const DEVICE_ICON = { phone: Smartphone, tablet: Tablet, desktop: Monitor } as const;

export function FeedbackTab() {
  const [filters, setFilters] = useState<FeedbackFilters>({
    status: 'open',
    stageId: null,
    minRating: 1,
    maxRating: 5,
  });
  const [items, setItems] = useState<FeedbackItem[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);

  const load = useCallback(async (f: FeedbackFilters, after: string | null) => {
    setLoading(true);
    setError(null);
    const res = await getFeedback(f, after);
    setLoading(false);
    if (!res.ok) {
      if (res.status !== 401) setError('تعذّر تحميل الآراء. تحقق من الاتصال وحاول مرة أخرى.');
      return;
    }
    setItems((prev) => (after ? [...prev, ...res.data.items] : res.data.items));
    setCursor(res.data.nextCursor);
  }, []);

  useEffect(() => {
    void load(filters, null);
  }, [filters, load]);

  const toggle = async (item: FeedbackItem) => {
    setBusyId(item.id);
    const res = await setFeedbackHandled(item.id, item.handledAt === null);
    setBusyId(null);
    if (!res.ok) {
      if (res.status !== 401) setError('تعذّر تحديث حالة الرأي.');
      return;
    }
    setItems((prev) =>
      prev
        .map((x) => (x.id === item.id ? res.data : x))
        // Leave the item where it is in "all"; drop it from a status view it no longer belongs to
        .filter((x) =>
          filters.status === 'all' ? true : filters.status === 'open' ? x.handledAt === null : x.handledAt !== null,
        ),
    );
  };

  const set = (patch: Partial<FeedbackFilters>) => setFilters((f) => ({ ...f, ...patch }));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end gap-3 rounded-2xl border border-slate-700/70 bg-[#141F32] p-3.5">
        <div
          role="radiogroup"
          aria-label="الحالة"
          className="flex gap-1 rounded-xl border border-slate-700/80 bg-[#0F192A] p-1"
        >
          {STATUS.map((s) => (
            <button
              key={s.key}
              type="button"
              role="radio"
              aria-checked={filters.status === s.key}
              onClick={() => set({ status: s.key })}
              className={`rounded-lg px-3 py-1.5 text-xs font-bold transition-colors ${
                filters.status === s.key ? 'bg-amber-500 text-[#0B1320]' : 'text-slate-300 hover:bg-slate-800'
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>
        <label className="flex flex-col gap-1 text-[11px] text-slate-400">
          المرحلة
          <select
            value={filters.stageId ?? ''}
            onChange={(e) => set({ stageId: e.target.value ? Number(e.target.value) : null })}
            className="max-w-[14rem] rounded-lg border border-slate-700 bg-[#0F192A] px-2.5 py-1.5 text-xs font-bold text-slate-100"
          >
            <option value="">كل المراحل</option>
            {MISSIONS.map((m) => (
              <option key={m.id} value={m.id}>
                {m.id}. {m.title}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-[11px] text-slate-400">
          التقييم من
          <select
            value={filters.minRating}
            onChange={(e) => {
              const v = Number(e.target.value);
              set({ minRating: v, maxRating: Math.max(v, filters.maxRating) });
            }}
            className="rounded-lg border border-slate-700 bg-[#0F192A] px-2.5 py-1.5 text-xs font-bold text-slate-100"
          >
            {[1, 2, 3, 4, 5].map((n) => (
              <option key={n} value={n}>
                {n} ★
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-[11px] text-slate-400">
          إلى
          <select
            value={filters.maxRating}
            onChange={(e) => {
              const v = Number(e.target.value);
              set({ maxRating: v, minRating: Math.min(v, filters.minRating) });
            }}
            className="rounded-lg border border-slate-700 bg-[#0F192A] px-2.5 py-1.5 text-xs font-bold text-slate-100"
          >
            {[1, 2, 3, 4, 5].map((n) => (
              <option key={n} value={n}>
                {n} ★
              </option>
            ))}
          </select>
        </label>
      </div>

      {error && (
        <p role="alert" className="rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-200">
          {error}
        </p>
      )}

      {items.length === 0 && !loading && !error && (
        <p className="rounded-2xl border border-dashed border-slate-700 py-14 text-center text-sm text-slate-400">
          {filters.status === 'open' ? 'لا آراء تنتظر المعالجة. كل شيء تحت السيطرة.' : 'لا آراء تطابق هذه الفلاتر.'}
        </p>
      )}

      <ul className="space-y-3">
        {items.map((it) => {
          const DeviceIcon = DEVICE_ICON[it.device] ?? Monitor;
          const handled = it.handledAt !== null;
          return (
            <li
              key={it.id}
              className={`rounded-2xl border bg-[#141F32] p-4 ${handled ? 'border-slate-800 opacity-75' : 'border-slate-700/80'}`}
            >
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="flex" aria-label={`${it.rating} من 5 نجوم`} role="img">
                      {[1, 2, 3, 4, 5].map((n) => (
                        <Star
                          key={n}
                          className={`h-4 w-4 ${n <= it.rating ? 'fill-amber-400 text-amber-400' : 'text-slate-600'}`}
                          aria-hidden="true"
                        />
                      ))}
                    </span>
                    <span className="text-xs font-bold text-slate-200">{it.pilotName ?? 'لاعب غير مسجّل'}</span>
                    <span className="text-xs text-slate-400">
                      {it.stageId !== null
                        ? `المرحلة ${it.stageId}: ${stageTitle.get(it.stageId) ?? ''}`
                        : 'بدون مرحلة'}
                    </span>
                    <span className="flex items-center gap-1 text-xs text-slate-400">
                      <DeviceIcon className="h-3.5 w-3.5" aria-hidden="true" />
                      {DEVICE_LABELS[it.device]}
                    </span>
                    <span className="text-xs text-slate-500">
                      {it.source === 'after_win' ? 'تقييم بعد الفوز' : 'من زر «رأيك»'}
                    </span>
                    <span className="text-xs text-slate-500" title={it.createdAt}>
                      {fmtRelative(it.createdAt)}
                    </span>
                  </div>
                  {it.comment ? (
                    <p className="mt-2.5 whitespace-pre-wrap break-words text-sm leading-relaxed text-slate-100">
                      {it.comment}
                    </p>
                  ) : (
                    <p className="mt-2 text-xs text-slate-500">بدون تعليق.</p>
                  )}
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1 sm:w-36">
                  <button
                    type="button"
                    disabled={busyId === it.id}
                    onClick={() => void toggle(it)}
                    className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-colors disabled:opacity-50 ${
                      handled
                        ? 'border border-slate-700 text-slate-300 hover:border-slate-500'
                        : 'bg-emerald-600 text-white hover:bg-emerald-500'
                    }`}
                  >
                    {handled ? <Undo2 className="h-3.5 w-3.5" /> : <Check className="h-3.5 w-3.5" />}
                    {handled ? 'إعادة فتح' : 'تمت المعالجة'}
                  </button>
                  {handled && <span className="text-[11px] text-slate-500">عولج {fmtRelative(it.handledAt)}</span>}
                </div>
              </div>
            </li>
          );
        })}
      </ul>

      {(cursor || loading) && (
        <div className="flex justify-center">
          <button
            type="button"
            disabled={loading}
            onClick={() => void load(filters, cursor)}
            className="rounded-xl border border-slate-700 px-5 py-2 text-xs font-bold text-slate-200 hover:border-slate-500 disabled:opacity-50"
          >
            {loading ? 'جارٍ التحميل…' : 'عرض المزيد'}
          </button>
        </div>
      )}
    </div>
  );
}
