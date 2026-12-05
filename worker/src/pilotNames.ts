import { BANNED_WORDS } from './bannedWords';

/* Pilot Name rules (CONTEXT.md: Pilot Name). 2-16 characters: Arabic or Latin letters,
 * Western or Arabic-Indic digits, and spaces. Unique ignoring case and Arabic letter variants. */

const ALLOWED_CHAR = /^[ء-غف-يA-Za-z0-9٠-٩ ]$/u;

/** Trims, collapses inner spaces and drops Arabic diacritics/tatweel; returns null if not a valid Pilot Name. */
export function normalizePilotName(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const s = raw
    .normalize('NFC')
    .replace(/[ً-ٰٟـ]/g, '') // harakat, superscript alef, tatweel
    .replace(/\s+/g, ' ')
    .trim();
  const chars = [...s];
  if (chars.length < 2 || chars.length > 16) return null;
  if (!chars.every((c) => ALLOWED_CHAR.test(c))) return null;
  if (!/[ء-يA-Za-z]/.test(s)) return null; // at least one letter
  return s;
}

/** The uniqueness key: lowercase, Arabic letter variants folded (أ إ آ ٱ → ا, ة → ه, ى → ي), Arabic-Indic digits → 0-9. */
export function pilotNameKey(name: string): string {
  return name
    .toLowerCase()
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660));
}

/** True if the name contains a banned word (spaces ignored). */
export function isBannedPilotName(name: string): boolean {
  const squashed = pilotNameKey(name).replace(/ /g, '');
  return BANNED_WORDS.some((w) => squashed.includes(w));
}

const CODE_WORDS = ['FALCON', 'EAGLE', 'HAWK', 'KITE', 'OSPREY', 'CONDOR', 'SWIFT', 'RAVEN', 'HERON', 'ALBATROSS', 'KESTREL', 'MERLIN', 'PELICAN', 'SPARROW', 'STORK', 'CRANE'];
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O/1/I

/** A Pilot Code such as FALCON-7K2Q (16 words × 32^4 ≈ 16.7M codes). */
export function makePilotCode(): string {
  const bytes = new Uint8Array(5);
  crypto.getRandomValues(bytes);
  const word = CODE_WORDS[bytes[0] % CODE_WORDS.length];
  let tail = '';
  for (let i = 1; i < 5; i++) tail += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  return `${word}-${tail}`;
}

/** Normalizes user input like " falcon 7k2q " → "FALCON-7K2Q"; null if it can't be a code. */
export function normalizePilotCode(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const s = raw.trim().toUpperCase().replace(/[\s_]+/g, '-');
  return /^[A-Z]{3,10}-[A-HJ-NP-Z2-9]{4}$/.test(s) ? s : null;
}
