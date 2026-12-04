using HydraPg.Core;
using Xunit;

namespace HydraPg.Tests;

public sealed class HotTenantRebalancerTests
{
    [Fact]
    public void DefaultRebalance_ReducesSkewFromRoughly68PctToUnder8Pct()
    {
        var result = HotTenantRebalancer.SimulateRebalance(new RebalanceRequest());

        Assert.Equal(6, result.InitialShardCount);
        Assert.Equal(8, result.FinalShardCount);
        Assert.Equal("shard-03", result.HotShardId);
        Assert.InRange(result.HotShardLoadBeforePct, 83.0, 87.5);
        Assert.InRange(result.SkewBeforePct, 65.0, 71.0);
        Assert.InRange(result.SkewAfterPct, 0.5, 9.5);
        Assert.True(result.SkewReductionPct > 55.0);
    }

    [Fact]
    public void Rebalance_IsZeroDowntimeWithFastAtomicCutover()
    {
        var result = HotTenantRebalancer.SimulateRebalance(new RebalanceRequest());

        Assert.Equal(0, result.DowntimeMs);
        Assert.InRange(result.CutoverLockMs, 5.0, 20.0);
        Assert.Equal(5, result.Phases.Count);
        Assert.Contains(result.Phases, p => p.Code == "ATOMIC_CUTOVER");
    }

    [Fact]
    public void Rebalance_CalculatesExactPositiveKeysMovedAndWalVolume()
    {
        var result = HotTenantRebalancer.SimulateRebalance(new RebalanceRequest(TotalLogicalKeys: 100_000));

        Assert.InRange(result.ExactKeysMoved, 50_000, 95_000);
        Assert.InRange(result.KeysMovedPct, 50.0, 95.0);
        Assert.True(result.MigratedWalMb > 20.0);
        Assert.True(result.WalLogicalReplicationLagMs > 10.0);
    }

    [Fact]
    public void HigherWriteQps_IncreasesWalLogicalReplicationLag()
    {
        var lowQps = HotTenantRebalancer.SimulateRebalance(new RebalanceRequest(WriteQpsDuringMigration: 1_000));
        var highQps = HotTenantRebalancer.SimulateRebalance(new RebalanceRequest(WriteQpsDuringMigration: 12_000));

        Assert.True(highQps.WalLogicalReplicationLagMs > lowQps.WalLogicalReplicationLagMs);
    }

    [Fact]
    public void HigherWalBandwidth_ReducesWalLag()
    {
        var slowNic = HotTenantRebalancer.SimulateRebalance(new RebalanceRequest(WalBandwidthMbps: 50.0));
        var fastNic = HotTenantRebalancer.SimulateRebalance(new RebalanceRequest(WalBandwidthMbps: 500.0));

        Assert.True(fastNic.WalLogicalReplicationLagMs < slowNic.WalLogicalReplicationLagMs);
    }

    [Fact]
    public void Fnv1aMode_ProducesDeterministicBalancedOutcome()
    {
        var r1 = HotTenantRebalancer.SimulateRebalance(new RebalanceRequest(HashAlgorithm: "FNV1A"));
        var r2 = HotTenantRebalancer.SimulateRebalance(new RebalanceRequest(HashAlgorithm: "FNV1A"));

        Assert.Equal("FNV1A", r1.HashAlgorithm);
        Assert.Equal(r1.ExactKeysMoved, r2.ExactKeysMoved);
        Assert.Equal(r1.SkewAfterPct, r2.SkewAfterPct);
        Assert.True(r1.SkewAfterPct < r1.SkewBeforePct);
    }

    [Fact]
    public void NewSplitShards_AreFlaggedAsSplitTargetsInAfterSnapshot()
    {
        var result = HotTenantRebalancer.SimulateRebalance(new RebalanceRequest(ShardCount: 6, SplitAdditionalShards: 2));

        Assert.Equal(6, result.ShardsBefore.Count);
        Assert.Equal(8, result.ShardsAfter.Count);
        Assert.Equal(2, result.ShardsAfter.Count(s => s.IsSplitTarget));
        Assert.Single(result.ShardsBefore, s => s.IsHotShard);
    }

    [Fact]
    public void SamplePlacements_ResolveToFinalRingShards()
    {
        var result = HotTenantRebalancer.SimulateRebalance(new RebalanceRequest());
        var validIds = result.ShardsAfter.Select(s => s.ShardId).ToHashSet();

        Assert.NotEmpty(result.SamplePlacements);
        Assert.All(result.SamplePlacements, p => Assert.Contains(p.ShardId, validIds));
    }

    [Theory]
    [InlineData(2, 1)]
    [InlineData(17, 1)]
    [InlineData(6, 7)]
    public void InvalidShardOrHotIndex_ThrowsArgumentOutOfRange(int shardCount, int hotIndex)
    {
        Assert.Throws<ArgumentOutOfRangeException>(() =>
            HotTenantRebalancer.SimulateRebalance(new RebalanceRequest(ShardCount: shardCount, HotShardIndex: hotIndex)));
    }

    [Fact]
    public void InvalidHotTrafficPct_ThrowsArgumentOutOfRange()
    {
        Assert.Throws<ArgumentOutOfRangeException>(() =>
            HotTenantRebalancer.SimulateRebalance(new RebalanceRequest(HotTenantTrafficPct: 99.0)));
    }
}
