import { PlaneSnapshot } from './types';

/* Smooths the other player's plane between network updates: renders slightly in
 * the past and interpolates, extrapolating briefly when updates are late. */

const RENDER_DELAY_MS = 100;
const MAX_EXTRAPOLATE_MS = 150;
const MAX_SNAPSHOTS = 30;

interface Entry {
  s: PlaneSnapshot;
  at: number; // local receive time (ms)
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export class SnapshotBuffer {
  private entries: Entry[] = [];

  push(s: PlaneSnapshot, receivedAt = performance.now()): void {
    const last = this.entries[this.entries.length - 1];
    // A respawn or a big jump: don't interpolate across it
    if (last && (s.t < last.s.t || Math.abs(s.x - last.s.x) > 600)) {
      this.entries = [];
    }
    this.entries.push({ s, at: receivedAt });
    if (this.entries.length > MAX_SNAPSHOTS) {
      this.entries.splice(0, this.entries.length - MAX_SNAPSHOTS);
    }
  }

  sample(now = performance.now()): PlaneSnapshot | null {
    const n = this.entries.length;
    if (n === 0) return null;
    if (n === 1) return { ...this.entries[0].s };

    const target = now - RENDER_DELAY_MS;
    const first = this.entries[0];
    if (target <= first.at) return { ...first.s };

    for (let i = n - 1; i > 0; i--) {
      const a = this.entries[i - 1];
      const b = this.entries[i];
      if (target >= a.at && target <= b.at) {
        const t = b.at === a.at ? 1 : (target - a.at) / (b.at - a.at);
        return blend(a.s, b.s, t);
      }
    }

    // Past the newest snapshot: extrapolate with the last velocity, capped
    const a = this.entries[n - 2];
    const b = this.entries[n - 1];
    const span = b.at - a.at;
    if (span <= 0) return { ...b.s };
    const ahead = Math.min(MAX_EXTRAPOLATE_MS, target - b.at);
    return blend(a.s, b.s, 1 + ahead / span);
  }

  lastReceivedAt(): number {
    const last = this.entries[this.entries.length - 1];
    return last ? last.at : 0;
  }

  clear(): void {
    this.entries = [];
  }
}

function blend(a: PlaneSnapshot, b: PlaneSnapshot, t: number): PlaneSnapshot {
  return {
    ...b,
    x: lerp(a.x, b.x, t),
    y: lerp(a.y, b.y, t),
    pitch: lerp(a.pitch, b.pitch, t),
    speed: lerp(a.speed, b.speed, t),
    throttle: lerp(a.throttle, b.throttle, t),
  };
}
