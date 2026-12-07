import { startTransition, useDeferredValue, useMemo, useState } from "react";
import {
  Activity,
  CheckCircle2,
  Database,
  GitBranch,
  Lock,
  Printer,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import {
  compareMigrationRatios,
  simulateTwoPhaseCommit,
  simulateWalReplication,
  type HashRingAlgorithm,
  type MvccSimulationRequest,
  type RebalanceRequest,
  type RebalanceResult,
  type SqlPlanRequest,
  type TwoPhaseCommitRequest,
  type WalCommitMode,
  type WalReplicationRequest,
} from "../engine";
import type { TranslationPack } from "../i18n/translations";
import ShardLoadChart from "./ShardLoadChart";
import TabMvccLab from "./TabMvccLab";
import TabSqlPlanner from "./TabSqlPlanner";
import TabDdlExport from "./TabDdlExport";

export type WorkbenchSection = "ring" | "wal2pc" | "mvcc" | "planner" | "ddl";

interface WorkbenchDeepProps {
  readonly t: TranslationPack;
  readonly activeSection: WorkbenchSection;
  readonly onChangeSection: (section: WorkbenchSection) => void;
  readonly rebalanceReq: RebalanceRequest;
  readonly onChangeRebalanceReq: (patch: Partial<RebalanceRequest>) => void;
  readonly rebalanceResult: RebalanceResult;
  readonly walReq: WalReplicationRequest;
  readonly onChangeWalReq: (patch: Partial<WalReplicationRequest>) => void;
  readonly twoPcReq: TwoPhaseCommitRequest;
  readonly onChangeTwoPcReq: (patch: Partial<TwoPhaseCommitRequest>) => void;
  readonly mvccReq: MvccSimulationRequest;
  readonly onChangeMvccReq: (patch: Partial<MvccSimulationRequest>) => void;
  readonly planReq: SqlPlanRequest;
  readonly onChangePlanReq: (patch: Partial<SqlPlanRequest>) => void;
}

const WAL_MODES: readonly WalCommitMode[] = [
  "off",
  "local",
  "remote_write",
  "on",
  "remote_apply",
];

export default function WorkbenchDeep({
  t,
  activeSection,
  onChangeSection,
  rebalanceReq,
  onChangeRebalanceReq,
  rebalanceResult,
  walReq,
  onChangeWalReq,
  twoPcReq,
  onChangeTwoPcReq,
  mvccReq,
  onChangeMvccReq,
  planReq,
  onChangePlanReq,
}: WorkbenchDeepProps) {
  const [migScenario, setMigScenario] = useState<"6to8" | "8to9" | "8to7">("6to8");

  const deferredMigScenario = useDeferredValue(migScenario);
  const deferredVnodes = useDeferredValue(rebalanceReq.vnodesPerShard);
  const deferredHashAlg = useDeferredValue(rebalanceReq.hashAlgorithm);
  const deferredWalReq = useDeferredValue(walReq);
  const deferredTwoPcReq = useDeferredValue(twoPcReq);

  const migResult = useMemo(() => {
    const [shardsBefore, shardsAfter] =
      deferredMigScenario === "6to8"
        ? [6, 8]
        : deferredMigScenario === "8to9"
          ? [8, 9]
          : [8, 7];
    return compareMigrationRatios({
      shardsBefore,
      shardsAfter,
      vnodesPerShard: deferredVnodes,
      hashAlgorithm: deferredHashAlg,
      sampleKeyCount: 2048,
    });
  }, [deferredMigScenario, deferredVnodes, deferredHashAlg]);

  const walResult = useMemo(() => simulateWalReplication(deferredWalReq), [deferredWalReq]);
  const twoPcResult = useMemo(() => simulateTwoPhaseCommit(deferredTwoPcReq), [deferredTwoPcReq]);

  const sections: readonly { id: WorkbenchSection; label: string }[] = [
    { id: "ring", label: t.studio.wbTabRing },
    { id: "wal2pc", label: t.studio.wbTabWal2pc },
    { id: "mvcc", label: t.studio.wbTabMvcc },
    { id: "planner", label: t.studio.wbTabPlanner },
    { id: "ddl", label: t.studio.wbTabDdl },
  ];

  return (
    <section
      id="deep-workbench"
      className="mt-6 space-y-5"
      aria-label={t.studio.wbTitle}
      data-testid="workbench-deep-root"
    >
      {/* Unified Deep Workbench Header & Section Navigation */}
      <div className="cleanroom-card rounded-2xl p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <Database className="h-4 w-4 text-[#1D4ED8]" />
              <h2 className="text-base font-bold text-[#111827] sm:text-lg">
                {t.studio.wbTitle}
              </h2>
            </div>
            <p className="mt-0.5 font-mono-tech text-xs text-[#4B5563]">
              {t.studio.wbSubtitle}
            </p>
          </div>

          <button
            type="button"
            onClick={() => window.print()}
            className="no-print inline-flex items-center gap-1.5 rounded-lg border border-[#D6CFC0] bg-white px-3 py-1.5 font-mono-tech text-xs font-semibold text-[#1E293B] transition hover:border-[#1D4ED8] hover:text-[#1D4ED8]"
          >
            <Printer className="h-3.5 w-3.5" />
            <span>{t.studio.printRunbook}</span>
          </button>
        </div>

        <nav
          className="mt-3.5 flex flex-wrap gap-2"
          aria-label="Deep Workbench Analytical Modules"
        >
          {sections.map((sec) => {
            const active = activeSection === sec.id;
            return (
              <button
                key={sec.id}
                type="button"
                onClick={() => onChangeSection(sec.id)}
                className={`rounded-lg border px-3 py-1.5 font-mono-tech text-xs font-semibold whitespace-nowrap transition ${
                  active
                    ? "border-[#1D4ED8] bg-[#1D4ED8] text-white"
                    : "border-[#DDD6C7] bg-[#F5F1E7] text-[#334155] hover:border-[#94A3B8] hover:bg-white hover:text-[#0F172A]"
                }`}
              >
                {sec.label}
              </button>
            );
          })}
        </nav>
      </div>

      {/* Section 01: Ring Skew, Jump-Hash vs Modulo Migration & Logical Cutover Pipeline */}
      {activeSection === "ring" && (
        <div className="space-y-5">
          {/* Consistent-Hash vs Jump-Hash vs Modulo Migration Comparator */}
          <div className="cleanroom-card rounded-2xl p-4 sm:p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-[#111827] sm:text-base">
                  {t.wal2pc.migrationTitle}
                </h3>
                <p className="mt-0.5 font-mono-tech text-xs text-[#4B5563]">
                  {t.wal2pc.migrationSubtitle}
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    ["6to8", t.wal2pc.migAdd6to8],
                    ["8to9", t.wal2pc.migAdd8to9],
                    ["8to7", t.wal2pc.migRem8to7],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => startTransition(() => setMigScenario(id))}
                    className={`rounded-lg border px-2.5 py-1 font-mono-tech text-xs font-semibold transition ${
                      migScenario === id
                        ? "border-[#1D4ED8] bg-[#EFF6FF] text-[#1D4ED8]"
                        : "border-[#DDD6C7] bg-[#F5F1E7] text-[#374151] hover:bg-white"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
              <div className="rounded-xl border border-[#FCA5A5] bg-[#FEF2F2] p-3">
                <div className="font-mono-tech text-[11px] font-semibold text-[#991B1B]">
                  {t.wal2pc.migModulo}
                </div>
                <div className="mt-1 font-mono-tech text-2xl font-bold text-[#B91C1C]">
                  {migResult.moduloMovedPct.toFixed(1)}%
                </div>
                <div className="font-mono-tech text-[11px] text-[#7F1D1D]">
                  {migResult.moduloMovedKeys} / {migResult.sampleKeyCount} keys
                </div>
              </div>

              <div className="rounded-xl border border-[#BFDBFE] bg-[#EFF6FF] p-3">
                <div className="font-mono-tech text-[11px] font-semibold text-[#1E40AF]">
                  {t.wal2pc.migRing}
                </div>
                <div className="mt-1 font-mono-tech text-2xl font-bold text-[#1D4ED8]">
                  {migResult.consistentRingMovedPct.toFixed(1)}%
                </div>
                <div className="font-mono-tech text-[11px] text-[#1E3A8A]">
                  {migResult.consistentRingMovedKeys} / {migResult.sampleKeyCount} keys
                </div>
              </div>

              <div className="rounded-xl border border-[#A7F3D0] bg-[#ECFDF5] p-3">
                <div className="font-mono-tech text-[11px] font-semibold text-[#065F46]">
                  {t.wal2pc.migJump}
                </div>
                <div className="mt-1 font-mono-tech text-2xl font-bold text-[#047857]">
                  {migResult.jumpHashMovedPct.toFixed(1)}%
                </div>
                <div className="font-mono-tech text-[11px] text-[#064E3B]">
                  {migResult.jumpHashMovedKeys} / {migResult.sampleKeyCount} keys
                </div>
              </div>

              <div className="rounded-xl border border-[#DDD6C7] bg-[#F5F1E7] p-3">
                <div className="font-mono-tech text-[11px] font-semibold text-[#475569]">
                  {t.wal2pc.migOptimal}
                </div>
                <div className="mt-1 font-mono-tech text-2xl font-bold text-[#0F172A]">
                  {migResult.theoreticalOptimalMovedPct.toFixed(1)}%
                </div>
                <div className="font-mono-tech text-[11px] text-[#475569]">
                  Gini {rebalanceResult.giniSkewBefore.toFixed(3)} -&gt;{" "}
                  {rebalanceResult.giniSkewAfter.toFixed(3)}
                </div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            {/* Shard Load Chart + Ring Knobs */}
            <div className="space-y-5 lg:col-span-7">
              <div className="cleanroom-card rounded-2xl p-4 sm:p-5">
                <h3 className="mb-3 text-sm font-bold text-[#111827]">
                  {t.tab1.chartTitle}
                </h3>
                <ShardLoadChart
                  shardsBefore={rebalanceResult.shardsBefore}
                  shardsAfter={rebalanceResult.shardsAfter}
                  beforeLabel={t.tab1.chartBefore}
                  afterLabel={t.tab1.chartAfter}
                  idealLabel={t.tab1.chartIdeal}
                  skewBeforePct={rebalanceResult.skewBeforePct}
                  skewAfterPct={rebalanceResult.skewAfterPct}
                />
              </div>

              <div className="cleanroom-card rounded-2xl p-4 sm:p-5">
                <h3 className="mb-3.5 text-sm font-bold text-[#111827]">
                  {t.tab1.controlsTitle}
                </h3>
                <div className="grid grid-cols-1 gap-3.5 font-mono-tech text-xs sm:grid-cols-2">
                  <div>
                    <div className="mb-1 flex justify-between">
                      <span className="text-[#4B5563]">{t.tab1.initialShards}</span>
                      <span className="font-bold text-[#1D4ED8]">{rebalanceReq.shardCount}</span>
                    </div>
                    <input
                      type="range"
                      min={4}
                      max={14}
                      step={1}
                      value={rebalanceReq.shardCount}
                      onChange={(e) => {
                        const next = Number(e.target.value);
                        onChangeRebalanceReq({
                          shardCount: next,
                          hotShardIndex: Math.min(rebalanceReq.hotShardIndex, next),
                        });
                      }}
                      className="w-full"
                    />
                  </div>

                  <div>
                    <div className="mb-1 flex justify-between">
                      <span className="text-[#4B5563]">{t.tab1.vnodesPerShard}</span>
                      <span className="font-bold text-[#1D4ED8]">{rebalanceReq.vnodesPerShard}</span>
                    </div>
                    <input
                      type="range"
                      min={32}
                      max={256}
                      step={32}
                      value={rebalanceReq.vnodesPerShard}
                      onChange={(e) =>
                        onChangeRebalanceReq({ vnodesPerShard: Number(e.target.value) })
                      }
                      className="w-full"
                    />
                  </div>

                  <div>
                    <div className="mb-1 flex justify-between">
                      <span className="text-[#4B5563]">{t.tab1.hotTenantPct}</span>
                      <span className="font-bold text-[#B91C1C]">
                        {rebalanceReq.hotTenantTrafficPct.toFixed(0)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={20}
                      max={88}
                      step={2}
                      value={rebalanceReq.hotTenantTrafficPct}
                      onChange={(e) =>
                        onChangeRebalanceReq({ hotTenantTrafficPct: Number(e.target.value) })
                      }
                      className="w-full"
                    />
                  </div>

                  <div>
                    <div className="mb-1 flex justify-between">
                      <span className="text-[#4B5563]">{t.tab1.walBandwidth}</span>
                      <span className="font-bold text-[#0369A1]">
                        {rebalanceReq.walBandwidthMbps} MB/s
                      </span>
                    </div>
                    <input
                      type="range"
                      min={40}
                      max={500}
                      step={10}
                      value={rebalanceReq.walBandwidthMbps}
                      onChange={(e) =>
                        onChangeRebalanceReq({ walBandwidthMbps: Number(e.target.value) })
                      }
                      className="w-full"
                    />
                  </div>
                </div>

                <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 border-t border-[#E5DFD2] pt-3">
                  <span className="font-mono-tech text-xs text-[#4B5563]">
                    {t.common.algorithm}
                  </span>
                  <div className="flex gap-2">
                    {(["SHA256", "FNV1A"] as HashRingAlgorithm[]).map((alg) => (
                      <button
                        key={alg}
                        type="button"
                        onClick={() => onChangeRebalanceReq({ hashAlgorithm: alg })}
                        className={`rounded-lg border px-3 py-1 font-mono-tech text-xs font-semibold transition ${
                          rebalanceReq.hashAlgorithm === alg
                            ? "border-[#1D4ED8] bg-[#EFF6FF] text-[#1D4ED8]"
                            : "border-[#DDD6C7] bg-[#F5F1E7] text-[#374151] hover:bg-white"
                        }`}
                      >
                        {alg === "SHA256" ? "SHA-256 (32b/64b)" : "FNV-1a (32b)"}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* 5-Phase Zero-Downtime Cutover Pipeline */}
            <div className="cleanroom-card rounded-2xl p-4 sm:p-5 lg:col-span-5">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h3 className="flex items-center gap-1.5 text-sm font-bold text-[#111827]">
                  <GitBranch className="h-4 w-4 text-[#047857]" />
                  <span>{t.tab1.phasesTitle}</span>
                </h3>
                <span className="rounded-full border border-[#A7F3D0] bg-[#ECFDF5] px-2.5 py-0.5 font-mono-tech text-[10px] font-bold text-[#047857]">
                  {t.common.zeroDowntime}
                </span>
              </div>

              <div className="space-y-2.5">
                {rebalanceResult.phases.map((phase) => (
                  <div
                    key={phase.step}
                    className="rounded-lg border border-[#E5DFD2] bg-white p-2.5"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="inline-flex items-center gap-1.5 font-semibold text-[#111827]">
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#047857]" />
                        <span>
                          0{phase.step}. {phase.title}
                        </span>
                      </span>
                      <span className="shrink-0 font-mono-tech text-[11px] font-bold text-[#1D4ED8]">
                        {phase.durationMs.toFixed(1)} ms
                      </span>
                    </div>
                    <pre className="mt-1.5 overflow-x-auto rounded bg-[#111827] px-2.5 py-1.5 font-mono-tech text-[10.5px] text-[#E5E7EB]">
                      {phase.sqlCommand}
                    </pre>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Section 02: Synchronous vs Asynchronous WAL Raft Replication & 2PC Contention Lab */}
      {activeSection === "wal2pc" && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* WAL Raft Replication Panel */}
          <div className="cleanroom-card space-y-4 rounded-2xl p-4 sm:p-5 lg:col-span-6">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h3 className="flex items-center gap-1.5 text-sm font-bold text-[#111827] sm:text-base">
                  <Activity className="h-4 w-4 text-[#1D4ED8]" />
                  <span>{t.wal2pc.walTitle}</span>
                </h3>
                <p className="mt-0.5 font-mono-tech text-xs text-[#4B5563]">
                  {t.wal2pc.walSubtitle}
                </p>
              </div>
              <span
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-mono-tech text-[11px] font-bold ${
                  walResult.quorumAchievable
                    ? "border-[#A7F3D0] bg-[#ECFDF5] text-[#047857]"
                    : "border-[#FCA5A5] bg-[#FEF2F2] text-[#B91C1C]"
                }`}
              >
                {walResult.quorumAchievable ? (
                  <ShieldCheck className="h-3.5 w-3.5" />
                ) : (
                  <ShieldAlert className="h-3.5 w-3.5" />
                )}
                <span>
                  {walResult.quorumAchievable ? t.wal2pc.walQuorumOk : t.wal2pc.walQuorumLost}
                </span>
              </span>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {WAL_MODES.map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => onChangeWalReq({ commitMode: m })}
                  className={`rounded-lg border px-2.5 py-1.5 font-mono-tech text-xs font-semibold transition ${
                    walReq.commitMode === m
                      ? "border-[#1D4ED8] bg-[#1D4ED8] text-white"
                      : "border-[#DDD6C7] bg-[#F5F1E7] text-[#374151] hover:bg-white"
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              <div className="rounded-xl border border-[#DDD6C7] bg-white p-2.5">
                <div className="font-mono-tech text-[10px] text-[#64748B]">{t.wal2pc.walRpo}</div>
                <div
                  className={`mt-0.5 font-mono-tech text-lg font-bold ${
                    walResult.rpoSeconds === 0 ? "text-[#047857]" : "text-[#B91C1C]"
                  }`}
                >
                  {walResult.rpoSeconds === 0
                    ? "0.000s"
                    : `${(walResult.rpoSeconds * 1000).toFixed(0)}ms`}
                </div>
                <div className="font-mono-tech text-[10px] text-[#475569]">
                  {walResult.rpoLostTransactions} lost tx
                </div>
              </div>

              <div className="rounded-xl border border-[#DDD6C7] bg-white p-2.5">
                <div className="font-mono-tech text-[10px] text-[#64748B]">{t.wal2pc.walRto}</div>
                <div className="mt-0.5 font-mono-tech text-lg font-bold text-[#1D4ED8]">
                  {(walResult.rtoMs / 1000).toFixed(2)}s
                </div>
                <div className="font-mono-tech text-[10px] text-[#475569]">
                  Raft {walResult.raftElectionMs.toFixed(0)}ms
                </div>
              </div>

              <div className="rounded-xl border border-[#DDD6C7] bg-white p-2.5">
                <div className="font-mono-tech text-[10px] text-[#64748B]">{t.wal2pc.walP99}</div>
                <div className="mt-0.5 font-mono-tech text-lg font-bold text-[#B45309]">
                  {walResult.p99WriteLatencyMs.toFixed(1)}ms
                </div>
                <div className="font-mono-tech text-[10px] text-[#475569]">
                  P50 {walResult.p50WriteLatencyMs.toFixed(1)}ms
                </div>
              </div>

              <div className="rounded-xl border border-[#DDD6C7] bg-white p-2.5">
                <div className="font-mono-tech text-[10px] text-[#64748B]">{t.wal2pc.walLag}</div>
                <div className="mt-0.5 font-mono-tech text-lg font-bold text-[#0F172A]">
                  {walResult.walSenderLagMs.toFixed(1)}ms
                </div>
                <div className="font-mono-tech text-[10px] text-[#475569]">
                  {walResult.walGenMbps.toFixed(1)} MB/s
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 font-mono-tech text-xs sm:grid-cols-2">
              <div>
                <div className="mb-1 flex justify-between">
                  <span className="text-[#4B5563]">{t.wal2pc.walRtt}</span>
                  <span className="font-bold text-[#1D4ED8]">{walReq.interAzRttMs.toFixed(1)} ms</span>
                </div>
                <input
                  type="range"
                  min={0.4}
                  max={24.0}
                  step={0.2}
                  value={walReq.interAzRttMs}
                  onChange={(e) => onChangeWalReq({ interAzRttMs: Number(e.target.value) })}
                  className="w-full"
                />
              </div>

              <div>
                <div className="mb-1 flex justify-between">
                  <span className="text-[#4B5563]">{t.wal2pc.walFsync}</span>
                  <span className="font-bold text-[#1D4ED8]">{walReq.walFsyncMs.toFixed(2)} ms</span>
                </div>
                <input
                  type="range"
                  min={0.2}
                  max={6.0}
                  step={0.05}
                  value={walReq.walFsyncMs}
                  onChange={(e) => onChangeWalReq({ walFsyncMs: Number(e.target.value) })}
                  className="w-full"
                />
              </div>

              <div>
                <div className="mb-1 flex justify-between">
                  <span className="text-[#4B5563]">{t.wal2pc.walStandbys}</span>
                  <span className="font-bold text-[#0F172A]">{walReq.standbyCount}</span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={5}
                  step={1}
                  value={walReq.standbyCount}
                  onChange={(e) => {
                    const next = Number(e.target.value);
                    onChangeWalReq({
                      standbyCount: next,
                      quorumSyncStandbys: Math.min(walReq.quorumSyncStandbys, next),
                      simulatedHealthyStandbys: Math.min(walReq.simulatedHealthyStandbys, next),
                    });
                  }}
                  className="w-full"
                />
              </div>

              <div>
                <div className="mb-1 flex justify-between">
                  <span className="text-[#4B5563]">{t.wal2pc.walHealthy}</span>
                  <span className="font-bold text-[#047857]">
                    {walReq.simulatedHealthyStandbys} / {walReq.standbyCount}
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={walReq.standbyCount}
                  step={1}
                  value={walReq.simulatedHealthyStandbys}
                  onChange={(e) =>
                    onChangeWalReq({ simulatedHealthyStandbys: Number(e.target.value) })
                  }
                  className="w-full"
                />
              </div>
            </div>

            <pre className="overflow-x-auto rounded-xl bg-[#111827] p-3 font-mono-tech text-[11px] leading-relaxed text-[#E5E7EB]">
              {walResult.postgresConfigSql}
            </pre>
          </div>

          {/* 2PC Distributed Transaction Lock Contention Panel */}
          <div className="cleanroom-card space-y-4 rounded-2xl p-4 sm:p-5 lg:col-span-6">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h3 className="flex items-center gap-1.5 text-sm font-bold text-[#111827] sm:text-base">
                  <Lock className="h-4 w-4 text-[#B45309]" />
                  <span>{t.wal2pc.twoPcTitle}</span>
                </h3>
                <p className="mt-0.5 font-mono-tech text-xs text-[#4B5563]">
                  {t.wal2pc.twoPcSubtitle}
                </p>
              </div>
              <span
                className={`rounded-full border px-2.5 py-0.5 font-mono-tech text-[11px] font-bold ${
                  twoPcResult.riskLevel === "CRITICAL_CONTENTION"
                    ? "border-[#FCA5A5] bg-[#FEF2F2] text-[#B91C1C]"
                    : twoPcResult.riskLevel === "ELEVATED_LOCK_WAIT"
                      ? "border-[#FCD34D] bg-[#FFFBEB] text-[#B45309]"
                      : "border-[#A7F3D0] bg-[#ECFDF5] text-[#047857]"
                }`}
              >
                {twoPcResult.riskLevel}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              <div className="rounded-xl border border-[#DDD6C7] bg-white p-2.5">
                <div className="font-mono-tech text-[10px] text-[#64748B]">
                  {t.wal2pc.twoPcLatency}
                </div>
                <div className="mt-0.5 font-mono-tech text-lg font-bold text-[#1D4ED8]">
                  {twoPcResult.total2PcLatencyMs.toFixed(1)}ms
                </div>
                <div className="font-mono-tech text-[10px] text-[#475569]">
                  Hold {twoPcResult.lockHoldWindowMs.toFixed(1)}ms
                </div>
              </div>

              <div className="rounded-xl border border-[#DDD6C7] bg-white p-2.5">
                <div className="font-mono-tech text-[10px] text-[#64748B]">
                  {t.wal2pc.twoPcContention}
                </div>
                <div
                  className={`mt-0.5 font-mono-tech text-lg font-bold ${
                    twoPcResult.lockContentionProbabilityPct >= 50
                      ? "text-[#B91C1C]"
                      : twoPcResult.lockContentionProbabilityPct >= 20
                        ? "text-[#B45309]"
                        : "text-[#047857]"
                  }`}
                >
                  {twoPcResult.lockContentionProbabilityPct.toFixed(1)}%
                </div>
                <div className="font-mono-tech text-[10px] text-[#475569]">
                  {twoPcResult.concurrentInFlightTx.toFixed(1)} in-flight
                </div>
              </div>

              <div className="rounded-xl border border-[#DDD6C7] bg-white p-2.5">
                <div className="font-mono-tech text-[10px] text-[#64748B]">
                  {t.wal2pc.twoPcDeadlock}
                </div>
                <div className="mt-0.5 font-mono-tech text-lg font-bold text-[#B91C1C]">
                  {twoPcResult.deadlockAbortRatePct.toFixed(2)}%
                </div>
                <div className="font-mono-tech text-[10px] text-[#475569]">
                  {twoPcResult.effectiveCommittedTps.toLocaleString()} TPS ok
                </div>
              </div>

              <div className="rounded-xl border border-[#DDD6C7] bg-white p-2.5">
                <div className="font-mono-tech text-[10px] text-[#64748B]">
                  {t.wal2pc.twoPcInDoubt}
                </div>
                <div className="mt-0.5 font-mono-tech text-lg font-bold text-[#0F172A]">
                  {twoPcResult.inDoubtPreparedXactsOnCrash}
                </div>
                <div className="font-mono-tech text-[10px] text-[#475569]">
                  Slots {twoPcResult.preparedSlotUtilizationPct.toFixed(1)}%
                </div>
              </div>
            </div>

            <div className="space-y-3 font-mono-tech text-xs">
              <div>
                <div className="mb-1 flex justify-between">
                  <span className="text-[#4B5563]">{t.wal2pc.twoPcShards}</span>
                  <span className="font-bold text-[#1D4ED8]">{twoPcReq.participatingShards}</span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={12}
                  step={1}
                  value={twoPcReq.participatingShards}
                  onChange={(e) =>
                    onChangeTwoPcReq({ participatingShards: Number(e.target.value) })
                  }
                  className="w-full"
                />
              </div>

              <div>
                <div className="mb-1 flex justify-between">
                  <span className="text-[#4B5563]">{t.wal2pc.twoPcTps}</span>
                  <span className="font-bold text-[#0F172A]">
                    {twoPcReq.arrivalTps.toLocaleString()} /s
                  </span>
                </div>
                <input
                  type="range"
                  min={200}
                  max={12000}
                  step={200}
                  value={twoPcReq.arrivalTps}
                  onChange={(e) => onChangeTwoPcReq({ arrivalTps: Number(e.target.value) })}
                  className="w-full"
                />
              </div>

              <div>
                <div className="mb-1 flex justify-between">
                  <span className="text-[#4B5563]">{t.wal2pc.twoPcSkew}</span>
                  <span className="font-bold text-[#B45309]">
                    {twoPcReq.hotKeySkewPct.toFixed(0)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={90}
                  step={5}
                  value={twoPcReq.hotKeySkewPct}
                  onChange={(e) => onChangeTwoPcReq({ hotKeySkewPct: Number(e.target.value) })}
                  className="w-full"
                />
              </div>

              <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-[#DDD6C7] bg-white p-2.5">
                <input
                  type="checkbox"
                  checked={twoPcReq.coordinatorCrashSimulated}
                  onChange={(e) =>
                    onChangeTwoPcReq({ coordinatorCrashSimulated: e.target.checked })
                  }
                  className="h-4 w-4 accent-[#B91C1C]"
                />
                <span className="text-[#1F2937]">{t.wal2pc.twoPcCrashToggle}</span>
              </label>
            </div>

            <div className="rounded-xl border border-[#DDD6C7] bg-[#F5F1E7] p-3 text-xs text-[#1E293B]">
              {twoPcResult.recommendedAction}
            </div>
          </div>
        </div>
      )}

      {/* Section 03: MVCC Tuple Bloat & 2^31 XID Wraparound */}
      {activeSection === "mvcc" && (
        <TabMvccLab t={t} mvccReq={mvccReq} onChangeReq={onChangeMvccReq} />
      )}

      {/* Section 04: Co-Located vs Scatter-Gather SQL Planner */}
      {activeSection === "planner" && (
        <TabSqlPlanner t={t} planReq={planReq} onChangeReq={onChangePlanReq} />
      )}

      {/* Section 05: Production Citus / pg_partman DDL & Audit Export */}
      {activeSection === "ddl" && (
        <TabDdlExport
          t={t}
          rebalanceReq={rebalanceReq}
          rebalanceResult={rebalanceResult}
          mvccReq={mvccReq}
        />
      )}
    </section>
  );
}
