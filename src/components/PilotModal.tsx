import { useEffect, useState } from 'react';
import { BadgeCheck, Check, Copy, Gift, KeyRound, Plane, X } from 'lucide-react';
import { REGISTRATION_REWARD_COINS } from '../net/apiTypes';
import {
  PILOT_NAME_MAX,
  pilotCodeLooksValid,
  pilotNameProblem,
  registerThisDevice,
  restoreThisDevice,
  StoredPilot,
} from '../utils/pilot';

interface PilotModalProps {
  pilot: StoredPilot | null;
  onClose: () => void;
  /** Called after a successful register or restore, so the app can fetch waiting gifts. */
  onRegistered: (pilot: StoredPilot) => void;
}

function CodeBox({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard blocked: the code is still visible to write down
    }
  };
  return (
    <div className="mt-4 rounded-2xl border border-amber-500/50 bg-amber-500/10 p-4 text-center">
      <p className="text-xs font-bold text-amber-200">رمز الطيار</p>
      <p dir="ltr" className="cockpit-num mt-1 select-all text-3xl font-extrabold tracking-widest text-white">
        {code}
      </p>
      <button
        type="button"
        onClick={copy}
        className="mx-auto mt-3 flex items-center gap-2 rounded-xl border border-slate-600 bg-[#0B1320] px-4 py-2 text-xs font-extrabold text-slate-100 hover:border-amber-400"
      >
        {copied ? <Check className="h-4 w-4 text-emerald-400" /> : <Copy className="h-4 w-4 text-amber-400" />}
        <span>{copied ? 'تم النسخ' : 'نسخ الرمز'}</span>
      </button>
      <p className="mt-3 text-xs leading-relaxed text-slate-300">
        احتفظ بهذا الرمز لاستعادة اسمك على جهاز آخر.
      </p>
    </div>
  );
}

/** Register a Pilot Name, restore one with a Pilot Code, or see your Pilot Code. */
export function PilotModal({ pilot, onClose, onRegistered }: PilotModalProps) {
  const [tab, setTab] = useState<'register' | 'restore'>('register');
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [touched, setTouched] = useState(false);
  const [justDone, setJustDone] = useState<'registered' | 'restored' | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, busy]);

  const nameProblem = pilotNameProblem(name);
  const codeOk = pilotCodeLooksValid(code);

  const submit = async () => {
    if (busy) return;
    setTouched(true);
    setError(null);
    if (tab === 'register' && nameProblem) return;
    if (tab === 'restore' && !codeOk) {
      setError('اكتب الرمز كما ظهر لك، مثل FALCON-7K2Q.');
      return;
    }
    setBusy(true);
    const r = tab === 'register' ? await registerThisDevice(name) : await restoreThisDevice(code);
    setBusy(false);
    if (r.ok) {
      setJustDone(tab === 'register' ? 'registered' : 'restored');
      onRegistered(r.pilot);
    } else {
      setError(r.message); // typed name/code stay in the inputs
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="pilot-title"
        className="max-h-[94dvh] w-full max-w-md overflow-y-auto rounded-2xl border border-slate-700 bg-[#141F32] p-6 shadow-2xl"
      >
        <div className="flex items-center justify-between">
          <h2 id="pilot-title" className="flex items-center gap-2 text-lg font-extrabold text-white">
            <Plane className="h-5 w-5 text-amber-400" />
            <span>{pilot ? 'بطاقة الطيار' : 'سجّل اسم طيارك'}</span>
          </h2>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            aria-label="إغلاق"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {pilot ? (
          <div className="mt-4">
            {justDone && (
              <div className="mb-3 flex items-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-sm font-bold text-emerald-300">
                <BadgeCheck className="h-5 w-5" />
                <span>
                  {justDone === 'registered' ? 'تم تسجيلك بنجاح! هديتك في الطريق.' : 'تمت استعادة اسمك على هذا الجهاز.'}
                </span>
              </div>
            )}
            <p className="text-sm text-slate-300">اسم طيارك</p>
            <p className="mt-0.5 text-2xl font-extrabold text-white">{pilot.pilotName}</p>
            <CodeBox code={pilot.pilotCode} />
            <button
              type="button"
              onClick={onClose}
              className="mt-5 w-full rounded-xl bg-amber-500 px-6 py-2.5 text-sm font-extrabold text-slate-950 hover:bg-amber-400"
            >
              {justDone ? 'رائع!' : 'إغلاق'}
            </button>
          </div>
        ) : (
          <>
            <div role="tablist" className="mt-4 grid grid-cols-2 gap-1 rounded-xl border border-slate-800 bg-[#0B1320] p-1">
              {(
                [
                  ['register', 'طيار جديد'],
                  ['restore', 'لدي رمز طيار'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={tab === id}
                  onClick={() => {
                    setTab(id);
                    setError(null);
                    setTouched(false);
                  }}
                  className={`rounded-lg px-3 py-2 text-sm font-extrabold transition-colors ${
                    tab === id ? 'bg-amber-500 text-slate-950' : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {tab === 'register' ? (
              <div className="mt-4">
                <div className="flex items-center gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3">
                  <Gift className="h-7 w-7 shrink-0 text-amber-300" />
                  <p className="text-sm font-bold text-amber-100">
                    احصل على {REGISTRATION_REWARD_COINS} عملة هدية عند تسجيل اسم طيارك!
                  </p>
                </div>
                <label htmlFor="pilot-name" className="mt-4 block text-sm font-bold text-slate-200">
                  اسم الطيار
                </label>
                <input
                  id="pilot-name"
                  type="text"
                  value={name}
                  maxLength={PILOT_NAME_MAX + 4}
                  autoComplete="off"
                  onChange={(e) => setName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void submit();
                  }}
                  placeholder="مثلاً: صقر الصحراء"
                  className="mt-1.5 w-full rounded-xl border border-slate-700 bg-[#0B1320] px-3.5 py-2.5 text-base text-white placeholder:text-slate-500 focus:border-amber-500 focus:outline-none"
                />
                <p className="mt-1.5 text-xs text-slate-400">اختر اسماً مستعاراً، لا تكتب اسمك الحقيقي.</p>
                {(touched || name.length > 0) && nameProblem && name.trim().length > 0 && (
                  <p className="mt-1 text-xs font-bold text-amber-300">{nameProblem}</p>
                )}
              </div>
            ) : (
              <div className="mt-4">
                <p className="text-sm leading-relaxed text-slate-300">
                  سجّلت اسمك على جهاز آخر؟ اكتب رمز الطيار الذي حصلت عليه لاستعادة اسمك وهداياك هنا.
                </p>
                <label htmlFor="pilot-code" className="mt-4 flex items-center gap-1.5 text-sm font-bold text-slate-200">
                  <KeyRound className="h-4 w-4 text-amber-400" />
                  <span>رمز الطيار</span>
                </label>
                <input
                  id="pilot-code"
                  type="text"
                  dir="ltr"
                  value={code}
                  maxLength={20}
                  autoComplete="off"
                  autoCapitalize="characters"
                  onChange={(e) => setCode(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void submit();
                  }}
                  placeholder="FALCON-7K2Q"
                  className="cockpit-num mt-1.5 w-full rounded-xl border border-slate-700 bg-[#0B1320] px-3.5 py-2.5 text-center text-lg tracking-widest text-white uppercase placeholder:text-slate-600 focus:border-amber-500 focus:outline-none"
                />
                <p className="mt-1.5 text-xs text-slate-400">ملاحظة: الرمز يعيد اسمك وهداياك فقط، أما تقدّم المراحل فيُنقل من «حفظ ونقل التقدم».</p>
              </div>
            )}

            {error && (
              <p role="alert" className="mt-3 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-sm font-bold text-rose-200">
                {error}
              </p>
            )}

            <button
              type="button"
              onClick={() => void submit()}
              disabled={busy || (tab === 'register' ? !!nameProblem : !codeOk)}
              className="mt-5 w-full rounded-xl bg-amber-500 px-6 py-3 text-sm font-extrabold text-slate-950 transition-colors hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {busy ? 'لحظة…' : tab === 'register' ? 'سجّل واحصل على هديتك' : 'استعادة اسمي'}
            </button>
          </>
        )}
      </div>
    </div>
  );
}
