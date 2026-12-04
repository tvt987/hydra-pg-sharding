using System.Security.Cryptography;
using System.Text;

namespace HydraPg.Core;

public sealed class ConsistentHashRing
{
    public const int MinShards = 4;
    public const int MaxShards = 16;
    public const int MinVnodes = 16;
    public const int MaxVnodes = 512;
    public const double RingSpace = 4_294_967_296.0; // 2^32

    private readonly List<RingVnode> _ring;
    private readonly List<string> _shards;

    public HashRingAlgorithm Algorithm { get; }
    public int VnodesPerShard { get; }
    public IReadOnlyList<string> Shards => _shards;
    public IReadOnlyList<RingVnode> Vnodes => _ring;

    public ConsistentHashRing(
        IEnumerable<string> shardIds,
        int vnodesPerShard = 128,
        HashRingAlgorithm algorithm = HashRingAlgorithm.Sha256)
    {
        if (vnodesPerShard is < MinVnodes or > MaxVnodes)
        {
            throw new ArgumentOutOfRangeException(
                nameof(vnodesPerShard),
                $"VnodesPerShard must be between {MinVnodes} and {MaxVnodes}.");
        }

        _shards = shardIds
            .Where(static s => !string.IsNullOrWhiteSpace(s))
            .Distinct(StringComparer.Ordinal)
            .OrderBy(static s => s, StringComparer.Ordinal)
            .ToList();

        if (_shards.Count == 0)
        {
            throw new ArgumentException("At least one shard ID is required.", nameof(shardIds));
        }

        Algorithm = algorithm;
        VnodesPerShard = vnodesPerShard;
        _ring = new List<RingVnode>(_shards.Count * vnodesPerShard);

        foreach (var shardId in _shards)
        {
            for (int v = 0; v < vnodesPerShard; v++)
            {
                string label = $"{shardId}#vn-{v:D3}";
                uint token = HashKeyToUint32(label, algorithm);
                double angle = Math.Round((token / RingSpace) * 360.0, 4);
                _ring.Add(new RingVnode(token, shardId, v, angle));
            }
        }

        _ring.Sort(static (a, b) =>
        {
            int cmp = a.Token.CompareTo(b.Token);
            if (cmp != 0) return cmp;
            cmp = string.CompareOrdinal(a.ShardId, b.ShardId);
            return cmp != 0 ? cmp : a.VnodeIndex.CompareTo(b.VnodeIndex);
        });
    }

    public static IReadOnlyList<string> BuildShardIds(int shardCount)
    {
        if (shardCount is < MinShards or > MaxShards)
        {
            throw new ArgumentOutOfRangeException(
                nameof(shardCount),
                $"ShardCount must be between {MinShards} and {MaxShards}.");
        }

        var list = new List<string>(shardCount);
        for (int i = 1; i <= shardCount; i++)
        {
            list.Add($"shard-{i:D2}");
        }

        return list;
    }

    public static HashRingAlgorithm ParseAlgorithm(string? name)
    {
        if (string.IsNullOrWhiteSpace(name))
        {
            return HashRingAlgorithm.Sha256;
        }

        return name.Trim().ToUpperInvariant() switch
        {
            "SHA256" or "SHA-256" => HashRingAlgorithm.Sha256,
            "FNV1A" or "FNV-1A" or "FNV1A32" => HashRingAlgorithm.Fnv1a,
            _ => throw new ArgumentException($"Unsupported hash algorithm '{name}'. Use 'SHA256' or 'FNV1A'.")
        };
    }

    public static uint HashKeyToUint32(string key, HashRingAlgorithm algorithm)
    {
        byte[] bytes = Encoding.UTF8.GetBytes(key);
        return algorithm switch
        {
            HashRingAlgorithm.Fnv1a => ComputeFnv1a32(bytes),
            HashRingAlgorithm.Sha256 => ComputeSha256Uint32(bytes),
            _ => throw new ArgumentOutOfRangeException(nameof(algorithm))
        };
    }

    public static uint ComputeFnv1a32(ReadOnlySpan<byte> data)
    {
        const uint offsetBasis = 2_166_136_261u;
        const uint prime = 16_777_619u;
        uint hash = offsetBasis;
        unchecked
        {
            for (int i = 0; i < data.Length; i++)
            {
                hash ^= data[i];
                hash *= prime;
            }
        }
        return hash;
    }

    public static uint ComputeSha256Uint32(ReadOnlySpan<byte> data)
    {
        Span<byte> digest = stackalloc byte[32];
        SHA256.HashData(data, digest);
        return ((uint)digest[0] << 24)
            | ((uint)digest[1] << 16)
            | ((uint)digest[2] << 8)
            | digest[3];
    }

    public KeyPlacementResult ResolveKey(string key)
    {
        if (string.IsNullOrEmpty(key))
        {
            throw new ArgumentException("Partition key cannot be empty.", nameof(key));
        }

        uint keyHash = HashKeyToUint32(key, Algorithm);
        int lo = 0;
        int hi = _ring.Count - 1;
        int idx = 0;

        while (lo <= hi)
        {
            int mid = lo + ((hi - lo) >> 1);
            if (_ring[mid].Token >= keyHash)
            {
                idx = mid;
                hi = mid - 1;
            }
            else
            {
                lo = mid + 1;
            }
        }

        if (_ring[idx].Token < keyHash)
        {
            idx = 0;
        }

        RingVnode matched = _ring[idx];
        double angle = Math.Round((keyHash / RingSpace) * 360.0, 4);
        return new KeyPlacementResult(key, keyHash, matched.ShardId, matched.Token, matched.VnodeIndex, angle);
    }

    public IReadOnlyDictionary<string, double> ComputeOwnershipPercentages()
    {
        var arcTotals = _shards.ToDictionary(static s => s, static _ => 0.0, StringComparer.Ordinal);
        int count = _ring.Count;

        for (int i = 0; i < count; i++)
        {
            uint current = _ring[i].Token;
            uint prev = i == 0 ? _ring[count - 1].Token : _ring[i - 1].Token;
            double span = i == 0
                ? (RingSpace - prev) + current
                : (double)current - prev;

            arcTotals[_ring[i].ShardId] += span;
        }

        var result = new Dictionary<string, double>(_shards.Count, StringComparer.Ordinal);
        foreach (var kv in arcTotals)
        {
            result[kv.Key] = Math.Round((kv.Value / RingSpace) * 100.0, 2);
        }
        return result;
    }

    public static double ComputeHooverSkewPct(IReadOnlyList<double> loadSharePercentages)
    {
        if (loadSharePercentages.Count <= 1)
        {
            return 0.0;
        }

        double ideal = 100.0 / loadSharePercentages.Count;
        double sumAbsDev = 0.0;
        for (int i = 0; i < loadSharePercentages.Count; i++)
        {
            sumAbsDev += Math.Abs(loadSharePercentages[i] - ideal);
        }

        return Math.Round(0.5 * sumAbsDev, 2);
    }

    public static int CountMovedKeys(
        ConsistentHashRing before,
        ConsistentHashRing after,
        IReadOnlyList<string> keys)
    {
        int moved = 0;
        for (int i = 0; i < keys.Count; i++)
        {
            if (!string.Equals(before.ResolveKey(keys[i]).ShardId, after.ResolveKey(keys[i]).ShardId, StringComparison.Ordinal))
            {
                moved++;
            }
        }
        return moved;
    }
}
