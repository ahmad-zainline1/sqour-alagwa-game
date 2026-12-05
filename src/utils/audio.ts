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
  private rollSrc: AudioBufferSourceNode | null = null;
  private rollFilter: BiquadFilterNode | null = null;
  private rollGain: GainNode | null = null;
  private squealOsc: OscillatorNode | null = null;
  private squealGain: GainNode | null = null;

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

  public updateEngine(throttle: number, speed: number, active: boolean, onGround = false): void {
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

    // On the takeoff roll the engine note climbs harder with speed, so the run-up builds
    const rollBoost = onGround && throttle > 50 ? speed * 0.16 : 0;
    const freq = 46 + throttle * 0.85 + speed * 0.14 + rollBoost;
    const cutoff = 150 + throttle * 4.2 + rollBoost * 3;
    const targetGain = 0.015 + (throttle / 100) * 0.04;

    const now = ctx.currentTime;
    this.engineOsc.frequency.setTargetAtTime(freq, now, 0.08);
    this.engineFilter.frequency.setTargetAtTime(cutoff, now, 0.08);
    this.engineGain.gain.setTargetAtTime(targetGain, now, 0.08);
  }

  public stopEngine(): void {
    this.stopRoll();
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

  /** Tire screech on touchdown, on top of the thump. hardness 0-1: louder, longer and rougher when hard. */
  public playTireScreech(hardness: number): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const h = Math.max(0, Math.min(1, hardness));
    const now = ctx.currentTime;
    const dur = 0.22 + h * 0.35;
    this.playNoiseBurst(ctx, now, dur, 0.05 + h * 0.09, 'bandpass', 2600 + h * 600, 4, 1700);
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(1350 + h * 250, now);
    osc.frequency.exponentialRampToValueAtTime(900, now + dur);
    filter.type = 'bandpass';
    filter.frequency.value = 1500;
    filter.Q.value = 6;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.012 + h * 0.03, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + dur + 0.02);
    if (h > 0.55) {
      // A hard landing also bangs the gear
      this.playTone(ctx, 70, now, 0.3, 0.12 * h, 'sine');
      this.playNoiseBurst(ctx, now, 0.15, 0.08 * h, 'lowpass', 600, 0.7, 120);
    }
  }

  /** The wheels leave the runway: an airy whoosh rising in pitch. */
  public playLiftoff(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.playNoiseBurst(ctx, now, 0.75, 0.06, 'bandpass', 450, 1.2, 2200);
    this.playNoiseBurst(ctx, now + 0.05, 0.5, 0.025, 'highpass', 3000, 0.7);
  }

  /** Tire rumble on the runway and brake squeal. Call every frame; silent in the air or when stopped. */
  public updateRoll(speed: number, onGround: boolean, braking: boolean): void {
    if (this.muted) return;
    const rolling = onGround && speed > 8;
    const squeal = rolling && braking && speed > 30;
    if (!rolling && !this.rollSrc) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (!this.rollSrc) {
      this.rollSrc = ctx.createBufferSource();
      this.rollSrc.buffer = this.getNoiseBuffer(ctx);
      this.rollSrc.loop = true;
      this.rollFilter = ctx.createBiquadFilter();
      this.rollFilter.type = 'lowpass';
      this.rollFilter.frequency.value = 160;
      this.rollGain = ctx.createGain();
      this.rollGain.gain.value = 0.0001;
      this.rollSrc.connect(this.rollFilter);
      this.rollFilter.connect(this.rollGain);
      this.rollGain.connect(ctx.destination);
      this.rollSrc.start();

      this.squealOsc = ctx.createOscillator();
      this.squealOsc.type = 'triangle';
      this.squealOsc.frequency.value = 1700;
      this.squealGain = ctx.createGain();
      this.squealGain.gain.value = 0.0001;
      this.squealOsc.connect(this.squealGain);
      this.squealGain.connect(ctx.destination);
      this.squealOsc.start();
    }
    const now = ctx.currentTime;
    const k = Math.min(1, speed / 180);
    this.rollFilter!.frequency.setTargetAtTime(140 + k * 420, now, 0.1);
    this.rollGain!.gain.setTargetAtTime(rolling ? 0.012 + k * 0.05 : 0.0001, now, 0.08);
    this.squealOsc!.frequency.setTargetAtTime(1500 + k * 500 + Math.sin(now * 37) * 40, now, 0.03);
    this.squealGain!.gain.setTargetAtTime(squeal ? 0.006 + k * 0.016 : 0.0001, now, 0.06);
  }

  private stopRoll(): void {
    for (const node of [this.rollSrc, this.squealOsc]) {
      if (!node) continue;
      try {
        node.stop();
      } catch {
        // Already stopped
      }
      node.disconnect();
    }
    this.rollFilter?.disconnect();
    this.rollGain?.disconnect();
    this.squealGain?.disconnect();
    this.rollSrc = null;
    this.squealOsc = null;
    this.rollFilter = null;
    this.rollGain = null;
    this.squealGain = null;
  }

  /** A physical crash: explosion boom, debris rattle and fire crackle (or a heavy splash at sea). */
  public playExplosion(inWater: boolean): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    if (inWater) {
      this.playTone(ctx, 90, now, 0.5, 0.16, 'sine');
      this.playNoiseBurst(ctx, now, 1.3, 0.2, 'lowpass', 2400, 0.7, 180);
      this.playNoiseBurst(ctx, now + 0.08, 0.9, 0.09, 'bandpass', 1600, 0.9, 500);
      for (let i = 0; i < 10; i++) {
        this.playNoiseBurst(ctx, now + 0.4 + Math.random() * 1.4, 0.08, 0.025, 'bandpass', 900 + Math.random() * 1600, 3);
      }
      return;
    }
    // Boom: a dropping sine thump plus a long low noise roar
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(95, now);
    osc.frequency.exponentialRampToValueAtTime(26, now + 0.9);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.32, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.1);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 1.15);
    this.playNoiseBurst(ctx, now, 0.12, 0.25, 'highpass', 1800, 0.7);
    this.playNoiseBurst(ctx, now, 1.9, 0.3, 'lowpass', 1600, 0.8, 70);
    // Debris rattle: metal pieces landing over the next second
    for (let i = 0; i < 14; i++) {
      const t = now + 0.25 + Math.random() * 1.2;
      this.playNoiseBurst(ctx, t, 0.05 + Math.random() * 0.06, 0.03 + Math.random() * 0.04, 'bandpass', 1200 + Math.random() * 3000, 5);
    }
    // Fire crackle, thinning out
    for (let i = 0; i < 26; i++) {
      const t = now + 0.6 + Math.pow(Math.random(), 1.6) * 3.2;
      this.playNoiseBurst(ctx, t, 0.025, 0.02 + Math.random() * 0.03, 'highpass', 2500 + Math.random() * 3000, 0.8);
    }
  }

  /** A failed attempt that isn't a crash (for example the Rescue Deadline ran out). */
  public playFailTone(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    [440, 370, 311.13, 261.63].forEach((f, i) =>
      this.playTone(ctx, f, now + i * 0.18, i === 3 ? 0.7 : 0.3, 0.07, 'triangle')
    );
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

  /** A Predator starts its chase: a low growl (a roar for the lion, howls for wolves). */
  public playPredatorGrowl(kind: 'lion' | 'wolves' | 'crocodile' | 'hyena'): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    if (kind === 'wolves') {
      // Two rising-then-falling howls
      [0, 0.35].forEach((delay, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        const t = now + delay;
        const base = i === 0 ? 420 : 520;
        osc.frequency.setValueAtTime(base, t);
        osc.frequency.exponentialRampToValueAtTime(base * 1.6, t + 0.45);
        osc.frequency.exponentialRampToValueAtTime(base * 1.1, t + 1.2);
        gain.gain.setValueAtTime(0.0001, t);
        gain.gain.exponentialRampToValueAtTime(0.05, t + 0.15);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + 1.25);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 1.3);
      });
      return;
    }
    if (kind === 'hyena') {
      // Short "laughing" yips
      for (let i = 0; i < 5; i++) {
        this.playTone(ctx, 700 + (i % 2) * 180, now + i * 0.11, 0.09, 0.045, 'sawtooth');
      }
      return;
    }
    // Lion roar / crocodile hiss-growl: a rumbling sawtooth through a lowpass, with noise
    const lion = kind === 'lion';
    const dur = lion ? 1.3 : 0.9;
    const osc = ctx.createOscillator();
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(lion ? 95 : 70, now);
    osc.frequency.linearRampToValueAtTime(lion ? 140 : 80, now + dur * 0.35);
    osc.frequency.linearRampToValueAtTime(lion ? 75 : 60, now + dur);
    lfo.frequency.value = lion ? 22 : 30;
    lfoGain.gain.value = lion ? 18 : 10;
    lfo.connect(lfoGain);
    lfoGain.connect(osc.frequency);
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(lion ? 900 : 500, now);
    filter.frequency.linearRampToValueAtTime(300, now + dur);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(lion ? 0.11 : 0.07, now + 0.12);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    lfo.start(now);
    osc.stop(now + dur + 0.05);
    lfo.stop(now + dur + 0.05);
    this.playNoiseBurst(ctx, now, dur * 0.8, lion ? 0.03 : 0.04, 'bandpass', lion ? 380 : 2600, 1.1);
  }

  /** A low pass scares a Predator off: a startled yelp and scattering feet. */
  public playPredatorScare(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(900, now);
    osc.frequency.exponentialRampToValueAtTime(380, now + 0.25);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.06, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.3);
    for (let i = 0; i < 6; i++) {
      this.playNoiseBurst(ctx, now + 0.12 + i * 0.07, 0.05, 0.03, 'bandpass', 700 + i * 60, 2);
    }
  }

  /** The Predator reaches the Survivors: a soft cartoon thud and a dust whoosh. */
  public playPounce(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(45, now + 0.35);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.14, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.4);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.45);
    this.playNoiseBurst(ctx, now, 0.6, 0.05, 'lowpass', 1200, 0.8, 300);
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
