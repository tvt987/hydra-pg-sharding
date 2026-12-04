import { describe, expect, it } from "vitest";
import {
  buildShardIds,
  computeFnv1a32,
  computeHooverSkewPct,
  computeSha256Uint32,
  ConsistentHashRing,
} from "../engine";

describe("ConsistentHashRing (TS Twin)", () => {
  it("computes canonical FNV-1a 32-bit test vectors", () => {
    expect(computeFnv1a32("")).toBe(0x811c9dc5);
    expect(computeFnv1a32("a")).toBe(0xe40c292c);
    expect(computeFnv1a32("foobar")).toBe(0xbf9cf968);
  });

  it("computes canonical SHA-256 first-word uint32 test vector for 'abc'", () => {
    expect(computeSha256Uint32("abc")).toBe(0xba7816bf);
  });

  it("computes SHA-256 empty string first-word vector 0xe3b0c442", () => {
    expect(computeSha256Uint32("")).toBe(0xe3b0c442);
  });

  it("builds formatted shard IDs across 4..16 range", () => {
    expect(buildShardIds(4)).toEqual(["shard-01", "shard-02", "shard-03", "shard-04"]);
    const s16 = buildShardIds(16);
    expect(s16).toHaveLength(16);
    expect(s16[15]).toBe("shard-16");
  });

  it("rejects shard counts outside 4..16", () => {
    expect(() => buildShardIds(3)).toThrow(RangeError);
    expect(() => buildShardIds(17)).toThrow(RangeError);
  });

  it("creates exact shardCount * 128 sorted virtual nodes", () => {
    const ring = new ConsistentHashRing(buildShardIds(8), 128, "SHA256");
    expect(ring.vnodes).toHaveLength(1024);
    for (let i = 1; i < ring.vnodes.length; i++) {
      expect(ring.vnodes[i - 1].token).toBeLessThanOrEqual(ring.vnodes[i].token);
    }
  });

  it("computes circular arc ownership summing to ~100% with low natural skew", () => {
    const ring = new ConsistentHashRing(buildShardIds(8), 128, "SHA256");
    const shares = ring.computeOwnershipPercentages();
    const total = Object.values(shares).reduce((acc, v) => acc + v, 0);
    expect(total).toBeGreaterThanOrEqual(99.9);
    expect(total).toBeLessThanOrEqual(100.1);
    expect(computeHooverSkewPct(Object.values(shares))).toBeLessThan(10);
  });

  it("resolves keys deterministically across SHA256 and FNV1A", () => {
    const shaRing = new ConsistentHashRing(buildShardIds(6), 128, "SHA256");
    const fnvRing = new ConsistentHashRing(buildShardIds(6), 128, "FNV1A");
    const p1 = shaRing.resolveKey("tenant-enterprise-001");
    const p2 = shaRing.resolveKey("tenant-enterprise-001");
    expect(p1).toEqual(p2);
    expect(p1.ringAngleDeg).toBeGreaterThanOrEqual(0);
    expect(p1.ringAngleDeg).toBeLessThanOrEqual(360);
    expect(fnvRing.resolveKey("tenant-enterprise-001").shardId).toMatch(/^shard-0[1-6]$/);
  });

  it("moves approximately 1/N keys when adding one shard", () => {
    const before = new ConsistentHashRing(buildShardIds(8), 128, "SHA256");
    const after = new ConsistentHashRing(buildShardIds(9), 128, "SHA256");
    const keys = Array.from({ length: 2000 }, (_, i) => `order-tenant-${String(i).padStart(5, "0")}`);
    const moved = ConsistentHashRing.countMovedKeys(before, after, keys);
    const pct = (moved / keys.length) * 100;
    expect(pct).toBeGreaterThan(7);
    expect(pct).toBeLessThan(16);
  });

  it("computes exact Hoover inequality skew index", () => {
    expect(computeHooverSkewPct([25, 25, 25, 25])).toBe(0);
    expect(computeHooverSkewPct([3, 3, 85, 3, 3, 3])).toBeCloseTo(68.33, 1);
  });

  it("rejects empty partition keys and invalid vnode counts", () => {
    const ring = new ConsistentHashRing(buildShardIds(4), 64);
    expect(() => ring.resolveKey("")).toThrow();
    expect(() => new ConsistentHashRing(buildShardIds(4), 8)).toThrow(RangeError);
    expect(() => new ConsistentHashRing(buildShardIds(4), 1024)).toThrow(RangeError);
  });
});
