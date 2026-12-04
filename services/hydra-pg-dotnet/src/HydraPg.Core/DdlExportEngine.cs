using System.Text;

namespace HydraPg.Core;

public static class DdlExportEngine
{
    public const string EngineVersion = "3.0.0";

    public static DdlExportResult Export(DdlExportRequest request)
    {
        ValidateRequest(request);

        string schema = SanitizeIdentifier(request.SchemaName, "hydra_core");
        string distCol = SanitizeIdentifier(request.DistributionColumn, "tenant_id");
        string hotShardId = $"shard_{request.HotShardIndex:D2}";

        string citusDdl = BuildCitusDdl(schema, distCol, request.ShardCount, request.PageFillfactor, request.AutovacuumScaleFactor, request.AutovacuumVacuumCostLimit, request.AutovacuumFreezeMaxAge);
        string partmanDdl = BuildPgPartmanDdl(schema, distCol, request.ShardCount, request.PageFillfactor, request.AutovacuumScaleFactor, request.AutovacuumVacuumCostLimit, request.AutovacuumFreezeMaxAge);
        string logicalRunbook = BuildLogicalSplitRunbook(schema, distCol, hotShardId, request.ShardCount);
        string healthSql = BuildFreezeHealthSql(schema, request.AutovacuumFreezeMaxAge);

        return new DdlExportResult(
            EngineVersion: EngineVersion,
            SchemaName: schema,
            ShardCount: request.ShardCount,
            CitusDdl: citusDdl,
            PgPartmanDdl: partmanDdl,
            LogicalSplitRunbookSql: logicalRunbook,
            HealthCheckSql: healthSql);
    }

    private static string BuildCitusDdl(
        string schema,
        string distCol,
        int shardCount,
        int fillfactor,
        double scaleFactor,
        int costLimit,
        long freezeMaxAge)
    {
        var sb = new StringBuilder();
        sb.AppendLine("-- Hydra PG v3.0 // Citus Distributed Sharding & Co-Location DDL");
        sb.AppendLine("CREATE EXTENSION IF NOT EXISTS citus;");
        sb.AppendLine($"CREATE SCHEMA IF NOT EXISTS {schema};");
        sb.AppendLine();
        sb.AppendLine($"SET citus.shard_count = {shardCount};");
        sb.AppendLine("SET citus.shard_replication_factor = 1;");
        sb.AppendLine("SET citus.enable_repartition_joins = off; -- guard against accidental scatter-gather");
        sb.AppendLine();
        sb.AppendLine($"CREATE TABLE IF NOT EXISTS {schema}.orders (");
        sb.AppendLine($"  {distCol} TEXT NOT NULL,");
        sb.AppendLine("  order_id BIGINT NOT NULL,");
        sb.AppendLine("  status SMALLINT NOT NULL DEFAULT 0,");
        sb.AppendLine("  total_cents BIGINT NOT NULL,");
        sb.AppendLine("  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),");
        sb.AppendLine($"  PRIMARY KEY ({distCol}, order_id)");
        sb.AppendLine($") WITH (fillfactor = {fillfactor}, autovacuum_vacuum_scale_factor = {scaleFactor:F3}, autovacuum_vacuum_cost_limit = {costLimit}, autovacuum_freeze_max_age = {freezeMaxAge});");
        sb.AppendLine();
        sb.AppendLine($"CREATE TABLE IF NOT EXISTS {schema}.order_items (");
        sb.AppendLine($"  {distCol} TEXT NOT NULL,");
        sb.AppendLine("  order_id BIGINT NOT NULL,");
        sb.AppendLine("  line_no INT NOT NULL,");
        sb.AppendLine("  sku_id BIGINT NOT NULL,");
        sb.AppendLine("  qty INT NOT NULL,");
        sb.AppendLine($"  PRIMARY KEY ({distCol}, order_id, line_no)");
        sb.AppendLine($") WITH (fillfactor = {fillfactor}, autovacuum_vacuum_scale_factor = {scaleFactor:F3}, autovacuum_vacuum_cost_limit = {costLimit});");
        sb.AppendLine();
        sb.AppendLine($"CREATE TABLE IF NOT EXISTS {schema}.product_catalog (");
        sb.AppendLine("  sku_id BIGINT PRIMARY KEY,");
        sb.AppendLine("  sku_code TEXT NOT NULL UNIQUE,");
        sb.AppendLine("  unit_cents BIGINT NOT NULL");
        sb.AppendLine(");");
        sb.AppendLine();
        sb.AppendLine("-- Co-locate orders & order_items on shared tenant distribution key (1.8ms single-shard joins)");
        sb.AppendLine($"SELECT create_distributed_table('{schema}.orders', '{distCol}');");
        sb.AppendLine($"SELECT create_distributed_table('{schema}.order_items', '{distCol}', colocate_with => '{schema}.orders');");
        sb.AppendLine($"SELECT create_reference_table('{schema}.product_catalog');");
        sb.AppendLine();
        sb.AppendLine("-- Isolate hot enterprise tenant onto dedicated shard without downtime");
        sb.AppendLine($"SELECT isolate_tenant_to_new_shard('{schema}.orders', 'tenant-enterprise-hot', 'CASCADE');");
        sb.AppendLine("SELECT citus_rebalance_start(rebalance_strategy => 'by_disk_size');");
        return sb.ToString().TrimEnd();
    }

    private static string BuildPgPartmanDdl(
        string schema,
        string distCol,
        int shardCount,
        int fillfactor,
        double scaleFactor,
        int costLimit,
        long freezeMaxAge)
    {
        var sb = new StringBuilder();
        sb.AppendLine("-- Hydra PG v3.0 // Native PostgreSQL HASH Partitioning + pg_partman + MVCC Tuning");
        sb.AppendLine("CREATE SCHEMA IF NOT EXISTS partman;");
        sb.AppendLine("CREATE EXTENSION IF NOT EXISTS pg_partman SCHEMA partman;");
        sb.AppendLine($"CREATE SCHEMA IF NOT EXISTS {schema};");
        sb.AppendLine();
        sb.AppendLine($"CREATE TABLE IF NOT EXISTS {schema}.orders_partitioned (");
        sb.AppendLine($"  {distCol} TEXT NOT NULL,");
        sb.AppendLine("  order_id BIGINT NOT NULL,");
        sb.AppendLine("  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),");
        sb.AppendLine("  payload_cents BIGINT NOT NULL,");
        sb.AppendLine($"  PRIMARY KEY ({distCol}, order_id)");
        sb.AppendLine($") PARTITION BY HASH ({distCol});");
        sb.AppendLine();
        for (int i = 0; i < shardCount; i++)
        {
            sb.AppendLine($"CREATE TABLE IF NOT EXISTS {schema}.orders_p{i:D2} PARTITION OF {schema}.orders_partitioned");
            sb.AppendLine($"  FOR VALUES WITH (MODULUS {shardCount}, REMAINDER {i})");
            sb.AppendLine($"  WITH (fillfactor = {fillfactor}, autovacuum_vacuum_scale_factor = {scaleFactor:F3}, autovacuum_vacuum_cost_limit = {costLimit}, autovacuum_freeze_max_age = {freezeMaxAge});");
        }
        sb.AppendLine();
        sb.AppendLine("-- Time-series audit log managed automatically by pg_partman");
        sb.AppendLine($"CREATE TABLE IF NOT EXISTS {schema}.wal_audit_events (");
        sb.AppendLine("  event_id BIGSERIAL,");
        sb.AppendLine("  created_at TIMESTAMPTZ NOT NULL,");
        sb.AppendLine("  shard_id TEXT NOT NULL,");
        sb.AppendLine("  PRIMARY KEY (created_at, event_id)");
        sb.AppendLine(") PARTITION BY RANGE (created_at);");
        sb.AppendLine();
        sb.AppendLine($"SELECT partman.create_parent(");
        sb.AppendLine($"  p_parent_table => '{schema}.wal_audit_events',");
        sb.AppendLine("  p_control => 'created_at',");
        sb.AppendLine("  p_interval => '1 day',");
        sb.AppendLine("  p_premake => 7");
        sb.AppendLine(");");
        return sb.ToString().TrimEnd();
    }

    private static string BuildLogicalSplitRunbook(string schema, string distCol, string hotShardId, int shardCount)
    {
        var sb = new StringBuilder();
        sb.AppendLine($"-- Hydra PG v3.0 // Zero-Downtime Logical Replication Split-Shard Runbook ({hotShardId})");
        sb.AppendLine("-- Phase 1: Source hot shard publication & replication slot (wal_level = logical)");
        sb.AppendLine($"CREATE PUBLICATION hydra_pub_{hotShardId} FOR TABLE {schema}.orders, {schema}.order_items;");
        sb.AppendLine($"SELECT pg_create_logical_replication_slot('hydra_slot_{hotShardId}_split', 'pgoutput');");
        sb.AppendLine();
        sb.AppendLine($"-- Phase 2: Target split shard subscription (expanding ring from {shardCount} shards)");
        sb.AppendLine($"CREATE SUBSCRIPTION hydra_sub_{hotShardId}_split");
        sb.AppendLine("  CONNECTION 'host=pg-shard-split.internal port=5432 dbname=hydra user=replicator sslmode=require'");
        sb.AppendLine($"  PUBLICATION hydra_pub_{hotShardId}");
        sb.AppendLine($"  WITH (copy_data = true, create_slot = false, slot_name = 'hydra_slot_{hotShardId}_split', streaming = parallel);");
        sb.AppendLine();
        sb.AppendLine("-- Phase 3: Verify WAL logical replication lag < 50ms prior to atomic cutover");
        sb.AppendLine("SELECT application_name, state, write_lag, flush_lag, replay_lag,");
        sb.AppendLine("       pg_wal_lsn_diff(pg_current_wal_lsn(), replay_lsn) AS lag_bytes");
        sb.AppendLine("FROM pg_stat_replication;");
        sb.AppendLine();
        sb.AppendLine($"-- Phase 4: Atomic router table cutover on distribution key '{distCol}' (< 15ms metadata lock)");
        sb.AppendLine("BEGIN;");
        sb.AppendLine("  LOCK TABLE hydra_meta.shard_routing IN SHARE UPDATE EXCLUSIVE MODE;");
        sb.AppendLine($"  UPDATE hydra_meta.shard_routing SET active_ring_epoch = active_ring_epoch + 1 WHERE shard_id = '{hotShardId}';");
        sb.AppendLine("COMMIT;");
        return sb.ToString().TrimEnd();
    }

    private static string BuildFreezeHealthSql(string schema, long freezeMaxAge)
    {
        return
            $"-- XID Wraparound (2^31) & Dead-Tuple Bloat Telemetry Query\n" +
            $"SELECT c.relname AS table_name,\n" +
            $"       age(c.relfrozenxid) AS xid_age,\n" +
            $"       round(age(c.relfrozenxid)::numeric / 2147483648 * 100, 2) AS pct_towards_wraparound,\n" +
            $"       s.n_live_tup, s.n_dead_tup,\n" +
            $"       round(s.n_dead_tup::numeric / GREATEST(s.n_live_tup + s.n_dead_tup, 1) * 100, 2) AS dead_bloat_pct\n" +
            $"FROM pg_class c\n" +
            $"JOIN pg_namespace n ON n.oid = c.relnamespace\n" +
            $"JOIN pg_stat_user_tables s ON s.relid = c.oid\n" +
            $"WHERE n.nspname = '{schema}' AND c.relkind = 'r'\n" +
            $"  AND age(c.relfrozenxid) > {freezeMaxAge / 2}\n" +
            $"ORDER BY age(c.relfrozenxid) DESC;";
    }

    private static string SanitizeIdentifier(string? value, string fallback)
    {
        if (string.IsNullOrWhiteSpace(value))
        {
            return fallback;
        }

        var sb = new StringBuilder(value.Length);
        foreach (char c in value.Trim())
        {
            if (char.IsAsciiLetterOrDigit(c) || c == '_')
            {
                sb.Append(char.ToLowerInvariant(c));
            }
        }

        if (sb.Length == 0 || char.IsAsciiDigit(sb[0]))
        {
            return fallback;
        }

        return sb.ToString();
    }

    private static void ValidateRequest(DdlExportRequest request)
    {
        if (request.ShardCount is < ConsistentHashRing.MinShards or > ConsistentHashRing.MaxShards)
        {
            throw new ArgumentOutOfRangeException(nameof(request.ShardCount), "ShardCount must be between 4 and 16.");
        }
        if (request.HotShardIndex < 1 || request.HotShardIndex > request.ShardCount)
        {
            throw new ArgumentOutOfRangeException(nameof(request.HotShardIndex), "HotShardIndex must be between 1 and ShardCount.");
        }
        if (request.PageFillfactor is < 50 or > 100)
        {
            throw new ArgumentOutOfRangeException(nameof(request.PageFillfactor), "PageFillfactor must be between 50 and 100.");
        }
        if (request.AutovacuumScaleFactor is < 0.005 or > 0.5)
        {
            throw new ArgumentOutOfRangeException(nameof(request.AutovacuumScaleFactor), "AutovacuumScaleFactor must be between 0.005 and 0.5.");
        }
    }
}
