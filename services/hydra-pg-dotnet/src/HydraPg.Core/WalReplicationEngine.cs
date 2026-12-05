namespace HydraPg.Core;

public static class WalReplicationEngine
{
    public static WalReplicationResult Simulate(WalReplicationRequest request)
    {
        ValidateRequest(request);

        string mode = NormalizeMode(request.CommitMode);
        int totalNodes = 1 + request.StandbyCount;
        int effectiveQuorumSync = mode is "off" or "local" ? 0 : Math.Max(1, request.QuorumSyncStandbys);
        bool quorumAchievable = mode is "off" or "local" || request.SimulatedHealthyStandbys >= effectiveQuorumSync;

        double walGenMbps = Math.Round((request.WriteQps * (double)request.AvgWalRecordBytes * 1.15) / 1_048_576.0, 2);
        double linkUtil = walGenMbps / Math.Max(1.0, request.WalBandwidthMbps);
        double linkUtilPct = Math.Round(Math.Min(100.0, linkUtil * 100.0), 2);

        double queueDelayMs = linkUtil >= 0.95
            ? 48.0 + (linkUtil - 0.95) * 400.0
            : (linkUtil / Math.Max(0.05, 1.0 - linkUtil)) * 1.8;

        double baseLocalWriteMs = 0.35 + (mode == "off" ? 0.05 : request.WalFsyncMs);

        double commitOverheadMs;
        double walSenderLagMs;
        double rpoSeconds;
        string durabilityTier;

        switch (mode)
        {
            case "off":
                commitOverheadMs = 0.05;
                walSenderLagMs = Math.Round(request.InterAzRttMs * 0.5 + 18.0 + queueDelayMs * 1.4, 2);
                rpoSeconds = Math.Round((200.0 + walSenderLagMs) / 1000.0, 4);
                durabilityTier = "ASYNC_UNSAFE_LOCAL_BUFFER";
                break;
            case "local":
                commitOverheadMs = 0.0;
                walSenderLagMs = Math.Round(request.InterAzRttMs * 0.6 + 8.5 + queueDelayMs * 1.2, 2);
                rpoSeconds = Math.Round((walSenderLagMs + 12.0) / 1000.0, 4);
                durabilityTier = "ASYNC_LOCAL_DURABLE";
                break;
            case "remote_write":
                commitOverheadMs = Math.Round(request.InterAzRttMs * 1.0 + 0.18 + queueDelayMs * 0.5, 2);
                walSenderLagMs = Math.Round(request.InterAzRttMs * 0.5 + 1.4 + queueDelayMs * 0.4, 2);
                rpoSeconds = quorumAchievable ? 0.0 : Math.Round((walSenderLagMs + 15.0) / 1000.0, 4);
                durabilityTier = "SYNC_REMOTE_OS_CACHE";
                break;
            case "on":
                commitOverheadMs = Math.Round(request.InterAzRttMs * 1.0 + request.WalFsyncMs + queueDelayMs * 0.65, 2);
                walSenderLagMs = Math.Round(request.InterAzRttMs * 0.5 + request.WalFsyncMs * 0.4 + queueDelayMs * 0.3, 2);
                rpoSeconds = quorumAchievable ? 0.0 : Math.Round((walSenderLagMs + 15.0) / 1000.0, 4);
                durabilityTier = "SYNC_RAFT_QUORUM_ZERO_RPO";
                break;
            default: // remote_apply
                commitOverheadMs = Math.Round(request.InterAzRttMs * 1.0 + request.WalFsyncMs * 1.35 + 0.85 + queueDelayMs * 0.85, 2);
                walSenderLagMs = Math.Round(request.InterAzRttMs * 0.5 + 0.45 + queueDelayMs * 0.2, 2);
                rpoSeconds = quorumAchievable ? 0.0 : Math.Round((walSenderLagMs + 15.0) / 1000.0, 4);
                durabilityTier = "SYNC_STRICT_LINEARIZABLE_APPLY";
                break;
        }

        long rpoLostTransactions = (long)Math.Round(rpoSeconds * request.WriteQps);
        double p50WriteLatencyMs = Math.Round(baseLocalWriteMs + commitOverheadMs, 2);
        double tailMult = mode switch
        {
            "off" => 1.55,
            "local" => 1.75,
            "remote_write" => 2.10,
            "on" => 2.35,
            _ => 2.65
        };
        double p99WriteLatencyMs = Math.Round(
            p50WriteLatencyMs * tailMult + (quorumAchievable ? 0.0 : 250.0) + queueDelayMs * 0.9,
            2);

        double raftElectionMs = Math.Round(request.InterAzRttMs * 3.0 + 45.0 + request.StandbyCount * 8.0, 1);
        double walReplayRecoveryMs = mode == "remote_apply"
            ? 15.0
            : Math.Round(walSenderLagMs * 1.8 + 35.0, 1);
        double rtoMs = Math.Round(request.FailoverDetectMs + raftElectionMs + walReplayRecoveryMs + 120.0, 1);

        string standbyList = string.Join(", ", Enumerable.Range(1, request.StandbyCount).Select(i => $"pg_sb_{i:D2}"));
        string syncStandbyLine = effectiveQuorumSync > 0
            ? $"ALTER SYSTEM SET synchronous_standby_names = 'ANY {effectiveQuorumSync} ({standbyList})';"
            : "ALTER SYSTEM RESET synchronous_standby_names;";
        string configSql =
            $"ALTER SYSTEM SET synchronous_commit = '{mode}';\n" +
            $"{syncStandbyLine}\n" +
            "SELECT pg_reload_conf();";

        return new WalReplicationResult(
            CommitMode: mode,
            TotalNodes: totalNodes,
            StandbyCount: request.StandbyCount,
            QuorumSyncStandbys: effectiveQuorumSync,
            SimulatedHealthyStandbys: request.SimulatedHealthyStandbys,
            QuorumAchievable: quorumAchievable,
            WalGenMbps: walGenMbps,
            LinkUtilizationPct: linkUtilPct,
            CommitOverheadMs: commitOverheadMs,
            WalSenderLagMs: walSenderLagMs,
            P50WriteLatencyMs: p50WriteLatencyMs,
            P99WriteLatencyMs: p99WriteLatencyMs,
            RpoSeconds: rpoSeconds,
            RpoLostTransactions: rpoLostTransactions,
            RaftElectionMs: raftElectionMs,
            WalReplayRecoveryMs: walReplayRecoveryMs,
            RtoMs: rtoMs,
            DurabilityTier: durabilityTier,
            PostgresConfigSql: configSql);
    }

    private static string NormalizeMode(string? raw)
    {
        string cleaned = (raw ?? "on").Trim().ToLowerInvariant();
        return cleaned switch
        {
            "off" or "local" or "remote_write" or "on" or "remote_apply" => cleaned,
            _ => throw new ArgumentException($"Unsupported synchronous_commit mode '{raw}'. Use off, local, remote_write, on, or remote_apply.")
        };
    }

    private static void ValidateRequest(WalReplicationRequest request)
    {
        if (request.StandbyCount is < 1 or > 6)
        {
            throw new ArgumentOutOfRangeException(nameof(request.StandbyCount), "StandbyCount must be between 1 and 6.");
        }
        if (request.QuorumSyncStandbys < 0 || request.QuorumSyncStandbys > request.StandbyCount)
        {
            throw new ArgumentOutOfRangeException(nameof(request.QuorumSyncStandbys), "QuorumSyncStandbys must be between 0 and StandbyCount.");
        }
        if (request.SimulatedHealthyStandbys < 0 || request.SimulatedHealthyStandbys > request.StandbyCount)
        {
            throw new ArgumentOutOfRangeException(nameof(request.SimulatedHealthyStandbys), "SimulatedHealthyStandbys must be between 0 and StandbyCount.");
        }
        if (request.InterAzRttMs is < 0.2 or > 50.0)
        {
            throw new ArgumentOutOfRangeException(nameof(request.InterAzRttMs), "InterAzRttMs must be between 0.2 and 50.0.");
        }
        if (request.WalFsyncMs is < 0.1 or > 15.0)
        {
            throw new ArgumentOutOfRangeException(nameof(request.WalFsyncMs), "WalFsyncMs must be between 0.1 and 15.0.");
        }
        if (request.WriteQps is < 100 or > 50_000)
        {
            throw new ArgumentOutOfRangeException(nameof(request.WriteQps), "WriteQps must be between 100 and 50,000.");
        }
        if (request.AvgWalRecordBytes is < 64 or > 8192)
        {
            throw new ArgumentOutOfRangeException(nameof(request.AvgWalRecordBytes), "AvgWalRecordBytes must be between 64 and 8192.");
        }
        if (request.WalBandwidthMbps is < 10.0 or > 2000.0)
        {
            throw new ArgumentOutOfRangeException(nameof(request.WalBandwidthMbps), "WalBandwidthMbps must be between 10 and 2000.");
        }
        if (request.FailoverDetectMs is < 200 or > 30_000)
        {
            throw new ArgumentOutOfRangeException(nameof(request.FailoverDetectMs), "FailoverDetectMs must be between 200 and 30,000.");
        }
    }
}
