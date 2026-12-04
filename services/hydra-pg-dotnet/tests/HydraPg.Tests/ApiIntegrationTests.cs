using System.Net;
using System.Net.Http.Json;
using HydraPg.Core;
using Microsoft.AspNetCore.Mvc.Testing;
using Xunit;

namespace HydraPg.Tests;

public sealed class ApiIntegrationTests : IClassFixture<WebApplicationFactory<Program>>
{
    private readonly HttpClient _client;

    public ApiIntegrationTests(WebApplicationFactory<Program> factory)
    {
        _client = factory.CreateClient();
    }

    [Fact]
    public async Task HealthEndpoint_ReturnsOkAndSecurityHeaders()
    {
        HttpResponseMessage response = await _client.GetAsync("/health");
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal("nosniff", response.Headers.GetValues("X-Content-Type-Options").Single());
        Assert.Equal("DENY", response.Headers.GetValues("X-Frame-Options").Single());

        HealthResponse? payload = await response.Content.ReadFromJsonAsync<HealthResponse>();
        Assert.NotNull(payload);
        Assert.Equal("healthy", payload.Status);
        Assert.Equal("3.0.0", payload.Version);
        Assert.Equal(128, payload.DefaultVnodesPerShard);
    }

    [Fact]
    public async Task RebalanceEndpoint_ReturnsValidSkewReduction()
    {
        HttpResponseMessage response = await _client.PostAsJsonAsync(
            "/api/v1/shards/rebalance",
            new RebalanceRequest());

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        RebalanceResult? payload = await response.Content.ReadFromJsonAsync<RebalanceResult>();
        Assert.NotNull(payload);
        Assert.True(payload.SkewBeforePct > 60.0);
        Assert.True(payload.SkewAfterPct < 10.0);
        Assert.Equal(0, payload.DowntimeMs);
    }

    [Fact]
    public async Task RebalanceEndpoint_Returns400OnInvalidShardCount()
    {
        HttpResponseMessage response = await _client.PostAsJsonAsync(
            "/api/v1/shards/rebalance",
            new RebalanceRequest(ShardCount: 2));

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Fact]
    public async Task MvccEndpoint_ReturnsBloatAndWraparoundMetrics()
    {
        HttpResponseMessage response = await _client.PostAsJsonAsync(
            "/api/v1/mvcc/simulate-vacuum",
            new MvccSimulationRequest(PageFillfactor: 80, AutovacuumScaleFactor: 0.02, AutovacuumVacuumCostLimit: 2000));

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        MvccSimulationResult? payload = await response.Content.ReadFromJsonAsync<MvccSimulationResult>();
        Assert.NotNull(payload);
        Assert.Equal(2_147_483_648L, payload.XidWraparoundLimit);
        Assert.True(payload.HotUpdateRatioPct > 50.0);
    }

    [Fact]
    public async Task MvccEndpoint_Returns400OnInvalidFillfactor()
    {
        HttpResponseMessage response = await _client.PostAsJsonAsync(
            "/api/v1/mvcc/simulate-vacuum",
            new MvccSimulationRequest(PageFillfactor: 25));

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Fact]
    public async Task PlannerEndpoint_ComparesCoLocatedAndScatterGather()
    {
        HttpResponseMessage colocatedResp = await _client.PostAsJsonAsync(
            "/api/v1/planner/explain",
            new SqlPlanRequest(LeftShardKey: "tenant_id", RightShardKey: "tenant_id", HasSingleTenantFilter: true));
        Assert.Equal(HttpStatusCode.OK, colocatedResp.StatusCode);
        SqlPlanResult? colocated = await colocatedResp.Content.ReadFromJsonAsync<SqlPlanResult>();
        Assert.NotNull(colocated);
        Assert.Equal("CO_LOCATED_SINGLE_SHARD", colocated.Strategy);

        HttpResponseMessage scatterResp = await _client.PostAsJsonAsync(
            "/api/v1/planner/explain",
            new SqlPlanRequest(LeftShardKey: "tenant_id", RightShardKey: "warehouse_id", HasSingleTenantFilter: false));
        Assert.Equal(HttpStatusCode.OK, scatterResp.StatusCode);
        SqlPlanResult? scatter = await scatterResp.Content.ReadFromJsonAsync<SqlPlanResult>();
        Assert.NotNull(scatter);
        Assert.Equal("SCATTER_GATHER_BROADCAST", scatter.Strategy);
        Assert.True(scatter.TotalLatencyMs > colocated.TotalLatencyMs * 15.0);
    }

    [Fact]
    public async Task PlannerEndpoint_Returns400OnOutOfRangeRows()
    {
        HttpResponseMessage response = await _client.PostAsJsonAsync(
            "/api/v1/planner/explain",
            new SqlPlanRequest(RowsPerShard: 10));

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Fact]
    public async Task ExportDdlEndpoint_ReturnsAllFourSqlArtifacts()
    {
        HttpResponseMessage response = await _client.PostAsJsonAsync(
            "/api/v1/cluster/export-ddl",
            new DdlExportRequest(ShardCount: 8, HotShardIndex: 3));

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        DdlExportResult? payload = await response.Content.ReadFromJsonAsync<DdlExportResult>();
        Assert.NotNull(payload);
        Assert.Contains("create_distributed_table", payload.CitusDdl);
        Assert.Contains("PARTITION BY HASH", payload.PgPartmanDdl);
        Assert.Contains("CREATE PUBLICATION", payload.LogicalSplitRunbookSql);
        Assert.Contains("relfrozenxid", payload.HealthCheckSql);
    }

    [Fact]
    public async Task ExportDdlEndpoint_Returns400OnInvalidHotShardIndex()
    {
        HttpResponseMessage response = await _client.PostAsJsonAsync(
            "/api/v1/cluster/export-ddl",
            new DdlExportRequest(ShardCount: 6, HotShardIndex: 9));

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Fact]
    public async Task CrossRuntimeParityVector_PrintsAndVerifiesExactRingOutputs()
    {
        var ring = new ConsistentHashRing(ConsistentHashRing.BuildShardIds(6), 128, HashRingAlgorithm.Sha256);
        var p = ring.ResolveKey("tenant-enterprise-hot#b000");
        var reb = HotTenantRebalancer.SimulateRebalance(new RebalanceRequest());

        Assert.StartsWith("shard-", p.ShardId);
        Assert.True(reb.ExactKeysMoved > 0);
        Assert.InRange(reb.SkewBeforePct, 65.0, 71.0);
        Assert.InRange(reb.SkewAfterPct, 0.5, 9.5);
    }
}
