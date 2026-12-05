using System.Net;
using System.Net.Http.Json;
using HydraPg.Core;
using Microsoft.AspNetCore.Mvc.Testing;
using Xunit;

namespace HydraPg.Tests;

public sealed class WalReplicationAnd2PcTests : IClassFixture<WebApplicationFactory<Program>>
{
    private readonly HttpClient _client;

    public WalReplicationAnd2PcTests(WebApplicationFactory<Program> factory)
    {
        _client = factory.CreateClient();
    }

    [Theory]
    [InlineData("remote_write")]
    [InlineData("on")]
    [InlineData("remote_apply")]
    public void SyncWalModes_GuaranteeZeroRpoWhenQuorumHolds(string mode)
    {
        WalReplicationResult res = WalReplicationEngine.Simulate(new WalReplicationRequest(CommitMode: mode));
        Assert.Equal(0.0, res.RpoSeconds);
        Assert.Equal(0L, res.RpoLostTransactions);
        Assert.True(res.QuorumAchievable);
    }

    [Fact]
    public void AsyncWalModes_IncurNonZeroRpoAndLostTransactions()
    {
        WalReplicationResult off = WalReplicationEngine.Simulate(new WalReplicationRequest(CommitMode: "off"));
        WalReplicationResult local = WalReplicationEngine.Simulate(new WalReplicationRequest(CommitMode: "local"));
        Assert.True(off.RpoSeconds > local.RpoSeconds);
        Assert.True(local.RpoSeconds > 0.0);
        Assert.True(off.RpoLostTransactions > local.RpoLostTransactions);
    }

    [Fact]
    public void WalCommitModes_StrictlyIncreaseP99LatencyWithStrongerDurability()
    {
        var off = WalReplicationEngine.Simulate(new WalReplicationRequest(CommitMode: "off"));
        var local = WalReplicationEngine.Simulate(new WalReplicationRequest(CommitMode: "local"));
        var rw = WalReplicationEngine.Simulate(new WalReplicationRequest(CommitMode: "remote_write"));
        var on = WalReplicationEngine.Simulate(new WalReplicationRequest(CommitMode: "on"));
        var ra = WalReplicationEngine.Simulate(new WalReplicationRequest(CommitMode: "remote_apply"));

        Assert.True(local.P99WriteLatencyMs > off.P99WriteLatencyMs);
        Assert.True(rw.P99WriteLatencyMs > local.P99WriteLatencyMs);
        Assert.True(on.P99WriteLatencyMs > rw.P99WriteLatencyMs);
        Assert.True(ra.P99WriteLatencyMs > on.P99WriteLatencyMs);
    }

    [Fact]
    public void DegradedRaftQuorum_FlagsUnachievableQuorumAndStallsP99()
    {
        var res = WalReplicationEngine.Simulate(new WalReplicationRequest(
            CommitMode: "on",
            StandbyCount: 2,
            QuorumSyncStandbys: 2,
            SimulatedHealthyStandbys: 1));
        Assert.False(res.QuorumAchievable);
        Assert.True(res.P99WriteLatencyMs > 200.0);
        Assert.True(res.RpoSeconds > 0.0);
    }

    [Fact]
    public void TwoPhaseCommit_SingleShardBypassesPreparePhase()
    {
        var res = TwoPhaseCommitEngine.Simulate(new TwoPhaseCommitRequest(ParticipatingShards: 1));
        Assert.Equal(0.0, res.PreparePhaseMs);
        Assert.Equal(0.0, res.DeadlockAbortRatePct);
        Assert.Equal("SINGLE_SHARD_BYPASS", res.RiskLevel);
    }

    [Fact]
    public void TwoPhaseCommit_MultiShardGrowthAmplifiesContentionAndDeadlocks()
    {
        var k2 = TwoPhaseCommitEngine.Simulate(new TwoPhaseCommitRequest(ParticipatingShards: 2, ArrivalTps: 3000, HotKeySkewPct: 40));
        var k8 = TwoPhaseCommitEngine.Simulate(new TwoPhaseCommitRequest(ParticipatingShards: 8, ArrivalTps: 3000, HotKeySkewPct: 40));

        Assert.True(k8.Total2PcLatencyMs > k2.Total2PcLatencyMs);
        Assert.True(k8.LockContentionProbabilityPct > k2.LockContentionProbabilityPct);
        Assert.True(k8.DeadlockAbortRatePct > k2.DeadlockAbortRatePct);
        Assert.True(k8.EffectiveCommittedTps < k2.EffectiveCommittedTps);
    }

    [Fact]
    public void TwoPhaseCommit_CoordinatorCrashCreatesInDoubtPreparedTransactions()
    {
        var res = TwoPhaseCommitEngine.Simulate(new TwoPhaseCommitRequest(
            ParticipatingShards: 6,
            ArrivalTps: 3000,
            CoordinatorCrashSimulated: true));
        Assert.True(res.InDoubtPreparedXactsOnCrash > 0);
        Assert.Equal("CRITICAL_CONTENTION", res.RiskLevel);
    }

    [Fact]
    public void JumpHashAndGini_VerifyMinimalMigrationOnAddAndRemove()
    {
        var add6to8 = ConsistentHashRing.CompareMigrationRatios(new MigrationComparisonRequest(6, 8));
        Assert.True(add6to8.ModuloMovedPct > 70.0);
        Assert.True(add6to8.JumpHashMovedPct < 30.0);
        Assert.True(add6to8.ConsistentRingMovedPct < 32.0);

        var rem8to7 = ConsistentHashRing.CompareMigrationRatios(new MigrationComparisonRequest(8, 7));
        Assert.True(rem8to7.ModuloMovedPct > 80.0);
        Assert.True(rem8to7.JumpHashMovedPct < 16.0);

        Assert.Equal(0.0, ConsistentHashRing.ComputeGiniSkewCoefficient([12.5, 12.5, 12.5, 12.5, 12.5, 12.5, 12.5, 12.5]));
        Assert.True(ConsistentHashRing.ComputeGiniSkewCoefficient([3.0, 3.0, 85.0, 3.0, 3.0, 3.0]) > 0.65);
    }

    [Fact]
    public async Task NewWave11ApiEndpoints_Return200AndRejectInvalidInputWith400()
    {
        HttpResponseMessage migOk = await _client.PostAsJsonAsync(
            "/api/v1/shards/compare-migration",
            new MigrationComparisonRequest(6, 8));
        Assert.Equal(HttpStatusCode.OK, migOk.StatusCode);

        HttpResponseMessage walOk = await _client.PostAsJsonAsync(
            "/api/v1/wal/simulate-replication",
            new WalReplicationRequest(CommitMode: "on"));
        Assert.Equal(HttpStatusCode.OK, walOk.StatusCode);

        HttpResponseMessage walBad = await _client.PostAsJsonAsync(
            "/api/v1/wal/simulate-replication",
            new WalReplicationRequest(CommitMode: "unknown"));
        Assert.Equal(HttpStatusCode.BadRequest, walBad.StatusCode);

        HttpResponseMessage tpcOk = await _client.PostAsJsonAsync(
            "/api/v1/transactions/simulate-2pc",
            new TwoPhaseCommitRequest(ParticipatingShards: 4));
        Assert.Equal(HttpStatusCode.OK, tpcOk.StatusCode);

        HttpResponseMessage tpcBad = await _client.PostAsJsonAsync(
            "/api/v1/transactions/simulate-2pc",
            new TwoPhaseCommitRequest(ParticipatingShards: 99));
        Assert.Equal(HttpStatusCode.BadRequest, tpcBad.StatusCode);
    }
}
