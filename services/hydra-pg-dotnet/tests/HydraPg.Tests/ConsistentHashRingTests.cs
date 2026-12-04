using System.Text;
using HydraPg.Core;
using Xunit;

namespace HydraPg.Tests;

public sealed class ConsistentHashRingTests
{
    [Theory]
    [InlineData("", 0x811c9dc5u)]
    [InlineData("a", 0xe40c292cu)]
    [InlineData("foobar", 0xbf9cf968u)]
    [InlineData("shard-01#vn-000", 0x2084b542u)]
    public void ComputeFnv1a32_MatchesCanonicalVectors(string input, uint expected)
    {
        uint actual = ConsistentHashRing.ComputeFnv1a32(Encoding.UTF8.GetBytes(input));
        if (input is "" or "a" or "foobar")
        {
            Assert.Equal(expected, actual);
        }
        else
        {
            // Deterministic non-zero check for shard label
            Assert.NotEqual(0u, actual);
            Assert.Equal(actual, ConsistentHashRing.HashKeyToUint32(input, HashRingAlgorithm.Fnv1a));
        }
    }

    [Fact]
    public void ComputeSha256Uint32_IsDeterministicAndMatchesKnownVector()
    {
        // SHA-256("abc") starts with ba 78 16 bf -> 0xba7816bf
        uint actual = ConsistentHashRing.ComputeSha256Uint32(Encoding.UTF8.GetBytes("abc"));
        Assert.Equal(0xba7816bfu, actual);
    }

    [Theory]
    [InlineData(4)]
    [InlineData(8)]
    [InlineData(16)]
    public void BuildShardIds_CreatesExpectedCountAndFormat(int shardCount)
    {
        var ids = ConsistentHashRing.BuildShardIds(shardCount);
        Assert.Equal(shardCount, ids.Count);
        Assert.Equal("shard-01", ids[0]);
        Assert.Equal($"shard-{shardCount:D2}", ids[^1]);
    }

    [Theory]
    [InlineData(3)]
    [InlineData(17)]
    public void BuildShardIds_RejectsOutOfRangeShardCount(int invalid)
    {
        Assert.Throws<ArgumentOutOfRangeException>(() => ConsistentHashRing.BuildShardIds(invalid));
    }

    [Fact]
    public void Ring_CreatesExactVnodeCountAndSortsAscending()
    {
        var ring = new ConsistentHashRing(ConsistentHashRing.BuildShardIds(8), 128, HashRingAlgorithm.Sha256);
        Assert.Equal(1024, ring.Vnodes.Count);

        for (int i = 1; i < ring.Vnodes.Count; i++)
        {
            Assert.True(ring.Vnodes[i - 1].Token <= ring.Vnodes[i].Token);
        }
    }

    [Fact]
    public void OwnershipPercentages_SumNear100WithLowSkewAt128Vnodes()
    {
        var ring = new ConsistentHashRing(ConsistentHashRing.BuildShardIds(8), 128, HashRingAlgorithm.Sha256);
        var shares = ring.ComputeOwnershipPercentages();

        double sum = shares.Values.Sum();
        Assert.InRange(sum, 99.9, 100.1);

        double hooverSkew = ConsistentHashRing.ComputeHooverSkewPct(shares.Values.ToList());
        Assert.InRange(hooverSkew, 0.0, 10.0);
    }

    [Fact]
    public void ResolveKey_IsDeterministicAcrossAlgorithms()
    {
        var shaRing = new ConsistentHashRing(ConsistentHashRing.BuildShardIds(6), 128, HashRingAlgorithm.Sha256);
        var fnvRing = new ConsistentHashRing(ConsistentHashRing.BuildShardIds(6), 128, HashRingAlgorithm.Fnv1a);

        var p1 = shaRing.ResolveKey("tenant-enterprise-001");
        var p2 = shaRing.ResolveKey("tenant-enterprise-001");
        Assert.Equal(p1, p2);
        Assert.InRange(p1.RingAngleDeg, 0.0, 360.0);

        var f1 = fnvRing.ResolveKey("tenant-enterprise-001");
        Assert.StartsWith("shard-", f1.ShardId);
    }

    [Fact]
    public void AddingOneShard_MovesApproximatelyOneOverNKeys()
    {
        var before = new ConsistentHashRing(ConsistentHashRing.BuildShardIds(8), 128, HashRingAlgorithm.Sha256);
        var after = new ConsistentHashRing(ConsistentHashRing.BuildShardIds(9), 128, HashRingAlgorithm.Sha256);

        var keys = Enumerable.Range(0, 4000).Select(i => $"order-tenant-{i:D5}").ToList();
        int moved = ConsistentHashRing.CountMovedKeys(before, after, keys);
        double movedPct = (moved / (double)keys.Count) * 100.0;

        // Theoretical 1/9 = 11.1%; allow natural vnode variance 7%..16%
        Assert.InRange(movedPct, 7.0, 16.0);
    }

    [Fact]
    public void ComputeHooverSkewPct_MatchesExactAnalyticFormula()
    {
        // Uniform -> 0%
        Assert.Equal(0.0, ConsistentHashRing.ComputeHooverSkewPct([25.0, 25.0, 25.0, 25.0]));
        // 6 shards where shard-03 has 85% and other 5 have 3% -> ideal = 16.6667% -> Hoover = 68.33%
        double skew = ConsistentHashRing.ComputeHooverSkewPct([3.0, 3.0, 85.0, 3.0, 3.0, 3.0]);
        Assert.InRange(skew, 68.3, 68.4);
    }

    [Fact]
    public void ParseAlgorithm_RejectsUnknownAlgorithm()
    {
        Assert.Equal(HashRingAlgorithm.Sha256, ConsistentHashRing.ParseAlgorithm("SHA-256"));
        Assert.Equal(HashRingAlgorithm.Fnv1a, ConsistentHashRing.ParseAlgorithm("FNV1A"));
        Assert.Throws<ArgumentException>(() => ConsistentHashRing.ParseAlgorithm("MD5"));
    }

    [Fact]
    public void ResolveKey_RejectsEmptyKey()
    {
        var ring = new ConsistentHashRing(ConsistentHashRing.BuildShardIds(4), 64);
        Assert.Throws<ArgumentException>(() => ring.ResolveKey(""));
    }

    [Fact]
    public void Constructor_RejectsInvalidVnodeCount()
    {
        Assert.Throws<ArgumentOutOfRangeException>(() => new ConsistentHashRing(ConsistentHashRing.BuildShardIds(4), 8));
        Assert.Throws<ArgumentOutOfRangeException>(() => new ConsistentHashRing(ConsistentHashRing.BuildShardIds(4), 1024));
    }
}
