/*
 * The hidden Admin Dashboard at #/admin (docs/adr/0003). Loaded lazily from main.tsx, so
 * players never download it. Hiding it is not the protection: every call is checked by the
 * Worker, which asks GitHub who owns the pasted token and allows only listed logins.
 */
import { useCallback, useEffect, useState } from 'react';
import { BarChart3, ExternalLink, KeyRound, LogOut, MessageSquareText, Plane, Users } from 'lucide-react';
import type { AdminMe } from '../net/apiTypes';
import {
  checkToken,
  clearAdminToken,
  getAdminToken,
  getMe,
  isApiConfigured,
  setAdminToken,
  setUnauthorizedHandler,
} from './adminApi';
import { StatsTab } from './StatsTab';
import { FeedbackTab } from './FeedbackTab';
import { PilotsTab } from './PilotsTab';

type Tab = 'stats' | 'feedback' | 'pilots';

const TABS: { key: Tab; label: string; icon: typeof BarChart3 }[] = [
  { key: 'stats', label: 'الإحصاءات', icon: BarChart3 },
  { key: 'feedback', label: 'الآراء', icon: MessageSquareText },
  { key: 'pilots', label: 'الطيارون', icon: Users },
];

export default function AdminApp() {
  const [me, setMe] = useState<AdminMe | null>(null);
  const [checking, setChecking] = useState<boolean>(() => !!getAdminToken());
  const [expired, setExpired] = useState(false);
  const [tab, setTab] = useState<Tab>('stats');

  useEffect(() => {
    document.title = 'لوحة المشرف · صقور الأجواء';
    const meta = document.createElement('meta');
    meta.name = 'robots';
    meta.content = 'noindex, nofollow';
    document.head.appendChild(meta);
    return () => {
      meta.remove();
    };
  }, []);

  const signOut = useCallback((sessionExpired = false) => {
    clearAdminToken();
    setMe(null);
    setExpired(sessionExpired);
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => signOut(true));
    return () => setUnauthorizedHandler(null);
  }, [signOut]);

  // A token from earlier in this tab: check it is still good
  useEffect(() => {
    if (!getAdminToken()) return;
    let alive = true;
    void getMe().then((res) => {
      if (!alive) return;
      setChecking(false);
      if (res.ok) setMe(res.data);
      else signOut(res.status === 401);
    });
    return () => {
      alive = false;
    };
  }, [signOut]);

  if (!isApiConfigured()) {
    return (
      <Shell>
        <Card>
          <h1 className="text-xl font-extrabold text-white">لم يتم إعداد الخادم</h1>
          <p className="mt-2 text-sm leading-relaxed text-slate-300">
            هذه النسخة من اللعبة بُنيت دون عنوان الخادم (<code dir="ltr">VITE_API_URL</code>)، لذلك لا يمكن فتح لوحة المشرف منها.
          </p>
        </Card>
      </Shell>
    );
  }

  if (checking) {
    return (
      <Shell>
        <p className="py-24 text-center text-sm text-slate-400">جارٍ التحقق من الدخول…</p>
      </Shell>
    );
  }

  if (!me) {
    return (
      <Shell>
        <SignIn
          expired={expired}
          onSignedIn={(token, who) => {
            setAdminToken(token);
            setExpired(false);
            setMe(who);
          }}
        />
      </Shell>
    );
  }

  return (
    <div className="min-h-dvh bg-[#0B1320] text-slate-100" dir="rtl">
      <header className="sticky top-0 z-30 border-b border-slate-800 bg-[#0B1320]/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500/15 text-amber-400">
              <Plane className="h-5 w-5 -scale-x-100" aria-hidden="true" />
            </span>
            <div>
              <p className="text-sm font-extrabold leading-tight text-white">لوحة المشرف</p>
              <p className="text-[11px] leading-tight text-slate-400">صقور الأجواء</p>
            </div>
          </div>
          <nav aria-label="أقسام اللوحة" className="order-3 flex w-full gap-1 sm:order-none sm:w-auto sm:ms-6">
            {TABS.map((t) => {
              const Icon = t.icon;
              const active = tab === t.key;
              return (
                <button
                  key={t.key}
                  type="button"
                  aria-current={active ? 'page' : undefined}
                  onClick={() => setTab(t.key)}
                  className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold transition-colors sm:flex-none ${
                    active ? 'bg-[#1B2A44] text-amber-300' : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Icon className="h-4 w-4" aria-hidden="true" />
                  {t.label}
                </button>
              );
            })}
          </nav>
          <div className="ms-auto flex items-center gap-2.5">
            {me.avatarUrl ? (
              <img src={me.avatarUrl} alt="" className="h-8 w-8 rounded-full border border-slate-700" referrerPolicy="no-referrer" />
            ) : (
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-700 text-xs font-bold">
                {me.login.slice(0, 1).toUpperCase()}
              </span>
            )}
            <span className="hidden text-xs font-bold text-slate-200 sm:inline" dir="ltr">
              {me.login}
            </span>
            <button
              type="button"
              onClick={() => signOut(false)}
              className="flex items-center gap-1.5 rounded-lg border border-slate-700 px-2.5 py-1.5 text-xs font-bold text-slate-300 hover:border-slate-500"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              خروج
            </button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
        {tab === 'stats' && <StatsTab />}
        {tab === 'feedback' && <FeedbackTab />}
        {tab === 'pilots' && <PilotsTab />}
      </main>
    </div>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh items-center justify-center bg-[#0B1320] px-4 py-10 text-slate-100" dir="rtl">
      <div className="w-full max-w-lg">{children}</div>
    </div>
  );
}

function Card({ children }: { children: React.ReactNode }) {
  return <div className="rounded-2xl border border-slate-700/80 bg-[#141F32] p-6 shadow-2xl">{children}</div>;
}

function SignIn({
  expired,
  onSignedIn,
}: {
  expired: boolean;
  onSignedIn: (token: string, me: AdminMe) => void;
}) {
  const [token, setToken] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(expired ? 'انتهت الجلسة أو أُلغي الرمز. الصق رمزاً صالحاً للمتابعة.' : null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const t = token.trim();
    if (!t) return;
    setBusy(true);
    setError(null);
    const res = await checkToken(t);
    setBusy(false);
    if (res.ok) {
      setToken('');
      onSignedIn(t, res.data);
      return;
    }
    if (res.status === 401) setError('الرمز غير صالح');
    else if (res.status === 403) setError('هذا الحساب ليس مشرفاً');
    else if (res.error === 'network') setError('تعذّر الاتصال بالخادم. تحقق من الإنترنت وحاول مرة أخرى.');
    else setError('حدث خطأ في الخادم. حاول بعد قليل.');
  };

  return (
    <Card>
      <div className="flex items-center gap-3">
        <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-amber-500/15 text-amber-400">
          <KeyRound className="h-5 w-5" aria-hidden="true" />
        </span>
        <div>
          <h1 className="text-xl font-extrabold text-white">دخول المشرفين</h1>
          <p className="text-xs text-slate-400">صقور الأجواء</p>
        </div>
      </div>

      <p className="mt-5 text-sm leading-relaxed text-slate-300">
        ادخل برمز GitHub شخصي. يتحقق الخادم من GitHub أن الرمز يخصّ حساباً في قائمة المشرفين، ولا يحفظه. يبقى الرمز في هذا التبويب فقط ويُنسى عند إغلاقه.
      </p>

      <ol className="mt-4 list-decimal space-y-1.5 ps-5 text-xs leading-relaxed text-slate-300">
        <li>
          افتح{' '}
          <a
            href="https://github.com/settings/personal-access-tokens/new"
            target="_blank"
            rel="noreferrer noopener"
            className="inline-flex items-center gap-1 font-bold text-amber-300 underline-offset-2 hover:underline"
          >
            إنشاء رمز دقيق في GitHub
            <ExternalLink className="h-3 w-3" aria-hidden="true" />
          </a>
          .
        </li>
        <li>اختر أي مدة صلاحية.</li>
        <li>في «Repository access» اختر «Public repositories» ولا تمنح أي صلاحيات.</li>
        <li>أنشئ الرمز وانسخه والصقه هنا.</li>
      </ol>

      <form onSubmit={submit} className="mt-5 space-y-3">
        <label className="block text-xs font-bold text-slate-300">
          رمز GitHub
          <input
            type="password"
            autoComplete="off"
            spellCheck={false}
            value={token}
            onChange={(e) => setToken(e.target.value)}
            placeholder="github_pat_…"
            className="mt-1.5 w-full rounded-xl border border-slate-700 bg-[#0F192A] px-3 py-2.5 font-mono text-sm text-slate-100 placeholder:text-slate-600 focus:border-amber-400 focus:outline-none"
            dir="ltr"
          />
        </label>
        {error && (
          <p role="alert" className="rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-sm font-bold text-red-200">
            {error}
          </p>
        )}
        <button
          type="submit"
          disabled={busy || !token.trim()}
          className="w-full rounded-xl bg-amber-500 py-2.5 text-sm font-extrabold text-[#0B1320] hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-40"
        >
          {busy ? 'جارٍ التحقق…' : 'دخول'}
        </button>
      </form>
    </Card>
  );
}
