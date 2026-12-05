import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import type { StageStat, StatsRange, StatsResponse } from '../net/apiTypes';
import { MISSIONS } from '../data/missions';
import { REGIONS } from '../data/regions';
import { UPGRADES } from '../game/upgrades';
import { getStats } from './adminApi';
import { BarList, DailyChart, SegmentedBar, SERIES } from './charts';
import { DEVICE_LABELS, fmtCompact, fmtDuration, fmtInt, fmtPct, fmtRelative, RANGE_LABELS } from './format';

const RANGES: StatsRange[] = ['today', '7d', '30d', 'all'];

const HERO_LABELS: Record<StatsRange, string> = {
  today: 'لاعبو اليوم',
  '7d': 'لاعبون في آخر 7 أيام',
  '30d': 'لاعبون في آخر 30 يوماً',
  all: 'كل اللاعبين منذ الإطلاق',
};

/** Fail kinds share the validated three-slot palette with their own legend. */
const FAIL_KINDS = [
  { key: 'crash', label: 'اصطدام', color: SERIES[1] },
  { key: 'deadline', label: 'انتهاء المهلة', color: SERIES[0] },
  { key: 'predator', label: 'حيوان مفترس', color: SERIES[2] },
] as const;

/** A Stage needs this many attempts before its win rate is trusted enough to flag it. */
const MIN_STARTS_FOR_FLAG = 5;

type SortKey = 'order' | 'hardest' | 'starts' | 'quits';

const stageTitle = new Map(MISSIONS.map((m) => [m.id, m.title]));

export function StatsTab() {
  const [range, setRange] = useState<StatsRange>('7d');
  const [data, setData] = useState<StatsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (r: StatsRange) => {
    setLoading(true);
    setError(null);
    const res = await getStats(r);
    setLoading(false);
    if (res.ok) setData(res.data);
    else if (res.status !== 401) setError(res.error === 'network' ? 'تعذّر الاتصال بالخادم.' : 'تعذّر تحميل الإحصاءات.');
  }, []);

  useEffect(() => {
    void load(range);
  }, [range, load]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="radiogroup" aria-label="الفترة" className="flex flex-wrap gap-1 rounded-xl border border-slate-700/80 bg-[#0F192A] p-1">
          {RANGES.map((r) => (
            <button
              key={r}
              type="button"
              role="radio"
              aria-checked={range === r}
              onClick={() => setRange(r)}
              className={`rounded-lg px-3.5 py-1.5 text-xs font-bold transition-colors focus-visible:outline-2 focus-visible:outline-amber-400 ${
                range === r ? 'bg-amber-500 text-[#0B1320]' : 'text-slate-300 hover:bg-slate-800'
              }`}
            >
              {RANGE_LABELS[r]}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => void load(range)}
          disabled={loading}
          className="flex items-center gap-1.5 rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-bold text-slate-300 hover:border-slate-500 disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          تحديث
        </button>
      </div>

      {error && (
        <p role="alert" className="rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-200">
          {error}
        </p>
      )}

      {!data && loading && <p className="py-16 text-center text-sm text-slate-400">جارٍ تحميل الإحصاءات…</p>}

      {data && (
        <div className={`space-y-6 transition-opacity ${loading ? 'opacity-60' : ''}`}>
          <Overview data={data} />
          <Panel title="النشاط اليومي" note="لاعبون مختلفون، وجلسات، ولاعبون يزورون اللعبة لأول مرة، لكل يوم (بتوقيت UTC).">
            <DailyChart points={data.daily} />
          </Panel>
          <StageFunnel stages={data.stages} />
          <div className="grid gap-6 lg:grid-cols-3">
            <Panel
              title="المناطق التي وصلها اللاعبون"
              note={`عدد اللاعبين الذين فتحوا كل منطقة. ${REGIONS.filter((r) => r.follows === null).map((r) => r.title).join('، ')} مفتوحة للجميع من البداية.`}
            >
              <BarList
                rows={REGIONS.filter((r) => r.follows !== null).map((r) => ({
                  key: r.id,
                  label: r.title,
                  value: data.regionsReached.find((x) => x.regionId === r.id)?.players ?? 0,
                }))}
              />
            </Panel>
            <Panel title="الاقتصاد" note="عدد مرات شراء كل ترقية في الحظيرة.">
              <p className="-mt-1 mb-4 flex items-baseline gap-2 text-xs text-slate-400">
                عملات جمعها اللاعبون
                <span className="text-xl font-extrabold text-white">{fmtCompact(data.economy.coinsEarned)}</span>
              </p>
              <BarList
                rows={UPGRADES.map((u) => ({ key: u.id, label: u.name, value: data.economy.upgradesBought[u.id] ?? 0 }))}
              />
            </Panel>
            <TwoPlayerPanel tp={data.twoPlayer} />
          </div>
          <ErrorsPanel errors={data.errors} />
        </div>
      )}
    </div>
  );
}

function Panel({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-slate-700/70 bg-[#141F32] p-4 sm:p-5">
      <h2 className="text-sm font-extrabold text-white">{title}</h2>
      {note && <p className="mt-0.5 text-xs text-slate-400">{note}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}

function Overview({ data }: { data: StatsResponse }) {
  const t = data.totals;
  const devTotal = t.devices.phone + t.devices.tablet + t.devices.desktop;
  return (
    <section aria-label="الملخص" className="grid gap-4 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,2fr)]">
      <div className="flex flex-col justify-between rounded-2xl border border-amber-500/30 bg-gradient-to-br from-[#1B2840] to-[#141F32] p-5">
        <p className="text-sm font-bold text-amber-300">{HERO_LABELS[data.range]}</p>
        <p className="mt-2 text-6xl font-extrabold leading-none text-white">{fmtCompact(t.players)}</p>
        <div className="mt-5 space-y-2">
          <SegmentedBar
            title="جدد وعائدون"
            parts={[
              { label: 'جدد', value: t.newPlayers, color: SERIES[1] },
              { label: 'عائدون', value: t.returningPlayers, color: SERIES[0] },
            ]}
          />
          <p className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-300">
            <span className="flex items-center gap-1.5">
              <span className="inline-block h-2 w-2 rounded-full" style={{ background: SERIES[1] }} />
              جدد <strong className="cockpit-num text-white">{fmtInt(t.newPlayers)}</strong>
            </span>
            <span className="flex items-center gap-1.5">
              <span className="inline-block h-2 w-2 rounded-full" style={{ background: SERIES[0] }} />
              عائدون <strong className="cockpit-num text-white">{fmtInt(t.returningPlayers)}</strong>
            </span>
          </p>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <Tile label="الجلسات" value={fmtCompact(t.sessions)} />
        <Tile label="متوسط مدة الجلسة" value={fmtDuration(t.avgSessionSec)} />
        <Tile label="طيارون مسجّلون" value={fmtCompact(t.registeredPilots)} />
        <Tile
          label="الآراء"
          value={fmtCompact(t.feedbackCount)}
          sub={t.avgRating !== null ? `متوسط التقييم ${t.avgRating.toFixed(1)} من 5` : 'لا تقييمات بعد'}
        />
        <div className="col-span-2 rounded-xl border border-slate-700/70 bg-[#141F32] p-3.5">
          <p className="text-xs text-slate-400">الأجهزة</p>
          <ul className="mt-2 grid grid-cols-3 gap-2">
            {(['phone', 'desktop', 'tablet'] as const).map((d) => (
              <li key={d}>
                <p className="text-lg font-extrabold text-white">{fmtPct(t.devices[d], devTotal)}</p>
                <p className="text-[11px] text-slate-400">
                  {DEVICE_LABELS[d]} · <span className="cockpit-num">{fmtInt(t.devices[d])}</span>
                </p>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}

function Tile({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-xl border border-slate-700/70 bg-[#141F32] p-3.5">
      <p className="text-xs text-slate-400">{label}</p>
      <p className="mt-1 text-2xl font-extrabold text-white">{value}</p>
      {sub && <p className="mt-0.5 text-[11px] text-slate-400">{sub}</p>}
    </div>
  );
}

function winRate(s: StageStat): number | null {
  return s.starts > 0 ? s.wins / s.starts : null;
}

function StageFunnel({ stages }: { stages: StageStat[] }) {
  const [sort, setSort] = useState<SortKey>('order');

  const byId = useMemo(() => new Map(stages.map((s) => [s.stageId, s])), [stages]);

  // The hardest Stages: lowest win rate among Stages with enough attempts (at most 3)
  const hardest = useMemo(() => {
    const eligible = stages.filter((s) => s.starts >= MIN_STARTS_FOR_FLAG);
    return new Set(
      eligible
        .sort((a, b) => (winRate(a) ?? 1) - (winRate(b) ?? 1))
        .slice(0, 3)
        .filter((s) => (winRate(s) ?? 1) < 0.5)
        .map((s) => s.stageId)
    );
  }, [stages]);

  const empty = (id: number): StageStat => ({
    stageId: id,
    starts: 0,
    wins: 0,
    fails: 0,
    failsByKind: { crash: 0, deadline: 0, predator: 0 },
    quits: 0,
    avgAttemptsToWin: null,
  });

  const flat = useMemo(() => {
    const all = MISSIONS.map((m) => byId.get(m.id) ?? empty(m.id));
    if (sort === 'hardest')
      // Stages with enough attempts to trust their win rate come first
      return all
        .filter((s) => s.starts > 0)
        .sort(
          (a, b) =>
            Number(b.starts >= MIN_STARTS_FOR_FLAG) - Number(a.starts >= MIN_STARTS_FOR_FLAG) ||
            (winRate(a) ?? 1) - (winRate(b) ?? 1)
        );
    if (sort === 'starts') return all.filter((s) => s.starts > 0).sort((a, b) => b.starts - a.starts);
    if (sort === 'quits') return all.filter((s) => s.quits > 0).sort((a, b) => b.quits - a.quits);
    return null;
  }, [byId, sort]);

  const SORTS: { key: SortKey; label: string }[] = [
    { key: 'order', label: 'حسب المنطقة' },
    { key: 'hardest', label: 'الأصعب أولاً' },
    { key: 'starts', label: 'الأكثر لعباً' },
    { key: 'quits', label: 'الأكثر انسحاباً' },
  ];

  return (
    <section className="rounded-2xl border border-slate-700/70 bg-[#141F32] p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-extrabold text-white">أداء المراحل</h2>
          <p className="mt-0.5 text-xs text-slate-400">
            كل محاولة تُحسب بدايةً. نسبة الفوز = الفوز ÷ المحاولات. تُعلَّم المرحلة بـ«الأصعب» بعد {MIN_STARTS_FOR_FLAG} محاولات على الأقل.
          </p>
        </div>
        <label className="flex items-center gap-2 text-xs text-slate-300">
          الترتيب
          <select
            value={sort}
            onChange={(e) => setSort(e.target.value as SortKey)}
            className="rounded-lg border border-slate-700 bg-[#0F192A] px-2.5 py-1.5 text-xs font-bold text-slate-100"
          >
            {SORTS.map((s) => (
              <option key={s.key} value={s.key}>
                {s.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-300" aria-label="أسباب الإخفاق">
        {FAIL_KINDS.map((k) => (
          <li key={k.key} className="flex items-center gap-1.5">
            <span className="inline-block h-2 w-3 rounded-full" style={{ background: k.color }} />
            {k.label}
          </li>
        ))}
      </ul>

      <div className="mt-3 overflow-x-auto">
        <table className="w-full min-w-[720px] border-separate border-spacing-0 text-xs">
          <thead>
            <tr className="text-right text-[11px] text-slate-400">
              <th className="py-2 pe-3 font-semibold">المرحلة</th>
              <th className="px-2 py-2 font-semibold">المحاولات</th>
              <th className="px-2 py-2 font-semibold">الفوز</th>
              <th className="w-36 px-2 py-2 font-semibold">نسبة الفوز</th>
              <th className="w-44 px-2 py-2 font-semibold">الإخفاق وأسبابه</th>
              <th className="px-2 py-2 font-semibold">انسحاب</th>
              <th className="px-2 py-2 font-semibold">محاولات حتى الفوز</th>
            </tr>
          </thead>
          {flat ? (
            <tbody>
              {flat.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-400">
                    لا توجد مراحل لُعبت في هذه الفترة.
                  </td>
                </tr>
              ) : (
                flat.map((s) => <StageRow key={s.stageId} s={s} hard={hardest.has(s.stageId)} />)
              )}
            </tbody>
          ) : (
            REGIONS.map((r) => (
              <tbody key={r.id}>
                <tr>
                  <th colSpan={7} className="pt-4 pb-1.5 text-right">
                    <span className="flex items-center gap-2 text-xs font-extrabold text-slate-200">
                      <span className="inline-block h-3 w-1 rounded-full" style={{ background: r.map.accent }} />
                      {r.title}
                      <span className="font-normal text-slate-500">
                        المراحل {r.firstStageId}–{r.lastStageId}
                      </span>
                    </span>
                  </th>
                </tr>
                {MISSIONS.filter((m) => m.id >= r.firstStageId && m.id <= r.lastStageId).map((m) => {
                  const s = byId.get(m.id) ?? empty(m.id);
                  return <StageRow key={m.id} s={s} hard={hardest.has(m.id)} />;
                })}
              </tbody>
            ))
          )}
        </table>
      </div>
    </section>
  );
}

function StageRow({ s, hard }: { s: StageStat; hard: boolean }) {
  const wr = winRate(s);
  const idle = s.starts === 0;
  return (
    <tr className={`${hard ? 'bg-red-500/[0.07]' : ''} ${idle ? 'text-slate-500' : 'text-slate-200'}`}>
      <td className="border-t border-slate-800 py-2 pe-3">
        <span className="flex items-center gap-2">
          <span className="cockpit-num w-6 text-slate-500">{s.stageId}</span>
          <span className="truncate">{stageTitle.get(s.stageId) ?? `المرحلة ${s.stageId}`}</span>
          {hard && (
            <span className="flex shrink-0 items-center gap-1 rounded-md bg-[#dc3c3d]/20 px-1.5 py-0.5 text-[10px] font-bold text-red-200">
              <AlertTriangle className="h-3 w-3 text-[#eb6263]" aria-hidden="true" />
              الأصعب
            </span>
          )}
        </span>
      </td>
      <td className="cockpit-num border-t border-slate-800 px-2 py-2">{idle ? '–' : fmtInt(s.starts)}</td>
      <td className="cockpit-num border-t border-slate-800 px-2 py-2">{idle ? '–' : fmtInt(s.wins)}</td>
      <td className="border-t border-slate-800 px-2 py-2">
        {wr === null ? (
          '–'
        ) : (
          <span className="flex items-center gap-2">
            <span className="h-2 flex-1 rounded-full bg-[#1d3a5f]" dir="ltr">
              <span className="block h-full rounded-full bg-[#338ced]" style={{ width: `${Math.max(2, wr * 100)}%` }} />
            </span>
            <span className="cockpit-num w-9 text-left">{Math.round(wr * 100)}%</span>
          </span>
        )}
      </td>
      <td className="border-t border-slate-800 px-2 py-2">
        {idle ? (
          '–'
        ) : (
          <span className="flex items-center gap-2">
            <span className="flex-1">
              <SegmentedBar
                title={`أسباب الإخفاق في المرحلة ${s.stageId}`}
                parts={FAIL_KINDS.map((k) => ({ label: k.label, value: s.failsByKind[k.key], color: k.color }))}
              />
            </span>
            <span className="cockpit-num w-8 text-left">{fmtInt(s.fails)}</span>
          </span>
        )}
      </td>
      <td className="cockpit-num border-t border-slate-800 px-2 py-2">{idle ? '–' : fmtInt(s.quits)}</td>
      <td className="cockpit-num border-t border-slate-800 px-2 py-2">
        {s.avgAttemptsToWin === null ? '–' : s.avgAttemptsToWin.toFixed(1)}
      </td>
    </tr>
  );
}

function TwoPlayerPanel({ tp }: { tp: StatsResponse['twoPlayer'] }) {
  const attempts = tp.roomsCreated + tp.roomsJoined + tp.roomsFailed;
  const failShare = attempts > 0 ? tp.roomsFailed / attempts : 0;
  return (
    <Panel title="اللعب الثنائي" note="غرف أُنشئت أو انضم إليها لاعب، ومحاولات فشل فيها الاتصال.">
      <dl className="grid grid-cols-3 gap-2">
        {[
          ['أُنشئت', tp.roomsCreated],
          ['انضمام', tp.roomsJoined],
          ['فشل الاتصال', tp.roomsFailed],
        ].map(([label, v]) => (
          <div key={label as string}>
            <dt className="text-[11px] text-slate-400">{label}</dt>
            <dd className="text-xl font-extrabold text-white">{fmtInt(v as number)}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-4">
        <p className="mb-1.5 flex justify-between text-xs text-slate-300">
          <span>نسبة فشل الاتصال</span>
          <span className="cockpit-num">{attempts > 0 ? `${Math.round(failShare * 100)}%` : '–'}</span>
        </p>
        <div className="h-2 rounded-full bg-[#3a2420]" dir="ltr">
          <div className="h-full rounded-full bg-[#f18a59]" style={{ width: `${failShare * 100}%` }} />
        </div>
        {failShare > 0.15 && (
          <p className="mt-2 flex items-center gap-1.5 text-[11px] text-orange-200">
            <AlertTriangle className="h-3.5 w-3.5 text-[#f18a59]" aria-hidden="true" />
            نسبة مرتفعة: قد تحتاج اللعبة إلى خادم TURN للشبكات المقيّدة.
          </p>
        )}
      </div>
    </Panel>
  );
}

function ErrorsPanel({ errors }: { errors: StatsResponse['errors'] }) {
  return (
    <Panel title="أكثر أخطاء المتصفح تكراراً" note="أخطاء JavaScript التي أرسلتها أجهزة اللاعبين، مرتبة حسب العدد.">
      {errors.length === 0 ? (
        <p className="text-sm text-slate-400">لا أخطاء في هذه الفترة.</p>
      ) : (
        <ol className="divide-y divide-slate-800">
          {errors.map((e) => (
            <li key={e.message} className="flex items-start gap-3 py-2 text-xs">
              <span className="cockpit-num w-10 shrink-0 text-left font-bold text-slate-100">×{fmtInt(e.count)}</span>
              <code className="min-w-0 flex-1 break-words text-slate-300" dir="ltr">
                {e.message}
              </code>
              <span className="shrink-0 text-slate-500">{fmtRelative(e.lastSeen)}</span>
            </li>
          ))}
        </ol>
      )}
    </Panel>
  );
}
