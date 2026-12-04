using HydraPg.Core;
using Xunit;

namespace HydraPg.Tests;

public sealed class DdlExportEngineTests
{
    [Fact]
    public void CitusDdl_IncludesCoLocationAndShardCountSettings()
    {
        var res = DdlExportEngine.Export(new DdlExportRequest(ShardCount: 8, PageFillfactor: 80));

        Assert.Equal("3.0.0", res.EngineVersion);
        Assert.Contains("SET citus.shard_count = 8;", res.CitusDdl);
        Assert.Contains("create_distributed_table('hydra_core.orders', 'tenant_id')", res.CitusDdl);
        Assert.Contains("colocate_with => 'hydra_core.orders'", res.CitusDdl);
        Assert.Contains("create_reference_table('hydra_core.product_catalog')", res.CitusDdl);
    }

    [Fact]
    public void PgPartmanDdl_GeneratesExactModulusHashPartitionsAndPartmanParent()
    {
        var res = DdlExportEngine.Export(new DdlExportRequest(ShardCount: 6, PageFillfactor: 85));

        for (int i = 0; i < 6; i++)
        {
            Assert.Contains($"MODULUS 6, REMAINDER {i}", res.PgPartmanDdl);
        }
        Assert.Contains("partman.create_parent", res.PgPartmanDdl);
        Assert.Contains("fillfactor = 85", res.PgPartmanDdl);
    }

    [Fact]
    public void LogicalSplitRunbook_TargetsConfiguredHotShardWithPgoutput()
    {
        var res = DdlExportEngine.Export(new DdlExportRequest(ShardCount: 8, HotShardIndex: 3));

        Assert.Contains("hydra_pub_shard_03", res.LogicalSplitRunbookSql);
        Assert.Contains("'pgoutput'", res.LogicalSplitRunbookSql);
        Assert.Contains("pg_wal_lsn_diff", res.LogicalSplitRunbookSql);
    }

    [Fact]
    public void HealthCheckSql_Monitors2To31WraparoundBoundary()
    {
        var res = DdlExportEngine.Export(new DdlExportRequest());

        Assert.Contains("2147483648", res.HealthCheckSql);
        Assert.Contains("age(c.relfrozenxid)", res.HealthCheckSql);
    }

    [Fact]
    public void IdentifierSanitization_StripsUnsafeSqlCharacters()
    {
        var res = DdlExportEngine.Export(new DdlExportRequest(
            SchemaName: "prod; DROP TABLE users;--",
            DistributionColumn: "tenant_id' OR '1'='1"));

        Assert.DoesNotContain(";", res.SchemaName);
        Assert.DoesNotContain("DROP TABLE", res.CitusDdl);
        Assert.DoesNotContain("'", res.SchemaName);
    }

    [Fact]
    public void InvalidShardCount_ThrowsArgumentOutOfRange()
    {
        Assert.Throws<ArgumentOutOfRangeException>(() =>
            DdlExportEngine.Export(new DdlExportRequest(ShardCount: 3)));
    }
}
