import {
  buildShardIds,
  computeGiniSkewCoefficient,
  computeHooverSkewPct,
  ConsistentHashRing,
  MAX_SHARDS,
  MIN_SHARDS,
  MIN_VNODES,
  MAX_VNODES,
  roundTo,
} from "./consistentHashRing";
import type {
  RebalancePhase,
  RebalanceRequest,
  RebalanceResult,
  ShardLoadSnapshot,
} from "./types";

export const DEFAULT_REBALANCE_REQUEST: RebalanceRequest = {
  shardCount: 6,
  vnodesPerShard: 128,
  hashAlgorithm: "SHA256",
  totalLogicalKeys: 100_000,
  hotShardIndex: 3,
  hotTenantTrafficPct: 82.0,
  splitAdditionalShards: 2,
  hotTenantSaltedBuckets: 1024,
  avgRowBytes: 512,
  walBandwidthMbps: 125.0,
  writeQpsDuringMigration: 4_500,
};

function validateRequest(req: RebalanceRequest): void {
  if (req.shardCount < MIN_SHARDS || req.shardCount > MAX_SHARDS) {
    throw new RangeError("ShardCount must be between 4 and 16.");
  }
  if (req.vnodesPerShard < MIN_VNODES || req.vnodesPerShard > MAX_VNODES) {
    throw new RangeError("VnodesPerShard must be between 16 and 512.");
  }
  if (req.totalLogicalKeys < 1_000 || req.totalLogicalKeys > 10_000_000) {
    throw new RangeError("TotalLogicalKeys must be between 1,000 and 10,000,000.");
  }
  if (req.hotShardIndex < 1 || req.hotShardIndex > req.shardCount) {
    throw new RangeError("HotShardIndex must be between 1 and ShardCount.");
  }
  if (req.hotTenantTrafficPct < 0 || req.hotTenantTrafficPct > 92) {
    throw new RangeError("HotTenantTrafficPct must be between 0 and 92.");
  }
  if (req.splitAdditionalShards < 1 || req.splitAdditionalShards > 8) {
    throw new RangeError("SplitAdditionalShards must be between 1 and 8.");
  }
  if (req.hotTenantSaltedBuckets < 8 || req.hotTenantSaltedBuckets > 4096) {
    throw new RangeError("HotTenantSaltedBuckets must be between 8 and 4096.");
  }
  if (req.walBandwidthMbps < 10 || req.walBandwidthMbps > 2000) {
    throw new RangeError("WalBandwidthMbps must be between 10 and 2000.");
  }
}

export function simulateRebalance(
  partial: Partial<RebalanceRequest> = {}
): RebalanceResult {
  const req: RebalanceRequest = { ...DEFAULT_REBALANCE_REQUEST, ...partial };
  validateRequest(req);

  let finalShardCount = Math.min(MAX_SHARDS, req.shardCount + req.splitAdditionalShards);
  if (finalShardCount <= req.shardCount) {
    finalShardCount = Math.min(MAX_SHARDS, req.shardCount + 1);
  }

  const beforeIds = buildShardIds(req.shardCount);
  const afterIds = buildShardIds(finalShardCount);

  const ringBefore = new ConsistentHashRing(beforeIds, req.vnodesPerShard, req.hashAlgorithm);
  const ringAfter = new ConsistentHashRing(afterIds, req.vnodesPerShard, req.hashAlgorithm);

  const ownBefore = ringBefore.computeOwnershipPercentages();
  const ownAfter = ringAfter.computeOwnershipPercentages();

  const hotShardId = `shard-${String(req.hotShardIndex).padStart(2, "0")}`;
  const hotRatio = req.hotTenantTrafficPct / 100;

  const hotTenantKeys = Math.round(req.totalLogicalKeys * hotRatio);
  const baseTenantKeys = req.totalLogicalKeys - hotTenantKeys;

  const shardsBefore: ShardLoadSnapshot[] = [];
  const beforeLoads: number[] = [];

  for (const shardId of beforeIds) {
    const ringShare = ownBefore[shardId] / 100;
    const isHot = shardId === hotShardId;
    const keyCount = Math.round(baseTenantKeys * ringShare) + (isHot ? hotTenantKeys : 0);
    const loadSharePct = roundTo((keyCount / req.totalLogicalKeys) * 100, 2);
    const deadTupleBloatPct = isHot
      ? roundTo(Math.min(48.0, 9.5 + hotRatio * 34.0), 1)
      : roundTo(4.2 + ringShare * 12.0, 1);

    beforeLoads.push(loadSharePct);
    shardsBefore.push({
      shardId,
      vnodeCount: req.vnodesPerShard,
      ringOwnershipPct: ownBefore[shardId],
      keyCount,
      loadSharePct,
      deadTupleBloatPct,
      isHotShard: isHot,
      isSplitTarget: false,
    });
  }

  const skewBeforePct = computeHooverSkewPct(beforeLoads);
  const giniSkewBefore = computeGiniSkewCoefficient(beforeLoads);
  const hotShardLoadBeforePct =
    shardsBefore.find((s) => s.shardId === hotShardId)?.loadSharePct ?? 0;

  // Salted hot-tenant bucket placement across ringAfter
  const buckets = req.hotTenantSaltedBuckets;
  const hotBucketCountPerShard: Record<string, number> = {};
  for (const id of afterIds) {
    hotBucketCountPerShard[id] = 0;
  }
  for (let b = 0; b < buckets; b++) {
    const saltedKey = `tenant-enterprise-hot#b${String(b).padStart(3, "0")}`;
    const targetShard = ringAfter.resolveKey(saltedKey).shardId;
    hotBucketCountPerShard[targetShard]++;
  }

  const probeSize = 2048;
  let probeMoved = 0;
  for (let k = 0; k < probeSize; k++) {
    const key = `tenant-std-${String(k).padStart(5, "0")}`;
    if (ringBefore.resolveKey(key).shardId !== ringAfter.resolveKey(key).shardId) {
      probeMoved++;
    }
  }

  const baseKeysMoved = Math.round(baseTenantKeys * (probeMoved / probeSize));
  const hotBucketsStaying = hotBucketCountPerShard[hotShardId] ?? 0;
  const hotKeysMoved = Math.round(hotTenantKeys * ((buckets - hotBucketsStaying) / buckets));
  const exactKeysMoved = baseKeysMoved + hotKeysMoved;
  const keysMovedPct = roundTo((exactKeysMoved / req.totalLogicalKeys) * 100, 2);

  const beforeSet = new Set(beforeIds);
  const shardsAfter: ShardLoadSnapshot[] = [];
  const afterLoads: number[] = [];

  for (const shardId of afterIds) {
    const ringShare = ownAfter[shardId] / 100;
    const baseOnShard = Math.round(baseTenantKeys * ringShare);
    const hotOnShard = Math.round(hotTenantKeys * (hotBucketCountPerShard[shardId] / buckets));
    const keyCount = baseOnShard + hotOnShard;
    const loadSharePct = roundTo((keyCount / req.totalLogicalKeys) * 100, 2);
    const isSplitTarget = !beforeSet.has(shardId);
    const deadTupleBloatPct = roundTo(3.4 + (loadSharePct / 100) * 14.0, 1);

    afterLoads.push(loadSharePct);
    shardsAfter.push({
      shardId,
      vnodeCount: req.vnodesPerShard,
      ringOwnershipPct: ownAfter[shardId],
      keyCount,
      loadSharePct,
      deadTupleBloatPct,
      isHotShard: false,
      isSplitTarget,
    });
  }

  const skewAfterPct = computeHooverSkewPct(afterLoads);
  const giniSkewAfter = computeGiniSkewCoefficient(afterLoads);
  const skewReductionPct = roundTo(Math.max(0, skewBeforePct - skewAfterPct), 2);
  const hotShardLoadAfterPct =
    shardsAfter.find((s) => s.shardId === hotShardId)?.loadSharePct ?? 0;

  const migratedWalMb = roundTo((exactKeysMoved * req.avgRowBytes * 1.35) / 1_048_576, 2);
  const walDeltaRateMbps = (req.writeQpsDuringMigration * req.avgRowBytes * 1.45) / 1_048_576;
  const effectiveNetMbps = Math.max(5.0, req.walBandwidthMbps - walDeltaRateMbps);
  const snapshotCopyMs = roundTo((migratedWalMb / effectiveNetMbps) * 1000, 1);
  const walLogicalReplicationLagMs = roundTo(
    14.0 +
      (walDeltaRateMbps / req.walBandwidthMbps) * 185.0 +
      (req.writeQpsDuringMigration / 1000) * 3.8,
    2
  );
  const cutoverLockMs = roundTo(6.5 + finalShardCount * 0.45, 2);

  const safeHotShard = hotShardId.replace("-", "_");
  const phases: RebalancePhase[] = [
    {
      step: 1,
      code: "CREATE_SLOT",
      title: "Provision pgoutput Logical Replication Slots",
      durationMs: 38.0,
      sqlCommand: `SELECT pg_create_logical_replication_slot('hydra_split_${safeHotShard}', 'pgoutput');`,
    },
    {
      step: 2,
      code: "SNAPSHOT_COPY",
      title: "Consistent Repeatable-Read Binary Snapshot Copy",
      durationMs: snapshotCopyMs,
      sqlCommand: `COPY hydra_core.orders TO PROGRAM 'pg_recv_shard --targets=${finalShardCount}' WITH (FORMAT binary);`,
    },
    {
      step: 3,
      code: "WAL_CATCHUP",
      title: "Stream WAL Delta Until Replication Lag < 50ms",
      durationMs: roundTo(walLogicalReplicationLagMs * 4.2, 1),
      sqlCommand:
        "SELECT slot_name, pg_wal_lsn_diff(pg_current_wal_lsn(), confirmed_flush_lsn) AS lag_bytes FROM pg_replication_slots;",
    },
    {
      step: 4,
      code: "ATOMIC_CUTOVER",
      title: "Atomic Coordinator Metadata Swap (Zero Downtime)",
      durationMs: cutoverLockMs,
      sqlCommand: `SELECT citus_update_shard_placement_routing('${hotShardId}', salted_buckets => ${buckets});`,
    },
    {
      step: 5,
      code: "RECLAIM_SLICE",
      title: "Drop Migrated Slice & Trigger VACUUM ANALYZE",
      durationMs: 112.0,
      sqlCommand: `VACUUM (ANALYZE, VERBOSE) hydra_core.orders_${safeHotShard};`,
    },
  ];

  const sampleKeys = [
    "tenant-enterprise-hot#b000",
    "tenant-enterprise-hot#b017",
    "tenant-fintech-apac-42",
    "tenant-retail-700-pos",
    "tenant-saas-eu-901",
  ];
  const samplePlacements = sampleKeys.map((k) => ringAfter.resolveKey(k));

  return {
    hashAlgorithm: req.hashAlgorithm,
    initialShardCount: req.shardCount,
    finalShardCount,
    vnodesPerShard: req.vnodesPerShard,
    totalVnodesBefore: ringBefore.vnodes.length,
    totalVnodesAfter: ringAfter.vnodes.length,
    hotShardId,
    hotShardLoadBeforePct,
    hotShardLoadAfterPct,
    skewBeforePct,
    skewAfterPct,
    skewReductionPct,
    exactKeysMoved,
    keysMovedPct,
    migratedWalMb,
    walLogicalReplicationLagMs,
    cutoverLockMs,
    downtimeMs: 0,
    shardsBefore,
    shardsAfter,
    phases,
    samplePlacements,
    giniSkewBefore,
    giniSkewAfter,
  };
}

export function buildBaselineShards(
  shardCount: number,
  vnodesPerShard: number,
  algorithm: "SHA256" | "FNV1A",
  totalLogicalKeys: number
): { shards: ShardLoadSnapshot[]; skewPct: number } {
  const ids = buildShardIds(shardCount);
  const ring = new ConsistentHashRing(ids, vnodesPerShard, algorithm);
  const own = ring.computeOwnershipPercentages();
  const loads: number[] = [];
  const shards: ShardLoadSnapshot[] = ids.map((shardId) => {
    const ringShare = own[shardId] / 100;
    const keyCount = Math.round(totalLogicalKeys * ringShare);
    const loadSharePct = roundTo((keyCount / totalLogicalKeys) * 100, 2);
    loads.push(loadSharePct);
    return {
      shardId,
      vnodeCount: vnodesPerShard,
      ringOwnershipPct: own[shardId],
      keyCount,
      loadSharePct,
      deadTupleBloatPct: roundTo(4.0 + ringShare * 11.0, 1),
      isHotShard: false,
      isSplitTarget: false,
    };
  });
  return { shards, skewPct: computeHooverSkewPct(loads) };
}
