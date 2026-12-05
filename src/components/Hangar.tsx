import { useState } from 'react';
import { ArrowRight, Check, Lock } from 'lucide-react';
import { PlayerSaveData, UpgradeId } from '../types/game';
import { getNextUpgradePrice, MAX_UPGRADE_LEVEL, UPGRADES } from '../game/upgrades';
import { flightAudio } from '../utils/audio';

interface HangarProps {
  saveData: PlayerSaveData;
  onPurchase: (id: UpgradeId) => void;
  onBack: () => void;
}

/** The Hangar: spend Coins on permanent Upgrades (see CONTEXT.md). */
export function Hangar({ saveData, onPurchase, onBack }: HangarProps) {
  const [justBought, setJustBought] = useState<UpgradeId | null>(null);
  const totalLevels = UPGRADES.length * MAX_UPGRADE_LEVEL;
  const ownedLevels = UPGRADES.reduce((sum, u) => sum + (saveData.upgrades[u.id] ?? 0), 0);

  const buy = (id: UpgradeId) => {
    const price = getNextUpgradePrice(saveData.upgrades, id);
    if (price == null || saveData.coins < price) return;
    flightAudio.playPurchase();
    onPurchase(id);
    setJustBought(id);
    window.setTimeout(() => setJustBought((prev) => (prev === id ? null : prev)), 1200);
  };

  return (
    <div className="relative min-h-dvh w-full overflow-x-hidden bg-[#0B1320] text-slate-100">
      <div className="pointer-events-none fixed inset-0 z-0 bg-[radial-gradient(ellipse_at_top,rgba(250,204,21,0.10),transparent_60%)]" />
      <div className="relative z-10 mx-auto flex min-h-dvh max-w-4xl flex-col px-4 pb-12 sm:px-6">
        <header className="flex items-center justify-between gap-4 border-b border-slate-800/90 py-4">
          <button
            type="button"
            onClick={onBack}
            className="flex h-10 items-center gap-1.5 rounded-xl border border-slate-700 bg-[#141F32]/90 px-3.5 text-xs font-bold text-slate-200 transition-colors hover:border-slate-500 whitespace-nowrap"
          >
            <ArrowRight className="h-4 w-4" />
            <span>رجوع</span>
          </button>
          <h1 className="text-lg font-extrabold text-white sm:text-xl">حظيرة الطائرات</h1>
          <div
            className="flex h-10 items-center gap-1.5 rounded-xl border border-yellow-400/60 bg-yellow-400/10 px-3.5 text-sm font-extrabold text-yellow-200"
            aria-label={`رصيدك ${saveData.coins} عملة`}
          >
            <span aria-hidden="true">🪙</span>
            <span className="cockpit-num">{saveData.coins}</span>
          </div>
        </header>

        <p className="mt-5 text-sm leading-relaxed text-slate-300">
          اجمع العملات من المراحل واشترِ ترقيات دائمة لطائرتك. الترقيات تجعل المراحل الصعبة أسهل، لكن كل
          مرحلة يمكن إنجازها بالطائرة الأساسية. في نمط السباق يطير اللاعبان بالطائرة الأساسية.
        </p>
        <p className="mt-1.5 text-xs font-semibold text-slate-400">
          الترقيات المكتملة:{' '}
          <strong className="cockpit-num text-amber-400">
            {ownedLevels}/{totalLevels}
          </strong>
        </p>

        <ul className="mt-5 grid gap-3 sm:grid-cols-2">
          {UPGRADES.map((u) => {
            const level = saveData.upgrades[u.id] ?? 0;
            const price = getNextUpgradePrice(saveData.upgrades, u.id);
            const maxed = price == null;
            const affordable = !maxed && saveData.coins >= price;
            const flash = justBought === u.id;
            return (
              <li
                key={u.id}
                className={`flex flex-col rounded-2xl border bg-[#141F32]/95 p-4 transition-colors ${
                  flash ? 'border-yellow-400' : 'border-slate-700/80'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#0B1320] text-2xl" aria-hidden="true">
                      {u.icon}
                    </div>
                    <div>
                      <h2 className="text-base font-extrabold text-white">{u.name}</h2>
                      <p className="text-xs leading-relaxed text-slate-400">{u.summary}</p>
                    </div>
                  </div>
                </div>

                <div className="mt-3 flex items-center gap-1.5" aria-label={`المستوى ${level} من ${MAX_UPGRADE_LEVEL}`}>
                  {Array.from({ length: MAX_UPGRADE_LEVEL }, (_, i) => (
                    <span
                      key={i}
                      className={`h-2 flex-1 rounded-full ${i < level ? 'bg-amber-400' : 'bg-slate-700'}`}
                    />
                  ))}
                  <span className="cockpit-num ms-1.5 text-xs font-bold text-slate-300">
                    {level}/{MAX_UPGRADE_LEVEL}
                  </span>
                </div>

                <div className="mt-2 min-h-[2.25rem] text-xs leading-relaxed">
                  {level > 0 && (
                    <div className="text-slate-400">
                      الحالي: <span className="font-semibold text-slate-200">{u.levelText[level - 1]}</span>
                    </div>
                  )}
                  {!maxed && (
                    <div className="text-slate-400">
                      التالي: <span className="font-semibold text-emerald-300">{u.levelText[level]}</span>
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  disabled={!affordable}
                  onClick={() => buy(u.id)}
                  className={`mt-3 flex h-11 items-center justify-center gap-2 rounded-xl px-4 text-sm font-extrabold transition-colors ${
                    maxed
                      ? 'cursor-default border border-emerald-500/40 bg-emerald-950/40 text-emerald-300'
                      : affordable
                        ? 'bg-amber-500 text-slate-950 hover:bg-amber-400'
                        : 'cursor-not-allowed border border-slate-700 bg-slate-800/70 text-slate-400'
                  }`}
                >
                  {maxed ? (
                    <>
                      <Check className="h-4 w-4" />
                      <span>أعلى مستوى</span>
                    </>
                  ) : (
                    <>
                      {!affordable && <Lock className="h-4 w-4" />}
                      <span>
                        {affordable ? 'شراء المستوى' : 'المستوى'} {level + 1} ·
                      </span>
                      <span className="cockpit-num">🪙 {price}</span>
                    </>
                  )}
                </button>
              </li>
            );
          })}
        </ul>

        <p className="mt-6 text-center text-xs text-slate-500">
          تُكسب العملات من المراحل الفردية فقط: مكافأة أول فوز، مكافأة صغيرة عند الإعادة، ومكافأة عند تحسين النجوم، والعملات المنتشرة في الطريق تُحفظ عند الفوز.
        </p>
      </div>
    </div>
  );
}
