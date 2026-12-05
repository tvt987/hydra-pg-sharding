using System.Text.Json;
using HydraPg.Core;

var builder = WebApplication.CreateBuilder(args);

builder.Services.ConfigureHttpJsonOptions(options =>
{
    options.SerializerOptions.PropertyNamingPolicy = JsonNamingPolicy.CamelCase;
});

builder.Services.AddCors(options =>
{
    options.AddDefaultPolicy(policy =>
    {
        policy.AllowAnyOrigin().AllowAnyHeader().AllowAnyMethod();
    });
});

var app = builder.Build();

app.UseCors();

app.Use(async (context, next) =>
{
    context.Response.Headers["X-Content-Type-Options"] = "nosniff";
    context.Response.Headers["X-Frame-Options"] = "DENY";
    context.Response.Headers["Referrer-Policy"] = "strict-origin-when-cross-origin";
    await next();
});

app.MapGet("/health", () =>
{
    var selfCheckRing = new ConsistentHashRing(ConsistentHashRing.BuildShardIds(6), 128, HashRingAlgorithm.Sha256);
    var probe = selfCheckRing.ResolveKey("hydra-health-probe");
    return Results.Ok(new HealthResponse(
        Service: "hydra-pg-dotnet",
        Version: DdlExportEngine.EngineVersion,
        Status: "healthy",
        DefaultVnodesPerShard: 128,
        DeterministicSelfCheckHash: $"{probe.ShardId}:{probe.KeyHash:x8}",
        TimestampUtc: DateTimeOffset.UtcNow));
});

app.MapPost("/api/v1/shards/rebalance", (RebalanceRequest request) =>
{
    try
    {
        RebalanceResult result = HotTenantRebalancer.SimulateRebalance(request);
        return Results.Ok(result);
    }
    catch (ArgumentException ex)
    {
        return Results.Problem(
            title: "Invalid rebalance parameters",
            detail: ex.Message,
            statusCode: StatusCodes.Status400BadRequest);
    }
});

app.MapPost("/api/v1/mvcc/simulate-vacuum", (MvccSimulationRequest request) =>
{
    try
    {
        MvccSimulationResult result = MvccVacuumSimulator.Simulate(request);
        return Results.Ok(result);
    }
    catch (ArgumentException ex)
    {
        return Results.Problem(
            title: "Invalid MVCC simulation parameters",
            detail: ex.Message,
            statusCode: StatusCodes.Status400BadRequest);
    }
});

app.MapPost("/api/v1/planner/explain", (SqlPlanRequest request) =>
{
    try
    {
        SqlPlanResult result = DistributedSqlPlanner.Explain(request);
        return Results.Ok(result);
    }
    catch (ArgumentException ex)
    {
        return Results.Problem(
            title: "Invalid SQL planner parameters",
            detail: ex.Message,
            statusCode: StatusCodes.Status400BadRequest);
    }
});

app.MapPost("/api/v1/cluster/export-ddl", (DdlExportRequest request) =>
{
    try
    {
        DdlExportResult result = DdlExportEngine.Export(request);
        return Results.Ok(result);
    }
    catch (ArgumentException ex)
    {
        return Results.Problem(
            title: "Invalid DDL export parameters",
            detail: ex.Message,
            statusCode: StatusCodes.Status400BadRequest);
    }
});

app.MapPost("/api/v1/shards/compare-migration", (MigrationComparisonRequest request) =>
{
    try
    {
        MigrationComparisonResult result = ConsistentHashRing.CompareMigrationRatios(request);
        return Results.Ok(result);
    }
    catch (ArgumentException ex)
    {
        return Results.Problem(
            title: "Invalid migration comparison parameters",
            detail: ex.Message,
            statusCode: StatusCodes.Status400BadRequest);
    }
});

app.MapPost("/api/v1/wal/simulate-replication", (WalReplicationRequest request) =>
{
    try
    {
        WalReplicationResult result = WalReplicationEngine.Simulate(request);
        return Results.Ok(result);
    }
    catch (ArgumentException ex)
    {
        return Results.Problem(
            title: "Invalid WAL replication parameters",
            detail: ex.Message,
            statusCode: StatusCodes.Status400BadRequest);
    }
});

app.MapPost("/api/v1/transactions/simulate-2pc", (TwoPhaseCommitRequest request) =>
{
    try
    {
        TwoPhaseCommitResult result = TwoPhaseCommitEngine.Simulate(request);
        return Results.Ok(result);
    }
    catch (ArgumentException ex)
    {
        return Results.Problem(
            title: "Invalid 2PC simulation parameters",
            detail: ex.Message,
            statusCode: StatusCodes.Status400BadRequest);
    }
});

app.Run();

public partial class Program;
