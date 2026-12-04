import { describe, expect, it } from "vitest";
import { explainDistributedSql } from "../engine";

describe("DistributedSqlPlanner (TS Twin)", () => {
  it("plans Co-Located Single-Shard Join at ~1.8ms with 0 KB cross-shard shuffle", () => {
    const res = explainDistributedSql({
      shardCount: 8,
      leftShardKey: "tenant_id",
      rightShardKey: "tenant_id",
      hasSingleTenantFilter: true,
    });
    expect(res.strategy).toBe("CO_LOCATED_SINGLE_SHARD");
    expect(res.isCoLocated).toBe(true);
    expect(res.shardsTouched).toBe(1);
    expect(res.networkShuffleKb).toBe(0);
    expect(res.totalLatencyMs).toBeGreaterThanOrEqual(1.5);
    expect(res.totalLatencyMs).toBeLessThanOrEqual(2.1);
  });

  it("plans Scatter-Gather Broadcast at ~44ms with N*(N-1) mesh links", () => {
    const res = explainDistributedSql({
      shardCount: 8,
      leftShardKey: "tenant_id",
      rightShardKey: "warehouse_id",
      hasSingleTenantFilter: false,
    });
    expect(res.strategy).toBe("SCATTER_GATHER_BROADCAST");
    expect(res.isCoLocated).toBe(false);
    expect(res.shardsTouched).toBe(8);
    expect(res.meshConnections).toBe(56);
    expect(res.totalLatencyMs).toBeGreaterThanOrEqual(40);
    expect(res.totalLatencyMs).toBeLessThanOrEqual(48);
    expect(res.networkShuffleKb).toBeGreaterThan(1000);
  });

  it("achieves > 20x speedup for Co-Located vs Scatter-Gather at default 8 shards", () => {
    const res = explainDistributedSql();
    expect(res.speedupVsScatterGather).toBeGreaterThanOrEqual(20);
  });

  it("plans Parallel Co-Located scan when tenant filter is omitted", () => {
    const res = explainDistributedSql({
      shardCount: 8,
      leftShardKey: "tenant_id",
      rightShardKey: "tenant_id",
      hasSingleTenantFilter: false,
    });
    expect(res.strategy).toBe("CO_LOCATED_PARALLEL_SHARD");
    expect(res.isCoLocated).toBe(true);
    expect(res.meshConnections).toBe(8);
    expect(res.totalLatencyMs).toBeLessThan(res.scatterGatherBaselineMs / 4);
  });

  it("avoids cross-shard shuffle for Reference Table local joins", () => {
    const res = explainDistributedSql({
      leftShardKey: "tenant_id",
      rightShardKey: "sku_id",
      hasSingleTenantFilter: true,
      rightTableIsReference: true,
    });
    expect(res.strategy).toBe("REFERENCE_TABLE_LOCAL_JOIN");
    expect(res.isCoLocated).toBe(true);
    expect(res.totalLatencyMs).toBeLessThan(5);
  });

  it("scales scatter-gather penalty with shardCount and network RTT", () => {
    const small = explainDistributedSql({
      shardCount: 4,
      leftShardKey: "tenant_id",
      rightShardKey: "warehouse_id",
      networkRttMs: 0.8,
    });
    const large = explainDistributedSql({
      shardCount: 16,
      leftShardKey: "tenant_id",
      rightShardKey: "warehouse_id",
      networkRttMs: 3.0,
    });
    expect(large.totalLatencyMs).toBeGreaterThan(small.totalLatencyMs * 2.5);
    expect(small.meshConnections).toBe(12);
    expect(large.meshConnections).toBe(240);
  });

  it("emits valid EXPLAIN (ANALYZE, BUFFERS, VERBOSE) lines summing phase timings", () => {
    const res = explainDistributedSql({
      leftShardKey: "tenant_id",
      rightShardKey: "region_id",
    });
    expect(res.explainAnalyzeLines.some((l) => l.includes("EXPLAIN (ANALYZE, BUFFERS, VERBOSE)"))).toBe(true);
    expect(res.explainAnalyzeLines.some((l) => l.includes("Execution Time:"))).toBe(true);
    const sum = Number(
      (res.planningMs + res.networkShuffleMs + res.executionMs + res.coordinatorMergeMs).toFixed(2)
    );
    expect(res.totalLatencyMs).toBe(sum);
  });

  it("rejects out-of-range shard counts and rows", () => {
    expect(() => explainDistributedSql({ shardCount: 2 })).toThrow(RangeError);
    expect(() => explainDistributedSql({ rowsPerShard: 100 })).toThrow(RangeError);
    expect(() => explainDistributedSql({ networkRttMs: 99 })).toThrow(RangeError);
  });
});
