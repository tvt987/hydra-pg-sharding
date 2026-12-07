import * as THREE from 'three';
import {
  getShardActivitySpec,
  type ShardActivityPhaseId,
} from '../engine/shardActivityDirector';
import type { DisposableRegistry } from './proceduralPbrFoundry';
import { dampValue } from './studioStageRuntime';

export interface ShardTowerAnchor {
  readonly index: number;
  readonly shardId: string;
  readonly baseX: number;
  readonly baseZ: number;
  readonly currentHeight: number;
  readonly currentRise: number;
}

export interface LivingShardActorsRig {
  readonly root: THREE.Group;
  setPhase(
    phase: ShardActivityPhaseId,
    lighting: 'daylight' | 'atelier' | 'night',
    activeShardCount: number,
  ): void;
  update(
    dt: number,
    elapsedSec: number,
    towers: readonly ShardTowerAnchor[],
  ): void;
}

const RING_RADIUS = 6.35;
const SHUTTLE_COUNT = 36;
const WAL_COURIER_COUNT = 16;
const SPLIT_CAPSULE_COUNT = 28;

// Command dais sits cleanly in the open 45-deg wedge between shard-04 (+45 deg) and shard-05 (+90 deg)
const DAIS_WORLD_X = 1.86;
const DAIS_WORLD_Y = 0.16;
const DAIS_WORLD_Z = 4.48;
const DAIS_WORLD_ROT_Y = 0.36;

// Local positions on the widened dais (1.18m center-to-center separation -> 0% clipping across 360 deg)
const ARM_LOCAL_X = -0.6;
const ARM_LOCAL_Z = 0.06;
const CONSOLE_LOCAL_X = 0.58;
const CONSOLE_LOCAL_Z = -0.02;

const COS_DAIS = Math.cos(DAIS_WORLD_ROT_Y);
const SIN_DAIS = Math.sin(DAIS_WORLD_ROT_Y);

// Precomputed Brass Shard-Splitter Turret world origin
const ARM_WORLD_X = DAIS_WORLD_X + ARM_LOCAL_X * COS_DAIS + ARM_LOCAL_Z * SIN_DAIS;
const ARM_WORLD_Z = DAIS_WORLD_Z - ARM_LOCAL_X * SIN_DAIS + ARM_LOCAL_Z * COS_DAIS;

// Precomputed Router Console emitter world position for SQL query shuttle launch
const EMITTER_WORLD_X =
  DAIS_WORLD_X + CONSOLE_LOCAL_X * COS_DAIS + CONSOLE_LOCAL_Z * SIN_DAIS;
const EMITTER_WORLD_Y = DAIS_WORLD_Y + 0.08 + 1.98;
const EMITTER_WORLD_Z =
  DAIS_WORLD_Z - CONSOLE_LOCAL_X * SIN_DAIS + CONSOLE_LOCAL_Z * COS_DAIS;

function wrapAngleDelta(fromRad: number, toRad: number): number {
  let delta = (toRad - fromRad) % (Math.PI * 2);
  if (delta > Math.PI) delta -= Math.PI * 2;
  if (delta < -Math.PI) delta += Math.PI * 2;
  return delta;
}

function tagHeroTree(root: THREE.Object3D): void {
  root.traverse((obj) => {
    obj.userData.tvtHero = true;
  });
}

function tagIgnoreSightlineTree(root: THREE.Object3D): void {
  root.traverse((obj) => {
    obj.userData.tvtIgnoreSightline = true;
  });
}

function drawConsoleScreenTexture(
  mode: 0 | 1 | 2 | 3,
  reg: DisposableRegistry,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    // Deep sapphire-obsidian display backdrop
    const bg = ctx.createLinearGradient(0, 0, 0, 256);
    bg.addColorStop(0, '#071426');
    bg.addColorStop(1, '#0d1e38');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 512, 256);

    // Subtle schematic grid
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.12)';
    ctx.lineWidth = 1;
    for (let x = 24; x < 512; x += 32) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, 256);
      ctx.stroke();
    }
    for (let y = 24; y < 256; y += 32) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(512, y);
      ctx.stroke();
    }

    const accent =
      mode === 0
        ? '#38bdf8'
        : mode === 1
          ? '#f59e0b'
          : mode === 2
            ? '#fbbf24'
            : '#10b981';

    // Top header ribbon
    ctx.fillStyle = accent;
    ctx.fillRect(18, 16, 476, 6);

    ctx.font = 'bold 20px Consolas, monospace';
    ctx.fillStyle = '#f8fafc';
    const headerTitle =
      mode === 0
        ? 'HYDRA PG ROUTER // STEADY OLTP'
        : mode === 1
          ? 'ALERT // SHARD-03 HOTSPOT SKEW'
          : mode === 2
            ? 'LIVE SPLIT // PGOUTPUT WAL STREAM'
            : 'EQUILIBRIUM // 8-SHARD BALANCED';
    ctx.fillText(headerTitle, 22, 48);

    // Left mini consistent-hash ring schematic
    const cx = 112;
    const cy = 148;
    const r = 64;
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = accent;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(cx, cy, r - 9, 0, Math.PI * 2);
    ctx.stroke();

    const nodeCount = mode >= 2 ? 8 : 6;
    for (let i = 0; i < nodeCount; i++) {
      const a = (i / 8) * Math.PI * 2 - Math.PI * 0.5;
      const nx = cx + Math.cos(a) * r;
      const ny = cy + Math.sin(a) * r;
      const isHot = mode === 1 && i === 2;
      const isSplitTarget = mode === 2 && (i === 6 || i === 7);
      ctx.fillStyle = isHot
        ? '#ef4444'
        : isSplitTarget
          ? '#10b981'
          : mode === 3
            ? '#34d399'
            : '#38bdf8';
      ctx.beginPath();
      ctx.arc(nx, ny, isHot ? 9 : 6.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Split transfer arrow across mini ring in mode 2
    if (mode === 2) {
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(cx + r - 8, cy);
      ctx.quadraticCurveTo(cx, cy - 36, cx - r + 8, cy);
      ctx.stroke();
    }

    // Right shard load bar chart
    const bars =
      mode === 0
        ? [0.42, 0.44, 0.45, 0.41, 0.43, 0.44, 0.08, 0.08]
        : mode === 1
          ? [0.16, 0.15, 0.94, 0.14, 0.16, 0.15, 0.08, 0.08]
          : mode === 2
            ? [0.36, 0.35, 0.54, 0.36, 0.35, 0.37, 0.46, 0.42]
            : [0.38, 0.39, 0.40, 0.38, 0.39, 0.38, 0.39, 0.38];

    const chartX = 218;
    const chartBottom = 198;
    const chartH = 112;
    for (let i = 0; i < 8; i++) {
      const bx = chartX + i * 33;
      const bh = Math.round(bars[i] * chartH);
      const isHotBar = mode === 1 && i === 2;
      const isGoldBar = mode === 2 && (i === 2 || i === 6 || i === 7);
      ctx.fillStyle = isHotBar
        ? '#f97316'
        : isGoldBar
          ? i === 2
            ? '#fbbf24'
            : '#10b981'
          : mode === 3
            ? '#10b981'
            : '#38bdf8';
      ctx.fillRect(bx, chartBottom - bh, 22, bh);
      ctx.fillStyle = '#94a3b8';
      ctx.font = 'bold 12px Consolas, monospace';
      ctx.fillText(`S${i + 1}`, bx + 3, chartBottom + 16);
    }

    // Bottom KPI status bar
    ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
    ctx.fillRect(18, 222, 476, 24);
    ctx.font = 'bold 14px Consolas, monospace';
    ctx.fillStyle = accent;
    const footerLine =
      mode === 0
        ? 'P99 3.8ms   |   18.4k QPS   |   WAL LAG 1.2ms   |   0ms STALL'
        : mode === 1
          ? 'P99 46.4ms  |   S3 85% HOT  |   WAL LAG 38.5ms  |   SPLIT ARMED'
          : mode === 2
            ? 'P99 4.9ms   |   S3 -> S7/S8 |   LSN STREAMING   |   0ms STALL'
            : 'P99 3.1ms   |   8 SHARDS OK |   WAL LAG 0.6ms   |   BALANCED';
    ctx.fillText(footerLine, 26, 239);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return reg.track(tex);
}

function drawTouchDeckTexture(reg: DisposableRegistry): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#0a1628';
    ctx.fillRect(0, 0, 256, 128);
    ctx.strokeStyle = '#1e3a5f';
    ctx.lineWidth = 2;
    ctx.strokeRect(6, 6, 244, 116);

    // Tactile router keypads
    for (let row = 0; row < 3; row++) {
      for (let col = 0; col < 6; col++) {
        ctx.fillStyle =
          row === 0 && col < 2
            ? '#0284c7'
            : row === 0 && col === 5
              ? '#059669'
              : '#162c49';
        ctx.fillRect(16 + col * 38, 18 + row * 28, 30, 18);
      }
    }

    // Bottom waveform strip
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let x = 16; x <= 240; x += 6) {
      const y = 108 + Math.sin(x * 0.14) * 6;
      if (x === 16) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return reg.track(tex);
}

// ============================================================================
// PRIMARY NON-HUMAN ACTOR:
// Articulated Brass Shard-Splitter & Consistent-Hash Pointer Arm
// ============================================================================
interface BrassShardSplitterArmParts {
  readonly group: THREE.Group;
  readonly baseGearPivot: THREE.Group;
  readonly turretYawPivot: THREE.Group;
  readonly balanceWheelPivot: THREE.Group;
  readonly shoulderPitchPivot: THREE.Group;
  readonly elbowGearPivot: THREE.Group;
  readonly elbowPitchPivot: THREE.Group;
  readonly jawLeftPivot: THREE.Group;
  readonly jawRightPivot: THREE.Group;
  readonly emitterGimbalOuter: THREE.Mesh;
  readonly emitterGimbalInner: THREE.Mesh;
  readonly beamOriginNode: THREE.Object3D;
  readonly statusJewelMat: THREE.MeshStandardMaterial;
  readonly opticalCoreMat: THREE.MeshStandardMaterial;
  readonly crystalMat: THREE.MeshBasicMaterial;
}

function buildBrassShardSplitterArm(
  reg: DisposableRegistry,
): BrassShardSplitterArmParts {
  const group = new THREE.Group();
  group.name = 'BrassShardSplitterArm';

  // Swiss Horological Materials (directional + PMREM + emissive PBR only)
  const brassMat = reg.track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#d9b061'),
      roughness: 0.24,
      metalness: 0.92,
    }),
  );
  const brightBrassMat = reg.track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#ecc87c'),
      roughness: 0.2,
      metalness: 0.94,
    }),
  );
  const bronzeMat = reg.track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#8c683a'),
      roughness: 0.34,
      metalness: 0.85,
    }),
  );
  const titaniumMat = reg.track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#334155'),
      roughness: 0.3,
      metalness: 0.82,
    }),
  );
  const cobaltMat = reg.track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#1d4ed8'),
      emissive: new THREE.Color('#1e40af'),
      emissiveIntensity: 0.32,
      roughness: 0.24,
      metalness: 0.78,
    }),
  );
  const statusJewelMat = reg.track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#38bdf8'),
      emissive: new THREE.Color('#38bdf8'),
      emissiveIntensity: 0.95,
      roughness: 0.16,
      metalness: 0.25,
    }),
  );
  const opticalCoreMat = reg.track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#7dd3fc'),
      emissive: new THREE.Color('#0ea5e9'),
      emissiveIntensity: 1.05,
      roughness: 0.15,
      metalness: 0.2,
    }),
  );
  const crystalMat = reg.track(
    new THREE.MeshBasicMaterial({
      color: new THREE.Color('#7dd3fc'),
    }),
  );

  // 1. Stepped Machined Horological Pedestal Base (y = 0 .. 0.54)
  const plinthPts: THREE.Vector2[] = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.41, 0.0),
    new THREE.Vector2(0.41, 0.08),
    new THREE.Vector2(0.35, 0.14),
    new THREE.Vector2(0.33, 0.24),
    new THREE.Vector2(0.27, 0.29),
    new THREE.Vector2(0.24, 0.44),
    new THREE.Vector2(0.26, 0.5),
    new THREE.Vector2(0.0, 0.5),
  ];
  const plinthMesh = new THREE.Mesh(
    reg.track(new THREE.LatheGeometry(plinthPts, 24)),
    bronzeMat,
  );
  plinthMesh.castShadow = true;
  plinthMesh.receiveShadow = true;
  group.add(plinthMesh);

  const baseBrassRing = new THREE.Mesh(
    reg.track(new THREE.TorusGeometry(0.34, 0.028, 10, 32)),
    brightBrassMat,
  );
  baseBrassRing.rotation.x = Math.PI * 0.5;
  baseBrassRing.position.y = 0.15;
  group.add(baseBrassRing);

  const cobaltVernierRing = new THREE.Mesh(
    reg.track(new THREE.TorusGeometry(0.295, 0.024, 10, 32)),
    cobaltMat,
  );
  cobaltVernierRing.rotation.x = Math.PI * 0.5;
  cobaltVernierRing.position.y = 0.26;
  group.add(cobaltVernierRing);

  const boltGeo = reg.track(new THREE.CylinderGeometry(0.026, 0.026, 0.055, 6));
  for (let b = 0; b < 6; b++) {
    const a = (b / 6) * Math.PI * 2;
    const bolt = new THREE.Mesh(boltGeo, brightBrassMat);
    bolt.position.set(Math.cos(a) * 0.365, 0.105, Math.sin(a) * 0.365);
    group.add(bolt);
  }

  // Exposed Horizontal Brass Escapement Gear Wheel (rotates as arm slews)
  const baseGearPivot = new THREE.Group();
  baseGearPivot.position.y = 0.46;
  group.add(baseGearPivot);

  const gearDisc = new THREE.Mesh(
    reg.track(new THREE.CylinderGeometry(0.265, 0.265, 0.045, 24)),
    brassMat,
  );
  gearDisc.castShadow = true;
  baseGearPivot.add(gearDisc);

  const toothGeo = reg.track(new THREE.BoxGeometry(0.048, 0.042, 0.075));
  for (let t = 0; t < 12; t++) {
    const a = (t / 12) * Math.PI * 2;
    const tooth = new THREE.Mesh(toothGeo, brightBrassMat);
    tooth.position.set(Math.cos(a) * 0.285, 0, Math.sin(a) * 0.285);
    tooth.rotation.y = -a + Math.PI * 0.5;
    baseGearPivot.add(tooth);
  }

  // 2. Swiveling Azimuth Yoke Turret (rotates cleanly around Y; forward axis = +Z)
  const turretYawPivot = new THREE.Group();
  turretYawPivot.position.y = 0.52;
  group.add(turretYawPivot);

  const turretDrum = new THREE.Mesh(
    reg.track(new THREE.CylinderGeometry(0.23, 0.25, 0.14, 24)),
    titaniumMat,
  );
  turretDrum.position.y = 0.07;
  turretDrum.castShadow = true;
  turretYawPivot.add(turretDrum);

  const statusCollar = new THREE.Mesh(
    reg.track(new THREE.TorusGeometry(0.242, 0.02, 8, 28)),
    statusJewelMat,
  );
  statusCollar.rotation.x = Math.PI * 0.5;
  statusCollar.position.y = 0.14;
  turretYawPivot.add(statusCollar);

  const cheekGeo = reg.track(new THREE.BoxGeometry(0.064, 0.48, 0.3));
  const cheekTrimGeo = reg.track(new THREE.BoxGeometry(0.022, 0.44, 0.22));
  for (const side of [-1, 1] as const) {
    const cheek = new THREE.Mesh(cheekGeo, titaniumMat);
    cheek.position.set(side * 0.165, 0.34, 0.0);
    cheek.castShadow = true;
    turretYawPivot.add(cheek);

    const trim = new THREE.Mesh(cheekTrimGeo, brassMat);
    trim.position.set(side * 0.205, 0.34, 0.0);
    turretYawPivot.add(trim);
  }

  const axle = new THREE.Mesh(
    reg.track(new THREE.CylinderGeometry(0.056, 0.056, 0.48, 16)),
    cobaltMat,
  );
  axle.rotation.z = Math.PI * 0.5;
  axle.position.y = 0.5;
  turretYawPivot.add(axle);

  const endCapGeo = reg.track(new THREE.CylinderGeometry(0.072, 0.082, 0.048, 16));
  for (const side of [-1, 1] as const) {
    const cap = new THREE.Mesh(endCapGeo, brightBrassMat);
    cap.rotation.z = Math.PI * 0.5;
    cap.position.set(side * 0.248, 0.5, 0);
    turretYawPivot.add(cap);
  }

  // Rear Machined Horological Counterweight Barrel
  const counterArm = new THREE.Mesh(
    reg.track(new THREE.BoxGeometry(0.16, 0.11, 0.26)),
    bronzeMat,
  );
  counterArm.position.set(0, 0.38, -0.2);
  turretYawPivot.add(counterArm);

  const counterWeight = new THREE.Mesh(
    reg.track(new THREE.CylinderGeometry(0.125, 0.115, 0.22, 18)),
    brassMat,
  );
  counterWeight.rotation.x = Math.PI * 0.5;
  counterWeight.position.set(0, 0.38, -0.34);
  counterWeight.castShadow = true;
  turretYawPivot.add(counterWeight);

  const counterBand = new THREE.Mesh(
    reg.track(new THREE.TorusGeometry(0.124, 0.016, 8, 24)),
    cobaltMat,
  );
  counterBand.position.set(0, 0.38, -0.34);
  turretYawPivot.add(counterBand);

  // Side-Mounted Spinning Horological Balance Wheel (Tourbillon Signature)
  const balanceWheelPivot = new THREE.Group();
  balanceWheelPivot.position.set(-0.275, 0.5, 0.0);
  turretYawPivot.add(balanceWheelPivot);

  const balanceRim = new THREE.Mesh(
    reg.track(new THREE.TorusGeometry(0.165, 0.02, 8, 28)),
    brightBrassMat,
  );
  balanceRim.rotation.y = Math.PI * 0.5;
  balanceWheelPivot.add(balanceRim);

  const spokeGeo = reg.track(new THREE.BoxGeometry(0.014, 0.31, 0.018));
  for (let s = 0; s < 2; s++) {
    const spoke = new THREE.Mesh(spokeGeo, brassMat);
    spoke.rotation.x = (s * Math.PI) / 2;
    balanceWheelPivot.add(spoke);
  }

  const balanceJewel = new THREE.Mesh(
    reg.track(new THREE.OctahedronGeometry(0.042, 0)),
    statusJewelMat,
  );
  balanceWheelPivot.add(balanceJewel);

  // 3. Lower Articulated Truss Boom (length = 1.08m)
  const shoulderPitchPivot = new THREE.Group();
  shoulderPitchPivot.position.set(0, 0.5, 0);
  turretYawPivot.add(shoulderPitchPivot);

  const lowerRailGeo = reg.track(new THREE.CylinderGeometry(0.032, 0.038, 1.08, 12));
  for (const side of [-1, 1] as const) {
    const rail = new THREE.Mesh(lowerRailGeo, brassMat);
    rail.position.set(side * 0.088, 0.54, 0);
    rail.castShadow = true;
    shoulderPitchPivot.add(rail);
  }

  const braceGeo = reg.track(new THREE.BoxGeometry(0.24, 0.056, 0.092));
  for (const by of [0.24, 0.56, 0.86]) {
    const brace = new THREE.Mesh(braceGeo, cobaltMat);
    brace.position.set(0, by, 0);
    shoulderPitchPivot.add(brace);
  }

  const lowerWaveguide = new THREE.Mesh(
    reg.track(new THREE.CylinderGeometry(0.024, 0.024, 0.96, 10)),
    opticalCoreMat,
  );
  lowerWaveguide.position.set(0, 0.54, 0);
  shoulderPitchPivot.add(lowerWaveguide);

  // Mid-Elbow Horological Brass Gear Housing
  const elbowDrum = new THREE.Mesh(
    reg.track(new THREE.CylinderGeometry(0.132, 0.132, 0.28, 20)),
    bronzeMat,
  );
  elbowDrum.rotation.z = Math.PI * 0.5;
  elbowDrum.position.set(0, 1.08, 0);
  elbowDrum.castShadow = true;
  shoulderPitchPivot.add(elbowDrum);

  const elbowRimLeft = new THREE.Mesh(
    reg.track(new THREE.TorusGeometry(0.135, 0.018, 8, 24)),
    brightBrassMat,
  );
  elbowRimLeft.rotation.y = Math.PI * 0.5;
  elbowRimLeft.position.set(-0.14, 1.08, 0);
  shoulderPitchPivot.add(elbowRimLeft);

  const elbowGearPivot = new THREE.Group();
  elbowGearPivot.position.set(0.165, 1.08, 0);
  shoulderPitchPivot.add(elbowGearPivot);

  const elbowGearDisc = new THREE.Mesh(
    reg.track(new THREE.CylinderGeometry(0.135, 0.135, 0.032, 18)),
    brightBrassMat,
  );
  elbowGearDisc.rotation.z = Math.PI * 0.5;
  elbowGearPivot.add(elbowGearDisc);

  const elbowToothGeo = reg.track(new THREE.BoxGeometry(0.03, 0.044, 0.034));
  for (let t = 0; t < 10; t++) {
    const a = (t / 10) * Math.PI * 2;
    const et = new THREE.Mesh(elbowToothGeo, brassMat);
    et.position.set(0, Math.cos(a) * 0.148, Math.sin(a) * 0.148);
    et.rotation.x = a;
    elbowGearPivot.add(et);
  }

  const elbowJewel = new THREE.Mesh(
    reg.track(new THREE.SphereGeometry(0.042, 10, 8)),
    statusJewelMat,
  );
  elbowJewel.position.set(0.025, 0, 0);
  elbowGearPivot.add(elbowJewel);

  // 4. Articulated Upper Caliper Arm (sits cleanly ABOVE console top!)
  const elbowPitchPivot = new THREE.Group();
  elbowPitchPivot.position.set(0, 1.08, 0);
  shoulderPitchPivot.add(elbowPitchPivot);

  const upperBarrel = new THREE.Mesh(
    reg.track(new THREE.CylinderGeometry(0.046, 0.068, 0.72, 16)),
    titaniumMat,
  );
  upperBarrel.position.set(0, 0.36, 0);
  upperBarrel.castShadow = true;
  elbowPitchPivot.add(upperBarrel);

  const upperRailGeo = reg.track(new THREE.CylinderGeometry(0.02, 0.025, 0.76, 10));
  for (const side of [-1, 1] as const) {
    const uRail = new THREE.Mesh(upperRailGeo, brightBrassMat);
    uRail.position.set(side * 0.072, 0.38, 0);
    elbowPitchPivot.add(uRail);
  }

  for (const vy of [0.22, 0.46, 0.66]) {
    const band = new THREE.Mesh(
      reg.track(new THREE.TorusGeometry(0.084, 0.015, 8, 22)),
      vy === 0.46 ? cobaltMat : brassMat,
    );
    band.rotation.x = Math.PI * 0.5;
    band.position.set(0, vy, 0);
    elbowPitchPivot.add(band);
  }

  // 5. Precision Horological Vernier Caliper Head
  const caliperCollar = new THREE.Mesh(
    reg.track(new THREE.CylinderGeometry(0.132, 0.105, 0.14, 20)),
    brassMat,
  );
  caliperCollar.position.set(0, 0.76, 0);
  caliperCollar.castShadow = true;
  elbowPitchPivot.add(caliperCollar);

  const emitterGimbalOuter = new THREE.Mesh(
    reg.track(new THREE.TorusGeometry(0.178, 0.015, 8, 28)),
    brightBrassMat,
  );
  emitterGimbalOuter.position.set(0, 0.89, 0);
  elbowPitchPivot.add(emitterGimbalOuter);

  const emitterGimbalInner = new THREE.Mesh(
    reg.track(new THREE.TorusGeometry(0.132, 0.012, 8, 24)),
    cobaltMat,
  );
  emitterGimbalInner.position.set(0, 0.89, 0);
  emitterGimbalInner.rotation.y = Math.PI * 0.5;
  elbowPitchPivot.add(emitterGimbalInner);

  const sapphireCrystal = new THREE.Mesh(
    reg.track(new THREE.OctahedronGeometry(0.086, 1)),
    crystalMat,
  );
  sapphireCrystal.scale.set(0.85, 1.35, 0.85);
  sapphireCrystal.position.set(0, 0.89, 0);
  elbowPitchPivot.add(sapphireCrystal);

  const jawOuterGeo = reg.track(new THREE.BoxGeometry(0.044, 0.34, 0.068));
  const jawTipGeo = reg.track(new THREE.ConeGeometry(0.036, 0.16, 4));
  const jawRailGeo = reg.track(new THREE.BoxGeometry(0.018, 0.28, 0.024));

  const buildCaliperJaw = (side: -1 | 1): THREE.Group => {
    const jawPivot = new THREE.Group();
    jawPivot.position.set(side * 0.118, 0.79, 0);
    elbowPitchPivot.add(jawPivot);

    const blade = new THREE.Mesh(jawOuterGeo, brightBrassMat);
    blade.position.set(side * 0.02, 0.16, 0);
    blade.rotation.z = side * 0.12;
    blade.castShadow = true;
    jawPivot.add(blade);

    const tip = new THREE.Mesh(jawTipGeo, cobaltMat);
    tip.position.set(side * -0.01, 0.37, 0);
    tip.rotation.z = side * 0.38;
    jawPivot.add(tip);

    const innerGlowRail = new THREE.Mesh(jawRailGeo, opticalCoreMat);
    innerGlowRail.position.set(side * -0.012, 0.18, 0);
    innerGlowRail.rotation.z = side * 0.12;
    jawPivot.add(innerGlowRail);

    return jawPivot;
  };

  const jawLeftPivot = buildCaliperJaw(-1);
  const jawRightPivot = buildCaliperJaw(1);

  const beamOriginNode = new THREE.Object3D();
  beamOriginNode.position.set(0, 0.96, 0);
  elbowPitchPivot.add(beamOriginNode);

  tagHeroTree(group);
  emitterGimbalOuter.userData.tvtIgnoreSightline = true;
  emitterGimbalInner.userData.tvtIgnoreSightline = true;

  return {
    group,
    baseGearPivot,
    turretYawPivot,
    balanceWheelPivot,
    shoulderPitchPivot,
    elbowGearPivot,
    elbowPitchPivot,
    jawLeftPivot,
    jawRightPivot,
    emitterGimbalOuter,
    emitterGimbalInner,
    beamOriginNode,
    statusJewelMat,
    opticalCoreMat,
    crystalMat,
  };
}

// ============================================================================
// SECONDARY NON-HUMAN ACTOR:
// Autonomous Magnetic MVCC Autovacuum Sweeper Drone (2 sleek brass/cyan hover rings)
// ============================================================================
interface AutovacuumSweeperDroneParts {
  readonly group: THREE.Group;
  readonly outerRotor: THREE.Group;
  readonly innerPlasmaRing: THREE.Mesh;
  readonly innerPlasmaMat: THREE.MeshBasicMaterial;
  readonly sensorEyeMat: THREE.MeshBasicMaterial;
  readonly scanCurtain: THREE.Mesh;
  readonly scanCurtainMat: THREE.MeshBasicMaterial;
}

function buildAutovacuumSweeperDrone(
  reg: DisposableRegistry,
  droneIndex: number,
): AutovacuumSweeperDroneParts {
  const group = new THREE.Group();
  group.name = `AutovacuumSweeperDrone_${droneIndex}`;

  const brassMat = reg.track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#ddb464'),
      roughness: 0.24,
      metalness: 0.92,
    }),
  );
  const titaniumMat = reg.track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#2d3c52'),
      roughness: 0.32,
      metalness: 0.82,
    }),
  );
  const cobaltMat = reg.track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#1d4ed8'),
      emissive: new THREE.Color('#0284c7'),
      emissiveIntensity: 0.4,
      roughness: 0.24,
      metalness: 0.78,
    }),
  );
  const innerPlasmaMat = reg.track(
    new THREE.MeshBasicMaterial({
      color: new THREE.Color('#38bdf8'),
    }),
  );
  const sensorEyeMat = reg.track(
    new THREE.MeshBasicMaterial({
      color: new THREE.Color('#7dd3fc'),
    }),
  );
  const scanCurtainMat = reg.track(
    new THREE.MeshBasicMaterial({
      color: new THREE.Color('#22d3ee'),
      transparent: true,
      opacity: 0.22,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );

  const outerRotor = new THREE.Group();
  group.add(outerRotor);

  const hoverRing = new THREE.Mesh(
    reg.track(new THREE.TorusGeometry(0.45, 0.056, 12, 32)),
    brassMat,
  );
  hoverRing.rotation.x = Math.PI * 0.5;
  hoverRing.castShadow = true;
  outerRotor.add(hoverRing);

  const upperTrim = new THREE.Mesh(
    reg.track(new THREE.TorusGeometry(0.39, 0.022, 8, 28)),
    titaniumMat,
  );
  upperTrim.rotation.x = Math.PI * 0.5;
  upperTrim.position.y = 0.052;
  outerRotor.add(upperTrim);

  const podGeo = reg.track(new THREE.BoxGeometry(0.11, 0.14, 0.19));
  const emitterTipGeo = reg.track(new THREE.SphereGeometry(0.038, 10, 8));
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * Math.PI * 2;
    const pod = new THREE.Mesh(podGeo, cobaltMat);
    pod.position.set(Math.cos(a) * 0.46, 0.01, Math.sin(a) * 0.46);
    pod.rotation.y = -a + Math.PI * 0.5;
    outerRotor.add(pod);

    const tip = new THREE.Mesh(emitterTipGeo, innerPlasmaMat);
    tip.position.set(Math.cos(a) * 0.54, 0.01, Math.sin(a) * 0.54);
    outerRotor.add(tip);
  }

  const innerPlasmaRing = new THREE.Mesh(
    reg.track(new THREE.TorusGeometry(0.305, 0.034, 10, 28)),
    innerPlasmaMat,
  );
  innerPlasmaRing.rotation.x = Math.PI * 0.5;
  group.add(innerPlasmaRing);

  const coreBody = new THREE.Mesh(
    reg.track(new THREE.CylinderGeometry(0.16, 0.19, 0.14, 18)),
    titaniumMat,
  );
  coreBody.position.y = 0.02;
  group.add(coreBody);

  const topDome = new THREE.Mesh(
    reg.track(new THREE.SphereGeometry(0.155, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.55)),
    brassMat,
  );
  topDome.position.y = 0.08;
  group.add(topDome);

  const sensorEye = new THREE.Mesh(
    reg.track(new THREE.OctahedronGeometry(0.075, 1)),
    sensorEyeMat,
  );
  sensorEye.position.y = 0.24;
  group.add(sensorEye);

  const spire = new THREE.Mesh(
    reg.track(new THREE.ConeGeometry(0.095, 0.26, 12)),
    brassMat,
  );
  spire.rotation.x = Math.PI;
  spire.position.y = -0.17;
  group.add(spire);

  const finGeo = reg.track(new THREE.BoxGeometry(0.032, 0.22, 0.16));
  for (const side of [-1, 1] as const) {
    const fin = new THREE.Mesh(finGeo, brassMat);
    fin.position.set(side * 0.26, -0.11, 0);
    fin.rotation.z = side * -0.25;
    group.add(fin);
  }

  const scanCurtain = new THREE.Mesh(
    reg.track(new THREE.CylinderGeometry(0.24, 0.54, 0.92, 20, 1, true)),
    scanCurtainMat,
  );
  scanCurtain.position.y = -0.58;
  group.add(scanCurtain);

  tagHeroTree(group);
  scanCurtain.userData.tvtIgnoreSightline = true;

  return {
    group,
    outerRotor,
    innerPlasmaRing,
    innerPlasmaMat,
    sensorEyeMat,
    scanCurtain,
    scanCurtainMat,
  };
}

interface RouterConsoleParts {
  readonly group: THREE.Group;
  readonly screenMat: THREE.MeshBasicMaterial;
  readonly screenTextures: readonly THREE.CanvasTexture[];
  readonly accentStripMat: THREE.MeshStandardMaterial;
  readonly holoRingGroup: THREE.Group;
  readonly holoRingMat: THREE.MeshBasicMaterial;
  readonly emitterBeaconMat: THREE.MeshBasicMaterial;
  readonly consoleBalancedCrown: THREE.Mesh;
  readonly consoleBalancedCrownMat: THREE.MeshBasicMaterial;
}

function buildRouterConsole(reg: DisposableRegistry): RouterConsoleParts {
  const group = new THREE.Group();

  const titaniumMat = reg.track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#334155'),
      roughness: 0.34,
      metalness: 0.78,
    }),
  );
  const darkHousingMat = reg.track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#162033'),
      roughness: 0.42,
      metalness: 0.55,
    }),
  );
  const brassMat = reg.track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#d4a65a'),
      roughness: 0.28,
      metalness: 0.88,
    }),
  );
  const accentStripMat = reg.track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#38bdf8'),
      emissive: new THREE.Color('#38bdf8'),
      emissiveIntensity: 0.9,
      roughness: 0.2,
      metalness: 0.2,
    }),
  );

  // Pedestal base + machined tapered column
  const foot = new THREE.Mesh(
    reg.track(new THREE.BoxGeometry(0.96, 0.1, 0.64)),
    titaniumMat,
  );
  foot.position.set(0, 0.05, 0);
  foot.castShadow = true;
  foot.receiveShadow = true;
  group.add(foot);

  const column = new THREE.Mesh(
    reg.track(new THREE.BoxGeometry(0.76, 0.94, 0.46)),
    darkHousingMat,
  );
  column.position.set(0, 0.55, -0.02);
  column.castShadow = true;
  group.add(column);

  // Side illuminated WAL light strips
  const stripGeo = reg.track(new THREE.BoxGeometry(0.032, 0.84, 0.032));
  for (const side of [-1, 1] as const) {
    const strip = new THREE.Mesh(stripGeo, accentStripMat);
    strip.position.set(side * 0.39, 0.55, 0.2);
    group.add(strip);
  }

  // Sloped tactile consistent-hash router touch deck (waist height)
  const deckFrame = new THREE.Mesh(
    reg.track(new THREE.BoxGeometry(1.06, 0.08, 0.62)),
    titaniumMat,
  );
  deckFrame.position.set(0, 1.05, 0.08);
  deckFrame.rotation.x = 0.42;
  deckFrame.castShadow = true;
  group.add(deckFrame);

  const touchDeckTex = drawTouchDeckTexture(reg);
  const touchDeckScreen = new THREE.Mesh(
    reg.track(new THREE.PlaneGeometry(0.94, 0.48)),
    reg.track(new THREE.MeshBasicMaterial({ map: touchDeckTex })),
  );
  touchDeckScreen.position.set(0, 1.095, 0.105);
  touchDeckScreen.rotation.x = -Math.PI * 0.5 + 0.42;
  group.add(touchDeckScreen);

  // Brass rotary hash-ring dial on deck right edge
  const dial = new THREE.Mesh(
    reg.track(new THREE.CylinderGeometry(0.055, 0.062, 0.045, 16)),
    brassMat,
  );
  dial.position.set(0.38, 1.09, 0.22);
  dial.rotation.x = 0.42;
  group.add(dial);

  // Dual upright brass support risers for panoramic telemetry display
  const riserGeo = reg.track(new THREE.CylinderGeometry(0.028, 0.034, 0.56, 10));
  for (const side of [-1, 1] as const) {
    const riser = new THREE.Mesh(riserGeo, brassMat);
    riser.position.set(side * 0.36, 1.32, -0.14);
    group.add(riser);
  }

  // Elevated Panoramic PG Shard Topology & WAL Monitor
  const screenTextures: THREE.CanvasTexture[] = [
    drawConsoleScreenTexture(0, reg),
    drawConsoleScreenTexture(1, reg),
    drawConsoleScreenTexture(2, reg),
    drawConsoleScreenTexture(3, reg),
  ];

  const monitorHousing = new THREE.Mesh(
    reg.track(new THREE.BoxGeometry(1.24, 0.68, 0.07)),
    darkHousingMat,
  );
  monitorHousing.position.set(0, 1.72, -0.14);
  monitorHousing.rotation.x = -0.12;
  monitorHousing.castShadow = true;
  group.add(monitorHousing);

  const monitorTrim = new THREE.Mesh(
    reg.track(new THREE.BoxGeometry(1.28, 0.04, 0.085)),
    brassMat,
  );
  monitorTrim.position.set(0, 2.07, -0.18);
  monitorTrim.rotation.x = -0.12;
  group.add(monitorTrim);

  const screenMat = reg.track(
    new THREE.MeshBasicMaterial({ map: screenTextures[0] }),
  );
  const screenFace = new THREE.Mesh(
    reg.track(new THREE.PlaneGeometry(1.16, 0.58)),
    screenMat,
  );
  screenFace.position.set(0, 1.72, -0.098);
  screenFace.rotation.x = -0.12;
  group.add(screenFace);

  // Top SQL Query Router Emitter Fin
  const emitterMat = reg.track(
    new THREE.MeshBasicMaterial({ color: new THREE.Color('#38bdf8') }),
  );
  const emitterOrb = new THREE.Mesh(
    reg.track(new THREE.OctahedronGeometry(0.085, 1)),
    emitterMat,
  );
  emitterOrb.position.set(0, 2.18, -0.18);
  group.add(emitterOrb);

  // Floating Translucent Holographic Consistent-Hash Mini-Ring above touch deck
  const holoRingGroup = new THREE.Group();
  holoRingGroup.position.set(0, 1.35, 0.14);
  group.add(holoRingGroup);

  const holoRingMat = reg.track(
    new THREE.MeshBasicMaterial({
      color: new THREE.Color('#38bdf8'),
      transparent: true,
      opacity: 0.78,
    }),
  );
  const holoMainRing = new THREE.Mesh(
    reg.track(new THREE.TorusGeometry(0.2, 0.012, 8, 28)),
    holoRingMat,
  );
  holoMainRing.rotation.x = Math.PI * 0.5;
  holoRingGroup.add(holoMainRing);

  const pipGeo = reg.track(new THREE.BoxGeometry(0.032, 0.055, 0.032));
  for (let p = 0; p < 6; p++) {
    const a = (p / 6) * Math.PI * 2;
    const pip = new THREE.Mesh(pipGeo, holoRingMat);
    pip.position.set(Math.cos(a) * 0.2, 0.01, Math.sin(a) * 0.2);
    holoRingGroup.add(pip);
  }

  // Emerald equilibrium mini-crown above console (lights up in Balanced Ring phase)
  const consoleBalancedCrownMat = reg.track(
    new THREE.MeshBasicMaterial({
      color: new THREE.Color('#10b981'),
      transparent: true,
      opacity: 0.0,
    }),
  );
  const consoleBalancedCrown = new THREE.Mesh(
    reg.track(new THREE.TorusGeometry(0.42, 0.022, 8, 32)),
    consoleBalancedCrownMat,
  );
  consoleBalancedCrown.rotation.x = Math.PI * 0.5;
  consoleBalancedCrown.position.set(0, 2.34, -0.16);
  consoleBalancedCrown.visible = false;
  group.add(consoleBalancedCrown);

  tagHeroTree(group);
  tagIgnoreSightlineTree(holoRingGroup);
  consoleBalancedCrown.userData.tvtIgnoreSightline = true;

  return {
    group,
    screenMat,
    screenTextures,
    accentStripMat,
    holoRingGroup,
    holoRingMat,
    emitterBeaconMat: emitterMat,
    consoleBalancedCrown,
    consoleBalancedCrownMat,
  };
}

export function createLivingShardActors(
  reg: DisposableRegistry,
  _isSwiftShader: boolean,
): LivingShardActorsRig {
  const root = new THREE.Group();
  root.name = 'HydraHorologicalAutomataActors';

  // -------------------------------------------------------------------------
  // 1. Stepped Limestone & Brass Command Dais + Brass Shard-Splitter Arm + Router Console
  // -------------------------------------------------------------------------
  const daisGroup = new THREE.Group();
  daisGroup.position.set(DAIS_WORLD_X, DAIS_WORLD_Y, DAIS_WORLD_Z);
  daisGroup.rotation.y = DAIS_WORLD_ROT_Y;
  root.add(daisGroup);

  const daisStoneMat = reg.track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#e6dfd0'),
      roughness: 0.72,
      metalness: 0.06,
    }),
  );
  const daisBrassMat = reg.track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#d4a65a'),
      roughness: 0.28,
      metalness: 0.88,
    }),
  );
  const daisAccentMat = reg.track(
    new THREE.MeshBasicMaterial({
      color: new THREE.Color('#0284c7'),
    }),
  );

  const daisBase = new THREE.Mesh(
    reg.track(new THREE.BoxGeometry(2.38, 0.08, 1.38)),
    daisStoneMat,
  );
  daisBase.position.set(0, 0.04, 0);
  daisBase.receiveShadow = true;
  daisBase.castShadow = true;
  daisGroup.add(daisBase);

  const daisTrim = new THREE.Mesh(
    reg.track(new THREE.BoxGeometry(2.44, 0.032, 1.44)),
    daisBrassMat,
  );
  daisTrim.position.set(0, 0.02, 0);
  daisGroup.add(daisTrim);

  const daisFrontLight = new THREE.Mesh(
    reg.track(new THREE.BoxGeometry(2.18, 0.022, 0.03)),
    daisAccentMat,
  );
  daisFrontLight.position.set(0, 0.068, 0.7);
  daisGroup.add(daisFrontLight);

  // Twin horizontal brass & sapphire telemetry conduit pipes linking Router Console -> Brass Shard-Splitter Arm
  const conduitPipeGeo = reg.track(new THREE.CylinderGeometry(0.022, 0.022, 0.76, 10));
  conduitPipeGeo.rotateZ(Math.PI * 0.5);
  for (const cz of [-0.06, 0.1]) {
    const pipe = new THREE.Mesh(conduitPipeGeo, daisBrassMat);
    pipe.position.set(-0.02, 0.105, cz);
    daisGroup.add(pipe);
  }
  const conduitFiberGeo = reg.track(new THREE.CylinderGeometry(0.014, 0.014, 0.76, 8));
  conduitFiberGeo.rotateZ(Math.PI * 0.5);
  const conduitFiber = new THREE.Mesh(conduitFiberGeo, daisAccentMat);
  conduitFiber.position.set(-0.02, 0.112, 0.02);
  daisGroup.add(conduitFiber);

  tagHeroTree(daisGroup);

  // Mount Primary Non-Human Actor: Articulated Brass Shard-Splitter & Consistent-Hash Pointer Arm
  const splitterArm = buildBrassShardSplitterArm(reg);
  splitterArm.group.position.set(ARM_LOCAL_X, 0.08, ARM_LOCAL_Z);
  daisGroup.add(splitterArm.group);

  // Mount Illuminated PG Shard Topology & WAL Router Console on right side of dais
  const consoleRig = buildRouterConsole(reg);
  consoleRig.group.position.set(CONSOLE_LOCAL_X, 0.08, CONSOLE_LOCAL_Z);
  consoleRig.group.rotation.y = -0.2;
  daisGroup.add(consoleRig.group);

  // -------------------------------------------------------------------------
  // 1b. Luminous Azure Split / Rebalance Targeting Beam (Caliper Tip -> Target Silo)
  // -------------------------------------------------------------------------
  const armBeamGroup = new THREE.Group();
  root.add(armBeamGroup);

  // Unit Z-aligned beam cylinders (z = 0..1) so position + lookAt + scale.z = dist (0 allocations!)
  const beamCoreGeo = reg.track(new THREE.CylinderGeometry(0.044, 0.062, 1.0, 12));
  beamCoreGeo.rotateX(Math.PI * 0.5);
  beamCoreGeo.translate(0, 0, 0.5);
  const beamCoreMat = reg.track(
    new THREE.MeshBasicMaterial({
      color: new THREE.Color('#0284c7'),
      transparent: true,
      opacity: 0.92,
    }),
  );
  const beamCoreMesh = new THREE.Mesh(beamCoreGeo, beamCoreMat);
  armBeamGroup.add(beamCoreMesh);

  const beamSheathGeo = reg.track(new THREE.CylinderGeometry(0.115, 0.145, 1.0, 12));
  beamSheathGeo.rotateX(Math.PI * 0.5);
  beamSheathGeo.translate(0, 0, 0.5);
  const beamSheathMat = reg.track(
    new THREE.MeshBasicMaterial({
      color: new THREE.Color('#38bdf8'),
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
    }),
  );
  const beamSheathMesh = new THREE.Mesh(beamSheathGeo, beamSheathMat);
  armBeamGroup.add(beamSheathMesh);

  const pulseRingGeo = reg.track(new THREE.TorusGeometry(0.195, 0.032, 8, 24));
  const beamPulseMat = reg.track(
    new THREE.MeshBasicMaterial({
      color: new THREE.Color('#0ea5e9'),
      transparent: true,
      opacity: 0.92,
    }),
  );
  const beamPulseRings: THREE.Mesh[] = [];
  for (let p = 0; p < 3; p++) {
    const ring = new THREE.Mesh(pulseRingGeo, beamPulseMat);
    armBeamGroup.add(ring);
    beamPulseRings.push(ring);
  }

  const targetReticleGroup = new THREE.Group();
  armBeamGroup.add(targetReticleGroup);

  const reticleOuterMat = reg.track(
    new THREE.MeshBasicMaterial({
      color: new THREE.Color('#ecc87c'),
      transparent: true,
      opacity: 0.72,
    }),
  );
  const reticleOuter = new THREE.Mesh(
    reg.track(new THREE.TorusGeometry(1.14, 0.032, 8, 32)),
    reticleOuterMat,
  );
  reticleOuter.rotation.x = Math.PI * 0.5;
  targetReticleGroup.add(reticleOuter);

  const reticleInnerMat = reg.track(
    new THREE.MeshBasicMaterial({
      color: new THREE.Color('#38bdf8'),
      transparent: true,
      opacity: 0.85,
    }),
  );
  const reticleInner = new THREE.Mesh(
    reg.track(new THREE.TorusGeometry(1.01, 0.028, 8, 32)),
    reticleInnerMat,
  );
  reticleInner.rotation.x = Math.PI * 0.5;
  targetReticleGroup.add(reticleInner);

  tagIgnoreSightlineTree(armBeamGroup);

  // -------------------------------------------------------------------------
  // 2. Secondary Non-Human Actor: 2 Autonomous Magnetic MVCC Autovacuum Sweeper Drones
  //    + Dedicated Silo Dead-Tuple Bloat Purge Ripple Rings
  // -------------------------------------------------------------------------
  const sweeperDrones: AutovacuumSweeperDroneParts[] = [
    buildAutovacuumSweeperDrone(reg, 0),
    buildAutovacuumSweeperDrone(reg, 1),
  ];
  for (const drone of sweeperDrones) {
    drone.group.scale.setScalar(1.18);
    root.add(drone.group);
  }

  const purgeRippleGroups: THREE.Group[] = [];
  const purgeRippleMats: THREE.MeshBasicMaterial[] = [];
  const purgePrimaryGeo = reg.track(new THREE.TorusGeometry(1.02, 0.044, 8, 32));
  const purgeSecondaryGeo = reg.track(new THREE.TorusGeometry(1.18, 0.026, 8, 32));
  for (let d = 0; d < 2; d++) {
    const rGroup = new THREE.Group();
    const rMat = reg.track(
      new THREE.MeshBasicMaterial({
        color: new THREE.Color('#10b981'),
        transparent: true,
        opacity: 0.0,
        depthWrite: false,
      }),
    );
    const r1 = new THREE.Mesh(purgePrimaryGeo, rMat);
    r1.rotation.x = Math.PI * 0.5;
    rGroup.add(r1);

    const r2 = new THREE.Mesh(purgeSecondaryGeo, rMat);
    r2.rotation.x = Math.PI * 0.5;
    r2.position.y = -0.22;
    rGroup.add(r2);

    tagIgnoreSightlineTree(rGroup);
    rGroup.visible = false;
    root.add(rGroup);
    purgeRippleGroups.push(rGroup);
    purgeRippleMats.push(rMat);
  }

  // -------------------------------------------------------------------------
  // 2b. Azure WAL-Replication Courier Shuttles arcing cleanly across the central Raft Hub
  // -------------------------------------------------------------------------
  const walCourierGeo = reg.track(new THREE.OctahedronGeometry(0.145, 0));
  walCourierGeo.scale(0.76, 0.46, 2.85);
  const walCourierMat = reg.track(
    new THREE.MeshBasicMaterial({
      color: new THREE.Color('#ffffff'),
    }),
  );
  const walCourierInst = new THREE.InstancedMesh(
    walCourierGeo,
    walCourierMat,
    WAL_COURIER_COUNT,
  );
  walCourierInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  walCourierInst.userData.tvtIgnoreSightline = true;
  root.add(walCourierInst);

  const walCourierOffsets = new Float32Array(WAL_COURIER_COUNT);
  const walCourierApexY = new Float32Array(WAL_COURIER_COUNT);
  for (let i = 0; i < WAL_COURIER_COUNT; i++) {
    walCourierOffsets[i] = i / WAL_COURIER_COUNT;
    walCourierApexY[i] = 3.65 + (i % 4) * 0.36;
  }

  // -------------------------------------------------------------------------
  // 2. Animated SQL Query Shuttles (36 packets in 1 InstancedMesh -> 1 drawCall!)
  // -------------------------------------------------------------------------
  const shuttleGeo = reg.track(new THREE.OctahedronGeometry(0.125, 0));
  shuttleGeo.scale(0.58, 0.58, 2.55);
  const shuttleMat = reg.track(
    new THREE.MeshBasicMaterial({
      color: new THREE.Color('#ffffff'),
    }),
  );
  const shuttleInst = new THREE.InstancedMesh(shuttleGeo, shuttleMat, SHUTTLE_COUNT);
  shuttleInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  shuttleInst.userData.tvtIgnoreSightline = true;
  root.add(shuttleInst);

  // Precompute deterministic per-shuttle seed phases and arc heights (zero frame allocs)
  const shuttleOffsets = new Float32Array(SHUTTLE_COUNT);
  const shuttleArcHeights = new Float32Array(SHUTTLE_COUNT);
  const shuttleBaseTargets = new Int32Array(SHUTTLE_COUNT);
  for (let i = 0; i < SHUTTLE_COUNT; i++) {
    shuttleOffsets[i] = i / SHUTTLE_COUNT;
    shuttleArcHeights[i] = 2.4 + (i % 5) * 0.44;
    shuttleBaseTargets[i] = i % 8;
  }

  // -------------------------------------------------------------------------
  // 3. Golden-Emerald Logical Replication Split Stream (shard-03 -> shard-07 & shard-08)
  // -------------------------------------------------------------------------
  const splitGroup = new THREE.Group();
  root.add(splitGroup);

  const hotAngle = (2 / 8) * Math.PI * 2 - Math.PI * 0.5; // shard-03 (+6.35, 0)
  const splitTargetAngles = [
    (6 / 8) * Math.PI * 2 - Math.PI * 0.5, // shard-07 (-6.35, 0)
    (7 / 8) * Math.PI * 2 - Math.PI * 0.5, // shard-08 (-4.49, -4.49)
  ];

  const splitCurves: THREE.QuadraticBezierCurve3[] = [];
  const splitArchMats: THREE.MeshStandardMaterial[] = [];

  for (let s = 0; s < splitTargetAngles.length; s++) {
    const tAng = splitTargetAngles[s];
    const p0 = new THREE.Vector3(
      Math.cos(hotAngle) * RING_RADIUS,
      3.15,
      Math.sin(hotAngle) * RING_RADIUS,
    );
    const p1 = new THREE.Vector3(
      (Math.cos(hotAngle) + Math.cos(tAng)) * RING_RADIUS * 0.26,
      5.55 + s * 0.65,
      (Math.sin(hotAngle) + Math.sin(tAng)) * RING_RADIUS * 0.26,
    );
    const p2 = new THREE.Vector3(
      Math.cos(tAng) * RING_RADIUS,
      2.75,
      Math.sin(tAng) * RING_RADIUS,
    );
    const curve = new THREE.QuadraticBezierCurve3(p0, p1, p2);
    splitCurves.push(curve);

    const archHex = s === 0 ? '#d97706' : '#059669';
    const archEmissive = s === 0 ? '#f59e0b' : '#10b981';
    const archMat = reg.track(
      new THREE.MeshStandardMaterial({
        color: new THREE.Color(archHex),
        emissive: new THREE.Color(archEmissive),
        emissiveIntensity: 0.85,
        roughness: 0.24,
        metalness: 0.35,
        transparent: true,
        opacity: 0.0,
      }),
    );
    const archMesh = new THREE.Mesh(
      reg.track(new THREE.TubeGeometry(curve, 36, 0.088, 10, false)),
      archMat,
    );
    splitGroup.add(archMesh);
    splitArchMats.push(archMat);
  }

  // Router Console -> Central Coordinator Hub low graceful golden control uplink
  const consoleUplinkCurve = new THREE.QuadraticBezierCurve3(
    new THREE.Vector3(EMITTER_WORLD_X, EMITTER_WORLD_Y + 0.14, EMITTER_WORLD_Z),
    new THREE.Vector3(EMITTER_WORLD_X * 0.55, 3.35, EMITTER_WORLD_Z * 0.55),
    new THREE.Vector3(0.0, 2.42, 0.0),
  );
  const consoleUplinkMat = reg.track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#d97706'),
      emissive: new THREE.Color('#fbbf24'),
      emissiveIntensity: 0.85,
      roughness: 0.25,
      metalness: 0.4,
      transparent: true,
      opacity: 0.0,
    }),
  );
  const consoleUplinkMesh = new THREE.Mesh(
    reg.track(new THREE.TubeGeometry(consoleUplinkCurve, 22, 0.048, 8, false)),
    consoleUplinkMat,
  );
  splitGroup.add(consoleUplinkMesh);

  // 28 Animated Golden-to-Emerald Key-Range Replication Capsules (1 InstancedMesh)
  const capsuleGeo = reg.track(new THREE.CapsuleGeometry(0.165, 0.42, 6, 12));
  capsuleGeo.rotateX(Math.PI * 0.5);
  const capsuleMat = reg.track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#ffffff'),
      emissive: new THREE.Color('#f59e0b'),
      emissiveIntensity: 0.35,
      roughness: 0.22,
      metalness: 0.3,
    }),
  );
  const splitCapsulesInst = new THREE.InstancedMesh(
    capsuleGeo,
    capsuleMat,
    SPLIT_CAPSULE_COUNT,
  );
  splitCapsulesInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  splitGroup.add(splitCapsulesInst);

  // Emerald provisioning arrival beacon rings around shard-07 and shard-08
  const provisionBeaconMats: THREE.MeshBasicMaterial[] = [];
  const provisionBeacons: THREE.Mesh[] = [];
  for (let s = 0; s < splitTargetAngles.length; s++) {
    const tAng = splitTargetAngles[s];
    const bMat = reg.track(
      new THREE.MeshBasicMaterial({
        color: new THREE.Color('#059669'),
        transparent: true,
        opacity: 0.0,
      }),
    );
    const beacon = new THREE.Mesh(
      reg.track(new THREE.TorusGeometry(1.22, 0.072, 8, 32)),
      bMat,
    );
    beacon.rotation.x = Math.PI * 0.5;
    beacon.position.set(
      Math.cos(tAng) * RING_RADIUS,
      2.95,
      Math.sin(tAng) * RING_RADIUS,
    );
    splitGroup.add(beacon);
    provisionBeacons.push(beacon);
    provisionBeaconMats.push(bMat);
  }

  tagIgnoreSightlineTree(splitGroup);
  splitGroup.visible = false;

  // -------------------------------------------------------------------------
  // 4. Hot-Shard Thermal Alert Halo around shard-03 (+6.35, 0.36, 0)
  // -------------------------------------------------------------------------
  const hotAlertGroup = new THREE.Group();
  hotAlertGroup.position.set(
    Math.cos(hotAngle) * RING_RADIUS,
    0.36,
    Math.sin(hotAngle) * RING_RADIUS,
  );
  root.add(hotAlertGroup);

  const hotOuterMat = reg.track(
    new THREE.MeshBasicMaterial({
      color: new THREE.Color('#f59e0b'),
      transparent: true,
      opacity: 0.0,
    }),
  );
  const hotOuterRing = new THREE.Mesh(
    reg.track(new THREE.TorusGeometry(1.48, 0.068, 8, 36)),
    hotOuterMat,
  );
  hotOuterRing.rotation.x = Math.PI * 0.5;
  hotOuterRing.position.y = 3.2;
  hotAlertGroup.add(hotOuterRing);

  const hotInnerMat = reg.track(
    new THREE.MeshBasicMaterial({
      color: new THREE.Color('#ef4444'),
      transparent: true,
      opacity: 0.0,
    }),
  );
  const hotInnerRing = new THREE.Mesh(
    reg.track(new THREE.TorusGeometry(1.22, 0.052, 8, 32)),
    hotInnerMat,
  );
  hotInnerRing.rotation.x = Math.PI * 0.5;
  hotInnerRing.position.y = 2.0;
  hotAlertGroup.add(hotInnerRing);

  const hotSweepRing = new THREE.Mesh(
    reg.track(new THREE.TorusGeometry(1.06, 0.044, 8, 28)),
    hotOuterMat,
  );
  hotSweepRing.rotation.x = Math.PI * 0.5;
  hotSweepRing.position.y = 1.1;
  hotAlertGroup.add(hotSweepRing);

  // 4 pulsing amber thermal warning chevron ticks around outer ring
  const chevronGeo = reg.track(new THREE.ConeGeometry(0.14, 0.36, 4));
  const hotChevronsGroup = new THREE.Group();
  hotChevronsGroup.position.y = 3.55;
  for (let c = 0; c < 4; c++) {
    const a = (c / 4) * Math.PI * 2;
    const chev = new THREE.Mesh(chevronGeo, hotOuterMat);
    chev.position.set(Math.cos(a) * 1.48, 0, Math.sin(a) * 1.48);
    chev.rotation.x = Math.PI;
    hotChevronsGroup.add(chev);
  }
  hotAlertGroup.add(hotChevronsGroup);

  tagIgnoreSightlineTree(hotAlertGroup);
  hotAlertGroup.visible = false;

  // -------------------------------------------------------------------------
  // 5. Balanced Ring Emerald Equilibrium Seal crowning full Astrolabe
  // -------------------------------------------------------------------------
  const balancedSealGroup = new THREE.Group();
  root.add(balancedSealGroup);

  const sealPrimaryMat = reg.track(
    new THREE.MeshBasicMaterial({
      color: new THREE.Color('#10b981'),
      transparent: true,
      opacity: 0.0,
    }),
  );
  const sealSecondaryMat = reg.track(
    new THREE.MeshBasicMaterial({
      color: new THREE.Color('#34d399'),
      transparent: true,
      opacity: 0.0,
    }),
  );

  const sealOuterRing = new THREE.Mesh(
    reg.track(new THREE.TorusGeometry(RING_RADIUS + 0.36, 0.06, 10, 72)),
    sealPrimaryMat,
  );
  sealOuterRing.rotation.x = Math.PI * 0.5;
  sealOuterRing.position.y = 3.65;
  balancedSealGroup.add(sealOuterRing);

  const sealInnerRing = new THREE.Mesh(
    reg.track(new THREE.TorusGeometry(RING_RADIUS - 0.36, 0.042, 8, 64)),
    sealSecondaryMat,
  );
  sealInnerRing.rotation.x = Math.PI * 0.5;
  sealInnerRing.position.y = 3.65;
  balancedSealGroup.add(sealInnerRing);

  const sealNodeGeo = reg.track(new THREE.OctahedronGeometry(0.18, 0));
  const sealNodesGroup = new THREE.Group();
  sealNodesGroup.position.y = 3.72;
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 - Math.PI * 0.5;
    const node = new THREE.Mesh(sealNodeGeo, sealSecondaryMat);
    node.position.set(Math.cos(a) * RING_RADIUS, 0, Math.sin(a) * RING_RADIUS);
    sealNodesGroup.add(node);
  }
  balancedSealGroup.add(sealNodesGroup);

  tagIgnoreSightlineTree(balancedSealGroup);
  balancedSealGroup.visible = false;

  // -------------------------------------------------------------------------
  // Pre-allocated Runtime Animation State & Scratch Objects (ZERO frame allocs!)
  // -------------------------------------------------------------------------
  let currentPhase: ShardActivityPhaseId = 'steady_oltp';
  let activeShardCount = 6;
  let currentLighting: 'daylight' | 'atelier' | 'night' = 'daylight';

  let curBeamIntensity = 0.42;
  let curCaliperClamp = 0.24;
  let curSplitterElevation = 0.28;
  let curSplitterSlewSpeed = 0.55;
  let curSweeperSpeed = 0.62;
  let curVacuumPurge = 0.22;
  let curShuttleSpeed = 1.15;
  let curHotBias = 0.0;
  let curHotAlert = 0.0;
  let curSplitStream = 0.0;
  let curBalancedSeal = 0.0;

  let curTurretYaw = 2.48;
  let shuttleClock = 0.0;
  let walCourierClock = 0.0;
  let sweeperClockA = -0.52;
  let sweeperClockB = -2.28;

  const dummy = new THREE.Object3D();
  const posA = new THREE.Vector3();
  const posB = new THREE.Vector3();
  const posStart = new THREE.Vector3(EMITTER_WORLD_X, EMITTER_WORLD_Y, EMITTER_WORLD_Z);
  const beamStartPos = new THREE.Vector3();
  const beamTargetPos = new THREE.Vector3(4.49, 2.0, -4.49);
  const beamTargetDesired = new THREE.Vector3(4.49, 2.0, -4.49);
  const pulsePos = new THREE.Vector3();
  const walStart = new THREE.Vector3();
  const walEnd = new THREE.Vector3();

  const colorA = new THREE.Color();
  const colorGold = new THREE.Color('#f59e0b');
  const colorEmerald = new THREE.Color('#059669');
  const colorMint = new THREE.Color('#34d399');
  const colorAzure = new THREE.Color('#38bdf8');
  const colorCyan = new THREE.Color('#0ea5e9');
  const colorSapphire = new THREE.Color('#0284c7');
  const colorIce = new THREE.Color('#7dd3fc');
  const colorAmber = new THREE.Color('#ea580c');
  const colorCrimson = new THREE.Color('#d97706');

  const applyConsoleModeVisuals = () => {
    const spec = getShardActivitySpec(currentPhase);
    const mode = spec.choreography.consoleScreenMode;
    consoleRig.screenMat.map = consoleRig.screenTextures[mode];
    consoleRig.screenMat.needsUpdate = true;

    const accentColor =
      mode === 0
        ? '#38bdf8'
        : mode === 1
          ? '#f59e0b'
          : mode === 2
            ? '#38bdf8'
            : '#10b981';
    const boost = currentLighting === 'night' ? 1.38 : 0.98;
    consoleRig.accentStripMat.color.set(accentColor);
    consoleRig.accentStripMat.emissive.set(accentColor);
    consoleRig.accentStripMat.emissiveIntensity = boost;
    consoleRig.holoRingMat.color.set(accentColor);
    consoleRig.emitterBeaconMat.color.set(accentColor);
    daisAccentMat.color.set(accentColor);

    splitterArm.statusJewelMat.color.set(accentColor);
    splitterArm.statusJewelMat.emissive.set(accentColor);
    splitterArm.statusJewelMat.emissiveIntensity = boost;

    const beamCoreHex = mode === 3 ? '#059669' : mode === 1 ? '#0284c7' : '#0284c7';
    const beamSheathHex = mode === 3 ? '#34d399' : '#38bdf8';
    beamCoreMat.color.set(beamCoreHex);
    beamSheathMat.color.set(beamSheathHex);
    beamPulseMat.color.set(mode === 1 ? '#f59e0b' : mode === 3 ? '#10b981' : '#0ea5e9');
    reticleInnerMat.color.set(mode === 1 ? '#f59e0b' : mode === 3 ? '#10b981' : '#0284c7');
    splitterArm.crystalMat.color.set(mode === 3 ? '#34d399' : '#38bdf8');
    splitterArm.opticalCoreMat.color.set(mode === 3 ? '#34d399' : '#38bdf8');
    splitterArm.opticalCoreMat.emissive.set(beamCoreHex);
  };

  applyConsoleModeVisuals();

  return {
    root,
    setPhase(phase, lighting, shardCount) {
      const changed = phase !== currentPhase || lighting !== currentLighting;
      currentPhase = phase;
      currentLighting = lighting;
      activeShardCount = Math.max(4, Math.min(8, shardCount));
      if (changed) {
        applyConsoleModeVisuals();
      }
    },

    update(dt, elapsedSec, towers) {
      const safeDt = Math.min(0.05, Math.max(0, dt));
      const spec = getShardActivitySpec(currentPhase);
      const ch = spec.choreography;

      // 1. Exponentially damp horological automata choreography channels
      curBeamIntensity = dampValue(curBeamIntensity, ch.splitterBeamIntensity, 9.5, safeDt);
      curCaliperClamp = dampValue(curCaliperClamp, ch.splitterCaliperClamp, 10.0, safeDt);
      curSplitterElevation = dampValue(curSplitterElevation, ch.splitterElevation, 9.0, safeDt);
      curSplitterSlewSpeed = dampValue(curSplitterSlewSpeed, ch.splitterSlewSpeed, 8.5, safeDt);
      curSweeperSpeed = dampValue(curSweeperSpeed, ch.sweeperOrbitSpeed, 8.5, safeDt);
      curVacuumPurge = dampValue(curVacuumPurge, ch.vacuumPurgeIntensity, 9.0, safeDt);
      curShuttleSpeed = dampValue(curShuttleSpeed, ch.queryShuttleSpeed, 9.0, safeDt);
      curHotBias = dampValue(curHotBias, ch.hotShardBias, 9.5, safeDt);
      curHotAlert = dampValue(curHotAlert, ch.hotAlertIntensity, 10.0, safeDt);
      curSplitStream = dampValue(curSplitStream, ch.splitStreamIntensity, 10.5, safeDt);
      curBalancedSeal = dampValue(curBalancedSeal, ch.balancedSealIntensity, 10.5, safeDt);

      const towerCount = Math.max(1, Math.min(activeShardCount, towers.length));

      // 2. Select target MVCC silo & animate Articulated Brass Shard-Splitter Arm
      let armTargetIdx = 1; // shard-02 clean diagonal across ring interior
      if (currentPhase === 'hotspot_skew') {
        armTargetIdx = 2; // Lock straight onto overloaded shard-03!
      } else if (currentPhase === 'online_split') {
        const cycleSlot = Math.floor(elapsedSec / 1.75) % 3;
        armTargetIdx = cycleSlot === 0 ? 2 : cycleSlot === 1 ? 6 : 7;
      } else if (currentPhase === 'balanced_ring') {
        armTargetIdx = Math.floor(elapsedSec * 0.42) % Math.max(1, towers.length);
      } else {
        const patrolOrder = [1, 2, 0, 5];
        armTargetIdx = patrolOrder[Math.floor(elapsedSec * 0.35) % patrolOrder.length];
      }

      const armTargetTower = towers[Math.min(armTargetIdx, towers.length - 1)] ?? towers[0];
      if (armTargetTower) {
        const targetH = Math.max(1.2, armTargetTower.currentHeight * armTargetTower.currentRise);
        beamTargetDesired.set(
          armTargetTower.baseX,
          0.36 + targetH * 0.84,
          armTargetTower.baseZ,
        );
      }

      const targetSlew = currentPhase === 'hotspot_skew' ? 11.0 : 5.2;
      beamTargetPos.x = dampValue(beamTargetPos.x, beamTargetDesired.x, targetSlew, safeDt);
      beamTargetPos.y = dampValue(beamTargetPos.y, beamTargetDesired.y, targetSlew, safeDt);
      beamTargetPos.z = dampValue(beamTargetPos.z, beamTargetDesired.z, targetSlew, safeDt);

      const dxArm = beamTargetPos.x - ARM_WORLD_X;
      const dzArm = beamTargetPos.z - ARM_WORLD_Z;
      const desiredWorldYaw = Math.atan2(dxArm, dzArm);
      const desiredLocalYaw = desiredWorldYaw - DAIS_WORLD_ROT_Y;
      const yawDelta = wrapAngleDelta(curTurretYaw, desiredLocalYaw);
      const yawAlpha = 1.0 - Math.exp(-(4.2 + curSplitterSlewSpeed * 2.4) * safeDt);
      curTurretYaw += yawDelta * yawAlpha;

      splitterArm.turretYawPivot.rotation.y = curTurretYaw;
      splitterArm.baseGearPivot.rotation.y =
        curTurretYaw * 2.2 + elapsedSec * 0.45 * curSplitterSlewSpeed;
      splitterArm.balanceWheelPivot.rotation.x =
        Math.sin(elapsedSec * (3.6 + curSplitterSlewSpeed * 2.2)) * 0.95 + elapsedSec * 0.6;
      splitterArm.elbowGearPivot.rotation.x =
        -elapsedSec * (1.2 + curSplitterSlewSpeed * 1.4);

      // Coaxial kinematics: compute exact upper-boom pitch so caliper jaws & sapphire lens align 100% with the targeting beam!
      const harmonicBreath = Math.sin(elapsedSec * 2.1) * 0.022;
      const shoulderPitch = -0.32 + curSplitterElevation * 0.08 + harmonicBreath;
      const elbowWorldY = DAIS_WORLD_Y + 0.08 + 0.52 + 0.5 + 1.08 * Math.cos(shoulderPitch);
      const elbowLocalZ = 1.08 * Math.sin(shoulderPitch);
      const horizDistFromElbow = Math.max(0.8, Math.hypot(dxArm, dzArm) - elbowLocalZ);
      const dyFromElbow = beamTargetPos.y - elbowWorldY;
      const totalPitchFromUp = Math.max(
        1.12,
        Math.min(1.56, Math.atan2(horizDistFromElbow, dyFromElbow)),
      );
      const elbowPitch = totalPitchFromUp - shoulderPitch;
      splitterArm.shoulderPitchPivot.rotation.x = shoulderPitch;
      splitterArm.elbowPitchPivot.rotation.x = elbowPitch;

      const jawAperture =
        0.34 - curCaliperClamp * 0.28 + Math.sin(elapsedSec * (2.6 + curSplitterSlewSpeed)) * 0.025;
      splitterArm.jawLeftPivot.rotation.z = jawAperture;
      splitterArm.jawRightPivot.rotation.z = -jawAperture;

      splitterArm.emitterGimbalOuter.rotation.x = elapsedSec * (1.4 + curSplitterSlewSpeed * 1.2);
      splitterArm.emitterGimbalOuter.rotation.z = elapsedSec * 0.9;
      splitterArm.emitterGimbalInner.rotation.y = -elapsedSec * (2.1 + curSplitterSlewSpeed * 1.5);
      splitterArm.emitterGimbalInner.rotation.x = elapsedSec * 1.1;

      daisGroup.updateMatrixWorld(true);
      splitterArm.beamOriginNode.getWorldPosition(beamStartPos);

      if (curBeamIntensity > 0.04) {
        armBeamGroup.visible = true;
        const beamDist = Math.max(0.4, beamStartPos.distanceTo(beamTargetPos));
        const pulseMod = 0.92 + 0.14 * Math.sin(elapsedSec * (5.5 + curSplitterSlewSpeed * 2.0));
        const widthScale = (0.55 + curBeamIntensity * 0.72) * pulseMod;

        beamCoreMesh.position.copy(beamStartPos);
        beamCoreMesh.lookAt(beamTargetPos);
        beamCoreMesh.scale.set(widthScale, widthScale, beamDist);
        beamCoreMat.opacity = Math.min(0.98, (0.55 + curBeamIntensity * 0.45) * pulseMod);

        beamSheathMesh.position.copy(beamStartPos);
        beamSheathMesh.lookAt(beamTargetPos);
        beamSheathMesh.scale.set(widthScale * 1.25, widthScale * 1.25, beamDist);
        beamSheathMat.opacity = Math.min(0.48, (0.2 + curBeamIntensity * 0.28) * pulseMod);

        const ringSpeed = 0.55 + curSplitterSlewSpeed * 0.45;
        for (let p = 0; p < beamPulseRings.length; p++) {
          const frac = (elapsedSec * ringSpeed + p / beamPulseRings.length) % 1.0;
          pulsePos.lerpVectors(beamStartPos, beamTargetPos, frac);
          const ring = beamPulseRings[p];
          ring.position.copy(pulsePos);
          ring.lookAt(beamTargetPos);
          const rEnv = Math.sin(frac * Math.PI);
          const rSc = (0.45 + rEnv * 0.85) * (0.65 + curBeamIntensity * 0.5);
          ring.scale.set(rSc, rSc, 1);
        }
        beamPulseMat.opacity = Math.min(0.92, curBeamIntensity * 0.92);

        targetReticleGroup.position.copy(beamTargetPos);
        const retScale = 1.0 + 0.05 * Math.sin(elapsedSec * 5.2);
        reticleOuter.scale.set(retScale, retScale, 1);
        reticleOuter.rotation.z = elapsedSec * 1.3;
        reticleInner.rotation.z = -elapsedSec * 1.9;
        reticleOuterMat.opacity = Math.min(0.85, 0.28 + curBeamIntensity * 0.58);
        reticleInnerMat.opacity = Math.min(0.92, 0.35 + curBeamIntensity * 0.58);
      } else {
        armBeamGroup.visible = false;
      }

      // 3. Animate 2 Autonomous Magnetic MVCC Autovacuum Sweeper Drones + Silo Purge Ripples
      sweeperClockA += safeDt * curSweeperSpeed * 0.55;
      sweeperClockB -= safeDt * curSweeperSpeed * 0.46;

      for (let d = 0; d < sweeperDrones.length; d++) {
        const drone = sweeperDrones[d];
        const isInner = d === 0;

        let orbitAng = isInner ? sweeperClockA : sweeperClockB;
        let orbitRadius = isInner ? 4.62 : 7.92;
        let hoverY = isInner
          ? 3.12 + Math.sin(elapsedSec * 2.1 + d * 1.7) * 0.26
          : 2.55 + Math.cos(elapsedSec * 1.85 + d * 2.1) * 0.32;

        if (currentPhase === 'hotspot_skew') {
          const flankSweep = Math.sin(elapsedSec * 2.2 + d * Math.PI) * 0.34;
          orbitAng = hotAngle + flankSweep;
          orbitRadius = isInner ? 4.68 : 7.98;
          hoverY = 2.95 + Math.sin(elapsedSec * 3.8 + d * 1.5) * 0.42;
        } else if (currentPhase === 'online_split') {
          if (isInner) {
            orbitAng = hotAngle + Math.sin(elapsedSec * 1.6) * 0.42;
            hoverY = 3.25 + Math.sin(elapsedSec * 2.8) * 0.28;
          } else {
            const splitMidAng = (splitTargetAngles[0] + splitTargetAngles[1]) * 0.5;
            orbitAng = splitMidAng + Math.sin(elapsedSec * 1.35) * 0.52;
            hoverY = 2.75 + Math.cos(elapsedSec * 2.4) * 0.3;
          }
        }

        const dx = Math.cos(orbitAng) * orbitRadius;
        const dz = Math.sin(orbitAng) * orbitRadius;
        drone.group.position.set(dx, hoverY, dz);

        drone.group.rotation.y = -orbitAng + (isInner ? Math.PI * 0.5 : -Math.PI * 0.5);
        drone.group.rotation.z = isInner ? -0.18 : 0.18;
        drone.group.rotation.x = Math.sin(elapsedSec * 2.3 + d) * 0.08;

        drone.outerRotor.rotation.y =
          elapsedSec * (isInner ? 2.4 : -2.2) * (0.7 + curSweeperSpeed * 0.5);
        drone.innerPlasmaRing.rotation.z = -elapsedSec * (3.8 + curVacuumPurge * 2.5);

        if (curVacuumPurge > 0.72) {
          drone.innerPlasmaMat.color.copy(colorMint);
          drone.sensorEyeMat.color.copy(colorIce);
          drone.scanCurtainMat.color.copy(colorMint);
        } else if (currentPhase === 'hotspot_skew') {
          drone.innerPlasmaMat.color.copy(colorGold);
          drone.sensorEyeMat.color.copy(colorAzure);
          drone.scanCurtainMat.color.copy(colorAzure);
        } else {
          drone.innerPlasmaMat.color.copy(colorAzure);
          drone.sensorEyeMat.color.copy(colorIce);
          drone.scanCurtainMat.color.copy(colorCyan);
        }

        const curtainPulse = 0.85 + 0.18 * Math.sin(elapsedSec * 4.6 + d * 2.1);
        drone.scanCurtainMat.opacity = Math.min(
          0.46,
          (0.14 + curVacuumPurge * 0.28) * curtainPulse,
        );
        const coneSpread = 0.88 + curVacuumPurge * 0.32;
        drone.scanCurtain.scale.set(coneSpread, 1.0 + curVacuumPurge * 0.22, coneSpread);

        let nearestTower: ShardTowerAnchor | null = null;
        let bestDistSq = Number.POSITIVE_INFINITY;
        const inspectLimit =
          currentPhase === 'online_split' || currentPhase === 'balanced_ring'
            ? towers.length
            : towerCount;
        for (let tIdx = 0; tIdx < inspectLimit; tIdx++) {
          const tw = towers[tIdx];
          if (!tw || tw.currentRise < 0.3) continue;
          const ddx = tw.baseX - dx;
          const ddz = tw.baseZ - dz;
          const dSq = ddx * ddx + ddz * ddz;
          if (dSq < bestDistSq) {
            bestDistSq = dSq;
            nearestTower = tw;
          }
        }

        const rGroup = purgeRippleGroups[d];
        const rMat = purgeRippleMats[d];
        if (nearestTower && curVacuumPurge > 0.14) {
          rGroup.visible = true;
          const siloH = Math.max(1.2, nearestTower.currentHeight * nearestTower.currentRise);
          const sweepPhase = (elapsedSec * (0.65 + curVacuumPurge * 0.55) + d * 0.5) % 1.0;
          const rippleY = 0.45 + (1.0 - sweepPhase) * (siloH - 0.15);
          rGroup.position.set(nearestTower.baseX, rippleY, nearestTower.baseZ);
          const rSpread = 0.94 + Math.sin(sweepPhase * Math.PI) * (0.14 + curVacuumPurge * 0.16);
          rGroup.scale.set(rSpread, 1, rSpread);
          rGroup.rotation.y = elapsedSec * (d === 0 ? 1.8 : -1.8);
          rMat.color.copy(curVacuumPurge > 0.65 ? colorMint : colorAzure);
          rMat.opacity = Math.min(
            0.86,
            curVacuumPurge * (0.78 * Math.sin(sweepPhase * Math.PI) + 0.18),
          );
        } else {
          rGroup.visible = false;
        }
      }

      // 4. Animate Router Console Floating Holographic Mini-Ring & Equilibrium Mini-Crown
      consoleRig.holoRingGroup.rotation.y = elapsedSec * (1.1 + curShuttleSpeed * 0.45);
      consoleRig.holoRingGroup.position.y = 1.35 + Math.sin(elapsedSec * 2.8) * 0.028;

      if (curBalancedSeal > 0.03) {
        consoleRig.consoleBalancedCrown.visible = true;
        consoleRig.consoleBalancedCrownMat.opacity = curBalancedSeal * 0.85;
        consoleRig.consoleBalancedCrown.rotation.z = elapsedSec * 0.9;
        const cPulse = 1.0 + Math.sin(elapsedSec * 3.2) * 0.04;
        consoleRig.consoleBalancedCrown.scale.set(cPulse, cPulse, 1);
      } else {
        consoleRig.consoleBalancedCrown.visible = false;
      }

      // 5. Animate 36 Glowing SQL Query Shuttles (Console Emitter -> Active PostgreSQL Shards)
      shuttleClock += safeDt * curShuttleSpeed * 0.42;

      for (let i = 0; i < SHUTTLE_COUNT; i++) {
        const u = (shuttleClock + shuttleOffsets[i]) % 1.0;

        let targetIdx = shuttleBaseTargets[i] % towerCount;
        if (curHotBias > 0.45 && i % 10 < 8) {
          targetIdx = 2;
        } else if (curSplitStream > 0.5 && i % 3 === 0 && towers.length >= 8) {
          targetIdx = i % 2 === 0 ? 6 : 7;
        }

        const tower = towers[targetIdx] ?? towers[0];
        if (!tower) continue;

        const targetY = 0.65 + tower.currentHeight * tower.currentRise;
        const arcH = shuttleArcHeights[i];

        const midX = (posStart.x + tower.baseX) * 0.5;
        const midY = Math.max(posStart.y, targetY) + arcH;
        const midZ = (posStart.z + tower.baseZ) * 0.5;

        const inv = 1.0 - u;
        posA.set(
          inv * inv * posStart.x + 2 * inv * u * midX + u * u * tower.baseX,
          inv * inv * posStart.y + 2 * inv * u * midY + u * u * targetY,
          inv * inv * posStart.z + 2 * inv * u * midZ + u * u * tower.baseZ,
        );

        const uNext = Math.min(1.0, u + 0.025);
        const invN = 1.0 - uNext;
        posB.set(
          invN * invN * posStart.x + 2 * invN * uNext * midX + uNext * uNext * tower.baseX,
          invN * invN * posStart.y + 2 * invN * uNext * midY + uNext * uNext * targetY,
          invN * invN * posStart.z + 2 * invN * uNext * midZ + uNext * uNext * tower.baseZ,
        );

        const scaleEnv = Math.sin(u * Math.PI);
        const sc = 0.55 + scaleEnv * 0.65;

        dummy.position.copy(posA);
        dummy.lookAt(posB);
        dummy.scale.set(sc, sc, sc);
        dummy.updateMatrix();
        shuttleInst.setMatrixAt(i, dummy.matrix);

        if (curHotBias > 0.45 && targetIdx === 2) {
          colorA.copy(i % 2 === 0 ? colorAmber : colorCrimson);
        } else if (curSplitStream > 0.5 && (targetIdx === 6 || targetIdx === 7)) {
          colorA.lerpColors(colorGold, colorEmerald, u);
        } else if (curBalancedSeal > 0.5) {
          colorA.copy(i % 2 === 0 ? colorEmerald : colorCyan);
        } else {
          colorA.copy(i % 2 === 0 ? colorCyan : colorSapphire);
        }
        shuttleInst.setColorAt(i, colorA);
      }

      shuttleInst.instanceMatrix.needsUpdate = true;
      if (shuttleInst.instanceColor) {
        shuttleInst.instanceColor.needsUpdate = true;
      }

      // 5b. Animate 16 Azure WAL-Replication Courier Shuttles arcing cleanly across the central Raft Hub
      walCourierClock += safeDt * (0.36 + curShuttleSpeed * 0.24);
      const walNodeCount = Math.max(2, towerCount);

      for (let i = 0; i < WAL_COURIER_COUNT; i++) {
        const u = (walCourierClock + walCourierOffsets[i]) % 1.0;
        let srcIdx = i % walNodeCount;
        let dstIdx = (srcIdx + Math.max(2, Math.floor(walNodeCount / 2))) % walNodeCount;

        if (currentPhase === 'hotspot_skew') {
          srcIdx = 2;
          dstIdx = i % 2 === 0 ? 5 : 0;
        } else if (currentPhase === 'online_split' && towers.length >= 8) {
          srcIdx = i % 3 === 0 ? 2 : i % 6;
          dstIdx = i % 2 === 0 ? 6 : 7;
        }

        const srcTower = towers[srcIdx] ?? towers[0];
        const dstTower = towers[dstIdx] ?? towers[1] ?? towers[0];
        if (!srcTower || !dstTower) continue;

        walStart.set(
          srcTower.baseX,
          0.6 + srcTower.currentHeight * srcTower.currentRise * 0.85,
          srcTower.baseZ,
        );
        walEnd.set(
          dstTower.baseX,
          0.6 + dstTower.currentHeight * dstTower.currentRise * 0.85,
          dstTower.baseZ,
        );

        const apexY = walCourierApexY[i];
        const inv = 1.0 - u;
        posA.set(
          inv * inv * walStart.x + u * u * walEnd.x,
          inv * inv * walStart.y + 2 * inv * u * apexY + u * u * walEnd.y,
          inv * inv * walStart.z + u * u * walEnd.z,
        );

        const uNext = Math.min(1.0, u + 0.025);
        const invN = 1.0 - uNext;
        posB.set(
          invN * invN * walStart.x + uNext * uNext * walEnd.x,
          invN * invN * walStart.y + 2 * invN * uNext * apexY + uNext * uNext * walEnd.y,
          invN * invN * walStart.z + uNext * uNext * walEnd.z,
        );

        const sc = 0.58 + Math.sin(u * Math.PI) * 0.68;
        dummy.position.copy(posA);
        dummy.lookAt(posB);
        dummy.scale.set(sc, sc, sc);
        dummy.updateMatrix();
        walCourierInst.setMatrixAt(i, dummy.matrix);

        if (currentPhase === 'balanced_ring') {
          colorA.lerpColors(colorAzure, colorMint, u);
        } else if (currentPhase === 'online_split') {
          colorA.lerpColors(colorIce, colorAzure, u);
        } else if (currentPhase === 'hotspot_skew') {
          colorA.lerpColors(colorGold, colorAzure, u);
        } else {
          colorA.copy(i % 2 === 0 ? colorIce : colorAzure);
        }
        walCourierInst.setColorAt(i, colorA);
      }

      walCourierInst.instanceMatrix.needsUpdate = true;
      if (walCourierInst.instanceColor) {
        walCourierInst.instanceColor.needsUpdate = true;
      }

      // 5. Animate Golden-Emerald Logical Replication Split Stream
      if (curSplitStream > 0.025) {
        splitGroup.visible = true;
        for (let s = 0; s < splitArchMats.length; s++) {
          splitArchMats[s].opacity =
            curSplitStream * (0.86 + 0.08 * Math.sin(elapsedSec * 4.2 + s));
        }
        consoleUplinkMat.opacity =
          curSplitStream * (0.82 + 0.1 * Math.sin(elapsedSec * 5.0));

        for (let b = 0; b < provisionBeacons.length; b++) {
          const pScale = 1.0 + 0.12 * Math.sin(elapsedSec * 4.5 + b * 1.4);
          provisionBeacons[b].scale.set(pScale, pScale, 1);
          provisionBeaconMats[b].opacity = curSplitStream * 0.9;
        }

        for (let i = 0; i < SPLIT_CAPSULE_COUNT; i++) {
          const curveIdx = i % splitCurves.length;
          const curve = splitCurves[curveIdx];
          const t = (elapsedSec * 0.42 + i / SPLIT_CAPSULE_COUNT) % 1.0;
          const tNext = Math.min(1.0, t + 0.02);

          curve.getPoint(t, posA);
          curve.getPoint(tNext, posB);

          const sc = (0.62 + Math.sin(t * Math.PI) * 0.68) * curSplitStream;
          dummy.position.copy(posA);
          dummy.lookAt(posB);
          dummy.scale.set(sc, sc, sc);
          dummy.updateMatrix();
          splitCapsulesInst.setMatrixAt(i, dummy.matrix);

          // Smooth golden departure -> emerald arrival gradient
          colorA.lerpColors(colorGold, colorEmerald, t);
          splitCapsulesInst.setColorAt(i, colorA);
        }
        splitCapsulesInst.instanceMatrix.needsUpdate = true;
        if (splitCapsulesInst.instanceColor) {
          splitCapsulesInst.instanceColor.needsUpdate = true;
        }
      } else {
        splitGroup.visible = false;
      }

      // 6. Animate Hot-Shard Thermal Alert Halo on shard-03
      if (curHotAlert > 0.025) {
        hotAlertGroup.visible = true;
        const hotTower = towers[2];
        const hotH = hotTower ? hotTower.currentHeight * hotTower.currentRise : 4.2;

        const pulse = 1.0 + 0.1 * Math.sin(elapsedSec * 6.2);
        hotOuterRing.position.y = hotH * 0.76;
        hotOuterRing.scale.set(pulse, pulse, 1);
        hotOuterRing.rotation.z = elapsedSec * 1.1;

        hotInnerRing.position.y = hotH * 0.45;
        const invPulse = 1.06 - 0.08 * Math.sin(elapsedSec * 6.2);
        hotInnerRing.scale.set(invPulse, invPulse, 1);
        hotInnerRing.rotation.z = -elapsedSec * 1.45;

        const sweepFrac = (elapsedSec * 0.75) % 1.0;
        hotSweepRing.position.y = 0.4 + sweepFrac * hotH;
        const sweepScale = 0.92 + Math.sin(sweepFrac * Math.PI) * 0.28;
        hotSweepRing.scale.set(sweepScale, sweepScale, 1);

        hotChevronsGroup.position.y = hotH + 0.48 + Math.sin(elapsedSec * 5.2) * 0.12;
        hotChevronsGroup.rotation.y = elapsedSec * 1.25;

        hotOuterMat.opacity = curHotAlert * 0.88;
        hotInnerMat.opacity = curHotAlert * 0.75;
      } else {
        hotAlertGroup.visible = false;
      }

      // 7. Animate Balanced Ring Emerald Equilibrium Seal crowning full Astrolabe
      if (curBalancedSeal > 0.025) {
        balancedSealGroup.visible = true;
        const sealPulse = 1.0 + 0.018 * Math.sin(elapsedSec * 2.8);
        sealOuterRing.scale.set(sealPulse, sealPulse, 1);
        sealOuterRing.rotation.z = elapsedSec * 0.32;
        sealInnerRing.rotation.z = -elapsedSec * 0.44;
        sealNodesGroup.position.y = 3.74 + Math.sin(elapsedSec * 2.6) * 0.08;
        sealNodesGroup.rotation.y = elapsedSec * 0.14;

        sealPrimaryMat.opacity = curBalancedSeal * 0.82;
        sealSecondaryMat.opacity = curBalancedSeal * 0.78;
      } else {
        balancedSealGroup.visible = false;
      }
    },
  };
}
