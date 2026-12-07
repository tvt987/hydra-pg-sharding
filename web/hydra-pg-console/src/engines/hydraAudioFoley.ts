import type { ShardActivityPhaseId } from "../engine/shardActivityDirector";

export interface HydraAudioSnapshot {
  readonly supported: boolean;
  readonly enabled: boolean;
  readonly suspended: boolean;
  readonly hasContext: boolean;
  readonly activePhase: ShardActivityPhaseId;
  readonly pauseReasons: readonly string[];
}

export type HydraAudioListener = (snapshot: HydraAudioSnapshot) => void;

type AudioContextCtor = new () => AudioContext;

function resolveAudioContextCtor(): AudioContextCtor | null {
  if (typeof window === "undefined") return null;
  const win = window as unknown as {
    AudioContext?: AudioContextCtor;
    webkitAudioContext?: AudioContextCtor;
  };
  return win.AudioContext ?? win.webkitAudioContext ?? null;
}

const PHASE_TICK_INTERVAL_MS: Readonly<Record<ShardActivityPhaseId, number>> = {
  steady_oltp: 520,
  hotspot_skew: 210,
  online_split: 270,
  balanced_ring: 640,
};

// Pentatonic shard ring pitches (Hz) mapped to consistent-hash shard slots S1..S8
const SHARD_TICK_FREQS_HZ: readonly number[] = [
  587.33, // S1 D5
  659.25, // S2 E5
  739.99, // S3 F#5 (hot shard locus)
  880.0, // S4 A5
  987.77, // S5 B5
  1174.66, // S6 D6
  1318.51, // S7 E6 (split target)
  1479.98, // S8 F#6 (split target)
];

/**
 * Procedural Web Audio Distributed PostgreSQL Astrolabe Foley Engine.
 * - Muted by default: creates ZERO AudioContext until explicit user opt-in.
 * - 100% synthesized via Web Audio API ($0, zero external audio assets, CSP-safe).
 * - Synthesizes quiet brass astrolabe room bed, rhythmic consistent-hash shard-routing
 *   ticks, zero-downtime live-rebalance harmonic glide, and crisp 2PC Raft-quorum commit chime.
 * - Auto-silences immediately on tvt:pause-bg-webgl, document.hidden, Docs drawer, or dispose().
 */
export class HydraAudioFoleyEngine {
  private readonly supported: boolean;
  private readonly listeners = new Set<HydraAudioListener>();
  private readonly pauseReasons = new Set<string>();

  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private bedFilter: BiquadFilterNode | null = null;
  private bedGain: GainNode | null = null;
  private bedOscA: OscillatorNode | null = null;
  private bedOscB: OscillatorNode | null = null;
  private bedLfo: OscillatorNode | null = null;
  private bedLfoGain: GainNode | null = null;

  private tickTimerId: number | null = null;
  private tickStep = 0;

  private enabled = false;
  private suspended = false;
  private disposed = false;
  private activePhase: ShardActivityPhaseId = "steady_oltp";
  private lifecycleAttached = false;

  public constructor() {
    this.supported = resolveAudioContextCtor() !== null;
    this.attachLifecycleListeners();
  }

  public getSnapshot(): HydraAudioSnapshot {
    return {
      supported: this.supported,
      enabled: this.enabled,
      suspended: this.suspended,
      hasContext: this.ctx !== null,
      activePhase: this.activePhase,
      pauseReasons: Array.from(this.pauseReasons),
    };
  }

  public subscribe(listener: HydraAudioListener): () => void {
    this.listeners.add(listener);
    listener(this.getSnapshot());
    return () => {
      this.listeners.delete(listener);
    };
  }

  public enable(): boolean {
    if (this.disposed) return false;
    if (!this.supported) {
      this.enabled = false;
      this.emit();
      return false;
    }

    if (!this.ctx) {
      const ok = this.initAudioGraph();
      if (!ok) {
        this.enabled = false;
        this.emit();
        return false;
      }
    }

    this.enabled = true;
    this.syncPlaybackState();
    if (!this.isExternallySilenced()) {
      this.playPhaseTransitionCue(this.activePhase);
    }
    this.emit();
    return true;
  }

  public disable(): void {
    if (!this.enabled && !this.ctx) return;
    this.enabled = false;
    this.stopTickScheduler();
    this.silenceMasterImmediate();
    if (this.ctx && this.ctx.state === "running") {
      this.ctx.suspend().catch(() => {});
    }
    this.suspended = this.ctx !== null;
    this.emit();
  }

  public toggle(): boolean {
    if (this.enabled) {
      this.disable();
      return false;
    }
    return this.enable();
  }

  public setPhase(phase: ShardActivityPhaseId, triggerCue = true): void {
    const changed = phase !== this.activePhase;
    this.activePhase = phase;
    this.tuneBedForPhase(phase);

    if (this.enabled && !this.isExternallySilenced()) {
      if (changed) {
        this.restartTickScheduler();
        if (triggerCue) {
          this.playPhaseTransitionCue(phase);
        }
      }
    }
    if (changed) {
      this.emit();
    }
  }

  public setExternalPause(reason: string, paused: boolean): void {
    if (this.disposed) return;
    const had = this.pauseReasons.has(reason);
    if (paused && !had) {
      this.pauseReasons.add(reason);
      this.syncPlaybackState();
      this.emit();
    } else if (!paused && had) {
      this.pauseReasons.delete(reason);
      this.syncPlaybackState();
      this.emit();
    }
  }

  public playPhaseTransitionCue(phase: ShardActivityPhaseId): void {
    if (!this.canSynthesizeNow()) return;
    if (phase === "online_split") {
      this.playRebalanceGlide();
    } else if (phase === "balanced_ring") {
      this.playQuorumCommitChime();
    } else if (phase === "hotspot_skew") {
      this.playHotspotAlertPulse();
    } else {
      this.playSteadyRingChime();
    }
  }

  /**
   * Zero-downtime live-rebalance harmonic glide:
   * dual warm oscillators gliding seamlessly up a musical fifth across 650ms.
   */
  public playRebalanceGlide(): void {
    if (!this.canSynthesizeNow() || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const filter = this.ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(720, now);
    filter.frequency.exponentialRampToValueAtTime(1480, now + 0.62);
    filter.Q.value = 1.8;

    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(0.11, now + 0.08);
    env.gain.exponentialRampToValueAtTime(0.0001, now + 0.72);

    const osc1 = this.ctx.createOscillator();
    osc1.type = "sine";
    osc1.frequency.setValueAtTime(293.66, now); // D4
    osc1.frequency.exponentialRampToValueAtTime(440.0, now + 0.64); // A4

    const osc2 = this.ctx.createOscillator();
    osc2.type = "triangle";
    osc2.frequency.setValueAtTime(440.0, now); // A4
    osc2.frequency.exponentialRampToValueAtTime(659.25, now + 0.64); // E5

    osc1.connect(filter);
    osc2.connect(filter);
    filter.connect(env);
    env.connect(this.masterGain);

    osc1.start(now);
    osc2.start(now);
    osc1.stop(now + 0.75);
    osc2.stop(now + 0.75);
  }

  /**
   * Crisp 2PC Raft-quorum commit chime:
   * quick Prepare ping followed 85ms later by bright Commit harmonic triad.
   */
  public playQuorumCommitChime(): void {
    if (!this.canSynthesizeNow() || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const notes: readonly [number, number, number, number][] = [
      // [freqHz, startOffsetSec, durationSec, peakGain]
      [587.33, 0.0, 0.22, 0.085], // Prepare D5
      [880.0, 0.085, 0.38, 0.1], // Commit A5
      [1174.66, 0.11, 0.42, 0.055], // Raft Quorum harmonic D6
    ];

    for (let i = 0; i < notes.length; i++) {
      const [freq, offset, dur, peak] = notes[i];
      const t0 = now + offset;
      const osc = this.ctx.createOscillator();
      osc.type = i === 2 ? "sine" : "triangle";
      osc.frequency.setValueAtTime(freq, t0);

      const env = this.ctx.createGain();
      env.gain.setValueAtTime(0.0001, t0);
      env.gain.linearRampToValueAtTime(peak, t0 + 0.012);
      env.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

      osc.connect(env);
      env.connect(this.masterGain);
      osc.start(t0);
      osc.stop(t0 + dur + 0.02);
    }
  }

  public playTourStepCue(stopIndex: number): void {
    if (!this.canSynthesizeNow() || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const baseFreq = SHARD_TICK_FREQS_HZ[(stopIndex * 2) % SHARD_TICK_FREQS_HZ.length];
    const osc = this.ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(baseFreq * 0.75, now);
    osc.frequency.exponentialRampToValueAtTime(baseFreq, now + 0.11);

    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(0.065, now + 0.015);
    env.gain.exponentialRampToValueAtTime(0.0001, now + 0.24);

    osc.connect(env);
    env.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.26);
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.enabled = false;
    this.stopTickScheduler();
    this.detachLifecycleListeners();

    try {
      this.bedOscA?.stop();
      this.bedOscB?.stop();
      this.bedLfo?.stop();
    } catch {
      // Oscillators may already be stopped
    }
    this.bedOscA?.disconnect();
    this.bedOscB?.disconnect();
    this.bedLfo?.disconnect();
    this.bedLfoGain?.disconnect();
    this.bedFilter?.disconnect();
    this.bedGain?.disconnect();
    this.masterGain?.disconnect();

    this.bedOscA = null;
    this.bedOscB = null;
    this.bedLfo = null;
    this.bedLfoGain = null;
    this.bedFilter = null;
    this.bedGain = null;
    this.masterGain = null;

    if (this.ctx) {
      const closing = this.ctx;
      this.ctx = null;
      closing.close().catch(() => {});
    }

    this.suspended = true;
    this.pauseReasons.clear();
    this.emit();
    this.listeners.clear();
  }

  private initAudioGraph(): boolean {
    const Ctor = resolveAudioContextCtor();
    if (!Ctor) return false;
    try {
      const ctx = new Ctor();
      const masterGain = ctx.createGain();
      masterGain.gain.setValueAtTime(0.0001, ctx.currentTime);
      masterGain.connect(ctx.destination);

      // Quiet brass astrolabe room bed (warm D2 + A2 harmonic drone through soft low-pass)
      const bedFilter = ctx.createBiquadFilter();
      bedFilter.type = "lowpass";
      bedFilter.frequency.setValueAtTime(240, ctx.currentTime);
      bedFilter.Q.value = 1.1;

      const bedGain = ctx.createGain();
      bedGain.gain.setValueAtTime(0.042, ctx.currentTime);

      const bedOscA = ctx.createOscillator();
      bedOscA.type = "sine";
      bedOscA.frequency.setValueAtTime(73.42, ctx.currentTime); // D2

      const bedOscB = ctx.createOscillator();
      bedOscB.type = "triangle";
      bedOscB.frequency.setValueAtTime(110.0, ctx.currentTime); // A2

      // Gentle observatory breathing LFO modulating filter cutoff
      const bedLfo = ctx.createOscillator();
      bedLfo.type = "sine";
      bedLfo.frequency.setValueAtTime(0.18, ctx.currentTime);
      const bedLfoGain = ctx.createGain();
      bedLfoGain.gain.setValueAtTime(28, ctx.currentTime);
      bedLfo.connect(bedLfoGain);
      bedLfoGain.connect(bedFilter.frequency);

      bedOscA.connect(bedFilter);
      bedOscB.connect(bedFilter);
      bedFilter.connect(bedGain);
      bedGain.connect(masterGain);

      bedOscA.start();
      bedOscB.start();
      bedLfo.start();

      this.ctx = ctx;
      this.masterGain = masterGain;
      this.bedFilter = bedFilter;
      this.bedGain = bedGain;
      this.bedOscA = bedOscA;
      this.bedOscB = bedOscB;
      this.bedLfo = bedLfo;
      this.bedLfoGain = bedLfoGain;

      this.tuneBedForPhase(this.activePhase);
      return true;
    } catch {
      return false;
    }
  }

  private tuneBedForPhase(phase: ShardActivityPhaseId): void {
    if (!this.ctx || !this.bedFilter || !this.bedGain) return;
    const now = this.ctx.currentTime;
    const cutoff =
      phase === "hotspot_skew"
        ? 340
        : phase === "online_split"
          ? 295
          : phase === "balanced_ring"
            ? 220
            : 245;
    const level = phase === "hotspot_skew" ? 0.054 : 0.04;
    this.bedFilter.frequency.setTargetAtTime(cutoff, now, 0.14);
    this.bedGain.gain.setTargetAtTime(level, now, 0.14);
  }

  private isExternallySilenced(): boolean {
    if (this.pauseReasons.size > 0) return true;
    if (typeof document !== "undefined" && document.hidden) return true;
    return false;
  }

  private canSynthesizeNow(): boolean {
    return (
      !this.disposed &&
      this.enabled &&
      !this.isExternallySilenced() &&
      this.ctx !== null &&
      this.masterGain !== null
    );
  }

  private syncPlaybackState(): void {
    if (!this.ctx || !this.masterGain) return;
    const shouldPlay = this.enabled && !this.isExternallySilenced();
    const now = this.ctx.currentTime;

    if (shouldPlay) {
      this.suspended = false;
      if (this.ctx.state === "suspended") {
        this.ctx.resume().catch(() => {});
      }
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(0.75, now, 0.05);
      this.restartTickScheduler();
    } else {
      this.suspended = true;
      this.stopTickScheduler();
      this.silenceMasterImmediate();
      if (this.ctx.state === "running") {
        this.ctx.suspend().catch(() => {});
      }
    }
  }

  private silenceMasterImmediate(): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    this.masterGain.gain.cancelScheduledValues(now);
    this.masterGain.gain.setTargetAtTime(0.0001, now, 0.015);
  }

  private restartTickScheduler(): void {
    this.stopTickScheduler();
    if (!this.enabled || this.isExternallySilenced() || typeof window === "undefined") return;
    const intervalMs = PHASE_TICK_INTERVAL_MS[this.activePhase];
    this.tickTimerId = window.setInterval(() => {
      this.playRoutingTick();
    }, intervalMs);
  }

  private stopTickScheduler(): void {
    if (this.tickTimerId !== null && typeof window !== "undefined") {
      window.clearInterval(this.tickTimerId);
      this.tickTimerId = null;
    }
  }

  private playRoutingTick(): void {
    if (!this.canSynthesizeNow() || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const step = this.tickStep++;

    // Choose consistent-hash shard slot pitch matching current phase
    let shardSlot = step % 6;
    if (this.activePhase === "hotspot_skew") {
      shardSlot = step % 5 < 4 ? 2 : step % 6; // heavy bias to shard-03
    } else if (this.activePhase === "online_split") {
      shardSlot = step % 3 === 0 ? (step % 2 === 0 ? 6 : 7) : step % 8;
    } else if (this.activePhase === "balanced_ring") {
      shardSlot = step % 8;
    }

    const freq = SHARD_TICK_FREQS_HZ[shardSlot];
    const osc = this.ctx.createOscillator();
    osc.type = this.activePhase === "hotspot_skew" && shardSlot === 2 ? "triangle" : "sine";
    osc.frequency.setValueAtTime(freq, now);

    const filter = this.ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(freq * 1.15, now);
    filter.Q.value = 3.2;

    const env = this.ctx.createGain();
    const peak = this.activePhase === "hotspot_skew" ? 0.042 : 0.028;
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(peak, now + 0.005);
    env.gain.exponentialRampToValueAtTime(0.0001, now + 0.055);

    osc.connect(filter);
    filter.connect(env);
    env.connect(this.masterGain);

    osc.start(now);
    osc.stop(now + 0.065);
  }

  private playHotspotAlertPulse(): void {
    if (!this.canSynthesizeNow() || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const pulses = [
      [523.25, 0.0],
      [493.88, 0.11],
    ] as const;
    for (const [freq, offset] of pulses) {
      const t0 = now + offset;
      const osc = this.ctx.createOscillator();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(freq, t0);
      const env = this.ctx.createGain();
      env.gain.setValueAtTime(0.0001, t0);
      env.gain.linearRampToValueAtTime(0.075, t0 + 0.01);
      env.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.14);
      osc.connect(env);
      env.connect(this.masterGain);
      osc.start(t0);
      osc.stop(t0 + 0.16);
    }
  }

  private playSteadyRingChime(): void {
    if (!this.canSynthesizeNow() || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const notes = [
      [440.0, 0.0],
      [659.25, 0.07],
    ] as const;
    for (const [freq, offset] of notes) {
      const t0 = now + offset;
      const osc = this.ctx.createOscillator();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, t0);
      const env = this.ctx.createGain();
      env.gain.setValueAtTime(0.0001, t0);
      env.gain.linearRampToValueAtTime(0.065, t0 + 0.012);
      env.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.24);
      osc.connect(env);
      env.connect(this.masterGain);
      osc.start(t0);
      osc.stop(t0 + 0.26);
    }
  }

  private readonly handleVisibilityChange = (): void => {
    if (typeof document === "undefined") return;
    this.setExternalPause("document-hidden", document.hidden);
  };

  private readonly handleModalPause = (ev: Event): void => {
    const paused = Boolean((ev as CustomEvent<{ paused?: boolean }>).detail?.paused);
    this.setExternalPause("bg-webgl-paused", paused);
  };

  private attachLifecycleListeners(): void {
    if (this.lifecycleAttached) return;
    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", this.handleVisibilityChange);
      if (document.hidden) {
        this.pauseReasons.add("document-hidden");
      }
    }
    if (typeof window !== "undefined") {
      window.addEventListener("tvt:pause-bg-webgl", this.handleModalPause);
    }
    this.lifecycleAttached = true;
  }

  private detachLifecycleListeners(): void {
    if (!this.lifecycleAttached) return;
    if (typeof document !== "undefined") {
      document.removeEventListener("visibilitychange", this.handleVisibilityChange);
    }
    if (typeof window !== "undefined") {
      window.removeEventListener("tvt:pause-bg-webgl", this.handleModalPause);
    }
    this.lifecycleAttached = false;
  }

  private emit(): void {
    const snap = this.getSnapshot();
    for (const listener of this.listeners) {
      listener(snap);
    }
  }
}
