# ADR-001: Consistent-Hash Virtual-Node Ring & Zero-Downtime Hot-Tenant Shard Splitting

- **Status:** Accepted
- **Date:** 2026-12-04
- **Component:** `HydraPg.Core` / `web/hydra-pg-console`

## Context

Multi-tenant PostgreSQL clusters sharded by simple `hash(tenant_id) % N` suffer two operational failure modes at scale:

1. **Catastrophic Resharding Storm:** Expanding a cluster from `N` to `N + 2` shards remaps nearly `100%` of keys under modulo hashing, saturating WAL I/O and forcing long read-only maintenance windows.
2. **Noisy-Neighbor / Hot-Tenant Skew:** In enterprise SaaS and retail workloads (e.g., 700+ store tenants alongside SMB tenants), a single enterprise tenant frequently generates `75%-85%` of cluster write IOPS. Standard consistent hashing alone still pins 100% of that tenant's writes to one shard (`shard-03`), causing CPU saturation, vacuum lag, and `~68%` Hoover imbalance.

## Decision

1. **128 Virtual Nodes per Physical Shard (`4..16` Shards):**
   Each physical PostgreSQL shard (`shard-01..shard-NN`) registers `128` deterministic virtual nodes (`shard-XX#vn-000..127`) onto a `2^32` unsigned ring using **SHA-256** (first 4 big-endian bytes) or **FNV-1a 32-bit**. Adding a shard relocates only `~1/N` of baseline tenant keys while holding natural arc imbalance under `5%`.
2. **Salted Sub-Bucket Fanout for Hot Tenants:**
   When Hoover Skew exceeds SLA thresholds (e.g., Shard #03 spiking to `85%` load / `68%` Hoover skew), Hydra splits the hot tenant's keyspace into deterministic salted sub-buckets (`tenant-enterprise-hot#b000..b1023`) while provisioning split target shards (`6 -> 8`). Routing the salted buckets across the expanded `128`-vnode ring collapses Hoover skew from `~68%` down to `~4%`.
3. **Zero-Downtime `pgoutput` Logical Replication Cutover:**
   Migration executes in five non-blocking stages:
   - `pg_create_logical_replication_slot(..., 'pgoutput')`
   - Repeatable-read `COPY ... WITH (FORMAT binary)` initial slice sync
   - Continuous WAL delta streaming until `pg_wal_lsn_diff` lag drops below `50 ms`
   - Atomic coordinator routing metadata swap (`SHARE UPDATE EXCLUSIVE`, `< 15 ms` lock, `0 ms` downtime)
   - Slice reclamation and `VACUUM (ANALYZE)`

## Consequences

- **Positive:** Predictable sub-20ms atomic cutovers, deterministic cross-runtime placement parity between `.NET 10` and browser TypeScript, and elimination of noisy-neighbor write hot spots.
- **Trade-off:** Salted enterprise tenants require scatter-gather or tenant-bucket-aware queries across their sub-buckets for cross-bucket aggregates; point lookups remain single-shard `O(log(S * V))`.
