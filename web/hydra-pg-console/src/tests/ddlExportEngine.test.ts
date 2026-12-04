import { describe, expect, it } from "vitest";
import { exportClusterDdl } from "../engine";

describe("DdlExportEngine (TS Twin)", () => {
  it("exports Citus DDL with co-location and shard_count configuration", () => {
    const res = exportClusterDdl({ shardCount: 8, pageFillfactor: 80 });
    expect(res.engineVersion).toBe("3.0.0");
    expect(res.citusDdl).toContain("SET citus.shard_count = 8;");
    expect(res.citusDdl).toContain("create_distributed_table('hydra_core.orders', 'tenant_id')");
    expect(res.citusDdl).toContain("colocate_with => 'hydra_core.orders'");
    expect(res.citusDdl).toContain("create_reference_table('hydra_core.product_catalog')");
  });

  it("exports Native pg_partman DDL with exact MODULUS/REMAINDER hash partitions", () => {
    const res = exportClusterDdl({ shardCount: 6, pageFillfactor: 85 });
    for (let i = 0; i < 6; i++) {
      expect(res.pgPartmanDdl).toContain(`MODULUS 6, REMAINDER ${i}`);
    }
    expect(res.pgPartmanDdl).toContain("partman.create_parent");
    expect(res.pgPartmanDdl).toContain("fillfactor = 85");
  });

  it("exports Logical Replication Split-Shard Runbook targeting hot shard", () => {
    const res = exportClusterDdl({ shardCount: 8, hotShardIndex: 3 });
    expect(res.logicalSplitRunbookSql).toContain("hydra_pub_shard_03");
    expect(res.logicalSplitRunbookSql).toContain("'pgoutput'");
    expect(res.logicalSplitRunbookSql).toContain("pg_wal_lsn_diff");
  });

  it("exports 2^31 XID wraparound monitoring SQL", () => {
    const res = exportClusterDdl();
    expect(res.healthCheckSql).toContain("2147483648");
    expect(res.healthCheckSql).toContain("age(c.relfrozenxid)");
  });

  it("sanitizes unsafe SQL identifiers against injection characters", () => {
    const res = exportClusterDdl({
      schemaName: "prod; DROP TABLE users;--",
      distributionColumn: "tenant_id' OR '1'='1",
    });
    expect(res.schemaName).not.toContain(";");
    expect(res.schemaName).not.toContain("'");
    expect(res.citusDdl).not.toContain("DROP TABLE");
  });

  it("rejects out-of-range shardCount or fillfactor", () => {
    expect(() => exportClusterDdl({ shardCount: 3 })).toThrow(RangeError);
    expect(() => exportClusterDdl({ pageFillfactor: 30 })).toThrow(RangeError);
  });
});
