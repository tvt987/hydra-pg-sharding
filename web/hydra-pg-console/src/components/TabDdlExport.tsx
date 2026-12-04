import { useMemo, useState } from "react";
import { Check, Code2, Copy, Download, FileJson } from "lucide-react";
import {
  exportClusterDdl,
  type MvccSimulationRequest,
  type RebalanceRequest,
  type RebalanceResult,
} from "../engine";
import type { TranslationPack } from "../i18n/translations";

interface TabDdlExportProps {
  t: TranslationPack;
  rebalanceReq: RebalanceRequest;
  rebalanceResult: RebalanceResult;
  mvccReq: MvccSimulationRequest;
}

type DdlArtifactKey = "citus" | "partman" | "logical" | "health";

export default function TabDdlExport({
  t,
  rebalanceReq,
  rebalanceResult,
  mvccReq,
}: TabDdlExportProps) {
  const [schemaName, setSchemaName] = useState("hydra_core");
  const [distColumn, setDistColumn] = useState("tenant_id");
  const [activeArtifact, setActiveArtifact] = useState<DdlArtifactKey>("citus");
  const [copied, setCopied] = useState(false);

  const exported = useMemo(
    () =>
      exportClusterDdl({
        schemaName,
        distributionColumn: distColumn,
        shardCount: rebalanceResult.finalShardCount,
        hotShardIndex: Math.min(rebalanceReq.hotShardIndex, rebalanceResult.finalShardCount),
        pageFillfactor: mvccReq.pageFillfactor,
        autovacuumScaleFactor: mvccReq.autovacuumScaleFactor,
        autovacuumVacuumCostLimit: mvccReq.autovacuumVacuumCostLimit,
        autovacuumFreezeMaxAge: mvccReq.autovacuumFreezeMaxAge,
      }),
    [
      schemaName,
      distColumn,
      rebalanceResult.finalShardCount,
      rebalanceReq.hotShardIndex,
      mvccReq.pageFillfactor,
      mvccReq.autovacuumScaleFactor,
      mvccReq.autovacuumVacuumCostLimit,
      mvccReq.autovacuumFreezeMaxAge,
    ]
  );

  const activeSql =
    activeArtifact === "citus"
      ? exported.citusDdl
      : activeArtifact === "partman"
        ? exported.pgPartmanDdl
        : activeArtifact === "logical"
          ? exported.logicalSplitRunbookSql
          : exported.healthCheckSql;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(activeSql);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  const handleDownloadSql = () => {
    const blob = new Blob([activeSql + "\n"], { type: "text/sql;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `hydra_pg_${activeArtifact}_${exported.shardCount}shards.sql`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportAuditJson = () => {
    const report = {
      engine: "hydra-pg-sharding",
      version: exported.engineVersion,
      generatedAtUtc: new Date().toISOString(),
      clusterConfig: {
        schema: exported.schemaName,
        distributionColumn: distColumn,
        initialShards: rebalanceResult.initialShardCount,
        finalShards: rebalanceResult.finalShardCount,
        vnodesPerShard: rebalanceResult.vnodesPerShard,
        hashAlgorithm: rebalanceResult.hashAlgorithm,
      },
      rebalanceTelemetry: {
        skewBeforePct: rebalanceResult.skewBeforePct,
        skewAfterPct: rebalanceResult.skewAfterPct,
        exactKeysMoved: rebalanceResult.exactKeysMoved,
        walLogicalReplicationLagMs: rebalanceResult.walLogicalReplicationLagMs,
        downtimeMs: rebalanceResult.downtimeMs,
      },
      mvccConfig: {
        pageFillfactor: mvccReq.pageFillfactor,
        autovacuumScaleFactor: mvccReq.autovacuumScaleFactor,
        autovacuumVacuumCostLimit: mvccReq.autovacuumVacuumCostLimit,
        autovacuumFreezeMaxAge: mvccReq.autovacuumFreezeMaxAge,
      },
    };
    const blob = new Blob([JSON.stringify(report, null, 2) + "\n"], {
      type: "application/json;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "hydra_pg_cluster_audit.json";
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      <div className="cleanroom-card rounded-2xl p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-[#111827] sm:text-lg">{t.tab4.title}</h2>
            <p className="mt-0.5 text-xs font-mono-tech text-[#6B7280]">{t.tab4.subtitle}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#D6D3C4] bg-white px-3 py-2 font-mono-tech text-xs font-semibold text-[#111827] transition hover:bg-[#F9F8F4]"
            >
              {copied ? (
                <Check className="h-3.5 w-3.5 text-[#059669]" />
              ) : (
                <Copy className="h-3.5 w-3.5 text-[#1D4ED8]" />
              )}
              {copied ? t.common.copied : t.common.copySql}
            </button>
            <button
              type="button"
              onClick={handleDownloadSql}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#1D4ED8] px-3 py-2 font-mono-tech text-xs font-semibold text-white transition hover:bg-[#1E40AF]"
            >
              <Download className="h-3.5 w-3.5" />
              {t.common.downloadSql}
            </button>
            <button
              type="button"
              onClick={handleExportAuditJson}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#059669] px-3 py-2 font-mono-tech text-xs font-semibold text-white transition hover:bg-[#047857]"
            >
              <FileJson className="h-3.5 w-3.5" />
              {t.common.exportJson}
            </button>
          </div>
        </div>

        {/* Synchronized identifier inputs */}
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label className="mb-1 block font-mono-tech text-[11px] text-[#4B5563]">
              {t.tab4.schemaName}
            </label>
            <input
              type="text"
              value={schemaName}
              onChange={(e) => setSchemaName(e.target.value)}
              className="w-full rounded-lg border border-[#D6D3C4] bg-[#F9F8F4] px-3 py-2 font-mono-tech text-xs text-[#111827] focus:border-[#1D4ED8] focus:bg-white focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block font-mono-tech text-[11px] text-[#4B5563]">
              {t.tab4.distColumn}
            </label>
            <input
              type="text"
              value={distColumn}
              onChange={(e) => setDistColumn(e.target.value)}
              className="w-full rounded-lg border border-[#D6D3C4] bg-[#F9F8F4] px-3 py-2 font-mono-tech text-xs text-[#111827] focus:border-[#1D4ED8] focus:bg-white focus:outline-none"
            />
          </div>
          <div className="rounded-lg border border-[#E5E2D7] bg-[#FCFBF8] px-3 py-2 font-mono-tech text-xs">
            <div className="text-[10px] text-[#6B7280]">SYNCED SHARD TOPOLOGY</div>
            <div className="mt-0.5 font-bold text-[#1D4ED8]">
              {exported.shardCount} Shards | fillfactor={mvccReq.pageFillfactor}
            </div>
          </div>
          <div className="rounded-lg border border-[#E5E2D7] bg-[#FCFBF8] px-3 py-2 font-mono-tech text-xs">
            <div className="text-[10px] text-[#6B7280]">SYNCED AUTOVACUUM</div>
            <div className="mt-0.5 font-bold text-[#059669]">
              sf={mvccReq.autovacuumScaleFactor.toFixed(2)} | cost={mvccReq.autovacuumVacuumCostLimit}
            </div>
          </div>
        </div>
      </div>

      {/* DDL Artifact Switcher & Code Viewport */}
      <div className="cleanroom-card rounded-2xl p-4 sm:p-5">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          {(
            [
              ["citus", t.tab4.citusTab],
              ["partman", t.tab4.partmanTab],
              ["logical", t.tab4.logicalTab],
              ["health", t.tab4.healthTab],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setActiveArtifact(key)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 font-mono-tech text-xs font-semibold transition ${
                activeArtifact === key
                  ? "border-[#1D4ED8] bg-[#EFF6FF] text-[#1D4ED8]"
                  : "border-[#E5E2D7] bg-[#F9F8F4] text-[#4B5563] hover:bg-white"
              }`}
            >
              <Code2 className="h-3.5 w-3.5" />
              {label}
            </button>
          ))}
        </div>

        <pre className="max-h-[480px] overflow-auto rounded-xl bg-[#111827] p-4 font-mono-tech text-[11.5px] leading-relaxed text-[#E5E7EB]">
          {activeSql}
        </pre>

        <p className="mt-3 font-mono-tech text-[11px] text-[#6B7280]">{t.tab4.summaryNote}</p>
      </div>
    </div>
  );
}
