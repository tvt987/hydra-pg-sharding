namespace HydraPg.Core;

public static class DistributedSqlPlanner
{
    public static SqlPlanResult Explain(SqlPlanRequest request)
    {
        ValidateRequest(request);

        double selectivity = request.SelectivityPct / 100.0;
        long matchedRowsPerShard = Math.Max(1L, (long)Math.Round(request.RowsPerShard * selectivity));

        // Always compute calibrated Co-Located Single-Shard (~1.8ms) vs Scatter-Gather Broadcast (~44.0ms) baselines
        double coLocatedBaseline = ComputeCoLocatedSingleShardLatency(request.RowsPerShard, request.NetworkRttMs, selectivity);
        double scatterGatherBaseline = ComputeScatterGatherLatency(request.ShardCount, request.RowsPerShard, request.NetworkRttMs, selectivity);

        bool keysMatch = string.Equals(
            request.LeftShardKey.Trim(),
            request.RightShardKey.Trim(),
            StringComparison.OrdinalIgnoreCase);

        string strategy;
        bool isCoLocated;
        int shardsTouched;
        int meshConnections;
        double planningMs;
        double networkShuffleMs;
        double executionMs;
        double coordinatorMergeMs;
        double networkShuffleKb;
        long outputRows;
        string hint;
        var nodes = new List<PlanStepNode>();
        var explainLines = new List<string>();

        if (request.RightTableIsReference)
        {
            strategy = "REFERENCE_TABLE_LOCAL_JOIN";
            isCoLocated = true;
            shardsTouched = request.HasSingleTenantFilter ? 1 : request.ShardCount;
            meshConnections = shardsTouched;
            planningMs = 0.28;
            networkShuffleMs = Math.Round(request.NetworkRttMs * (request.HasSingleTenantFilter ? 0.55 : 1.15), 2);
            executionMs = Math.Round(0.85 + Math.Log10(Math.Max(10, request.RowsPerShard)) * 0.14 + (request.HasSingleTenantFilter ? 0.0 : 1.35), 2);
            coordinatorMergeMs = request.HasSingleTenantFilter ? 0.12 : Math.Round(0.35 + request.ShardCount * 0.08, 2);
            outputRows = matchedRowsPerShard * shardsTouched;
            networkShuffleKb = Math.Round((outputRows * 96.0) / 1024.0, 2);
            hint = $"Optimal reference-table pushdown: {request.RightTable} is replicated locally on every shard, avoiding cross-shard shuffles.";

            nodes.Add(new PlanStepNode("Custom Scan (Hydra Router)", $"{request.LeftTable} JOIN {request.RightTable}", Math.Round(planningMs + networkShuffleMs + executionMs + coordinatorMergeMs, 2), outputRows, request.HasSingleTenantFilter ? "shard-03" : $"parallel({shardsTouched} shards)"));
            nodes.Add(new PlanStepNode("Hash Join (Local Reference)", $"{request.LeftTable}.{request.JoinColumn} = {request.RightTable}.{request.JoinColumn}", executionMs, outputRows, "local-shard-memory"));
            nodes.Add(new PlanStepNode("Index Scan", $"{request.LeftTable}_pkey", Math.Round(executionMs * 0.55, 2), matchedRowsPerShard, "local-btree"));
        }
        else if (keysMatch && request.HasSingleTenantFilter)
        {
            strategy = "CO_LOCATED_SINGLE_SHARD";
            isCoLocated = true;
            shardsTouched = 1;
            meshConnections = 1;
            planningMs = 0.22;
            networkShuffleMs = Math.Round(request.NetworkRttMs * 0.50, 2);
            executionMs = Math.Round(0.84 + Math.Max(0.0, (selectivity - 0.008) * 1.8) + Math.Max(0.0, (Math.Log10(request.RowsPerShard) - 5.3979) * 0.25), 2);
            coordinatorMergeMs = 0.14;
            outputRows = matchedRowsPerShard;
            networkShuffleKb = 0.0;
            hint = $"Zero cross-shard shuffle: both tables share distribution column '{request.LeftShardKey}' and query filters on a single tenant, routing 100% locally to 1 shard.";

            nodes.Add(new PlanStepNode("Custom Scan (Hydra Adaptive Router)", $"Task Count: 1 (shard-03)", Math.Round(planningMs + networkShuffleMs + executionMs + coordinatorMergeMs, 2), outputRows, "shard-03"));
            nodes.Add(new PlanStepNode("Nested Loop Co-Located Join", $"{request.LeftTable}.{request.JoinColumn} = {request.RightTable}.{request.JoinColumn}", executionMs, outputRows, "shard-03 (local)"));
            nodes.Add(new PlanStepNode("Index Scan", $"idx_{request.LeftTable}_{request.LeftShardKey}", Math.Round(executionMs * 0.45, 2), matchedRowsPerShard, "shard-03 (B-Tree)"));
        }
        else if (keysMatch)
        {
            strategy = "CO_LOCATED_PARALLEL_SHARD";
            isCoLocated = true;
            shardsTouched = request.ShardCount;
            meshConnections = request.ShardCount;
            planningMs = 0.42;
            networkShuffleMs = Math.Round(request.NetworkRttMs * 1.45, 2);
            executionMs = Math.Round(1.65 + Math.Log10(Math.Max(10, request.RowsPerShard)) * 0.28, 2);
            coordinatorMergeMs = Math.Round(0.55 + request.ShardCount * 0.12, 2);
            outputRows = matchedRowsPerShard * request.ShardCount;
            networkShuffleKb = Math.Round((outputRows * 48.0) / 1024.0, 2);
            hint = $"Co-located parallel pushdown across {request.ShardCount} shards with zero inter-shard repartitioning. Add WHERE {request.LeftShardKey} = $1 for sub-2ms single-shard routing.";

            nodes.Add(new PlanStepNode("Custom Scan (Hydra Parallel Pushdown)", $"Tasks Shown: 1 of {request.ShardCount}", Math.Round(planningMs + networkShuffleMs + executionMs + coordinatorMergeMs, 2), outputRows, $"all {request.ShardCount} shards"));
            nodes.Add(new PlanStepNode("Hash Join (Co-Located Local)", $"{request.LeftTable}.{request.JoinColumn} = {request.RightTable}.{request.JoinColumn}", executionMs, outputRows, "worker-local"));
            nodes.Add(new PlanStepNode("Coordinator Result Gather", "Append + Stream Merge", coordinatorMergeMs, outputRows, "coordinator"));
        }
        else
        {
            strategy = "SCATTER_GATHER_BROADCAST";
            isCoLocated = false;
            shardsTouched = request.ShardCount;
            meshConnections = request.ShardCount * (request.ShardCount - 1);
            planningMs = 1.45;
            double totalRowsShuffled = matchedRowsPerShard * request.ShardCount * 1.5;
            networkShuffleKb = Math.Round((totalRowsShuffled * 192.0) / 1024.0, 2);
            networkShuffleMs = Math.Round(
                (request.NetworkRttMs * request.ShardCount * 1.85) + (networkShuffleKb / 680.0),
                2);
            executionMs = Math.Round(4.5 + (request.ShardCount * 0.65) + Math.Log10(Math.Max(10, request.RowsPerShard)) * 0.72, 2);
            coordinatorMergeMs = Math.Round(2.0 + (request.ShardCount * 0.32), 2);
            outputRows = matchedRowsPerShard * request.ShardCount;
            hint = $"ANTI-PATTERN DETECTED: Mismatched shard keys ('{request.LeftShardKey}' vs '{request.RightShardKey}') force {meshConnections} cross-shard repartition streams! Co-locate {request.RightTable} on '{request.LeftShardKey}' or promote it to a reference table.";

            nodes.Add(new PlanStepNode("Custom Scan (Hydra Scatter-Gather Repartition)", $"Mesh Streams: {meshConnections} ({networkShuffleKb:F1} KB shuffled)", Math.Round(planningMs + networkShuffleMs + executionMs + coordinatorMergeMs, 2), outputRows, $"all {request.ShardCount} shards -> coordinator"));
            nodes.Add(new PlanStepNode("Inter-Shard Broadcast Exchange", $"Repartition {request.RightTable} by {request.JoinColumn}", networkShuffleMs, (long)totalRowsShuffled, "network-mesh"));
            nodes.Add(new PlanStepNode("Hash Join (Post-Shuffle Spill Risk)", $"{request.LeftTable}.{request.JoinColumn} = {request.RightTable}.{request.JoinColumn}", executionMs, outputRows, "coordinator/workers"));
            nodes.Add(new PlanStepNode("Coordinator Final Gather", "Sort / Aggregate Merge", coordinatorMergeMs, outputRows, "coordinator"));
        }

        double totalLatencyMs = Math.Round(planningMs + networkShuffleMs + executionMs + coordinatorMergeMs, 2);
        double speedupVsScatter = Math.Round(scatterGatherBaseline / Math.Max(0.1, totalLatencyMs), 2);

        explainLines.Add($"EXPLAIN (ANALYZE, BUFFERS, VERBOSE) SELECT o.{request.JoinColumn}, count(*)");
        explainLines.Add($"  FROM {request.LeftTable} o JOIN {request.RightTable} i ON o.{request.JoinColumn} = i.{request.JoinColumn}" +
            (request.HasSingleTenantFilter ? $" WHERE o.{request.LeftShardKey} = 'tenant-enterprise-001';" : ";"));
        explainLines.Add($"-- Strategy: {strategy} | Shards Touched: {shardsTouched}/{request.ShardCount} | Mesh Links: {meshConnections}");
        foreach (var node in nodes)
        {
            explainLines.Add($"->  {node.NodeType} on {node.Relation}  (actual time={node.CostMs:F2} ms rows={node.EstimatedRows} loc={node.Location})");
        }
        explainLines.Add($"Planning Time: {planningMs:F2} ms");
        explainLines.Add($"Network Shuffle: {networkShuffleMs:F2} ms ({networkShuffleKb:F1} KB across {meshConnections} links)");
        explainLines.Add($"Execution Time: {totalLatencyMs:F2} ms  [Baseline: Co-Located {coLocatedBaseline:F2} ms vs Scatter-Gather {scatterGatherBaseline:F2} ms]");

        return new SqlPlanResult(
            Strategy: strategy,
            IsCoLocated: isCoLocated,
            ShardCount: request.ShardCount,
            ShardsTouched: shardsTouched,
            MeshConnections: meshConnections,
            PlanningMs: planningMs,
            NetworkShuffleMs: networkShuffleMs,
            ExecutionMs: executionMs,
            CoordinatorMergeMs: coordinatorMergeMs,
            TotalLatencyMs: totalLatencyMs,
            CoLocatedBaselineMs: coLocatedBaseline,
            ScatterGatherBaselineMs: scatterGatherBaseline,
            SpeedupVsScatterGather: speedupVsScatter,
            NetworkShuffleKb: networkShuffleKb,
            OutputRows: outputRows,
            OptimizationHint: hint,
            PlanNodes: nodes,
            ExplainAnalyzeLines: explainLines);
    }

    private static double ComputeCoLocatedSingleShardLatency(int rowsPerShard, double networkRttMs, double selectivity)
    {
        double planning = 0.22;
        double network = Math.Round(networkRttMs * 0.50, 2);
        double exec = Math.Round(0.84 + Math.Max(0.0, (selectivity - 0.008) * 1.8) + Math.Max(0.0, (Math.Log10(rowsPerShard) - 5.3979) * 0.25), 2);
        double merge = 0.14;
        return Math.Round(planning + network + exec + merge, 2);
    }

    private static double ComputeScatterGatherLatency(int shardCount, int rowsPerShard, double networkRttMs, double selectivity)
    {
        long matchedRows = Math.Max(1L, (long)Math.Round(rowsPerShard * selectivity));
        double totalRowsShuffled = matchedRows * shardCount * 1.5;
        double shuffleKb = Math.Round((totalRowsShuffled * 192.0) / 1024.0, 2);
        double planning = 1.45;
        double network = Math.Round((networkRttMs * shardCount * 1.85) + (shuffleKb / 680.0), 2);
        double exec = Math.Round(4.5 + (shardCount * 0.65) + Math.Log10(Math.Max(10, rowsPerShard)) * 0.72, 2);
        double merge = Math.Round(2.0 + (shardCount * 0.32), 2);
        return Math.Round(planning + network + exec + merge, 2);
    }

    private static void ValidateRequest(SqlPlanRequest request)
    {
        if (request.ShardCount is < ConsistentHashRing.MinShards or > ConsistentHashRing.MaxShards)
        {
            throw new ArgumentOutOfRangeException(nameof(request.ShardCount), "ShardCount must be between 4 and 16.");
        }
        if (string.IsNullOrWhiteSpace(request.LeftTable) || string.IsNullOrWhiteSpace(request.RightTable))
        {
            throw new ArgumentException("LeftTable and RightTable are required.");
        }
        if (string.IsNullOrWhiteSpace(request.LeftShardKey) || string.IsNullOrWhiteSpace(request.RightShardKey))
        {
            throw new ArgumentException("Shard keys are required.");
        }
        if (request.RowsPerShard is < 1_000 or > 50_000_000)
        {
            throw new ArgumentOutOfRangeException(nameof(request.RowsPerShard), "RowsPerShard must be between 1,000 and 50,000,000.");
        }
        if (request.NetworkRttMs is < 0.1 or > 50.0)
        {
            throw new ArgumentOutOfRangeException(nameof(request.NetworkRttMs), "NetworkRttMs must be between 0.1 and 50.0.");
        }
        if (request.SelectivityPct is < 0.01 or > 100.0)
        {
            throw new ArgumentOutOfRangeException(nameof(request.SelectivityPct), "SelectivityPct must be between 0.01 and 100.0.");
        }
    }
}
