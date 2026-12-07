import type { ShardActivityPhaseId } from "../engine/shardActivityDirector";

export interface HydraCameraPose {
  readonly yaw: number;
  readonly pitch: number;
  readonly radius: number;
  readonly targetX: number;
  readonly targetY: number;
  readonly targetZ: number;
}

export interface MutableHydraCameraPose {
  yaw: number;
  pitch: number;
  radius: number;
  targetX: number;
  targetY: number;
  targetZ: number;
}

export type HydraTourStopId =
  | "splitter-console"
  | "hash-ring-shards"
  | "rebalance-raft-wal"
  | "astrolabe-hall";

export interface HydraTourStopSpec {
  readonly id: HydraTourStopId;
  readonly index: 0 | 1 | 2 | 3;
  readonly stepCode: "01" | "02" | "03" | "04";
  readonly titleEn: string;
  readonly titleVi: string;
  readonly captionEn: string;
  readonly captionVi: string;
  readonly linkedPhase: ShardActivityPhaseId;
  readonly pose: HydraCameraPose;
  readonly glideDurationSec: number;
  readonly dwellDurationSec: number;
  readonly dwellYawDriftRadPerSec: number;
}

export type HydraTourCancelReason =
  | "user-stop"
  | "pointer-drag"
  | "wheel"
  | "manual-camera";

export interface HydraTourSnapshot {
  readonly active: boolean;
  readonly stopIndex: 0 | 1 | 2 | 3;
  readonly stop: HydraTourStopSpec;
  readonly segment: "idle" | "gliding" | "dwelling";
  readonly progress01: number;
  readonly lastCancelReason: HydraTourCancelReason | null;
}

export interface HydraTourStepOutcome {
  readonly active: boolean;
  readonly stopChanged: boolean;
  readonly stop: HydraTourStopSpec;
  readonly progress01: number;
}

export const HYDRA_GUIDED_TOUR_STOPS: readonly HydraTourStopSpec[] = [
  {
    id: "splitter-console",
    index: 0,
    stepCode: "01",
    titleEn: "01 Brass Shard-Splitter Arm & Query Router Console",
    titleVi: "01 Tay Tách Shard Đồng Thau & Trạm Định Tuyến SQL",
    captionEn: "Horological brass caliper arm & router console directing live SQL shuttles and consistent-hash beams",
    captionVi: "Cánh tay compa đồng thau & bảng điều phối SQL dẫn hướng luồng băm và tia tách shard trực tiếp",
    linkedPhase: "steady_oltp",
    pose: {
      yaw: 0.32,
      pitch: 0.28,
      radius: 7.8,
      targetX: 1.62,
      targetY: 1.56,
      targetZ: 3.92,
    },
    glideDurationSec: 1.15,
    dwellDurationSec: 4.8,
    dwellYawDriftRadPerSec: 0.022,
  },
  {
    id: "hash-ring-shards",
    index: 1,
    stepCode: "02",
    titleEn: "02 Consistent-Hash Astrolabe & Active Shards",
    titleVi: "02 Vòng Băm Astrolabe & Các Shard Hoạt Động",
    captionEn: "Brass shard-splitter arm locks an azure targeting beam onto overloaded shard-03 across the 1,024-vnode track",
    captionVi: "Tay tách shard đồng thau khóa tia lam trực tiếp vào shard-03 quá tải trên vòng đồng 1.024 nút ảo",
    linkedPhase: "hotspot_skew",
    pose: {
      yaw: 0.96,
      pitch: 0.36,
      radius: 12.4,
      targetX: 3.1,
      targetY: 1.85,
      targetZ: 0.75,
    },
    glideDurationSec: 1.45,
    dwellDurationSec: 5.0,
    dwellYawDriftRadPerSec: 0.028,
  },
  {
    id: "rebalance-raft-wal",
    index: 2,
    stepCode: "03",
    titleEn: "03 Zero-Downtime Rebalance & Raft WAL Core",
    titleVi: "03 Tách Shard Không Gián Đoạn & Lõi WAL Raft",
    captionEn: "Shard-splitter beams & azure WAL couriers arc over the Raft hub as pgoutput splits stream to shard-07 & 08",
    captionVi: "Tia tách shard & tàu WAL lam vút qua lõi Raft khi luồng pgoutput tách sống sang shard-07 & 08",
    linkedPhase: "online_split",
    pose: {
      yaw: -0.44,
      pitch: 0.46,
      radius: 13.6,
      targetX: -0.35,
      targetY: 2.0,
      targetZ: 0.2,
    },
    glideDurationSec: 1.45,
    dwellDurationSec: 5.2,
    dwellYawDriftRadPerSec: 0.032,
  },
  {
    id: "astrolabe-hall",
    index: 3,
    stepCode: "04",
    titleEn: "04 Full Hydra Astrolabe Hall Overview",
    titleVi: "04 Toàn Cảnh Đại Sảnh Astrolabe Hydra PG",
    captionEn: "Autonomous magnetic autovacuum drones sweep all 8 MVCC silos beneath the sub-4ms emerald equilibrium seal",
    captionVi: "Cặp drone từ trường Autovacuum quét sạch 8 tháp MVCC dưới vòng cân bằng ngọc bích dưới 4ms",
    linkedPhase: "balanced_ring",
    pose: {
      yaw: 0.24,
      pitch: 0.46,
      radius: 18.0,
      targetX: 0.15,
      targetY: 1.35,
      targetZ: 0.25,
    },
    glideDurationSec: 1.45,
    dwellDurationSec: 5.2,
    dwellYawDriftRadPerSec: 0.038,
  },
] as const;

export function createMutableCameraPose(
  initial?: HydraCameraPose,
): MutableHydraCameraPose {
  return {
    yaw: initial?.yaw ?? 0.28,
    pitch: initial?.pitch ?? 0.43,
    radius: initial?.radius ?? 17.4,
    targetX: initial?.targetX ?? 0.25,
    targetY: initial?.targetY ?? 1.15,
    targetZ: initial?.targetZ ?? 0.35,
  };
}

/**
 * Quintic C2 smoothstep: f(0)=0, f(1)=1, f'(0)=f'(1)=0, f''(0)=f''(1)=0.
 * Guarantees silky cinema acceleration/deceleration with zero jerk discontinuity.
 */
export function c2Smoothstep(t: number): number {
  if (!Number.isFinite(t) || t <= 0) return 0;
  if (t >= 1) return 1;
  return t * t * t * (t * (t * 6 - 15) + 10);
}

/**
 * Computes shortest signed angular delta in [-PI, PI] so spherical yaw glides
 * never spin the long way around the astrolabe ring.
 */
export function shortestAngleDelta(fromRad: number, toRad: number): number {
  let delta = (toRad - fromRad) % (Math.PI * 2);
  if (delta > Math.PI) delta -= Math.PI * 2;
  if (delta < -Math.PI) delta += Math.PI * 2;
  return delta;
}

/**
 * Zero-allocation C2 smoothstep interpolation across spherical orbit & look target.
 */
export function interpolateCameraPoseC2(
  from: HydraCameraPose,
  to: HydraCameraPose,
  rawProgress01: number,
  out: MutableHydraCameraPose = createMutableCameraPose(),
): MutableHydraCameraPose {
  const s = c2Smoothstep(rawProgress01);
  const dYaw = shortestAngleDelta(from.yaw, to.yaw);

  out.yaw = from.yaw + dYaw * s;
  out.pitch = from.pitch + (to.pitch - from.pitch) * s;
  out.radius = from.radius + (to.radius - from.radius) * s;
  out.targetX = from.targetX + (to.targetX - from.targetX) * s;
  out.targetY = from.targetY + (to.targetY - from.targetY) * s;
  out.targetZ = from.targetZ + (to.targetZ - from.targetZ) * s;
  return out;
}

function normalizeStopIndex(index: number): 0 | 1 | 2 | 3 {
  const n = HYDRA_GUIDED_TOUR_STOPS.length;
  const wrapped = ((Math.trunc(index) % n) + n) % n;
  return wrapped as 0 | 1 | 2 | 3;
}

function copyPose(dst: MutableHydraCameraPose, src: HydraCameraPose): void {
  dst.yaw = src.yaw;
  dst.pitch = src.pitch;
  dst.radius = src.radius;
  dst.targetX = src.targetX;
  dst.targetY = src.targetY;
  dst.targetZ = src.targetZ;
}

/**
 * Stateful 4-stop guided cinematic camera tour controller.
 * Uses pre-allocated pose buffers for zero per-frame garbage collection.
 */
export class HydraGuidedTourController {
  private active = false;
  private stopIndex: 0 | 1 | 2 | 3 = 0;
  private segment: "idle" | "gliding" | "dwelling" = "idle";
  private segmentElapsedSec = 0;
  private lastCancelReason: HydraTourCancelReason | null = null;

  private readonly fromPose: MutableHydraCameraPose = createMutableCameraPose();
  private readonly currentPose: MutableHydraCameraPose = createMutableCameraPose();

  public isActive(): boolean {
    return this.active;
  }

  public getSnapshot(): HydraTourSnapshot {
    const stop = HYDRA_GUIDED_TOUR_STOPS[this.stopIndex];
    const dur =
      this.segment === "gliding"
        ? stop.glideDurationSec
        : this.segment === "dwelling"
          ? stop.dwellDurationSec
          : 1;
    return {
      active: this.active,
      stopIndex: this.stopIndex,
      stop,
      segment: this.segment,
      progress01:
        this.active && dur > 0
          ? Math.max(0, Math.min(1, this.segmentElapsedSec / dur))
          : 0,
      lastCancelReason: this.lastCancelReason,
    };
  }

  public start(
    startFromPose: HydraCameraPose,
    initialStopIndex = 0,
  ): HydraTourSnapshot {
    this.active = true;
    this.lastCancelReason = null;
    this.stopIndex = normalizeStopIndex(initialStopIndex);
    this.segment = "gliding";
    this.segmentElapsedSec = 0;
    copyPose(this.fromPose, startFromPose);
    copyPose(this.currentPose, startFromPose);
    return this.getSnapshot();
  }

  public goToStop(
    currentCameraPose: HydraCameraPose,
    targetIndex: number,
  ): HydraTourSnapshot {
    this.active = true;
    this.lastCancelReason = null;
    this.stopIndex = normalizeStopIndex(targetIndex);
    this.segment = "gliding";
    this.segmentElapsedSec = 0;
    copyPose(this.fromPose, currentCameraPose);
    copyPose(this.currentPose, currentCameraPose);
    return this.getSnapshot();
  }

  public nextStop(currentCameraPose: HydraCameraPose): HydraTourSnapshot {
    return this.goToStop(currentCameraPose, this.stopIndex + 1);
  }

  public prevStop(currentCameraPose: HydraCameraPose): HydraTourSnapshot {
    return this.goToStop(currentCameraPose, this.stopIndex - 1);
  }

  public cancel(reason: HydraTourCancelReason = "user-stop"): HydraTourSnapshot {
    if (!this.active) {
      return this.getSnapshot();
    }
    this.active = false;
    this.segment = "idle";
    this.segmentElapsedSec = 0;
    this.lastCancelReason = reason;
    return this.getSnapshot();
  }

  /**
   * Advances active tour by dtSec and writes the smooth interpolated pose into `out`.
   */
  public step(dtSec: number, out: MutableHydraCameraPose): HydraTourStepOutcome {
    const stop = HYDRA_GUIDED_TOUR_STOPS[this.stopIndex];
    if (!this.active) {
      return {
        active: false,
        stopChanged: false,
        stop,
        progress01: 0,
      };
    }

    const safeDt = Number.isFinite(dtSec) && dtSec > 0 ? dtSec : 0;
    this.segmentElapsedSec += safeDt;

    if (this.segment === "gliding") {
      const glideDur = Math.max(0.05, stop.glideDurationSec);
      const rawT = Math.min(1, this.segmentElapsedSec / glideDur);
      interpolateCameraPoseC2(this.fromPose, stop.pose, rawT, out);
      copyPose(this.currentPose, out);

      if (this.segmentElapsedSec >= glideDur) {
        this.segment = "dwelling";
        this.segmentElapsedSec = Math.max(0, this.segmentElapsedSec - glideDur);
      }

      return {
        active: true,
        stopChanged: false,
        stop,
        progress01: rawT,
      };
    }

    // Dwelling at viewpoint with gentle cinema drift
    const dwellDur = Math.max(0.5, stop.dwellDurationSec);
    if (this.segmentElapsedSec >= dwellDur) {
      const nextIndex = normalizeStopIndex(this.stopIndex + 1);
      const nextStop = HYDRA_GUIDED_TOUR_STOPS[nextIndex];
      copyPose(this.fromPose, this.currentPose);
      this.stopIndex = nextIndex;
      this.segment = "gliding";
      this.segmentElapsedSec = Math.min(
        nextStop.glideDurationSec * 0.5,
        Math.max(0, this.segmentElapsedSec - dwellDur),
      );
      const rawT = Math.min(1, this.segmentElapsedSec / nextStop.glideDurationSec);
      interpolateCameraPoseC2(this.fromPose, nextStop.pose, rawT, out);
      copyPose(this.currentPose, out);

      return {
        active: true,
        stopChanged: true,
        stop: nextStop,
        progress01: rawT,
      };
    }

    const dwellT = Math.min(1, this.segmentElapsedSec / dwellDur);
    out.yaw = stop.pose.yaw + this.segmentElapsedSec * stop.dwellYawDriftRadPerSec;
    out.pitch = stop.pose.pitch;
    out.radius = stop.pose.radius;
    out.targetX = stop.pose.targetX;
    out.targetY = stop.pose.targetY;
    out.targetZ = stop.pose.targetZ;
    copyPose(this.currentPose, out);

    return {
      active: true,
      stopChanged: false,
      stop,
      progress01: dwellT,
    };
  }
}
