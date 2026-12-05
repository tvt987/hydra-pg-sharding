namespace HydraPg.Core;

public enum HashRingAlgorithm
{
    Sha256 = 0,
    Fnv1a = 1
}

public sealed record RingVnode(
    uint Token,
    string ShardId,
    int VnodeIndex,
    double RingAngleDeg);

public sealed record KeyPlacementResult(
    string Key,
    uint KeyHash,
    string ShardId,
    uint MatchedVnodeToken,
    int VnodeIndex,
    double RingAngleDeg);

public sealed record ShardLoadSnapshot(
    string ShardId,
    int VnodeCount,
    double RingOwnershipPct,
    long KeyCount,
    double LoadSharePct,
    double DeadTupleBloatPct,
    bool IsHotShard,
    bool IsSplitTarget);

public sealed record RebalancePhase(
    int Step,
    string Code,
    string Title,
    double DurationMs,
    string SqlCommand);

public sealed record RebalanceRequest(
    int ShardCount = 6,
    int VnodesPerShard = 128,
    string HashAlgorithm = "SHA256",
    int TotalLogicalKeys = 100_000,
    int HotShardIndex = 3,
    double HotTenantTrafficPct = 82.0,
    int SplitAdditionalShards = 2,
    int HotTenantSaltedBuckets = 1024,
    int AvgRowBytes = 512,
    double WalBandwidthMbps = 125.0,
    int WriteQpsDuringMigration = 4_500);

public sealed record RebalanceResult(
    string HashAlgorithm,
    int InitialShardCount,
    int FinalShardCount,
    int VnodesPerShard,
    int TotalVnodesBefore,
    int TotalVnodesAfter,
    string HotShardId,
    double HotShardLoadBeforePct,
    double HotShardLoadAfterPct,
    double SkewBeforePct,
    double SkewAfterPct,
    double SkewReductionPct,
    long ExactKeysMoved,
    double KeysMovedPct,
    double MigratedWalMb,
    double WalLogicalReplicationLagMs,
    double CutoverLockMs,
    int DowntimeMs,
    IReadOnlyList<ShardLoadSnapshot> ShardsBefore,
    IReadOnlyList<ShardLoadSnapshot> ShardsAfter,
    IReadOnlyList<RebalancePhase> Phases,
    IReadOnlyList<KeyPlacementResult> SamplePlacements,
    double GiniSkewBefore = 0.0,
    double GiniSkewAfter = 0.0);

public sealed record MigrationComparisonRequest(
    int ShardsBefore = 6,
    int ShardsAfter = 8,
    int VnodesPerShard = 128,
    string HashAlgorithm = "SHA256",
    int SampleKeyCount = 2048);

public sealed record MigrationComparisonResult(
    int ShardsBefore,
    int ShardsAfter,
    int VnodesPerShard,
    string HashAlgorithm,
    int SampleKeyCount,
    int ModuloMovedKeys,
    double ModuloMovedPct,
    int ConsistentRingMovedKeys,
    double ConsistentRingMovedPct,
    int JumpHashMovedKeys,
    double JumpHashMovedPct,
    double TheoreticalOptimalMovedPct);

public sealed record WalReplicationRequest(
    string CommitMode = "on",
    int StandbyCount = 2,
    int QuorumSyncStandbys = 1,
    double InterAzRttMs = 1.8,
    double WalFsyncMs = 0.65,
    int WriteQps = 6_500,
    int AvgWalRecordBytes = 384,
    double WalBandwidthMbps = 125.0,
    int FailoverDetectMs = 1_500,
    int SimulatedHealthyStandbys = 2);

public sealed record WalReplicationResult(
    string CommitMode,
    int TotalNodes,
    int StandbyCount,
    int QuorumSyncStandbys,
    int SimulatedHealthyStandbys,
    bool QuorumAchievable,
    double WalGenMbps,
    double LinkUtilizationPct,
    double CommitOverheadMs,
    double WalSenderLagMs,
    double P50WriteLatencyMs,
    double P99WriteLatencyMs,
    double RpoSeconds,
    long RpoLostTransactions,
    double RaftElectionMs,
    double WalReplayRecoveryMs,
    double RtoMs,
    string DurabilityTier,
    string PostgresConfigSql);

public sealed record TwoPhaseCommitRequest(
    int ParticipatingShards = 4,
    int ArrivalTps = 1_800,
    double LocalExecMs = 1.6,
    double NetworkRttMs = 1.4,
    double WalFsyncMs = 0.65,
    double HotKeySkewPct = 25.0,
    bool CoordinatorCrashSimulated = false,
    int MaxPreparedTransactions = 256);

public sealed record TwoPhaseCommitResult(
    int ParticipatingShards,
    int ArrivalTps,
    double PreparePhaseMs,
    double CommitPhaseMs,
    double Total2PcLatencyMs,
    double LockHoldWindowMs,
    double ConcurrentInFlightTx,
    double LockContentionProbabilityPct,
    double DeadlockAbortRatePct,
    int EffectiveCommittedTps,
    int InDoubtPreparedXactsOnCrash,
    double PreparedSlotUtilizationPct,
    string RiskLevel,
    string RecommendedAction);

public sealed record MvccSimulationRequest(
    string TableName = "orders_shard_03",
    long LiveTuples = 12_000_000,
    int AvgTupleBytes = 220,
    double UpdatesPerSec = 3_200,
    double DeletesPerSec = 450,
    int PageFillfactor = 100,
    double AutovacuumScaleFactor = 0.20,
    int AutovacuumVacuumThreshold = 50,
    int AutovacuumVacuumCostLimit = 200,
    long AutovacuumFreezeMaxAge = 200_000_000,
    long CurrentTableAgeXids = 165_000_000,
    double XidsPerSec = 8_500,
    int HorizonHours = 24);

public sealed record MvccTimePoint(
    double Hour,
    long DeadTuples,
    double DeadTupleBloatPct,
    double TotalHeapSizeMb,
    long TableAgeXids,
    bool VacuumTriggered);

public sealed record MvccSimulationResult(
    string TableName,
    int PageFillfactor,
    double HotUpdateRatioPct,
    long AutovacuumTriggerTuples,
    double PeakDeadTupleBloatPct,
    double FinalDeadTupleBloatPct,
    double LiveHeapSizeMb,
    double PeakTotalHeapSizeMb,
    double BloatWasteMb,
    double IoAmplificationFactor,
    int VacuumCyclesCompleted,
    bool VacuumLagging,
    long XidWraparoundLimit,
    long XidEmergencyShutdownThreshold,
    long AutovacuumFreezeMaxAge,
    long CurrentTableAgeXids,
    long ProjectedAgeAfterHorizon,
    double XidUtilizationPct,
    double HoursUntilAntiWraparoundFreeze,
    double HoursUntilEmergencyShutdown,
    string XidRiskLevel,
    string RecommendedAlterTableSql,
    IReadOnlyList<MvccTimePoint> Trajectory);

public sealed record SqlPlanRequest(
    int ShardCount = 8,
    string LeftTable = "orders",
    string RightTable = "order_items",
    string LeftShardKey = "tenant_id",
    string RightShardKey = "tenant_id",
    string JoinColumn = "order_id",
    int RowsPerShard = 250_000,
    double NetworkRttMs = 1.2,
    double SelectivityPct = 0.8,
    bool HasSingleTenantFilter = true,
    bool RightTableIsReference = false);

public sealed record PlanStepNode(
    string NodeType,
    string Relation,
    double CostMs,
    long EstimatedRows,
    string Location);

public sealed record SqlPlanResult(
    string Strategy,
    bool IsCoLocated,
    int ShardCount,
    int ShardsTouched,
    int MeshConnections,
    double PlanningMs,
    double NetworkShuffleMs,
    double ExecutionMs,
    double CoordinatorMergeMs,
    double TotalLatencyMs,
    double CoLocatedBaselineMs,
    double ScatterGatherBaselineMs,
    double SpeedupVsScatterGather,
    double NetworkShuffleKb,
    long OutputRows,
    string OptimizationHint,
    IReadOnlyList<PlanStepNode> PlanNodes,
    IReadOnlyList<string> ExplainAnalyzeLines);

public sealed record DdlExportRequest(
    string SchemaName = "hydra_core",
    string DistributionColumn = "tenant_id",
    int ShardCount = 8,
    int HotShardIndex = 3,
    int PageFillfactor = 80,
    double AutovacuumScaleFactor = 0.02,
    int AutovacuumVacuumCostLimit = 2000,
    long AutovacuumFreezeMaxAge = 200_000_000);

public sealed record DdlExportResult(
    string EngineVersion,
    string SchemaName,
    int ShardCount,
    string CitusDdl,
    string PgPartmanDdl,
    string LogicalSplitRunbookSql,
    string HealthCheckSql);

public sealed record HealthResponse(
    string Service,
    string Version,
    string Status,
    int DefaultVnodesPerShard,
    string DeterministicSelfCheckHash,
    DateTimeOffset TimestampUtc);
