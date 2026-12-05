import { roundTo } from "./consistentHashRing";
import type {
  WalCommitMode,
  WalReplicationRequest,
  WalReplicationResult,
} from "./types";

export const DEFAULT_WAL_REPLICATION_REQUEST: WalReplicationRequest = {
  commitMode: "on",
  standbyCount: 2,
  quorumSyncStandbys: 1,
  interAzRttMs: 1.8,
  walFsyncMs: 0.65,
  writeQps: 6_500,
  avgWalRecordBytes: 384,
  walBandwidthMbps: 125.0,
  failoverDetectMs: 1_500,
  simulatedHealthyStandbys: 2,
};

const VALID_MODES: readonly WalCommitMode[] = [
  "off",
  "local",
  "remote_write",
  "on",
  "remote_apply",
];

function normalizeMode(raw: string): WalCommitMode {
  const cleaned = (raw || "on").trim().toLowerCase() as WalCommitMode;
  if (!VALID_MODES.includes(cleaned)) {
    throw new Error(
      `Unsupported synchronous_commit mode '${raw}'. Use off, local, remote_write, on, or remote_apply.`
    );
  }
  return cleaned;
}

function validateRequest(req: WalReplicationRequest): void {
  if (req.standbyCount < 1 || req.standbyCount > 6) {
    throw new RangeError("StandbyCount must be between 1 and 6.");
  }
  if (req.quorumSyncStandbys < 0 || req.quorumSyncStandbys > req.standbyCount) {
    throw new RangeError("QuorumSyncStandbys must be between 0 and StandbyCount.");
  }
  if (req.simulatedHealthyStandbys < 0 || req.simulatedHealthyStandbys > req.standbyCount) {
    throw new RangeError("SimulatedHealthyStandbys must be between 0 and StandbyCount.");
  }
  if (req.interAzRttMs < 0.2 || req.interAzRttMs > 50.0) {
    throw new RangeError("InterAzRttMs must be between 0.2 and 50.0.");
  }
  if (req.walFsyncMs < 0.1 || req.walFsyncMs > 15.0) {
    throw new RangeError("WalFsyncMs must be between 0.1 and 15.0.");
  }
  if (req.writeQps < 100 || req.writeQps > 50_000) {
    throw new RangeError("WriteQps must be between 100 and 50,000.");
  }
  if (req.avgWalRecordBytes < 64 || req.avgWalRecordBytes > 8192) {
    throw new RangeError("AvgWalRecordBytes must be between 64 and 8192.");
  }
  if (req.walBandwidthMbps < 10.0 || req.walBandwidthMbps > 2000.0) {
    throw new RangeError("WalBandwidthMbps must be between 10 and 2000.");
  }
  if (req.failoverDetectMs < 200 || req.failoverDetectMs > 30_000) {
    throw new RangeError("FailoverDetectMs must be between 200 and 30,000.");
  }
}

export function simulateWalReplication(
  partial: Partial<WalReplicationRequest> = {}
): WalReplicationResult {
  const req: WalReplicationRequest = { ...DEFAULT_WAL_REPLICATION_REQUEST, ...partial };
  validateRequest(req);

  const mode = normalizeMode(req.commitMode);
  const totalNodes = 1 + req.standbyCount;
  const effectiveQuorumSync =
    mode === "off" || mode === "local" ? 0 : Math.max(1, req.quorumSyncStandbys);
  const quorumAchievable =
    mode === "off" || mode === "local" || req.simulatedHealthyStandbys >= effectiveQuorumSync;

  const walGenMbps = roundTo((req.writeQps * req.avgWalRecordBytes * 1.15) / 1_048_576, 2);
  const linkUtil = walGenMbps / Math.max(1.0, req.walBandwidthMbps);
  const linkUtilizationPct = roundTo(Math.min(100.0, linkUtil * 100.0), 2);

  const queueDelayMs =
    linkUtil >= 0.95
      ? 48.0 + (linkUtil - 0.95) * 400.0
      : (linkUtil / Math.max(0.05, 1.0 - linkUtil)) * 1.8;

  const baseLocalWriteMs = 0.35 + (mode === "off" ? 0.05 : req.walFsyncMs);

  let commitOverheadMs: number;
  let walSenderLagMs: number;
  let rpoSeconds: number;
  let durabilityTier: string;

  switch (mode) {
    case "off":
      commitOverheadMs = 0.05;
      walSenderLagMs = roundTo(req.interAzRttMs * 0.5 + 18.0 + queueDelayMs * 1.4, 2);
      rpoSeconds = roundTo((200.0 + walSenderLagMs) / 1000.0, 4);
      durabilityTier = "ASYNC_UNSAFE_LOCAL_BUFFER";
      break;
    case "local":
      commitOverheadMs = 0.0;
      walSenderLagMs = roundTo(req.interAzRttMs * 0.6 + 8.5 + queueDelayMs * 1.2, 2);
      rpoSeconds = roundTo((walSenderLagMs + 12.0) / 1000.0, 4);
      durabilityTier = "ASYNC_LOCAL_DURABLE";
      break;
    case "remote_write":
      commitOverheadMs = roundTo(req.interAzRttMs * 1.0 + 0.18 + queueDelayMs * 0.5, 2);
      walSenderLagMs = roundTo(req.interAzRttMs * 0.5 + 1.4 + queueDelayMs * 0.4, 2);
      rpoSeconds = quorumAchievable ? 0.0 : roundTo((walSenderLagMs + 15.0) / 1000.0, 4);
      durabilityTier = "SYNC_REMOTE_OS_CACHE";
      break;
    case "on":
      commitOverheadMs = roundTo(req.interAzRttMs * 1.0 + req.walFsyncMs + queueDelayMs * 0.65, 2);
      walSenderLagMs = roundTo(req.interAzRttMs * 0.5 + req.walFsyncMs * 0.4 + queueDelayMs * 0.3, 2);
      rpoSeconds = quorumAchievable ? 0.0 : roundTo((walSenderLagMs + 15.0) / 1000.0, 4);
      durabilityTier = "SYNC_RAFT_QUORUM_ZERO_RPO";
      break;
    default: // remote_apply
      commitOverheadMs = roundTo(
        req.interAzRttMs * 1.0 + req.walFsyncMs * 1.35 + 0.85 + queueDelayMs * 0.85,
        2
      );
      walSenderLagMs = roundTo(req.interAzRttMs * 0.5 + 0.45 + queueDelayMs * 0.2, 2);
      rpoSeconds = quorumAchievable ? 0.0 : roundTo((walSenderLagMs + 15.0) / 1000.0, 4);
      durabilityTier = "SYNC_STRICT_LINEARIZABLE_APPLY";
      break;
  }

  const rpoLostTransactions = Math.round(rpoSeconds * req.writeQps);
  const p50WriteLatencyMs = roundTo(baseLocalWriteMs + commitOverheadMs, 2);
  const tailMult =
    mode === "off"
      ? 1.55
      : mode === "local"
        ? 1.75
        : mode === "remote_write"
          ? 2.1
          : mode === "on"
            ? 2.35
            : 2.65;
  const p99WriteLatencyMs = roundTo(
    p50WriteLatencyMs * tailMult + (quorumAchievable ? 0.0 : 250.0) + queueDelayMs * 0.9,
    2
  );

  const raftElectionMs = roundTo(req.interAzRttMs * 3.0 + 45.0 + req.standbyCount * 8.0, 1);
  const walReplayRecoveryMs =
    mode === "remote_apply" ? 15.0 : roundTo(walSenderLagMs * 1.8 + 35.0, 1);
  const rtoMs = roundTo(req.failoverDetectMs + raftElectionMs + walReplayRecoveryMs + 120.0, 1);

  const standbyList = Array.from(
    { length: req.standbyCount },
    (_, i) => `pg_sb_${String(i + 1).padStart(2, "0")}`
  ).join(", ");
  const syncStandbyLine =
    effectiveQuorumSync > 0
      ? `ALTER SYSTEM SET synchronous_standby_names = 'ANY ${effectiveQuorumSync} (${standbyList})';`
      : "ALTER SYSTEM RESET synchronous_standby_names;";
  const postgresConfigSql = [
    `ALTER SYSTEM SET synchronous_commit = '${mode}';`,
    syncStandbyLine,
    "SELECT pg_reload_conf();",
  ].join("\n");

  return {
    commitMode: mode,
    totalNodes,
    standbyCount: req.standbyCount,
    quorumSyncStandbys: effectiveQuorumSync,
    simulatedHealthyStandbys: req.simulatedHealthyStandbys,
    quorumAchievable,
    walGenMbps,
    linkUtilizationPct,
    commitOverheadMs,
    walSenderLagMs,
    p50WriteLatencyMs,
    p99WriteLatencyMs,
    rpoSeconds,
    rpoLostTransactions,
    raftElectionMs,
    walReplayRecoveryMs,
    rtoMs,
    durabilityTier,
    postgresConfigSql,
  };
}
