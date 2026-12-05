class FlightAudioEngine {
  private ctx: AudioContext | null = null;
  private engineOsc: OscillatorNode | null = null;
  private engineGain: GainNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private muted = false;
  private lastWarnTime = 0;
  private noiseBuffer: AudioBuffer | null = null;
  private rainSrc: AudioBufferSourceNode | null = null;
  private rainFilter: BiquadFilterNode | null = null;
  private rainGain: GainNode | null = null;
  private windSrc: AudioBufferSourceNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private windGain: GainNode | null = null;
  private weatherStopTimer: number | null = null;

  private ensureContext(): AudioContext | null {
    if (this.muted) return null;
    if (!this.ctx && typeof window !== 'undefined') {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public setMuted(mute: boolean): void {
    this.muted = mute;
    if (mute) {
      this.stopEngine();
      this.stopWeather();
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public updateEngine(throttle: number, speed: number, active: boolean): void {
    if (this.muted || !active) {
      this.stopEngine();
      return;
    }

    const ctx = this.ensureContext();
    if (!ctx) return;

    if (!this.engineOsc || !this.engineGain || !this.engineFilter) {
      this.engineOsc = ctx.createOscillator();
      this.engineOsc.type = 'sawtooth';
      this.engineFilter = ctx.createBiquadFilter();
      this.engineFilter.type = 'lowpass';
      this.engineFilter.frequency.value = 180;

      this.engineGain = ctx.createGain();
      this.engineGain.gain.value = 0.001;

      this.engineOsc.connect(this.engineFilter);
      this.engineFilter.connect(this.engineGain);
      this.engineGain.connect(ctx.destination);
      this.engineOsc.start();
    }

    const freq = 46 + throttle * 0.85 + speed * 0.14;
    const cutoff = 150 + throttle * 4.2;
    const targetGain = 0.015 + (throttle / 100) * 0.04;

    const now = ctx.currentTime;
    this.engineOsc.frequency.setTargetAtTime(freq, now, 0.08);
    this.engineFilter.frequency.setTargetAtTime(cutoff, now, 0.08);
    this.engineGain.gain.setTargetAtTime(targetGain, now, 0.08);
  }

  public stopEngine(): void {
    if (this.engineOsc) {
      try {
        this.engineOsc.stop();
        this.engineOsc.disconnect();
      } catch {
        // Already stopped
      }
      this.engineOsc = null;
    }
    if (this.engineFilter) {
      this.engineFilter.disconnect();
      this.engineFilter = null;
    }
    if (this.engineGain) {
      this.engineGain.disconnect();
      this.engineGain = null;
    }
  }

  public playObjectiveComplete(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    [523.25, 659.25, 783.99].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + idx * 0.065);
      gain.gain.setValueAtTime(0.08, now + idx * 0.065);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.065 + 0.22);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.065);
      osc.stop(now + idx * 0.065 + 0.24);
    });
  }

  public playDrop(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(340, now);
    osc.frequency.exponentialRampToValueAtTime(120, now + 0.18);
    gain.gain.setValueAtTime(0.07, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.22);
  }

  public playGearToggle(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(160, now);
    osc.frequency.setValueAtTime(220, now + 0.05);
    gain.gain.setValueAtTime(0.045, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.13);
  }

  public playTouchdown(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(135, now);
    osc.frequency.exponentialRampToValueAtTime(55, now + 0.16);
    gain.gain.setValueAtTime(0.11, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.2);
  }

  public playWarningBeep(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    if (now - this.lastWarnTime < 0.75) return;
    this.lastWarnTime = now;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(880, now);
    gain.gain.setValueAtTime(0.045, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.15);
  }

  public playVictory(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    [523.25, 659.25, 783.99, 1046.5].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + idx * 0.09);
      gain.gain.setValueAtTime(0.09, now + idx * 0.09);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.09 + 0.45);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.09);
      osc.stop(now + idx * 0.09 + 0.48);
    });
  }

  public playCrash(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(110, now);
    osc.frequency.exponentialRampToValueAtTime(28, now + 0.45);
    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.48);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.5);
  }

  /** Stops the engine and the weather ambience (call when leaving a Stage). */
  public stopAll(): void {
    this.stopEngine();
    this.stopWeather();
  }

  /** One shared ~2s white-noise buffer, created once. */
  private getNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (!this.noiseBuffer || this.noiseBuffer.sampleRate !== ctx.sampleRate) {
      const length = Math.floor(ctx.sampleRate * 2);
      const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
      this.noiseBuffer = buffer;
    }
    return this.noiseBuffer;
  }

  /** Plays a one-shot slice of filtered noise with an attack/decay envelope. */
  private playNoiseBurst(
    ctx: AudioContext,
    start: number,
    duration: number,
    peak: number,
    filterType: BiquadFilterType,
    freq: number,
    q = 0.8,
    freqEnd?: number
  ): void {
    const src = ctx.createBufferSource();
    src.buffer = this.getNoiseBuffer(ctx);
    src.loop = duration > 1.9;
    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(freq, start);
    if (freqEnd !== undefined) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), start + duration);
    }
    filter.Q.value = q;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), start + Math.min(0.02, duration * 0.2));
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(start, Math.random() * 1.5);
    src.stop(start + duration + 0.05);
  }

  private playTone(
    ctx: AudioContext,
    freq: number,
    start: number,
    duration: number,
    peak: number,
    type: OscillatorType = 'triangle'
  ): void {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(peak, start + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(start);
    osc.stop(start + duration + 0.02);
  }

  /**
   * Rain ambience and storm-wind rumble, both 0-1. Call often (~10 Hz);
   * gains ramp smoothly and the sources stop after fading out at 0/0.
   */
  public setWeather(rain: number, storm: number): void {
    const r = Math.max(0, Math.min(1, rain || 0));
    const w = Math.max(0, Math.min(1, storm || 0));
    if (this.muted) {
      this.stopWeather();
      return;
    }
    if (r <= 0.001 && w <= 0.001) {
      if (this.rainGain || this.windGain) {
        const ctx = this.ctx;
        if (ctx) {
          const now = ctx.currentTime;
          this.rainGain?.gain.setTargetAtTime(0, now, 0.4);
          this.windGain?.gain.setTargetAtTime(0, now, 0.4);
        }
        if (this.weatherStopTimer === null && typeof window !== 'undefined') {
          this.weatherStopTimer = window.setTimeout(() => {
            this.weatherStopTimer = null;
            this.stopWeather();
          }, 1800);
        }
      }
      return;
    }

    const ctx = this.ensureContext();
    if (!ctx) return;
    if (this.weatherStopTimer !== null) {
      window.clearTimeout(this.weatherStopTimer);
      this.weatherStopTimer = null;
    }

    if (!this.rainSrc || !this.rainGain || !this.rainFilter) {
      this.rainSrc = ctx.createBufferSource();
      this.rainSrc.buffer = this.getNoiseBuffer(ctx);
      this.rainSrc.loop = true;
      this.rainFilter = ctx.createBiquadFilter();
      this.rainFilter.type = 'bandpass';
      this.rainFilter.frequency.value = 3200;
      this.rainFilter.Q.value = 0.6;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 900;
      this.rainGain = ctx.createGain();
      this.rainGain.gain.value = 0;
      this.rainSrc.connect(hp);
      hp.connect(this.rainFilter);
      this.rainFilter.connect(this.rainGain);
      this.rainGain.connect(ctx.destination);
      this.rainSrc.start();
    }
    if (!this.windSrc || !this.windGain || !this.windFilter) {
      this.windSrc = ctx.createBufferSource();
      this.windSrc.buffer = this.getNoiseBuffer(ctx);
      this.windSrc.loop = true;
      this.windSrc.playbackRate.value = 0.6;
      this.windFilter = ctx.createBiquadFilter();
      this.windFilter.type = 'lowpass';
      this.windFilter.frequency.value = 260;
      this.windFilter.Q.value = 1.2;
      this.windGain = ctx.createGain();
      this.windGain.gain.value = 0;
      this.windSrc.connect(this.windFilter);
      this.windFilter.connect(this.windGain);
      this.windGain.connect(ctx.destination);
      this.windSrc.start();
    }

    const now = ctx.currentTime;
    this.rainGain.gain.setTargetAtTime(r * 0.05, now, 0.35);
    this.rainFilter.frequency.setTargetAtTime(2600 + r * 1600, now, 0.5);
    // Slow gusting wobble so the wind doesn't sound static
    const gust = 0.75 + 0.25 * Math.sin(now * 0.9) * Math.sin(now * 0.37 + 1.3);
    this.windGain.gain.setTargetAtTime(w * 0.04 * gust, now, 0.5);
    this.windFilter.frequency.setTargetAtTime(180 + w * 220 * gust, now, 0.6);
  }

  private stopWeather(): void {
    if (this.weatherStopTimer !== null && typeof window !== 'undefined') {
      window.clearTimeout(this.weatherStopTimer);
      this.weatherStopTimer = null;
    }
    for (const src of [this.rainSrc, this.windSrc]) {
      if (!src) continue;
      try {
        src.stop();
      } catch {
        // Already stopped
      }
      src.disconnect();
    }
    this.rainFilter?.disconnect();
    this.rainGain?.disconnect();
    this.windFilter?.disconnect();
    this.windGain?.disconnect();
    this.rainSrc = null;
    this.rainFilter = null;
    this.rainGain = null;
    this.windSrc = null;
    this.windFilter = null;
    this.windGain = null;
  }

  /** Short electric crackle while a Lightning Strike is being warned. */
  public playLightningWarning(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    for (let i = 0; i < 5; i++) {
      const t = now + i * 0.07 + Math.random() * 0.03;
      this.playNoiseBurst(ctx, t, 0.05, 0.035, 'highpass', 3500, 0.7);
    }
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(120, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.018, now + 0.05);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.4);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.42);
  }

  /** Thunder: a crack then a long rumble. distance 0 = at the plane, 1 = far away. */
  public playThunder(distance: number): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const d = Math.max(0, Math.min(1, distance || 0));
    const now = ctx.currentTime;
    const loud = 0.18 * (1 - d * 0.75);
    // Sharp crack, brighter when near
    this.playNoiseBurst(ctx, now, 0.18 + d * 0.1, loud, 'lowpass', 7000 - d * 5000, 0.5, 900);
    // Long low rumble, delayed a little when far
    const delay = 0.08 + d * 0.6;
    const rumbleLen = 1.6 + d * 1.4;
    this.playNoiseBurst(ctx, now + delay, rumbleLen, loud * 0.85, 'lowpass', 420 - d * 180, 1.1, 60);
    this.playNoiseBurst(ctx, now + delay + 0.35, rumbleLen * 0.7, loud * 0.45, 'lowpass', 200, 1.4, 50);
  }

  /** Survivors boarded. */
  public playBoarding(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.playTone(ctx, 587.33, now, 0.22, 0.06, 'sine');
    this.playTone(ctx, 880, now + 0.12, 0.3, 0.06, 'sine');
  }

  /** Survivors unloaded at the Hospital Strip or final runway. */
  public playUnload(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    [392, 493.88, 659.25].forEach((f, i) => this.playTone(ctx, f, now + i * 0.1, 0.4, 0.06, 'triangle'));
  }

  /** A Life Raft hit the water. */
  public playRaftSplash(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.playNoiseBurst(ctx, now, 0.45, 0.09, 'bandpass', 1800, 0.9, 400);
    this.playNoiseBurst(ctx, now + 0.05, 0.3, 0.04, 'highpass', 4000, 0.7);
  }

  /** A Coin Pickup: a bright two-note "ding". */
  public playCoin(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.playTone(ctx, 987.77, now, 0.09, 0.05, 'square');
    this.playTone(ctx, 1318.51, now + 0.07, 0.28, 0.05, 'square');
  }

  /** An Upgrade bought in the Hangar: a ratchet click and a rising chime. */
  public playPurchase(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.playNoiseBurst(ctx, now, 0.08, 0.05, 'bandpass', 2400, 2);
    this.playNoiseBurst(ctx, now + 0.09, 0.08, 0.05, 'bandpass', 2800, 2);
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) =>
      this.playTone(ctx, f, now + 0.16 + i * 0.07, i === 3 ? 0.45 : 0.18, 0.06, 'triangle')
    );
  }

  /** Match countdown: 600 Hz tick, or a longer 900 Hz beep on «انطلق!». */
  public playCountdownBeep(final: boolean): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.playTone(ctx, final ? 900 : 600, now, final ? 0.5 : 0.16, final ? 0.08 : 0.06, 'square');
  }

  public playMatchWin(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) =>
      this.playTone(ctx, f, now + i * 0.1, i === 4 ? 0.7 : 0.3, 0.08, 'triangle')
    );
  }

  public playMatchLose(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    [523.25, 466.16, 392, 311.13].forEach((f, i) =>
      this.playTone(ctx, f, now + i * 0.16, i === 3 ? 0.6 : 0.3, 0.07, 'triangle')
    );
  }
}

export const flightAudio = new FlightAudioEngine();
