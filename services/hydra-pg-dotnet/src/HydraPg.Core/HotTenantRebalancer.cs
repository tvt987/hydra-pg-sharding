namespace HydraPg.Core;

public static class HotTenantRebalancer
{
    public static RebalanceResult SimulateRebalance(RebalanceRequest request)
    {
        ValidateRequest(request);

        HashRingAlgorithm algorithm = ConsistentHashRing.ParseAlgorithm(request.HashAlgorithm);
        int finalShardCount = Math.Min(ConsistentHashRing.MaxShards, request.ShardCount + request.SplitAdditionalShards);
        if (finalShardCount <= request.ShardCount)
        {
            finalShardCount = Math.Min(ConsistentHashRing.MaxShards, request.ShardCount + 1);
        }

        var beforeIds = ConsistentHashRing.BuildShardIds(request.ShardCount);
        var afterIds = ConsistentHashRing.BuildShardIds(finalShardCount);

        var ringBefore = new ConsistentHashRing(beforeIds, request.VnodesPerShard, algorithm);
        var ringAfter = new ConsistentHashRing(afterIds, request.VnodesPerShard, algorithm);

        var ownBefore = ringBefore.ComputeOwnershipPercentages();
        var ownAfter = ringAfter.ComputeOwnershipPercentages();

        string hotShardId = $"shard-{request.HotShardIndex:D2}";
        double hotRatio = request.HotTenantTrafficPct / 100.0;
        double baseRatio = 1.0 - hotRatio;

        long hotTenantKeys = (long)Math.Round(request.TotalLogicalKeys * hotRatio);
        long baseTenantKeys = request.TotalLogicalKeys - hotTenantKeys;

        // Before rebalance: all hot-tenant keys are pinned to the hot shard; baseline keys follow ring arc ownership
        var beforeSnapshots = new List<ShardLoadSnapshot>(beforeIds.Count);
        var beforeLoads = new List<double>(beforeIds.Count);

        foreach (string shardId in beforeIds)
        {
            double ringShare = ownBefore[shardId] / 100.0;
            bool isHot = string.Equals(shardId, hotShardId, StringComparison.Ordinal);
            long keysOnShard = (long)Math.Round(baseTenantKeys * ringShare) + (isHot ? hotTenantKeys : 0L);
            double loadSharePct = Math.Round((keysOnShard / (double)request.TotalLogicalKeys) * 100.0, 2);
            double bloatPct = isHot
                ? Math.Round(Math.Min(48.0, 9.5 + hotRatio * 34.0), 1)
                : Math.Round(4.2 + ringShare * 12.0, 1);

            beforeLoads.Add(loadSharePct);
            beforeSnapshots.Add(new ShardLoadSnapshot(
                shardId,
                request.VnodesPerShard,
                ownBefore[shardId],
                keysOnShard,
                loadSharePct,
                bloatPct,
                isHot,
                false));
        }

        double skewBefore = ConsistentHashRing.ComputeHooverSkewPct(beforeLoads);
        double giniBefore = ConsistentHashRing.ComputeGiniSkewCoefficient(beforeLoads);
        double hotLoadBefore = beforeSnapshots.First(s => s.ShardId == hotShardId).LoadSharePct;

        // Deterministic split-shard & salted hot-tenant fanout across ringAfter:
        // Evaluate exact placement of salted hot-tenant sub-buckets (tenant_hot#b00..bNN)
        int buckets = request.HotTenantSaltedBuckets;
        var hotBucketCountPerShard = afterIds.ToDictionary(static id => id, static _ => 0, StringComparer.Ordinal);
        for (int b = 0; b < buckets; b++)
        {
            string saltedKey = $"tenant-enterprise-hot#b{b:D3}";
            string targetShard = ringAfter.ResolveKey(saltedKey).ShardId;
            hotBucketCountPerShard[targetShard]++;
        }

        // Exact baseline ring key movement computed over a deterministic 2,048-key probe sample scaled to baseTenantKeys
        const int probeSize = 2048;
        int probeMoved = 0;
        for (int k = 0; k < probeSize; k++)
        {
            string key = $"tenant-std-{k:D5}";
            string oldOwner = ringBefore.ResolveKey(key).ShardId;
            string newOwner = ringAfter.ResolveKey(key).ShardId;
            if (!string.Equals(oldOwner, newOwner, StringComparison.Ordinal))
            {
                probeMoved++;
            }
        }

        double baseMoveFraction = probeMoved / (double)probeSize;
        long baseKeysMoved = (long)Math.Round(baseTenantKeys * baseMoveFraction);

        // Hot-tenant keys that leave hotShardId onto other shards via salted sub-buckets
        int hotBucketsStaying = hotBucketCountPerShard[hotShardId];
        long hotKeysMoved = (long)Math.Round(hotTenantKeys * ((buckets - hotBucketsStaying) / (double)buckets));
        long exactKeysMoved = baseKeysMoved + hotKeysMoved;
        double keysMovedPct = Math.Round((exactKeysMoved / (double)request.TotalLogicalKeys) * 100.0, 2);

        // Build post-rebalance snapshots
        var afterSnapshots = new List<ShardLoadSnapshot>(afterIds.Count);
        var afterLoads = new List<double>(afterIds.Count);
        var beforeSet = new HashSet<string>(beforeIds, StringComparer.Ordinal);

        foreach (string shardId in afterIds)
        {
            double ringShare = ownAfter[shardId] / 100.0;
            long baseOnShard = (long)Math.Round(baseTenantKeys * ringShare, MidpointRounding.AwayFromZero);
            long hotOnShard = (long)Math.Round(hotTenantKeys * (hotBucketCountPerShard[shardId] / (double)buckets), MidpointRounding.AwayFromZero);
            long keysOnShard = baseOnShard + hotOnShard;
            double loadSharePct = Math.Round((keysOnShard / (double)request.TotalLogicalKeys) * 100.0, 2, MidpointRounding.AwayFromZero);
            bool isSplitTarget = !beforeSet.Contains(shardId);
            double bloatPct = Math.Round(3.4 + (loadSharePct / 100.0) * 14.0, 1);

            afterLoads.Add(loadSharePct);
            afterSnapshots.Add(new ShardLoadSnapshot(
                shardId,
                request.VnodesPerShard,
                ownAfter[shardId],
                keysOnShard,
                loadSharePct,
                bloatPct,
                false,
                isSplitTarget));
        }

        double skewAfter = ConsistentHashRing.ComputeHooverSkewPct(afterLoads);
        double giniAfter = ConsistentHashRing.ComputeGiniSkewCoefficient(afterLoads);
        double skewReduction = Math.Round(Math.Max(0.0, skewBefore - skewAfter), 2);
        double hotLoadAfter = afterSnapshots.First(s => s.ShardId == hotShardId).LoadSharePct;

        // Logical replication WAL volume & lag model (pgoutput streaming)
        double migratedWalMb = Math.Round((exactKeysMoved * (double)request.AvgRowBytes * 1.35) / 1_048_576.0, 2);
        double walDeltaRateMbps = (request.WriteQpsDuringMigration * (double)request.AvgRowBytes * 1.45) / 1_048_576.0;
        double effectiveNetMbps = Math.Max(5.0, request.WalBandwidthMbps - walDeltaRateMbps);
        double snapshotCopyMs = Math.Round((migratedWalMb / effectiveNetMbps) * 1000.0, 1);
        double walLagMs = Math.Round(
            14.0 + (walDeltaRateMbps / request.WalBandwidthMbps) * 185.0 + (request.WriteQpsDuringMigration / 1000.0) * 3.8,
            2);
        double cutoverLockMs = Math.Round(6.5 + (finalShardCount * 0.45), 2);

        var phases = new List<RebalancePhase>
        {
            new(1, "CREATE_SLOT", "Provision pgoutput Logical Replication Slots", 38.0,
                $"SELECT pg_create_logical_replication_slot('hydra_split_{hotShardId.Replace('-', '_')}', 'pgoutput');"),
            new(2, "SNAPSHOT_COPY", "Consistent Repeatable-Read Binary Snapshot Copy", snapshotCopyMs,
                $"COPY hydra_core.orders TO PROGRAM 'pg_recv_shard --targets={finalShardCount}' WITH (FORMAT binary);"),
            new(3, "WAL_CATCHUP", "Stream WAL Delta Until Replication Lag < 50ms", Math.Round(walLagMs * 4.2, 1),
                "SELECT slot_name, pg_wal_lsn_diff(pg_current_wal_lsn(), confirmed_flush_lsn) AS lag_bytes FROM pg_replication_slots;"),
            new(4, "ATOMIC_CUTOVER", "Atomic Coordinator Metadata Swap (Zero Downtime)", cutoverLockMs,
                $"SELECT citus_update_shard_placement_routing('{hotShardId}', salted_buckets => {buckets});"),
            new(5, "RECLAIM_SLICE", "Drop Migrated Slice & Trigger VACUUM ANALYZE", 112.0,
                $"VACUUM (ANALYZE, VERBOSE) hydra_core.orders_{hotShardId.Replace('-', '_')};")
        };

        var sampleKeys = new[]
        {
            "tenant-enterprise-hot#b000",
            "tenant-enterprise-hot#b017",
            "tenant-fintech-apac-42",
            "tenant-retail-700-pos",
            "tenant-saas-eu-901"
        };
        var samplePlacements = sampleKeys.Select(k => ringAfter.ResolveKey(k)).ToList();

        return new RebalanceResult(
            HashAlgorithm: algorithm == HashRingAlgorithm.Sha256 ? "SHA256" : "FNV1A",
            InitialShardCount: request.ShardCount,
            FinalShardCount: finalShardCount,
            VnodesPerShard: request.VnodesPerShard,
            TotalVnodesBefore: ringBefore.Vnodes.Count,
            TotalVnodesAfter: ringAfter.Vnodes.Count,
            HotShardId: hotShardId,
            HotShardLoadBeforePct: hotLoadBefore,
            HotShardLoadAfterPct: hotLoadAfter,
            SkewBeforePct: skewBefore,
            SkewAfterPct: skewAfter,
            SkewReductionPct: skewReduction,
            ExactKeysMoved: exactKeysMoved,
            KeysMovedPct: keysMovedPct,
            MigratedWalMb: migratedWalMb,
            WalLogicalReplicationLagMs: walLagMs,
            CutoverLockMs: cutoverLockMs,
            DowntimeMs: 0,
            ShardsBefore: beforeSnapshots,
            ShardsAfter: afterSnapshots,
            Phases: phases,
            SamplePlacements: samplePlacements,
            GiniSkewBefore: giniBefore,
            GiniSkewAfter: giniAfter);
    }

    private static void ValidateRequest(RebalanceRequest request)
    {
        if (request.ShardCount is < ConsistentHashRing.MinShards or > ConsistentHashRing.MaxShards)
        {
            throw new ArgumentOutOfRangeException(nameof(request.ShardCount), "ShardCount must be between 4 and 16.");
        }
        if (request.VnodesPerShard is < ConsistentHashRing.MinVnodes or > ConsistentHashRing.MaxVnodes)
        {
            throw new ArgumentOutOfRangeException(nameof(request.VnodesPerShard), "VnodesPerShard must be between 16 and 512.");
        }
        if (request.TotalLogicalKeys is < 1_000 or > 10_000_000)
        {
            throw new ArgumentOutOfRangeException(nameof(request.TotalLogicalKeys), "TotalLogicalKeys must be between 1,000 and 10,000,000.");
        }
        if (request.HotShardIndex < 1 || request.HotShardIndex > request.ShardCount)
        {
            throw new ArgumentOutOfRangeException(nameof(request.HotShardIndex), "HotShardIndex must be between 1 and ShardCount.");
        }
        if (request.HotTenantTrafficPct is < 0 or > 92)
        {
            throw new ArgumentOutOfRangeException(nameof(request.HotTenantTrafficPct), "HotTenantTrafficPct must be between 0 and 92.");
        }
        if (request.SplitAdditionalShards is < 1 or > 8)
        {
            throw new ArgumentOutOfRangeException(nameof(request.SplitAdditionalShards), "SplitAdditionalShards must be between 1 and 8.");
        }
        if (request.HotTenantSaltedBuckets is < 8 or > 4096)
        {
            throw new ArgumentOutOfRangeException(nameof(request.HotTenantSaltedBuckets), "HotTenantSaltedBuckets must be between 8 and 4096.");
        }
        if (request.WalBandwidthMbps is < 10 or > 2000)
        {
            throw new ArgumentOutOfRangeException(nameof(request.WalBandwidthMbps), "WalBandwidthMbps must be between 10 and 2000.");
        }
    }
}
