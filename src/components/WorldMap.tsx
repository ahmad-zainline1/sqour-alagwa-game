import { useEffect, useMemo, useState, type JSX } from 'react';
import {
  ArrowRight,
  CloudLightning,
  Lock,
  PlaneTakeoff,
  Sparkles,
  Star,
  Timer,
  Users,
  X,
} from 'lucide-react';
import { DIFFICULTY_LABELS } from '../data/missions';
import {
  getRegionById,
  getRegionStages,
  isRegionAvailable,
  isRegionFinished,
  isRegionOpen,
  isStageUnlocked,
  Region,
  REGIONS,
} from '../data/regions';
import { Difficulty, MissionConfig, MissionRecord } from '../types/game';

const MAP_W = 1000;
const MAP_H = 620;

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

/** n points spread evenly (by length) along a polyline; the path itself when the counts match. */
function spreadAlong(path: [number, number][], n: number): [number, number][] {
  if (n === path.length || path.length < 2) return path.slice(0, n);
  const seg: number[] = [];
  let total = 0;
  for (let i = 1; i < path.length; i++) {
    const d = Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]);
    seg.push(d);
    total += d;
  }
  const out: [number, number][] = [];
  for (let k = 0; k < n; k++) {
    let target = n === 1 ? 0 : (total * k) / (n - 1);
    let i = 0;
    while (i < seg.length - 1 && target > seg[i]) {
      target -= seg[i];
      i++;
    }
    const t = seg[i] === 0 ? 0 : Math.min(1, target / seg[i]);
    out.push([
      path[i][0] + (path[i + 1][0] - path[i][0]) * t,
      path[i][1] + (path[i + 1][1] - path[i][1]) * t,
    ]);
  }
  return out;
}

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(
    () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  );
  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (!mq) return;
    const onChange = () => setReduced(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  return reduced;
}

/* ───────────── Illustrated scenery (map units, 1000 × 620) ───────────── */

function Palm({ x, y, s = 1 }: { x: number; y: number; s?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <path d="M0 0 Q 1 -7 -1 -13" stroke="#7C5A36" strokeWidth="1.6" fill="none" />
      <path d="M-1 -13 q -6 -2 -9 3 M-1 -13 q 6 -2 9 3 M-1 -13 q -3 -5 -8 -4 M-1 -13 q 3 -5 8 -4" stroke="#2F8F4E" strokeWidth="2" fill="none" strokeLinecap="round" />
    </g>
  );
}

function Acacia({ x, y, s = 1 }: { x: number; y: number; s?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <path d="M0 0 L0 -9 M0 -6 L-4 -11 M0 -6 L4 -11" stroke="#5B4126" strokeWidth="1.6" fill="none" strokeLinecap="round" />
      <ellipse cx="0" cy="-12.5" rx="11" ry="3.4" fill="#5E7A2E" />
      <ellipse cx="-1" cy="-14" rx="7" ry="2.2" fill="#71913A" />
    </g>
  );
}

function Peak({ x, y, w, h, fill, snow = true }: { x: number; y: number; w: number; h: number; fill: string; snow?: boolean }) {
  const sx = w * 0.22;
  const sy = h * 0.28;
  return (
    <g>
      <polygon points={`${x - w / 2},${y} ${x},${y - h} ${x + w / 2},${y}`} fill={fill} />
      <polygon points={`${x},${y - h} ${x + w / 2},${y} ${x + w * 0.12},${y}`} fill="#000" opacity="0.18" />
      {snow && (
        <polygon
          points={`${x - sx},${y - h + sy} ${x},${y - h} ${x + sx},${y - h + sy} ${x + sx * 0.4},${y - h + sy * 0.75} ${x},${y - h + sy * 1.05} ${x - sx * 0.45},${y - h + sy * 0.72}`}
          fill="#EEF4F8"
        />
      )}
    </g>
  );
}

function CoastScene() {
  const land = 'M1000 352 C 950 344 902 366 862 388 C 818 412 772 416 744 446 C 716 476 726 518 750 548 C 772 576 760 600 768 620 L 1000 620 Z';
  return (
    <g>
      <path d={land} fill="none" stroke="#1E7A8C" strokeWidth="16" opacity="0.45" strokeLinejoin="round" />
      <path d={land} fill="#E6CF94" />
      <path d="M1000 366 C 952 360 908 380 870 400 C 828 422 786 428 760 454 C 736 480 744 516 766 544 C 786 570 778 600 784 620 L 1000 620 Z" fill="#4E8D50" />
      <path d="M1000 430 C 950 420 900 450 880 480 C 900 470 950 470 1000 480 Z" fill="#43804A" />
      {/* Home airfield */}
      <g transform="rotate(-8 900 480)">
        <rect x="846" y="472" width="112" height="14" rx="2" fill="#3A4150" />
        {[858, 876, 894, 912, 930].map((x) => (
          <rect key={x} x={x} y="478" width="9" height="2" fill="#F8FAFC" opacity="0.85" />
        ))}
      </g>
      <rect x="944" y="446" width="22" height="14" rx="2" fill="#B0BAC6" />
      <path d="M944 446 Q 955 436 966 446 Z" fill="#8D99A8" />
      {/* Lighthouse */}
      <rect x="762" y="438" width="5" height="16" fill="#F1F5F9" />
      <rect x="762" y="443" width="5" height="3" fill="#DC2626" />
      <circle cx="764.5" cy="436" r="2.6" fill="#FDE68A" />
      {/* Aircraft carrier offshore */}
      <g transform="translate(724 600)">
        <path d="M-34 0 L30 0 L38 -7 L-38 -7 Z" fill="#64748B" />
        <rect x="-36" y="-9" width="72" height="3" fill="#475569" />
        <rect x="14" y="-16" width="7" height="7" fill="#94A3B8" />
        <path d="M-40 4 Q -20 8 0 4 T 40 4" stroke="#7DD3FC" strokeWidth="1.2" fill="none" opacity="0.5" />
      </g>
      <Palm x={980} y={560} />
      <Palm x={820} y={580} s={0.9} />
    </g>
  );
}

function Island({ x, y, rx, ry }: { x: number; y: number; rx: number; ry: number }) {
  return (
    <g>
      <ellipse cx={x} cy={y} rx={rx + 7} ry={ry + 5} fill="#1E7A8C" opacity="0.45" />
      <ellipse cx={x} cy={y} rx={rx} ry={ry} fill="#E9D29A" />
      <ellipse cx={x - rx * 0.08} cy={y - ry * 0.12} rx={rx * 0.68} ry={ry * 0.62} fill="#3E9A62" />
    </g>
  );
}

function ArchipelagoScene() {
  return (
    <g>
      <Island x={668} y={548} rx={30} ry={15} />
      <Island x={630} y={500} rx={22} ry={12} />
      <Island x={588} y={543} rx={26} ry={13} />
      <Island x={548} y={494} rx={24} ry={13} />
      <Island x={508} y={537} rx={22} ry={12} />
      <Island x={496} y={478} rx={18} ry={10} />
      <Island x={612} y={464} rx={9} ry={5} />
      <Island x={540} y={575} rx={10} ry={5} />
      {/* Hospital strip */}
      <rect x="652" y="545" width="30" height="5" rx="1" fill="#3A4150" />
      <rect x="688" y="538" width="9" height="9" rx="1.5" fill="#F8FAFC" />
      <path d="M692.5 540 v5 M690 542.5 h5" stroke="#DC2626" strokeWidth="1.6" />
      {/* Life raft */}
      <g transform="translate(624 582)">
        <ellipse cx="0" cy="0" rx="7" ry="3.4" fill="#F97316" />
        <ellipse cx="0" cy="0" rx="4" ry="1.6" fill="#FDBA74" />
      </g>
      <Palm x={636} y={496} s={0.8} />
      <Palm x={548} y={490} s={0.8} />
      <Palm x={504} y={534} s={0.7} />
    </g>
  );
}

function StormScene() {
  const land = 'M528 334 C 512 282 540 212 590 182 C 640 152 712 160 752 202 C 792 244 782 312 742 342 C 702 370 556 376 528 334 Z';
  return (
    <g>
      <path d={land} fill="none" stroke="#1E7A8C" strokeWidth="14" opacity="0.4" />
      <path d={land} fill="#4B6355" />
      <Peak x={580} y={300} w={70} h={74} fill="#5F6E78" />
      <Peak x={640} y={318} w={90} h={98} fill="#55636E" />
      <Peak x={712} y={300} w={74} h={80} fill="#61707A" />
      <Peak x={676} y={232} w={60} h={52} fill="#6A7882" snow={false} />
      {/* Valley floor with a winding river */}
      <path d="M545 330 C 600 320 650 340 735 326" stroke="#3B82A0" strokeWidth="4" fill="none" opacity="0.8" />
      {/* Storm clouds, rain and lightning */}
      <g opacity="0.92">
        <ellipse cx="606" cy="196" rx="40" ry="16" fill="#2A3242" />
        <ellipse cx="650" cy="184" rx="46" ry="20" fill="#232A38" />
        <ellipse cx="698" cy="198" rx="38" ry="15" fill="#2A3242" />
        <ellipse cx="652" cy="200" rx="58" ry="12" fill="#1D2330" />
      </g>
      {[592, 612, 632, 676, 696, 716].map((x, i) => (
        <path key={x} d={`M${x} ${212 + (i % 2) * 4} l -6 18`} stroke="#93C5FD" strokeWidth="1.4" opacity="0.55" strokeLinecap="round" />
      ))}
      <path d="M654 204 L 646 224 L 656 224 L 646 248" stroke="#FDE047" strokeWidth="2.6" fill="none" strokeLinejoin="round" strokeLinecap="round" />
    </g>
  );
}

function EndsScene() {
  const land = 'M268 82 C 318 60 420 62 470 100 C 506 128 496 202 466 230 C 432 262 330 260 290 234 C 252 208 240 110 268 82 Z';
  return (
    <g>
      <defs>
        <clipPath id="wm-ends-land">
          <path d={land} />
        </clipPath>
      </defs>
      <path d={land} fill="none" stroke="#1E7A8C" strokeWidth="14" opacity="0.4" />
      <g clipPath="url(#wm-ends-land)">
        <rect x="240" y="50" width="280" height="230" fill="#8A7A5C" />
        {/* Polar ice */}
        <path d="M240 50 L 372 50 C 360 92 330 118 300 160 L 240 172 Z" fill="#DCEBF5" />
        <path d="M262 110 l 18 -8 l 10 12 l -16 6 Z M300 80 l 14 -4 l 6 10 l -14 4 Z" fill="#B9D4E6" />
        {/* Canyon */}
        <path d="M260 190 C 300 200 340 196 380 214 L 380 280 L 240 280 Z" fill="#C2552B" />
        <path d="M266 206 C 300 214 340 212 376 228" stroke="#8E3A1C" strokeWidth="3" fill="none" />
        <path d="M262 222 C 300 230 330 228 372 244" stroke="#E07A45" strokeWidth="2" fill="none" />
      </g>
      {/* Volcano */}
      <polygon points="376,150 410,96 422,96 458,150" fill="#5B4636" />
      <polygon points="410,96 422,96 418,110 414,108" fill="#F97316" />
      <path d="M416 94 q -8 -12 2 -20 q 10 -8 4 -20" stroke="#9CA3AF" strokeWidth="5" fill="none" opacity="0.45" strokeLinecap="round" />
      <path d="M414 110 q 6 14 -2 30" stroke="#EF4444" strokeWidth="2" fill="none" opacity="0.8" />
      {/* Skyscrapers */}
      <rect x="426" y="222" width="54" height="8" rx="3" fill="#4E5B6E" />
      {[
        [432, 192, 9, 34],
        [444, 182, 10, 44],
        [457, 196, 8, 30],
        [468, 188, 9, 38],
      ].map(([x, y, w, h]) => (
        <g key={x}>
          <rect x={x} y={y} width={w} height={h} fill="#94A3B8" />
          <rect x={x + 2} y={y + 4} width={2} height={2} fill="#FDE68A" />
          <rect x={x + 5} y={y + 10} width={2} height={2} fill="#FDE68A" />
          <rect x={x + 2} y={y + 18} width={2} height={2} fill="#FDE68A" />
        </g>
      ))}
    </g>
  );
}

function PeakScene() {
  const land = 'M0 148 C 60 138 152 150 222 190 C 264 214 270 300 242 340 C 212 382 92 388 40 362 C 16 350 0 342 0 332 Z';
  return (
    <g>
      <path d={land} fill="none" stroke="#1E7A8C" strokeWidth="14" opacity="0.4" />
      <path d={land} fill="#5E5A52" />
      <Peak x={64} y={330} w={80} h={70} fill="#6E6A62" />
      <Peak x={214} y={334} w={70} h={64} fill="#706B63" />
      <Peak x={150} y={330} w={150} h={176} fill="#827C73" />
      {/* Fortress on the summit */}
      <g transform="translate(150 158)">
        <rect x="-14" y="-10" width="28" height="12" fill="#A8A29E" />
        <rect x="-18" y="-18" width="8" height="20" fill="#B8B2AD" />
        <rect x="10" y="-18" width="8" height="20" fill="#B8B2AD" />
        <path d="M-18 -18 h2 v-3 h2 v3 h2 v-3 h2 v3 M10 -18 h2 v-3 h2 v3 h2 v-3 h2 v3" stroke="#B8B2AD" strokeWidth="1.5" fill="none" />
        <path d="M14 -18 v-10" stroke="#57534E" strokeWidth="1" />
        <path d="M14 -28 l 9 3 l -9 3 Z" fill="#FBBF24" />
        <rect x="-3" y="-4" width="6" height="6" rx="3" fill="#44403C" />
      </g>
    </g>
  );
}

function SavannaScene() {
  const land = 'M178 402 C 228 372 340 368 410 398 C 452 416 452 502 422 532 C 382 572 238 574 198 542 C 158 510 150 430 178 402 Z';
  return (
    <g>
      <path d={land} fill="none" stroke="#1E7A8C" strokeWidth="14" opacity="0.4" />
      <path d={land} fill="#C9A44A" />
      <path d="M196 420 C 250 396 330 392 396 416 C 360 430 260 440 196 420 Z" fill="#B8933E" />
      <path d="M188 488 C 230 470 270 498 300 530 C 330 560 380 540 432 520" stroke="#2F7FB0" strokeWidth="7" fill="none" strokeLinecap="round" />
      <path d="M188 488 C 230 470 270 498 300 530 C 330 560 380 540 432 520" stroke="#7DC3E8" strokeWidth="1.6" fill="none" opacity="0.6" strokeLinecap="round" />
      {[
        [256, 452],
        [340, 470],
        [372, 418],
        [212, 520],
        [404, 508],
        [300, 410],
      ].map(([x, y]) => (
        <Acacia key={`${x}-${y}`} x={x} y={y} />
      ))}
      {/* Grass tufts */}
      {[
        [232, 430],
        [282, 476],
        [330, 440],
        [388, 470],
        [250, 540],
      ].map(([x, y]) => (
        <path key={`g${x}`} d={`M${x} ${y} l -2 -5 M${x} ${y} l 0 -6 M${x} ${y} l 2 -5`} stroke="#8C6E2A" strokeWidth="1.2" strokeLinecap="round" />
      ))}
      {/* Paw prints */}
      <g fill="#7A5C24" opacity="0.6">
        <circle cx="318" cy="506" r="2.2" />
        <circle cx="315" cy="502" r="0.9" />
        <circle cx="318" cy="501" r="0.9" />
        <circle cx="321" cy="502" r="0.9" />
      </g>
    </g>
  );
}

const SCENES: Record<Region['map']['scene'], () => JSX.Element> = {
  coast: CoastScene,
  archipelago: ArchipelagoScene,
  storm: StormScene,
  ends: EndsScene,
  peak: PeakScene,
  savanna: SavannaScene,
};

/** Flight paths between Regions: [from, to, control point]. */
const ROUTES: { from: number; to: number; via: [number, number] }[] = [
  { from: 1, to: 2, via: [690, 548] },
  { from: 2, to: 3, via: [670, 398] },
  { from: 3, to: 4, via: [520, 168] },
  { from: 4, to: 5, via: [250, 160] },
  { from: 2, to: 6, via: [450, 532] },
];

/* ───────────── World Map ───────────── */

interface WorldMapProps {
  records: Record<number, MissionRecord>;
  onStartStage: (stageId: number) => void;
  /** Regions just opened by a win; their badges glow and a note announces them. */
  newRegionIds?: number[];
  onDismissNewRegions?: () => void;
  /** Region to zoom into when the map first shows. */
  initialFocusRegionId?: number | null;
}

type RegionStatus = 'open' | 'finished' | 'locked' | 'soon';

export function WorldMap({
  records,
  onStartStage,
  newRegionIds = [],
  onDismissNewRegions,
  initialFocusRegionId = null,
}: WorldMapProps) {
  const reducedMotion = usePrefersReducedMotion();
  const [focusId, setFocusId] = useState<number | null>(initialFocusRegionId);
  const [selectedStageId, setSelectedStageId] = useState<number | null>(null);
  // Pins appear once the zoom has settled, so they don't slide across the map
  const [settled, setSettled] = useState(true);

  const statusOf = useMemo(() => {
    const map = new Map<number, RegionStatus>();
    for (const r of REGIONS) {
      map.set(
        r.id,
        !isRegionAvailable(r)
          ? 'soon'
          : !isRegionOpen(records, r)
          ? 'locked'
          : isRegionFinished(records, r.id)
          ? 'finished'
          : 'open'
      );
    }
    return map;
  }, [records]);

  const focused = focusId !== null ? getRegionById(focusId) ?? null : null;
  const focusedStages = useMemo(() => (focused ? getRegionStages(focused) : []), [focused]);
  const pins = useMemo(
    () => (focused ? spreadAlong(focused.map.stagePath, focusedStages.length) : []),
    [focused, focusedStages.length]
  );

  const focusRegion = (id: number | null) => {
    setFocusId(id);
    setSelectedStageId(null);
    if (!reducedMotion) {
      setSettled(false);
    }
  };

  useEffect(() => {
    if (settled) return;
    const t = window.setTimeout(() => setSettled(true), 620);
    return () => window.clearTimeout(t);
  }, [settled]);

  useEffect(() => {
    if (focusId === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') focusRegion(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [focusId]);

  // The Stage shown in the card: the one tapped, else the next one to play in this Region
  const cardStage: MissionConfig | null = useMemo(() => {
    if (!focused || focusedStages.length === 0) return null;
    const picked = focusedStages.find((m) => m.id === selectedStageId);
    if (picked) return picked;
    return (
      focusedStages.find((m) => !records[m.id]?.completed && isStageUnlocked(records, m.id)) ??
      focusedStages[0]
    );
  }, [focused, focusedStages, selectedStageId, records]);

  const zoom = focused ? focused.map.zoom : 1;
  const tx = focused ? MAP_W / 2 - focused.map.center[0] * zoom : 0;
  const ty = focused ? MAP_H / 2 - focused.map.center[1] * zoom : 0;
  const toPct = (p: [number, number]) => ({
    left: `${((p[0] * zoom + tx) / MAP_W) * 100}%`,
    top: `${((p[1] * zoom + ty) / MAP_H) * 100}%`,
  });

  const anchorOf = (id: number) => getRegionById(id)!.map.anchor;
  const newRegions = newRegionIds.map((id) => getRegionById(id)).filter((r): r is Region => Boolean(r));

  return (
    <div>
      {newRegions.length > 0 && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-500/50 bg-amber-500/10 px-4 py-3">
          <div className="flex items-center gap-2.5 text-sm font-bold text-amber-100">
            <Sparkles className="h-5 w-5 shrink-0 text-amber-400" />
            <span>
              {newRegions.length > 1 ? 'مناطق جديدة مفتوحة' : 'منطقة جديدة مفتوحة'}:{' '}
              {newRegions.map((r) => r.title).join(' و')}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                focusRegion(newRegions[0].id);
                onDismissNewRegions?.();
              }}
              className="rounded-xl bg-amber-500 px-4 py-2 text-xs font-extrabold text-slate-950 hover:bg-amber-400"
            >
              اذهب إلى {newRegions[0].title}
            </button>
            <button
              type="button"
              onClick={onDismissNewRegions}
              aria-label="إغلاق التنبيه"
              className="flex h-8 w-8 items-center justify-center rounded-lg text-amber-200/80 hover:bg-amber-500/20 hover:text-amber-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* The map: one SVG drawing that zooms, with HTML badges and pins laid over it */}
      <div
        className="relative mx-auto overflow-hidden rounded-2xl border border-slate-700/80 bg-[#0C2235] shadow-[0_20px_60px_-30px_rgba(0,0,0,0.9)]"
        style={{ width: `min(100%, calc(74dvh * ${MAP_W / MAP_H}))`, aspectRatio: `${MAP_W} / ${MAP_H}` }}
      >
        <svg
          viewBox={`0 0 ${MAP_W} ${MAP_H}`}
          className="absolute inset-0 h-full w-full select-none"
          role="img"
          aria-label="خريطة العالم ومناطق المراحل"
        >
          <defs>
            <radialGradient id="wm-sea" cx="55%" cy="45%" r="75%">
              <stop offset="0%" stopColor="#13405A" />
              <stop offset="65%" stopColor="#0E2E45" />
              <stop offset="100%" stopColor="#0A1C2C" />
            </radialGradient>
            <filter id="wm-locked">
              <feColorMatrix type="saturate" values="0.12" />
              <feComponentTransfer>
                <feFuncR type="linear" slope="0.62" />
                <feFuncG type="linear" slope="0.62" />
                <feFuncB type="linear" slope="0.7" />
              </feComponentTransfer>
            </filter>
            <pattern id="wm-waves" width="46" height="30" patternUnits="userSpaceOnUse">
              <path d="M2 16 q 5 -4 10 0 t 10 0" stroke="#3B7A97" strokeWidth="1" fill="none" opacity="0.35" />
            </pattern>
          </defs>

          <g
            style={{
              transform: `translate(${tx}px, ${ty}px) scale(${zoom})`,
              transformOrigin: '0 0',
              transition: reducedMotion ? 'none' : 'transform 600ms cubic-bezier(0.22, 0.7, 0.2, 1)',
            }}
          >
            <rect x={-MAP_W} y={-MAP_H} width={MAP_W * 3} height={MAP_H * 3} fill="url(#wm-sea)" />
            <rect x={-MAP_W} y={-MAP_H} width={MAP_W * 3} height={MAP_H * 3} fill="url(#wm-waves)" />
            {/* Chart grid, like a pilot's navigation map */}
            <g stroke="#5B8BA8" strokeWidth="0.5" opacity="0.18">
              {[100, 200, 300, 400, 500, 600, 700, 800, 900].map((x) => (
                <line key={`v${x}`} x1={x} y1={-MAP_H} x2={x} y2={MAP_H * 2} />
              ))}
              {[100, 200, 300, 400, 500].map((y) => (
                <line key={`h${y}`} x1={-MAP_W} y1={y} x2={MAP_W * 2} y2={y} />
              ))}
            </g>

            {REGIONS.map((r) => {
              const Scene = SCENES[r.map.scene];
              const status = statusOf.get(r.id);
              const dim = status === 'locked' || status === 'soon';
              return (
                <g key={r.id} filter={dim ? 'url(#wm-locked)' : undefined}>
                  <Scene />
                </g>
              );
            })}

            {/* Flight paths between Regions */}
            {ROUTES.map(({ from, to, via }) => {
              const a = anchorOf(from);
              const b = anchorOf(to);
              const open = statusOf.get(to) === 'open' || statusOf.get(to) === 'finished';
              return (
                <path
                  key={`${from}-${to}`}
                  d={`M${a[0]} ${a[1]} Q ${via[0]} ${via[1]} ${b[0]} ${b[1]}`}
                  fill="none"
                  stroke={open ? '#FBBF24' : '#94A3B8'}
                  strokeWidth={2.6}
                  strokeDasharray="2 9"
                  strokeLinecap="round"
                  opacity={focused ? 0.25 : open ? 0.95 : 0.5}
                />
              );
            })}

            {/* The trail between the focused Region's Stages */}
            {focused && pins.length > 1 && (
              <g>
                {pins.slice(1).map((p, i) => {
                  const done = Boolean(records[focusedStages[i].id]?.completed);
                  return (
                    <line
                      key={i}
                      x1={pins[i][0]}
                      y1={pins[i][1]}
                      x2={p[0]}
                      y2={p[1]}
                      stroke={done ? '#FBBF24' : '#F8FAFC'}
                      strokeWidth={done ? 1.6 : 1.1}
                      strokeDasharray={done ? undefined : '1.5 3.5'}
                      strokeLinecap="round"
                      opacity={done ? 0.95 : 0.6}
                    />
                  );
                })}
              </g>
            )}
          </g>
        </svg>

        {/* Overview: one badge per Region */}
        {!focused &&
          REGIONS.map((r) => {
            const status = statusOf.get(r.id)!;
            const stages = getRegionStages(r);
            const done = stages.filter((m) => records[m.id]?.completed).length;
            const isNew = newRegionIds.includes(r.id);
            return (
              <button
                key={r.id}
                type="button"
                onClick={() => focusRegion(r.id)}
                style={toPct(r.map.label)}
                className={`absolute flex -translate-x-1/2 -translate-y-1/2 items-center gap-1.5 whitespace-nowrap rounded-full border px-2 py-1 text-[10px] font-extrabold shadow-lg transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300 sm:px-3 sm:py-1.5 sm:text-sm ${
                  status === 'locked' || status === 'soon'
                    ? 'border-slate-600/70 bg-[#0B1320]/85 text-slate-400 hover:text-slate-200'
                    : 'border-white/25 bg-[#0B1320]/90 text-white hover:border-amber-400'
                }`}
              >
                {isNew && !reducedMotion && (
                  <span className="pointer-events-none absolute inset-0 animate-ping rounded-full border-2 border-amber-400" />
                )}
                {status === 'locked' || status === 'soon' ? (
                  <Lock className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
                ) : (
                  <span
                    className="h-2 w-2 shrink-0 rounded-full sm:h-2.5 sm:w-2.5"
                    style={{ backgroundColor: r.map.accent }}
                  />
                )}
                <span>{r.title}</span>
                {status === 'soon' ? (
                  <span className="text-amber-300/90">قريباً</span>
                ) : (
                  <span className="cockpit-num font-bold text-slate-300">
                    {done}/{stages.length}
                  </span>
                )}
              </button>
            );
          })}

        {/* Focused: back button, and one pin per Stage */}
        {focused && (
          <>
            <button
              type="button"
              onClick={() => focusRegion(null)}
              className="absolute right-2 top-2 z-10 flex items-center gap-1.5 rounded-xl border border-white/20 bg-[#0B1320]/90 px-3 py-2 text-xs font-extrabold text-white shadow-lg hover:border-amber-400 focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-300 sm:right-3 sm:top-3"
            >
              <ArrowRight className="h-4 w-4" />
              <span>خريطة العالم</span>
            </button>
            <div className="pointer-events-none absolute left-2 top-2 z-10 rounded-xl bg-[#0B1320]/80 px-3 py-2 text-xs font-extrabold text-white sm:left-3 sm:top-3 sm:text-sm">
              {focused.title}
            </div>
            {statusOf.get(focused.id) === 'soon' && (
              <div className="absolute inset-x-0 bottom-3 mx-auto w-fit rounded-xl bg-[#0B1320]/90 px-4 py-2 text-sm font-extrabold text-amber-300">
                مراحل هذه المنطقة قريباً
              </div>
            )}
            {focusedStages.map((m, i) => {
              const record = records[m.id];
              const unlocked = isStageUnlocked(records, m.id);
              const selected = cardStage?.id === m.id;
              const isNext = unlocked && !record?.completed;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setSelectedStageId(m.id)}
                  aria-label={`المرحلة ${m.id}: ${m.title}${unlocked ? '' : ' (مقفلة)'}`}
                  aria-pressed={selected}
                  style={{
                    ...toPct(pins[i]),
                    transitionDelay: settled ? `${i * 40}ms` : '0ms',
                  }}
                  className={`absolute z-[5] flex -translate-x-1/2 -translate-y-1/2 flex-col items-center transition-opacity duration-300 focus-visible:outline-none ${
                    settled ? 'opacity-100' : 'pointer-events-none opacity-0'
                  }`}
                >
                  <span
                    className={`relative flex h-8 w-8 items-center justify-center rounded-full border-2 text-xs font-extrabold shadow-lg sm:h-10 sm:w-10 sm:text-sm ${
                      record?.completed
                        ? 'border-amber-200 bg-amber-500 text-slate-950'
                        : unlocked
                        ? 'border-amber-400 bg-white text-slate-900'
                        : 'border-slate-500 bg-slate-800/95 text-slate-400'
                    } ${selected ? 'ring-4 ring-white/70' : ''}`}
                  >
                    {isNext && !reducedMotion && (
                      <span className="pointer-events-none absolute inset-0 animate-ping rounded-full border-2 border-amber-400" />
                    )}
                    {unlocked ? (
                      <span className="cockpit-num">{m.id}</span>
                    ) : (
                      <Lock className="h-3.5 w-3.5" />
                    )}
                  </span>
                  {record?.completed && (
                    <span className="mt-0.5 flex rounded-full bg-[#0B1320]/80 px-1 py-0.5">
                      {[1, 2, 3].map((s) => (
                        <Star
                          key={s}
                          className={`h-2.5 w-2.5 ${
                            s <= record.bestStars ? 'fill-amber-400 text-amber-400' : 'text-slate-600'
                          }`}
                        />
                      ))}
                    </span>
                  )}
                </button>
              );
            })}
          </>
        )}
      </div>

      {/* Region strip: every Region with its progress; also the way in on small screens */}
      <div className="mt-4 flex gap-2 overflow-x-auto pb-1">
        {REGIONS.map((r) => {
          const status = statusOf.get(r.id)!;
          const stages = getRegionStages(r);
          const done = stages.filter((m) => records[m.id]?.completed).length;
          const active = focusId === r.id;
          return (
            <button
              key={r.id}
              type="button"
              onClick={() => focusRegion(active ? null : r.id)}
              aria-pressed={active}
              className={`flex min-w-[8.5rem] shrink-0 flex-col gap-1.5 rounded-xl border px-3 py-2 text-right transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-300 ${
                active
                  ? 'border-amber-400 bg-amber-500/10'
                  : 'border-slate-700/80 bg-[#141F32]/90 hover:border-slate-500'
              }`}
            >
              <span className="flex items-center justify-between gap-2 text-xs font-extrabold text-white">
                <span>{r.title}</span>
                {status === 'locked' || status === 'soon' ? (
                  <Lock className="h-3 w-3 text-slate-500" />
                ) : status === 'finished' ? (
                  <Star className="h-3 w-3 fill-amber-400 text-amber-400" />
                ) : null}
              </span>
              <span className="h-1 w-full overflow-hidden rounded-full bg-slate-800">
                <span
                  className="block h-full rounded-full"
                  style={{
                    width: `${stages.length ? (done / stages.length) * 100 : 0}%`,
                    backgroundColor: r.map.accent,
                  }}
                />
              </span>
              <span className="text-[11px] font-semibold text-slate-400">
                {status === 'soon' ? 'قريباً' : `${done}/${stages.length} مراحل`}
              </span>
            </button>
          );
        })}
      </div>

      {/* Focused Region: its story and the Stage card */}
      {focused && (
        <div className="mt-4 grid gap-4 lg:grid-cols-5">
          <div className="lg:col-span-2">
            <h3 className="text-lg font-extrabold text-white">منطقة {focused.title}</h3>
            <p className="mt-1 text-sm leading-relaxed text-slate-300">{focused.subtitle}</p>
            {statusOf.get(focused.id) === 'locked' && focused.follows !== null && (
              <p className="mt-3 flex items-center gap-2 text-xs font-bold text-slate-400">
                <Lock className="h-3.5 w-3.5" />
                <span>أكمل كل مراحل منطقة {getRegionById(focused.follows)?.title} لفتح هذه المنطقة.</span>
              </p>
            )}
            {statusOf.get(focused.id) === 'soon' && (
              <p className="mt-3 text-xs font-bold text-amber-300">
                هذه المنطقة قيد الإنشاء، وستُفتح مراحلها في تحديث قادم.
              </p>
            )}
            {!focused.twoPlayer && statusOf.get(focused.id) !== 'soon' && (
              <p className="mt-3 text-xs text-slate-400">مراحل هذه المنطقة للاعب واحد فقط حالياً.</p>
            )}
          </div>

          {cardStage && (
            <StageCard
              mission={cardStage}
              record={records[cardStage.id]}
              unlocked={isStageUnlocked(records, cardStage.id)}
              isFirstInRegion={focusedStages[0]?.id === cardStage.id}
              onStart={() => onStartStage(cardStage.id)}
            />
          )}
        </div>
      )}
    </div>
  );
}

function StageCard({
  mission,
  record,
  unlocked,
  isFirstInRegion,
  onStart,
}: {
  mission: MissionConfig;
  record: MissionRecord | undefined;
  unlocked: boolean;
  isFirstInRegion: boolean;
  onStart: () => void;
}) {
  const survivors = getSurvivorCount(mission);
  const weather = hasWeather(mission);
  return (
    <article
      className={`flex flex-col justify-between rounded-2xl border p-5 lg:col-span-3 ${
        unlocked ? 'border-slate-700/80 bg-[#141F32]/95' : 'border-slate-800/80 bg-[#101928]/80'
      }`}
    >
      <div>
        <div className="flex items-center justify-between gap-2 text-xs font-semibold">
          <div className="flex flex-wrap items-center gap-2 text-slate-400">
            <span className={DIFFICULTY_COLORS[mission.difficulty]}>{DIFFICULTY_LABELS[mission.difficulty]}</span>
            <span aria-hidden="true">·</span>
            <span>{mission.objectives.length} أهداف</span>
            <span aria-hidden="true">·</span>
            <span>{mission.maxAttempts} محاولات</span>
          </div>
          <div className="flex items-center gap-0.5" aria-label={`أفضل نتيجة: ${record?.bestStars ?? 0} من 3 نجوم`}>
            {[1, 2, 3].map((s) => (
              <Star
                key={s}
                className={`h-4 w-4 ${
                  s <= (record?.bestStars ?? 0) ? 'fill-amber-400 text-amber-400' : 'text-slate-700'
                }`}
              />
            ))}
          </div>
        </div>

        <h3 className="mt-2.5 text-xl font-extrabold text-white">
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

        <p className="mt-2 max-w-prose text-sm leading-relaxed text-slate-300">{mission.briefing}</p>
      </div>

      <div className="mt-5 flex items-center justify-between gap-3 border-t border-slate-800 pt-4">
        <div className="text-xs text-slate-400">
          {record?.completed ? (
            <span>
              أفضل نتيجة:{' '}
              <strong className="cockpit-num text-slate-100">{record.bestScore.toLocaleString('en-US')}</strong>
            </span>
          ) : (
            <span>
              حد الهبوط:{' '}
              <strong className="cockpit-num text-slate-200">{mission.maxSafeLandingSpeed} كم/س</strong>
            </span>
          )}
        </div>

        {unlocked ? (
          <button
            type="button"
            onClick={onStart}
            className="flex h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl bg-amber-500 px-5 text-sm font-extrabold text-slate-950 transition-colors hover:bg-amber-400 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300"
          >
            <PlaneTakeoff className="h-4 w-4" />
            <span>{record?.completed ? 'إعادة اللعب' : 'ابدأ المرحلة'}</span>
          </button>
        ) : (
          <span className="flex h-11 items-center gap-1.5 whitespace-nowrap text-xs font-bold text-slate-500">
            <Lock className="h-3.5 w-3.5" />
            <span>{isFirstInRegion ? 'المنطقة مقفلة' : 'أكمل المرحلة السابقة'}</span>
          </span>
        )}
      </div>
    </article>
  );
}
