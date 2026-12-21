import { ref } from 'vue';

export interface EngineSoundTelemetry {
  speed: number;
  maxSpeed: number;
  accelerating: boolean;
  braking: boolean;
  boosting: boolean;
  drifting: boolean;
  active: boolean;
}

class SoundEngine {
  private ctx: AudioContext | null = null;
  private muted = false;
  private adMuted = false;

  // Continuous engine audio nodes
  private engineMainOsc: OscillatorNode | null = null;
  private engineSubOsc: OscillatorNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private engineGain: GainNode | null = null;

  // Interval guard for ongoing dynamic effects (tire screech / slip)
  private lastSkidTimestamp = 0;

  public setMuted(value: boolean): void {
    this.muted = value;
    if (this.muted) {
      this.stopEngine();
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setAdMuted(value: boolean): void {
    this.adMuted = value;
    if (this.adMuted) {
      this.stopEngine();
      if (this.ctx && this.ctx.state === 'running') {
        void this.ctx.suspend().catch(() => {});
      }
    } else if (!this.muted && this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
  }

  public isAdMuted(): boolean {
    return this.adMuted;
  }

  private ensureContext(): AudioContext | null {
    if (this.muted || this.adMuted || typeof window === 'undefined') return null;

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;

    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }

    return this.ctx;
  }

  private ensureEngineNodes(ctx: AudioContext): void {
    if (this.engineMainOsc && this.engineSubOsc && this.engineFilter && this.engineGain) {
      return;
    }

    const now = ctx.currentTime;

    // Main oscillator (metallic engine growl)
    const mainOsc = ctx.createOscillator();
    mainOsc.type = 'sawtooth';
    mainOsc.frequency.setValueAtTime(52, now);

    // Sub-bass oscillator (exhaust weight)
    const subOsc = ctx.createOscillator();
    subOsc.type = 'triangle';
    subOsc.frequency.setValueAtTime(26, now);

    // Low-pass filter that opens up with RPM and throttle
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(220, now);
    filter.Q.setValueAtTime(2.4, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);

    mainOsc.connect(filter);
    subOsc.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);

    mainOsc.start(now);
    subOsc.start(now);

    this.engineMainOsc = mainOsc;
    this.engineSubOsc = subOsc;
    this.engineFilter = filter;
    this.engineGain = gain;
  }

  /**
   * Updates continuous engine audio and dynamic sound effects on each game frame.
   */
  public updateEngine(telemetry: EngineSoundTelemetry): void {
    if (this.muted || this.adMuted || !telemetry.active) {
      this.stopEngine();
      return;
    }

    const ctx = this.ensureContext();
    if (!ctx) return;

    this.ensureEngineNodes(ctx);
    if (!this.engineMainOsc || !this.engineSubOsc || !this.engineFilter || !this.engineGain) {
      return;
    }

    const now = ctx.currentTime;
    const safeMax = Math.max(1, telemetry.maxSpeed);
    const ratio = Math.max(0, Math.min(1.3, telemetry.speed / safeMax));

    // Simulate 4 virtual gears so the engine sounds like a race car
    const gearCount = 4;
    const scaledGear = Math.min(gearCount - 0.001, ratio * gearCount);
    const gearIndex = Math.floor(scaledGear);
    const gearProgress = scaledGear - gearIndex;

    const baseIdleFreq = 46 + gearIndex * 14;
    const revSpan = 72 + gearIndex * 12;
    const boostBonus = telemetry.boosting ? 28 : 0;
    const throttleBonus = telemetry.accelerating ? 14 : telemetry.braking ? -8 : 0;

    const targetMainFreq = Math.max(
      38,
      baseIdleFreq + gearProgress * revSpan + boostBonus + throttleBonus,
    );
    const targetSubFreq = targetMainFreq * 0.5;

    // Filter cutoff and gain scale with throttle and speed
    const targetCutoff =
      180 + ratio * 620 + (telemetry.accelerating ? 260 : 0) + (telemetry.boosting ? 420 : 0);

    const targetVolume =
      0.028 +
      ratio * 0.042 +
      (telemetry.accelerating ? 0.022 : 0) +
      (telemetry.boosting ? 0.025 : 0);

    this.engineMainOsc.frequency.setTargetAtTime(targetMainFreq, now, 0.045);
    this.engineSubOsc.frequency.setTargetAtTime(targetSubFreq, now, 0.045);
    this.engineFilter.frequency.setTargetAtTime(targetCutoff, now, 0.06);
    this.engineGain.gain.setTargetAtTime(targetVolume, now, 0.06);

    // Periodic tire screech while drifting at high speed
    if (telemetry.drifting && telemetry.speed > 130) {
      const perfNow = performance.now();
      if (perfNow - this.lastSkidTimestamp > 140) {
        this.lastSkidTimestamp = perfNow;
        this.playTireScreech();
      }
    }
  }

  public stopEngine(): void {
    if (!this.ctx) return;

    if (this.engineGain) {
      try {
        this.engineGain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.04);
      } catch {
        // Ignore if the audio context is already closed
      }
    }
  }

  private playTireScreech(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const bufferSize = Math.floor(ctx.sampleRate * 0.13);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);

    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize * 0.65));
    }

    const noise = ctx.createBufferSource();
    noise.buffer = buffer;

    const bandpass = ctx.createBiquadFilter();
    bandpass.type = 'bandpass';
    bandpass.frequency.setValueAtTime(1450, now);
    bandpass.Q.setValueAtTime(4.5, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.045, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);

    noise.connect(bandpass);
    bandpass.connect(gain);
    gain.connect(ctx.destination);

    noise.start(now);
    noise.stop(now + 0.13);
  }

  public playBoost(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(160, now);
    osc.frequency.exponentialRampToValueAtTime(420, now + 0.14);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.08, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + 0.16);
  }

  public playDrift(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(290, now);
    osc.frequency.linearRampToValueAtTime(210, now + 0.12);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.07, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + 0.14);
  }

  public playCheckpoint(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const freqs = [587.33, 880]; // D5 -> A5
    freqs.forEach((freq, i) => {
      const start = ctx.currentTime + i * 0.065;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);

      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.14, start + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.13);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(start);
      osc.stop(start + 0.14);
    });
  }

  public playCollision(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'square';
    osc.frequency.setValueAtTime(145, now);
    osc.frequency.exponentialRampToValueAtTime(48, now + 0.22);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.15, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.23);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + 0.24);
  }

  public playPass(): void {
    this.stopEngine();
    const ctx = this.ensureContext();
    if (!ctx) return;

    const notes = [523.25, 659.25, 783.99, 1046.5]; // C5, E5, G5, C6
    notes.forEach((freq, idx) => {
      const start = ctx.currentTime + idx * 0.09;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, start);

      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.16, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.28);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(start);
      osc.stop(start + 0.3);
    });
  }

  public playFail(): void {
    this.stopEngine();
    const ctx = this.ensureContext();
    if (!ctx) return;

    const notes = [311.13, 277.18, 220]; // Eb4, Db4, A3
    notes.forEach((freq, idx) => {
      const start = ctx.currentTime + idx * 0.12;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, start);

      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.12, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.22);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(start);
      osc.stop(start + 0.24);
    });
  }

  public dispose(): void {
    this.adMuted = false;
    this.stopEngine();
    if (this.engineMainOsc) {
      try {
        this.engineMainOsc.stop();
        this.engineMainOsc.disconnect();
      } catch {
        // Ignore errors during cleanup
      }
      this.engineMainOsc = null;
    }
    if (this.engineSubOsc) {
      try {
        this.engineSubOsc.stop();
        this.engineSubOsc.disconnect();
      } catch {
        // Ignore errors during cleanup
      }
      this.engineSubOsc = null;
    }
    try {
      this.engineFilter?.disconnect();
      this.engineGain?.disconnect();
    } catch {
      // Ignore errors during cleanup
    }
    this.engineFilter = null;
    this.engineGain = null;

    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}

const engine = new SoundEngine();

export function useSoundFX() {
  const muted = ref(engine.isMuted());

  const toggleMute = () => {
    muted.value = !muted.value;
    engine.setMuted(muted.value);
  };

  const setAdMuted = (value: boolean) => {
    engine.setAdMuted(value);
  };

  const suspendForAd = () => {
    engine.setAdMuted(true);
  };

  const resumeAfterAd = () => {
    engine.setAdMuted(false);
  };

  return {
    muted,
    toggleMute,
    setAdMuted,
    suspendForAd,
    resumeAfterAd,
    updateEngineSound: (telemetry: EngineSoundTelemetry) => engine.updateEngine(telemetry),
    stopEngineSound: () => engine.stopEngine(),
    playBoost: () => engine.playBoost(),
    playDrift: () => engine.playDrift(),
    playCheckpoint: () => engine.playCheckpoint(),
    playCollision: () => engine.playCollision(),
    playPass: () => engine.playPass(),
    playFail: () => engine.playFail(),
    dispose: () => engine.dispose(),
  };
}
