import type {
  HashRingAlgorithm,
  KeyPlacementResult,
  MigrationComparisonRequest,
  MigrationComparisonResult,
  RingVnode,
} from "./types";

export const MIN_SHARDS = 4;
export const MAX_SHARDS = 16;
export const MIN_VNODES = 16;
export const MAX_VNODES = 512;
export const RING_SPACE = 4_294_967_296; // 2^32

const textEncoder = new TextEncoder();

const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

export function roundTo(value: number, decimals: number): number {
  const factor = Math.pow(10, decimals);
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

export function computeFnv1a32(input: string): number {
  const bytes = textEncoder.encode(input);
  let hash = 0x811c9dc5;
  for (let i = 0; i < bytes.length; i++) {
    hash ^= bytes[i];
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

function rotr(value: number, bits: number): number {
  return (value >>> bits) | (value << (32 - bits));
}

function computeSha256Words(input: string): readonly [number, number] {
  const bytes = textEncoder.encode(input);
  const bitLen = bytes.length * 8;
  const paddedLen = Math.ceil((bytes.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(bytes);
  padded[bytes.length] = 0x80;

  const view = new DataView(padded.buffer);
  const highBits = Math.floor(bitLen / 0x100000000);
  const lowBits = bitLen >>> 0;
  view.setUint32(paddedLen - 8, highBits, false);
  view.setUint32(paddedLen - 4, lowBits, false);

  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;

  const w = new Uint32Array(64);

  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i++) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }

    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    let f = h5;
    let g = h6;
    let h = h7;

    for (let i = 0; i < 64; i++) {
      const s1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + s1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const s0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (s0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
    h5 = (h5 + f) >>> 0;
    h6 = (h6 + g) >>> 0;
    h7 = (h7 + h) >>> 0;
  }

  return [h0 >>> 0, h1 >>> 0];
}

export function computeSha256Uint32(input: string): number {
  return computeSha256Words(input)[0];
}

export function computeSha256Uint64(input: string): bigint {
  const [hi, lo] = computeSha256Words(input);
  return (BigInt(hi) << 32n) | BigInt(lo);
}

const UINT64_MASK = 0xffffffffffffffffn;
const JUMP_HASH_MULT = 2862933555777941757n;

/**
 * Lamping & Veach (2014) Jump Consistent Hash: O(ln N) zero-memory minimal key relocation.
 */
export function computeJumpConsistentHash(key64: bigint, numBuckets: number): number {
  if (numBuckets < 1) {
    throw new RangeError("NumBuckets must be >= 1.");
  }
  let key = key64 & UINT64_MASK;
  let b = -1;
  let j = 0;
  while (j < numBuckets) {
    b = j;
    key = (key * JUMP_HASH_MULT + 1n) & UINT64_MASK;
    const denom = Number((key >> 33n) + 1n);
    j = Math.floor((b + 1) * (2_147_483_648.0 / denom));
  }
  return b;
}

export function hashKeyToUint32(key: string, algorithm: HashRingAlgorithm): number {
  return algorithm === "FNV1A" ? computeFnv1a32(key) : computeSha256Uint32(key);
}

export function buildShardIds(shardCount: number): string[] {
  if (shardCount < MIN_SHARDS || shardCount > MAX_SHARDS) {
    throw new RangeError(`ShardCount must be between ${MIN_SHARDS} and ${MAX_SHARDS}.`);
  }
  const ids: string[] = [];
  for (let i = 1; i <= shardCount; i++) {
    ids.push(`shard-${String(i).padStart(2, "0")}`);
  }
  return ids;
}

export function computeHooverSkewPct(loadSharePercentages: number[]): number {
  if (loadSharePercentages.length <= 1) return 0;
  const ideal = 100 / loadSharePercentages.length;
  let sumAbsDev = 0;
  for (let i = 0; i < loadSharePercentages.length; i++) {
    sumAbsDev += Math.abs(loadSharePercentages[i] - ideal);
  }
  return roundTo(0.5 * sumAbsDev, 2);
}

export function computeGiniSkewCoefficient(values: number[]): number {
  const n = values.length;
  if (n <= 1) return 0;

  const sorted: number[] = new Array(n);
  let total = 0;
  for (let i = 0; i < n; i++) {
    const v = Math.max(0, values[i]);
    sorted[i] = v;
    total += v;
  }
  if (total <= 0) return 0;

  sorted.sort((a, b) => a - b);
  let weightedSum = 0;
  for (let i = 0; i < n; i++) {
    weightedSum += (2 * (i + 1) - n - 1) * sorted[i];
  }
  const gini = Math.min(1, Math.max(0, weightedSum / (n * total)));
  return roundTo(gini, 4);
}

export class ConsistentHashRing {
  public readonly algorithm: HashRingAlgorithm;
  public readonly vnodesPerShard: number;
  public readonly shards: string[];
  public readonly vnodes: RingVnode[];

  constructor(
    shardIds: string[],
    vnodesPerShard = 128,
    algorithm: HashRingAlgorithm = "SHA256"
  ) {
    if (vnodesPerShard < MIN_VNODES || vnodesPerShard > MAX_VNODES) {
      throw new RangeError(`VnodesPerShard must be between ${MIN_VNODES} and ${MAX_VNODES}.`);
    }

    const unique = Array.from(new Set(shardIds.filter((s) => s.trim().length > 0))).sort((a, b) =>
      a < b ? -1 : a > b ? 1 : 0
    );
    if (unique.length === 0) {
      throw new Error("At least one shard ID is required.");
    }

    this.algorithm = algorithm;
    this.vnodesPerShard = vnodesPerShard;
    this.shards = unique;

    const ring: RingVnode[] = [];
    for (const shardId of unique) {
      for (let v = 0; v < vnodesPerShard; v++) {
        const label = `${shardId}#vn-${String(v).padStart(3, "0")}`;
        const token = hashKeyToUint32(label, algorithm);
        const ringAngleDeg = roundTo((token / RING_SPACE) * 360, 4);
        ring.push({ token, shardId, vnodeIndex: v, ringAngleDeg });
      }
    }

    ring.sort((a, b) => {
      if (a.token !== b.token) return a.token - b.token;
      if (a.shardId !== b.shardId) return a.shardId < b.shardId ? -1 : 1;
      return a.vnodeIndex - b.vnodeIndex;
    });

    this.vnodes = ring;
  }

  public resolveKey(key: string): KeyPlacementResult {
    if (!key) {
      throw new Error("Partition key cannot be empty.");
    }
    const keyHash = hashKeyToUint32(key, this.algorithm);
    let lo = 0;
    let hi = this.vnodes.length - 1;
    let idx = 0;

    while (lo <= hi) {
      const mid = lo + ((hi - lo) >> 1);
      if (this.vnodes[mid].token >= keyHash) {
        idx = mid;
        hi = mid - 1;
      } else {
        lo = mid + 1;
      }
    }

    if (this.vnodes[idx].token < keyHash) {
      idx = 0;
    }

    const matched = this.vnodes[idx];
    const ringAngleDeg = roundTo((keyHash / RING_SPACE) * 360, 4);
    return {
      key,
      keyHash,
      shardId: matched.shardId,
      matchedVnodeToken: matched.token,
      vnodeIndex: matched.vnodeIndex,
      ringAngleDeg,
    };
  }

  public computeOwnershipPercentages(): Record<string, number> {
    const arcTotals: Record<string, number> = {};
    for (const shardId of this.shards) {
      arcTotals[shardId] = 0;
    }

    const count = this.vnodes.length;
    for (let i = 0; i < count; i++) {
      const current = this.vnodes[i].token;
      const prev = i === 0 ? this.vnodes[count - 1].token : this.vnodes[i - 1].token;
      const span = i === 0 ? RING_SPACE - prev + current : current - prev;
      arcTotals[this.vnodes[i].shardId] += span;
    }

    const result: Record<string, number> = {};
    for (const shardId of this.shards) {
      result[shardId] = roundTo((arcTotals[shardId] / RING_SPACE) * 100, 2);
    }
    return result;
  }

  public static countMovedKeys(
    before: ConsistentHashRing,
    after: ConsistentHashRing,
    keys: string[]
  ): number {
    let moved = 0;
    for (let i = 0; i < keys.length; i++) {
      if (before.resolveKey(keys[i]).shardId !== after.resolveKey(keys[i]).shardId) {
        moved++;
      }
    }
    return moved;
  }
}

export const DEFAULT_MIGRATION_COMPARISON_REQUEST: MigrationComparisonRequest = {
  shardsBefore: 6,
  shardsAfter: 8,
  vnodesPerShard: 128,
  hashAlgorithm: "SHA256",
  sampleKeyCount: 2048,
};

export function compareMigrationRatios(
  partial: Partial<MigrationComparisonRequest> = {}
): MigrationComparisonResult {
  const req: MigrationComparisonRequest = {
    ...DEFAULT_MIGRATION_COMPARISON_REQUEST,
    ...partial,
  };
  if (req.shardsBefore < MIN_SHARDS || req.shardsBefore > MAX_SHARDS) {
    throw new RangeError("ShardsBefore must be between 4 and 16.");
  }
  if (req.shardsAfter < MIN_SHARDS || req.shardsAfter > MAX_SHARDS) {
    throw new RangeError("ShardsAfter must be between 4 and 16.");
  }
  if (req.vnodesPerShard < MIN_VNODES || req.vnodesPerShard > MAX_VNODES) {
    throw new RangeError("VnodesPerShard must be between 16 and 512.");
  }
  if (req.sampleKeyCount < 64 || req.sampleKeyCount > 50_000) {
    throw new RangeError("SampleKeyCount must be between 64 and 50,000.");
  }

  const ringBefore = new ConsistentHashRing(
    buildShardIds(req.shardsBefore),
    req.vnodesPerShard,
    req.hashAlgorithm
  );
  const ringAfter = new ConsistentHashRing(
    buildShardIds(req.shardsAfter),
    req.vnodesPerShard,
    req.hashAlgorithm
  );

  let moduloMovedKeys = 0;
  let consistentRingMovedKeys = 0;
  let jumpHashMovedKeys = 0;

  for (let i = 0; i < req.sampleKeyCount; i++) {
    const key = `tenant-mig-${String(i).padStart(5, "0")}`;
    const h32 = hashKeyToUint32(key, req.hashAlgorithm);
    if (h32 % req.shardsBefore !== h32 % req.shardsAfter) {
      moduloMovedKeys++;
    }
    if (ringBefore.resolveKey(key).shardId !== ringAfter.resolveKey(key).shardId) {
      consistentRingMovedKeys++;
    }
    const h64 = computeSha256Uint64(key);
    if (
      computeJumpConsistentHash(h64, req.shardsBefore) !==
      computeJumpConsistentHash(h64, req.shardsAfter)
    ) {
      jumpHashMovedKeys++;
    }
  }

  const denom = req.sampleKeyCount;
  const theoreticalOptimalMovedPct = roundTo(
    (Math.abs(req.shardsAfter - req.shardsBefore) / Math.max(req.shardsBefore, req.shardsAfter)) *
      100,
    2
  );

  return {
    shardsBefore: req.shardsBefore,
    shardsAfter: req.shardsAfter,
    vnodesPerShard: req.vnodesPerShard,
    hashAlgorithm: req.hashAlgorithm,
    sampleKeyCount: req.sampleKeyCount,
    moduloMovedKeys,
    moduloMovedPct: roundTo((moduloMovedKeys / denom) * 100, 2),
    consistentRingMovedKeys,
    consistentRingMovedPct: roundTo((consistentRingMovedKeys / denom) * 100, 2),
    jumpHashMovedKeys,
    jumpHashMovedPct: roundTo((jumpHashMovedKeys / denom) * 100, 2),
    theoreticalOptimalMovedPct,
  };
}
