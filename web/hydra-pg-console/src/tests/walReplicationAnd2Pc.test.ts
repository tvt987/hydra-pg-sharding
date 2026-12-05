import { describe, expect, it } from "vitest";
import {
  compareMigrationRatios,
  computeGiniSkewCoefficient,
  computeJumpConsistentHash,
  computeSha256Uint64,
  simulateRebalance,
  simulateTwoPhaseCommit,
  simulateWalReplication,
} from "../engine";

describe("Jump Consistent Hash, Gini Skew & Minimal Key Migration", () => {
  it("computes deterministic 64-bit SHA-256 and Jump Consistent Hash buckets in [0, N-1]", () => {
    const h = computeSha256Uint64("tenant-enterprise-hot#b000");
    expect(h).toBeGreaterThan(0n);
    for (const n of [1, 4, 6, 8, 9, 16]) {
      const b = computeJumpConsistentHash(h, n);
      expect(b).toBeGreaterThanOrEqual(0);
      expect(b).toBeLessThan(n);
    }
  });

  it("rejects Jump Consistent Hash with numBuckets < 1", () => {
    expect(() => computeJumpConsistentHash(12345n, 0)).toThrow(RangeError);
    expect(() => computeJumpConsistentHash(12345n, -3)).toThrow(RangeError);
  });

  it("achieves ~1/N minimal key relocation on node add 6->8 vs modulo storm", () => {
    const add6to8 = compareMigrationRatios({ shardsBefore: 6, shardsAfter: 8, sampleKeyCount: 1024 });
    expect(add6to8.moduloMovedPct).toBeGreaterThan(70);
    expect(add6to8.consistentRingMovedPct).toBeLessThan(32);
    expect(add6to8.jumpHashMovedPct).toBeGreaterThan(20);
    expect(add6to8.jumpHashMovedPct).toBeLessThan(30);
    expect(add6to8.theoreticalOptimalMovedPct).toBe(25);
  });

  it("achieves ~1/N minimal key relocation on node add 8->9 vs modulo storm", () => {
    const add8to9 = compareMigrationRatios({ shardsBefore: 8, shardsAfter: 9, sampleKeyCount: 1024 });
    expect(add8to9.moduloMovedPct).toBeGreaterThan(80);
    expect(add8to9.jumpHashMovedPct).toBeLessThan(15);
    expect(add8to9.consistentRingMovedPct).toBeLessThan(17);
  });

  it("achieves ~1/N minimal key relocation on node remove 8->7 vs modulo storm", () => {
    const rem8to7 = compareMigrationRatios({ shardsBefore: 8, shardsAfter: 7, sampleKeyCount: 1024 });
    expect(rem8to7.moduloMovedPct).toBeGreaterThan(80);
    expect(rem8to7.jumpHashMovedPct).toBeLessThan(16);
    expect(rem8to7.consistentRingMovedPct).toBeLessThan(17);
  });

  it("computes exact Gini skew coefficient from uniform 0.0 to extreme hot-shard skew", () => {
    expect(computeGiniSkewCoefficient([12.5, 12.5, 12.5, 12.5, 12.5, 12.5, 12.5, 12.5])).toBe(0);
    expect(computeGiniSkewCoefficient([100])).toBe(0);
    expect(computeGiniSkewCoefficient([0, 0, 0])).toBe(0);

    const hotGini = computeGiniSkewCoefficient([3, 3, 85, 3, 3, 3]);
    expect(hotGini).toBeGreaterThan(0.65);
    expect(hotGini).toBeLessThan(0.72);
  });

  it("collapses Gini skew dramatically after salted hot-tenant split rebalance", () => {
    const res = simulateRebalance();
    expect(res.giniSkewBefore).toBeGreaterThan(0.65);
    expect(res.giniSkewAfter).toBeLessThan(0.08);
  });

  it("validates out-of-range migration comparison parameters", () => {
    expect(() => compareMigrationRatios({ shardsBefore: 2 })).toThrow(RangeError);
    expect(() => compareMigrationRatios({ shardsAfter: 20 })).toThrow(RangeError);
    expect(() => compareMigrationRatios({ sampleKeyCount: 10 })).toThrow(RangeError);
  });
});

describe("Synchronous vs Asynchronous WAL Raft Replication Engine", () => {
  it("guarantees zero RPO for quorum sync modes (remote_write, on, remote_apply) when quorum holds", () => {
    for (const commitMode of ["remote_write", "on", "remote_apply"] as const) {
      const res = simulateWalReplication({ commitMode });
      expect(res.rpoSeconds).toBe(0);
      expect(res.rpoLostTransactions).toBe(0);
      expect(res.quorumAchievable).toBe(true);
    }
  });

  it("incurs positive RPO window and lost transactions in async modes (off, local)", () => {
    const offRes = simulateWalReplication({ commitMode: "off" });
    const localRes = simulateWalReplication({ commitMode: "local" });
    expect(offRes.rpoSeconds).toBeGreaterThan(localRes.rpoSeconds);
    expect(localRes.rpoSeconds).toBeGreaterThan(0);
    expect(offRes.rpoLostTransactions).toBeGreaterThan(localRes.rpoLostTransactions);
  });

  it("increases p99 write latency strictly across off -> local -> remote_write -> on -> remote_apply", () => {
    const off = simulateWalReplication({ commitMode: "off" });
    const local = simulateWalReplication({ commitMode: "local" });
    const rw = simulateWalReplication({ commitMode: "remote_write" });
    const on = simulateWalReplication({ commitMode: "on" });
    const ra = simulateWalReplication({ commitMode: "remote_apply" });

    expect(local.p99WriteLatencyMs).toBeGreaterThan(off.p99WriteLatencyMs);
    expect(rw.p99WriteLatencyMs).toBeGreaterThan(local.p99WriteLatencyMs);
    expect(on.p99WriteLatencyMs).toBeGreaterThan(rw.p99WriteLatencyMs);
    expect(ra.p99WriteLatencyMs).toBeGreaterThan(on.p99WriteLatencyMs);
  });

  it("detects lost Raft quorum and flags degraded p99 latency + non-zero RPO when standbys fail", () => {
    const degraded = simulateWalReplication({
      commitMode: "on",
      standbyCount: 2,
      quorumSyncStandbys: 2,
      simulatedHealthyStandbys: 1,
    });
    expect(degraded.quorumAchievable).toBe(false);
    expect(degraded.p99WriteLatencyMs).toBeGreaterThan(200);
    expect(degraded.rpoSeconds).toBeGreaterThan(0);
  });

  it("achieves fastest WAL replay recovery under remote_apply during failover RTO", () => {
    const on = simulateWalReplication({ commitMode: "on" });
    const ra = simulateWalReplication({ commitMode: "remote_apply" });
    expect(ra.walReplayRecoveryMs).toBeLessThan(on.walReplayRecoveryMs);
    expect(ra.rtoMs).toBeLessThan(on.rtoMs);
  });

  it("generates valid PostgreSQL synchronous_commit and synchronous_standby_names SQL", () => {
    const syncRes = simulateWalReplication({ commitMode: "on", standbyCount: 3, quorumSyncStandbys: 2 });
    expect(syncRes.postgresConfigSql).toContain("synchronous_commit = 'on'");
    expect(syncRes.postgresConfigSql).toContain("ANY 2 (pg_sb_01, pg_sb_02, pg_sb_03)");

    const asyncRes = simulateWalReplication({ commitMode: "local" });
    expect(asyncRes.postgresConfigSql).toContain("RESET synchronous_standby_names");
  });

  it("rejects invalid WAL commit modes and out-of-range parameters", () => {
    expect(() => simulateWalReplication({ commitMode: "invalid" as never })).toThrow();
    expect(() => simulateWalReplication({ standbyCount: 0 })).toThrow(RangeError);
    expect(() => simulateWalReplication({ interAzRttMs: 99 })).toThrow(RangeError);
    expect(() => simulateWalReplication({ simulatedHealthyStandbys: 5, standbyCount: 2 })).toThrow(RangeError);
  });
});

describe("Two-Phase Commit (2PC) Distributed Transaction Lock Contention Engine", () => {
  it("bypasses PREPARE TRANSACTION completely for single-shard co-located transactions", () => {
    const res = simulateTwoPhaseCommit({ participatingShards: 1 });
    expect(res.preparePhaseMs).toBe(0);
    expect(res.deadlockAbortRatePct).toBe(0);
    expect(res.inDoubtPreparedXactsOnCrash).toBe(0);
    expect(res.riskLevel).toBe("SINGLE_SHARD_BYPASS");
  });

  it("amplifies latency, lock hold window, and deadlock abort rate as cohort shards grow", () => {
    const k2 = simulateTwoPhaseCommit({ participatingShards: 2, arrivalTps: 3000, hotKeySkewPct: 40 });
    const k8 = simulateTwoPhaseCommit({ participatingShards: 8, arrivalTps: 3000, hotKeySkewPct: 40 });
    expect(k8.total2PcLatencyMs).toBeGreaterThan(k2.total2PcLatencyMs);
    expect(k8.lockHoldWindowMs).toBeGreaterThan(k2.lockHoldWindowMs);
    expect(k8.lockContentionProbabilityPct).toBeGreaterThan(k2.lockContentionProbabilityPct);
    expect(k8.deadlockAbortRatePct).toBeGreaterThan(k2.deadlockAbortRatePct);
    expect(k8.effectiveCommittedTps).toBeLessThan(k2.effectiveCommittedTps);
  });

  it("increases lock contention under higher hot-key skew", () => {
    const lowSkew = simulateTwoPhaseCommit({ participatingShards: 4, hotKeySkewPct: 5 });
    const highSkew = simulateTwoPhaseCommit({ participatingShards: 4, hotKeySkewPct: 80 });
    expect(highSkew.lockContentionProbabilityPct).toBeGreaterThan(lowSkew.lockContentionProbabilityPct);
  });

  it("quantifies in-doubt pg_prepared_xacts and flags CRITICAL_CONTENTION on coordinator crash", () => {
    const res = simulateTwoPhaseCommit({
      participatingShards: 6,
      arrivalTps: 3000,
      coordinatorCrashSimulated: true,
    });
    expect(res.inDoubtPreparedXactsOnCrash).toBeGreaterThan(0);
    expect(res.riskLevel).toBe("CRITICAL_CONTENTION");
    expect(res.recommendedAction).toContain("pg_prepared_xacts");
  });

  it("validates 2PC bounds strictly", () => {
    expect(() => simulateTwoPhaseCommit({ participatingShards: 0 })).toThrow(RangeError);
    expect(() => simulateTwoPhaseCommit({ participatingShards: 20 })).toThrow(RangeError);
    expect(() => simulateTwoPhaseCommit({ arrivalTps: 10 })).toThrow(RangeError);
    expect(() => simulateTwoPhaseCommit({ hotKeySkewPct: 99 })).toThrow(RangeError);
  });
});
