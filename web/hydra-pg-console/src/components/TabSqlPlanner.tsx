import { useMemo } from "react";
import { Cpu, Network, Zap, AlertOctagon, CheckCircle2 } from "lucide-react";
import { explainDistributedSql, type SqlPlanRequest } from "../engine";
import type { TranslationPack } from "../i18n/translations";

interface TabSqlPlannerProps {
  t: TranslationPack;
  planReq: SqlPlanRequest;
  onChangeReq: (patch: Partial<SqlPlanRequest>) => void;
}

const SHARD_KEY_OPTIONS = ["tenant_id", "warehouse_id", "region_id", "sku_id"];

export default function TabSqlPlanner({ t, planReq, onChangeReq }: TabSqlPlannerProps) {
  const result = useMemo(() => explainDistributedSql(planReq), [planReq]);

  const maxBenchMs = Math.max(result.scatterGatherBaselineMs, result.totalLatencyMs, 5);

  return (
    <div className="space-y-5">
      {/* Header & Quick Scenario Presets */}
      <div className="cleanroom-card rounded-2xl p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-[#111827] sm:text-lg">{t.tab3.title}</h2>
            <p className="mt-0.5 text-xs font-mono-tech text-[#6B7280]">{t.tab3.subtitle}</p>
          </div>
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-mono-tech text-xs font-bold ${
              result.isCoLocated
                ? "border-[#A7F3D0] bg-[#ECFDF5] text-[#047857]"
                : "border-[#FCA5A5] bg-[#FEF2F2] text-[#B91C1C]"
            }`}
          >
            {result.isCoLocated ? (
              <CheckCircle2 className="h-3.5 w-3.5" />
            ) : (
              <AlertOctagon className="h-3.5 w-3.5" />
            )}
            {result.strategy}
          </span>
        </div>

        <div className="mt-3.5 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() =>
              onChangeReq({
                leftShardKey: "tenant_id",
                rightShardKey: "tenant_id",
                hasSingleTenantFilter: true,
                rightTableIsReference: false,
              })
            }
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#059669] px-3 py-2 font-mono-tech text-xs font-semibold text-white transition hover:bg-[#047857]"
          >
            <Zap className="h-3.5 w-3.5" />
            {t.tab3.presetColocated}
          </button>

          <button
            type="button"
            onClick={() =>
              onChangeReq({
                leftShardKey: "tenant_id",
                rightShardKey: "warehouse_id",
                hasSingleTenantFilter: false,
                rightTableIsReference: false,
              })
            }
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#DC2626] px-3 py-2 font-mono-tech text-xs font-semibold text-white transition hover:bg-[#B91C1C]"
          >
            <Network className="h-3.5 w-3.5" />
            {t.tab3.presetScatter}
          </button>

          <button
            type="button"
            onClick={() =>
              onChangeReq({
                leftShardKey: "tenant_id",
                rightShardKey: "tenant_id",
                hasSingleTenantFilter: false,
                rightTableIsReference: false,
              })
            }
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#BFDBFE] bg-[#EFF6FF] px-3 py-2 font-mono-tech text-xs font-semibold text-[#1D4ED8] transition hover:bg-[#DBEAFE]"
          >
            <Cpu className="h-3.5 w-3.5" />
            {t.tab3.presetParallel}
          </button>

          <button
            type="button"
            onClick={() =>
              onChangeReq({
                leftShardKey: "tenant_id",
                rightShardKey: "sku_id",
                hasSingleTenantFilter: true,
                rightTableIsReference: true,
              })
            }
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#D6D3C4] bg-white px-3 py-2 font-mono-tech text-xs font-semibold text-[#374151] transition hover:bg-[#F9F8F4]"
          >
            {t.tab3.presetReference}
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <div className="cleanroom-card rounded-xl p-3.5">
          <div className="text-[11px] font-mono-tech uppercase text-[#6B7280]">
            {t.tab3.kpiSelectedLatency}
          </div>
          <div
            className={`mt-1 text-2xl font-bold ${
              result.totalLatencyMs <= 5
                ? "text-[#059669]"
                : result.totalLatencyMs <= 15
                  ? "text-[#D97706]"
                  : "text-[#DC2626]"
            }`}
          >
            {result.totalLatencyMs.toFixed(2)} {t.common.ms}
          </div>
        </div>

        <div className="cleanroom-card rounded-xl p-3.5">
          <div className="text-[11px] font-mono-tech uppercase text-[#6B7280]">
            {t.tab3.kpiCoLocatedBase}
          </div>
          <div className="mt-1 text-2xl font-bold text-[#059669]">
            {result.coLocatedBaselineMs.toFixed(2)} {t.common.ms}
          </div>
        </div>

        <div className="cleanroom-card rounded-xl p-3.5">
          <div className="text-[11px] font-mono-tech uppercase text-[#6B7280]">
            {t.tab3.kpiScatterBase}
          </div>
          <div className="mt-1 text-2xl font-bold text-[#DC2626]">
            {result.scatterGatherBaselineMs.toFixed(2)} {t.common.ms}
          </div>
        </div>

        <div className="cleanroom-card rounded-xl p-3.5">
          <div className="text-[11px] font-mono-tech uppercase text-[#6B7280]">
            {t.tab3.kpiSpeedup}
          </div>
          <div className="mt-1 text-2xl font-bold text-[#1D4ED8]">
            {result.speedupVsScatterGather.toFixed(1)}x
          </div>
        </div>

        <div className="cleanroom-card rounded-xl p-3.5">
          <div className="text-[11px] font-mono-tech uppercase text-[#6B7280]">
            {t.tab3.kpiShardsTouched}
          </div>
          <div className="mt-1 text-2xl font-bold text-[#111827]">
            {result.shardsTouched} / {result.shardCount}
          </div>
        </div>

        <div className="cleanroom-card rounded-xl p-3.5">
          <div className="text-[11px] font-mono-tech uppercase text-[#6B7280]">
            {t.tab3.kpiMeshLinks}
          </div>
          <div
            className={`mt-1 text-2xl font-bold ${
              result.meshConnections > result.shardCount ? "text-[#DC2626]" : "text-[#059669]"
            }`}
          >
            {result.meshConnections}
          </div>
          <div className="font-mono-tech text-[11px] text-[#6B7280]">
            {result.networkShuffleKb.toFixed(0)} {t.common.kb}
          </div>
        </div>
      </div>

      {/* Controls + Benchmark Bars + EXPLAIN Terminal */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="cleanroom-card min-w-0 rounded-2xl p-4 sm:p-5 lg:col-span-4">
          <h3 className="mb-3.5 text-sm font-bold text-[#111827]">{t.tab3.controlsTitle}</h3>
          <div className="space-y-3.5 text-xs font-mono-tech">
            <div>
              <label className="mb-1 block text-[#4B5563]">{t.tab3.leftShardKey}</label>
              <select
                value={planReq.leftShardKey}
                onChange={(e) => onChangeReq({ leftShardKey: e.target.value })}
                className="w-full rounded-lg border border-[#D6D3C4] bg-[#F9F8F4] px-2.5 py-2 text-xs text-[#111827]"
              >
                {SHARD_KEY_OPTIONS.map((k) => (
                  <option key={k} value={k}>
                    {k}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-[#4B5563]">{t.tab3.rightShardKey}</label>
              <select
                value={planReq.rightShardKey}
                onChange={(e) => onChangeReq({ rightShardKey: e.target.value })}
                className="w-full rounded-lg border border-[#D6D3C4] bg-[#F9F8F4] px-2.5 py-2 text-xs text-[#111827]"
              >
                {SHARD_KEY_OPTIONS.map((k) => (
                  <option key={k} value={k}>
                    {k}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <div className="mb-1 flex justify-between">
                <span className="text-[#4B5563]">{t.common.shards}</span>
                <span className="font-bold text-[#1D4ED8]">{planReq.shardCount}</span>
              </div>
              <input
                type="range"
                min={4}
                max={16}
                step={1}
                value={planReq.shardCount}
                onChange={(e) => onChangeReq({ shardCount: Number(e.target.value) })}
                className="w-full"
              />
            </div>

            <div>
              <div className="mb-1 flex justify-between">
                <span className="text-[#4B5563]">{t.tab3.rowsPerShard}</span>
                <span className="font-bold text-[#111827]">
                  {planReq.rowsPerShard.toLocaleString()}
                </span>
              </div>
              <input
                type="range"
                min={50_000}
                max={2_000_000}
                step={50_000}
                value={planReq.rowsPerShard}
                onChange={(e) => onChangeReq({ rowsPerShard: Number(e.target.value) })}
                className="w-full"
              />
            </div>

            <div>
              <div className="mb-1 flex justify-between">
                <span className="text-[#4B5563]">{t.tab3.networkRtt}</span>
                <span className="font-bold text-[#1D4ED8]">
                  {planReq.networkRttMs.toFixed(1)} ms
                </span>
              </div>
              <input
                type="range"
                min={0.4}
                max={8.0}
                step={0.2}
                value={planReq.networkRttMs}
                onChange={(e) => onChangeReq({ networkRttMs: Number(e.target.value) })}
                className="w-full"
              />
            </div>

            <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-[#E5E2D7] bg-[#FCFBF8] p-2.5">
              <input
                type="checkbox"
                checked={planReq.hasSingleTenantFilter}
                onChange={(e) => onChangeReq({ hasSingleTenantFilter: e.target.checked })}
                className="h-4 w-4 accent-[#1D4ED8]"
              />
              <span className="text-[#374151]">{t.tab3.singleTenantFilter}</span>
            </label>

            <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-[#E5E2D7] bg-[#FCFBF8] p-2.5">
              <input
                type="checkbox"
                checked={planReq.rightTableIsReference}
                onChange={(e) => onChangeReq({ rightTableIsReference: e.target.checked })}
                className="h-4 w-4 accent-[#1D4ED8]"
              />
              <span className="text-[#374151]">{t.tab3.referenceTableToggle}</span>
            </label>
          </div>
        </div>

        <div className="flex min-w-0 flex-col gap-5 lg:col-span-8">
          {/* Latency Comparison Visual */}
          <div className="cleanroom-card rounded-2xl p-4 sm:p-5">
            <h3 className="mb-3.5 text-sm font-bold text-[#111827]">{t.tab3.breakdownTitle}</h3>

            <div className="space-y-3 font-mono-tech text-xs">
              <div>
                <div className="mb-1 flex justify-between">
                  <span className="font-semibold text-[#047857]">
                    CO-LOCATED SINGLE-SHARD JOIN
                  </span>
                  <span className="font-bold text-[#059669]">
                    {result.coLocatedBaselineMs.toFixed(2)} ms
                  </span>
                </div>
                <div className="h-5 w-full overflow-hidden rounded-md bg-[#F3F1E8]">
                  <div
                    className="h-full rounded-md bg-[#059669] transition-all duration-300"
                    style={{
                      width: `${Math.max(4, (result.coLocatedBaselineMs / maxBenchMs) * 100)}%`,
                    }}
                  />
                </div>
              </div>

              <div>
                <div className="mb-1 flex justify-between">
                  <span className="font-semibold text-[#B91C1C]">
                    SCATTER-GATHER CROSS-SHARD BROADCAST ({result.shardCount}x
                    {result.shardCount - 1} mesh)
                  </span>
                  <span className="font-bold text-[#DC2626]">
                    {result.scatterGatherBaselineMs.toFixed(2)} ms
                  </span>
                </div>
                <div className="h-5 w-full overflow-hidden rounded-md bg-[#F3F1E8]">
                  <div
                    className="h-full rounded-md bg-[#DC2626] transition-all duration-300"
                    style={{
                      width: `${Math.min(100, (result.scatterGatherBaselineMs / maxBenchMs) * 100)}%`,
                    }}
                  />
                </div>
              </div>

              {/* Phase Breakdown Pills */}
              <div className="grid grid-cols-2 gap-2.5 pt-2 sm:grid-cols-4">
                <div className="rounded-lg border border-[#E5E2D7] bg-[#FCFBF8] p-2.5">
                  <div className="text-[10px] text-[#6B7280]">{t.tab3.planning}</div>
                  <div className="mt-0.5 font-bold text-[#111827]">
                    {result.planningMs.toFixed(2)} ms
                  </div>
                </div>
                <div className="rounded-lg border border-[#E5E2D7] bg-[#FCFBF8] p-2.5">
                  <div className="text-[10px] text-[#6B7280]">{t.tab3.networkShuffle}</div>
                  <div className="mt-0.5 font-bold text-[#DC2626]">
                    {result.networkShuffleMs.toFixed(2)} ms
                  </div>
                </div>
                <div className="rounded-lg border border-[#E5E2D7] bg-[#FCFBF8] p-2.5">
                  <div className="text-[10px] text-[#6B7280]">{t.tab3.shardExecution}</div>
                  <div className="mt-0.5 font-bold text-[#1D4ED8]">
                    {result.executionMs.toFixed(2)} ms
                  </div>
                </div>
                <div className="rounded-lg border border-[#E5E2D7] bg-[#FCFBF8] p-2.5">
                  <div className="text-[10px] text-[#6B7280]">{t.tab3.coordinatorMerge}</div>
                  <div className="mt-0.5 font-bold text-[#059669]">
                    {result.coordinatorMergeMs.toFixed(2)} ms
                  </div>
                </div>
              </div>
            </div>

            <div
              className={`mt-4 rounded-xl border p-3 text-xs ${
                result.isCoLocated
                  ? "border-[#A7F3D0] bg-[#ECFDF5] text-[#065F46]"
                  : "border-[#FCA5A5] bg-[#FEF2F2] text-[#991B1B]"
              }`}
            >
              <span className="font-mono-tech font-bold uppercase">{t.tab3.hintTitle}: </span>
              {result.optimizationHint}
            </div>
          </div>

          {/* EXPLAIN ANALYZE Viewer */}
          <div className="cleanroom-card rounded-2xl p-4 sm:p-5">
            <h3 className="mb-2.5 text-sm font-bold text-[#111827]">{t.tab3.explainTitle}</h3>
            <pre className="overflow-x-auto rounded-xl bg-[#111827] p-4 font-mono-tech text-[11.5px] leading-relaxed text-[#E5E7EB]">
              {result.explainAnalyzeLines.join("\n")}
            </pre>
          </div>
        </div>
      </div>
    </div>
  );
}
