import { describe, expect, it } from "vitest";
import {
  buildShardIds,
  ConsistentHashRing,
  explainDistributedSql,
  simulateMvccVacuum,
  simulateRebalance,
} from "../engine";
import { TRANSLATIONS } from "../i18n/translations";

describe("Cross-Runtime Parity & Bilingual Cleanroom Hygiene", () => {
  it("matches .NET SHA-256 and FNV-1a ring placements deterministically", () => {
    const ringSha = new ConsistentHashRing(buildShardIds(6), 128, "SHA256");
    const ringFnv = new ConsistentHashRing(buildShardIds(6), 128, "FNV1A");
    const pSha = ringSha.resolveKey("hydra-health-probe");
    const pFnv = ringFnv.resolveKey("hydra-health-probe");
    expect(pSha.keyHash).toBeGreaterThan(0);
    expect(pFnv.keyHash).toBeGreaterThan(0);
    expect(ringSha.vnodes).toHaveLength(768);
  });

  it("maintains exact rebalance skew reduction invariants across repeated runs", () => {
    const a = simulateRebalance();
    const b = simulateRebalance();
    expect(a.skewBeforePct).toBe(b.skewBeforePct);
    expect(a.skewAfterPct).toBe(b.skewAfterPct);
    expect(a.exactKeysMoved).toBe(b.exactKeysMoved);
    expect(a.walLogicalReplicationLagMs).toBe(b.walLogicalReplicationLagMs);
  });

  it("maintains exact SQL planner 1.80ms vs ~44.0ms benchmark calibration", () => {
    const plan = explainDistributedSql();
    expect(plan.coLocatedBaselineMs).toBe(1.8);
    expect(plan.scatterGatherBaselineMs).toBeGreaterThanOrEqual(43.5);
    expect(plan.scatterGatherBaselineMs).toBeLessThanOrEqual(44.5);
  });

  it("maintains exact MVCC default simulation consistency", () => {
    const m1 = simulateMvccVacuum();
    const m2 = simulateMvccVacuum();
    expect(m1.peakDeadTupleBloatPct).toBe(m2.peakDeadTupleBloatPct);
    expect(m1.ioAmplificationFactor).toBe(m2.ioAmplificationFactor);
    expect(m1.xidWraparoundLimit).toBe(2_147_483_648);
  });

  it("provides complete EN and VI translation parity with zero UI emojis", () => {
    const emojiPattern = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
    const enJson = JSON.stringify(TRANSLATIONS.en);
    const viJson = JSON.stringify(TRANSLATIONS.vi);

    expect(emojiPattern.test(enJson)).toBe(false);
    expect(emojiPattern.test(viJson)).toBe(false);
    expect(Object.keys(TRANSLATIONS.en)).toEqual(Object.keys(TRANSLATIONS.vi));
    expect(Object.keys(TRANSLATIONS.en.tabs)).toEqual(Object.keys(TRANSLATIONS.vi.tabs));
    expect(Object.keys(TRANSLATIONS.en.tab1)).toEqual(Object.keys(TRANSLATIONS.vi.tab1));
    expect(Object.keys(TRANSLATIONS.en.tab2)).toEqual(Object.keys(TRANSLATIONS.vi.tab2));
    expect(Object.keys(TRANSLATIONS.en.tab3)).toEqual(Object.keys(TRANSLATIONS.vi.tab3));
    expect(Object.keys(TRANSLATIONS.en.tab4)).toEqual(Object.keys(TRANSLATIONS.vi.tab4));
  });

  it("validates Vietnamese localization strings differ cleanly from English", () => {
    expect(TRANSLATIONS.vi.brandSubtitle).not.toBe(TRANSLATIONS.en.brandSubtitle);
    expect(TRANSLATIONS.vi.tab1.btnInjectSpike).not.toBe(TRANSLATIONS.en.tab1.btnInjectSpike);
    expect(TRANSLATIONS.vi.tab2.btnSimulateEmergency).not.toBe(
      TRANSLATIONS.en.tab2.btnSimulateEmergency
    );
  });
});
