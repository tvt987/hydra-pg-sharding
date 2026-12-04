import { describe, expect, it } from "vitest";
import {
  simulateMvccVacuum,
  XID_EMERGENCY_SHUTDOWN_THRESHOLD,
  XID_WRAPAROUND_LIMIT,
} from "../engine";

describe("MvccVacuumSimulator (TS Twin)", () => {
  it("boosts HOT update ratio dramatically at fillfactor=80 vs fillfactor=100", () => {
    const packed = simulateMvccVacuum({ pageFillfactor: 100 });
    const tuned = simulateMvccVacuum({ pageFillfactor: 80 });
    expect(packed.hotUpdateRatioPct).toBe(4);
    expect(tuned.hotUpdateRatioPct).toBeGreaterThan(55);
    expect(tuned.ioAmplificationFactor).toBeLessThan(packed.ioAmplificationFactor);
  });

  it("reduces peak dead-tuple bloat when autovacuum scale_factor and cost_limit are tuned", () => {
    const def = simulateMvccVacuum({
      pageFillfactor: 100,
      autovacuumScaleFactor: 0.2,
      autovacuumVacuumCostLimit: 200,
    });
    const tuned = simulateMvccVacuum({
      pageFillfactor: 80,
      autovacuumScaleFactor: 0.02,
      autovacuumVacuumCostLimit: 2000,
    });
    expect(tuned.peakDeadTupleBloatPct).toBeLessThan(def.peakDeadTupleBloatPct);
    expect(tuned.vacuumLagging).toBe(false);
    expect(tuned.vacuumCyclesCompleted).toBeGreaterThan(0);
  });

  it("detects lagging autovacuum under heavy writes with default cost limit", () => {
    const overloaded = simulateMvccVacuum({
      updatesPerSec: 12_000,
      deletesPerSec: 2_000,
      pageFillfactor: 100,
      autovacuumScaleFactor: 0.05,
      autovacuumVacuumCostLimit: 200,
    });
    expect(overloaded.vacuumLagging).toBe(true);
    expect(overloaded.peakDeadTupleBloatPct).toBeGreaterThan(20);
  });

  it("enforces PostgreSQL 2^31 XID wraparound and 3M safety shutdown constants", () => {
    const res = simulateMvccVacuum();
    expect(res.xidWraparoundLimit).toBe(2_147_483_648);
    expect(res.xidEmergencyShutdownThreshold).toBe(2_144_483_648);
    expect(XID_WRAPAROUND_LIMIT).toBe(2_147_483_648);
    expect(XID_EMERGENCY_SHUTDOWN_THRESHOLD).toBe(2_144_483_648);
  });

  it("classifies SAFE, ADVISORY, ANTI_WRAPAROUND_ACTIVE, and WRAPAROUND_EMERGENCY accurately", () => {
    expect(simulateMvccVacuum({ currentTableAgeXids: 50_000_000 }).xidRiskLevel).toBe("SAFE");
    expect(simulateMvccVacuum({ currentTableAgeXids: 165_000_000 }).xidRiskLevel).toBe("ADVISORY");
    expect(simulateMvccVacuum({ currentTableAgeXids: 250_000_000 }).xidRiskLevel).toBe(
      "ANTI_WRAPAROUND_ACTIVE"
    );
    expect(simulateMvccVacuum({ currentTableAgeXids: 1_950_000_000 }).xidRiskLevel).toBe(
      "WRAPAROUND_EMERGENCY"
    );
  });

  it("generates VACUUM (FREEZE...) SQL under XID wraparound emergency", () => {
    const res = simulateMvccVacuum({ currentTableAgeXids: 1_900_000_000, xidsPerSec: 20_000 });
    expect(res.xidRiskLevel).toBe("WRAPAROUND_EMERGENCY");
    expect(res.recommendedAlterTableSql).toContain("VACUUM (FREEZE");
    expect(res.xidUtilizationPct).toBeGreaterThan(85);
  });

  it("emits exact half-hour trajectory points across horizon", () => {
    const res = simulateMvccVacuum({ horizonHours: 12 });
    expect(res.trajectory).toHaveLength(25);
    expect(res.trajectory[0].hour).toBe(0);
    expect(res.trajectory[24].hour).toBe(12);
  });

  it("resets table XID age via anti-wraparound freeze when vacuum keeps pace", () => {
    const res = simulateMvccVacuum({
      updatesPerSec: 500,
      deletesPerSec: 50,
      pageFillfactor: 80,
      autovacuumVacuumCostLimit: 2000,
      currentTableAgeXids: 198_000_000,
      xidsPerSec: 5_000,
      horizonHours: 6,
    });
    expect(res.vacuumLagging).toBe(false);
    expect(res.trajectory.some((p) => p.tableAgeXids <= 50_000_000)).toBe(true);
  });

  it("keeps heap size and I/O amplification physically bounded", () => {
    const res = simulateMvccVacuum();
    expect(res.liveHeapSizeMb).toBeGreaterThan(0);
    expect(res.peakTotalHeapSizeMb).toBeGreaterThanOrEqual(res.liveHeapSizeMb);
    expect(res.bloatWasteMb).toBeGreaterThanOrEqual(0);
    expect(res.ioAmplificationFactor).toBeGreaterThanOrEqual(1);
  });

  it("rejects out-of-range fillfactor and scale factor inputs", () => {
    expect(() => simulateMvccVacuum({ pageFillfactor: 40 })).toThrow(RangeError);
    expect(() => simulateMvccVacuum({ pageFillfactor: 105 })).toThrow(RangeError);
    expect(() => simulateMvccVacuum({ autovacuumScaleFactor: 0.9 })).toThrow(RangeError);
  });
});
