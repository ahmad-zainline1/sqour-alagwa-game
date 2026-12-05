import type {
  AnalyticsEventName,
  DeviceKind,
  EventProps,
  FeedbackSource,
} from '../../src/net/apiTypes';
import { bad } from './http';

export const EVENT_NAMES: ReadonlySet<AnalyticsEventName> = new Set<AnalyticsEventName>([
  'session_start',
  'session_end',
  'stage_start',
  'stage_win',
  'stage_fail',
  'stage_quit',
  'region_open',
  'coins_earned',
  'upgrade_bought',
  'room_created',
  'room_joined',
  'room_failed',
  'feedback_prompt_shown',
  'client_error',
]);

const DEVICES: ReadonlySet<string> = new Set<DeviceKind>(['phone', 'tablet', 'desktop']);
const SOURCES: ReadonlySet<string> = new Set<FeedbackSource>(['menu', 'after_win']);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SESSION_RE = /^[A-Za-z0-9_-]{8,64}$/;
const PROP_KEY_RE = /^[A-Za-z0-9_]{1,32}$/;
const VERSION_RE = /^[A-Za-z0-9._+-]{1,32}$/;

export function obj(v: unknown, what = 'body'): Record<string, unknown> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) throw bad(`${what} must be an object`);
  return v as Record<string, unknown>;
}

export function playerId(v: unknown): string {
  if (typeof v !== 'string' || !UUID_RE.test(v)) throw bad('playerId must be a UUID');
  return v.toLowerCase();
}

export function sessionId(v: unknown): string {
  if (typeof v !== 'string' || !SESSION_RE.test(v)) throw bad('sessionId is invalid');
  return v;
}

export function device(v: unknown): DeviceKind {
  if (typeof v !== 'string' || !DEVICES.has(v)) throw bad('device is invalid');
  return v as DeviceKind;
}

export function source(v: unknown): FeedbackSource {
  if (typeof v !== 'string' || !SOURCES.has(v)) throw bad('source is invalid');
  return v as FeedbackSource;
}

export function appVersion(v: unknown): string {
  if (typeof v !== 'string' || !VERSION_RE.test(v)) throw bad('appVersion is invalid');
  return v;
}

export function eventName(v: unknown): AnalyticsEventName {
  if (typeof v !== 'string' || !EVENT_NAMES.has(v as AnalyticsEventName)) throw bad('unknown event name');
  return v as AnalyticsEventName;
}

export function int(v: unknown, what: string, min: number, max: number): number {
  if (typeof v !== 'number' || !Number.isInteger(v) || v < min || v > max) {
    throw bad(`${what} must be an integer ${min}-${max}`);
  }
  return v;
}

export function optInt(v: unknown, what: string, min: number, max: number): number | null {
  return v === undefined || v === null ? null : int(v, what, min, max);
}

export function str(v: unknown, what: string, maxLen: number, minLen = 0): string {
  if (typeof v !== 'string') throw bad(`${what} must be a string`);
  const s = v.trim();
  if ([...s].length < minLen || [...s].length > maxLen) throw bad(`${what} must be ${minLen}-${maxLen} characters`);
  return s;
}

export function props(v: unknown): EventProps | null {
  if (v === undefined || v === null) return null;
  const o = obj(v, 'props');
  const keys = Object.keys(o);
  if (keys.length > 12) throw bad('too many props');
  const out: EventProps = {};
  for (const k of keys) {
    if (!PROP_KEY_RE.test(k)) throw bad('invalid prop key');
    const val = o[k];
    if (typeof val === 'string') {
      out[k] = val.slice(0, 300);
    } else if (typeof val === 'number') {
      if (!Number.isFinite(val)) throw bad('invalid prop number');
      out[k] = val;
    } else if (typeof val === 'boolean') {
      out[k] = val;
    } else {
      throw bad('props values must be string, number or boolean');
    }
  }
  return out;
}

export function bool(v: unknown, what: string): boolean {
  if (typeof v !== 'boolean') throw bad(`${what} must be a boolean`);
  return v;
}
