# HYDRA PG v3.0 — Distributed PostgreSQL Sharding, Consistent-Hash Rebalancer & MVCC Autovacuum Freeze Lab

[![CI & GitHub Pages Deploy](https://github.com/tvt987/hydra-pg-sharding/actions/workflows/ci-and-deploy.yml/badge.svg)](https://github.com/tvt987/hydra-pg-sharding/actions/workflows/ci-and-deploy.yml)

**Live Interactive Console:** [https://tvt987.github.io/hydra-pg-sharding/](https://tvt987.github.io/hydra-pg-sharding/)

Hydra PG v3.0 is a full-stack distributed database systems engineering workbench pairing a **.NET 10 Minimal API** (`HydraPg.Core` + `HydraPg.Api`) with an exact deterministic **TypeScript + Three.js** browser twin (`web/hydra-pg-console`), built for inspecting and stress-testing PostgreSQL horizontal sharding, zero-downtime hot-tenant shard splitting, MVCC tuple bloat, `2^31` XID wraparound freeze thresholds, and distributed SQL query planning.

## Architecture Highlights

1. **Consistent-Hash Virtual-Node Shard Ring (`4..16` Shards × `128` Vnodes)**
   - Bit-for-bit deterministic **SHA-256 (32-bit)** and **FNV-1a (32-bit)** ring placement across `.NET 10` and browser TypeScript.
   - `O(log(S * V))` clockwise binary search lookup with wrap-around arc ownership and Hoover Inequality Skew metrics.
2. **Hot-Tenant Split-Shard Zero-Downtime Rebalancer**
   - Injects realistic **85% hot-tenant skew spikes** on `shard-03` (`~68%` Hoover skew) and runs salted sub-bucket splitting + `pgoutput` logical replication rebalance (`~68% -> ~4%` skew, `0 ms` downtime, `< 15 ms` atomic coordinator lock).
   - Interactive **Three.js 3D Distributed PostgreSQL Shard Ring & Tuple-Bloat Vault** with `RING / HOT SHARD / TOP` camera presets, crimson hot-shard swell animation, and glowing cyan WAL logical-replication particle streams (with clean SVG fallback).
3. **PostgreSQL MVCC Tuple-Version & `2^31` XID Wraparound Freeze Simulator**
   - Models 8 KB heap pages (`BLCKSZ = 8192`), `fillfactor` HOT (Heap-Only Tuple) update ratios, `autovacuum_vacuum_scale_factor`, `autovacuum_vacuum_cost_limit` throttling, I/O amplification, and `age(relfrozenxid)` trajectory against the `2,147,483,648` (`2^31`) wraparound limit and `2,144,483,648` forced shutdown boundary.
4. **Distributed SQL Query Planner (`Co-Located` vs `Scatter-Gather`)**
   - Benchmarks single-shard co-located joins (`~1.80 ms`, `0 KB` shuffle) against mismatched-key scatter-gather broadcasts (`~44.0 ms`, `N * (N - 1)` mesh links) with authentic `EXPLAIN (ANALYZE, BUFFERS, VERBOSE)` execution trees.
5. **Production DDL Export (`Citus` + Native `pg_partman` + Logical Split Runbook)**
   - Synchronized SQL generator with identifier sanitization, 1-click `.sql` download, and JSON Cluster Audit export.
6. **Cleanroom Postgres Ivory Daylight UI & Security**
   - Full bilingual **EN / VI** support across all 4 workbench tabs.
   - Strict OWASP Content Security Policy (`script-src 'self'; object-src 'none'`), zero `innerHTML`/`eval`, `React.lazy` + `Suspense` + Vite `manualChunks`.

## REST API Endpoints (`.NET 10` Minimal API)

| Method | Endpoint | Purpose |
| --- | --- | --- |
| `GET` | `/health` | Service health + deterministic consistent-hash ring self-check |
| `POST` | `/api/v1/shards/rebalance` | Hot-tenant split-shard simulation, exact keys moved, WAL lag ms |
| `POST` | `/api/v1/mvcc/simulate-vacuum` | MVCC bloat sawtooth trajectory, HOT ratio, `2^31` XID wraparound risk |
| `POST` | `/api/v1/planner/explain` | Co-located vs Scatter-Gather latency breakdown & `EXPLAIN ANALYZE` |
| `POST` | `/api/v1/cluster/export-ddl` | Production Citus, `pg_partman`, logical replication & XID health SQL |

Full OpenAPI 3.1 specification: [`openapi/openapi.yaml`](openapi/openapi.yaml).

## Architecture Decision Records

- [`docs/ADR-001-ConsistentHash-Tenant-Shard-Splitting.md`](docs/ADR-001-ConsistentHash-Tenant-Shard-Splitting.md)
- [`docs/ADR-002-MVCC-Autovacuum-XID-Freeze.md`](docs/ADR-002-MVCC-Autovacuum-XID-Freeze.md)

## Quickstart & Local Verification

### Backend (`.NET 10` — `TreatWarningsAsErrors=true`)
```bash
cd services/hydra-pg-dotnet
dotnet test HydraPg.sln -c Release --nologo
dotnet run --project src/HydraPg.Api/HydraPg.Api.csproj
```

### Frontend (`React 18 + TypeScript + Three.js + Vite`)
```bash
cd web/hydra-pg-console
npm ci
npm test
npm run build
npm run dev
```

### Container Stack
```bash
docker compose up --build
```
