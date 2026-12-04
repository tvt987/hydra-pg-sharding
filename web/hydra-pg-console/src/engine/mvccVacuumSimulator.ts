import { roundTo } from "./consistentHashRing";
import type {
  MvccSimulationRequest,
  MvccSimulationResult,
  MvccTimePoint,
  XidRiskLevel,
} from "./types";

export const BLOCK_SIZE_BYTES = 8192;
export const PAGE_HEADER_BYTES = 24;
export const LINE_POINTER_BYTES = 4;
export const TUPLE_HEADER_BYTES = 24;
export const XID_WRAPAROUND_LIMIT = 2_147_483_648; // 2^31
export const XID_EMERGENCY_SHUTDOWN_MARGIN = 3_000_000;
export const XID_EMERGENCY_SHUTDOWN_THRESHOLD =
  XID_WRAPAROUND_LIMIT - XID_EMERGENCY_SHUTDOWN_MARGIN;

export const DEFAULT_MVCC_REQUEST: MvccSimulationRequest = {
  tableName: "orders_shard_03",
  liveTuples: 12_000_000,
  avgTupleBytes: 220,
  updatesPerSec: 3_200,
  deletesPerSec: 450,
  pageFillfactor: 100,
  autovacuumScaleFactor: 0.2,
  autovacuumVacuumThreshold: 50,
  autovacuumVacuumCostLimit: 200,
  autovacuumFreezeMaxAge: 200_000_000,
  currentTableAgeXids: 165_000_000,
  xidsPerSec: 8_500,
  horizonHours: 24,
};

function validateRequest(req: MvccSimulationRequest): void {
  if (!req.tableName.trim()) {
    throw new Error("TableName is required.");
  }
  if (req.liveTuples < 10_000 || req.liveTuples > 500_000_000) {
    throw new RangeError("LiveTuples must be between 10,000 and 500,000,000.");
  }
  if (req.avgTupleBytes < 32 || req.avgTupleBytes > 4096) {
    throw new RangeError("AvgTupleBytes must be between 32 and 4096.");
  }
  if (req.updatesPerSec < 0 || req.deletesPerSec < 0) {
    throw new RangeError("Write rates cannot be negative.");
  }
  if (req.pageFillfactor < 50 || req.pageFillfactor > 100) {
    throw new RangeError("PageFillfactor must be between 50 and 100.");
  }
  if (req.autovacuumScaleFactor < 0.005 || req.autovacuumScaleFactor > 0.5) {
    throw new RangeError("AutovacuumScaleFactor must be between 0.005 and 0.5.");
  }
  if (req.autovacuumVacuumCostLimit < 100 || req.autovacuumVacuumCostLimit > 10_000) {
    throw new RangeError("AutovacuumVacuumCostLimit must be between 100 and 10,000.");
  }
  if (req.autovacuumFreezeMaxAge < 10_000_000 || req.autovacuumFreezeMaxAge > 2_000_000_000) {
    throw new RangeError("AutovacuumFreezeMaxAge must be between 10M and 2B.");
  }
  if (req.currentTableAgeXids < 0 || req.currentTableAgeXids >= XID_WRAPAROUND_LIMIT) {
    throw new RangeError("CurrentTableAgeXids must be between 0 and 2^31 - 1.");
  }
  if (req.xidsPerSec < 1 || req.xidsPerSec > 1_000_000) {
    throw new RangeError("XidsPerSec must be between 1 and 1,000,000.");
  }
  if (req.horizonHours < 1 || req.horizonHours > 72) {
    throw new RangeError("HorizonHours must be between 1 and 72.");
  }
}

function computeBloatPct(liveTuples: number, deadTuples: number): number {
  const total = liveTuples + deadTuples;
  return total <= 0 ? 0 : roundTo((deadTuples / total) * 100, 2);
}

function computeTotalHeapMb(
  liveTuples: number,
  deadTuples: number,
  tuplesPerPage: number
): number {
  const pages = Math.ceil((liveTuples + deadTuples) / tuplesPerPage);
  return roundTo((pages * BLOCK_SIZE_BYTES) / 1_048_576, 2);
}

function classifyXidRisk(
  currentAge: number,
  freezeMaxAge: number,
  hoursUntilShutdown: number
): XidRiskLevel {
  if (currentAge >= 1_800_000_000 || hoursUntilShutdown <= 6.0) {
    return "WRAPAROUND_EMERGENCY";
  }
  if (currentAge >= freezeMaxAge) {
    return "ANTI_WRAPAROUND_ACTIVE";
  }
  if (currentAge >= Math.floor(freezeMaxAge * 0.75)) {
    return "ADVISORY";
  }
  return "SAFE";
}

export function simulateMvccVacuum(
  partial: Partial<MvccSimulationRequest> = {}
): MvccSimulationResult {
  const req: MvccSimulationRequest = { ...DEFAULT_MVCC_REQUEST, ...partial };
  validateRequest(req);

  const rawTupleBytes = TUPLE_HEADER_BYTES + req.avgTupleBytes + LINE_POINTER_BYTES;
  const alignedTupleBytes = Math.ceil(rawTupleBytes / 8) * 8;
  const usablePageBytes = BLOCK_SIZE_BYTES - PAGE_HEADER_BYTES;
  const fillRatio = req.pageFillfactor / 100;
  const reservedHotBytes = usablePageBytes * (1 - fillRatio);

  const hotRatio =
    req.pageFillfactor >= 100
      ? 0.04
      : Math.min(0.92, 0.04 + (reservedHotBytes / (alignedTupleBytes * 2.4)) * 0.62);
  const hotUpdateRatioPct = roundTo(hotRatio * 100, 2);

  const tuplesPerPage = Math.max(1, Math.floor((usablePageBytes * fillRatio) / alignedTupleBytes));
  const livePages = Math.ceil(req.liveTuples / tuplesPerPage);
  const liveHeapSizeMb = roundTo((livePages * BLOCK_SIZE_BYTES) / 1_048_576, 2);

  const triggerTuples = Math.round(
    req.autovacuumVacuumThreshold + req.liveTuples * req.autovacuumScaleFactor
  );

  const deadTuplesPerSec = req.updatesPerSec * (1 - hotRatio * 0.72) + req.deletesPerSec;
  const vacuumReclaimPerSec = (req.autovacuumVacuumCostLimit / 200) * 2_400;

  const steps = req.horizonHours * 2;
  const stepSeconds = 1800;
  const trajectory: MvccTimePoint[] = [];

  let deadTuples = Math.round(req.liveTuples * 0.03);
  let currentAgeXids = req.currentTableAgeXids;
  let peakDeadTupleBloatPct = computeBloatPct(req.liveTuples, deadTuples);
  let peakTotalHeapSizeMb = computeTotalHeapMb(req.liveTuples, deadTuples, tuplesPerPage);
  let vacuumCyclesCompleted = 0;
  let vacuumLagging = false;

  trajectory.push({
    hour: 0,
    deadTuples,
    deadTupleBloatPct: peakDeadTupleBloatPct,
    totalHeapSizeMb: peakTotalHeapSizeMb,
    tableAgeXids: currentAgeXids,
    vacuumTriggered: false,
  });

  for (let step = 1; step <= steps; step++) {
    const hour = step * 0.5;
    const generated = Math.round(deadTuplesPerSec * stepSeconds);
    deadTuples += generated;
    currentAgeXids = Math.min(
      XID_WRAPAROUND_LIMIT,
      currentAgeXids + Math.round(req.xidsPerSec * stepSeconds)
    );

    const antiWraparoundForce = currentAgeXids >= req.autovacuumFreezeMaxAge;
    const triggered = deadTuples >= triggerTuples || antiWraparoundForce;

    if (triggered) {
      vacuumCyclesCompleted++;
      const maxReclaim = Math.round(vacuumReclaimPerSec * stepSeconds);
      if (maxReclaim < generated) {
        vacuumLagging = true;
      }

      const reclaimed = Math.min(deadTuples, maxReclaim);
      deadTuples = Math.max(0, deadTuples - reclaimed);

      if (antiWraparoundForce && !vacuumLagging) {
        currentAgeXids = Math.min(currentAgeXids, 50_000_000);
      }
    }

    const bloatPct = computeBloatPct(req.liveTuples, deadTuples);
    const heapMb = computeTotalHeapMb(req.liveTuples, deadTuples, tuplesPerPage);
    if (bloatPct > peakDeadTupleBloatPct) peakDeadTupleBloatPct = bloatPct;
    if (heapMb > peakTotalHeapSizeMb) peakTotalHeapSizeMb = heapMb;

    trajectory.push({
      hour,
      deadTuples,
      deadTupleBloatPct: bloatPct,
      totalHeapSizeMb: heapMb,
      tableAgeXids: currentAgeXids,
      vacuumTriggered: triggered,
    });
  }

  const finalDeadTupleBloatPct = trajectory[trajectory.length - 1].deadTupleBloatPct;
  const bloatWasteMb = roundTo(Math.max(0, peakTotalHeapSizeMb - liveHeapSizeMb), 2);
  const ioAmplificationFactor = roundTo(
    1.0 + (peakDeadTupleBloatPct / 100) * 2.6 + (1 - hotRatio) * 0.75,
    2
  );

  const projectedAgeAfterHorizon = Math.min(
    XID_WRAPAROUND_LIMIT,
    req.currentTableAgeXids + Math.round(req.xidsPerSec * req.horizonHours * 3600)
  );
  const xidUtilizationPct = roundTo((req.currentTableAgeXids / XID_WRAPAROUND_LIMIT) * 100, 2);

  const xidsPerHour = Math.max(1, req.xidsPerSec * 3600);
  const hoursUntilAntiWraparoundFreeze =
    req.currentTableAgeXids >= req.autovacuumFreezeMaxAge
      ? 0
      : roundTo((req.autovacuumFreezeMaxAge - req.currentTableAgeXids) / xidsPerHour, 2);
  const hoursUntilEmergencyShutdown =
    req.currentTableAgeXids >= XID_EMERGENCY_SHUTDOWN_THRESHOLD
      ? 0
      : roundTo((XID_EMERGENCY_SHUTDOWN_THRESHOLD - req.currentTableAgeXids) / xidsPerHour, 2);

  const xidRiskLevel = classifyXidRisk(
    req.currentTableAgeXids,
    req.autovacuumFreezeMaxAge,
    hoursUntilEmergencyShutdown
  );

  const recFillfactor = req.updatesPerSec >= 1000 ? 80 : 90;
  const recScaleFactor = req.liveTuples >= 1_000_000 ? 0.02 : 0.05;
  const recCostLimit = req.updatesPerSec >= 2000 ? 2000 : 800;

  const recommendedAlterTableSql =
    `ALTER TABLE ${req.tableName} SET (\n` +
    `  fillfactor = ${recFillfactor},\n` +
    `  autovacuum_vacuum_scale_factor = ${recScaleFactor.toFixed(2)},\n` +
    `  autovacuum_vacuum_threshold = 500,\n` +
    `  autovacuum_vacuum_cost_limit = ${recCostLimit},\n` +
    `  autovacuum_freeze_max_age = ${req.autovacuumFreezeMaxAge}\n` +
    `);\n` +
    (xidRiskLevel === "ANTI_WRAPAROUND_ACTIVE" || xidRiskLevel === "WRAPAROUND_EMERGENCY"
      ? `VACUUM (FREEZE, VERBOSE, ANALYZE) ${req.tableName};`
      : `VACUUM (ANALYZE) ${req.tableName};`);

  return {
    tableName: req.tableName,
    pageFillfactor: req.pageFillfactor,
    hotUpdateRatioPct,
    autovacuumTriggerTuples: triggerTuples,
    peakDeadTupleBloatPct,
    finalDeadTupleBloatPct,
    liveHeapSizeMb,
    peakTotalHeapSizeMb,
    bloatWasteMb,
    ioAmplificationFactor,
    vacuumCyclesCompleted,
    vacuumLagging,
    xidWraparoundLimit: XID_WRAPAROUND_LIMIT,
    xidEmergencyShutdownThreshold: XID_EMERGENCY_SHUTDOWN_THRESHOLD,
    autovacuumFreezeMaxAge: req.autovacuumFreezeMaxAge,
    currentTableAgeXids: req.currentTableAgeXids,
    projectedAgeAfterHorizon,
    xidUtilizationPct,
    hoursUntilAntiWraparoundFreeze,
    hoursUntilEmergencyShutdown,
    xidRiskLevel,
    recommendedAlterTableSql,
    trajectory,
  };
}
