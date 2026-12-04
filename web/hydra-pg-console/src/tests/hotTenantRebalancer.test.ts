import { describe, expect, it } from "vitest";
import { buildBaselineShards, simulateRebalance } from "../engine";

describe("HotTenantRebalancer (TS Twin)", () => {
  it("drops Hoover skew from ~68% to under 8% on default 6->8 split rebalance", () => {
    const res = simulateRebalance();
    expect(res.initialShardCount).toBe(6);
    expect(res.finalShardCount).toBe(8);
    expect(res.hotShardId).toBe("shard-03");
    expect(res.hotShardLoadBeforePct).toBeGreaterThanOrEqual(83);
    expect(res.hotShardLoadBeforePct).toBeLessThanOrEqual(87.5);
    expect(res.skewBeforePct).toBeGreaterThanOrEqual(65);
    expect(res.skewBeforePct).toBeLessThanOrEqual(71);
    expect(res.skewAfterPct).toBeGreaterThan(0.5);
    expect(res.skewAfterPct).toBeLessThan(8.5);
    expect(res.skewReductionPct).toBeGreaterThan(55);
  });

  it("maintains zero downtime with fast atomic metadata cutover", () => {
    const res = simulateRebalance();
    expect(res.downtimeMs).toBe(0);
    expect(res.cutoverLockMs).toBeGreaterThan(5);
    expect(res.cutoverLockMs).toBeLessThan(20);
    expect(res.phases).toHaveLength(5);
    expect(res.phases.some((p) => p.code === "ATOMIC_CUTOVER")).toBe(true);
  });

  it("computes positive exact keys moved and WAL volume", () => {
    const res = simulateRebalance({ totalLogicalKeys: 100_000 });
    expect(res.exactKeysMoved).toBeGreaterThan(50_000);
    expect(res.exactKeysMoved).toBeLessThan(95_000);
    expect(res.migratedWalMb).toBeGreaterThan(20);
    expect(res.walLogicalReplicationLagMs).toBeGreaterThan(10);
  });

  it("increases WAL replication lag under higher live write QPS", () => {
    const low = simulateRebalance({ writeQpsDuringMigration: 1_000 });
    const high = simulateRebalance({ writeQpsDuringMigration: 12_000 });
    expect(high.walLogicalReplicationLagMs).toBeGreaterThan(low.walLogicalReplicationLagMs);
  });

  it("decreases WAL lag when network replication bandwidth increases", () => {
    const slow = simulateRebalance({ walBandwidthMbps: 50 });
    const fast = simulateRebalance({ walBandwidthMbps: 500 });
    expect(fast.walLogicalReplicationLagMs).toBeLessThan(slow.walLogicalReplicationLagMs);
  });

  it("supports FNV1A ring mode deterministically", () => {
    const r1 = simulateRebalance({ hashAlgorithm: "FNV1A" });
    const r2 = simulateRebalance({ hashAlgorithm: "FNV1A" });
    expect(r1.hashAlgorithm).toBe("FNV1A");
    expect(r1.exactKeysMoved).toBe(r2.exactKeysMoved);
    expect(r1.skewAfterPct).toBe(r2.skewAfterPct);
    expect(r1.skewAfterPct).toBeLessThan(r1.skewBeforePct);
  });

  it("flags split target shards and baseline snapshots accurately", () => {
    const res = simulateRebalance({ shardCount: 6, splitAdditionalShards: 2 });
    expect(res.shardsBefore).toHaveLength(6);
    expect(res.shardsAfter).toHaveLength(8);
    expect(res.shardsAfter.filter((s) => s.isSplitTarget)).toHaveLength(2);
    expect(res.shardsBefore.filter((s) => s.isHotShard)).toHaveLength(1);
  });

  it("builds balanced baseline cluster snapshot with low skew", () => {
    const base = buildBaselineShards(6, 128, "SHA256", 100_000);
    expect(base.shards).toHaveLength(6);
    expect(base.skewPct).toBeLessThan(10);
    expect(base.shards.every((s) => !s.isHotShard)).toBe(true);
  });

  it("rejects out-of-range shardCount or hotShardIndex", () => {
    expect(() => simulateRebalance({ shardCount: 2 })).toThrow(RangeError);
    expect(() => simulateRebalance({ shardCount: 6, hotShardIndex: 9 })).toThrow(RangeError);
    expect(() => simulateRebalance({ hotTenantTrafficPct: 98 })).toThrow(RangeError);
  });
});
