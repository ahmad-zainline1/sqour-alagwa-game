/* Number, time and label formatting for the Admin Dashboard (Arabic UI, Latin digits like the game). */
import type { DeviceKind, StatsRange } from '../net/apiTypes';

const nf = new Intl.NumberFormat('en-US');

export function fmtInt(n: number): string {
  return nf.format(Math.round(n));
}

/** 1,284 / 12.9K / 4.2M */
export function fmtCompact(n: number): string {
  const abs = Math.abs(n);
  if (abs < 10000) return fmtInt(n);
  if (abs < 1_000_000) return `${(n / 1000).toFixed(abs < 100_000 ? 1 : 0).replace(/\.0$/, '')}K`;
  return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
}

export function fmtPct(part: number, whole: number): string {
  if (whole <= 0) return '–';
  return `${Math.round((part / whole) * 100)}%`;
}

/** 95 → "1:35 د" ; 3700 → "1:01 س" */
export function fmtDuration(sec: number | null): string {
  if (sec === null || !Number.isFinite(sec)) return '–';
  const s = Math.round(sec);
  if (s < 60) return `${s} ث`;
  if (s < 3600) return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')} د`;
  return `${Math.floor(s / 3600)}:${String(Math.floor((s % 3600) / 60)).padStart(2, '0')} س`;
}

const rtf = new Intl.RelativeTimeFormat('ar', { numeric: 'auto' });

export function fmtRelative(iso: string | null): string {
  if (!iso) return '–';
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return '–';
  const diff = (t - Date.now()) / 1000;
  const abs = Math.abs(diff);
  if (abs < 60) return rtf.format(Math.round(diff), 'second');
  if (abs < 3600) return rtf.format(Math.round(diff / 60), 'minute');
  if (abs < 86400) return rtf.format(Math.round(diff / 3600), 'hour');
  if (abs < 86400 * 30) return rtf.format(Math.round(diff / 86400), 'day');
  if (abs < 86400 * 365) return rtf.format(Math.round(diff / (86400 * 30)), 'month');
  return rtf.format(Math.round(diff / (86400 * 365)), 'year');
}

const df = new Intl.DateTimeFormat('ar-EG-u-nu-latn', { day: 'numeric', month: 'short', year: 'numeric' });

export function fmtDate(iso: string | null): string {
  if (!iso) return '–';
  const t = Date.parse(iso);
  return Number.isFinite(t) ? df.format(t) : '–';
}

const dayFmt = new Intl.DateTimeFormat('ar-EG-u-nu-latn', { day: 'numeric', month: 'short', timeZone: 'UTC' });

/** "2026-12-05" → "5 ديسمبر" */
export function fmtDay(day: string): string {
  const t = Date.parse(`${day}T00:00:00Z`);
  return Number.isFinite(t) ? dayFmt.format(t) : day;
}

export const RANGE_LABELS: Record<StatsRange, string> = {
  today: 'اليوم',
  '7d': 'آخر 7 أيام',
  '30d': 'آخر 30 يوماً',
  all: 'كل الوقت',
};

export const DEVICE_LABELS: Record<DeviceKind, string> = {
  phone: 'هاتف',
  tablet: 'جهاز لوحي',
  desktop: 'حاسوب',
};
