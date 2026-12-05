import { MAX_SHARDS, roundTo } from "./consistentHashRing";
import type {
  TwoPhaseCommitRequest,
  TwoPhaseCommitResult,
  TwoPhaseCommitRiskLevel,
} from "./types";

export const DEFAULT_TWO_PHASE_COMMIT_REQUEST: TwoPhaseCommitRequest = {
  participatingShards: 4,
  arrivalTps: 1_800,
  localExecMs: 1.6,
  networkRttMs: 1.4,
  walFsyncMs: 0.65,
  hotKeySkewPct: 25.0,
  coordinatorCrashSimulated: false,
  maxPreparedTransactions: 256,
};

function validateRequest(req: TwoPhaseCommitRequest): void {
  if (req.participatingShards < 1 || req.participatingShards > MAX_SHARDS) {
    throw new RangeError("ParticipatingShards must be between 1 and 16.");
  }
  if (req.arrivalTps < 50 || req.arrivalTps > 20_000) {
    throw new RangeError("ArrivalTps must be between 50 and 20,000.");
  }
  if (req.localExecMs < 0.2 || req.localExecMs > 50.0) {
    throw new RangeError("LocalExecMs must be between 0.2 and 50.0.");
  }
  if (req.networkRttMs < 0.2 || req.networkRttMs > 40.0) {
    throw new RangeError("NetworkRttMs must be between 0.2 and 40.0.");
  }
  if (req.walFsyncMs < 0.1 || req.walFsyncMs > 15.0) {
    throw new RangeError("WalFsyncMs must be between 0.1 and 15.0.");
  }
  if (req.hotKeySkewPct < 0 || req.hotKeySkewPct > 95) {
    throw new RangeError("HotKeySkewPct must be between 0 and 95.");
  }
  if (req.maxPreparedTransactions < 16 || req.maxPreparedTransactions > 4096) {
    throw new RangeError("MaxPreparedTransactions must be between 16 and 4096.");
  }
}

export function simulateTwoPhaseCommit(
  partial: Partial<TwoPhaseCommitRequest> = {}
): TwoPhaseCommitResult {
  const req: TwoPhaseCommitRequest = { ...DEFAULT_TWO_PHASE_COMMIT_REQUEST, ...partial };
  validateRequest(req);

  const k = req.participatingShards;
  let preparePhaseMs: number;
  let commitPhaseMs: number;
  let lockHoldWindowMs: number;

  if (k === 1) {
    preparePhaseMs = 0.0;
    commitPhaseMs = roundTo(req.localExecMs + req.walFsyncMs, 2);
    lockHoldWindowMs = commitPhaseMs;
  } else {
    const log2K = Math.log2(k);
    preparePhaseMs = roundTo(
      (req.networkRttMs + req.localExecMs + req.walFsyncMs) * (1.0 + 0.14 * log2K) +
        req.walFsyncMs,
      2
    );
    commitPhaseMs = roundTo((req.networkRttMs + req.walFsyncMs) * (1.0 + 0.08 * log2K), 2);
    lockHoldWindowMs = roundTo(preparePhaseMs + commitPhaseMs * 0.85, 2);
  }

  const total2PcLatencyMs = roundTo(preparePhaseMs + commitPhaseMs, 2);
  const concurrentInFlightTx = roundTo((req.arrivalTps * lockHoldWindowMs) / 1000.0, 2);
  const effectiveLockPool = Math.max(12.0, 640.0 * (1.0 - (req.hotKeySkewPct / 100.0) * 0.86));
  const rho = (concurrentInFlightTx * k) / effectiveLockPool;

  const lockContentionProbabilityPct = roundTo(
    Math.min(98.5, (1.0 - Math.exp(-rho * 0.55)) * 100.0),
    2
  );
  const deadlockAbortRatePct =
    k <= 1
      ? 0.0
      : roundTo(
          Math.min(45.0, Math.pow(lockContentionProbabilityPct / 100.0, 2.0) * (k - 1) * 8.5),
          2
        );
  const effectiveCommittedTps = Math.round(req.arrivalTps * (1.0 - deadlockAbortRatePct / 100.0));

  const inDoubtPreparedXactsOnCrash =
    req.coordinatorCrashSimulated && k >= 2
      ? Math.min(
          req.maxPreparedTransactions,
          Math.max(1, Math.round((req.arrivalTps * preparePhaseMs) / 1000.0))
        )
      : 0;

  const preparedSlotUtilizationPct =
    k <= 1 ? 0.0 : roundTo(Math.min(100.0, (concurrentInFlightTx / req.maxPreparedTransactions) * 100.0), 2);

  const riskLevel: TwoPhaseCommitRiskLevel =
    k === 1
      ? "SINGLE_SHARD_BYPASS"
      : req.coordinatorCrashSimulated ||
          lockContentionProbabilityPct >= 55.0 ||
          deadlockAbortRatePct >= 10.0
        ? "CRITICAL_CONTENTION"
        : lockContentionProbabilityPct >= 20.0
          ? "ELEVATED_LOCK_WAIT"
          : "LOW_CONTENTION";

  const recommendedAction =
    k === 1
      ? "Single-shard co-located transaction bypasses PREPARE TRANSACTION completely (zero 2PC lock penalty)."
      : req.coordinatorCrashSimulated
        ? `Coordinator crash leaves ${inDoubtPreparedXactsOnCrash} in-doubt pg_prepared_xacts holding exclusive row locks until Raft recovery runs COMMIT/ROLLBACK PREPARED.`
        : riskLevel === "CRITICAL_CONTENTION"
          ? `Severe 2PC lock amplification across ${k} shards (${lockContentionProbabilityPct.toFixed(1)}% contention). Co-locate tenant keys onto 1 shard or convert to transactional outbox / saga.`
          : `2PC across ${k} shards holds tuple locks for ${lockHoldWindowMs.toFixed(1)} ms (${preparedSlotUtilizationPct.toFixed(1)}% max_prepared_transactions utilization).`;

  return {
    participatingShards: k,
    arrivalTps: req.arrivalTps,
    preparePhaseMs,
    commitPhaseMs,
    total2PcLatencyMs,
    lockHoldWindowMs,
    concurrentInFlightTx,
    lockContentionProbabilityPct,
    deadlockAbortRatePct,
    effectiveCommittedTps,
    inDoubtPreparedXactsOnCrash,
    preparedSlotUtilizationPct,
    riskLevel,
    recommendedAction,
  };
}
