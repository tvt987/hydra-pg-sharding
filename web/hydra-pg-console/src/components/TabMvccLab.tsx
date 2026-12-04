import { useMemo } from "react";
import { AlertTriangle, CheckCircle2, RotateCcw, ShieldAlert, Wrench } from "lucide-react";
import {
  DEFAULT_MVCC_REQUEST,
  simulateMvccVacuum,
  type MvccSimulationRequest,
} from "../engine";
import type { TranslationPack } from "../i18n/translations";
import MvccBloatChart from "./MvccBloatChart";

interface TabMvccLabProps {
  t: TranslationPack;
  mvccReq: MvccSimulationRequest;
  onChangeReq: (patch: Partial<MvccSimulationRequest>) => void;
}

export default function TabMvccLab({ t, mvccReq, onChangeReq }: TabMvccLabProps) {
  const result = useMemo(() => simulateMvccVacuum(mvccReq), [mvccReq]);

  const triggerBloatPct =
    (result.autovacuumTriggerTuples /
      (mvccReq.liveTuples + result.autovacuumTriggerTuples)) *
    100;

  const riskBadgeClass =
    result.xidRiskLevel === "WRAPAROUND_EMERGENCY"
      ? "border-[#FCA5A5] bg-[#FEF2F2] text-[#B91C1C]"
      : result.xidRiskLevel === "ANTI_WRAPAROUND_ACTIVE"
        ? "border-[#FCD34D] bg-[#FFFBEB] text-[#B45309]"
        : result.xidRiskLevel === "ADVISORY"
          ? "border-[#BFDBFE] bg-[#EFF6FF] text-[#1D4ED8]"
          : "border-[#A7F3D0] bg-[#ECFDF5] text-[#047857]";

  const freezeMarkerPct = (result.autovacuumFreezeMaxAge / result.xidWraparoundLimit) * 100;
  const shutdownMarkerPct =
    (result.xidEmergencyShutdownThreshold / result.xidWraparoundLimit) * 100;

  return (
    <div className="space-y-5">
      {/* Header & Presets */}
      <div className="cleanroom-card rounded-2xl p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-[#111827] sm:text-lg">{t.tab2.title}</h2>
            <p className="mt-0.5 text-xs font-mono-tech text-[#6B7280]">{t.tab2.subtitle}</p>
          </div>
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-mono-tech text-xs font-bold ${riskBadgeClass}`}
          >
            {result.xidRiskLevel === "WRAPAROUND_EMERGENCY" ? (
              <ShieldAlert className="h-3.5 w-3.5" />
            ) : result.xidRiskLevel === "SAFE" ? (
              <CheckCircle2 className="h-3.5 w-3.5" />
            ) : (
              <AlertTriangle className="h-3.5 w-3.5" />
            )}
            XID STATUS: {result.xidRiskLevel}
          </span>
        </div>

        <div className="mt-3.5 flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={() =>
              onChangeReq({
                updatesPerSec: 9500,
                deletesPerSec: 1800,
                pageFillfactor: 100,
                autovacuumScaleFactor: 0.2,
                autovacuumVacuumCostLimit: 200,
                currentTableAgeXids: 1_920_000_000,
                xidsPerSec: 22_000,
              })
            }
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#DC2626] px-3.5 py-2 font-mono-tech text-xs font-semibold text-white transition hover:bg-[#B91C1C]"
          >
            <ShieldAlert className="h-3.5 w-3.5" />
            {t.tab2.btnSimulateEmergency}
          </button>

          <button
            type="button"
            onClick={() =>
              onChangeReq({
                updatesPerSec: 3200,
                deletesPerSec: 450,
                pageFillfactor: 80,
                autovacuumScaleFactor: 0.02,
                autovacuumVacuumCostLimit: 2000,
                currentTableAgeXids: 85_000_000,
                xidsPerSec: 8_500,
              })
            }
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#059669] px-3.5 py-2 font-mono-tech text-xs font-semibold text-white transition hover:bg-[#047857]"
          >
            <Wrench className="h-3.5 w-3.5" />
            {t.tab2.btnApplyOptimal}
          </button>

          <button
            type="button"
            onClick={() => onChangeReq({ ...DEFAULT_MVCC_REQUEST })}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#D6D3C4] bg-white px-3 py-2 font-mono-tech text-xs font-semibold text-[#374151] transition hover:bg-[#F9F8F4]"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            {t.tab2.btnRestoreDefault}
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <div className="cleanroom-card rounded-xl p-3.5">
          <div className="text-[11px] font-mono-tech uppercase text-[#6B7280]">
            {t.tab2.kpiPeakBloat}
          </div>
          <div
            className={`mt-1 text-2xl font-bold ${
              result.peakDeadTupleBloatPct > 20
                ? "text-[#DC2626]"
                : result.peakDeadTupleBloatPct > 8
                  ? "text-[#D97706]"
                  : "text-[#059669]"
            }`}
          >
            {result.peakDeadTupleBloatPct.toFixed(1)}%
          </div>
          <div className="font-mono-tech text-[11px] text-[#6B7280]">
            +{result.bloatWasteMb.toFixed(0)} {t.common.mb} waste
          </div>
        </div>

        <div className="cleanroom-card rounded-xl p-3.5">
          <div className="text-[11px] font-mono-tech uppercase text-[#6B7280]">
            {t.tab2.kpiHotRatio}
          </div>
          <div
            className={`mt-1 text-2xl font-bold ${
              result.hotUpdateRatioPct >= 50 ? "text-[#059669]" : "text-[#D97706]"
            }`}
          >
            {result.hotUpdateRatioPct.toFixed(1)}%
          </div>
          <div className="font-mono-tech text-[11px] text-[#6B7280]">
            fillfactor={result.pageFillfactor}
          </div>
        </div>

        <div className="cleanroom-card rounded-xl p-3.5">
          <div className="text-[11px] font-mono-tech uppercase text-[#6B7280]">
            {t.tab2.kpiIoAmp}
          </div>
          <div
            className={`mt-1 text-2xl font-bold ${
              result.ioAmplificationFactor > 2.2 ? "text-[#DC2626]" : "text-[#1D4ED8]"
            }`}
          >
            {result.ioAmplificationFactor.toFixed(2)}x
          </div>
          <div className="font-mono-tech text-[11px] text-[#6B7280]">
            {result.peakTotalHeapSizeMb.toFixed(0)} {t.common.mb} heap
          </div>
        </div>

        <div className="cleanroom-card rounded-xl p-3.5">
          <div className="text-[11px] font-mono-tech uppercase text-[#6B7280]">
            {t.tab2.kpiXidUtil}
          </div>
          <div
            className={`mt-1 text-2xl font-bold ${
              result.xidUtilizationPct > 70
                ? "text-[#DC2626]"
                : result.xidUtilizationPct > 10
                  ? "text-[#D97706]"
                  : "text-[#059669]"
            }`}
          >
            {result.xidUtilizationPct.toFixed(1)}%
          </div>
          <div className="font-mono-tech text-[11px] text-[#6B7280]">
            {(result.currentTableAgeXids / 1_000_000).toFixed(0)}M / 2,147M
          </div>
        </div>

        <div className="cleanroom-card rounded-xl p-3.5">
          <div className="text-[11px] font-mono-tech uppercase text-[#6B7280]">
            {t.tab2.kpiFreezeEta}
          </div>
          <div className="mt-1 text-2xl font-bold text-[#1D4ED8]">
            {result.hoursUntilAntiWraparoundFreeze.toFixed(1)}h
          </div>
          <div className="font-mono-tech text-[11px] text-[#6B7280]">
            shutdown: {result.hoursUntilEmergencyShutdown.toFixed(1)}h
          </div>
        </div>

        <div className="cleanroom-card rounded-xl p-3.5">
          <div className="text-[11px] font-mono-tech uppercase text-[#6B7280]">
            {t.tab2.kpiVacuumStatus}
          </div>
          <div
            className={`mt-1 text-sm font-bold font-mono-tech ${
              result.vacuumLagging ? "text-[#DC2626]" : "text-[#059669]"
            }`}
          >
            {result.vacuumLagging ? t.tab2.vacuumLagging : t.tab2.vacuumHealthy}
          </div>
          <div className="mt-1 font-mono-tech text-[11px] text-[#6B7280]">
            {result.vacuumCyclesCompleted} sweeps / {mvccReq.horizonHours}h
          </div>
        </div>
      </div>

      {/* Main Content Grid */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Controls */}
        <div className="cleanroom-card min-w-0 rounded-2xl p-4 sm:p-5 lg:col-span-4">
          <h3 className="mb-3.5 text-sm font-bold text-[#111827]">{t.tab2.controlsTitle}</h3>
          <div className="space-y-3.5 text-xs font-mono-tech">
            <div>
              <div className="mb-1 flex justify-between">
                <span className="text-[#4B5563]">{t.tab2.fillfactor}</span>
                <span className="font-bold text-[#1D4ED8]">{mvccReq.pageFillfactor}%</span>
              </div>
              <input
                type="range"
                min={50}
                max={100}
                step={5}
                value={mvccReq.pageFillfactor}
                onChange={(e) => onChangeReq({ pageFillfactor: Number(e.target.value) })}
                className="w-full"
              />
            </div>

            <div>
              <div className="mb-1 flex justify-between">
                <span className="text-[#4B5563]">{t.tab2.scaleFactor}</span>
                <span className="font-bold text-[#059669]">
                  {mvccReq.autovacuumScaleFactor.toFixed(3)}
                </span>
              </div>
              <input
                type="range"
                min={0.01}
                max={0.25}
                step={0.01}
                value={mvccReq.autovacuumScaleFactor}
                onChange={(e) => onChangeReq({ autovacuumScaleFactor: Number(e.target.value) })}
                className="w-full"
              />
            </div>

            <div>
              <div className="mb-1 flex justify-between">
                <span className="text-[#4B5563]">{t.tab2.costLimit}</span>
                <span className="font-bold text-[#1D4ED8]">
                  {mvccReq.autovacuumVacuumCostLimit}
                </span>
              </div>
              <input
                type="range"
                min={200}
                max={4000}
                step={200}
                value={mvccReq.autovacuumVacuumCostLimit}
                onChange={(e) =>
                  onChangeReq({ autovacuumVacuumCostLimit: Number(e.target.value) })
                }
                className="w-full"
              />
            </div>

            <div>
              <div className="mb-1 flex justify-between">
                <span className="text-[#4B5563]">{t.tab2.updatesPerSec}</span>
                <span className="font-bold text-[#D97706]">
                  {mvccReq.updatesPerSec.toLocaleString()} /s
                </span>
              </div>
              <input
                type="range"
                min={200}
                max={15000}
                step={200}
                value={mvccReq.updatesPerSec}
                onChange={(e) => onChangeReq({ updatesPerSec: Number(e.target.value) })}
                className="w-full"
              />
            </div>

            <div>
              <div className="mb-1 flex justify-between">
                <span className="text-[#4B5563]">{t.tab2.currentXidAge}</span>
                <span className="font-bold text-[#DC2626]">
                  {(mvccReq.currentTableAgeXids / 1_000_000).toFixed(0)}M
                </span>
              </div>
              <input
                type="range"
                min={20_000_000}
                max={2_050_000_000}
                step={25_000_000}
                value={mvccReq.currentTableAgeXids}
                onChange={(e) => onChangeReq({ currentTableAgeXids: Number(e.target.value) })}
                className="w-full"
              />
            </div>

            <div>
              <div className="mb-1 flex justify-between">
                <span className="text-[#4B5563]">{t.tab2.xidsPerSec}</span>
                <span className="font-bold text-[#111827]">
                  {mvccReq.xidsPerSec.toLocaleString()} /s
                </span>
              </div>
              <input
                type="range"
                min={1000}
                max={40000}
                step={1000}
                value={mvccReq.xidsPerSec}
                onChange={(e) => onChangeReq({ xidsPerSec: Number(e.target.value) })}
                className="w-full"
              />
            </div>

            <div>
              <div className="mb-1 flex justify-between">
                <span className="text-[#4B5563]">{t.tab2.horizonHours}</span>
                <span className="font-bold text-[#111827]">
                  {mvccReq.horizonHours} {t.common.hours}
                </span>
              </div>
              <input
                type="range"
                min={6}
                max={48}
                step={6}
                value={mvccReq.horizonHours}
                onChange={(e) => onChangeReq({ horizonHours: Number(e.target.value) })}
                className="w-full"
              />
            </div>
          </div>
        </div>

        {/* Charts & XID Wraparound Gauge */}
        <div className="flex min-w-0 flex-col gap-5 lg:col-span-8">
          <div className="cleanroom-card rounded-2xl p-4 sm:p-5">
            <h3 className="mb-3 text-sm font-bold text-[#111827]">{t.tab2.chartTitle}</h3>
            <MvccBloatChart
              trajectory={result.trajectory}
              triggerBloatPct={triggerBloatPct}
              triggerLabel={t.tab2.chartTriggerLine}
            />
          </div>

          {/* 2^31 XID Wraparound Horizon Gauge */}
          <div className="cleanroom-card rounded-2xl p-4 sm:p-5">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-[#111827]">{t.tab2.xidGaugeTitle}</h3>
              <span className="font-mono-tech text-xs font-bold text-[#111827]">
                {result.currentTableAgeXids.toLocaleString()} / 2,147,483,648 XIDs
              </span>
            </div>

            <div className="relative mt-3 h-7 w-full overflow-hidden rounded-lg border border-[#D6D3C4] bg-[#F3F1E8]">
              <div
                className={`h-full transition-all duration-300 ${
                  result.xidRiskLevel === "WRAPAROUND_EMERGENCY"
                    ? "bg-[#DC2626]"
                    : result.xidRiskLevel === "ANTI_WRAPAROUND_ACTIVE"
                      ? "bg-[#D97706]"
                      : "bg-[#1D4ED8]"
                }`}
                style={{ width: `${Math.min(100, Math.max(1.5, result.xidUtilizationPct))}%` }}
              />
              {/* 200M Freeze marker */}
              <div
                className="absolute top-0 bottom-0 w-0.5 bg-[#059669]"
                style={{ left: `${Math.min(96, freezeMarkerPct)}%` }}
                title={t.tab2.xidFreezeMark}
              />
              {/* 2.14B Emergency Shutdown marker */}
              <div
                className="absolute top-0 bottom-0 w-0.5 bg-[#DC2626]"
                style={{ left: `${Math.min(99.5, shutdownMarkerPct)}%` }}
                title={t.tab2.xidShutdownMark}
              />
            </div>

            <div className="mt-2 flex flex-wrap justify-between gap-2 font-mono-tech text-[11px] text-[#4B5563]">
              <span className="text-[#059669]">| {t.tab2.xidFreezeMark}</span>
              <span className="text-[#DC2626]">| {t.tab2.xidShutdownMark}</span>
              <span className="font-semibold text-[#111827]">{t.tab2.xidHardLimit}</span>
            </div>

            <div className="mt-4">
              <h4 className="mb-1.5 text-xs font-bold text-[#111827]">{t.tab2.tuningTitle}</h4>
              <pre className="overflow-x-auto rounded-lg bg-[#111827] p-3 font-mono-tech text-[11.5px] leading-relaxed text-[#E5E7EB]">
                {result.recommendedAlterTableSql}
              </pre>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
