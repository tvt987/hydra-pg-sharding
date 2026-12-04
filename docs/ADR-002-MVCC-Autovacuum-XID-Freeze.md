# ADR-002: PostgreSQL MVCC Tuple Bloat Control & 2^31 XID Wraparound Freeze Protection

- **Status:** Accepted
- **Date:** 2026-12-04
- **Component:** `MvccVacuumSimulator` / `TabMvccLab`

## Context

PostgreSQL implements Multi-Version Concurrency Control (MVCC) by writing new row versions into 8 KB heap pages (`BLCKSZ = 8192`) and marking superseded tuples dead (`t_xmax`) rather than mutating rows in place. Under high-throughput `UPDATE` workloads on hot shards:

1. **Non-HOT Update Amplification:** At the default `fillfactor = 100`, pages fill completely, preventing Heap-Only Tuple (HOT) updates. Every `UPDATE` must spill to a new heap page and update every secondary B-Tree index, causing `2x-3.5x` I/O amplification and rapid dead-tuple bloat.
2. **Delayed Autovacuum & Cost Throttling:** PostgreSQL's default `autovacuum_vacuum_scale_factor = 0.20` waits until `20%` of a 12M-row table (2.4M tuples) is dead before triggering, while `autovacuum_vacuum_cost_limit = 200` throttles I/O reclamation so heavily that vacuum falls permanently behind high-write shards.
3. **32-Bit Transaction ID (`XID`) Wraparound Catastrophe:** PostgreSQL tracks tuple visibility with 32-bit XIDs in modular arithmetic (`2^31 = 2,147,483,648` future/past horizon). If `age(relfrozenxid)` approaches `2^31 - 3,000,000` (`2,144,483,648`), PostgreSQL forcibly refuses all write transactions to prevent silent data loss.

## Decision

1. **Per-Table `fillfactor = 80` on Write-Heavy Shards:**
   Reserving `20%` free space (~1,633 bytes per 8 KB page) unlocks `60%-90%` in-page HOT update eligibility, allowing fast opportunistic in-page pruning and cutting secondary index write churn dramatically.
2. **Aggressive Large-Table Autovacuum Budgets:**
   For tables exceeding 1M live tuples, lower `autovacuum_vacuum_scale_factor` from `0.20` to `0.02` and raise `autovacuum_vacuum_cost_limit` from `200` to `2000`, keeping dead-tuple bloat tightly bounded in a shallow sawtooth profile.
3. **Continuous `relfrozenxid` Horizon Monitoring & Proactive Freeze:**
   Track `age(c.relfrozenxid) / 2147483648` across all shards with four explicit risk tiers (`SAFE`, `ADVISORY`, `ANTI_WRAPAROUND_ACTIVE` >= `autovacuum_freeze_max_age`, `WRAPAROUND_EMERGENCY` >= `1.8B` or `< 6h` to forced shutdown) and emit automated `ALTER TABLE` + `VACUUM (FREEZE, VERBOSE, ANALYZE)` remediation commands.

## Consequences

- **Positive:** Eliminates emergency single-user mode outages, stabilizes heap p99 scan latency, and prevents runaway disk bloat on hot shards.
- **Trade-off:** Lowering `fillfactor` to `80` increases initial baseline heap footprint by `~25%` in exchange for dramatically lower steady-state bloat and index write amplification.
