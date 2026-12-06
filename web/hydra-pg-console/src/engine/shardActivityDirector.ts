export type ShardActivityPhaseId =
  | "steady_oltp"
  | "hotspot_skew"
  | "online_split"
  | "balanced_ring";

export type ActivityClusterMode = "BALANCED" | "HOT_SPIKE" | "REBALANCED";

export interface ShardChoreographyTargets {
  readonly dbaLeanForward: number;
  readonly dbaHeadYaw: number;
  readonly dbaHeadPitch: number;
  readonly dbaRightArmRaise: number;
  readonly dbaLeftArmRaise: number;
  readonly dbaBrowRaise: number;
  readonly queryShuttleSpeed: number;
  readonly hotShardBias: number;
  readonly hotAlertIntensity: number;
  readonly splitStreamIntensity: number;
  readonly balancedSealIntensity: number;
  readonly consoleScreenMode: 0 | 1 | 2 | 3;
}

export interface ShardPhaseTelemetry {
  readonly p99LatencyMs: number;
  readonly qps: number;
  readonly walLagMs: number;
  readonly writeStallMs: number;
  readonly skewPct: number;
  readonly activeShardCount: number;
}

export interface ShardActivityPhaseSpec {
  readonly id: ShardActivityPhaseId;
  readonly stepNumber: 1 | 2 | 3 | 4;
  readonly durationSec: number;
  readonly targetClusterMode: ActivityClusterMode;
  readonly focusShardId: string;
  readonly accentHex: string;
  readonly telemetry: ShardPhaseTelemetry;
  readonly choreography: ShardChoreographyTargets;
}

export interface ShardActivityState {
  readonly phase: ShardActivityPhaseId;
  readonly autoCycle: boolean;
  readonly phaseElapsedSec: number;
  readonly cycleCount: number;
}

export const SHARD_ACTIVITY_PHASE_ORDER: readonly ShardActivityPhaseId[] = [
  "steady_oltp",
  "hotspot_skew",
  "online_split",
  "balanced_ring",
] as const;

export const SHARD_ACTIVITY_SPECS: Readonly<
  Record<ShardActivityPhaseId, ShardActivityPhaseSpec>
> = {
  steady_oltp: {
    id: "steady_oltp",
    stepNumber: 1,
    durationSec: 6.5,
    targetClusterMode: "BALANCED",
    focusShardId: "shard-03",
    accentHex: "#0284c7",
    telemetry: {
      p99LatencyMs: 3.8,
      qps: 18400,
      walLagMs: 1.2,
      writeStallMs: 0,
      skewPct: 4.1,
      activeShardCount: 6,
    },
    choreography: {
      dbaLeanForward: 0.05,
      dbaHeadYaw: 0.08,
      dbaHeadPitch: -0.05,
      dbaRightArmRaise: 0.24,
      dbaLeftArmRaise: 0.14,
      dbaBrowRaise: 0.0,
      queryShuttleSpeed: 1.15,
      hotShardBias: 0.0,
      hotAlertIntensity: 0.0,
      splitStreamIntensity: 0.0,
      balancedSealIntensity: 0.0,
      consoleScreenMode: 0,
    },
  },
  hotspot_skew: {
    id: "hotspot_skew",
    stepNumber: 2,
    durationSec: 6.5,
    targetClusterMode: "HOT_SPIKE",
    focusShardId: "shard-03",
    accentHex: "#d97706",
    telemetry: {
      p99LatencyMs: 46.4,
      qps: 52600,
      walLagMs: 38.5,
      writeStallMs: 0,
      skewPct: 74.8,
      activeShardCount: 6,
    },
    choreography: {
      dbaLeanForward: 0.22,
      dbaHeadYaw: 0.24,
      dbaHeadPitch: -0.16,
      dbaRightArmRaise: 0.44,
      dbaLeftArmRaise: 0.34,
      dbaBrowRaise: -0.012,
      queryShuttleSpeed: 2.35,
      hotShardBias: 0.85,
      hotAlertIntensity: 1.0,
      splitStreamIntensity: 0.06,
      balancedSealIntensity: 0.0,
      consoleScreenMode: 1,
    },
  },
  online_split: {
    id: "online_split",
    stepNumber: 3,
    durationSec: 7.0,
    targetClusterMode: "REBALANCED",
    focusShardId: "shard-07",
    accentHex: "#ca8a04",
    telemetry: {
      p99LatencyMs: 4.9,
      qps: 48900,
      walLagMs: 4.6,
      writeStallMs: 0,
      skewPct: 16.4,
      activeShardCount: 8,
    },
    choreography: {
      dbaLeanForward: 0.12,
      dbaHeadYaw: -0.14,
      dbaHeadPitch: 0.05,
      dbaRightArmRaise: 0.74,
      dbaLeftArmRaise: 0.46,
      dbaBrowRaise: 0.012,
      queryShuttleSpeed: 1.85,
      hotShardBias: 0.32,
      hotAlertIntensity: 0.38,
      splitStreamIntensity: 1.0,
      balancedSealIntensity: 0.22,
      consoleScreenMode: 2,
    },
  },
  balanced_ring: {
    id: "balanced_ring",
    stepNumber: 4,
    durationSec: 6.5,
    targetClusterMode: "REBALANCED",
    focusShardId: "shard-01",
    accentHex: "#059669",
    telemetry: {
      p99LatencyMs: 3.1,
      qps: 24200,
      walLagMs: 0.6,
      writeStallMs: 0,
      skewPct: 3.4,
      activeShardCount: 8,
    },
    choreography: {
      dbaLeanForward: 0.02,
      dbaHeadYaw: 0.02,
      dbaHeadPitch: 0.06,
      dbaRightArmRaise: 0.48,
      dbaLeftArmRaise: 0.32,
      dbaBrowRaise: 0.016,
      queryShuttleSpeed: 1.25,
      hotShardBias: 0.0,
      hotAlertIntensity: 0.0,
      splitStreamIntensity: 0.12,
      balancedSealIntensity: 1.0,
      consoleScreenMode: 3,
    },
  },
};

export function isShardActivityPhaseId(value: string): value is ShardActivityPhaseId {
  return (SHARD_ACTIVITY_PHASE_ORDER as readonly string[]).includes(value);
}

export function getShardActivitySpec(phase: ShardActivityPhaseId): ShardActivityPhaseSpec {
  return SHARD_ACTIVITY_SPECS[phase];
}

export function createInitialShardActivityState(
  initialPhase: ShardActivityPhaseId = "steady_oltp",
  autoCycle = false,
): ShardActivityState {
  return {
    phase: initialPhase,
    autoCycle,
    phaseElapsedSec: 0,
    cycleCount: 0,
  };
}

export function getNextShardActivityPhase(
  phase: ShardActivityPhaseId,
): ShardActivityPhaseId {
  const idx = SHARD_ACTIVITY_PHASE_ORDER.indexOf(phase);
  const nextIdx = (idx + 1) % SHARD_ACTIVITY_PHASE_ORDER.length;
  return SHARD_ACTIVITY_PHASE_ORDER[nextIdx];
}

export function getPrevShardActivityPhase(
  phase: ShardActivityPhaseId,
): ShardActivityPhaseId {
  const idx = SHARD_ACTIVITY_PHASE_ORDER.indexOf(phase);
  const prevIdx =
    (idx - 1 + SHARD_ACTIVITY_PHASE_ORDER.length) %
    SHARD_ACTIVITY_PHASE_ORDER.length;
  return SHARD_ACTIVITY_PHASE_ORDER[prevIdx];
}

export function selectShardActivityPhase(
  state: ShardActivityState,
  phase: ShardActivityPhaseId,
  disableAutoCycle = true,
): ShardActivityState {
  return {
    phase,
    autoCycle: disableAutoCycle ? false : state.autoCycle,
    phaseElapsedSec: 0,
    cycleCount: state.cycleCount,
  };
}

export function toggleShardActivityAutoCycle(
  state: ShardActivityState,
): ShardActivityState {
  return {
    ...state,
    autoCycle: !state.autoCycle,
    phaseElapsedSec: 0,
  };
}

export function advanceShardActivityState(
  state: ShardActivityState,
  dtSec: number,
): ShardActivityState {
  if (!Number.isFinite(dtSec) || dtSec <= 0) {
    return state;
  }

  const spec = getShardActivitySpec(state.phase);
  const nextElapsed = state.phaseElapsedSec + dtSec;

  if (!state.autoCycle) {
    return {
      ...state,
      phaseElapsedSec: Math.min(spec.durationSec, nextElapsed),
    };
  }

  if (nextElapsed < spec.durationSec) {
    return {
      ...state,
      phaseElapsedSec: nextElapsed,
    };
  }

  const nextPhase = getNextShardActivityPhase(state.phase);
  const wrapped = nextPhase === SHARD_ACTIVITY_PHASE_ORDER[0];
  const remainder = Math.max(0, nextElapsed - spec.durationSec);
  const nextDuration = getShardActivitySpec(nextPhase).durationSec;

  return {
    phase: nextPhase,
    autoCycle: true,
    phaseElapsedSec: Math.min(nextDuration * 0.99, remainder),
    cycleCount: wrapped ? state.cycleCount + 1 : state.cycleCount,
  };
}

export function computePhaseProgress01(state: ShardActivityState): number {
  const duration = getShardActivitySpec(state.phase).durationSec;
  if (duration <= 0) return 0;
  return Math.max(0, Math.min(1, state.phaseElapsedSec / duration));
}
