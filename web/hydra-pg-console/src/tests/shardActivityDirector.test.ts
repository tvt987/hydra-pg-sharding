import { describe, expect, it } from "vitest";
import {
  advanceShardActivityState,
  computePhaseProgress01,
  createInitialShardActivityState,
  getNextShardActivityPhase,
  getPrevShardActivityPhase,
  getShardActivitySpec,
  isShardActivityPhaseId,
  selectShardActivityPhase,
  SHARD_ACTIVITY_PHASE_ORDER,
  toggleShardActivityAutoCycle,
} from "../engine/shardActivityDirector";
import livingActorsSrc from "../graphics/livingShardActors.ts?raw";

describe("Wave 18 Hydra PG Living World Activity Director", () => {
  it("exposes 4 ordered phases with zero write stalls and coherent telemetry", () => {
    expect(SHARD_ACTIVITY_PHASE_ORDER).toEqual([
      "steady_oltp",
      "hotspot_skew",
      "online_split",
      "balanced_ring",
    ]);

    for (let i = 0; i < SHARD_ACTIVITY_PHASE_ORDER.length; i++) {
      const id = SHARD_ACTIVITY_PHASE_ORDER[i];
      const spec = getShardActivitySpec(id);
      expect(spec.stepNumber).toBe(i + 1);
      expect(spec.durationSec).toBeGreaterThan(0);
      expect(spec.telemetry.writeStallMs).toBe(0);
      expect(spec.telemetry.qps).toBeGreaterThan(0);
      expect(spec.choreography.consoleScreenMode).toBe(i);
    }

    // Balanced Ring confirms < 4ms P99 equilibrium
    expect(getShardActivitySpec("balanced_ring").telemetry.p99LatencyMs).toBeLessThan(4.0);
    // Hotspot Skew clearly spikes above steady OLTP
    expect(getShardActivitySpec("hotspot_skew").telemetry.p99LatencyMs).toBeGreaterThan(
      getShardActivitySpec("steady_oltp").telemetry.p99LatencyMs * 5
    );
  });

  it("maps choreography targets distinctly across DBA lean, alert halo, split stream & balanced seal", () => {
    const steady = getShardActivitySpec("steady_oltp").choreography;
    const skew = getShardActivitySpec("hotspot_skew").choreography;
    const split = getShardActivitySpec("online_split").choreography;
    const balanced = getShardActivitySpec("balanced_ring").choreography;

    // DBA leans in most during Hotspot Skew
    expect(skew.dbaLeanForward).toBeGreaterThan(steady.dbaLeanForward * 2);
    expect(skew.hotAlertIntensity).toBe(1.0);
    expect(skew.hotShardBias).toBeGreaterThan(0.8);

    // Online Split activates full golden-emerald logical replication stream + raised conducting arm
    expect(split.splitStreamIntensity).toBe(1.0);
    expect(split.dbaRightArmRaise).toBeGreaterThan(steady.dbaRightArmRaise * 2);

    // Balanced Ring crowns the astrolabe with full emerald equilibrium seal and clears thermal alerts
    expect(balanced.balancedSealIntensity).toBe(1.0);
    expect(balanced.hotAlertIntensity).toBe(0.0);
  });

  it("handles phase selection, auto-cycle toggling, and cyclic navigation deterministically", () => {
    const init = createInitialShardActivityState();
    expect(init.phase).toBe("steady_oltp");
    expect(init.autoCycle).toBe(false);
    expect(init.cycleCount).toBe(0);

    const autoOn = toggleShardActivityAutoCycle(init);
    expect(autoOn.autoCycle).toBe(true);

    // Selecting a manual phase disables auto-cycle by default and resets elapsed
    const manualSplit = selectShardActivityPhase(autoOn, "online_split");
    expect(manualSplit.phase).toBe("online_split");
    expect(manualSplit.autoCycle).toBe(false);
    expect(manualSplit.phaseElapsedSec).toBe(0);

    expect(getNextShardActivityPhase("steady_oltp")).toBe("hotspot_skew");
    expect(getNextShardActivityPhase("balanced_ring")).toBe("steady_oltp");
    expect(getPrevShardActivityPhase("steady_oltp")).toBe("balanced_ring");
    expect(getPrevShardActivityPhase("online_split")).toBe("hotspot_skew");

    expect(isShardActivityPhaseId("online_split")).toBe(true);
    expect(isShardActivityPhaseId("unknown_phase")).toBe(false);
  });

  it("advances across all 4 phases cleanly during Auto-Cycle and increments cycleCount on wrap", () => {
    let st = createInitialShardActivityState("steady_oltp", true);

    // Ignores non-positive or NaN dt
    expect(advanceShardActivityState(st, 0)).toBe(st);
    expect(advanceShardActivityState(st, -2)).toBe(st);
    expect(advanceShardActivityState(st, Number.NaN)).toBe(st);

    // Partial advance updates progress inside [0, 1]
    st = advanceShardActivityState(st, 3.25);
    expect(st.phase).toBe("steady_oltp");
    expect(computePhaseProgress01(st)).toBeCloseTo(0.5, 2);

    // Step through remaining 4 transitions to complete a full loop
    st = advanceShardActivityState(st, 4.0);
    expect(st.phase).toBe("hotspot_skew");
    expect(st.cycleCount).toBe(0);

    st = advanceShardActivityState(st, getShardActivitySpec("hotspot_skew").durationSec);
    expect(st.phase).toBe("online_split");
    expect(st.cycleCount).toBe(0);

    st = advanceShardActivityState(st, getShardActivitySpec("online_split").durationSec);
    expect(st.phase).toBe("balanced_ring");
    expect(st.cycleCount).toBe(0);

    st = advanceShardActivityState(st, getShardActivitySpec("balanced_ring").durationSec);
    expect(st.phase).toBe("steady_oltp");
    expect(st.cycleCount).toBe(1);
  });

  it("does not advance phase automatically when autoCycle is false", () => {
    const manual = createInitialShardActivityState("hotspot_skew", false);
    const later = advanceShardActivityState(manual, 30.0);
    expect(later.phase).toBe("hotspot_skew");
    expect(computePhaseProgress01(later)).toBe(1);
  });

  it("enforces Wave 18 3D stage invariants: ZERO PointLights, back-tilted open-face hair, ZERO emojis", () => {
    expect(livingActorsSrc).not.toMatch(/new\s+(?:THREE\.)?PointLight\b/);
    expect(livingActorsSrc).not.toMatch(/PointLight/);
    expect(livingActorsSrc).toMatch(/rotation\.x\s*=\s*-0\.62/);
    expect(livingActorsSrc).not.toMatch(/dangerouslySetInnerHTML|innerHTML|\beval\(/);
    const emojiRe = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
    expect(emojiRe.test(livingActorsSrc)).toBe(false);
  });
});
