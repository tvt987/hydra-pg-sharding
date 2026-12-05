namespace HydraPg.Core;

public static class TwoPhaseCommitEngine
{
    public static TwoPhaseCommitResult Simulate(TwoPhaseCommitRequest request)
    {
        ValidateRequest(request);

        int k = request.ParticipatingShards;
        double preparePhaseMs;
        double commitPhaseMs;
        double lockHoldWindowMs;

        if (k == 1)
        {
            preparePhaseMs = 0.0;
            commitPhaseMs = Math.Round(request.LocalExecMs + request.WalFsyncMs, 2, MidpointRounding.AwayFromZero);
            lockHoldWindowMs = commitPhaseMs;
        }
        else
        {
            double log2K = Math.Log2(k);
            preparePhaseMs = Math.Round(
                (request.NetworkRttMs + request.LocalExecMs + request.WalFsyncMs) * (1.0 + 0.14 * log2K) + request.WalFsyncMs,
                2,
                MidpointRounding.AwayFromZero);
            commitPhaseMs = Math.Round(
                (request.NetworkRttMs + request.WalFsyncMs) * (1.0 + 0.08 * log2K),
                2,
                MidpointRounding.AwayFromZero);
            lockHoldWindowMs = Math.Round(preparePhaseMs + commitPhaseMs * 0.85, 2, MidpointRounding.AwayFromZero);
        }

        double total2PcLatencyMs = Math.Round(preparePhaseMs + commitPhaseMs, 2, MidpointRounding.AwayFromZero);
        double concurrentInFlight = Math.Round((request.ArrivalTps * lockHoldWindowMs) / 1000.0, 2, MidpointRounding.AwayFromZero);
        double effectiveLockPool = Math.Max(12.0, 640.0 * (1.0 - (request.HotKeySkewPct / 100.0) * 0.86));
        double rho = (concurrentInFlight * k) / effectiveLockPool;

        double lockContentionPct = Math.Round(Math.Min(98.5, (1.0 - Math.Exp(-rho * 0.55)) * 100.0), 2, MidpointRounding.AwayFromZero);
        double deadlockAbortPct = k <= 1
            ? 0.0
            : Math.Round(Math.Min(45.0, Math.Pow(lockContentionPct / 100.0, 2.0) * (k - 1) * 8.5), 2, MidpointRounding.AwayFromZero);
        int effectiveCommittedTps = (int)Math.Round(request.ArrivalTps * (1.0 - deadlockAbortPct / 100.0), MidpointRounding.AwayFromZero);

        int inDoubtPrepared = request.CoordinatorCrashSimulated && k >= 2
            ? Math.Min(request.MaxPreparedTransactions, Math.Max(1, (int)Math.Round((request.ArrivalTps * preparePhaseMs) / 1000.0, MidpointRounding.AwayFromZero)))
            : 0;

        double slotUtilPct = k <= 1
            ? 0.0
            : Math.Round(Math.Min(100.0, (concurrentInFlight / request.MaxPreparedTransactions) * 100.0), 2, MidpointRounding.AwayFromZero);

        string riskLevel = k == 1
            ? "SINGLE_SHARD_BYPASS"
            : (request.CoordinatorCrashSimulated || lockContentionPct >= 55.0 || deadlockAbortPct >= 10.0)
                ? "CRITICAL_CONTENTION"
                : lockContentionPct >= 20.0
                    ? "ELEVATED_LOCK_WAIT"
                    : "LOW_CONTENTION";

        string recommendation = k == 1
            ? "Single-shard co-located transaction bypasses PREPARE TRANSACTION completely (zero 2PC lock penalty)."
            : request.CoordinatorCrashSimulated
                ? $"Coordinator crash leaves {inDoubtPrepared} in-doubt pg_prepared_xacts holding exclusive row locks until Raft recovery runs COMMIT/ROLLBACK PREPARED."
                : riskLevel == "CRITICAL_CONTENTION"
                    ? $"Severe 2PC lock amplification across {k} shards ({lockContentionPct:F1}% contention). Co-locate tenant keys onto 1 shard or convert to transactional outbox / saga."
                    : $"2PC across {k} shards holds tuple locks for {lockHoldWindowMs:F1} ms ({slotUtilPct:F1}% max_prepared_transactions utilization).";

        return new TwoPhaseCommitResult(
            ParticipatingShards: k,
            ArrivalTps: request.ArrivalTps,
            PreparePhaseMs: preparePhaseMs,
            CommitPhaseMs: commitPhaseMs,
            Total2PcLatencyMs: total2PcLatencyMs,
            LockHoldWindowMs: lockHoldWindowMs,
            ConcurrentInFlightTx: concurrentInFlight,
            LockContentionProbabilityPct: lockContentionPct,
            DeadlockAbortRatePct: deadlockAbortPct,
            EffectiveCommittedTps: effectiveCommittedTps,
            InDoubtPreparedXactsOnCrash: inDoubtPrepared,
            PreparedSlotUtilizationPct: slotUtilPct,
            RiskLevel: riskLevel,
            RecommendedAction: recommendation);
    }

    private static void ValidateRequest(TwoPhaseCommitRequest request)
    {
        if (request.ParticipatingShards is < 1 or > ConsistentHashRing.MaxShards)
        {
            throw new ArgumentOutOfRangeException(nameof(request.ParticipatingShards), "ParticipatingShards must be between 1 and 16.");
        }
        if (request.ArrivalTps is < 50 or > 20_000)
        {
            throw new ArgumentOutOfRangeException(nameof(request.ArrivalTps), "ArrivalTps must be between 50 and 20,000.");
        }
        if (request.LocalExecMs is < 0.2 or > 50.0)
        {
            throw new ArgumentOutOfRangeException(nameof(request.LocalExecMs), "LocalExecMs must be between 0.2 and 50.0.");
        }
        if (request.NetworkRttMs is < 0.2 or > 40.0)
        {
            throw new ArgumentOutOfRangeException(nameof(request.NetworkRttMs), "NetworkRttMs must be between 0.2 and 40.0.");
        }
        if (request.WalFsyncMs is < 0.1 or > 15.0)
        {
            throw new ArgumentOutOfRangeException(nameof(request.WalFsyncMs), "WalFsyncMs must be between 0.1 and 15.0.");
        }
        if (request.HotKeySkewPct is < 0.0 or > 95.0)
        {
            throw new ArgumentOutOfRangeException(nameof(request.HotKeySkewPct), "HotKeySkewPct must be between 0 and 95.");
        }
        if (request.MaxPreparedTransactions is < 16 or > 4096)
        {
            throw new ArgumentOutOfRangeException(nameof(request.MaxPreparedTransactions), "MaxPreparedTransactions must be between 16 and 4096.");
        }
    }
}
