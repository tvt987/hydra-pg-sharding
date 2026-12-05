import { describe, expect, it } from "vitest";
import rawGolden from "../../../../tests/golden_vectors.json";
import {
  buildShardIds,
  compareMigrationRatios,
  computeFnv1a32,
  computeGiniSkewCoefficient,
  computeHooverSkewPct,
  computeJumpConsistentHash,
  computeSha256Uint32,
  computeSha256Uint64,
  ConsistentHashRing,
  explainDistributedSql,
  simulateMvccVacuum,
  simulateRebalance,
  simulateTwoPhaseCommit,
  simulateWalReplication,
  type HashRingAlgorithm,
  type WalCommitMode,
} from "../engine";

const golden = rawGolden as unknown as {
  schemaVersion: string;
  hashAndRingPlacement: Array<{
    key: string;
    sha256Uint32: number;
    sha256Uint64Hex: string;
    fnv1a32: number;
    jump6: number;
    jump8: number;
    jump9: number;
    ring6Sha: { shardId: string; matchedVnodeToken: number; vnodeIndex: number; ringAngleDeg: number };
    ring8Sha: { shardId: string; matchedVnodeToken: number; vnodeIndex: number; ringAngleDeg: number };
    ring8Fnv: { shardId: string; matchedVnodeToken: number; vnodeIndex: number; ringAngleDeg: number };
  }>;
  giniAndHooverSkew: Array<{
    label: string;
    loads: number[];
    hooverSkewPct: number;
    giniCoefficient: number;
  }>;
  migrationComparison: Array<{
    request: {
      shardsBefore: number;
      shardsAfter: number;
      vnodesPerShard: number;
      hashAlgorithm: HashRingAlgorithm;
      sampleKeyCount: number;
    };
    expected: {
      moduloMovedKeys: number;
      moduloMovedPct: number;
      consistentRingMovedKeys: number;
      consistentRingMovedPct: number;
      jumpHashMovedKeys: number;
      jumpHashMovedPct: number;
      theoreticalOptimalMovedPct: number;
    };
  }>;
  rebalance: {
    defaultSha256: Record<string, number | string>;
    fnv1aHot85: Record<string, number | string>;
  };
  walReplication: Array<{
    request: {
      commitMode: WalCommitMode;
      standbyCount: number;
      quorumSyncStandbys: number;
      interAzRttMs: number;
      walFsyncMs: number;
      writeQps: number;
      avgWalRecordBytes: number;
      walBandwidthMbps: number;
      failoverDetectMs: number;
      simulatedHealthyStandbys: number;
    };
    expected: Record<string, number | string | boolean>;
  }>;
  twoPhaseCommit: Array<{
    request: {
      participatingShards: number;
      arrivalTps: number;
      localExecMs: number;
      networkRttMs: number;
      walFsyncMs: number;
      hotKeySkewPct: number;
      coordinatorCrashSimulated: boolean;
      maxPreparedTransactions: number;
    };
    expected: Record<string, number | string>;
  }>;
  mvccVacuum: {
    defaultConfig: Record<string, number | string | boolean>;
    optimalHotTuning: Record<string, number | string | boolean>;
    wraparoundEmergency: Record<string, number | string | boolean>;
  };
  sqlPlanner: {
    colocatedSingleShard: Record<string, number | string | boolean>;
    scatterGatherBroadcast: Record<string, number | string | boolean>;
  };
};

describe("Shared tests/golden_vectors.json Parity (FE TypeScript)", () => {
  const ring6Sha = new ConsistentHashRing(buildShardIds(6), 128, "SHA256");
  const ring8Sha = new ConsistentHashRing(buildShardIds(8), 128, "SHA256");
  const ring8Fnv = new ConsistentHashRing(buildShardIds(8), 128, "FNV1A");

  it("loads canonical schemaVersion wave11-hydra-pg-v1", () => {
    expect(golden.schemaVersion).toBe("wave11-hydra-pg-v1");
  });

  it.each(golden.hashAndRingPlacement)(
    "matches exact SHA-256, FNV-1a, Jump Hash & Ring placement for key '$key'",
    (vec) => {
      expect(computeSha256Uint32(vec.key)).toBe(vec.sha256Uint32);
      const h64 = computeSha256Uint64(vec.key);
      expect(h64.toString(16).padStart(16, "0")).toBe(vec.sha256Uint64Hex);
      expect(computeFnv1a32(vec.key)).toBe(vec.fnv1a32);
      expect(computeJumpConsistentHash(h64, 6)).toBe(vec.jump6);
      expect(computeJumpConsistentHash(h64, 8)).toBe(vec.jump8);
      expect(computeJumpConsistentHash(h64, 9)).toBe(vec.jump9);

      const p6 = ring6Sha.resolveKey(vec.key);
      expect(p6.shardId).toBe(vec.ring6Sha.shardId);
      expect(p6.matchedVnodeToken).toBe(vec.ring6Sha.matchedVnodeToken);
      expect(p6.vnodeIndex).toBe(vec.ring6Sha.vnodeIndex);

      const p8 = ring8Sha.resolveKey(vec.key);
      expect(p8.shardId).toBe(vec.ring8Sha.shardId);
      expect(p8.matchedVnodeToken).toBe(vec.ring8Sha.matchedVnodeToken);

      const p8f = ring8Fnv.resolveKey(vec.key);
      expect(p8f.shardId).toBe(vec.ring8Fnv.shardId);
      expect(p8f.matchedVnodeToken).toBe(vec.ring8Fnv.matchedVnodeToken);
    }
  );

  it.each(golden.giniAndHooverSkew)(
    "matches exact Hoover & Gini skew vector '$label'",
    (vec) => {
      expect(computeHooverSkewPct(vec.loads)).toBe(vec.hooverSkewPct);
      expect(computeGiniSkewCoefficient(vec.loads)).toBe(vec.giniCoefficient);
    }
  );

  it.each(golden.migrationComparison)(
    "matches exact Modulo vs Ring vs Jump migration vector ($request.shardsBefore -> $request.shardsAfter $request.hashAlgorithm)",
    ({ request, expected }) => {
      const actual = compareMigrationRatios(request);
      expect(actual.moduloMovedKeys).toBe(expected.moduloMovedKeys);
      expect(actual.moduloMovedPct).toBe(expected.moduloMovedPct);
      expect(actual.consistentRingMovedKeys).toBe(expected.consistentRingMovedKeys);
      expect(actual.consistentRingMovedPct).toBe(expected.consistentRingMovedPct);
      expect(actual.jumpHashMovedKeys).toBe(expected.jumpHashMovedKeys);
      expect(actual.jumpHashMovedPct).toBe(expected.jumpHashMovedPct);
      expect(actual.theoreticalOptimalMovedPct).toBe(expected.theoreticalOptimalMovedPct);
    }
  );

  it("matches default SHA-256 rebalance golden vector exactly", () => {
    const actual = simulateRebalance();
    const exp = golden.rebalance.defaultSha256;
    expect(actual.initialShardCount).toBe(exp.initialShardCount);
    expect(actual.finalShardCount).toBe(exp.finalShardCount);
    expect(actual.totalVnodesAfter).toBe(exp.totalVnodesAfter);
    expect(actual.skewBeforePct).toBe(exp.skewBeforePct);
    expect(actual.skewAfterPct).toBe(exp.skewAfterPct);
    expect(actual.giniSkewBefore).toBe(exp.giniSkewBefore);
    expect(actual.giniSkewAfter).toBe(exp.giniSkewAfter);
    expect(actual.exactKeysMoved).toBe(exp.exactKeysMoved);
    expect(actual.cutoverLockMs).toBe(exp.cutoverLockMs);
    expect(actual.downtimeMs).toBe(0);
  });

  it("matches FNV-1a 85% hot-tenant rebalance golden vector exactly", () => {
    const actual = simulateRebalance({ hashAlgorithm: "FNV1A", hotTenantTrafficPct: 85.0 });
    const exp = golden.rebalance.fnv1aHot85;
    expect(actual.skewBeforePct).toBe(exp.skewBeforePct);
    expect(actual.skewAfterPct).toBe(exp.skewAfterPct);
    expect(actual.giniSkewBefore).toBe(exp.giniSkewBefore);
    expect(actual.giniSkewAfter).toBe(exp.giniSkewAfter);
    expect(actual.exactKeysMoved).toBe(exp.exactKeysMoved);
  });

  it.each(golden.walReplication)(
    "matches exact WAL Raft replication vector ($request.commitMode, healthy=$request.simulatedHealthyStandbys)",
    ({ request, expected }) => {
      const actual = simulateWalReplication(request);
      expect(actual.quorumAchievable).toBe(expected.quorumAchievable);
      expect(actual.rpoSeconds).toBe(expected.rpoSeconds);
      expect(actual.rpoLostTransactions).toBe(expected.rpoLostTransactions);
      expect(actual.p50WriteLatencyMs).toBe(expected.p50WriteLatencyMs);
      expect(actual.p99WriteLatencyMs).toBe(expected.p99WriteLatencyMs);
      expect(actual.walSenderLagMs).toBe(expected.walSenderLagMs);
      expect(actual.rtoMs).toBe(expected.rtoMs);
      expect(actual.durabilityTier).toBe(expected.durabilityTier);
    }
  );

  it.each(golden.twoPhaseCommit)(
    "matches exact 2PC contention vector (K=$request.participatingShards, crash=$request.coordinatorCrashSimulated)",
    ({ request, expected }) => {
      const actual = simulateTwoPhaseCommit(request);
      expect(actual.preparePhaseMs).toBe(expected.preparePhaseMs);
      expect(actual.commitPhaseMs).toBe(expected.commitPhaseMs);
      expect(actual.total2PcLatencyMs).toBe(expected.total2PcLatencyMs);
      expect(actual.lockHoldWindowMs).toBe(expected.lockHoldWindowMs);
      expect(actual.lockContentionProbabilityPct).toBe(expected.lockContentionProbabilityPct);
      expect(actual.deadlockAbortRatePct).toBe(expected.deadlockAbortRatePct);
      expect(actual.effectiveCommittedTps).toBe(expected.effectiveCommittedTps);
      expect(actual.inDoubtPreparedXactsOnCrash).toBe(expected.inDoubtPreparedXactsOnCrash);
      expect(actual.riskLevel).toBe(expected.riskLevel);
    }
  );

  it("matches MVCC vacuum golden vectors across default, optimal HOT, and emergency wraparound", () => {
    const def = simulateMvccVacuum();
    expect(def.peakDeadTupleBloatPct).toBe(golden.mvccVacuum.defaultConfig.peakDeadTupleBloatPct);
    expect(def.xidRiskLevel).toBe(golden.mvccVacuum.defaultConfig.xidRiskLevel);

    const opt = simulateMvccVacuum({
      pageFillfactor: 80,
      autovacuumScaleFactor: 0.02,
      autovacuumVacuumCostLimit: 2000,
      currentTableAgeXids: 85_000_000,
    });
    expect(opt.hotUpdateRatioPct).toBe(golden.mvccVacuum.optimalHotTuning.hotUpdateRatioPct);
    expect(opt.vacuumLagging).toBe(false);

    const emg = simulateMvccVacuum({
      updatesPerSec: 9500,
      deletesPerSec: 1800,
      pageFillfactor: 100,
      autovacuumScaleFactor: 0.2,
      autovacuumVacuumCostLimit: 200,
      currentTableAgeXids: 1_920_000_000,
      xidsPerSec: 22_000,
    });
    expect(emg.xidRiskLevel).toBe("WRAPAROUND_EMERGENCY");
    expect(emg.hoursUntilAntiWraparoundFreeze).toBe(0);
  });

  it("matches distributed SQL planner golden vectors for co-located vs scatter-gather", () => {
    const co = explainDistributedSql();
    expect(co.strategy).toBe(golden.sqlPlanner.colocatedSingleShard.strategy);
    expect(co.totalLatencyMs).toBe(golden.sqlPlanner.colocatedSingleShard.totalLatencyMs);

    const sc = explainDistributedSql({
      leftShardKey: "tenant_id",
      rightShardKey: "warehouse_id",
      hasSingleTenantFilter: false,
      rightTableIsReference: false,
    });
    expect(sc.strategy).toBe(golden.sqlPlanner.scatterGatherBroadcast.strategy);
    expect(sc.totalLatencyMs).toBe(golden.sqlPlanner.scatterGatherBroadcast.totalLatencyMs);
    expect(sc.meshConnections).toBe(golden.sqlPlanner.scatterGatherBroadcast.meshConnections);
  });
});
