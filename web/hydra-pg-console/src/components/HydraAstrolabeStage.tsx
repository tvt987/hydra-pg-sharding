import { useEffect, useRef, useState } from 'react';
import {
  Activity,
  Camera,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Compass,
  Eye,
  Flame,
  GitBranch,
  Minus,
  Moon,
  Pause,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Scissors,
  Square,
  Sun,
  Sunset,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  getShardActivitySpec,
  type ShardActivityPhaseId,
} from '../engine/shardActivityDirector';
import {
  HYDRA_GUIDED_TOUR_STOPS,
  type HydraTourSnapshot,
  type HydraTourStopSpec,
} from '../engines/hydraGuidedTour';
import type { Lang } from '../i18n/translations';
import {
  HydraAstrolabeController,
  type HydraCameraPreset,
  type HydraLightingPreset,
  type HydraSceneState,
  type ShardCalloutPayload,
} from '../graphics/hydraAstrolabeScene';

export interface HydraAstrolabeStageLabels {
  readonly daylight: string;
  readonly atelier: string;
  readonly nightAudit: string;
  readonly cutaway: string;
  readonly camHero: string;
  readonly camMacro: string;
  readonly camTop: string;
  readonly camProbe: string;
  readonly pause: string;
  readonly play: string;
  readonly resetCam: string;
  readonly orbitHint: string;
  readonly modeLabel: string;
  readonly lightingLabel: string;
  readonly livingBarLabel: string;
  readonly livingAutoCycle: string;
  readonly livingZeroStall: string;
  readonly phaseSteadyLabel: string;
  readonly phaseSteadyHint: string;
  readonly phaseSkewLabel: string;
  readonly phaseSkewHint: string;
  readonly phaseSplitLabel: string;
  readonly phaseSplitHint: string;
  readonly phaseBalancedLabel: string;
  readonly phaseBalancedHint: string;
  readonly tourBtn: string;
  readonly tourStop: string;
  readonly tourPrev: string;
  readonly tourNext: string;
  readonly tourBadge: string;
  readonly soundOff: string;
  readonly soundOn: string;
}

interface HydraAstrolabeStageProps {
  readonly lang: Lang;
  readonly state: HydraSceneState;
  readonly labels: HydraAstrolabeStageLabels;
  readonly resetSignal: number;
  readonly activityPhase: ShardActivityPhaseId;
  readonly autoCycle: boolean;
  readonly soundEnabled: boolean;
  readonly onToggleSound: () => void;
  readonly onTourStopSync: (stop: HydraTourStopSpec) => void;
  readonly onSelectActivityPhase: (phase: ShardActivityPhaseId) => void;
  readonly onToggleAutoCycle: () => void;
  readonly onChangeLighting: (preset: HydraLightingPreset) => void;
  readonly onChangeCamera: (preset: HydraCameraPreset) => void;
  readonly onToggleCutaway: () => void;
  readonly onTogglePause: () => void;
  readonly onResetCamera: () => void;
  readonly onSelectShard: (shardId: string) => void;
}

export default function HydraAstrolabeStage({
  lang,
  state,
  labels,
  resetSignal,
  activityPhase,
  autoCycle,
  soundEnabled,
  onToggleSound,
  onTourStopSync,
  onSelectActivityPhase,
  onToggleAutoCycle,
  onChangeLighting,
  onChangeCamera,
  onToggleCutaway,
  onTogglePause,
  onResetCamera,
  onSelectShard,
}: HydraAstrolabeStageProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const controllerRef = useRef<HydraAstrolabeController | null>(null);
  const fpsPillRef = useRef<HTMLSpanElement | null>(null);
  const calloutBoxRef = useRef<HTMLDivElement | null>(null);
  const calloutTitleRef = useRef<HTMLDivElement | null>(null);
  const calloutSubRef = useRef<HTMLDivElement | null>(null);
  const onSelectShardRef = useRef(onSelectShard);
  onSelectShardRef.current = onSelectShard;
  const onTourStopSyncRef = useRef(onTourStopSync);
  onTourStopSyncRef.current = onTourStopSync;

  const [tourSnap, setTourSnap] = useState<HydraTourSnapshot>(() => ({
    active: false,
    stopIndex: 0,
    stop: HYDRA_GUIDED_TOUR_STOPS[0],
    segment: 'idle',
    progress01: 0,
    lastCancelReason: null,
  }));

  const isDarkHud = state.lighting !== 'daylight';

  // Mount persistent WebGL2 Three.js stage ONCE (never unmount on mode/tab/lighting toggles!)
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const handleCallout = (payload: ShardCalloutPayload) => {
      const box = calloutBoxRef.current;
      if (!box) return;
      if (!payload.visible) {
        box.style.opacity = '0';
        return;
      }
      box.style.opacity = '1';
      box.style.transform = `translate3d(${Math.round(payload.x)}px, ${Math.round(payload.y)}px, 0) translate(-50%, -100%)`;
      box.dataset.tone = payload.statusTone;
      if (calloutTitleRef.current) calloutTitleRef.current.textContent = payload.title;
      if (calloutSubRef.current) calloutSubRef.current.textContent = payload.subtitle;
    };

    const ctrl = new HydraAstrolabeController(el, state, {
      onHudTelemetry: (fps, cpuMs, tier) => {
        const pill = fpsPillRef.current;
        if (!pill) return;
        const suffix = tier === 'balanced-swiftshader' ? 'SW' : 'GPU';
        pill.textContent = `${fps} FPS · ${cpuMs.toFixed(1)}ms | ${suffix}`;
      },
      onCalloutUpdate: handleCallout,
      onSelectShard: (sid) => onSelectShardRef.current(sid),
      onTourStateChange: (snap) => setTourSnap(snap),
      onTourStopChanged: (stop) => onTourStopSyncRef.current(stop),
    });

    controllerRef.current = ctrl;
    return () => {
      ctrl.dispose();
      controllerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Push reactive state changes cleanly to 3D stage (0 rAF setState)
  useEffect(() => {
    controllerRef.current?.syncStateToScene(state, false);
    if (state.paused && fpsPillRef.current) {
      fpsPillRef.current.textContent = '0 FPS · PAUSED';
    }
  }, [state]);

  useEffect(() => {
    if (resetSignal > 0) {
      controllerRef.current?.resetCamera();
    }
  }, [resetSignal]);

  const hudSurface = isDarkHud
    ? 'border-[#334155] bg-[#0d1628]/92 text-[#f1f5f9]'
    : 'border-[#d6cfc0] bg-[#faf7f0]/94 text-[#18212f]';

  const hudBtnIdle = isDarkHud
    ? 'text-[#cbd5e1] hover:bg-[#1e293b] hover:text-white'
    : 'text-[#334155] hover:bg-[#ede7da] hover:text-[#0f172a]';

  const hudBtnActive = 'bg-[#1d4ed8] text-white';
  const activePhaseSpec = getShardActivitySpec(activityPhase);

  const phaseItems: readonly {
    readonly id: ShardActivityPhaseId;
    readonly label: string;
    readonly hint: string;
    readonly activeCls: string;
    readonly dotCls: string;
  }[] = [
    {
      id: 'steady_oltp',
      label: labels.phaseSteadyLabel,
      hint: labels.phaseSteadyHint,
      activeCls: 'bg-[#0284c7] text-white',
      dotCls: 'bg-[#38bdf8]',
    },
    {
      id: 'hotspot_skew',
      label: labels.phaseSkewLabel,
      hint: labels.phaseSkewHint,
      activeCls: 'bg-[#d97706] text-white',
      dotCls: 'bg-[#f59e0b]',
    },
    {
      id: 'online_split',
      label: labels.phaseSplitLabel,
      hint: labels.phaseSplitHint,
      activeCls: 'bg-[#b45309] text-white',
      dotCls: 'bg-[#fbbf24]',
    },
    {
      id: 'balanced_ring',
      label: labels.phaseBalancedLabel,
      hint: labels.phaseBalancedHint,
      activeCls: 'bg-[#047857] text-white',
      dotCls: 'bg-[#10b981]',
    },
  ];

  return (
    <div
      className="relative h-[590px] w-full overflow-hidden rounded-2xl border border-[#d6cfc0] bg-[#ece7dc] sm:h-[690px] lg:h-[736px]"
      data-testid="hydra-hero-stage"
    >
      {/* Persistent Three.js WebGL2 Canvas Host */}
      <div
        ref={containerRef}
        className="h-full w-full select-none"
        aria-label="Hydra PG 3D Consistent-Hash Astrolabe Ring Foundry"
      />

      {/* Single Dynamic 3D-to-2D Projected Callout Pin (direct DOM transform, 0 rAF setState, crisp opaque fill) */}
      <div
        ref={calloutBoxRef}
        data-tone="healthy"
        className="hydra-callout-pin pointer-events-none absolute top-0 left-0 z-10 rounded-lg border px-2.5 py-1.5 font-mono-tech text-[11px] leading-tight shadow-md transition-opacity duration-150"
        style={{ opacity: 0, willChange: 'transform, opacity' }}
      >
        <div ref={calloutTitleRef} className="font-bold tracking-tight whitespace-nowrap" />
        <div ref={calloutSubRef} className="mt-0.5 text-[10px] opacity-90 whitespace-nowrap" />
      </div>

      {/* Unified Responsive Top HUD Bar + Conditional Guided Tour Strip (zero overlap at 390px & 1440px) */}
      <div className="pointer-events-none absolute top-2.5 right-2.5 left-2.5 z-20 flex flex-col gap-1.5">
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              ref={fpsPillRef}
              data-testid="stage-fps-pill"
              className={`pointer-events-auto inline-flex items-center rounded-lg border px-2 py-1 font-mono-tech text-[10.5px] font-bold tracking-tight sm:px-2.5 sm:text-[11px] ${hudSurface}`}
            >
              60 FPS · 2.2ms | SW
            </span>

            <span
              data-testid="stage-mode-status"
              className={`hidden items-center gap-1.5 rounded-lg border px-2.5 py-1 font-mono-tech text-[11px] font-semibold lg:inline-flex ${hudSurface}`}
            >
              <Eye className="h-3.5 w-3.5 text-[#1d4ed8]" />
              <span>{labels.modeLabel}</span>
              <span className="opacity-50">|</span>
              <span>{labels.lightingLabel}</span>
              {state.cutawayEnabled && (
                <>
                  <span className="opacity-50">|</span>
                  <span className="font-bold text-[#c26d1f]">CUTAWAY</span>
                </>
              )}
            </span>
          </div>

          <div className="pointer-events-auto flex flex-wrap items-center gap-1.5">
            <div
              className={`inline-flex items-center gap-0.5 rounded-lg border p-0.5 font-mono-tech text-[10.5px] sm:text-[11px] ${hudSurface}`}
              role="group"
              aria-label="Studio lighting atmosphere"
            >
              <button
                type="button"
                onClick={() => onChangeLighting('daylight')}
                className={`inline-flex items-center gap-1 rounded-md px-1.5 py-1 font-semibold whitespace-nowrap transition sm:px-2 ${
                  state.lighting === 'daylight' ? hudBtnActive : hudBtnIdle
                }`}
              >
                <Sun className="h-3 w-3 shrink-0" />
                <span>{labels.daylight}</span>
              </button>
              <button
                type="button"
                onClick={() => onChangeLighting('atelier')}
                className={`inline-flex items-center gap-1 rounded-md px-1.5 py-1 font-semibold whitespace-nowrap transition sm:px-2 ${
                  state.lighting === 'atelier' ? hudBtnActive : hudBtnIdle
                }`}
              >
                <Sunset className="h-3 w-3 shrink-0" />
                <span>{labels.atelier}</span>
              </button>
              <button
                type="button"
                onClick={() => onChangeLighting('night')}
                className={`inline-flex items-center gap-1 rounded-md px-1.5 py-1 font-semibold whitespace-nowrap transition sm:px-2 ${
                  state.lighting === 'night' ? hudBtnActive : hudBtnIdle
                }`}
              >
                <Moon className="h-3 w-3 shrink-0" />
                <span>{labels.nightAudit}</span>
              </button>
            </div>

            <button
              type="button"
              onClick={onToggleCutaway}
              aria-pressed={state.cutawayEnabled}
              className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 font-mono-tech text-[10.5px] font-bold whitespace-nowrap transition sm:px-2.5 sm:py-1.5 sm:text-[11px] ${
                state.cutawayEnabled
                  ? 'border-[#b45309] bg-[#b45309] text-white'
                  : hudSurface
              }`}
            >
              <Scissors className="h-3.5 w-3.5 shrink-0" />
              <span>{labels.cutaway}</span>
            </button>

            <button
              type="button"
              data-testid="stage-tour-toggle"
              aria-pressed={tourSnap.active}
              onClick={() => {
                if (tourSnap.active) {
                  controllerRef.current?.stopGuidedTour('user-stop');
                } else {
                  controllerRef.current?.startGuidedTour(0);
                }
              }}
              className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 font-mono-tech text-[10.5px] font-bold whitespace-nowrap transition sm:px-2.5 sm:py-1.5 sm:text-[11px] ${
                tourSnap.active
                  ? 'border-[#047857] bg-[#047857] text-white'
                  : hudSurface
              }`}
            >
              {tourSnap.active ? (
                <Square className="h-3 w-3 shrink-0" />
              ) : (
                <Compass className="h-3.5 w-3.5 shrink-0 text-[#1d4ed8]" />
              )}
              <span>
                {tourSnap.active
                  ? `${labels.tourBtn} ${tourSnap.stopIndex + 1}/4`
                  : labels.tourBtn}
              </span>
            </button>

            <button
              type="button"
              data-testid="stage-sound-toggle"
              aria-pressed={soundEnabled}
              onClick={onToggleSound}
              className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 font-mono-tech text-[10.5px] font-bold whitespace-nowrap transition sm:px-2.5 sm:py-1.5 sm:text-[11px] ${
                soundEnabled
                  ? 'border-[#1d4ed8] bg-[#1d4ed8] text-white'
                  : hudSurface
              }`}
            >
              {soundEnabled ? (
                <Volume2 className="h-3.5 w-3.5 shrink-0" />
              ) : (
                <VolumeX className="h-3.5 w-3.5 shrink-0 opacity-75" />
              )}
              <span>{soundEnabled ? labels.soundOn : labels.soundOff}</span>
            </button>
          </div>
        </div>

        {tourSnap.active && (
          <div
            data-testid="stage-tour-banner"
            className={`pointer-events-auto flex max-w-full flex-wrap items-center justify-between gap-2 self-start rounded-lg border px-2.5 py-1.5 font-mono-tech text-[10.5px] shadow-sm sm:text-[11px] ${hudSurface}`}
            role="status"
            aria-live="polite"
          >
            <div className="flex min-w-0 flex-col gap-0.5">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="h-2 w-2 shrink-0 rounded-full bg-[#047857]" />
                <span className="font-bold text-[#047857]">
                  {labels.tourBadge} {tourSnap.stop.stepCode}/04
                </span>
                <span className="opacity-45">|</span>
                <span className="font-bold">
                  {lang === 'vi' ? tourSnap.stop.titleVi : tourSnap.stop.titleEn}
                </span>
              </div>
              <span className="hidden text-[10px] opacity-80 sm:block">
                {lang === 'vi' ? tourSnap.stop.captionVi : tourSnap.stop.captionEn}
              </span>
            </div>

            <div className="flex shrink-0 items-center gap-1">
              <div className="flex items-center gap-0.5" role="group" aria-label="Tour stops">
                {HYDRA_GUIDED_TOUR_STOPS.map((stop) => {
                  const isCurrent = tourSnap.stopIndex === stop.index;
                  return (
                    <button
                      key={stop.id}
                      type="button"
                      onClick={() => controllerRef.current?.goToTourStop(stop.index)}
                      aria-pressed={isCurrent}
                      className={`rounded px-1.5 py-0.5 text-[10px] font-bold transition ${
                        isCurrent ? 'bg-[#047857] text-white' : hudBtnIdle
                      }`}
                    >
                      {stop.stepCode}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={() => controllerRef.current?.prevTourStop()}
                aria-label={labels.tourPrev}
                title={labels.tourPrev}
                className={`rounded p-1 transition ${hudBtnIdle}`}
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => controllerRef.current?.nextTourStop()}
                aria-label={labels.tourNext}
                title={labels.tourNext}
                className={`rounded p-1 transition ${hudBtnIdle}`}
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => controllerRef.current?.stopGuidedTour('user-stop')}
                aria-label={labels.tourStop}
                title={labels.tourStop}
                className={`rounded p-1 transition ${hudBtnIdle}`}
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Unified Bottom Dock Inside Stage: Hydra PG Living Sharding Bar + Camera/Zoom Controls */}
      <div className="pointer-events-none absolute right-2.5 bottom-2.5 left-2.5 z-20 flex flex-col gap-1.5 sm:right-3 sm:bottom-3 sm:left-3">
        {/* Hydra PG Living Sharding Bar (4 Interactive Phases + Auto-Cycle Toggle) */}
        <div
          data-testid="living-sharding-bar"
          className={`pointer-events-auto flex flex-wrap items-center justify-between gap-1.5 rounded-lg border px-1.5 py-1 font-mono-tech text-[10px] sm:px-2 sm:text-[11px] ${hudSurface}`}
          role="group"
          aria-label="Hydra PG Living Sharding Director"
        >
          <div className="flex flex-wrap items-center gap-1">
            <span className="hidden items-center gap-1 pr-1 text-[10px] font-bold tracking-wide text-[#1d4ed8] md:inline-flex">
              <span
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: activePhaseSpec.accentHex }}
              />
              <span>{labels.livingBarLabel}</span>
            </span>

            {phaseItems.map((item) => {
              const active = activityPhase === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  data-testid={`living-phase-${item.id}`}
                  aria-pressed={active}
                  title={item.hint}
                  onClick={() => onSelectActivityPhase(item.id)}
                  className={`inline-flex items-center gap-1 rounded-md px-1.5 py-1 font-semibold whitespace-nowrap transition sm:px-2 ${
                    active ? item.activeCls : hudBtnIdle
                  }`}
                >
                  {item.id === 'steady_oltp' && <Activity className="h-3 w-3 shrink-0" />}
                  {item.id === 'hotspot_skew' && <Flame className="h-3 w-3 shrink-0" />}
                  {item.id === 'online_split' && <GitBranch className="h-3 w-3 shrink-0" />}
                  {item.id === 'balanced_ring' && <CheckCircle2 className="h-3 w-3 shrink-0" />}
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-1.5">
            <span
              data-testid="living-phase-telemetry"
              className="hidden items-center gap-1.5 rounded-md border border-[#cbd5e1]/40 px-2 py-0.5 text-[10px] font-semibold lg:inline-flex"
            >
              <span>P99 {activePhaseSpec.telemetry.p99LatencyMs.toFixed(1)}ms</span>
              <span className="opacity-45">|</span>
              <span>{labels.livingZeroStall}</span>
            </span>

            <button
              type="button"
              data-testid="living-autocycle-toggle"
              aria-pressed={autoCycle}
              onClick={onToggleAutoCycle}
              className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 font-bold whitespace-nowrap transition ${
                autoCycle
                  ? 'border-[#047857] bg-[#047857] text-white'
                  : isDarkHud
                    ? 'border-[#334155] text-[#cbd5e1] hover:bg-[#1e293b]'
                    : 'border-[#d6cfc0] text-[#334155] hover:bg-[#ede7da]'
              }`}
            >
              <RefreshCw className="h-3 w-3 shrink-0" />
              <span>{labels.livingAutoCycle}</span>
            </button>
          </div>
        </div>

        {/* Camera Presets + Explicit +/- Zoom + Pause/Reset */}
        <div className="pointer-events-auto flex flex-wrap items-center justify-between gap-2">
          <div
            className={`inline-flex flex-wrap items-center gap-0.5 rounded-lg border p-0.5 font-mono-tech text-[10.5px] sm:text-[11px] ${hudSurface}`}
            role="group"
            aria-label="Camera views"
          >
            <Camera className="mx-1.5 h-3.5 w-3.5 shrink-0 text-[#1d4ed8]" />
            {(
              [
                ['HERO', labels.camHero],
                ['MVCC_MACRO', labels.camMacro],
                ['TOP_WAL', labels.camTop],
                ['KEY_PROBE', labels.camProbe],
              ] as const
            ).map(([preset, text]) => (
              <button
                key={preset}
                type="button"
                onClick={() => onChangeCamera(preset)}
                className={`rounded-md px-1.5 py-1 font-semibold whitespace-nowrap transition sm:px-2 ${
                  state.cameraPreset === preset ? hudBtnActive : hudBtnIdle
                }`}
              >
                {text}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1.5">
            <span
              className={`hidden rounded-lg border px-2.5 py-1 font-mono-tech text-[10.5px] xl:inline-flex ${hudSurface}`}
            >
              {labels.orbitHint}
            </span>

            <div
              className={`inline-flex items-center gap-0.5 rounded-lg border p-0.5 font-mono-tech text-[10.5px] sm:text-[11px] ${hudSurface}`}
            >
              <button
                type="button"
                onClick={() => controllerRef.current?.zoomStep(-2.0)}
                aria-label="Zoom in 3D camera"
                title="Zoom in (+)"
                className={`rounded-md p-1 transition ${hudBtnIdle}`}
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => controllerRef.current?.zoomStep(2.0)}
                aria-label="Zoom out 3D camera"
                title="Zoom out (-)"
                className={`rounded-md p-1 transition ${hudBtnIdle}`}
              >
                <Minus className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={onTogglePause}
                aria-pressed={state.paused}
                title="Space"
                className={`inline-flex items-center gap-1 rounded-md px-2 py-1 font-semibold whitespace-nowrap transition ${
                  state.paused ? 'bg-[#b45309] text-white' : hudBtnIdle
                }`}
              >
                {state.paused ? <Play className="h-3 w-3" /> : <Pause className="h-3 w-3" />}
                <span>{state.paused ? labels.play : labels.pause}</span>
              </button>
              <button
                type="button"
                onClick={onResetCamera}
                title="R"
                className={`inline-flex items-center gap-1 rounded-md px-2 py-1 font-semibold whitespace-nowrap transition ${hudBtnIdle}`}
              >
                <RotateCcw className="h-3 w-3" />
                <span>{labels.resetCam}</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
