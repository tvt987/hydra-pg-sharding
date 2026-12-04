using HydraPg.Core;
using Xunit;

namespace HydraPg.Tests;

public sealed class DistributedSqlPlannerTests
{
    [Fact]
    public void CoLocatedSingleShardJoin_AchievesSub2msAndZeroShuffle()
    {
        var res = DistributedSqlPlanner.Explain(new SqlPlanRequest(
            ShardCount: 8,
            LeftShardKey: "tenant_id",
            RightShardKey: "tenant_id",
            HasSingleTenantFilter: true));

        Assert.Equal("CO_LOCATED_SINGLE_SHARD", res.Strategy);
        Assert.True(res.IsCoLocated);
        Assert.Equal(1, res.ShardsTouched);
        Assert.Equal(0.0, res.NetworkShuffleKb);
        Assert.InRange(res.TotalLatencyMs, 1.5, 2.1);
        Assert.InRange(res.CoLocatedBaselineMs, 1.5, 2.1);
    }

    [Fact]
    public void ScatterGatherCrossShardBroadcast_HitsRoughly44msAndFullMeshLinks()
    {
        var res = DistributedSqlPlanner.Explain(new SqlPlanRequest(
            ShardCount: 8,
            LeftShardKey: "tenant_id",
            RightShardKey: "warehouse_id",
            HasSingleTenantFilter: false));

        Assert.Equal("SCATTER_GATHER_BROADCAST", res.Strategy);
        Assert.False(res.IsCoLocated);
        Assert.Equal(8, res.ShardsTouched);
        Assert.Equal(56, res.MeshConnections); // 8 * 7
        Assert.InRange(res.TotalLatencyMs, 40.0, 48.0);
        Assert.True(res.NetworkShuffleKb > 1000.0);
    }

    [Fact]
    public void CoLocatedSpeedupVsScatterGather_Exceeds20xAtDefaultScale()
    {
        var res = DistributedSqlPlanner.Explain(new SqlPlanRequest());
        Assert.True(res.SpeedupVsScatterGather >= 20.0);
        Assert.InRange(res.ScatterGatherBaselineMs, 40.0, 48.0);
    }

    [Fact]
    public void CoLocatedParallelJoin_TouchesAllShardsWithoutFullMeshBroadcast()
    {
        var res = DistributedSqlPlanner.Explain(new SqlPlanRequest(
            ShardCount: 8,
            LeftShardKey: "tenant_id",
            RightShardKey: "tenant_id",
            HasSingleTenantFilter: false));

        Assert.Equal("CO_LOCATED_PARALLEL_SHARD", res.Strategy);
        Assert.True(res.IsCoLocated);
        Assert.Equal(8, res.ShardsTouched);
        Assert.Equal(8, res.MeshConnections);
        Assert.True(res.TotalLatencyMs < res.ScatterGatherBaselineMs / 4.0);
    }

    [Fact]
    public void ReferenceTableJoin_AvoidsScatterGatherEvenWhenShardKeysDiffer()
    {
        var res = DistributedSqlPlanner.Explain(new SqlPlanRequest(
            ShardCount: 8,
            LeftShardKey: "tenant_id",
            RightShardKey: "sku_id",
            HasSingleTenantFilter: true,
            RightTableIsReference: true));

        Assert.Equal("REFERENCE_TABLE_LOCAL_JOIN", res.Strategy);
        Assert.True(res.IsCoLocated);
        Assert.Equal(1, res.ShardsTouched);
        Assert.True(res.TotalLatencyMs < 5.0);
    }

    [Fact]
    public void ScatterGatherLatency_IncreasesWithShardCountAndRtt()
    {
        var small = DistributedSqlPlanner.Explain(new SqlPlanRequest(
            ShardCount: 4, LeftShardKey: "tenant_id", RightShardKey: "warehouse_id", NetworkRttMs: 0.8));
        var large = DistributedSqlPlanner.Explain(new SqlPlanRequest(
            ShardCount: 16, LeftShardKey: "tenant_id", RightShardKey: "warehouse_id", NetworkRttMs: 3.0));

        Assert.True(large.TotalLatencyMs > small.TotalLatencyMs * 2.5);
        Assert.Equal(12, small.MeshConnections);
        Assert.Equal(240, large.MeshConnections);
    }

    [Fact]
    public void ExplainOutput_ContainsSqlHeaderAndBreakdownMetrics()
    {
        var res = DistributedSqlPlanner.Explain(new SqlPlanRequest());

        Assert.NotEmpty(res.PlanNodes);
        Assert.True(res.ExplainAnalyzeLines.Count >= 6);
        Assert.Contains(res.ExplainAnalyzeLines, l => l.Contains("EXPLAIN (ANALYZE, BUFFERS, VERBOSE)"));
        Assert.Contains(res.ExplainAnalyzeLines, l => l.Contains("Execution Time:"));
    }

    [Fact]
    public void LatencyComponents_SumToTotalLatency()
    {
        var res = DistributedSqlPlanner.Explain(new SqlPlanRequest(
            LeftShardKey: "tenant_id", RightShardKey: "region_id"));

        double expected = Math.Round(res.PlanningMs + res.NetworkShuffleMs + res.ExecutionMs + res.CoordinatorMergeMs, 2);
        Assert.Equal(expected, res.TotalLatencyMs);
    }

    [Theory]
    [InlineData(2, 250_000, 1.2)]
    [InlineData(8, 100, 1.2)]
    [InlineData(8, 250_000, 80.0)]
    public void InvalidPlanRequest_ThrowsArgumentOutOfRange(int shards, int rows, double rtt)
    {
        Assert.Throws<ArgumentOutOfRangeException>(() =>
            DistributedSqlPlanner.Explain(new SqlPlanRequest(
                ShardCount: shards, RowsPerShard: rows, NetworkRttMs: rtt)));
    }
}
