import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { Database, Globe, Layers } from "lucide-react";
import {
  DEFAULT_MVCC_REQUEST,
  DEFAULT_REBALANCE_REQUEST,
  DEFAULT_SQL_PLAN_REQUEST,
  simulateRebalance,
  type MvccSimulationRequest,
  type RebalanceRequest,
  type SqlPlanRequest,
} from "./engine";
import { TRANSLATIONS, type Lang } from "./i18n/translations";
import type { ClusterVisualMode } from "./components/ShardRing3D";
import { resolveStudioShortcut } from "./utils/studioMotion";

const TabShardRing = lazy(() => import("./components/TabShardRing"));
const TabMvccLab = lazy(() => import("./components/TabMvccLab"));
const TabSqlPlanner = lazy(() => import("./components/TabSqlPlanner"));
const TabDdlExport = lazy(() => import("./components/TabDdlExport"));

type WorkbenchTab = "ring" | "mvcc" | "planner" | "ddl";
const WORKBENCH_TABS: WorkbenchTab[] = ["ring", "mvcc", "planner", "ddl"];

export default function App() {
  const [lang, setLang] = useState<Lang>("en");
  const [activeTab, setActiveTab] = useState<WorkbenchTab>("ring");
  const [simPaused, setSimPaused] = useState<boolean>(false);
  const [cameraResetSeq, setCameraResetSeq] = useState<number>(0);
  const [showShortcuts, setShowShortcuts] = useState<boolean>(false);

  // Wave 9 VIP Pro Studio Keyboard Shortcuts (1-4 tabs, Space play/pause, R reset camera, L EN/VI, ? legend)
  useEffect(() => {
    const onKeyDown = (ev: KeyboardEvent) => {
      const action = resolveStudioShortcut(ev, WORKBENCH_TABS.length);
      if (!action) return;
      if (action.type === "tab") {
        setActiveTab(WORKBENCH_TABS[action.index]);
      } else if (action.type === "togglePlay") {
        ev.preventDefault();
        setSimPaused((prev) => !prev);
      } else if (action.type === "resetCamera") {
        setCameraResetSeq((n) => n + 1);
      } else if (action.type === "toggleLocale") {
        setLang((prev) => (prev === "en" ? "vi" : "en"));
      } else if (action.type === "toggleHelp") {
        ev.preventDefault();
        setShowShortcuts((prev) => !prev);
      } else if (action.type === "closeHelp") {
        setShowShortcuts(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const [rebalanceReq, setRebalanceReq] = useState<RebalanceRequest>(DEFAULT_REBALANCE_REQUEST);
  const [visualMode, setVisualMode] = useState<ClusterVisualMode>("HOT_SPIKE");
  const [mvccReq, setMvccReq] = useState<MvccSimulationRequest>(DEFAULT_MVCC_REQUEST);
  const [planReq, setPlanReq] = useState<SqlPlanRequest>(DEFAULT_SQL_PLAN_REQUEST);

  const t = TRANSLATIONS[lang];

  const rebalanceResult = useMemo(() => simulateRebalance(rebalanceReq), [rebalanceReq]);

  const tabItems: { id: WorkbenchTab; label: string }[] = [
    { id: "ring", label: t.tabs.ring },
    { id: "mvcc", label: t.tabs.mvcc },
    { id: "planner", label: t.tabs.planner },
    { id: "ddl", label: t.tabs.ddl },
  ];

  return (
    <div className="min-h-screen bg-[#F9F8F4] text-[#111827] cleanroom-grid-bg">
      {/* Top Architectural Cleanroom Header */}
      <header className="sticky top-0 z-30 border-b border-[#E5E2D7] bg-white/92 backdrop-blur-md">
        <div className="mx-auto max-w-[1380px] px-4 py-3 sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 flex-1 items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#1D4ED8] text-white shadow-xs">
                <Database className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-lg font-bold tracking-tight text-[#111827] sm:text-xl">
                    {t.brandTitle}
                  </h1>
                  <span className="rounded-md border border-[#BFDBFE] bg-[#EFF6FF] px-2 py-0.5 font-mono-tech text-[10px] font-bold text-[#1D4ED8]">
                    {t.versionBadge}
                  </span>
                  <span className="hidden rounded-md border border-[#A7F3D0] bg-[#ECFDF5] px-2 py-0.5 font-mono-tech text-[10px] font-bold text-[#047857] sm:inline-block">
                    {t.engineBadge}
                  </span>
                </div>
                <p className="truncate text-xs text-[#4B5563]">{t.brandSubtitle}</p>
              </div>
            </div>

            {/* Bilingual EN / VI Toggle & VIP Shortcut Legend */}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowShortcuts((v) => !v)}
                aria-expanded={showShortcuts}
                aria-label={t.shortcuts.title}
                title="?"
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 font-mono-tech text-xs font-semibold transition ${
                  showShortcuts
                    ? "border-[#1D4ED8] bg-[#EFF6FF] text-[#1D4ED8]"
                    : "border-[#E5E2D7] bg-[#F9F8F4] text-[#4B5563] hover:border-[#CBD5E1] hover:text-[#111827]"
                }`}
              >
                <span className="shortcut-kbd">?</span>
                <span>{t.shortcuts.btnLabel}</span>
              </button>
              <div
                className="inline-flex items-center rounded-lg border border-[#E5E2D7] bg-[#F9F8F4] p-0.5 font-mono-tech text-xs"
                role="group"
                aria-label="Language switch"
              >
                <Globe className="mx-1.5 h-3.5 w-3.5 text-[#6B7280]" />
                <button
                  type="button"
                  onClick={() => setLang("en")}
                  className={`rounded-md px-2.5 py-1 font-semibold transition ${
                    lang === "en"
                      ? "bg-[#1D4ED8] text-white"
                      : "text-[#4B5563] hover:text-[#111827]"
                  }`}
                >
                  EN
                </button>
                <button
                  type="button"
                  onClick={() => setLang("vi")}
                  className={`rounded-md px-2.5 py-1 font-semibold transition ${
                    lang === "vi"
                      ? "bg-[#1D4ED8] text-white"
                      : "text-[#4B5563] hover:text-[#111827]"
                  }`}
                >
                  VI
                </button>
              </div>
            </div>
          </div>

          {/* 4 Interactive Workbench Tabs */}
          <nav
            className="mt-3 flex gap-2 overflow-x-auto pb-0.5"
            aria-label="Hydra PG Workbench Tabs"
          >
            {tabItems.map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`shrink-0 rounded-lg border px-3 py-2 font-mono-tech text-[11px] font-semibold transition sm:text-xs ${
                    active
                      ? "border-[#1D4ED8] bg-[#EFF6FF] text-[#1D4ED8] shadow-xs"
                      : "border-[#E5E2D7] bg-[#F9F8F4] text-[#4B5563] hover:border-[#CBD5E1] hover:bg-white hover:text-[#111827]"
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </nav>
        </div>
      </header>

      {/* Main Cleanroom Workbench Stage */}
      <main className="mx-auto max-w-[1380px] px-4 py-5 sm:px-6">
        <Suspense
          fallback={
            <div className="cleanroom-card flex h-72 items-center justify-center rounded-2xl font-mono-tech text-xs text-[#6B7280]">
              <Layers className="mr-2 h-4 w-4 animate-pulse text-[#1D4ED8]" />
              {t.common.loadingView}
            </div>
          }
        >
          {activeTab === "ring" && (
            <TabShardRing
              t={t}
              rebalanceReq={rebalanceReq}
              onChangeReq={(patch) => setRebalanceReq((prev) => ({ ...prev, ...patch }))}
              visualMode={visualMode}
              onChangeVisualMode={setVisualMode}
              rebalanceResult={rebalanceResult}
              paused={simPaused}
              onTogglePause={() => setSimPaused((v) => !v)}
              cameraResetSeq={cameraResetSeq}
              onResetCamera={() => setCameraResetSeq((n) => n + 1)}
            />
          )}

          {activeTab === "mvcc" && (
            <TabMvccLab
              t={t}
              mvccReq={mvccReq}
              onChangeReq={(patch) => setMvccReq((prev) => ({ ...prev, ...patch }))}
            />
          )}

          {activeTab === "planner" && (
            <TabSqlPlanner
              t={t}
              planReq={planReq}
              onChangeReq={(patch) => setPlanReq((prev) => ({ ...prev, ...patch }))}
            />
          )}

          {activeTab === "ddl" && (
            <TabDdlExport
              t={t}
              rebalanceReq={rebalanceReq}
              rebalanceResult={rebalanceResult}
              mvccReq={mvccReq}
            />
          )}
        </Suspense>
      </main>

      {/* Compact Cleanroom Footer */}
      <footer className="mt-8 border-t border-[#E5E2D7] bg-white/80 py-4">
        <div className="mx-auto flex max-w-[1380px] flex-wrap items-center justify-between gap-2 px-4 font-mono-tech text-[11px] text-[#6B7280] sm:px-6">
          <span>
            HYDRA PG v3.0 // Distributed PostgreSQL Sharding, Consistent-Hash Rebalancer &amp; MVCC Freeze Lab
          </span>
          <span>.NET 10 Minimal API + Deterministic TS Twin | Zero-Downtime pgoutput WAL</span>
        </div>
      </footer>

      {showShortcuts && (
        <aside
          className="shortcut-legend-popover"
          role="dialog"
          aria-label={t.shortcuts.title}
          data-testid="shortcut-legend"
        >
          <div className="shortcut-legend-head">
            <span>{t.shortcuts.title}</span>
            <button
              type="button"
              className="shortcut-close-btn"
              onClick={() => setShowShortcuts(false)}
              aria-label={t.shortcuts.close}
            >
              ESC
            </button>
          </div>
          <ul className="shortcut-legend-list">
            <li>
              <kbd className="shortcut-kbd">1-4</kbd>
              <span>{t.shortcuts.tabs}</span>
            </li>
            <li>
              <kbd className="shortcut-kbd">Space</kbd>
              <span>{t.shortcuts.playPause}</span>
            </li>
            <li>
              <kbd className="shortcut-kbd">R</kbd>
              <span>{t.shortcuts.resetCam}</span>
            </li>
            <li>
              <kbd className="shortcut-kbd">L</kbd>
              <span>{t.shortcuts.locale}</span>
            </li>
            <li>
              <kbd className="shortcut-kbd">?</kbd>
              <span>{t.shortcuts.legend}</span>
            </li>
          </ul>
        </aside>
      )}
    </div>
  );
}
