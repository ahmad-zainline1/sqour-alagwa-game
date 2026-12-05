import { Coins, Gift } from 'lucide-react';
import type { CoinGift } from '../net/apiTypes';

interface GiftCardProps {
  gift: CoinGift;
  /** How many more gifts wait after this one. */
  remaining: number;
  onCollect: () => void;
}

/** One Coin Gift at a time, celebrated, collected with a single tap. */
export function GiftCard({ gift, remaining, onCollect }: GiftCardProps) {
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="gift-title"
        className="gift-pop w-full max-w-sm rounded-3xl border border-amber-400/60 bg-gradient-to-b from-[#2A2210] to-[#141F32] p-6 text-center shadow-[0_0_60px_rgba(251,191,36,0.25)]"
      >
        <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-full bg-amber-400/15 ring-2 ring-amber-400/50">
          <Gift className="h-11 w-11 text-amber-300" />
        </div>
        <h2 id="gift-title" className="mt-4 text-lg font-extrabold text-amber-100">
          🎁 هدية من فريق صقور الأجواء
        </h2>
        {gift.message && (
          <p className="mt-2 text-sm leading-relaxed text-slate-200">{gift.message}</p>
        )}
        <p className="mt-4 flex items-center justify-center gap-2 text-4xl font-extrabold text-amber-300">
          <Coins className="h-9 w-9" />
          <span dir="ltr" className="cockpit-num">+{gift.amount.toLocaleString('en-US')}</span>
          <span className="text-xl">عملة</span>
        </p>
        <button
          type="button"
          autoFocus
          onClick={onCollect}
          className="mt-6 w-full rounded-xl bg-amber-500 px-6 py-3 text-base font-extrabold text-slate-950 transition-colors hover:bg-amber-400"
        >
          استلام
        </button>
        {remaining > 0 && (
          <p className="mt-2 text-xs text-slate-400">وهناك {remaining} هدية أخرى بانتظارك!</p>
        )}
      </div>
    </div>
  );
}
