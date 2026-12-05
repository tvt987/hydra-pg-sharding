using System.Globalization;
using System.Text;
using System.Text.Json;
using HydraPg.Core;
using Xunit;

namespace HydraPg.Tests;

public sealed class GoldenVectorsParityTests
{
    private static JsonDocument LoadGoldenDocument()
    {
        DirectoryInfo? dir = new(AppContext.BaseDirectory);
        while (dir is not null)
        {
            string candidate = Path.Combine(dir.FullName, "tests", "golden_vectors.json");
            if (File.Exists(candidate))
            {
                return JsonDocument.Parse(File.ReadAllText(candidate, Encoding.UTF8));
            }
            dir = dir.Parent;
        }
        throw new FileNotFoundException("Could not locate shared tests/golden_vectors.json from test output directory.");
    }

    [Fact]
    public void GoldenVectorsFile_HasExpectedSchemaVersion()
    {
        using JsonDocument doc = LoadGoldenDocument();
        Assert.Equal("wave11-hydra-pg-v1", doc.RootElement.GetProperty("schemaVersion").GetString());
    }

    [Fact]
    public void HashAndRingPlacement_MatchesTypeScriptBitForBit()
    {
        using JsonDocument doc = LoadGoldenDocument();
        var ring6Sha = new ConsistentHashRing(ConsistentHashRing.BuildShardIds(6), 128, HashRingAlgorithm.Sha256);
        var ring8Sha = new ConsistentHashRing(ConsistentHashRing.BuildShardIds(8), 128, HashRingAlgorithm.Sha256);
        var ring8Fnv = new ConsistentHashRing(ConsistentHashRing.BuildShardIds(8), 128, HashRingAlgorithm.Fnv1a);

        foreach (JsonElement vec in doc.RootElement.GetProperty("hashAndRingPlacement").EnumerateArray())
        {
            string key = vec.GetProperty("key").GetString()!;
            byte[] utf8 = Encoding.UTF8.GetBytes(key);

            Assert.Equal(vec.GetProperty("sha256Uint32").GetUInt32(), ConsistentHashRing.ComputeSha256Uint32(utf8));
            ulong sha64 = ConsistentHashRing.ComputeSha256Uint64(key);
            Assert.Equal(vec.GetProperty("sha256Uint64Hex").GetString(), sha64.ToString("x16", CultureInfo.InvariantCulture));
            Assert.Equal(vec.GetProperty("fnv1a32").GetUInt32(), ConsistentHashRing.ComputeFnv1a32(utf8));

            Assert.Equal(vec.GetProperty("jump6").GetInt32(), ConsistentHashRing.ComputeJumpConsistentHash(sha64, 6));
            Assert.Equal(vec.GetProperty("jump8").GetInt32(), ConsistentHashRing.ComputeJumpConsistentHash(sha64, 8));
            Assert.Equal(vec.GetProperty("jump9").GetInt32(), ConsistentHashRing.ComputeJumpConsistentHash(sha64, 9));

            JsonElement r6 = vec.GetProperty("ring6Sha");
            KeyPlacementResult p6 = ring6Sha.ResolveKey(key);
            Assert.Equal(r6.GetProperty("shardId").GetString(), p6.ShardId);
            Assert.Equal(r6.GetProperty("matchedVnodeToken").GetUInt32(), p6.MatchedVnodeToken);
            Assert.Equal(r6.GetProperty("vnodeIndex").GetInt32(), p6.VnodeIndex);

            JsonElement r8 = vec.GetProperty("ring8Sha");
            KeyPlacementResult p8 = ring8Sha.ResolveKey(key);
            Assert.Equal(r8.GetProperty("shardId").GetString(), p8.ShardId);
            Assert.Equal(r8.GetProperty("matchedVnodeToken").GetUInt32(), p8.MatchedVnodeToken);

            JsonElement r8f = vec.GetProperty("ring8Fnv");
            KeyPlacementResult p8f = ring8Fnv.ResolveKey(key);
            Assert.Equal(r8f.GetProperty("shardId").GetString(), p8f.ShardId);
            Assert.Equal(r8f.GetProperty("matchedVnodeToken").GetUInt32(), p8f.MatchedVnodeToken);
        }
    }

    [Fact]
    public void GiniAndHooverSkew_MatchesTypeScriptVectorsExactly()
    {
        using JsonDocument doc = LoadGoldenDocument();
        foreach (JsonElement vec in doc.RootElement.GetProperty("giniAndHooverSkew").EnumerateArray())
        {
            List<double> loads = vec.GetProperty("loads").EnumerateArray().Select(e => e.GetDouble()).ToList();
            Assert.Equal(vec.GetProperty("hooverSkewPct").GetDouble(), ConsistentHashRing.ComputeHooverSkewPct(loads), 2);
            Assert.Equal(vec.GetProperty("giniCoefficient").GetDouble(), ConsistentHashRing.ComputeGiniSkewCoefficient(loads), 4);
        }
    }

    [Fact]
    public void MigrationComparison_MatchesTypeScriptModuloRingAndJumpCountsExactly()
    {
        using JsonDocument doc = LoadGoldenDocument();
        foreach (JsonElement item in doc.RootElement.GetProperty("migrationComparison").EnumerateArray())
        {
            JsonElement reqEl = item.GetProperty("request");
            JsonElement expEl = item.GetProperty("expected");

            var req = new MigrationComparisonRequest(
                ShardsBefore: reqEl.GetProperty("shardsBefore").GetInt32(),
                ShardsAfter: reqEl.GetProperty("shardsAfter").GetInt32(),
                VnodesPerShard: reqEl.GetProperty("vnodesPerShard").GetInt32(),
                HashAlgorithm: reqEl.GetProperty("hashAlgorithm").GetString()!,
                SampleKeyCount: reqEl.GetProperty("sampleKeyCount").GetInt32());

            MigrationComparisonResult actual = ConsistentHashRing.CompareMigrationRatios(req);
            Assert.Equal(expEl.GetProperty("moduloMovedKeys").GetInt32(), actual.ModuloMovedKeys);
            Assert.Equal(expEl.GetProperty("moduloMovedPct").GetDouble(), actual.ModuloMovedPct, 2);
            Assert.Equal(expEl.GetProperty("consistentRingMovedKeys").GetInt32(), actual.ConsistentRingMovedKeys);
            Assert.Equal(expEl.GetProperty("consistentRingMovedPct").GetDouble(), actual.ConsistentRingMovedPct, 2);
            Assert.Equal(expEl.GetProperty("jumpHashMovedKeys").GetInt32(), actual.JumpHashMovedKeys);
            Assert.Equal(expEl.GetProperty("jumpHashMovedPct").GetDouble(), actual.JumpHashMovedPct, 2);
            Assert.Equal(expEl.GetProperty("theoreticalOptimalMovedPct").GetDouble(), actual.TheoreticalOptimalMovedPct, 2);
        }
    }

    [Fact]
    public void HotTenantRebalance_MatchesTypeScriptGoldenVectors()
    {
        using JsonDocument doc = LoadGoldenDocument();
        JsonElement defExp = doc.RootElement.GetProperty("rebalance").GetProperty("defaultSha256");
        RebalanceResult defAct = HotTenantRebalancer.SimulateRebalance(new RebalanceRequest());

        Assert.Equal(defExp.GetProperty("initialShardCount").GetInt32(), defAct.InitialShardCount);
        Assert.Equal(defExp.GetProperty("finalShardCount").GetInt32(), defAct.FinalShardCount);
        Assert.Equal(defExp.GetProperty("totalVnodesAfter").GetInt32(), defAct.TotalVnodesAfter);
        Assert.Equal(defExp.GetProperty("skewBeforePct").GetDouble(), defAct.SkewBeforePct, 2);
        Assert.Equal(defExp.GetProperty("skewAfterPct").GetDouble(), defAct.SkewAfterPct, 2);
        Assert.Equal(defExp.GetProperty("giniSkewBefore").GetDouble(), defAct.GiniSkewBefore, 4);
        Assert.Equal(defExp.GetProperty("giniSkewAfter").GetDouble(), defAct.GiniSkewAfter, 4);
        Assert.Equal(defExp.GetProperty("exactKeysMoved").GetInt64(), defAct.ExactKeysMoved);
        Assert.Equal(defExp.GetProperty("cutoverLockMs").GetDouble(), defAct.CutoverLockMs, 2);
        Assert.Equal(0, defAct.DowntimeMs);

        JsonElement fnvExp = doc.RootElement.GetProperty("rebalance").GetProperty("fnv1aHot85");
        RebalanceResult fnvAct = HotTenantRebalancer.SimulateRebalance(new RebalanceRequest(HashAlgorithm: "FNV1A", HotTenantTrafficPct: 85.0));
        Assert.Equal(fnvExp.GetProperty("skewBeforePct").GetDouble(), fnvAct.SkewBeforePct, 2);
        Assert.Equal(fnvExp.GetProperty("skewAfterPct").GetDouble(), fnvAct.SkewAfterPct, 2);
        Assert.Equal(fnvExp.GetProperty("giniSkewBefore").GetDouble(), fnvAct.GiniSkewBefore, 4);
        Assert.Equal(fnvExp.GetProperty("giniSkewAfter").GetDouble(), fnvAct.GiniSkewAfter, 4);
        Assert.Equal(fnvExp.GetProperty("exactKeysMoved").GetInt64(), fnvAct.ExactKeysMoved);
    }

    [Fact]
    public void WalReplication_MatchesTypeScriptGoldenVectorsAcrossAllCommitModes()
    {
        using JsonDocument doc = LoadGoldenDocument();
        foreach (JsonElement item in doc.RootElement.GetProperty("walReplication").EnumerateArray())
        {
            JsonElement reqEl = item.GetProperty("request");
            JsonElement expEl = item.GetProperty("expected");

            var req = new WalReplicationRequest(
                CommitMode: reqEl.GetProperty("commitMode").GetString()!,
                StandbyCount: reqEl.GetProperty("standbyCount").GetInt32(),
                QuorumSyncStandbys: reqEl.GetProperty("quorumSyncStandbys").GetInt32(),
                InterAzRttMs: reqEl.GetProperty("interAzRttMs").GetDouble(),
                WalFsyncMs: reqEl.GetProperty("walFsyncMs").GetDouble(),
                WriteQps: reqEl.GetProperty("writeQps").GetInt32(),
                AvgWalRecordBytes: reqEl.GetProperty("avgWalRecordBytes").GetInt32(),
                WalBandwidthMbps: reqEl.GetProperty("walBandwidthMbps").GetDouble(),
                FailoverDetectMs: reqEl.GetProperty("failoverDetectMs").GetInt32(),
                SimulatedHealthyStandbys: reqEl.GetProperty("simulatedHealthyStandbys").GetInt32());

            WalReplicationResult actual = WalReplicationEngine.Simulate(req);
            Assert.Equal(expEl.GetProperty("quorumAchievable").GetBoolean(), actual.QuorumAchievable);
            Assert.Equal(expEl.GetProperty("rpoSeconds").GetDouble(), actual.RpoSeconds, 4);
            Assert.Equal(expEl.GetProperty("rpoLostTransactions").GetInt64(), actual.RpoLostTransactions);
            Assert.Equal(expEl.GetProperty("p50WriteLatencyMs").GetDouble(), actual.P50WriteLatencyMs, 2);
            Assert.Equal(expEl.GetProperty("p99WriteLatencyMs").GetDouble(), actual.P99WriteLatencyMs, 2);
            Assert.Equal(expEl.GetProperty("walSenderLagMs").GetDouble(), actual.WalSenderLagMs, 2);
            Assert.Equal(expEl.GetProperty("rtoMs").GetDouble(), actual.RtoMs, 1);
            Assert.Equal(expEl.GetProperty("durabilityTier").GetString(), actual.DurabilityTier);
        }
    }

    [Fact]
    public void TwoPhaseCommit_MatchesTypeScriptGoldenVectors()
    {
        using JsonDocument doc = LoadGoldenDocument();
        foreach (JsonElement item in doc.RootElement.GetProperty("twoPhaseCommit").EnumerateArray())
        {
            JsonElement reqEl = item.GetProperty("request");
            JsonElement expEl = item.GetProperty("expected");

            var req = new TwoPhaseCommitRequest(
                ParticipatingShards: reqEl.GetProperty("participatingShards").GetInt32(),
                ArrivalTps: reqEl.GetProperty("arrivalTps").GetInt32(),
                LocalExecMs: reqEl.GetProperty("localExecMs").GetDouble(),
                NetworkRttMs: reqEl.GetProperty("networkRttMs").GetDouble(),
                WalFsyncMs: reqEl.GetProperty("walFsyncMs").GetDouble(),
                HotKeySkewPct: reqEl.GetProperty("hotKeySkewPct").GetDouble(),
                CoordinatorCrashSimulated: reqEl.GetProperty("coordinatorCrashSimulated").GetBoolean(),
                MaxPreparedTransactions: reqEl.GetProperty("maxPreparedTransactions").GetInt32());

            TwoPhaseCommitResult actual = TwoPhaseCommitEngine.Simulate(req);
            Assert.Equal(expEl.GetProperty("preparePhaseMs").GetDouble(), actual.PreparePhaseMs, 2);
            Assert.Equal(expEl.GetProperty("commitPhaseMs").GetDouble(), actual.CommitPhaseMs, 2);
            Assert.Equal(expEl.GetProperty("total2PcLatencyMs").GetDouble(), actual.Total2PcLatencyMs, 2);
            Assert.Equal(expEl.GetProperty("lockHoldWindowMs").GetDouble(), actual.LockHoldWindowMs, 2);
            Assert.Equal(expEl.GetProperty("lockContentionProbabilityPct").GetDouble(), actual.LockContentionProbabilityPct, 2);
            Assert.Equal(expEl.GetProperty("deadlockAbortRatePct").GetDouble(), actual.DeadlockAbortRatePct, 2);
            Assert.Equal(expEl.GetProperty("effectiveCommittedTps").GetInt32(), actual.EffectiveCommittedTps);
            Assert.Equal(expEl.GetProperty("inDoubtPreparedXactsOnCrash").GetInt32(), actual.InDoubtPreparedXactsOnCrash);
            Assert.Equal(expEl.GetProperty("riskLevel").GetString(), actual.RiskLevel);
        }
    }

    [Fact]
    public void MvccVacuumAndSqlPlanner_MatchTypeScriptGoldenVectors()
    {
        using JsonDocument doc = LoadGoldenDocument();
        JsonElement mvccDefExp = doc.RootElement.GetProperty("mvccVacuum").GetProperty("defaultConfig");
        MvccSimulationResult mvccDef = MvccVacuumSimulator.Simulate(new MvccSimulationRequest());
        Assert.Equal(mvccDefExp.GetProperty("peakDeadTupleBloatPct").GetDouble(), mvccDef.PeakDeadTupleBloatPct, 2);
        Assert.Equal(mvccDefExp.GetProperty("xidRiskLevel").GetString(), mvccDef.XidRiskLevel);

        JsonElement mvccOptExp = doc.RootElement.GetProperty("mvccVacuum").GetProperty("optimalHotTuning");
        MvccSimulationResult mvccOpt = MvccVacuumSimulator.Simulate(new MvccSimulationRequest(
            PageFillfactor: 80,
            AutovacuumScaleFactor: 0.02,
            AutovacuumVacuumCostLimit: 2000,
            CurrentTableAgeXids: 85_000_000));
        Assert.Equal(mvccOptExp.GetProperty("hotUpdateRatioPct").GetDouble(), mvccOpt.HotUpdateRatioPct, 2);
        Assert.False(mvccOpt.VacuumLagging);

        JsonElement coExp = doc.RootElement.GetProperty("sqlPlanner").GetProperty("colocatedSingleShard");
        SqlPlanResult co = DistributedSqlPlanner.Explain(new SqlPlanRequest());
        Assert.Equal(coExp.GetProperty("strategy").GetString(), co.Strategy);
        Assert.Equal(coExp.GetProperty("totalLatencyMs").GetDouble(), co.TotalLatencyMs, 2);

        JsonElement scExp = doc.RootElement.GetProperty("sqlPlanner").GetProperty("scatterGatherBroadcast");
        SqlPlanResult sc = DistributedSqlPlanner.Explain(new SqlPlanRequest(
            LeftShardKey: "tenant_id",
            RightShardKey: "warehouse_id",
            HasSingleTenantFilter: false,
            RightTableIsReference: false));
        Assert.Equal(scExp.GetProperty("strategy").GetString(), sc.Strategy);
        Assert.Equal(scExp.GetProperty("totalLatencyMs").GetDouble(), sc.TotalLatencyMs, 2);
        Assert.Equal(scExp.GetProperty("meshConnections").GetInt32(), sc.MeshConnections);
    }
}
