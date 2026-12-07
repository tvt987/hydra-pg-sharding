import {
  lazy,
  startTransition,
  Suspense,
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  Activity,
  BookOpen,
  ChevronDown,
  Database,
  Flame,
  GitBranch,
  Globe,
  Layers,
  Lock,
  RotateCcw,
  Search,
  ShieldAlert,
  Sparkles,
} from "lucide-react";
import {
  advanceShardActivityState,
  buildBaselineShards,
  buildShardIds,
  computeJumpConsistentHash,
  computeSha256Uint64,
  ConsistentHashRing,
  createInitialShardActivityState,
  DEFAULT_MVCC_REQUEST,
  DEFAULT_REBALANCE_REQUEST,
  DEFAULT_SQL_PLAN_REQUEST,
  DEFAULT_TWO_PHASE_COMMIT_REQUEST,
  DEFAULT_WAL_REPLICATION_REQUEST,
  getShardActivitySpec,
  selectShardActivityPhase,
  simulateRebalance,
  simulateTwoPhaseCommit,
  simulateWalReplication,
  toggleShardActivityAutoCycle,
  type MvccSimulationRequest,
  type RebalanceRequest,
  type ShardActivityPhaseId,
  type ShardActivityState,
  type SqlPlanRequest,
  type TwoPhaseCommitRequest,
  type WalReplicationRequest,
} from "./engine";
import { HydraAudioFoleyEngine } from "./engines/hydraAudioFoley";
import type { HydraTourStopSpec } from "./engines/hydraGuidedTour";
import { TRANSLATIONS, type Lang } from "./i18n/translations";
import { resolveStudioShortcut } from "./utils/studioMotion";
import type {
  HydraCameraPreset,
  HydraClusterMode,
  HydraLightingPreset,
  HydraSceneState,
} from "./graphics/hydraAstrolabeScene";
import type { WorkbenchSection } from "./components/WorkbenchDeep";

const HydraAstrolabeStage = lazy(() => import("./components/HydraAstrolabeStage"));
const WorkbenchDeep = lazy(() => import("./components/WorkbenchDeep"));
const ProjectDocsDrawer = lazy(() => import("./components/ProjectDocsDrawer"));

const WORKBENCH_SECTIONS: readonly WorkbenchSection[] = [
  "ring",
  "wal2pc",
  "mvcc",
  "planner",
  "ddl",
];

export default function App() {
  const [lang, setLang] = useState<Lang>("en");
  const [activeSection, setActiveSection] = useState<WorkbenchSection>("ring");
  const [deepMounted, setDeepMounted] = useState<boolean>(false);

  const [rebalanceReq, setRebalanceReq] = useState<RebalanceRequest>(DEFAULT_REBALANCE_REQUEST);
  const [walReq, setWalReq] = useState<WalReplicationRequest>(DEFAULT_WAL_REPLICATION_REQUEST);
  const [twoPcReq, setTwoPcReq] = useState<TwoPhaseCommitRequest>(DEFAULT_TWO_PHASE_COMMIT_REQUEST);
  const [mvccReq, setMvccReq] = useState<MvccSimulationRequest>(DEFAULT_MVCC_REQUEST);
  const [planReq, setPlanReq] = useState<SqlPlanRequest>(DEFAULT_SQL_PLAN_REQUEST);

  const [clusterMode, setClusterMode] = useState<HydraClusterMode>("BALANCED");
  const [activityState, setActivityState] = useState<ShardActivityState>(() =>
    createInitialShardActivityState("steady_oltp", false)
  );
  const [lighting, setLighting] = useState<HydraLightingPreset>("daylight");
  const [cameraPreset, setCameraPreset] = useState<HydraCameraPreset>("HERO");
  const [cutawayEnabled, setCutawayEnabled] = useState<boolean>(false);
  const [vacuumActive, setVacuumActive] = useState<boolean>(false);
  const [selectedShardId, setSelectedShardId] = useState<string>("shard-03");
  const [failedShardId, setFailedShardId] = useState<string | null>(null);
  const [probeKey, setProbeKey] = useState<string>("tenant-enterprise-hot#b000");

  const [simPaused, setSimPaused] = useState<boolean>(false);
  const [cameraResetSeq, setCameraResetSeq] = useState<number>(0);
  const [showShortcuts, setShowShortcuts] = useState<boolean>(false);
  const [docsOpen, setDocsOpen] = useState<boolean>(false);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(false);

  const audioEngineRef = useRef<HydraAudioFoleyEngine | null>(null);

  useEffect(() => {
    const engine = new HydraAudioFoleyEngine();
    audioEngineRef.current = engine;
    const unsub = engine.subscribe((snap) => {
      setSoundEnabled(snap.enabled);
    });
    return () => {
      unsub();
      engine.dispose();
      audioEngineRef.current = null;
    };
  }, []);

  useEffect(() => {
    audioEngineRef.current?.setExternalPause("docs", docsOpen);
  }, [docsOpen]);

  useEffect(() => {
    audioEngineRef.current?.setExternalPause("sim", simPaused);
  }, [simPaused]);

  useEffect(() => {
    audioEngineRef.current?.setPhase(activityState.phase, true);
  }, [activityState.phase]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      startTransition(() => {
        setDeepMounted(true);
      });
    }, 350);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!activityState.autoCycle || simPaused) return;
    const spec = getShardActivitySpec(activityState.phase);
    const remainingMs = Math.max(
      250,
      (spec.durationSec - activityState.phaseElapsedSec) * 1000
    );
    const timer = window.setTimeout(() => {
      setActivityState((prev) => {
        if (!prev.autoCycle) return prev;
        const next = advanceShardActivityState(prev, spec.durationSec);
        const nextSpec = getShardActivitySpec(next.phase);
        setFailedShardId(null);
        setClusterMode(nextSpec.targetClusterMode);
        setSelectedShardId(nextSpec.focusShardId);
        return next;
      });
    }, remainingMs);
    return () => window.clearTimeout(timer);
  }, [
    activityState.autoCycle,
    activityState.phase,
    activityState.phaseElapsedSec,
    simPaused,
  ]);

  useEffect(() => {
    const onKeyDown = (ev: KeyboardEvent) => {
      if (docsOpen) return;
      const action = resolveStudioShortcut(ev, WORKBENCH_SECTIONS.length);
      if (!action) return;
      if (action.type === "tab") {
        setDeepMounted(true);
        setActiveSection(WORKBENCH_SECTIONS[action.index]);
      } else if (action.type === "togglePlay") {
        ev.preventDefault();
        setSimPaused((prev) => !prev);
      } else if (action.type === "resetCamera") {
        setCameraPreset("HERO");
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
  }, [docsOpen]);

  const t = TRANSLATIONS[lang];

  const deferredRebalanceReq = useDeferredValue(rebalanceReq);
  const deferredWalReq = useDeferredValue(walReq);
  const deferredTwoPcReq = useDeferredValue(twoPcReq);
  const deferredProbeKey = useDeferredValue(probeKey);

  const rebalanceResult = useMemo(
    () => simulateRebalance(deferredRebalanceReq),
    [deferredRebalanceReq]
  );
  const walResult = useMemo(() => simulateWalReplication(deferredWalReq), [deferredWalReq]);
  const twoPcResult = useMemo(() => simulateTwoPhaseCommit(deferredTwoPcReq), [deferredTwoPcReq]);

  const baseline = useMemo(
    () =>
      buildBaselineShards(
        deferredRebalanceReq.shardCount,
        deferredRebalanceReq.vnodesPerShard,
        deferredRebalanceReq.hashAlgorithm,
        deferredRebalanceReq.totalLogicalKeys
      ),
    [
      deferredRebalanceReq.shardCount,
      deferredRebalanceReq.vnodesPerShard,
      deferredRebalanceReq.hashAlgorithm,
      deferredRebalanceReq.totalLogicalKeys,
    ]
  );

  const activeShards = useMemo(() => {
    if (clusterMode === "BALANCED") return baseline.shards;
    if (clusterMode === "HOT_SPIKE") return rebalanceResult.shardsBefore;
    return rebalanceResult.shardsAfter;
  }, [clusterMode, baseline.shards, rebalanceResult.shardsBefore, rebalanceResult.shardsAfter]);

  const activeRing = useMemo(() => {
    const count = activeShards.length;
    return new ConsistentHashRing(
      buildShardIds(count),
      deferredRebalanceReq.vnodesPerShard,
      deferredRebalanceReq.hashAlgorithm
    );
  }, [activeShards.length, deferredRebalanceReq.vnodesPerShard, deferredRebalanceReq.hashAlgorithm]);

  const probeInfo = useMemo(() => {
    const clean = deferredProbeKey.trim() || "tenant-enterprise-hot#b000";
    const placement = activeRing.resolveKey(clean);
    const jumpBucket = computeJumpConsistentHash(
      computeSha256Uint64(clean),
      activeShards.length
    );
    return {
      placement,
      jumpShardId: `shard-${String(jumpBucket + 1).padStart(2, "0")}`,
    };
  }, [activeRing, deferredProbeKey, activeShards.length]);

  const activeSkew =
    clusterMode === "BALANCED"
      ? baseline.skewPct
      : clusterMode === "HOT_SPIKE"
        ? rebalanceResult.skewBeforePct
        : rebalanceResult.skewAfterPct;

  const activeGini =
    clusterMode === "HOT_SPIKE"
      ? rebalanceResult.giniSkewBefore
      : rebalanceResult.giniSkewAfter;

  const sceneState: HydraSceneState = useMemo(
    () => ({
      shards: activeShards,
      vnodes: activeRing.vnodes,
      hotShardId: rebalanceResult.hotShardId,
      selectedShardId,
      failedShardId,
      mode: clusterMode,
      lighting,
      cameraPreset,
      cutawayEnabled,
      vacuumActive,
      probeAngleDeg: probeInfo.placement.ringAngleDeg,
      probeTargetShardId: probeInfo.placement.shardId,
      walLagMs: walResult.walSenderLagMs,
      twoPcContentionPct: twoPcResult.lockContentionProbabilityPct,
      paused: simPaused,
      activityPhase: activityState.phase,
    }),
    [
      activeShards,
      activeRing.vnodes,
      rebalanceResult.hotShardId,
      selectedShardId,
      failedShardId,
      clusterMode,
      lighting,
      cameraPreset,
      cutawayEnabled,
      vacuumActive,
      probeInfo.placement.ringAngleDeg,
      probeInfo.placement.shardId,
      walResult.walSenderLagMs,
      twoPcResult.lockContentionProbabilityPct,
      simPaused,
      activityState.phase,
    ]
  );

  const modeLabel =
    clusterMode === "HOT_SPIKE"
      ? t.studio.modeHotSpike
      : clusterMode === "REBALANCED"
        ? t.studio.modeRebalanced
        : clusterMode === "FAILOVER"
          ? t.studio.modeFailover
          : clusterMode === "TWO_PC"
            ? t.studio.modeTwoPc
            : t.studio.modeBalanced;

  const lightingLabel =
    lighting === "daylight"
      ? t.studio.daylight
      : lighting === "atelier"
        ? t.studio.atelier
        : t.studio.nightAudit;

  const handleToggleSound = useCallback(() => {
    audioEngineRef.current?.toggle();
  }, []);

  const handleTourStopSync = useCallback((stop: HydraTourStopSpec) => {
    const spec = getShardActivitySpec(stop.linkedPhase);
    audioEngineRef.current?.playTourStepCue(stop.index);
    startTransition(() => {
      setActivityState((prev) => selectShardActivityPhase(prev, stop.linkedPhase, true));
      setFailedShardId(null);
      setVacuumActive(false);
      setClusterMode(spec.targetClusterMode);
      setSelectedShardId(spec.focusShardId);
    });
  }, []);

  const handleToggleCutaway = () => {
    setCutawayEnabled((prev) => {
      const next = !prev;
      setCameraPreset(next ? "MVCC_MACRO" : "HERO");
      return next;
    });
  };

  const handleSelectActivityPhase = (phase: ShardActivityPhaseId) => {
    const spec = getShardActivitySpec(phase);
    startTransition(() => {
      setActivityState((prev) => selectShardActivityPhase(prev, phase, true));
      setFailedShardId(null);
      setVacuumActive(false);
      setClusterMode(spec.targetClusterMode);
      setSelectedShardId(spec.focusShardId);
      setCameraPreset("HERO");
    });
  };

  const handleToggleAutoCycle = () => {
    setActivityState((prev) => toggleShardActivityAutoCycle(prev));
  };

  const handleInjectSkew = () => {
    startTransition(() => {
      setFailedShardId(null);
      setVacuumActive(false);
      setRebalanceReq((prev) => ({
        ...prev,
        hotTenantTrafficPct: 85.0,
        hotShardIndex: Math.min(3, prev.shardCount),
      }));
      setActivityState((prev) => selectShardActivityPhase(prev, "hotspot_skew", true));
      setClusterMode("HOT_SPIKE");
      setSelectedShardId("shard-03");
      setCameraPreset("MVCC_MACRO");
    });
  };

  const handleSplitRebalance = () => {
    audioEngineRef.current?.playRebalanceGlide();
    startTransition(() => {
      setFailedShardId(null);
      setActivityState((prev) => selectShardActivityPhase(prev, "online_split", true));
      setClusterMode("REBALANCED");
      setSelectedShardId("shard-07");
      setCameraPreset("HERO");
    });
  };

  const handleTriggerFailover = () => {
    startTransition(() => {
      setClusterMode("FAILOVER");
      setFailedShardId("shard-03");
      setSelectedShardId("shard-03");
      setWalReq((prev) => ({ ...prev, commitMode: "on", simulatedHealthyStandbys: 1 }));
      setCameraPreset("HERO");
    });
  };

  const handleTriggerVacuum = () => {
    startTransition(() => {
      setVacuumActive((v) => !v);
      setMvccReq((prev) => ({
        ...prev,
        pageFillfactor: 80,
        autovacuumScaleFactor: 0.02,
        autovacuumVacuumCostLimit: 2000,
      }));
    });
  };

  const handleTriggerTwoPc = () => {
    audioEngineRef.current?.playQuorumCommitChime();
    startTransition(() => {
      setFailedShardId(null);
      setClusterMode("TWO_PC");
      setTwoPcReq((prev) => ({ ...prev, participatingShards: 6, hotKeySkewPct: 45 }));
      setCameraPreset("TOP_WAL");
    });
  };

  const handleResetBalanced = () => {
    startTransition(() => {
      setFailedShardId(null);
      setVacuumActive(false);
      setCutawayEnabled(false);
      setActivityState((prev) => selectShardActivityPhase(prev, "steady_oltp", true));
      setClusterMode("BALANCED");
      setSelectedShardId("shard-03");
      setCameraPreset("HERO");
    });
  };

  const scrollToWorkbench = (targetSection?: WorkbenchSection) => {
    startTransition(() => {
      setDeepMounted(true);
      if (targetSection) {
        setActiveSection(targetSection);
      }
    });
    window.setTimeout(() => {
      const el = document.getElementById("deep-workbench");
      el?.scrollIntoView({ behavior: "instant", block: "start" });
    }, 40);
  };

  const selectedSnap =
    activeShards.find((s) => s.shardId === selectedShardId) ?? activeShards[0];

  return (
    <div className="min-h-screen bg-[#F5F1E7] text-[#111827] limestone-grid-bg">
      <header className="sticky top-0 z-30 border-b border-[#DDD6C7] bg-[#FAF7F0]">
        <div className="mx-auto flex max-w-[1416px] items-center justify-between gap-2 px-3 py-2.5 sm:gap-3 sm:px-5">
          <div className="flex min-w-0 items-center gap-2 sm:gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#1D4ED8] text-white">
              <Database className="h-4 w-4" />
            </div>
            <div className="flex min-w-0 flex-wrap items-center gap-1.5 sm:gap-2">
              <h1 className="text-base font-bold tracking-tight text-[#111827] whitespace-nowrap">
                {t.brandTitle}
              </h1>
              <span className="hidden rounded-md border border-[#BFDBFE] bg-[#EFF6FF] px-2 py-0.5 font-mono-tech text-[10px] font-bold text-[#1D4ED8] whitespace-nowrap sm:inline-block">
                {t.studio.twinBadge}
              </span>
              <span className="hidden font-mono-tech text-xs text-[#475569] xl:inline">
                {t.brandSubtitle}
              </span>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={() => scrollToWorkbench("wal2pc")}
              className="hidden items-center gap-1 rounded-lg border border-[#D6CFC0] bg-white px-2.5 py-1.5 font-mono-tech text-xs font-semibold text-[#1E293B] whitespace-nowrap transition hover:border-[#1D4ED8] hover:text-[#1D4ED8] md:inline-flex"
            >
              <ChevronDown className="h-3.5 w-3.5 text-[#1D4ED8]" />
              <span>{t.studio.workbenchJump}</span>
            </button>

            <button
              type="button"
              data-testid="project-docs-launcher"
              onClick={() => {
                setShowShortcuts(false);
                setDocsOpen(true);
              }}
              aria-haspopup="dialog"
              aria-expanded={docsOpen}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2 py-1.5 font-mono-tech text-xs font-bold whitespace-nowrap transition sm:px-2.5 ${
                docsOpen
                  ? "border-[#1D4ED8] bg-[#1D4ED8] text-white"
                  : "border-[#BFDBFE] bg-[#EFF6FF] text-[#1D4ED8] hover:border-[#1D4ED8] hover:bg-[#1D4ED8] hover:text-white"
              }`}
            >
              <BookOpen className="h-3.5 w-3.5 shrink-0" />
              <span className="sm:hidden">{lang === "vi" ? "Tài liệu" : "Docs"}</span>
              <span className="hidden sm:inline">
                {lang === "vi" ? "Tài Liệu Dự Án" : "Docs & Tech"}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setShowShortcuts((v) => !v)}
              aria-expanded={showShortcuts}
              aria-label={t.shortcuts.title}
              title="?"
              className={`inline-flex items-center gap-1 rounded-lg border px-1.5 py-1.5 font-mono-tech text-xs font-semibold whitespace-nowrap transition sm:px-2 ${
                showShortcuts
                  ? "border-[#1D4ED8] bg-[#EFF6FF] text-[#1D4ED8]"
                  : "border-[#DDD6C7] bg-[#F5F1E7] text-[#334155] hover:bg-white"
              }`}
            >
              <span className="shortcut-kbd">?</span>
              <span className="hidden sm:inline">{t.shortcuts.btnLabel}</span>
            </button>

            <div
              className="inline-flex items-center rounded-lg border border-[#DDD6C7] bg-[#F5F1E7] p-0.5 font-mono-tech text-xs"
              role="group"
              aria-label="Language switch"
            >
              <Globe className="mx-1 hidden h-3.5 w-3.5 text-[#475569] sm:block" />
              <button
                type="button"
                onClick={() => setLang("en")}
                className={`rounded-md px-2 py-1 font-bold transition ${
                  lang === "en" ? "bg-[#1D4ED8] text-white" : "text-[#334155] hover:text-[#0F172A]"
                }`}
              >
                EN
              </button>
              <button
                type="button"
                onClick={() => setLang("vi")}
                className={`rounded-md px-2 py-1 font-bold transition ${
                  lang === "vi" ? "bg-[#1D4ED8] text-white" : "text-[#334155] hover:text-[#0F172A]"
                }`}
              >
                VI
              </button>
            </div>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1416px] px-3 py-3.5 sm:px-5">
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="min-w-0 lg:col-span-9">
            <Suspense
              fallback={
                <div
                  className="flex h-[590px] w-full items-center justify-center rounded-2xl border border-[#d6cfc0] bg-[#ece7dc] font-mono-tech text-xs text-[#475569] sm:h-[690px] lg:h-[736px]"
                  data-testid="hydra-hero-stage-loading"
                >
                  <Database className="mr-2 h-4 w-4 text-[#1D4ED8]" />
                  <span>HYDRA PG // Initializing 3D Consistent-Hash Astrolabe...</span>
                </div>
              }
            >
              <HydraAstrolabeStage
                lang={lang}
                state={sceneState}
                resetSignal={cameraResetSeq}
                activityPhase={activityState.phase}
                autoCycle={activityState.autoCycle}
                soundEnabled={soundEnabled}
                onToggleSound={handleToggleSound}
                onTourStopSync={handleTourStopSync}
                onSelectActivityPhase={handleSelectActivityPhase}
                onToggleAutoCycle={handleToggleAutoCycle}
                labels={{
                  daylight: t.studio.daylight,
                  atelier: t.studio.atelier,
                  nightAudit: t.studio.nightAudit,
                  cutaway: t.studio.cutaway,
                  camHero: t.studio.camHero,
                  camMacro: t.studio.camMacro,
                  camTop: t.studio.camTop,
                  camProbe: t.studio.camProbe,
                  pause: t.tab1.btnPause,
                  play: t.tab1.btnPlay,
                  resetCam: t.tab1.btnResetCam,
                  orbitHint: t.studio.orbitHint,
                  modeLabel,
                  lightingLabel,
                  livingBarLabel: t.studio.livingBarLabel,
                  livingAutoCycle: t.studio.livingAutoCycle,
                  livingZeroStall: t.studio.livingZeroStall,
                  phaseSteadyLabel: t.studio.phaseSteadyLabel,
                  phaseSteadyHint: t.studio.phaseSteadyHint,
                  phaseSkewLabel: t.studio.phaseSkewLabel,
                  phaseSkewHint: t.studio.phaseSkewHint,
                  phaseSplitLabel: t.studio.phaseSplitLabel,
                  phaseSplitHint: t.studio.phaseSplitHint,
                  phaseBalancedLabel: t.studio.phaseBalancedLabel,
                  phaseBalancedHint: t.studio.phaseBalancedHint,
                  tourBtn: t.studio.tourBtn,
                  tourStop: t.studio.tourStop,
                  tourPrev: t.studio.tourPrev,
                  tourNext: t.studio.tourNext,
                  tourBadge: t.studio.tourBadge,
                  soundOff: t.studio.soundOff,
                  soundOn: t.studio.soundOn,
                }}
                onChangeLighting={setLighting}
                onChangeCamera={setCameraPreset}
                onToggleCutaway={handleToggleCutaway}
                onTogglePause={() => setSimPaused((v) => !v)}
                onResetCamera={() => {
                  setCameraPreset("HERO");
                  setCameraResetSeq((n) => n + 1);
                }}
                onSelectShard={(sid) => setSelectedShardId(sid)}
              />
            </Suspense>
          </div>

          <aside className="flex min-w-0 flex-col gap-3 lg:col-span-3">
            <div className="cleanroom-card rounded-2xl p-3.5">
              <div className="mb-2.5 flex items-center justify-between gap-2">
                <h2 className="text-xs font-bold tracking-wide text-[#111827] uppercase">
                  {t.studio.railTitle}
                </h2>
                <span className="font-mono-tech text-[10px] font-bold text-[#1D4ED8]">
                  {activeRing.vnodes.length} VN
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2 font-mono-tech">
                <div className="rounded-xl border border-[#E5DFD2] bg-white p-2.5">
                  <div className="text-[10px] text-[#475569]">{t.studio.metricShards}</div>
                  <div className="mt-0.5 text-lg font-bold text-[#111827]">
                    {activeShards.length}
                    <span className="ml-1 text-[11px] font-semibold text-[#1D4ED8]">
                      x{rebalanceReq.vnodesPerShard}
                    </span>
                  </div>
                </div>

                <div className="rounded-xl border border-[#E5DFD2] bg-white p-2.5">
                  <div className="text-[10px] text-[#475569]">{t.studio.metricSkewGini}</div>
                  <div
                    className={`mt-0.5 text-lg font-bold ${
                      activeSkew > 25 ? "text-[#B91C1C]" : "text-[#047857]"
                    }`}
                  >
                    {activeSkew.toFixed(1)}%
                    <span className="ml-1 text-[10px] font-semibold text-[#475569]">
                      /{activeGini.toFixed(2)}
                    </span>
                  </div>
                </div>

                <div className="rounded-xl border border-[#E5DFD2] bg-white p-2.5">
                  <div className="text-[10px] text-[#475569]">{t.studio.metricWalRpo}</div>
                  <div className="mt-0.5 text-base font-bold text-[#0369A1]">
                    {walResult.rpoSeconds === 0
                      ? "0.0s"
                      : `${(walResult.rpoSeconds * 1000).toFixed(0)}ms`}
                    <span className="ml-1 text-[10px] font-semibold text-[#475569]">
                      /{walResult.p99WriteLatencyMs.toFixed(1)}ms
                    </span>
                  </div>
                </div>

                <div className="rounded-xl border border-[#E5DFD2] bg-white p-2.5">
                  <div className="text-[10px] text-[#475569]">{t.studio.metricTwoPcLock}</div>
                  <div className="mt-0.5 text-base font-bold text-[#B45309]">
                    {twoPcResult.lockContentionProbabilityPct.toFixed(0)}%
                    <span className="ml-1 text-[10px] font-semibold text-[#047857]">
                      · 0ms
                    </span>
                  </div>
                </div>
              </div>
            </div>

            <div className="cleanroom-card rounded-2xl p-3.5">
              <div className="grid grid-cols-2 gap-2 font-mono-tech text-[11px]">
                <button
                  type="button"
                  onClick={handleInjectSkew}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-2 font-bold transition ${
                    clusterMode === "HOT_SPIKE"
                      ? "bg-[#991B1B] text-white"
                      : "bg-[#B91C1C] text-white hover:bg-[#991B1B]"
                  }`}
                >
                  <Flame className="h-3.5 w-3.5 shrink-0" />
                  <span>{t.studio.actInjectSkew}</span>
                </button>

                <button
                  type="button"
                  onClick={handleSplitRebalance}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-2 font-bold transition ${
                    clusterMode === "REBALANCED"
                      ? "bg-[#065F46] text-white"
                      : "bg-[#047857] text-white hover:bg-[#065F46]"
                  }`}
                >
                  <GitBranch className="h-3.5 w-3.5 shrink-0" />
                  <span>{t.studio.actSplitRebalance}</span>
                </button>

                <button
                  type="button"
                  onClick={handleTriggerFailover}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-lg border px-2.5 py-2 font-semibold transition ${
                    clusterMode === "FAILOVER"
                      ? "border-[#B91C1C] bg-[#FEF2F2] text-[#991B1B]"
                      : "border-[#DDD6C7] bg-white text-[#1E293B] hover:border-[#B91C1C]"
                  }`}
                >
                  <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-[#B91C1C]" />
                  <span>{t.studio.actFailover}</span>
                </button>

                <button
                  type="button"
                  onClick={handleTriggerVacuum}
                  aria-pressed={vacuumActive}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-lg border px-2.5 py-2 font-semibold transition ${
                    vacuumActive
                      ? "border-[#047857] bg-[#ECFDF5] text-[#065F46]"
                      : "border-[#DDD6C7] bg-white text-[#1E293B] hover:border-[#047857]"
                  }`}
                >
                  <Sparkles className="h-3.5 w-3.5 shrink-0 text-[#047857]" />
                  <span>{t.studio.actVacuumFreeze}</span>
                </button>

                <button
                  type="button"
                  onClick={handleTriggerTwoPc}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-lg border px-2.5 py-2 font-semibold transition ${
                    clusterMode === "TWO_PC"
                      ? "border-[#B45309] bg-[#FFFBEB] text-[#92400E]"
                      : "border-[#DDD6C7] bg-white text-[#1E293B] hover:border-[#B45309]"
                  }`}
                >
                  <Lock className="h-3.5 w-3.5 shrink-0 text-[#B45309]" />
                  <span>{t.studio.actTwoPcWave}</span>
                </button>

                <button
                  type="button"
                  onClick={handleResetBalanced}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#DDD6C7] bg-[#F5F1E7] px-2.5 py-2 font-semibold text-[#1E293B] transition hover:bg-white"
                >
                  <RotateCcw className="h-3.5 w-3.5 shrink-0 text-[#1D4ED8]" />
                  <span>{t.studio.actResetBalanced}</span>
                </button>
              </div>
            </div>

            <div className="cleanroom-card rounded-2xl p-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono-tech text-[11px] font-bold text-[#111827] uppercase">
                  {t.studio.selectedShard}
                </span>
                {selectedSnap && (
                  <span className="font-mono-tech text-[11px] font-bold text-[#1D4ED8]">
                    {selectedSnap.shardId} · {selectedSnap.loadSharePct.toFixed(1)}%
                  </span>
                )}
              </div>

              <div className="mt-2 grid grid-cols-4 gap-1.5 font-mono-tech text-[11px]">
                {activeShards.map((s, idx) => {
                  const active = s.shardId === selectedShardId;
                  const failed = failedShardId === s.shardId;
                  return (
                    <button
                      key={s.shardId}
                      type="button"
                      onClick={() => setSelectedShardId(s.shardId)}
                      className={`rounded-md border px-1.5 py-1 font-bold transition ${
                        failed
                          ? "border-[#B91C1C] bg-[#B91C1C] text-white"
                          : active
                            ? "border-[#1D4ED8] bg-[#1D4ED8] text-white"
                            : s.isHotShard
                              ? "border-[#FCA5A5] bg-[#FEF2F2] text-[#991B1B]"
                              : s.isSplitTarget
                                ? "border-[#A7F3D0] bg-[#ECFDF5] text-[#065F46]"
                                : "border-[#DDD6C7] bg-white text-[#1E293B] hover:border-[#1D4ED8]"
                      }`}
                    >
                      S{idx + 1}
                    </button>
                  );
                })}
              </div>

              {selectedSnap && (
                <div className="mt-2.5 flex items-center justify-between rounded-lg border border-[#E5DFD2] bg-white px-2.5 py-1.5 font-mono-tech text-[11px]">
                  <span className="text-[#475569]">
                    MVCC Bloat:{" "}
                    <strong className="text-[#B45309]">
                      {selectedSnap.deadTupleBloatPct.toFixed(1)}%
                    </strong>
                  </span>
                  <span className="text-[#475569]">
                    Keys:{" "}
                    <strong className="text-[#111827]">
                      {selectedSnap.keyCount.toLocaleString()}
                    </strong>
                  </span>
                </div>
              )}
            </div>

            <div className="cleanroom-card rounded-2xl p-3.5">
              <div className="mb-2 flex items-center gap-1.5 text-xs font-bold text-[#111827]">
                <Search className="h-3.5 w-3.5 text-[#1D4ED8]" />
                <span>{t.studio.probeTitle}</span>
              </div>
              <input
                type="text"
                value={probeKey}
                onChange={(e) => setProbeKey(e.target.value)}
                placeholder={t.tab1.lookupPlaceholder}
                aria-label={t.studio.probeTitle}
                className="w-full rounded-lg border border-[#D6CFC0] bg-white px-2.5 py-1.5 font-mono-tech text-xs text-[#111827] focus:border-[#1D4ED8] focus:outline-none"
              />
              <div className="mt-2 grid grid-cols-3 gap-1.5 rounded-lg border border-[#E5DFD2] bg-white p-2 font-mono-tech text-[10.5px]">
                <div>
                  <div className="text-[#64748B]">Ring</div>
                  <div className="font-bold text-[#1D4ED8]">{probeInfo.placement.shardId}</div>
                </div>
                <div>
                  <div className="text-[#64748B]">{t.studio.jumpBucket}</div>
                  <div className="font-bold text-[#047857]">{probeInfo.jumpShardId}</div>
                </div>
                <div>
                  <div className="text-[#64748B]">Azimuth</div>
                  <div className="font-bold text-[#111827]">
                    {probeInfo.placement.ringAngleDeg.toFixed(1)} deg
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => scrollToWorkbench("wal2pc")}
                className="mt-2.5 inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-[#1D4ED8] bg-[#EFF6FF] px-3 py-2 font-mono-tech text-xs font-bold text-[#1D4ED8] transition hover:bg-[#1D4ED8] hover:text-white"
              >
                <Activity className="h-3.5 w-3.5" />
                <span>{t.studio.openWorkbench}</span>
              </button>
            </div>
          </aside>
        </div>

        {deepMounted ? (
          <Suspense
            fallback={
              <div className="cleanroom-card mt-6 flex h-44 items-center justify-center rounded-2xl font-mono-tech text-xs text-[#475569]">
                <Layers className="mr-2 h-4 w-4 text-[#1D4ED8]" />
                {t.common.loadingView}
              </div>
            }
          >
            <WorkbenchDeep
              t={t}
              activeSection={activeSection}
              onChangeSection={(sec) => startTransition(() => setActiveSection(sec))}
              rebalanceReq={rebalanceReq}
              onChangeRebalanceReq={(patch) =>
                startTransition(() => setRebalanceReq((prev) => ({ ...prev, ...patch })))
              }
              rebalanceResult={rebalanceResult}
              walReq={walReq}
              onChangeWalReq={(patch) =>
                startTransition(() => setWalReq((prev) => ({ ...prev, ...patch })))
              }
              twoPcReq={twoPcReq}
              onChangeTwoPcReq={(patch) =>
                startTransition(() => setTwoPcReq((prev) => ({ ...prev, ...patch })))
              }
              mvccReq={mvccReq}
              onChangeMvccReq={(patch) =>
                startTransition(() => setMvccReq((prev) => ({ ...prev, ...patch })))
              }
              planReq={planReq}
              onChangePlanReq={(patch) =>
                startTransition(() => setPlanReq((prev) => ({ ...prev, ...patch })))
              }
            />
          </Suspense>
        ) : (
          <div
            id="deep-workbench"
            className="cleanroom-card mt-6 flex h-32 items-center justify-center rounded-2xl font-mono-tech text-xs text-[#475569]"
          >
            <Layers className="mr-2 h-4 w-4 text-[#1D4ED8]" />
            {t.common.loadingView}
          </div>
        )}
      </main>

      <footer className="mt-8 border-t border-[#DDD6C7] bg-[#FAF7F0] py-4">
        <div className="mx-auto flex max-w-[1416px] flex-wrap items-center justify-between gap-2 px-4 font-mono-tech text-[11px] text-[#475569] sm:px-5">
          <span>
            HYDRA PG // Distributed PostgreSQL Consistent-Hash Astrolabe, WAL Raft &amp; MVCC Foundry
          </span>
          <span>.NET 10 Minimal API + Deterministic TS Twin · Zero-Downtime pgoutput WAL</span>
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
              <kbd className="shortcut-kbd">1-5</kbd>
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

      {docsOpen && (
        <Suspense fallback={null}>
          <ProjectDocsDrawer
            open={docsOpen}
            lang={lang}
            onClose={() => setDocsOpen(false)}
          />
        </Suspense>
      )}
    </div>
  );
}
