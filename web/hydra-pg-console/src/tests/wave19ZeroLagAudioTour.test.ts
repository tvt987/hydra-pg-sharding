import { afterEach, describe, expect, it, vi } from "vitest";
import viteCfg from "../../vite.config.ts?raw";
import appSrc from "../App.tsx?raw";
import workbenchSrc from "../components/WorkbenchDeep.tsx?raw";
import stageSrc from "../components/HydraAstrolabeStage.tsx?raw";
import runtimeSrc from "../graphics/studioStageRuntime.ts?raw";
import sceneSrc from "../graphics/hydraAstrolabeScene.ts?raw";
import audioSrc from "../engines/hydraAudioFoley.ts?raw";
import tourSrc from "../engines/hydraGuidedTour.ts?raw";
import {
  detectRenderTier,
  isPostProcessingBypassed,
} from "../graphics/studioStageRuntime";
import {
  c2Smoothstep,
  createMutableCameraPose,
  HYDRA_GUIDED_TOUR_STOPS,
  HydraGuidedTourController,
  interpolateCameraPoseC2,
  shortestAngleDelta,
} from "../engines/hydraGuidedTour";
import { HydraAudioFoleyEngine } from "../engines/hydraAudioFoley";
import { TRANSLATIONS } from "../i18n/translations";

interface MockAudioParam {
  value: number;
  setValueAtTime: ReturnType<typeof vi.fn>;
  linearRampToValueAtTime: ReturnType<typeof vi.fn>;
  exponentialRampToValueAtTime: ReturnType<typeof vi.fn>;
  setTargetAtTime: ReturnType<typeof vi.fn>;
  cancelScheduledValues: ReturnType<typeof vi.fn>;
}

function createMockAudioParam(initial = 0): MockAudioParam {
  return {
    value: initial,
    setValueAtTime: vi.fn(),
    linearRampToValueAtTime: vi.fn(),
    exponentialRampToValueAtTime: vi.fn(),
    setTargetAtTime: vi.fn(),
    cancelScheduledValues: vi.fn(),
  };
}

class MockAudioContext {
  public static instances: MockAudioContext[] = [];
  public state: "running" | "suspended" | "closed" = "running";
  public currentTime = 1.0;
  public readonly destination = {};
  public readonly oscillators: Array<{
    type: string;
    frequency: MockAudioParam;
    connect: ReturnType<typeof vi.fn>;
    disconnect: ReturnType<typeof vi.fn>;
    start: ReturnType<typeof vi.fn>;
    stop: ReturnType<typeof vi.fn>;
  }> = [];
  public readonly gains: Array<{
    gain: MockAudioParam;
    connect: ReturnType<typeof vi.fn>;
    disconnect: ReturnType<typeof vi.fn>;
  }> = [];
  public readonly suspend = vi.fn(async () => {
    this.state = "suspended";
  });
  public readonly resume = vi.fn(async () => {
    this.state = "running";
  });
  public readonly close = vi.fn(async () => {
    this.state = "closed";
  });

  public constructor() {
    MockAudioContext.instances.push(this);
  }

  public createGain() {
    const node = {
      gain: createMockAudioParam(1),
      connect: vi.fn(),
      disconnect: vi.fn(),
    };
    this.gains.push(node);
    return node;
  }

  public createOscillator() {
    const node = {
      type: "sine",
      frequency: createMockAudioParam(440),
      connect: vi.fn(),
      disconnect: vi.fn(),
      start: vi.fn(),
      stop: vi.fn(),
    };
    this.oscillators.push(node);
    return node;
  }

  public createBiquadFilter() {
    return {
      type: "lowpass",
      frequency: createMockAudioParam(300),
      Q: createMockAudioParam(1),
      connect: vi.fn(),
      disconnect: vi.fn(),
    };
  }
}

describe("Wave 19G: Zero-Lag Hardening, Procedural Web Audio Foley & 4-Stop Guided Tour", () => {
  const originalAudioCtx = (window as unknown as Record<string, unknown>).AudioContext;
  const originalWebkitAudioCtx = (window as unknown as Record<string, unknown>).webkitAudioContext;

  afterEach(() => {
    MockAudioContext.instances = [];
    (window as unknown as Record<string, unknown>).AudioContext = originalAudioCtx;
    (window as unknown as Record<string, unknown>).webkitAudioContext = originalWebkitAudioCtx;
    vi.restoreAllMocks();
  });

  it("enforces lean T=0 bundle preload hygiene and lightweight preload-helper placement", () => {
    expect(viteCfg).toContain("modulePreload");
    expect(viteCfg).toContain("resolveDependencies");
    expect(viteCfg).toContain("ProjectDocsDrawer");
    expect(viteCfg).toContain("workbench-deep");
    expect(viteCfg).toContain("postprocessing");
    expect(viteCfg).toContain("three-postprocessing");
    expect(viteCfg).toContain("vite/preload-helper");
    expect(appSrc).toMatch(/lazy\(\s*\(\)\s*=>\s*import\("\.\/components\/HydraAstrolabeStage"\)/);
    expect(appSrc).toMatch(/lazy\(\s*\(\)\s*=>\s*import\("\.\/components\/WorkbenchDeep"\)/);
    expect(appSrc).toMatch(/lazy\(\s*\(\)\s*=>\s*import\("\.\/components\/ProjectDocsDrawer"\)/);
  });

  it("clamps shadow maps <= 1024 on GPU and 512 BasicShadowMap on SwiftShader with zero static postprocessing or PointLights", () => {
    const swTier = detectRenderTier(null);
    expect(swTier.tier).toBe("balanced-swiftshader");
    expect(swTier.shadowMapSize).toBe(512);
    expect(swTier.enableBloom).toBe(false);
    expect(swTier.shadowAutoUpdate).toBe(false);
    expect(isPostProcessingBypassed(swTier)).toBe(true);

    const mockDiscreteGl = {
      RENDERER: 0x1f01,
      VENDOR: 0x1f00,
      getExtension: () => ({
        UNMASKED_RENDERER_WEBGL: 0x9246,
        UNMASKED_VENDOR_WEBGL: 0x9245,
      }),
      getParameter: (param: number) =>
        param === 0x9246 ? "ANGLE (NVIDIA, NVIDIA GeForce RTX 4070)" : "Google Inc.",
    } as unknown as WebGL2RenderingContext;

    const gpuTier = detectRenderTier(mockDiscreteGl);
    expect(gpuTier.tier).toBe("high-gpu");
    expect(gpuTier.shadowMapSize).toBeLessThanOrEqual(1024);
    expect(gpuTier.shadowMapSize).toBe(1024);

    // Integrated GPU always bypasses optional bloom/postprocessing
    expect(
      isPostProcessingBypassed({
        ...gpuTier,
        rendererString: "ANGLE (Intel, Intel(R) Iris(R) Xe Graphics)",
        enableBloom: true,
      })
    ).toBe(true);

    expect(runtimeSrc).toContain("THREE.BasicShadowMap");
    expect(runtimeSrc).not.toContain("shadowMapSize: 2048");
    expect(sceneSrc).not.toMatch(/shadowSize\s*=\s*isSw\s*\?\s*512\s*:\s*2048/);
    expect(sceneSrc).toContain("Math.min(1024");

    // Zero static postprocessing, zero PointLight, zero backdrop-filter, zero external URLs, zero UI emojis
    const allSources = [appSrc, stageSrc, runtimeSrc, sceneSrc, audioSrc, tourSrc].join("\n");
    expect(allSources).not.toMatch(/import\s+.*(EffectComposer|UnrealBloomPass|OutputPass)/);
    expect(allSources).not.toMatch(/new\s+(?:THREE\.)?PointLight\b/);
    expect(allSources).not.toMatch(/backdrop-filter|backdrop-blur/i);
    expect(allSources).not.toMatch(/https?:\/\//i);
    const emojiRe = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
    expect(emojiRe.test(allSources)).toBe(false);

    // Ensure updateInstancedTowerParts uses pre-allocated shardMap (0 per-frame Map alloc)
    const updateIdx = sceneSrc.indexOf("private updateInstancedTowerParts");
    const onFrameIdx = sceneSrc.indexOf("private readonly onFrame");
    expect(updateIdx).toBeGreaterThan(0);
    expect(onFrameIdx).toBeGreaterThan(updateIdx);
    const updateBody = sceneSrc.slice(updateIdx, onFrameIdx);
    expect(updateBody).not.toContain("new Map");
  });

  it("wraps non-urgent sharding/WAL/2PC/slider computations in useDeferredValue and startTransition", () => {
    expect(appSrc).toContain("useDeferredValue");
    expect(appSrc).toContain("startTransition");
    expect(workbenchSrc).toContain("useDeferredValue");
    expect(workbenchSrc).toContain("startTransition");
  });

  it("computes C2 smoothstep camera glides and shortest-angle spherical wrap accurately", () => {
    expect(c2Smoothstep(-0.5)).toBe(0);
    expect(c2Smoothstep(0)).toBe(0);
    expect(c2Smoothstep(0.5)).toBeCloseTo(0.5, 6);
    expect(c2Smoothstep(1)).toBe(1);
    expect(c2Smoothstep(2)).toBe(1);
    expect(c2Smoothstep(Number.NaN)).toBe(0);

    // Numerical check for C1 (first derivative -> 0) and C2 (second derivative -> 0) at endpoints
    const eps = 1e-4;
    const d1Start = (c2Smoothstep(eps) - c2Smoothstep(0)) / eps;
    const d1End = (c2Smoothstep(1) - c2Smoothstep(1 - eps)) / eps;
    expect(Math.abs(d1Start)).toBeLessThan(1e-6);
    expect(Math.abs(d1End)).toBeLessThan(1e-6);

    const d2Start = (c2Smoothstep(2 * eps) - 2 * c2Smoothstep(eps) + c2Smoothstep(0)) / (eps * eps);
    const d2End = (c2Smoothstep(1) - 2 * c2Smoothstep(1 - eps) + c2Smoothstep(1 - 2 * eps)) / (eps * eps);
    expect(Math.abs(d2Start)).toBeLessThan(1e-2);
    expect(Math.abs(d2End)).toBeLessThan(1e-2);
    expect(c2Smoothstep(0.25) + c2Smoothstep(0.75)).toBeCloseTo(1, 6);

    // Shortest angle wrap across +/- PI boundary
    expect(shortestAngleDelta(Math.PI - 0.1, -Math.PI + 0.1)).toBeCloseTo(0.2, 5);
    expect(shortestAngleDelta(-Math.PI + 0.1, Math.PI - 0.1)).toBeCloseTo(-0.2, 5);

    // Zero-allocation pose interpolation mutates caller buffer directly
    const out = createMutableCameraPose();
    const from = HYDRA_GUIDED_TOUR_STOPS[0].pose;
    const to = HYDRA_GUIDED_TOUR_STOPS[1].pose;
    const returned = interpolateCameraPoseC2(from, to, 1.0, out);
    expect(returned).toBe(out);
    expect(out.pitch).toBeCloseTo(to.pitch, 6);
    expect(out.radius).toBeCloseTo(to.radius, 6);
    expect(out.targetX).toBeCloseTo(to.targetX, 6);
  });

  it("drives 4-stop Guided Cinematic Camera Tour across all stops and cancels gracefully on manual input", () => {
    expect(HYDRA_GUIDED_TOUR_STOPS).toHaveLength(4);
    expect(HYDRA_GUIDED_TOUR_STOPS.map((s) => s.linkedPhase)).toEqual([
      "steady_oltp",
      "hotspot_skew",
      "online_split",
      "balanced_ring",
    ]);

    for (const stop of HYDRA_GUIDED_TOUR_STOPS) {
      expect(stop.titleEn.length).toBeGreaterThan(10);
      expect(stop.titleVi.length).toBeGreaterThan(10);
      expect(stop.captionEn.length).toBeGreaterThan(10);
      expect(stop.captionVi.length).toBeGreaterThan(10);
      expect(stop.titleEn).not.toMatch(/DBA|Database Architect/i);
      expect(stop.titleVi).not.toMatch(/DBA|Kiến Trúc Sư/i);
      expect(stop.captionEn).not.toMatch(/\bDBA\b|Database Architect/i);
      expect(stop.captionVi).not.toMatch(/\bDBA\b|Kiến Trúc Sư/i);
    }
    expect(HYDRA_GUIDED_TOUR_STOPS[0].id).toBe("splitter-console");
    expect(HYDRA_GUIDED_TOUR_STOPS[0].titleEn).toContain("Brass Shard-Splitter Arm");
    expect(HYDRA_GUIDED_TOUR_STOPS[0].titleVi).toContain("Tay Tách Shard Đồng Thau");
    expect(TRANSLATIONS.en.studio.phaseSkewHint).not.toMatch(/\bDBA\b/i);
    expect(TRANSLATIONS.vi.studio.phaseSkewHint).not.toMatch(/\bDBA\b|Kiến trúc sư/i);

    const ctrl = new HydraGuidedTourController();
    const out = createMutableCameraPose();
    expect(ctrl.isActive()).toBe(false);

    const startSnap = ctrl.start(createMutableCameraPose(), 0);
    expect(startSnap.active).toBe(true);
    expect(startSnap.stopIndex).toBe(0);
    expect(startSnap.segment).toBe("gliding");

    // Step through glide into dwelling
    const mid = ctrl.step(0.6, out);
    expect(mid.active).toBe(true);
    expect(mid.stopChanged).toBe(false);

    ctrl.step(0.7, out);
    expect(ctrl.getSnapshot().segment).toBe("dwelling");

    // Finish dwell -> automatically advances to Stop 1 (index 1)
    const advance = ctrl.step(5.0, out);
    expect(advance.stopChanged).toBe(true);
    expect(advance.stop.index).toBe(1);
    expect(advance.stop.linkedPhase).toBe("hotspot_skew");

    // Manual next/prev stop navigation wraps cleanly across 0..3
    ctrl.prevStop(out);
    expect(ctrl.getSnapshot().stopIndex).toBe(0);
    ctrl.prevStop(out);
    expect(ctrl.getSnapshot().stopIndex).toBe(3);
    ctrl.nextStop(out);
    expect(ctrl.getSnapshot().stopIndex).toBe(0);

    // Graceful cancellation on pointer drag or wheel
    const cancelled = ctrl.cancel("pointer-drag");
    expect(cancelled.active).toBe(false);
    expect(cancelled.lastCancelReason).toBe("pointer-drag");
    expect(ctrl.isActive()).toBe(false);
  });

  it("keeps Web Audio Foley muted by default with safe no-op fallback when AudioContext is absent", () => {
    delete (window as unknown as Record<string, unknown>).AudioContext;
    delete (window as unknown as Record<string, unknown>).webkitAudioContext;

    const engine = new HydraAudioFoleyEngine();
    const init = engine.getSnapshot();
    expect(init.supported).toBe(false);
    expect(init.enabled).toBe(false);
    expect(init.hasContext).toBe(false);

    // Safe no-op calls never throw
    expect(engine.toggle()).toBe(false);
    expect(() => engine.setPhase("online_split", true)).not.toThrow();
    expect(() => engine.playRebalanceGlide()).not.toThrow();
    expect(() => engine.playQuorumCommitChime()).not.toThrow();
    expect(() => engine.playTourStepCue(2)).not.toThrow();
    expect(() => engine.dispose()).not.toThrow();
  });

  it("creates AudioContext strictly on user opt-in and auto-silences on tvt:pause-bg-webgl, hidden tab, docs & dispose", () => {
    (window as unknown as Record<string, unknown>).AudioContext = MockAudioContext;

    const engine = new HydraAudioFoleyEngine();
    // ZERO AudioContext created before explicit user click
    expect(MockAudioContext.instances).toHaveLength(0);
    expect(engine.getSnapshot().enabled).toBe(false);
    expect(engine.getSnapshot().hasContext).toBe(false);

    // User clicks Sound: OFF -> ON
    expect(engine.toggle()).toBe(true);
    expect(MockAudioContext.instances).toHaveLength(1);
    const ctx = MockAudioContext.instances[0];
    expect(engine.getSnapshot().enabled).toBe(true);
    expect(engine.getSnapshot().hasContext).toBe(true);
    expect(ctx.oscillators.length).toBeGreaterThanOrEqual(3); // brass room bed + LFO + cue

    // Phase transition synthesizes live-rebalance glide & 2PC Raft commit chime
    const oscBefore = ctx.oscillators.length;
    engine.setPhase("online_split", true);
    engine.setPhase("balanced_ring", true);
    expect(ctx.oscillators.length).toBeGreaterThan(oscBefore);

    // Auto-silences immediately when Docs drawer dispatches tvt:pause-bg-webgl
    window.dispatchEvent(new CustomEvent("tvt:pause-bg-webgl", { detail: { paused: true } }));
    expect(engine.getSnapshot().suspended).toBe(true);
    expect(ctx.suspend).toHaveBeenCalled();

    // Resumes cleanly when modal closes
    window.dispatchEvent(new CustomEvent("tvt:pause-bg-webgl", { detail: { paused: false } }));
    expect(engine.getSnapshot().suspended).toBe(false);
    expect(ctx.resume).toHaveBeenCalled();

    // External docs pause also silences immediately
    engine.setExternalPause("docs", true);
    expect(engine.getSnapshot().suspended).toBe(true);
    engine.setExternalPause("docs", false);
    expect(engine.getSnapshot().suspended).toBe(false);

    // Dispose tears down oscillators & closes AudioContext cleanly
    engine.dispose();
    expect(ctx.close).toHaveBeenCalledTimes(1);
    expect(engine.getSnapshot().enabled).toBe(false);
    expect(engine.getSnapshot().hasContext).toBe(false);
  });

  it("exposes symmetric bilingual EN/VI labels for Tour and Sound pills", () => {
    expect(TRANSLATIONS.en.studio.soundOff).toBe("Sound: OFF");
    expect(TRANSLATIONS.en.studio.soundOn).toBe("Sound: ON");
    expect(TRANSLATIONS.vi.studio.soundOff).toBe("Âm Thanh: TẮT");
    expect(TRANSLATIONS.vi.studio.soundOn).toBe("Âm Thanh: BẬT");
    expect(TRANSLATIONS.en.studio.tourBtn).toBe("Tour");
    expect(TRANSLATIONS.vi.studio.tourBtn.length).toBeGreaterThan(2);
  });
});
