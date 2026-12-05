export type HashRingAlgorithm = "SHA256" | "FNV1A";

export interface RingVnode {
  token: number;
  shardId: string;
  vnodeIndex: number;
  ringAngleDeg: number;
}

export interface KeyPlacementResult {
  key: string;
  keyHash: number;
  shardId: string;
  matchedVnodeToken: number;
  vnodeIndex: number;
  ringAngleDeg: number;
}

export interface ShardLoadSnapshot {
  shardId: string;
  vnodeCount: number;
  ringOwnershipPct: number;
  keyCount: number;
  loadSharePct: number;
  deadTupleBloatPct: number;
  isHotShard: boolean;
  isSplitTarget: boolean;
}

export interface RebalancePhase {
  step: number;
  code: string;
  title: string;
  durationMs: number;
  sqlCommand: string;
}

export interface RebalanceRequest {
  shardCount: number;
  vnodesPerShard: number;
  hashAlgorithm: HashRingAlgorithm;
  totalLogicalKeys: number;
  hotShardIndex: number;
  hotTenantTrafficPct: number;
  splitAdditionalShards: number;
  hotTenantSaltedBuckets: number;
  avgRowBytes: number;
  walBandwidthMbps: number;
  writeQpsDuringMigration: number;
}

export interface RebalanceResult {
  hashAlgorithm: HashRingAlgorithm;
  initialShardCount: number;
  finalShardCount: number;
  vnodesPerShard: number;
  totalVnodesBefore: number;
  totalVnodesAfter: number;
  hotShardId: string;
  hotShardLoadBeforePct: number;
  hotShardLoadAfterPct: number;
  skewBeforePct: number;
  skewAfterPct: number;
  skewReductionPct: number;
  exactKeysMoved: number;
  keysMovedPct: number;
  migratedWalMb: number;
  walLogicalReplicationLagMs: number;
  cutoverLockMs: number;
  downtimeMs: number;
  shardsBefore: ShardLoadSnapshot[];
  shardsAfter: ShardLoadSnapshot[];
  phases: RebalancePhase[];
  samplePlacements: KeyPlacementResult[];
  giniSkewBefore: number;
  giniSkewAfter: number;
}

export interface MigrationComparisonRequest {
  shardsBefore: number;
  shardsAfter: number;
  vnodesPerShard: number;
  hashAlgorithm: HashRingAlgorithm;
  sampleKeyCount: number;
}

export interface MigrationComparisonResult {
  shardsBefore: number;
  shardsAfter: number;
  vnodesPerShard: number;
  hashAlgorithm: HashRingAlgorithm;
  sampleKeyCount: number;
  moduloMovedKeys: number;
  moduloMovedPct: number;
  consistentRingMovedKeys: number;
  consistentRingMovedPct: number;
  jumpHashMovedKeys: number;
  jumpHashMovedPct: number;
  theoreticalOptimalMovedPct: number;
}

export type WalCommitMode = "off" | "local" | "remote_write" | "on" | "remote_apply";

export interface WalReplicationRequest {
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
}

export interface WalReplicationResult {
  commitMode: WalCommitMode;
  totalNodes: number;
  standbyCount: number;
  quorumSyncStandbys: number;
  simulatedHealthyStandbys: number;
  quorumAchievable: boolean;
  walGenMbps: number;
  linkUtilizationPct: number;
  commitOverheadMs: number;
  walSenderLagMs: number;
  p50WriteLatencyMs: number;
  p99WriteLatencyMs: number;
  rpoSeconds: number;
  rpoLostTransactions: number;
  raftElectionMs: number;
  walReplayRecoveryMs: number;
  rtoMs: number;
  durabilityTier: string;
  postgresConfigSql: string;
}

export interface TwoPhaseCommitRequest {
  participatingShards: number;
  arrivalTps: number;
  localExecMs: number;
  networkRttMs: number;
  walFsyncMs: number;
  hotKeySkewPct: number;
  coordinatorCrashSimulated: boolean;
  maxPreparedTransactions: number;
}

export type TwoPhaseCommitRiskLevel =
  | "SINGLE_SHARD_BYPASS"
  | "LOW_CONTENTION"
  | "ELEVATED_LOCK_WAIT"
  | "CRITICAL_CONTENTION";

export interface TwoPhaseCommitResult {
  participatingShards: number;
  arrivalTps: number;
  preparePhaseMs: number;
  commitPhaseMs: number;
  total2PcLatencyMs: number;
  lockHoldWindowMs: number;
  concurrentInFlightTx: number;
  lockContentionProbabilityPct: number;
  deadlockAbortRatePct: number;
  effectiveCommittedTps: number;
  inDoubtPreparedXactsOnCrash: number;
  preparedSlotUtilizationPct: number;
  riskLevel: TwoPhaseCommitRiskLevel;
  recommendedAction: string;
}

export interface MvccSimulationRequest {
  tableName: string;
  liveTuples: number;
  avgTupleBytes: number;
  updatesPerSec: number;
  deletesPerSec: number;
  pageFillfactor: number;
  autovacuumScaleFactor: number;
  autovacuumVacuumThreshold: number;
  autovacuumVacuumCostLimit: number;
  autovacuumFreezeMaxAge: number;
  currentTableAgeXids: number;
  xidsPerSec: number;
  horizonHours: number;
}

export interface MvccTimePoint {
  hour: number;
  deadTuples: number;
  deadTupleBloatPct: number;
  totalHeapSizeMb: number;
  tableAgeXids: number;
  vacuumTriggered: boolean;
}

export type XidRiskLevel =
  | "SAFE"
  | "ADVISORY"
  | "ANTI_WRAPAROUND_ACTIVE"
  | "WRAPAROUND_EMERGENCY";

export interface MvccSimulationResult {
  tableName: string;
  pageFillfactor: number;
  hotUpdateRatioPct: number;
  autovacuumTriggerTuples: number;
  peakDeadTupleBloatPct: number;
  finalDeadTupleBloatPct: number;
  liveHeapSizeMb: number;
  peakTotalHeapSizeMb: number;
  bloatWasteMb: number;
  ioAmplificationFactor: number;
  vacuumCyclesCompleted: number;
  vacuumLagging: boolean;
  xidWraparoundLimit: number;
  xidEmergencyShutdownThreshold: number;
  autovacuumFreezeMaxAge: number;
  currentTableAgeXids: number;
  projectedAgeAfterHorizon: number;
  xidUtilizationPct: number;
  hoursUntilAntiWraparoundFreeze: number;
  hoursUntilEmergencyShutdown: number;
  xidRiskLevel: XidRiskLevel;
  recommendedAlterTableSql: string;
  trajectory: MvccTimePoint[];
}

export interface SqlPlanRequest {
  shardCount: number;
  leftTable: string;
  rightTable: string;
  leftShardKey: string;
  rightShardKey: string;
  joinColumn: string;
  rowsPerShard: number;
  networkRttMs: number;
  selectivityPct: number;
  hasSingleTenantFilter: boolean;
  rightTableIsReference: boolean;
}

export interface PlanStepNode {
  nodeType: string;
  relation: string;
  costMs: number;
  estimatedRows: number;
  location: string;
}

export type SqlPlanStrategy =
  | "CO_LOCATED_SINGLE_SHARD"
  | "CO_LOCATED_PARALLEL_SHARD"
  | "REFERENCE_TABLE_LOCAL_JOIN"
  | "SCATTER_GATHER_BROADCAST";

export interface SqlPlanResult {
  strategy: SqlPlanStrategy;
  isCoLocated: boolean;
  shardCount: number;
  shardsTouched: number;
  meshConnections: number;
  planningMs: number;
  networkShuffleMs: number;
  executionMs: number;
  coordinatorMergeMs: number;
  totalLatencyMs: number;
  coLocatedBaselineMs: number;
  scatterGatherBaselineMs: number;
  speedupVsScatterGather: number;
  networkShuffleKb: number;
  outputRows: number;
  optimizationHint: string;
  planNodes: PlanStepNode[];
  explainAnalyzeLines: string[];
}

export interface DdlExportRequest {
  schemaName: string;
  distributionColumn: string;
  shardCount: number;
  hotShardIndex: number;
  pageFillfactor: number;
  autovacuumScaleFactor: number;
  autovacuumVacuumCostLimit: number;
  autovacuumFreezeMaxAge: number;
}

export interface DdlExportResult {
  engineVersion: string;
  schemaName: string;
  shardCount: number;
  citusDdl: string;
  pgPartmanDdl: string;
  logicalSplitRunbookSql: string;
  healthCheckSql: string;
}
