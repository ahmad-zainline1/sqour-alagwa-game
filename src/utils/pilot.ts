/*
 * Registered Pilots and Coin Gifts on this device (CONTEXT.md: Registered Pilot, Pilot Name,
 * Pilot Code, Coin Gift, Registration Reward). The server is the source of truth for who a
 * Pilot is; this file remembers the local copy and which gifts were already credited here.
 */
import type { ApiErrorCode, CoinGift, PilotRegistered } from '../net/apiTypes';
import { ackGifts, getGifts, isApiConfigured, registerPilot, restorePilot } from '../net/api';
import { getPlayerId } from './analytics';

const PILOT_KEY = 'sqour_pilot';
const RECEIVED_KEY = 'sqour_received_gifts';
const RECEIVED_CAP = 300;

export const PILOT_NAME_MIN = 2;
export const PILOT_NAME_MAX = 16;

export interface StoredPilot {
  pilotName: string;
  pilotCode: string;
}

function readLs(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeLs(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Storage full or blocked
  }
}

/** This device's Registered Pilot, or null if the Player hasn't registered here. */
export function getStoredPilot(): StoredPilot | null {
  const raw = readLs(PILOT_KEY);
  if (!raw) return null;
  try {
    const p = JSON.parse(raw) as Partial<StoredPilot>;
    if (typeof p.pilotName === 'string' && typeof p.pilotCode === 'string' && p.pilotName && p.pilotCode) {
      return { pilotName: p.pilotName, pilotCode: p.pilotCode };
    }
  } catch {
    // Corrupt entry: treat as unregistered
  }
  return null;
}

function storePilot(p: PilotRegistered): StoredPilot {
  const pilot = { pilotName: p.pilotName, pilotCode: p.pilotCode };
  writeLs(PILOT_KEY, JSON.stringify(pilot));
  return pilot;
}

/* ───── Pilot Name rules (mirror worker/src/pilotNames.ts) ───── */

const ALLOWED_CHAR = /^[ء-غف-يA-Za-z0-9٠-٩ ]$/u;

/** Trims and tidies a typed name the way the server does. */
export function tidyPilotName(raw: string): string {
  return raw
    .normalize('NFC')
    .replace(/[ً-ٰٟـ]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Arabic message for a name that breaks the rules, or null when it looks valid. */
export function pilotNameProblem(raw: string): string | null {
  const s = tidyPilotName(raw);
  const chars = [...s];
  if (chars.length < PILOT_NAME_MIN) return 'الاسم يجب أن يكون حرفين على الأقل.';
  if (chars.length > PILOT_NAME_MAX) return `الاسم يجب ألا يزيد عن ${PILOT_NAME_MAX} حرفاً.`;
  if (!chars.every((c) => ALLOWED_CHAR.test(c))) return 'استخدم حروفاً عربية أو إنجليزية وأرقاماً ومسافات فقط.';
  if (!/[ء-يA-Za-z]/.test(s)) return 'يجب أن يحتوي الاسم على حرف واحد على الأقل.';
  return null;
}

/** Tidies a typed Pilot Code: uppercase, no spaces, dash between word and suffix. */
export function tidyPilotCode(raw: string): string {
  return raw.toUpperCase().replace(/\s+/g, '').replace(/[–—_]/g, '-');
}

export function pilotCodeLooksValid(raw: string): boolean {
  return /^[A-Z]{3,12}-[A-Z2-9]{4}$/.test(tidyPilotCode(raw));
}

/* ───── Register / restore ───── */

export type PilotResult =
  | { ok: true; pilot: StoredPilot }
  | { ok: false; message: string };

function errorMessage(code: string): string {
  switch (code as ApiErrorCode | 'network' | 'not_configured') {
    case 'name_taken':
      return 'هذا الاسم مستخدم من طيار آخر. جرّب اسماً مختلفاً.';
    case 'name_invalid':
      return 'لا يمكن استخدام هذا الاسم. اختر اسماً مستعاراً آخر.';
    case 'already_registered':
      return 'هذا الجهاز مسجّل باسم طيار بالفعل.';
    case 'rate_limited':
      return 'محاولات كثيرة. انتظر دقيقة ثم حاول مرة أخرى.';
    case 'not_found':
      return 'لم نجد طياراً بهذا الرمز. تأكد من كتابته كما هو.';
    case 'bad_request':
      return 'البيانات غير صحيحة. تأكد مما كتبته.';
    default:
      return 'تعذّر الاتصال، حاول لاحقاً';
  }
}

export async function registerThisDevice(pilotNameRaw: string): Promise<PilotResult> {
  if (!isApiConfigured()) return { ok: false, message: errorMessage('not_configured') };
  const r = await registerPilot({ playerId: getPlayerId(), pilotName: tidyPilotName(pilotNameRaw) });
  if (!r.ok) return { ok: false, message: errorMessage(r.error) };
  return { ok: true, pilot: storePilot(r.data) };
}

export async function restoreThisDevice(pilotCodeRaw: string): Promise<PilotResult> {
  if (!isApiConfigured()) return { ok: false, message: errorMessage('not_configured') };
  const r = await restorePilot({ playerId: getPlayerId(), pilotCode: tidyPilotCode(pilotCodeRaw) });
  if (!r.ok) return { ok: false, message: errorMessage(r.error) };
  return { ok: true, pilot: storePilot(r.data) };
}

/* ───── Coin Gifts ───── */

function readReceived(): string[] {
  const raw = readLs(RECEIVED_KEY);
  if (!raw) return [];
  try {
    const v = JSON.parse(raw) as unknown;
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function isGiftReceived(id: string): boolean {
  return readReceived().includes(id);
}

/** Remembers that a gift was credited on this device. Must happen before the Coins are added. */
export function markGiftReceived(id: string): void {
  const list = readReceived().filter((x) => x !== id);
  list.push(id);
  writeLs(RECEIVED_KEY, JSON.stringify(list.slice(-RECEIVED_CAP)));
}

/**
 * Fetches gifts waiting for this device's Pilot. Gifts already credited here are acknowledged
 * again (a previous ack may have failed) and left out, so they are never counted twice.
 */
export async function fetchWaitingGifts(): Promise<CoinGift[]> {
  if (!isApiConfigured() || !getStoredPilot()) return [];
  const playerId = getPlayerId();
  const r = await getGifts(playerId);
  if (!r.ok) return [];
  const received = new Set(readReceived());
  const stale = r.data.filter((g) => received.has(g.id)).map((g) => g.id);
  if (stale.length > 0) void ackGifts({ playerId, giftIds: stale });
  return r.data.filter((g) => !received.has(g.id));
}

/** Tells the server a gift was received. A failure is fine: the next fetch acks it again. */
export function acknowledgeGift(id: string): void {
  if (!isApiConfigured()) return;
  void ackGifts({ playerId: getPlayerId(), giftIds: [id] });
}
