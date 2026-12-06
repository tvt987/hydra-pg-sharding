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
const SPLIT_CAPSULE_COUNT = 28;

// Command dais sits cleanly in the open 45-deg wedge between shard-04 (+45 deg) and shard-05 (+90 deg)
const DAIS_WORLD_X = 1.86;
const DAIS_WORLD_Y = 0.16;
const DAIS_WORLD_Z = 4.48;
const DAIS_WORLD_ROT_Y = 0.36;

// Precomputed Router Console emitter world position for SQL query shuttle launch
const CONSOLE_LOCAL_X = 0.46;
const CONSOLE_LOCAL_Z = -0.04;
const EMITTER_WORLD_X =
  DAIS_WORLD_X +
  CONSOLE_LOCAL_X * Math.cos(DAIS_WORLD_ROT_Y) +
  CONSOLE_LOCAL_Z * Math.sin(DAIS_WORLD_ROT_Y);
const EMITTER_WORLD_Y = DAIS_WORLD_Y + 0.08 + 1.98;
const EMITTER_WORLD_Z =
  DAIS_WORLD_Z -
  CONSOLE_LOCAL_X * Math.sin(DAIS_WORLD_ROT_Y) +
  CONSOLE_LOCAL_Z * Math.cos(DAIS_WORLD_ROT_Y);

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

interface PrincipalDbaParts {
  readonly group: THREE.Group;
  readonly torsoPivot: THREE.Group;
  readonly headPivot: THREE.Group;
  readonly leftShoulderPivot: THREE.Group;
  readonly leftElbowPivot: THREE.Group;
  readonly rightShoulderPivot: THREE.Group;
  readonly rightElbowPivot: THREE.Group;
  readonly browLeft: THREE.Mesh;
  readonly browRight: THREE.Mesh;
  readonly lapelPinMat: THREE.MeshStandardMaterial;
}

function buildPrincipalDba(reg: DisposableRegistry): PrincipalDbaParts {
  const group = new THREE.Group();

  // Shared sculpted materials (studio directional + hemisphere + emissive PBR only)
  const skinMat = reg.track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#f2c8a4'),
      emissive: new THREE.Color('#7c4a2d'),
      emissiveIntensity: 0.08,
      roughness: 0.48,
      metalness: 0.02,
    }),
  );
  const noseSkinMat = reg.track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#e6b790'),
      emissive: new THREE.Color('#7c4a2d'),
      emissiveIntensity: 0.06,
      roughness: 0.5,
      metalness: 0.02,
    }),
  );
  const cheekMat = reg.track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#e99c89'),
      roughness: 0.56,
      metalness: 0.0,
    }),
  );
  const hairMat = reg.track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#211d1c'),
      roughness: 0.62,
      metalness: 0.06,
    }),
  );
  const shirtMat = reg.track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#faf6ec'),
      roughness: 0.56,
      metalness: 0.02,
    }),
  );
  const vestMat = reg.track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#2c4b73'),
      roughness: 0.54,
      metalness: 0.1,
    }),
  );
  const vestTrimMat = reg.track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#476c99'),
      roughness: 0.44,
      metalness: 0.18,
    }),
  );
  const tieMat = reg.track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#1d4ed8'),
      roughness: 0.36,
      metalness: 0.16,
    }),
  );
  const trouserMat = reg.track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#1e293b'),
      roughness: 0.68,
      metalness: 0.06,
    }),
  );
  const shoeMat = reg.track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#2c1d14'),
      roughness: 0.34,
      metalness: 0.14,
    }),
  );
  const beltMat = reg.track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#4a2f1d'),
      roughness: 0.42,
      metalness: 0.12,
    }),
  );
  const steelMat = reg.track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#cbd5e1'),
      roughness: 0.22,
      metalness: 0.9,
    }),
  );
  const lapelPinMat = reg.track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#e0b35e'),
      emissive: new THREE.Color('#38bdf8'),
      emissiveIntensity: 0.35,
      roughness: 0.26,
      metalness: 0.85,
    }),
  );

  // 1. Shoes planted solidly at y = 0
  const shoeGeo = reg.track(new THREE.BoxGeometry(0.14, 0.1, 0.28));
  const shoeToeGeo = reg.track(new THREE.SphereGeometry(0.072, 12, 10));
  for (const side of [-1, 1] as const) {
    const sx = side * 0.145;
    const shoe = new THREE.Mesh(shoeGeo, shoeMat);
    shoe.position.set(sx, 0.05, 0.04);
    shoe.castShadow = true;
    group.add(shoe);

    const toe = new THREE.Mesh(shoeToeGeo, shoeMat);
    toe.scale.set(0.95, 0.68, 1.15);
    toe.position.set(sx, 0.045, 0.17);
    group.add(toe);
  }

  // 2. Tailored trousers + belt
  const legGeo = reg.track(new THREE.CylinderGeometry(0.105, 0.082, 0.9, 14));
  for (const side of [-1, 1] as const) {
    const leg = new THREE.Mesh(legGeo, trouserMat);
    leg.position.set(side * 0.145, 0.54, 0.0);
    leg.castShadow = true;
    group.add(leg);
  }

  const hipMesh = new THREE.Mesh(
    reg.track(new THREE.CylinderGeometry(0.24, 0.23, 0.22, 16)),
    trouserMat,
  );
  hipMesh.scale.set(1.08, 1.0, 0.72);
  hipMesh.position.set(0, 1.02, 0);
  hipMesh.castShadow = true;
  group.add(hipMesh);

  const beltMesh = new THREE.Mesh(
    reg.track(new THREE.CylinderGeometry(0.248, 0.246, 0.065, 16)),
    beltMat,
  );
  beltMesh.scale.set(1.09, 1.0, 0.74);
  beltMesh.position.set(0, 1.11, 0);
  group.add(beltMesh);

  const buckle = new THREE.Mesh(
    reg.track(new THREE.BoxGeometry(0.075, 0.068, 0.03)),
    lapelPinMat,
  );
  buckle.position.set(0, 1.11, 0.185);
  group.add(buckle);

  // 3. Articulated Upper Torso Pivot (leans forward intently during Hotspot Skew)
  const torsoPivot = new THREE.Group();
  torsoPivot.position.set(0, 1.12, 0);
  group.add(torsoPivot);

  // Ivory dress shirt core
  const shirtCore = new THREE.Mesh(
    reg.track(new THREE.CylinderGeometry(0.255, 0.23, 0.6, 16)),
    shirtMat,
  );
  shirtCore.scale.set(1.08, 1.0, 0.68);
  shirtCore.position.set(0, 0.31, 0);
  shirtCore.castShadow = true;
  torsoPivot.add(shirtCore);

  // Sleek slate-blue architectural vest (back + sculpted open-V front panels)
  const vestBack = new THREE.Mesh(
    reg.track(
      new THREE.CylinderGeometry(
        0.268,
        0.242,
        0.57,
        16,
        1,
        false,
        Math.PI * 0.24,
        Math.PI * 1.52,
      ),
    ),
    vestMat,
  );
  vestBack.scale.set(1.12, 1.0, 0.74);
  vestBack.position.set(0, 0.3, 0);
  vestBack.castShadow = true;
  torsoPivot.add(vestBack);

  // Lower vest button front wrap
  const vestLowerFront = new THREE.Mesh(
    reg.track(new THREE.CylinderGeometry(0.256, 0.244, 0.24, 16)),
    vestMat,
  );
  vestLowerFront.scale.set(1.11, 1.0, 0.74);
  vestLowerFront.position.set(0, 0.13, 0.004);
  torsoPivot.add(vestLowerFront);

  // Sculpted vest shoulder straps framing the ivory shirt collar cleanly
  const strapGeo = reg.track(new THREE.BoxGeometry(0.12, 0.06, 0.34));
  for (const side of [-1, 1] as const) {
    const strap = new THREE.Mesh(strapGeo, vestMat);
    strap.position.set(side * 0.21, 0.59, 0.0);
    strap.rotation.z = side * -0.14;
    torsoPivot.add(strap);
  }

  // Sculpted vest lapels framing ivory dress shirt + cobalt tie
  const lapelGeo = reg.track(new THREE.BoxGeometry(0.125, 0.34, 0.055));
  for (const side of [-1, 1] as const) {
    const lapel = new THREE.Mesh(lapelGeo, vestTrimMat);
    lapel.position.set(side * 0.125, 0.42, 0.168);
    lapel.rotation.z = side * -0.26;
    lapel.rotation.y = side * 0.22;
    torsoPivot.add(lapel);
  }

  // Deep cobalt architectural tie peeking cleanly inside V-neck
  const tieKnot = new THREE.Mesh(
    reg.track(new THREE.BoxGeometry(0.062, 0.062, 0.036)),
    tieMat,
  );
  tieKnot.position.set(0, 0.54, 0.184);
  tieKnot.rotation.z = Math.PI * 0.25;
  torsoPivot.add(tieKnot);

  const tieBlade = new THREE.Mesh(
    reg.track(new THREE.CylinderGeometry(0.026, 0.044, 0.29, 6)),
    tieMat,
  );
  tieBlade.scale.set(1.0, 1.0, 0.35);
  tieBlade.position.set(0, 0.38, 0.184);
  torsoPivot.add(tieBlade);

  // Folded ivory shirt collar
  const collarGeo = reg.track(new THREE.BoxGeometry(0.11, 0.085, 0.03));
  for (const side of [-1, 1] as const) {
    const collar = new THREE.Mesh(collarGeo, shirtMat);
    collar.position.set(side * 0.072, 0.59, 0.155);
    collar.rotation.z = side * -0.34;
    collar.rotation.y = side * 0.38;
    torsoPivot.add(collar);
  }

  // Illuminated brass Hydra PG Architect badge on chest
  const badge = new THREE.Mesh(
    reg.track(new THREE.BoxGeometry(0.085, 0.055, 0.018)),
    lapelPinMat,
  );
  badge.position.set(0.155, 0.41, 0.198);
  badge.rotation.y = 0.24;
  torsoPivot.add(badge);

  // 4. Sculpted Articulated Arms (Left arm on +X reaches over Console; Right arm on -X gestures to Astrolabe)
  const shoulderCapGeo = reg.track(new THREE.SphereGeometry(0.086, 12, 10));
  const upperArmGeo = reg.track(new THREE.CylinderGeometry(0.07, 0.064, 0.3, 12));
  const cuffGeo = reg.track(new THREE.TorusGeometry(0.064, 0.014, 6, 14));
  const forearmGeo = reg.track(new THREE.CylinderGeometry(0.054, 0.046, 0.26, 12));
  const palmGeo = reg.track(new THREE.SphereGeometry(0.056, 12, 10));
  const fingerGeo = reg.track(new THREE.BoxGeometry(0.076, 0.09, 0.028));
  const thumbGeo = reg.track(new THREE.CapsuleGeometry(0.015, 0.035, 4, 8));

  const buildArm = (side: -1 | 1) => {
    const shoulderPivot = new THREE.Group();
    shoulderPivot.position.set(side * 0.33, 0.54, 0.0);
    torsoPivot.add(shoulderPivot);

    const cap = new THREE.Mesh(shoulderCapGeo, shirtMat);
    shoulderPivot.add(cap);

    const upper = new THREE.Mesh(upperArmGeo, shirtMat);
    upper.position.set(0, -0.15, 0);
    upper.castShadow = true;
    shoulderPivot.add(upper);

    const cuff = new THREE.Mesh(cuffGeo, shirtMat);
    cuff.rotation.x = Math.PI * 0.5;
    cuff.position.set(0, -0.29, 0);
    shoulderPivot.add(cuff);

    const elbowPivot = new THREE.Group();
    elbowPivot.position.set(0, -0.3, 0);
    shoulderPivot.add(elbowPivot);

    const forearm = new THREE.Mesh(forearmGeo, skinMat);
    forearm.position.set(0, -0.13, 0);
    forearm.castShadow = true;
    elbowPivot.add(forearm);

    if (side === 1) {
      const watch = new THREE.Mesh(
        reg.track(new THREE.TorusGeometry(0.049, 0.01, 6, 14)),
        steelMat,
      );
      watch.rotation.x = Math.PI * 0.5;
      watch.position.set(0, -0.22, 0);
      elbowPivot.add(watch);
    }

    const palm = new THREE.Mesh(palmGeo, skinMat);
    palm.scale.set(0.95, 1.05, 0.65);
    palm.position.set(0, -0.28, 0.01);
    elbowPivot.add(palm);

    const fingers = new THREE.Mesh(fingerGeo, skinMat);
    fingers.position.set(0, -0.34, 0.02);
    fingers.rotation.x = 0.25;
    elbowPivot.add(fingers);

    const thumb = new THREE.Mesh(thumbGeo, skinMat);
    thumb.position.set(-side * 0.045, -0.29, 0.03);
    thumb.rotation.z = side * 0.55;
    elbowPivot.add(thumb);

    return { shoulderPivot, elbowPivot };
  };

  const leftArm = buildArm(1);
  const rightArm = buildArm(-1);

  // 5. Sculpted Expressive Head (100% Open Bright Smiling Face, 3D Eyes + Catchlights, Thin Steel Glasses, Back-Tilted Hair)
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.64, 0.0);
  torsoPivot.add(headPivot);

  const neck = new THREE.Mesh(
    reg.track(new THREE.CylinderGeometry(0.076, 0.088, 0.16, 14)),
    skinMat,
  );
  neck.position.set(0, 0.05, 0);
  headPivot.add(neck);

  // Head cranium centered at y = 0.26
  const headCenterY = 0.26;
  const cranium = new THREE.Mesh(
    reg.track(new THREE.SphereGeometry(0.225, 24, 20)),
    skinMat,
  );
  cranium.scale.set(0.94, 1.08, 0.96);
  cranium.position.set(0, headCenterY, 0);
  cranium.castShadow = true;
  headPivot.add(cranium);

  // Ears
  const earGeo = reg.track(new THREE.SphereGeometry(0.044, 10, 8));
  for (const side of [-1, 1] as const) {
    const ear = new THREE.Mesh(earGeo, noseSkinMat);
    ear.scale.set(0.42, 1.05, 0.72);
    ear.position.set(side * 0.205, headCenterY - 0.01, -0.015);
    headPivot.add(ear);
  }

  // Soft warm rosy cheek highlights
  const cheekGeo = reg.track(new THREE.SphereGeometry(0.036, 10, 8));
  for (const side of [-1, 1] as const) {
    const cheek = new THREE.Mesh(cheekGeo, cheekMat);
    cheek.scale.set(1.25, 0.72, 0.35);
    cheek.position.set(side * 0.112, headCenterY - 0.045, 0.184);
    headPivot.add(cheek);
  }

  // Distinct 3D Eyes: white sclera + deep iris + dark pupil + bright white catchlight
  const scleraMat = reg.track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#ffffff'),
      emissive: new THREE.Color('#ffffff'),
      emissiveIntensity: 0.22,
      roughness: 0.2,
      metalness: 0.0,
    }),
  );
  const irisMat = reg.track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#1d3557'),
      roughness: 0.22,
      metalness: 0.08,
    }),
  );
  const pupilMat = reg.track(
    new THREE.MeshBasicMaterial({ color: new THREE.Color('#090d16') }),
  );
  const catchlightMat = reg.track(
    new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffffff') }),
  );

  const scleraGeo = reg.track(new THREE.SphereGeometry(0.036, 14, 12));
  const irisGeo = reg.track(new THREE.SphereGeometry(0.022, 12, 10));
  const pupilGeo = reg.track(new THREE.SphereGeometry(0.012, 10, 8));
  const catchGeo = reg.track(new THREE.SphereGeometry(0.0085, 8, 8));

  for (const side of [-1, 1] as const) {
    const ex = side * 0.076;
    const ey = headCenterY + 0.024;

    const sclera = new THREE.Mesh(scleraGeo, scleraMat);
    sclera.position.set(ex, ey, 0.178);
    headPivot.add(sclera);

    const iris = new THREE.Mesh(irisGeo, irisMat);
    iris.position.set(ex, ey, 0.197);
    headPivot.add(iris);

    const pupil = new THREE.Mesh(pupilGeo, pupilMat);
    pupil.position.set(ex, ey, 0.208);
    headPivot.add(pupil);

    const catchlight = new THREE.Mesh(catchGeo, catchlightMat);
    catchlight.position.set(ex + 0.009, ey + 0.009, 0.215);
    headPivot.add(catchlight);
  }

  // Arched 3D Eyebrows (expressive, completely open above glasses)
  const browGeo = reg.track(
    new THREE.TorusGeometry(0.044, 0.0095, 6, 14, Math.PI * 0.64),
  );
  const browLeft = new THREE.Mesh(browGeo, hairMat);
  browLeft.position.set(0.076, headCenterY + 0.078, 0.198);
  browLeft.rotation.z = 0.42;
  headPivot.add(browLeft);

  const browRight = new THREE.Mesh(browGeo, hairMat);
  browRight.position.set(-0.076, headCenterY + 0.078, 0.198);
  browRight.rotation.z = 0.66;
  headPivot.add(browRight);

  // Thin Steel Architectural Glasses (frames sit cleanly at z = +0.238 in front of eyes)
  const frameGeo = reg.track(new THREE.TorusGeometry(0.053, 0.0052, 8, 22));
  const lensMat = reg.track(
    new THREE.MeshBasicMaterial({
      color: new THREE.Color('#e0f2fe'),
      transparent: true,
      opacity: 0.14,
      depthWrite: false,
    }),
  );
  const lensGeo = reg.track(new THREE.CircleGeometry(0.049, 18));
  const templeGeo = reg.track(new THREE.BoxGeometry(0.006, 0.007, 0.24));

  for (const side of [-1, 1] as const) {
    const gx = side * 0.078;
    const gy = headCenterY + 0.024;
    const rim = new THREE.Mesh(frameGeo, steelMat);
    rim.scale.set(1.12, 0.86, 1.0);
    rim.position.set(gx, gy, 0.238);
    headPivot.add(rim);

    const lens = new THREE.Mesh(lensGeo, lensMat);
    lens.scale.set(1.1, 0.84, 1.0);
    lens.position.set(gx, gy, 0.237);
    headPivot.add(lens);

    const temple = new THREE.Mesh(templeGeo, steelMat);
    temple.position.set(side * 0.145, gy + 0.006, 0.115);
    temple.rotation.y = side * -0.22;
    headPivot.add(temple);
  }

  const noseBridge = new THREE.Mesh(
    reg.track(new THREE.BoxGeometry(0.046, 0.007, 0.007)),
    steelMat,
  );
  noseBridge.position.set(0, headCenterY + 0.032, 0.241);
  headPivot.add(noseBridge);

  // Sculpted 3D Nose
  const nose = new THREE.Mesh(
    reg.track(new THREE.CapsuleGeometry(0.017, 0.036, 6, 10)),
    noseSkinMat,
  );
  nose.position.set(0, headCenterY - 0.024, 0.218);
  nose.rotation.x = -0.24;
  headPivot.add(nose);

  // Warm Open Smiling Mouth (curves upward into bright confident smile)
  const smileMat = reg.track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#b65d50'),
      roughness: 0.42,
      metalness: 0.0,
    }),
  );
  const smileArc = new THREE.Mesh(
    reg.track(new THREE.TorusGeometry(0.046, 0.0095, 8, 16, Math.PI * 0.7)),
    smileMat,
  );
  smileArc.position.set(0, headCenterY - 0.056, 0.204);
  smileArc.rotation.z = Math.PI + 0.47;
  headPivot.add(smileArc);

  const teethSmile = new THREE.Mesh(
    reg.track(new THREE.BoxGeometry(0.048, 0.012, 0.012)),
    shirtMat,
  );
  teethSmile.position.set(0, headCenterY - 0.094, 0.205);
  headPivot.add(teethSmile);

  // Back-Tilted Sculpted Hair (thetaLength <= 0.45 * PI, rotation.x = -0.62, z = -0.068 -> NEVER covers face!)
  const hairCrown = new THREE.Mesh(
    reg.track(
      new THREE.SphereGeometry(0.244, 22, 16, 0, Math.PI * 2, 0, Math.PI * 0.44),
    ),
    hairMat,
  );
  hairCrown.scale.set(0.98, 1.05, 1.0);
  hairCrown.rotation.x = -0.62;
  hairCrown.position.set(0, headCenterY + 0.04, -0.068);
  hairCrown.castShadow = true;
  headPivot.add(hairCrown);

  const hairBack = new THREE.Mesh(
    reg.track(
      new THREE.SphereGeometry(0.222, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.48),
    ),
    hairMat,
  );
  hairBack.rotation.x = -1.38;
  hairBack.position.set(0, headCenterY - 0.025, -0.092);
  headPivot.add(hairBack);

  // Swept architectural top hair crest strictly high on crown (well above forehead)
  const hairCrest = new THREE.Mesh(
    reg.track(new THREE.SphereGeometry(0.11, 14, 10)),
    hairMat,
  );
  hairCrest.scale.set(1.45, 0.45, 0.92);
  hairCrest.position.set(-0.02, headCenterY + 0.222, 0.005);
  hairCrest.rotation.x = -0.34;
  hairCrest.rotation.z = 0.14;
  headPivot.add(hairCrest);

  // Neat side tapers strictly behind ears/temples (z = -0.05)
  const sideHairGeo = reg.track(new THREE.BoxGeometry(0.042, 0.13, 0.11));
  for (const side of [-1, 1] as const) {
    const sideHair = new THREE.Mesh(sideHairGeo, hairMat);
    sideHair.position.set(side * 0.2, headCenterY + 0.04, -0.058);
    headPivot.add(sideHair);
  }

  tagHeroTree(group);

  return {
    group,
    torsoPivot,
    headPivot,
    leftShoulderPivot: leftArm.shoulderPivot,
    leftElbowPivot: leftArm.elbowPivot,
    rightShoulderPivot: rightArm.shoulderPivot,
    rightElbowPivot: rightArm.elbowPivot,
    browLeft,
    browRight,
    lapelPinMat,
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
  root.name = 'HydraLivingWorldActors';

  // -------------------------------------------------------------------------
  // 1. Stepped Limestone & Brass Architect Command Dais + DBA + Router Console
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
    reg.track(new THREE.BoxGeometry(2.14, 0.08, 1.32)),
    daisStoneMat,
  );
  daisBase.position.set(0, 0.04, 0);
  daisBase.receiveShadow = true;
  daisBase.castShadow = true;
  daisGroup.add(daisBase);

  const daisTrim = new THREE.Mesh(
    reg.track(new THREE.BoxGeometry(2.2, 0.032, 1.38)),
    daisBrassMat,
  );
  daisTrim.position.set(0, 0.02, 0);
  daisGroup.add(daisTrim);

  const daisFrontLight = new THREE.Mesh(
    reg.track(new THREE.BoxGeometry(1.94, 0.022, 0.03)),
    daisAccentMat,
  );
  daisFrontLight.position.set(0, 0.068, 0.67);
  daisGroup.add(daisFrontLight);

  tagHeroTree(daisGroup);

  // Mount Sculpted Principal Database Architect on left side of dais
  const dba = buildPrincipalDba(reg);
  dba.group.position.set(-0.46, 0.08, 0.1);
  dba.group.rotation.y = 0.18; // Warm 3/4 portrait facing viewer & glancing toward console
  daisGroup.add(dba.group);

  // Mount Illuminated PG Shard Topology & WAL Router Console on right side of dais
  const consoleRig = buildRouterConsole(reg);
  consoleRig.group.position.set(CONSOLE_LOCAL_X, 0.08, CONSOLE_LOCAL_Z);
  consoleRig.group.rotation.y = -0.22; // Angled openly toward both viewer & DBA
  daisGroup.add(consoleRig.group);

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

  let curLean = 0.05;
  let curHeadYaw = 0.08;
  let curHeadPitch = -0.05;
  let curRightArm = 0.24;
  let curLeftArm = 0.14;
  let curBrow = 0.0;
  let curShuttleSpeed = 1.15;
  let curHotBias = 0.0;
  let curHotAlert = 0.0;
  let curSplitStream = 0.0;
  let curBalancedSeal = 0.0;
  let shuttleClock = 0.0;

  const dummy = new THREE.Object3D();
  const posA = new THREE.Vector3();
  const posB = new THREE.Vector3();
  const posStart = new THREE.Vector3(EMITTER_WORLD_X, EMITTER_WORLD_Y, EMITTER_WORLD_Z);
  const colorA = new THREE.Color();
  const colorGold = new THREE.Color('#f59e0b');
  const colorEmerald = new THREE.Color('#059669');
  const colorCyan = new THREE.Color('#0ea5e9');
  const colorSapphire = new THREE.Color('#0284c7');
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
            ? '#fbbf24'
            : '#10b981';
    const boost = currentLighting === 'night' ? 1.35 : 0.95;
    consoleRig.accentStripMat.color.set(accentColor);
    consoleRig.accentStripMat.emissive.set(accentColor);
    consoleRig.accentStripMat.emissiveIntensity = boost;
    consoleRig.holoRingMat.color.set(accentColor);
    consoleRig.emitterBeaconMat.color.set(accentColor);
    daisAccentMat.color.set(accentColor);
    dba.lapelPinMat.emissive.set(accentColor);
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

      // 1. Exponentially damp choreography channels (crisp architectural response)
      curLean = dampValue(curLean, ch.dbaLeanForward, 10.0, safeDt);
      curHeadYaw = dampValue(curHeadYaw, ch.dbaHeadYaw, 10.0, safeDt);
      curHeadPitch = dampValue(curHeadPitch, ch.dbaHeadPitch, 10.0, safeDt);
      curRightArm = dampValue(curRightArm, ch.dbaRightArmRaise, 10.5, safeDt);
      curLeftArm = dampValue(curLeftArm, ch.dbaLeftArmRaise, 10.5, safeDt);
      curBrow = dampValue(curBrow, ch.dbaBrowRaise, 10.0, safeDt);
      curShuttleSpeed = dampValue(curShuttleSpeed, ch.queryShuttleSpeed, 9.0, safeDt);
      curHotBias = dampValue(curHotBias, ch.hotShardBias, 9.5, safeDt);
      curHotAlert = dampValue(curHotAlert, ch.hotAlertIntensity, 10.0, safeDt);
      curSplitStream = dampValue(curSplitStream, ch.splitStreamIntensity, 10.5, safeDt);
      curBalancedSeal = dampValue(curBalancedSeal, ch.balancedSealIntensity, 10.5, safeDt);

      // 2. Animate Principal Database Architect (natural breathing + phase posture + gesturing hands)
      const breathe = Math.sin(elapsedSec * 2.15) * 0.012;
      dba.torsoPivot.position.y = 1.12 + breathe;
      dba.torsoPivot.rotation.x = curLean + Math.sin(elapsedSec * 1.4) * 0.015;
      dba.torsoPivot.rotation.y = Math.sin(elapsedSec * 0.85) * 0.035;

      dba.headPivot.rotation.y = curHeadYaw + Math.sin(elapsedSec * 1.1) * 0.065;
      dba.headPivot.rotation.x = curHeadPitch + Math.sin(elapsedSec * 1.7) * 0.025;
      dba.browLeft.position.y = 0.26 + 0.078 + curBrow;
      dba.browRight.position.y = 0.26 + 0.078 + curBrow;

      // Left arm (+X) rests/taps over the Illuminated WAL Router Console right beside them
      const consoleTap = Math.sin(elapsedSec * 4.2) * 0.06;
      dba.leftShoulderPivot.rotation.x = -0.58 - curLeftArm * 0.55 + consoleTap * 0.4;
      dba.leftShoulderPivot.rotation.z = 0.28 + curLeftArm * 0.16;
      dba.leftElbowPivot.rotation.x = -0.68 + consoleTap;

      // Right arm (-X) directs live traffic & sweeps heroically upward during Online Split
      const conductWave =
        Math.sin(elapsedSec * (currentPhase === 'online_split' ? 3.2 : 1.8)) *
        (currentPhase === 'online_split' ? 0.16 : 0.06);
      dba.rightShoulderPivot.rotation.x = -0.25 - curRightArm * 1.48 + conductWave;
      dba.rightShoulderPivot.rotation.z = -0.14 - curRightArm * 0.52;
      dba.rightElbowPivot.rotation.x = -0.38 - curRightArm * 0.55 + conductWave * 0.5;

      // 3. Animate Router Console Floating Holographic Mini-Ring & Equilibrium Mini-Crown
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

      // 4. Animate 36 Glowing SQL Query Shuttles (Console Emitter -> Active PostgreSQL Shards)
      shuttleClock += safeDt * curShuttleSpeed * 0.42;
      const towerCount = Math.min(activeShardCount, towers.length);

      for (let i = 0; i < SHUTTLE_COUNT; i++) {
        const u = (shuttleClock + shuttleOffsets[i]) % 1.0;

        // Route selection based on phase hot-shard skew & online split rebalancing
        let targetIdx = shuttleBaseTargets[i] % Math.max(1, towerCount);
        if (curHotBias > 0.45 && i % 10 < 8) {
          targetIdx = 2; // celebrity-key storm concentrates on shard-03!
        } else if (curSplitStream > 0.5 && i % 3 === 0 && towers.length >= 8) {
          targetIdx = i % 2 === 0 ? 6 : 7; // live writes route seamlessly to shard-07 / shard-08
        }

        const tower = towers[targetIdx] ?? towers[0];
        if (!tower) continue;

        const targetY = 0.65 + tower.currentHeight * tower.currentRise;
        const arcH = shuttleArcHeights[i];

        // Evaluate quadratic Bezier from Console Emitter -> mid apex -> Target Shard Crown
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

        // Smooth fade-in/out scale envelope at departure and arrival
        const scaleEnv = Math.sin(u * Math.PI);
        const sc = 0.55 + scaleEnv * 0.65;

        dummy.position.copy(posA);
        dummy.lookAt(posB);
        dummy.scale.set(sc, sc, sc);
        dummy.updateMatrix();
        shuttleInst.setMatrixAt(i, dummy.matrix);

        // Phase-driven shuttle glow color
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
