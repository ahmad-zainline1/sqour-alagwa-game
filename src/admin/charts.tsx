/*
 * Hand-rolled SVG charts for the Admin Dashboard (dataviz skill: 2px lines, recessive grid,
 * hover crosshair + tooltip, legend + direct end labels, a table view for every chart).
 * Series colours are the dark-mode categorical slots 1–3, validated all-pairs on the
 * panel surface #141F32 (CVD ΔE 12.8, normal-vision ΔE 19.4, all ≥ 3:1).
 */
import { useMemo, useRef, useState } from 'react';
import type { DailyPoint } from '../net/apiTypes';
import { fmtCompact, fmtDay, fmtInt } from './format';

export const SERIES = ['#338ced', '#e76624', '#00a888'] as const;
export const SURFACE = '#141F32';
const GRID = '#22314A';
const AXIS = '#3A4B66';
const INK_2 = '#93A1B8';

/* ───────────── Daily activity: three lines, one axis (all are counts) ───────────── */

const DAILY_SERIES: { key: keyof Omit<DailyPoint, 'day'>; label: string }[] = [
  { key: 'players', label: 'اللاعبون' },
  { key: 'sessions', label: 'الجلسات' },
  { key: 'newPlayers', label: 'لاعبون جدد' },
];

/** Top of the y-axis: four equal whole-number steps (1, 2, 3, 5 × 10ⁿ) that cover v. */
function niceMax(v: number): number {
  const raw = Math.max(1, v / 4);
  const pow = 10 ** Math.floor(Math.log10(raw));
  for (const m of [1, 2, 3, 5, 10]) {
    if (m * pow >= raw) return m * pow * 4;
  }
  return 40 * pow;
}

export function DailyChart({ points }: { points: DailyPoint[] }) {
  const W = 760;
  const H = 260;
  const pad = { top: 16, right: 92, bottom: 30, left: 44 };
  const plotW = W - pad.left - pad.right;
  const plotH = H - pad.top - pad.bottom;
  const wrapRef = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState<number | null>(null);

  const max = useMemo(
    () => niceMax(Math.max(1, ...points.flatMap((p) => [p.players, p.sessions, p.newPlayers]))),
    [points]
  );
  const n = points.length;
  const x = (i: number) => pad.left + (n <= 1 ? plotW / 2 : (i / (n - 1)) * plotW);
  const y = (v: number) => pad.top + plotH - (v / max) * plotH;
  const ticks = [0, max / 4, max / 2, (3 * max) / 4, max];
  const labelEvery = Math.max(1, Math.ceil(n / 7));

  const onMove = (e: React.PointerEvent<SVGRectElement>) => {
    const svg = e.currentTarget.ownerSVGElement;
    if (!svg || n === 0) return;
    const r = svg.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * W;
    const i = n <= 1 ? 0 : Math.round(((px - pad.left) / plotW) * (n - 1));
    setHover(Math.max(0, Math.min(n - 1, i)));
  };

  // Direct end labels: nudge apart only by the minimum, keep them beside their line ends
  const last = points[n - 1];
  const endLabels = last
    ? DAILY_SERIES.map((s, i) => ({ ...s, color: SERIES[i], y: y(last[s.key]), v: last[s.key] }))
        .sort((a, b) => a.y - b.y)
        .map((l, i, arr) => {
          if (i > 0 && l.y - arr[i - 1].y < 14) l.y = arr[i - 1].y + 14;
          return l;
        })
    : [];

  if (n === 0) {
    return <p className="py-10 text-center text-sm text-slate-400">لا توجد بيانات في هذه الفترة بعد.</p>;
  }

  const hp = hover !== null ? points[hover] : null;
  const tipLeftPct = hover !== null ? (x(hover) / W) * 100 : 0;

  return (
    <div ref={wrapRef} className="relative">
      <ul className="mb-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-slate-300" aria-label="مفتاح الرسم">
        {DAILY_SERIES.map((s, i) => (
          <li key={s.key} className="flex items-center gap-1.5">
            <span className="inline-block h-[3px] w-4 rounded-full" style={{ background: SERIES[i] }} />
            {s.label}
          </li>
        ))}
      </ul>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="block h-auto w-full"
        style={{ direction: 'ltr' }}
        role="img"
        aria-label="النشاط اليومي: اللاعبون والجلسات واللاعبون الجدد"
      >
        {ticks.map((t) => (
          <g key={t}>
            <line x1={pad.left} x2={pad.left + plotW} y1={y(t)} y2={y(t)} stroke={t === 0 ? AXIS : GRID} strokeWidth={1} />
            <text x={pad.left - 8} y={y(t) + 4} textAnchor="end" fontSize={11} fill={INK_2} className="cockpit-num">
              {fmtCompact(t)}
            </text>
          </g>
        ))}
        {points.map((p, i) =>
          i % labelEvery === 0 || i === n - 1 ? (
            <text key={p.day} x={x(i)} y={H - 8} textAnchor="middle" fontSize={11} fill={INK_2}>
              {fmtDay(p.day)}
            </text>
          ) : null
        )}
        {hover !== null && (
          <line x1={x(hover)} x2={x(hover)} y1={pad.top} y2={pad.top + plotH} stroke={AXIS} strokeWidth={1} />
        )}
        {DAILY_SERIES.map((s, si) => {
          const d = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(p[s.key]).toFixed(1)}`).join(' ');
          return (
            <g key={s.key}>
              {n > 1 && (
                <path d={d} fill="none" stroke={SERIES[si]} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
              )}
              {(n === 1 || hover !== null) && (
                <circle
                  cx={x(hover ?? n - 1)}
                  cy={y(points[hover ?? n - 1][s.key])}
                  r={4.5}
                  fill={SERIES[si]}
                  stroke={SURFACE}
                  strokeWidth={2}
                />
              )}
              {hover === null && n > 1 && (
                <circle cx={x(n - 1)} cy={y(last[s.key])} r={4} fill={SERIES[si]} stroke={SURFACE} strokeWidth={2} />
              )}
            </g>
          );
        })}
        {hover === null &&
          endLabels.map((l) => (
            <g key={l.key}>
              <text x={x(n - 1) + 10} y={l.y + 4} fontSize={11} fill="#E5EAF2" className="cockpit-num">
                {fmtInt(l.v)}
              </text>
              <text x={x(n - 1) + 10 + String(fmtInt(l.v)).length * 7 + 4} y={l.y + 4} fontSize={11} fill={INK_2}>
                {l.label}
              </text>
            </g>
          ))}
        <rect
          x={pad.left - 8}
          y={pad.top}
          width={plotW + 16}
          height={plotH}
          fill="transparent"
          onPointerMove={onMove}
          onPointerDown={onMove}
          onPointerLeave={() => setHover(null)}
        />
      </svg>
      {hp && (
        <div
          className="pointer-events-none absolute top-8 z-10 min-w-[150px] -translate-x-1/2 rounded-lg border border-slate-600/70 bg-[#0B1320]/95 px-3 py-2 text-xs shadow-xl"
          style={{ left: `clamp(80px, ${tipLeftPct}%, calc(100% - 80px))` }}
          dir="rtl"
        >
          <p className="mb-1 font-bold text-slate-100">{fmtDay(hp.day)}</p>
          {DAILY_SERIES.map((s, i) => (
            <p key={s.key} className="flex items-center justify-between gap-4 text-slate-300">
              <span className="flex items-center gap-1.5">
                <span className="inline-block h-2 w-2 rounded-full" style={{ background: SERIES[i] }} />
                {s.label}
              </span>
              <span className="cockpit-num text-slate-100">{fmtInt(hp[s.key])}</span>
            </p>
          ))}
        </div>
      )}
      <table className="sr-only">
        <caption>النشاط اليومي</caption>
        <thead>
          <tr>
            <th>اليوم</th>
            {DAILY_SERIES.map((s) => (
              <th key={s.key}>{s.label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {points.map((p) => (
            <tr key={p.day}>
              <td>{p.day}</td>
              {DAILY_SERIES.map((s) => (
                <td key={s.key}>{p[s.key]}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/* ───────────── Thin segmented bar: one whole split into parts (fail kinds) ───────────── */

export interface Segment {
  label: string;
  value: number;
  color: string;
}

export function SegmentedBar({ parts, title }: { parts: Segment[]; title: string }) {
  const total = parts.reduce((s, p) => s + p.value, 0);
  const shown = parts.filter((p) => p.value > 0);
  const name = `${title}: ${parts.map((p) => `${p.label} ${p.value}`).join('، ')}`;
  if (total === 0) return <div className="h-2 w-full rounded-full bg-slate-800/80" aria-label={name} role="img" />;
  return (
    <div className="flex h-2 w-full gap-[2px]" role="img" aria-label={name} title={name} dir="ltr">
      {shown.map((p) => (
        <div
          key={p.label}
          className="h-full rounded-full"
          style={{ width: `${(p.value / total) * 100}%`, background: p.color, minWidth: 4 }}
        />
      ))}
    </div>
  );
}

/* ───────────── Horizontal bars with the value at the tip (regions, upgrades) ───────────── */

export function BarList({
  rows,
  color = SERIES[0],
  unit,
}: {
  rows: { key: string | number; label: string; value: number; note?: string }[];
  color?: string;
  unit?: string;
}) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  if (rows.length === 0) return <p className="py-4 text-sm text-slate-400">لا توجد بيانات بعد.</p>;
  return (
    <ul className="space-y-2.5">
      {rows.map((r) => (
        <li key={r.key} className="grid grid-cols-[minmax(0,7.5rem)_1fr] items-center gap-3 text-xs">
          <span className="truncate text-slate-300" title={r.note ?? r.label}>
            {r.label}
          </span>
          <span className="flex items-center gap-2">
            <span className="relative h-3 flex-1">
              <span
                className="absolute inset-y-0 right-0 rounded-l-[4px]"
                style={{ width: `${(r.value / max) * 100}%`, background: color, minWidth: r.value > 0 ? 3 : 0 }}
              />
            </span>
            <span className="cockpit-num w-12 shrink-0 text-left text-slate-100">
              {fmtInt(r.value)}
              {unit ? <span className="text-slate-500"> {unit}</span> : null}
            </span>
          </span>
        </li>
      ))}
    </ul>
  );
}
