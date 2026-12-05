import { useEffect, useState } from 'react';
import { Check, MessageSquareHeart, Send, Star, X } from 'lucide-react';
import { MISSIONS } from '../data/missions';
import {
  FEEDBACK_COMMENT_MAX,
  getLastStage,
  markStageRatingOffered,
  shouldOfferStageRating,
  submitFeedback,
} from '../utils/feedback';

const RATING_LABELS = ['', 'لم تعجبني', 'مقبولة', 'جيدة', 'رائعة', 'ممتازة جداً'];

function StarRow({
  value,
  onChange,
  size = 'lg',
  disabled = false,
}: {
  value: number;
  onChange: (n: number) => void;
  size?: 'lg' | 'md';
  disabled?: boolean;
}) {
  const box = size === 'lg' ? 'h-12 w-12' : 'h-10 w-10';
  const icon = size === 'lg' ? 'h-8 w-8' : 'h-6 w-6';
  return (
    // Stars read right-to-left like the rest of the page: 1 on the right, 5 on the left
    <div className="flex items-center justify-center gap-1.5" role="radiogroup" aria-label="التقييم">
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type="button"
          role="radio"
          aria-checked={value === n}
          aria-label={`${n} من 5 — ${RATING_LABELS[n]}`}
          disabled={disabled}
          onClick={() => onChange(n)}
          className={`flex ${box} items-center justify-center rounded-xl transition-transform hover:scale-110 disabled:cursor-default disabled:hover:scale-100`}
        >
          <Star
            className={`${icon} ${n <= value ? 'fill-amber-400 text-amber-400' : 'text-slate-500'}`}
          />
        </button>
      ))}
    </div>
  );
}

/** The "رأيك" (your opinion) form opened from the main menu header. */
export function FeedbackModal({ onClose }: { onClose: () => void }) {
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState('');
  const [stageId, setStageId] = useState<number | ''>(() => getLastStage() ?? '');
  const [status, setStatus] = useState<'idle' | 'sending' | 'sent' | 'failed'>('idle');

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const handleSend = async () => {
    if (rating < 1 || status === 'sending') return;
    setStatus('sending');
    const ok = await submitFeedback(rating, 'menu', stageId === '' ? null : stageId, comment);
    setStatus(ok ? 'sent' : 'failed');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="feedback-title"
        className="max-h-[94dvh] w-full max-w-md overflow-y-auto rounded-2xl border border-slate-700 bg-[#141F32] p-6 shadow-2xl"
      >
        <div className="flex items-center justify-between">
          <h2 id="feedback-title" className="flex items-center gap-2 text-lg font-extrabold text-white">
            <MessageSquareHeart className="h-5 w-5 text-amber-400" />
            <span>رأيك يهمنا</span>
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {status === 'sent' ? (
          <div className="py-8 text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-400">
              <Check className="h-8 w-8" />
            </div>
            <p className="mt-4 text-xl font-extrabold text-white">شكراً لك!</p>
            <p className="mt-1 text-sm text-slate-300">وصل رأيك إلى فريق اللعبة وسيساعدنا في تحسينها.</p>
            <button
              type="button"
              onClick={onClose}
              className="mt-6 rounded-xl bg-amber-500 px-6 py-2.5 text-sm font-extrabold text-slate-950 hover:bg-amber-400"
            >
              إغلاق
            </button>
          </div>
        ) : (
          <>
            <p className="mt-2 text-xs leading-relaxed text-slate-300">
              كيف تجد لعبة صقور الأجواء؟ اختر عدد النجوم، ويمكنك كتابة ملاحظة قصيرة.
            </p>

            <div className="mt-5">
              <StarRow value={rating} onChange={setRating} />
              <p className="mt-1.5 h-4 text-center text-xs font-bold text-amber-300">
                {RATING_LABELS[rating]}
              </p>
            </div>

            <label htmlFor="feedback-comment" className="mt-4 block text-xs font-bold text-slate-200">
              ملاحظتك (اختياري)
            </label>
            <textarea
              id="feedback-comment"
              value={comment}
              maxLength={FEEDBACK_COMMENT_MAX}
              onChange={(e) => setComment(e.target.value)}
              rows={3}
              placeholder="ما الذي أعجبك؟ ما الذي يمكن أن يكون أفضل؟"
              className="mt-1.5 w-full resize-none rounded-xl border border-slate-700 bg-[#0B1320] px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-amber-500 focus:outline-none"
            />
            <div className="mt-1 flex justify-between text-[11px] text-slate-500">
              <span>لا تكتب اسمك الحقيقي أو أي معلومات شخصية.</span>
              <span className="cockpit-num">
                {comment.length}/{FEEDBACK_COMMENT_MAX}
              </span>
            </div>

            <label htmlFor="feedback-stage" className="mt-3 block text-xs font-bold text-slate-200">
              عن أي مرحلة؟ (اختياري)
            </label>
            <select
              id="feedback-stage"
              value={stageId}
              onChange={(e) => setStageId(e.target.value === '' ? '' : Number(e.target.value))}
              className="mt-1.5 w-full rounded-xl border border-slate-700 bg-[#0B1320] px-3 py-2 text-sm text-white focus:border-amber-500 focus:outline-none"
            >
              <option value="">اللعبة بشكل عام</option>
              {MISSIONS.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.id}. {m.title}
                </option>
              ))}
            </select>

            {status === 'failed' && (
              <p className="mt-3 text-xs font-semibold text-red-300" role="alert">
                تعذّر الاتصال، حاول لاحقاً
              </p>
            )}

            <div className="mt-5 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl bg-slate-800 px-4 py-2.5 text-xs font-bold text-slate-200 hover:bg-slate-700"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={handleSend}
                disabled={rating < 1 || status === 'sending'}
                className="flex items-center gap-1.5 rounded-xl bg-amber-500 px-5 py-2.5 text-xs font-extrabold text-slate-950 hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Send className="h-4 w-4" />
                <span>{status === 'sending' ? 'جارٍ الإرسال...' : status === 'failed' ? 'إعادة المحاولة' : 'إرسال'}</span>
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

/** One-tap "how was this Stage?" row on the Victory modal, offered at most once per Stage. */
export function StageRatingPrompt({ stageId }: { stageId: number }) {
  const [offered] = useState(() => shouldOfferStageRating(stageId));
  const [rating, setRating] = useState(0);
  const [status, setStatus] = useState<'idle' | 'sending' | 'sent' | 'failed'>('idle');

  useEffect(() => {
    if (offered) markStageRatingOffered(stageId);
  }, [offered, stageId]);

  if (!offered) return null;

  const handleRate = async (n: number) => {
    if (status === 'sending' || status === 'sent') return;
    setRating(n);
    setStatus('sending');
    const ok = await submitFeedback(n, 'after_win', stageId);
    setStatus(ok ? 'sent' : 'failed');
  };

  return (
    <div className="mt-3 rounded-xl border border-slate-700/80 bg-[#0B1320] p-3 text-center">
      <p className="text-xs font-bold text-slate-200">
        {status === 'sent' ? 'شكراً لك!' : 'كيف كانت المرحلة؟'}
      </p>
      <div className="mt-1.5">
        <StarRow value={rating} onChange={handleRate} size="md" disabled={status === 'sending' || status === 'sent'} />
      </div>
      {status === 'failed' && (
        <p className="mt-1 text-[11px] font-semibold text-red-300" role="alert">
          تعذّر الاتصال، حاول لاحقاً
        </p>
      )}
    </div>
  );
}
