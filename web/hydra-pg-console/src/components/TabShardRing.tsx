import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import {
  Camera,
  Flame,
  GitBranch,
  RotateCcw,
  Search,
  CheckCircle2,
  Activity,
} from "lucide-react";
import {
  buildBaselineShards,
  buildShardIds,
  ConsistentHashRing,
  simulateRebalance,
  type HashRingAlgorithm,
  type RebalanceRequest,
  type RebalanceResult,
} from "../engine";
import type { TranslationPack } from "../i18n/translations";
import type { CameraPreset, ClusterVisualMode } from "./ShardRing3D";
import ShardLoadChart from "./ShardLoadChart";

const ShardRing3D = lazy(() => import("./ShardRing3D"));

interface TabShardRingProps {
  t: TranslationPack;
  rebalanceReq: RebalanceRequest;
  onChangeReq: (patch: Partial<RebalanceRequest>) => void;
  visualMode: ClusterVisualMode;
  onChangeVisualMode: (mode: ClusterVisualMode) => void;
  rebalanceResult: RebalanceResult;
  paused?: boolean;
  onTogglePause?: () => void;
  cameraResetSeq?: number;
  onResetCamera?: () => void;
}

export default function TabShardRing({
  t,
  rebalanceReq,
  onChangeReq,
  visualMode,
  onChangeVisualMode,
  rebalanceResult,
  paused = false,
  onTogglePause,
  cameraResetSeq = 0,
  onResetCamera,
}: TabShardRingProps) {
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>("RING");
  const [probeKey, setProbeKey] = useState("tenant-enterprise-hot#b000");

  useEffect(() => {
    if (cameraResetSeq > 0) {
      setCameraPreset("RING");
    }
  }, [cameraResetSeq]);

  const baseline = useMemo(
    () =>
      buildBaselineShards(
        rebalanceReq.shardCount,
        rebalanceReq.vnodesPerShard,
        rebalanceReq.hashAlgorithm,
        rebalanceReq.totalLogicalKeys
      ),
    [
      rebalanceReq.shardCount,
      rebalanceReq.vnodesPerShard,
      rebalanceReq.hashAlgorithm,
      rebalanceReq.totalLogicalKeys,
    ]
  );

  const activeShards = useMemo(() => {
    if (visualMode === "BALANCED") return baseline.shards;
    if (visualMode === "HOT_SPIKE") return rebalanceResult.shardsBefore;
    return rebalanceResult.shardsAfter;
  }, [visualMode, baseline.shards, rebalanceResult.shardsBefore, rebalanceResult.shardsAfter]);

  const activeSkew =
    visualMode === "BALANCED"
      ? baseline.skewPct
      : visualMode === "HOT_SPIKE"
        ? rebalanceResult.skewBeforePct
        : rebalanceResult.skewAfterPct;

  const activeHotLoad =
    visualMode === "BALANCED"
      ? baseline.shards.find((s) => s.shardId === rebalanceResult.hotShardId)?.loadSharePct ?? 0
      : visualMode === "HOT_SPIKE"
        ? rebalanceResult.hotShardLoadBeforePct
        : rebalanceResult.hotShardLoadAfterPct;

  const activeRing = useMemo(() => {
    const count =
      visualMode === "REBALANCED"
        ? rebalanceResult.finalShardCount
        : rebalanceResult.initialShardCount;
    return new ConsistentHashRing(
      buildShardIds(count),
      rebalanceReq.vnodesPerShard,
      rebalanceReq.hashAlgorithm
    );
  }, [
    visualMode,
    rebalanceResult.finalShardCount,
    rebalanceResult.initialShardCount,
    rebalanceReq.vnodesPerShard,
    rebalanceReq.hashAlgorithm,
  ]);

  const lookupResult = useMemo(() => {
    const clean = probeKey.trim() || "tenant-enterprise-hot#b000";
    return activeRing.resolveKey(clean);
  }, [activeRing, probeKey]);

  const handleInjectSpike = () => {
    onChangeReq({ hotTenantTrafficPct: 82.0, hotShardIndex: Math.min(3, rebalanceReq.shardCount) });
    onChangeVisualMode("HOT_SPIKE");
    setCameraPreset("HOT_SHARD");
  };

  const handleSplitRebalance = () => {
    onChangeVisualMode("REBALANCED");
    setCameraPreset("RING");
  };

  const handleReset = () => {
    onChangeVisualMode("BALANCED");
    setCameraPreset("RING");
  };

  const modeBadgeStyle =
    visualMode === "HOT_SPIKE"
      ? "border-[#FCA5A5] bg-[#FEF2F2] text-[#B91C1C]"
      : visualMode === "REBALANCED"
        ? "border-[#A7F3D0] bg-[#ECFDF5] text-[#047857]"
        : "border-[#BFDBFE] bg-[#EFF6FF] text-[#1D4ED8]";

  const modeLabel =
    visualMode === "HOT_SPIKE"
      ? t.tab1.modeHotSpike
      : visualMode === "REBALANCED"
        ? t.tab1.modeRebalanced
        : t.tab1.modeBalanced;

  return (
    <div className="space-y-5">
      {/* KPI Telemetry Ribbon */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <div className="cleanroom-card rounded-xl p-3.5">
          <div className="text-[11px] font-mono-tech uppercase tracking-wider text-[#6B7280]">
            {t.tab1.kpiClusterShards}
          </div>
          <div className="mt-1 flex items-baseline gap-1.5">
            <span className="text-2xl font-bold text-[#111827]">
              {activeShards.length}
            </span>
            <span className="text-xs font-mono-tech text-[#1D4ED8]">
              x {rebalanceReq.vnodesPerShard} vn
            </span>
          </div>
        </div>

        <div className="cleanroom-card rounded-xl p-3.5">
          <div className="text-[11px] font-mono-tech uppercase tracking-wider text-[#6B7280]">
            {t.tab1.kpiHooverSkew}
          </div>
          <div className="mt-1 flex items-baseline gap-1.5">
            <span
              className={`text-2xl font-bold ${
                activeSkew > 25
                  ? "text-[#DC2626]"
                  : activeSkew > 10
                    ? "text-[#D97706]"
                    : "text-[#059669]"
              }`}
            >
              {activeSkew.toFixed(1)}%
            </span>
            {visualMode === "REBALANCED" && (
              <span className="text-[11px] font-mono-tech text-[#059669]">
                -{rebalanceResult.skewReductionPct.toFixed(0)}%
              </span>
            )}
          </div>
        </div>

        <div className="cleanroom-card rounded-xl p-3.5">
          <div className="text-[11px] font-mono-tech uppercase tracking-wider text-[#6B7280]">
            {t.tab1.kpiHotShardLoad}
          </div>
          <div className="mt-1 flex items-baseline gap-1.5">
            <span
              className={`text-2xl font-bold ${
                activeHotLoad > 40 ? "text-[#DC2626]" : "text-[#1D4ED8]"
              }`}
            >
              {activeHotLoad.toFixed(1)}%
            </span>
            <span className="text-xs font-mono-tech text-[#6B7280]">
              {rebalanceResult.hotShardId}
            </span>
          </div>
        </div>

        <div className="cleanroom-card rounded-xl p-3.5">
          <div className="text-[11px] font-mono-tech uppercase tracking-wider text-[#6B7280]">
            {t.tab1.kpiKeysMoved}
          </div>
          <div className="mt-1 flex items-baseline gap-1.5">
            <span className="text-2xl font-bold text-[#111827]">
              {rebalanceResult.exactKeysMoved.toLocaleString()}
            </span>
            <span className="text-xs font-mono-tech text-[#0284C7]">
              ({rebalanceResult.keysMovedPct.toFixed(1)}%)
            </span>
          </div>
        </div>

        <div className="cleanroom-card rounded-xl p-3.5">
          <div className="text-[11px] font-mono-tech uppercase tracking-wider text-[#6B7280]">
            {t.tab1.kpiWalLag}
          </div>
          <div className="mt-1 flex items-baseline gap-1.5">
            <span className="text-2xl font-bold text-[#0284C7]">
              {rebalanceResult.walLogicalReplicationLagMs.toFixed(1)}
            </span>
            <span className="text-xs font-mono-tech text-[#6B7280]">{t.common.ms}</span>
          </div>
        </div>

        <div className="cleanroom-card rounded-xl p-3.5">
          <div className="text-[11px] font-mono-tech uppercase tracking-wider text-[#6B7280]">
            {t.tab1.kpiCutoverLock}
          </div>
          <div className="mt-1 flex items-baseline gap-1.5">
            <span className="text-2xl font-bold text-[#059669]">
              {rebalanceResult.cutoverLockMs.toFixed(1)}
            </span>
            <span className="text-xs font-mono-tech text-[#059669]">{t.common.ms}</span>
          </div>
        </div>
      </div>

      {/* Main 3D Stage + Controls */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="cleanroom-card min-w-0 rounded-2xl p-4 sm:p-5 lg:col-span-8">
          <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-bold text-[#111827] sm:text-lg">
                  {t.tab1.sceneTitle}
                </h2>
                <span
                  className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-mono-tech font-semibold ${modeBadgeStyle}`}
                >
                  <Activity className="h-3 w-3" />
                  {modeLabel}
                </span>
              </div>
              <p className="mt-0.5 text-xs font-mono-tech text-[#6B7280]">
                {t.tab1.sceneSubtitle}
              </p>
            </div>

            {/* Camera preset buttons */}
            <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-[#E5E2D7] bg-[#F9F8F4] p-1">
              <Camera className="ml-1.5 h-3.5 w-3.5 text-[#6B7280]" />
              {(
                [
                  ["RING", t.tab1.camRing],
                  ["HOT_SHARD", t.tab1.camHotShard],
                  ["TOP", t.tab1.camTop],
                ] as const
              ).map(([preset, label]) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setCameraPreset(preset)}
                  className={`rounded-md px-2.5 py-1 text-[11px] font-mono-tech font-semibold transition ${
                    cameraPreset === preset
                      ? "bg-[#1D4ED8] text-white shadow-xs"
                      : "text-[#4B5563] hover:bg-white hover:text-[#111827]"
                  }`}
                >
                  {label}
                </button>
              ))}
              {onTogglePause && (
                <button
                  type="button"
                  onClick={onTogglePause}
                  aria-pressed={paused}
                  title="Space"
                  className={`rounded-md px-2.5 py-1 text-[11px] font-mono-tech font-semibold transition ${
                    paused
                      ? "bg-[#D97706] text-white shadow-xs"
                      : "text-[#4B5563] hover:bg-white hover:text-[#111827]"
                  }`}
                >
                  {paused ? t.tab1.btnPlay : t.tab1.btnPause}
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setCameraPreset("RING");
                  onResetCamera?.();
                }}
                title="R"
                className="rounded-md px-2.5 py-1 text-[11px] font-mono-tech font-semibold text-[#4B5563] transition hover:bg-white hover:text-[#111827]"
              >
                {t.tab1.btnResetCam}
              </button>
            </div>
          </div>

          {/* Primary Scenario Trigger Buttons */}
          <div className="mb-3.5 flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleInjectSpike}
              className="inline-flex items-center gap-2 rounded-lg bg-[#DC2626] px-3.5 py-2 text-xs font-mono-tech font-semibold text-white shadow-xs transition hover:bg-[#B91C1C]"
            >
              <Flame className="h-3.5 w-3.5" />
              {t.tab1.btnInjectSpike}
            </button>
            <button
              type="button"
              onClick={handleSplitRebalance}
              className="inline-flex items-center gap-2 rounded-lg bg-[#059669] px-3.5 py-2 text-xs font-mono-tech font-semibold text-white shadow-xs transition hover:bg-[#047857]"
            >
              <GitBranch className="h-3.5 w-3.5" />
              {t.tab1.btnSplitRebalance}
            </button>
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#D6D3C4] bg-white px-3 py-2 text-xs font-mono-tech font-semibold text-[#374151] transition hover:bg-[#F9F8F4]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              {t.tab1.btnResetCluster}
            </button>
          </div>

          <Suspense
            fallback={
              <div className="flex h-[380px] items-center justify-center rounded-xl border border-[#E5E2D7] bg-[#F3F1E8] text-xs font-mono-tech text-[#6B7280] sm:h-[430px]">
                {t.common.loadingView}
              </div>
            }
          >
            <ShardRing3D
              shards={activeShards}
              hotShardId={rebalanceResult.hotShardId}
              mode={visualMode}
              cameraPreset={cameraPreset}
              vnodesPerShard={rebalanceReq.vnodesPerShard}
              dragHint={t.tab1.dragHint}
              paused={paused}
              resetSignal={cameraResetSeq}
              pausedLabel={t.tab1.pausedGpu}
              reducedLabel={t.tab1.reducedGpu}
            />
          </Suspense>
        </div>

        {/* Right Side Controls + Key Lookup */}
        <div className="flex min-w-0 flex-col gap-5 lg:col-span-4">
          <div className="cleanroom-card rounded-2xl p-4 sm:p-5">
            <h3 className="mb-3.5 text-sm font-bold text-[#111827]">
              {t.tab1.controlsTitle}
            </h3>

            <div className="space-y-3.5 text-xs">
              <div>
                <div className="mb-1 flex justify-between font-mono-tech">
                  <span className="text-[#4B5563]">{t.tab1.initialShards}</span>
                  <span className="font-semibold text-[#1D4ED8]">{rebalanceReq.shardCount}</span>
                </div>
                <input
                  type="range"
                  min={4}
                  max={14}
                  step={1}
                  value={rebalanceReq.shardCount}
                  onChange={(e) => {
                    const next = Number(e.target.value);
                    onChangeReq({
                      shardCount: next,
                      hotShardIndex: Math.min(rebalanceReq.hotShardIndex, next),
                    });
                  }}
                  className="w-full"
                />
              </div>

              <div>
                <div className="mb-1 flex justify-between font-mono-tech">
                  <span className="text-[#4B5563]">{t.tab1.vnodesPerShard}</span>
                  <span className="font-semibold text-[#1D4ED8]">
                    {rebalanceReq.vnodesPerShard}
                  </span>
                </div>
                <input
                  type="range"
                  min={32}
                  max={256}
                  step={32}
                  value={rebalanceReq.vnodesPerShard}
                  onChange={(e) => onChangeReq({ vnodesPerShard: Number(e.target.value) })}
                  className="w-full"
                />
              </div>

              <div>
                <div className="mb-1 flex justify-between font-mono-tech">
                  <span className="text-[#4B5563]">{t.tab1.hotTenantPct}</span>
                  <span className="font-semibold text-[#DC2626]">
                    {rebalanceReq.hotTenantTrafficPct.toFixed(0)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={20}
                  max={88}
                  step={2}
                  value={rebalanceReq.hotTenantTrafficPct}
                  onChange={(e) => onChangeReq({ hotTenantTrafficPct: Number(e.target.value) })}
                  className="w-full"
                />
              </div>

              <div>
                <div className="mb-1 flex justify-between font-mono-tech">
                  <span className="text-[#4B5563]">{t.tab1.splitAddShards}</span>
                  <span className="font-semibold text-[#059669]">
                    +{rebalanceReq.splitAdditionalShards} (=&gt; {rebalanceResult.finalShardCount})
                  </span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={4}
                  step={1}
                  value={rebalanceReq.splitAdditionalShards}
                  onChange={(e) =>
                    onChangeReq({ splitAdditionalShards: Number(e.target.value) })
                  }
                  className="w-full"
                />
              </div>

              <div>
                <div className="mb-1 flex justify-between font-mono-tech">
                  <span className="text-[#4B5563]">{t.tab1.walBandwidth}</span>
                  <span className="font-semibold text-[#0284C7]">
                    {rebalanceReq.walBandwidthMbps} MB/s
                  </span>
                </div>
                <input
                  type="range"
                  min={40}
                  max={500}
                  step={10}
                  value={rebalanceReq.walBandwidthMbps}
                  onChange={(e) => onChangeReq({ walBandwidthMbps: Number(e.target.value) })}
                  className="w-full"
                />
              </div>

              <div>
                <div className="mb-1 flex justify-between font-mono-tech">
                  <span className="text-[#4B5563]">{t.tab1.writeQps}</span>
                  <span className="font-semibold text-[#111827]">
                    {rebalanceReq.writeQpsDuringMigration.toLocaleString()} /s
                  </span>
                </div>
                <input
                  type="range"
                  min={500}
                  max={15000}
                  step={500}
                  value={rebalanceReq.writeQpsDuringMigration}
                  onChange={(e) =>
                    onChangeReq({ writeQpsDuringMigration: Number(e.target.value) })
                  }
                  className="w-full"
                />
              </div>

              <div className="pt-1">
                <span className="mb-1.5 block font-mono-tech text-[#4B5563]">
                  {t.common.algorithm}
                </span>
                <div className="grid grid-cols-2 gap-2">
                  {(["SHA256", "FNV1A"] as HashRingAlgorithm[]).map((alg) => (
                    <button
                      key={alg}
                      type="button"
                      onClick={() => onChangeReq({ hashAlgorithm: alg })}
                      className={`rounded-lg border px-3 py-1.5 font-mono-tech text-xs font-semibold transition ${
                        rebalanceReq.hashAlgorithm === alg
                          ? "border-[#1D4ED8] bg-[#EFF6FF] text-[#1D4ED8]"
                          : "border-[#E5E2D7] bg-[#F9F8F4] text-[#4B5563] hover:bg-white"
                      }`}
                    >
                      {alg === "SHA256" ? "SHA-256 (32b)" : "FNV-1a (32b)"}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Deterministic Key Lookup Sandbox */}
          <div className="cleanroom-card rounded-2xl p-4 sm:p-5">
            <h3 className="mb-2.5 flex items-center gap-2 text-sm font-bold text-[#111827]">
              <Search className="h-4 w-4 text-[#1D4ED8]" />
              {t.tab1.lookupTitle}
            </h3>
            <input
              type="text"
              value={probeKey}
              onChange={(e) => setProbeKey(e.target.value)}
              placeholder={t.tab1.lookupPlaceholder}
              className="w-full rounded-lg border border-[#D6D3C4] bg-[#F9F8F4] px-3 py-2 font-mono-tech text-xs text-[#111827] focus:border-[#1D4ED8] focus:bg-white focus:outline-none"
            />
            <div className="mt-3 grid grid-cols-3 gap-2 rounded-lg border border-[#E5E2D7] bg-[#FCFBF8] p-2.5 text-[11px] font-mono-tech">
              <div>
                <div className="text-[#6B7280]">{t.tab1.lookupTarget}</div>
                <div className="mt-0.5 font-bold text-[#1D4ED8]">{lookupResult.shardId}</div>
              </div>
              <div>
                <div className="text-[#6B7280]">{t.tab1.lookupHash}</div>
                <div className="mt-0.5 font-bold text-[#111827]">
                  0x{lookupResult.keyHash.toString(16).padStart(8, "0")}
                </div>
              </div>
              <div>
                <div className="text-[#6B7280]">{t.tab1.lookupAngle}</div>
                <div className="mt-0.5 font-bold text-[#059669]">
                  {lookupResult.ringAngleDeg.toFixed(1)} deg
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Row: Shard Load Skew SVG Chart + Logical Replication Pipeline */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="cleanroom-card min-w-0 rounded-2xl p-4 sm:p-5 lg:col-span-7">
          <h3 className="mb-3 text-sm font-bold text-[#111827]">{t.tab1.chartTitle}</h3>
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

        <div className="cleanroom-card min-w-0 rounded-2xl p-4 sm:p-5 lg:col-span-5">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-[#111827]">{t.tab1.phasesTitle}</h3>
            <span className="rounded-full border border-[#A7F3D0] bg-[#ECFDF5] px-2.5 py-0.5 font-mono-tech text-[10px] font-bold text-[#047857]">
              {t.common.zeroDowntime}
            </span>
          </div>
          <div className="space-y-2.5">
            {rebalanceResult.phases.map((phase) => (
              <div
                key={phase.step}
                className="rounded-lg border border-[#E5E2D7] bg-[#FCFBF8] p-2.5"
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-[#111827]">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#059669]" />
                    <span>
                      0{phase.step}. {phase.title}
                    </span>
                  </span>
                  <span className="shrink-0 font-mono-tech text-[11px] font-semibold text-[#1D4ED8]">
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
  );
}

export { simulateRebalance };
