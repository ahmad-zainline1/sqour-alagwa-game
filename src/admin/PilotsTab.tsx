import { useCallback, useEffect, useRef, useState } from 'react';
import { EyeOff, Gift, Search, X } from 'lucide-react';
import type { PilotSummary } from '../net/apiTypes';
import { getPilots, grantCoins } from './adminApi';
import { fmtDate, fmtInt, fmtRelative } from './format';

const MAX_AMOUNT = 1000;
const MAX_MESSAGE = 140;

export function PilotsTab() {
  const [q, setQ] = useState('');
  const [query, setQuery] = useState('');
  const [items, setItems] = useState<PilotSummary[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [granting, setGranting] = useState<PilotSummary | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Search as you type, after a short pause
  useEffect(() => {
    const t = window.setTimeout(() => setQuery(q), 300);
    return () => window.clearTimeout(t);
  }, [q]);

  const load = useCallback(async (search: string, after: string | null) => {
    setLoading(true);
    setError(null);
    const res = await getPilots(search, after);
    setLoading(false);
    if (!res.ok) {
      if (res.status !== 401) setError('تعذّر تحميل قائمة الطيارين.');
      return;
    }
    setItems((prev) => (after ? [...prev, ...res.data.items] : res.data.items));
    setCursor(res.data.nextCursor);
  }, []);

  useEffect(() => {
    void load(query, null);
  }, [query, load]);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 4000);
    return () => window.clearTimeout(t);
  }, [toast]);

  const refreshRow = async (name: string) => {
    const res = await getPilots(name, null);
    if (!res.ok) return;
    const fresh = res.data.items.find((p) => p.pilotName === name);
    if (fresh) setItems((prev) => prev.map((p) => (p.pilotName === name ? fresh : p)));
  };

  return (
    <div className="space-y-5">
      <label className="relative block max-w-md">
        <span className="sr-only">ابحث باسم الطيار</span>
        <Search className="pointer-events-none absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2 text-slate-500" aria-hidden="true" />
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="ابحث باسم الطيار"
          maxLength={32}
          className="w-full rounded-xl border border-slate-700 bg-[#0F192A] py-2.5 pr-9 pl-3 text-sm text-slate-100 placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
        />
      </label>

      {error && (
        <p role="alert" className="rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-200">
          {error}
        </p>
      )}

      {items.length === 0 && !loading && !error && (
        <p className="rounded-2xl border border-dashed border-slate-700 py-14 text-center text-sm text-slate-400">
          {query ? 'لا طيار بهذا الاسم.' : 'لم يسجّل أي طيار بعد. يظهر الطيارون هنا عند اختيارهم اسماً في اللعبة.'}
        </p>
      )}

      {items.length > 0 && (
        <div className="overflow-x-auto rounded-2xl border border-slate-700/70 bg-[#141F32]">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-right text-[11px] text-slate-400">
                <th className="px-4 py-3 font-semibold">اسم الطيار</th>
                <th className="hidden px-3 py-3 font-semibold sm:table-cell">سجّل في</th>
                <th className="hidden px-3 py-3 font-semibold sm:table-cell">آخر ظهور</th>
                <th className="hidden px-3 py-3 font-semibold sm:table-cell" title="هدايا فتحها الطيار في اللعبة">هدايا وصلته</th>
                <th className="px-3 py-3 font-semibold" title="مجموع العملات المرسلة، ومنها هدية التسجيل">عملات أُهديت</th>
                <th className="px-4 py-3">
                  <span className="sr-only">إجراء</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {items.map((p) => (
                <tr key={p.pilotName} className="border-t border-slate-800 text-slate-200">
                  <td className="px-4 py-2.5 font-bold">
                    <span className="flex items-center gap-2">
                      {p.pilotName}
                      {p.hidden && (
                        <span className="flex items-center gap-1 rounded-md bg-slate-700/60 px-1.5 py-0.5 text-[10px] font-semibold text-slate-300">
                          <EyeOff className="h-3 w-3" aria-hidden="true" />
                          مخفي
                        </span>
                      )}
                    </span>
                    <span className="mt-0.5 block text-[11px] font-normal text-slate-500 sm:hidden">
                      آخر ظهور {fmtRelative(p.lastSeen)}
                    </span>
                  </td>
                  <td className="hidden px-3 py-2.5 text-xs text-slate-400 sm:table-cell">{fmtDate(p.registeredAt)}</td>
                  <td className="hidden px-3 py-2.5 text-xs text-slate-400 sm:table-cell">{fmtRelative(p.lastSeen)}</td>
                  <td className="cockpit-num hidden px-3 py-2.5 text-xs sm:table-cell">{fmtInt(p.giftsReceived)}</td>
                  <td className="cockpit-num whitespace-nowrap px-3 py-2.5 text-xs">🪙 {fmtInt(p.coinsGifted)}</td>
                  <td className="px-4 py-2.5 text-left">
                    <button
                      type="button"
                      onClick={() => setGranting(p)}
                      className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-extrabold text-[#0B1320] hover:bg-amber-400"
                    >
                      <Gift className="h-3.5 w-3.5" aria-hidden="true" />
                      إهداء عملات
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {(cursor || (loading && items.length > 0)) && (
        <div className="flex justify-center">
          <button
            type="button"
            disabled={loading}
            onClick={() => void load(query, cursor)}
            className="rounded-xl border border-slate-700 px-5 py-2 text-xs font-bold text-slate-200 hover:border-slate-500 disabled:opacity-50"
          >
            {loading ? 'جارٍ التحميل…' : 'عرض المزيد'}
          </button>
        </div>
      )}

      {granting && (
        <GrantDialog
          pilot={granting}
          onClose={() => setGranting(null)}
          onDone={(amount) => {
            setToast(`أُرسلت ${fmtInt(amount)} عملة إلى «${granting.pilotName}». تصله عند فتح اللعبة.`);
            void refreshRow(granting.pilotName);
            setGranting(null);
          }}
        />
      )}

      {toast && (
        <div
          role="status"
          className="fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-xl border border-emerald-500/50 bg-[#0F2A22] px-4 py-3 text-sm font-bold text-emerald-100 shadow-2xl"
        >
          {toast}
        </div>
      )}
    </div>
  );
}

function GrantDialog({
  pilot,
  onClose,
  onDone,
}: {
  pilot: PilotSummary;
  onClose: () => void;
  onDone: (amount: number) => void;
}) {
  const [amount, setAmount] = useState('100');
  const [message, setMessage] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const firstRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    firstRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !sending) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, sending]);

  const n = Number(amount);
  const amountOk = Number.isInteger(n) && n >= 1 && n <= MAX_AMOUNT;
  const msg = message.trim();
  const messageOk = msg.length > 0 && msg.length <= MAX_MESSAGE;

  const send = async () => {
    setSending(true);
    setError(null);
    const res = await grantCoins({ pilotName: pilot.pilotName, amount: n, message: msg });
    setSending(false);
    if (res.ok) {
      onDone(n);
      return;
    }
    setConfirming(false);
    if (res.status === 404) setError('لم يعد هذا الطيار موجوداً.');
    else if (res.status === 400) setError('تحقق من المبلغ والرسالة.');
    else if (res.status !== 401) setError('تعذّر إرسال الهدية. حاول مرة أخرى.');
  };

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/60 p-4 sm:items-center" onClick={() => !sending && onClose()}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="grant-title"
        className="w-full max-w-md rounded-2xl border border-slate-700 bg-[#141F32] p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <h2 id="grant-title" className="text-base font-extrabold text-white">
            إهداء عملات إلى «{pilot.pilotName}»
          </h2>
          <button type="button" onClick={onClose} disabled={sending} aria-label="إغلاق" className="text-slate-400 hover:text-white">
            <X className="h-5 w-5" />
          </button>
        </div>

        {!confirming ? (
          <form
            className="mt-4 space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (amountOk && messageOk) setConfirming(true);
            }}
          >
            <label className="block text-xs font-bold text-slate-300">
              عدد العملات (1 إلى {MAX_AMOUNT})
              <input
                ref={firstRef}
                type="number"
                inputMode="numeric"
                min={1}
                max={MAX_AMOUNT}
                step={1}
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="cockpit-num mt-1.5 w-full rounded-xl border border-slate-700 bg-[#0F192A] px-3 py-2.5 text-base text-slate-100 focus:border-amber-400 focus:outline-none"
                dir="ltr"
              />
              {!amountOk && amount !== '' && (
                <span className="mt-1 block text-[11px] font-normal text-red-300">أدخل عدداً صحيحاً من 1 إلى {MAX_AMOUNT}.</span>
              )}
            </label>
            <label className="block text-xs font-bold text-slate-300">
              رسالة تظهر للطيار مع الهدية
              <textarea
                value={message}
                onChange={(e) => setMessage(e.target.value.slice(0, MAX_MESSAGE))}
                rows={3}
                placeholder="مثال: شكراً لرأيك في المرحلة 12!"
                className="mt-1.5 w-full resize-none rounded-xl border border-slate-700 bg-[#0F192A] px-3 py-2.5 text-sm font-normal text-slate-100 placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
              />
              <span className="mt-1 block text-left text-[11px] font-normal text-slate-500 cockpit-num">
                {message.length}/{MAX_MESSAGE}
              </span>
            </label>
            {error && (
              <p role="alert" className="text-xs text-red-300">
                {error}
              </p>
            )}
            <button
              type="submit"
              disabled={!amountOk || !messageOk}
              className="w-full rounded-xl bg-amber-500 py-2.5 text-sm font-extrabold text-[#0B1320] hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-40"
            >
              متابعة
            </button>
          </form>
        ) : (
          <div className="mt-4 space-y-4">
            <p className="text-sm leading-relaxed text-slate-200">
              إرسال <strong className="cockpit-num text-amber-300">{fmtInt(n)}</strong> عملة إلى «{pilot.pilotName}»؟
            </p>
            <blockquote className="rounded-xl border border-slate-700 bg-[#0F192A] px-3 py-2.5 text-sm text-slate-300">
              {msg}
            </blockquote>
            <p className="text-xs text-slate-400">لا يمكن التراجع عن الهدية بعد إرسالها. تصل عند فتح الطيار للعبة.</p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => void send()}
                disabled={sending}
                className="flex-1 rounded-xl bg-amber-500 py-2.5 text-sm font-extrabold text-[#0B1320] hover:bg-amber-400 disabled:opacity-50"
              >
                {sending ? 'جارٍ الإرسال…' : 'إرسال الهدية'}
              </button>
              <button
                type="button"
                onClick={() => setConfirming(false)}
                disabled={sending}
                className="rounded-xl border border-slate-700 px-4 py-2.5 text-sm font-bold text-slate-300 hover:border-slate-500"
              >
                تعديل
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
