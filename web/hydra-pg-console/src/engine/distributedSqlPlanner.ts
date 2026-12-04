import { MAX_SHARDS, MIN_SHARDS, roundTo } from "./consistentHashRing";
import type {
  PlanStepNode,
  SqlPlanRequest,
  SqlPlanResult,
  SqlPlanStrategy,
} from "./types";

export const DEFAULT_SQL_PLAN_REQUEST: SqlPlanRequest = {
  shardCount: 8,
  leftTable: "orders",
  rightTable: "order_items",
  leftShardKey: "tenant_id",
  rightShardKey: "tenant_id",
  joinColumn: "order_id",
  rowsPerShard: 250_000,
  networkRttMs: 1.2,
  selectivityPct: 0.8,
  hasSingleTenantFilter: true,
  rightTableIsReference: false,
};

function validateRequest(req: SqlPlanRequest): void {
  if (req.shardCount < MIN_SHARDS || req.shardCount > MAX_SHARDS) {
    throw new RangeError("ShardCount must be between 4 and 16.");
  }
  if (!req.leftTable.trim() || !req.rightTable.trim()) {
    throw new Error("LeftTable and RightTable are required.");
  }
  if (!req.leftShardKey.trim() || !req.rightShardKey.trim()) {
    throw new Error("Shard keys are required.");
  }
  if (req.rowsPerShard < 1_000 || req.rowsPerShard > 50_000_000) {
    throw new RangeError("RowsPerShard must be between 1,000 and 50,000,000.");
  }
  if (req.networkRttMs < 0.1 || req.networkRttMs > 50.0) {
    throw new RangeError("NetworkRttMs must be between 0.1 and 50.0.");
  }
  if (req.selectivityPct < 0.01 || req.selectivityPct > 100.0) {
    throw new RangeError("SelectivityPct must be between 0.01 and 100.0.");
  }
}

function computeCoLocatedSingleShardLatency(
  rowsPerShard: number,
  networkRttMs: number,
  selectivity: number
): number {
  const planning = 0.22;
  const network = roundTo(networkRttMs * 0.5, 2);
  const exec = roundTo(
    0.84 +
      Math.max(0, (selectivity - 0.008) * 1.8) +
      Math.max(0, (Math.log10(rowsPerShard) - 5.3979) * 0.25),
    2
  );
  const merge = 0.14;
  return roundTo(planning + network + exec + merge, 2);
}

function computeScatterGatherLatency(
  shardCount: number,
  rowsPerShard: number,
  networkRttMs: number,
  selectivity: number
): number {
  const matchedRows = Math.max(1, Math.round(rowsPerShard * selectivity));
  const totalRowsShuffled = matchedRows * shardCount * 1.5;
  const shuffleKb = roundTo((totalRowsShuffled * 192) / 1024, 2);
  const planning = 1.45;
  const network = roundTo(networkRttMs * shardCount * 1.85 + shuffleKb / 680, 2);
  const exec = roundTo(
    4.5 + shardCount * 0.65 + Math.log10(Math.max(10, rowsPerShard)) * 0.72,
    2
  );
  const merge = roundTo(2.0 + shardCount * 0.32, 2);
  return roundTo(planning + network + exec + merge, 2);
}

export function explainDistributedSql(
  partial: Partial<SqlPlanRequest> = {}
): SqlPlanResult {
  const req: SqlPlanRequest = { ...DEFAULT_SQL_PLAN_REQUEST, ...partial };
  validateRequest(req);

  const selectivity = req.selectivityPct / 100;
  const matchedRowsPerShard = Math.max(1, Math.round(req.rowsPerShard * selectivity));

  const coLocatedBaselineMs = computeCoLocatedSingleShardLatency(
    req.rowsPerShard,
    req.networkRttMs,
    selectivity
  );
  const scatterGatherBaselineMs = computeScatterGatherLatency(
    req.shardCount,
    req.rowsPerShard,
    req.networkRttMs,
    selectivity
  );

  const keysMatch =
    req.leftShardKey.trim().toLowerCase() === req.rightShardKey.trim().toLowerCase();

  let strategy: SqlPlanStrategy;
  let isCoLocated: boolean;
  let shardsTouched: number;
  let meshConnections: number;
  let planningMs: number;
  let networkShuffleMs: number;
  let executionMs: number;
  let coordinatorMergeMs: number;
  let networkShuffleKb: number;
  let outputRows: number;
  let optimizationHint: string;
  const planNodes: PlanStepNode[] = [];

  if (req.rightTableIsReference) {
    strategy = "REFERENCE_TABLE_LOCAL_JOIN";
    isCoLocated = true;
    shardsTouched = req.hasSingleTenantFilter ? 1 : req.shardCount;
    meshConnections = shardsTouched;
    planningMs = 0.28;
    networkShuffleMs = roundTo(req.networkRttMs * (req.hasSingleTenantFilter ? 0.55 : 1.15), 2);
    executionMs = roundTo(
      0.85 +
        Math.log10(Math.max(10, req.rowsPerShard)) * 0.14 +
        (req.hasSingleTenantFilter ? 0 : 1.35),
      2
    );
    coordinatorMergeMs = req.hasSingleTenantFilter
      ? 0.12
      : roundTo(0.35 + req.shardCount * 0.08, 2);
    outputRows = matchedRowsPerShard * shardsTouched;
    networkShuffleKb = roundTo((outputRows * 96) / 1024, 2);
    optimizationHint = `Optimal reference-table pushdown: ${req.rightTable} is replicated locally on every shard, avoiding cross-shard shuffles.`;

    planNodes.push(
      {
        nodeType: "Custom Scan (Hydra Router)",
        relation: `${req.leftTable} JOIN ${req.rightTable}`,
        costMs: roundTo(planningMs + networkShuffleMs + executionMs + coordinatorMergeMs, 2),
        estimatedRows: outputRows,
        location: req.hasSingleTenantFilter ? "shard-03" : `parallel(${shardsTouched} shards)`,
      },
      {
        nodeType: "Hash Join (Local Reference)",
        relation: `${req.leftTable}.${req.joinColumn} = ${req.rightTable}.${req.joinColumn}`,
        costMs: executionMs,
        estimatedRows: outputRows,
        location: "local-shard-memory",
      },
      {
        nodeType: "Index Scan",
        relation: `${req.leftTable}_pkey`,
        costMs: roundTo(executionMs * 0.55, 2),
        estimatedRows: matchedRowsPerShard,
        location: "local-btree",
      }
    );
  } else if (keysMatch && req.hasSingleTenantFilter) {
    strategy = "CO_LOCATED_SINGLE_SHARD";
    isCoLocated = true;
    shardsTouched = 1;
    meshConnections = 1;
    planningMs = 0.22;
    networkShuffleMs = roundTo(req.networkRttMs * 0.5, 2);
    executionMs = roundTo(
      0.84 +
        Math.max(0, (selectivity - 0.008) * 1.8) +
        Math.max(0, (Math.log10(req.rowsPerShard) - 5.3979) * 0.25),
      2
    );
    coordinatorMergeMs = 0.14;
    outputRows = matchedRowsPerShard;
    networkShuffleKb = 0;
    optimizationHint = `Zero cross-shard shuffle: both tables share distribution column '${req.leftShardKey}' and query filters on a single tenant, routing 100% locally to 1 shard.`;

    planNodes.push(
      {
        nodeType: "Custom Scan (Hydra Adaptive Router)",
        relation: "Task Count: 1 (shard-03)",
        costMs: roundTo(planningMs + networkShuffleMs + executionMs + coordinatorMergeMs, 2),
        estimatedRows: outputRows,
        location: "shard-03",
      },
      {
        nodeType: "Nested Loop Co-Located Join",
        relation: `${req.leftTable}.${req.joinColumn} = ${req.rightTable}.${req.joinColumn}`,
        costMs: executionMs,
        estimatedRows: outputRows,
        location: "shard-03 (local)",
      },
      {
        nodeType: "Index Scan",
        relation: `idx_${req.leftTable}_${req.leftShardKey}`,
        costMs: roundTo(executionMs * 0.45, 2),
        estimatedRows: matchedRowsPerShard,
        location: "shard-03 (B-Tree)",
      }
    );
  } else if (keysMatch) {
    strategy = "CO_LOCATED_PARALLEL_SHARD";
    isCoLocated = true;
    shardsTouched = req.shardCount;
    meshConnections = req.shardCount;
    planningMs = 0.42;
    networkShuffleMs = roundTo(req.networkRttMs * 1.45, 2);
    executionMs = roundTo(1.65 + Math.log10(Math.max(10, req.rowsPerShard)) * 0.28, 2);
    coordinatorMergeMs = roundTo(0.55 + req.shardCount * 0.12, 2);
    outputRows = matchedRowsPerShard * req.shardCount;
    networkShuffleKb = roundTo((outputRows * 48) / 1024, 2);
    optimizationHint = `Co-located parallel pushdown across ${req.shardCount} shards with zero inter-shard repartitioning. Add WHERE ${req.leftShardKey} = $1 for sub-2ms single-shard routing.`;

    planNodes.push(
      {
        nodeType: "Custom Scan (Hydra Parallel Pushdown)",
        relation: `Tasks Shown: 1 of ${req.shardCount}`,
        costMs: roundTo(planningMs + networkShuffleMs + executionMs + coordinatorMergeMs, 2),
        estimatedRows: outputRows,
        location: `all ${req.shardCount} shards`,
      },
      {
        nodeType: "Hash Join (Co-Located Local)",
        relation: `${req.leftTable}.${req.joinColumn} = ${req.rightTable}.${req.joinColumn}`,
        costMs: executionMs,
        estimatedRows: outputRows,
        location: "worker-local",
      },
      {
        nodeType: "Coordinator Result Gather",
        relation: "Append + Stream Merge",
        costMs: coordinatorMergeMs,
        estimatedRows: outputRows,
        location: "coordinator",
      }
    );
  } else {
    strategy = "SCATTER_GATHER_BROADCAST";
    isCoLocated = false;
    shardsTouched = req.shardCount;
    meshConnections = req.shardCount * (req.shardCount - 1);
    planningMs = 1.45;
    const totalRowsShuffled = matchedRowsPerShard * req.shardCount * 1.5;
    networkShuffleKb = roundTo((totalRowsShuffled * 192) / 1024, 2);
    networkShuffleMs = roundTo(
      req.networkRttMs * req.shardCount * 1.85 + networkShuffleKb / 680,
      2
    );
    executionMs = roundTo(
      4.5 + req.shardCount * 0.65 + Math.log10(Math.max(10, req.rowsPerShard)) * 0.72,
      2
    );
    coordinatorMergeMs = roundTo(2.0 + req.shardCount * 0.32, 2);
    outputRows = matchedRowsPerShard * req.shardCount;
    optimizationHint = `ANTI-PATTERN DETECTED: Mismatched shard keys ('${req.leftShardKey}' vs '${req.rightShardKey}') force ${meshConnections} cross-shard repartition streams! Co-locate ${req.rightTable} on '${req.leftShardKey}' or promote it to a reference table.`;

    planNodes.push(
      {
        nodeType: "Custom Scan (Hydra Scatter-Gather Repartition)",
        relation: `Mesh Streams: ${meshConnections} (${networkShuffleKb.toFixed(1)} KB shuffled)`,
        costMs: roundTo(planningMs + networkShuffleMs + executionMs + coordinatorMergeMs, 2),
        estimatedRows: outputRows,
        location: `all ${req.shardCount} shards -> coordinator`,
      },
      {
        nodeType: "Inter-Shard Broadcast Exchange",
        relation: `Repartition ${req.rightTable} by ${req.joinColumn}`,
        costMs: networkShuffleMs,
        estimatedRows: Math.round(totalRowsShuffled),
        location: "network-mesh",
      },
      {
        nodeType: "Hash Join (Post-Shuffle Spill Risk)",
        relation: `${req.leftTable}.${req.joinColumn} = ${req.rightTable}.${req.joinColumn}`,
        costMs: executionMs,
        estimatedRows: outputRows,
        location: "coordinator/workers",
      },
      {
        nodeType: "Coordinator Final Gather",
        relation: "Sort / Aggregate Merge",
        costMs: coordinatorMergeMs,
        estimatedRows: outputRows,
        location: "coordinator",
      }
    );
  }

  const totalLatencyMs = roundTo(
    planningMs + networkShuffleMs + executionMs + coordinatorMergeMs,
    2
  );
  const speedupVsScatterGather = roundTo(
    scatterGatherBaselineMs / Math.max(0.1, totalLatencyMs),
    2
  );

  const explainAnalyzeLines: string[] = [
    `EXPLAIN (ANALYZE, BUFFERS, VERBOSE) SELECT o.${req.joinColumn}, count(*)`,
    `  FROM ${req.leftTable} o JOIN ${req.rightTable} i ON o.${req.joinColumn} = i.${req.joinColumn}` +
      (req.hasSingleTenantFilter ? ` WHERE o.${req.leftShardKey} = 'tenant-enterprise-001';` : ";"),
    `-- Strategy: ${strategy} | Shards Touched: ${shardsTouched}/${req.shardCount} | Mesh Links: ${meshConnections}`,
    ...planNodes.map(
      (n) =>
        `->  ${n.nodeType} on ${n.relation}  (actual time=${n.costMs.toFixed(2)} ms rows=${n.estimatedRows} loc=${n.location})`
    ),
    `Planning Time: ${planningMs.toFixed(2)} ms`,
    `Network Shuffle: ${networkShuffleMs.toFixed(2)} ms (${networkShuffleKb.toFixed(1)} KB across ${meshConnections} links)`,
    `Execution Time: ${totalLatencyMs.toFixed(2)} ms  [Baseline: Co-Located ${coLocatedBaselineMs.toFixed(2)} ms vs Scatter-Gather ${scatterGatherBaselineMs.toFixed(2)} ms]`,
  ];

  return {
    strategy,
    isCoLocated,
    shardCount: req.shardCount,
    shardsTouched,
    meshConnections,
    planningMs,
    networkShuffleMs,
    executionMs,
    coordinatorMergeMs,
    totalLatencyMs,
    coLocatedBaselineMs,
    scatterGatherBaselineMs,
    speedupVsScatterGather,
    networkShuffleKb,
    outputRows,
    optimizationHint,
    planNodes,
    explainAnalyzeLines,
  };
}
