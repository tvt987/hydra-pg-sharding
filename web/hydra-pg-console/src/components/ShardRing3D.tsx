import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import type { ShardLoadSnapshot } from "../engine";
import {
  clampFrameDelta,
  createFpsWindow,
  recordFpsFrame,
  shouldRunRenderLoop,
} from "../utils/studioMotion";

export type CameraPreset = "RING" | "HOT_SHARD" | "TOP";
export type ClusterVisualMode = "BALANCED" | "HOT_SPIKE" | "REBALANCED";

interface ShardRing3DProps {
  shards: ShardLoadSnapshot[];
  hotShardId: string;
  mode: ClusterVisualMode;
  cameraPreset: CameraPreset;
  vnodesPerShard: number;
  dragHint: string;
  paused?: boolean;
  resetSignal?: number;
  pausedLabel?: string;
  reducedLabel?: string;
}

interface TowerVisual {
  shardId: string;
  angle: number;
  x: number;
  z: number;
  baseGroup: THREE.Group;
  liveMesh: THREE.Mesh;
  liveMat: THREE.MeshStandardMaterial;
  bloatMesh: THREE.Mesh;
  bloatMat: THREE.MeshStandardMaterial;
  haloMesh: THREE.Mesh;
  haloMat: THREE.MeshBasicMaterial;
  targetHeight: number;
  targetBloatHeight: number;
  isHot: boolean;
  isSplit: boolean;
}

interface ParticleTrack {
  start: THREE.Vector3;
  control: THREE.Vector3;
  end: THREE.Vector3;
  progress: number;
  speed: number;
}

function createCameraTarget(preset: CameraPreset, hotAngle: number): {
  pos: THREE.Vector3;
  look: THREE.Vector3;
} {
  if (preset === "TOP") {
    return {
      pos: new THREE.Vector3(0.01, 16.5, 0.01),
      look: new THREE.Vector3(0, 0.5, 0),
    };
  }
  if (preset === "HOT_SHARD") {
    const r = 5.4;
    const hx = Math.cos(hotAngle) * r;
    const hz = Math.sin(hotAngle) * r;
    const camR = 10.6;
    const offsetAngle = hotAngle + 0.34;
    return {
      pos: new THREE.Vector3(Math.cos(offsetAngle) * camR, 4.4, Math.sin(offsetAngle) * camR),
      look: new THREE.Vector3(hx * 0.65, 2.2, hz * 0.65),
    };
  }
  return {
    pos: new THREE.Vector3(10.4, 9.2, 11.8),
    look: new THREE.Vector3(0, 1.85, 0),
  };
}

function SvgRingFallback({
  shards,
  mode,
}: {
  shards: ShardLoadSnapshot[];
  mode: ClusterVisualMode;
}) {
  const cx = 240;
  const cy = 175;
  const radius = 112;
  const hotIndex = Math.max(0, shards.findIndex((s) => s.isHotShard));
  const hotAngle = (hotIndex / Math.max(1, shards.length)) * Math.PI * 2 - Math.PI / 2;
  const hx = cx + Math.cos(hotAngle) * radius;
  const hy = cy + Math.sin(hotAngle) * radius;

  return (
    <svg
      viewBox="0 0 480 350"
      className="h-full w-full"
      role="img"
      aria-label="Distributed PostgreSQL Consistent-Hash Shard Ring Schematic"
    >
      <rect width="480" height="350" fill="#F3F1E8" />
      <circle cx={cx} cy={cy} r={radius + 26} fill="none" stroke="#DDD9CB" strokeDasharray="4 4" />
      <circle cx={cx} cy={cy} r={radius} fill="none" stroke="#1D4ED8" strokeWidth="3" opacity="0.8" />
      <circle cx={cx} cy={cy} r={24} fill="#1D4ED8" opacity="0.12" stroke="#1D4ED8" strokeWidth="1.5" />
      <text x={cx} y={cy + 4} textAnchor="middle" fontSize="10" fontFamily="JetBrains Mono" fill="#1D4ED8" fontWeight="700">
        ROUTER
      </text>

      {shards.map((shard, idx) => {
        const a = (idx / shards.length) * Math.PI * 2 - Math.PI / 2;
        const x = cx + Math.cos(a) * radius;
        const y = cy + Math.sin(a) * radius;
        const fill = shard.isHotShard
          ? "#DC2626"
          : shard.isSplitTarget
            ? "#06B6D4"
            : mode === "REBALANCED"
              ? "#059669"
              : "#1D4ED8";
        const rNode = Math.max(15, Math.min(34, 12 + shard.loadSharePct * 0.28));

        return (
          <g key={shard.shardId}>
            <line x1={cx} y1={cy} x2={x} y2={y} stroke="#CBD5E1" strokeWidth="1.2" />
            {mode === "REBALANCED" && idx !== hotIndex && (
              <line x1={hx} y1={hy} x2={x} y2={y} stroke="#06B6D4" strokeWidth="1.6" strokeDasharray="4 3" />
            )}
            <circle cx={x} cy={y} r={rNode} fill={fill} opacity="0.92" stroke="#FFFFFF" strokeWidth="2" />
            <text x={x} y={y - 2} textAnchor="middle" fontSize="9" fontFamily="JetBrains Mono" fill="#FFFFFF" fontWeight="700">
              {shard.shardId.replace("shard-", "S")}
            </text>
            <text x={x} y={y + 9} textAnchor="middle" fontSize="8" fontFamily="JetBrains Mono" fill="#FFFFFF">
              {shard.loadSharePct.toFixed(1)}%
            </text>
          </g>
        );
      })}
    </svg>
  );
}

export default function ShardRing3D({
  shards,
  hotShardId,
  mode,
  cameraPreset,
  vnodesPerShard,
  dragHint,
  paused = false,
  resetSignal = 0,
  pausedLabel = "PAUSED | 0 GPU",
  reducedLabel = "REDUCED | 0 GPU",
}: ShardRing3DProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const fpsPillRef = useRef<HTMLSpanElement | null>(null);
  const [webglFailed, setWebglFailed] = useState(false);

  const propsRef = useRef({ shards, hotShardId, mode, cameraPreset, vnodesPerShard });
  propsRef.current = { shards, hotShardId, mode, cameraPreset, vnodesPerShard };

  const pausedRef = useRef(paused);
  pausedRef.current = paused;

  const labelsRef = useRef({ paused: pausedLabel, reduced: reducedLabel });
  labelsRef.current = { paused: pausedLabel, reduced: reducedLabel };

  const rebuildTowersRef = useRef<(() => void) | null>(null);
  const syncLoopRef = useRef<(() => void) | null>(null);
  const renderOnceRef = useRef<(() => void) | null>(null);
  const cameraTargetRef = useRef(createCameraTarget("RING", Math.PI * 0.66));
  const userOrbitOffsetRef = useRef({ theta: 0, phi: 0, zoom: 1 });

  useEffect(() => {
    const idx = Math.max(
      0,
      shards.findIndex((s) => s.shardId === hotShardId)
    );
    const hotAngle = (idx / Math.max(1, shards.length)) * Math.PI * 2;
    cameraTargetRef.current = createCameraTarget(cameraPreset, hotAngle);
    userOrbitOffsetRef.current = { theta: 0, phi: 0, zoom: 1 };
    renderOnceRef.current?.();
  }, [cameraPreset, hotShardId, shards.length, resetSignal]);

  useEffect(() => {
    rebuildTowersRef.current?.();
    renderOnceRef.current?.();
  }, [shards, hotShardId, mode, vnodesPerShard]);

  useEffect(() => {
    syncLoopRef.current?.();
  }, [paused, pausedLabel, reducedLabel]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: false,
        powerPreference: "high-performance",
      });
    } catch {
      setWebglFailed(true);
      return;
    }

    const width = container.clientWidth || 720;
    const height = container.clientHeight || 420;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.replaceChildren(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#F3F1E8");
    scene.fog = new THREE.Fog("#F3F1E8", 22, 46);

    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 100);
    camera.position.set(10.4, 9.2, 11.8);
    camera.lookAt(0, 1.85, 0);

    // Cleanroom daylight studio lighting
    const hemi = new THREE.HemisphereLight("#FFFFFF", "#D6D3C4", 1.15);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight("#FFFFFF", 1.45);
    keyLight.position.set(11, 18, 12);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 2;
    keyLight.shadow.camera.far = 42;
    keyLight.shadow.camera.left = -11;
    keyLight.shadow.camera.right = 11;
    keyLight.shadow.camera.top = 11;
    keyLight.shadow.camera.bottom = -11;
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight("#93C5FD", 0.55);
    fillLight.position.set(-10, 7, -8);
    scene.add(fillLight);

    // Architectural plinth floor
    const floorGeom = new THREE.CylinderGeometry(9.6, 9.8, 0.18, 64);
    const floorMat = new THREE.MeshStandardMaterial({
      color: "#FFFFFF",
      roughness: 0.72,
      metalness: 0.05,
    });
    const floorMesh = new THREE.Mesh(floorGeom, floorMat);
    floorMesh.position.y = -0.1;
    floorMesh.receiveShadow = true;
    scene.add(floorMesh);

    const gridPolar = new THREE.PolarGridHelper(9.1, 16, 6, 64, 0x1d4ed8, 0xd6d3c4);
    gridPolar.position.y = 0.01;
    scene.add(gridPolar);

    // Consistent-hash primary ring torus
    const ringRadius = 5.4;
    const hashRingGeom = new THREE.TorusGeometry(ringRadius, 0.085, 16, 128);
    const hashRingMat = new THREE.MeshStandardMaterial({
      color: "#1D4ED8",
      emissive: "#1D4ED8",
      emissiveIntensity: 0.22,
      roughness: 0.25,
      metalness: 0.45,
    });
    const hashRingMesh = new THREE.Mesh(hashRingGeom, hashRingMat);
    hashRingMesh.rotation.x = Math.PI / 2;
    hashRingMesh.position.y = 0.14;
    scene.add(hashRingMesh);

    // Outer subtle telemetry ring
    const outerRingGeom = new THREE.TorusGeometry(ringRadius + 1.35, 0.025, 10, 128);
    const outerRingMat = new THREE.MeshBasicMaterial({
      color: "#94A3B8",
      transparent: true,
      opacity: 0.45,
    });
    const outerRingMesh = new THREE.Mesh(outerRingGeom, outerRingMat);
    outerRingMesh.rotation.x = Math.PI / 2;
    outerRingMesh.position.y = 0.05;
    scene.add(outerRingMesh);

    // 128 decorative radial vnode ticks along the consistent-hash ring
    const vnodeTickGeom = new THREE.BoxGeometry(0.05, 0.08, 0.28);
    const vnodeTickMat = new THREE.MeshStandardMaterial({
      color: "#1D4ED8",
      roughness: 0.35,
      metalness: 0.3,
    });
    const vnodeInstanced = new THREE.InstancedMesh(vnodeTickGeom, vnodeTickMat, 128);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < 128; i++) {
      const a = (i / 128) * Math.PI * 2;
      dummy.position.set(Math.cos(a) * ringRadius, 0.18, Math.sin(a) * ringRadius);
      dummy.rotation.set(0, -a + Math.PI / 2, 0);
      dummy.updateMatrix();
      vnodeInstanced.setMatrixAt(i, dummy.matrix);
    }
    vnodeInstanced.instanceMatrix.needsUpdate = true;
    scene.add(vnodeInstanced);

    // Central Hydra Coordinator Core
    const coreGroup = new THREE.Group();
    const corePedestal = new THREE.Mesh(
      new THREE.CylinderGeometry(1.15, 1.35, 0.32, 8),
      new THREE.MeshStandardMaterial({ color: "#1E293B", roughness: 0.4, metalness: 0.5 })
    );
    corePedestal.position.y = 0.16;
    corePedestal.castShadow = true;
    coreGroup.add(corePedestal);

    const corePrismMat = new THREE.MeshStandardMaterial({
      color: "#1D4ED8",
      emissive: "#1D4ED8",
      emissiveIntensity: 0.3,
      roughness: 0.22,
      metalness: 0.35,
    });
    const corePrism = new THREE.Mesh(new THREE.OctahedronGeometry(0.82, 0), corePrismMat);
    corePrism.position.y = 1.45;
    corePrism.castShadow = true;
    coreGroup.add(corePrism);

    const coreOrbitRingMat = new THREE.MeshBasicMaterial({
      color: "#0284C7",
      transparent: true,
      opacity: 0.72,
    });
    const coreOrbitRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.38, 0.032, 12, 64),
      coreOrbitRingMat
    );
    coreOrbitRing.position.y = 1.45;
    coreOrbitRing.rotation.x = Math.PI / 2.6;
    coreGroup.add(coreOrbitRing);
    scene.add(coreGroup);

    // Dynamic groups for shard towers, radial tethers, and logical replication particles
    const towersGroup = new THREE.Group();
    scene.add(towersGroup);

    const tethersGroup = new THREE.Group();
    scene.add(tethersGroup);

    const particleCount = 160;
    const particlePositions = new Float32Array(particleCount * 3);
    const particleGeom = new THREE.BufferGeometry();
    particleGeom.setAttribute("position", new THREE.BufferAttribute(particlePositions, 3));
    const particleMat = new THREE.PointsMaterial({
      color: "#06B6D4",
      size: 0.26,
      transparent: true,
      opacity: 0.95,
      sizeAttenuation: true,
    });
    const particleSystem = new THREE.Points(particleGeom, particleMat);
    particleSystem.visible = false;
    scene.add(particleSystem);

    let towers: TowerVisual[] = [];
    let tracks: ParticleTrack[] = [];

    const clearGroup = (group: THREE.Group) => {
      while (group.children.length > 0) {
        const obj = group.children[0];
        group.remove(obj);
        obj.traverse((child) => {
          if (child instanceof THREE.Mesh || child instanceof THREE.Line) {
            child.geometry.dispose();
            if (Array.isArray(child.material)) {
              child.material.forEach((m) => m.dispose());
            } else {
              child.material.dispose();
            }
          }
        });
      }
    };

    const rebuildTowers = () => {
      clearGroup(towersGroup);
      clearGroup(tethersGroup);
      towers = [];
      tracks = [];

      const { shards: curShards, hotShardId: curHotId, mode: curMode } = propsRef.current;
      const n = Math.max(1, curShards.length);

      let hotX = 0;
      let hotZ = 0;
      let hotFound = false;

      curShards.forEach((shard, idx) => {
        const angle = (idx / n) * Math.PI * 2;
        const x = Math.cos(angle) * ringRadius;
        const z = Math.sin(angle) * ringRadius;
        const isHot = shard.isHotShard || (curMode === "HOT_SPIKE" && shard.shardId === curHotId);
        const isSplit = shard.isSplitTarget;

        if (shard.shardId === curHotId) {
          hotX = x;
          hotZ = z;
          hotFound = true;
        }

        const group = new THREE.Group();
        group.position.set(x, 0, z);

        // Dark slate PostgreSQL vault pedestal
        const plinth = new THREE.Mesh(
          new THREE.CylinderGeometry(0.76, 0.86, 0.28, 24),
          new THREE.MeshStandardMaterial({ color: "#1E293B", roughness: 0.42, metalness: 0.48 })
        );
        plinth.position.y = 0.14;
        plinth.castShadow = true;
        plinth.receiveShadow = true;
        group.add(plinth);

        const baseColor = isHot
          ? "#DC2626"
          : isSplit
            ? "#0284C7"
            : curMode === "REBALANCED"
              ? "#059669"
              : "#1D4ED8";

        // Scale tower height realistically from loadSharePct (0..88% -> 0.65..4.75 units so peak fits comfortably in frame)
        const targetHeight = Math.max(0.65, Math.min(4.75, 0.45 + shard.loadSharePct * 0.05));
        const targetBloatHeight = Math.max(0.14, Math.min(1.1, shard.deadTupleBloatPct * 0.022));

        const liveMat = new THREE.MeshStandardMaterial({
          color: baseColor,
          emissive: baseColor,
          emissiveIntensity: isHot ? 0.42 : 0.16,
          roughness: 0.25,
          metalness: 0.28,
        });
        const liveMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.6, 1, 24), liveMat);
        liveMesh.scale.y = targetHeight;
        liveMesh.position.y = 0.28 + targetHeight / 2;
        liveMesh.castShadow = true;
        group.add(liveMesh);

        // MVCC Dead-Tuple Bloat upper collar
        const bloatColor = isHot ? "#F59E0B" : "#D97706";
        const bloatMat = new THREE.MeshStandardMaterial({
          color: bloatColor,
          emissive: bloatColor,
          emissiveIntensity: isHot ? 0.5 : 0.2,
          roughness: 0.3,
          metalness: 0.15,
          transparent: true,
          opacity: 0.88,
        });
        const bloatMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.61, 0.61, 1, 24), bloatMat);
        bloatMesh.scale.y = targetBloatHeight;
        bloatMesh.position.y = 0.28 + targetHeight + targetBloatHeight / 2 + 0.05;
        bloatMesh.castShadow = true;
        group.add(bloatMesh);

        // Status floor halo ring
        const haloMat = new THREE.MeshBasicMaterial({
          color: isHot ? "#DC2626" : isSplit ? "#06B6D4" : "#059669",
          transparent: true,
          opacity: isHot ? 0.85 : 0.45,
          side: THREE.DoubleSide,
        });
        const haloMesh = new THREE.Mesh(new THREE.RingGeometry(0.92, 1.14, 32), haloMat);
        haloMesh.rotation.x = -Math.PI / 2;
        haloMesh.position.y = 0.04;
        group.add(haloMesh);

        towersGroup.add(group);
        towers.push({
          shardId: shard.shardId,
          angle,
          x,
          z,
          baseGroup: group,
          liveMesh,
          liveMat,
          bloatMesh,
          bloatMat,
          haloMesh,
          haloMat,
          targetHeight,
          targetBloatHeight,
          isHot,
          isSplit,
        });

        // Radial tether line from central router to shard pedestal
        const tetherGeom = new THREE.BufferGeometry().setFromPoints([
          new THREE.Vector3(0, 0.36, 0),
          new THREE.Vector3(x, 0.26, z),
        ]);
        const tetherMat = new THREE.LineBasicMaterial({
          color: isHot ? "#DC2626" : isSplit ? "#06B6D4" : "#94A3B8",
          transparent: true,
          opacity: isHot ? 0.85 : 0.45,
        });
        tethersGroup.add(new THREE.Line(tetherGeom, tetherMat));
      });

      // Logical replication WAL particle arcs during REBALANCED mode
      if (curMode === "REBALANCED" && hotFound && towers.length > 1) {
        const destTowers = towers.filter((t) => t.shardId !== curHotId);
        // Subtle cyan arc guide lines
        destTowers.forEach((dst) => {
          const curve = new THREE.QuadraticBezierCurve3(
            new THREE.Vector3(hotX, 2.2, hotZ),
            new THREE.Vector3((hotX + dst.x) * 0.45, 4.6, (hotZ + dst.z) * 0.45),
            new THREE.Vector3(dst.x, dst.targetHeight + 0.5, dst.z)
          );
          const arcGeom = new THREE.BufferGeometry().setFromPoints(curve.getPoints(28));
          const arcMat = new THREE.LineBasicMaterial({
            color: "#06B6D4",
            transparent: true,
            opacity: dst.isSplit ? 0.72 : 0.36,
          });
          tethersGroup.add(new THREE.Line(arcGeom, arcMat));
        });

        for (let i = 0; i < particleCount; i++) {
          const dst = destTowers[i % destTowers.length];
          const jitter = ((i % 7) - 3) * 0.14;
          tracks.push({
            start: new THREE.Vector3(hotX, 2.0 + (i % 5) * 0.15, hotZ),
            control: new THREE.Vector3(
              (hotX + dst.x) * 0.45 + jitter,
              4.3 + (i % 4) * 0.35,
              (hotZ + dst.z) * 0.45 - jitter
            ),
            end: new THREE.Vector3(dst.x, dst.targetHeight + 0.45, dst.z),
            progress: (i / particleCount) % 1,
            speed: 0.24 + (i % 5) * 0.045,
          });
        }
        particleSystem.visible = true;
      } else {
        particleSystem.visible = false;
      }

      // Update coordinator core color mood
      if (curMode === "HOT_SPIKE") {
        corePrismMat.color.set("#DC2626");
        corePrismMat.emissive.set("#DC2626");
        coreOrbitRingMat.color.set("#D97706");
      } else if (curMode === "REBALANCED") {
        corePrismMat.color.set("#059669");
        corePrismMat.emissive.set("#059669");
        coreOrbitRingMat.color.set("#06B6D4");
      } else {
        corePrismMat.color.set("#1D4ED8");
        corePrismMat.emissive.set("#1D4ED8");
        coreOrbitRingMat.color.set("#0284C7");
      }
    };

    rebuildTowersRef.current = rebuildTowers;
    rebuildTowers();

    // Pointer drag orbit & wheel zoom
    let isDragging = false;
    let lastX = 0;
    let lastY = 0;

    const onPointerDown = (e: PointerEvent) => {
      isDragging = true;
      lastX = e.clientX;
      lastY = e.clientY;
    };
    const onPointerMove = (e: PointerEvent) => {
      if (!isDragging) return;
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;
      userOrbitOffsetRef.current.theta -= dx * 0.007;
      userOrbitOffsetRef.current.phi = Math.max(
        -0.45,
        Math.min(0.55, userOrbitOffsetRef.current.phi + dy * 0.005)
      );
      if (rafId === null) renderFrame(0, false);
    };
    const onPointerUp = () => {
      isDragging = false;
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      userOrbitOffsetRef.current.zoom = Math.max(
        0.65,
        Math.min(1.55, userOrbitOffsetRef.current.zoom + e.deltaY * 0.0008)
      );
      if (rafId === null) renderFrame(0, false);
    };

    renderer.domElement.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    renderer.domElement.addEventListener("wheel", onWheel, { passive: false });

    const resizeObserver = new ResizeObserver(() => {
      if (!container) return;
      const w = container.clientWidth;
      const h = container.clientHeight;
      if (w > 0 && h > 0) {
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
        if (rafId === null) renderFrame(0, false);
      }
    });
    resizeObserver.observe(container);

    // Wave 9: 60Hz/120Hz rAF lifecycle with visibilitychange + IntersectionObserver + reduced-motion
    const reducedMotionQuery =
      typeof window.matchMedia === "function"
        ? window.matchMedia("(prefers-reduced-motion: reduce)")
        : null;
    let prefersReducedMotion = reducedMotionQuery?.matches ?? false;
    let isDocHidden = typeof document !== "undefined" ? document.hidden : false;
    let isInViewport = true;
    let rafId: number | null = null;
    let lastFrameTs: number | null = null;
    let elapsed = 0;
    const fpsWindow = createFpsWindow(performance.now());
    const currentLook = new THREE.Vector3(0, 1.4, 0);
    const scratchRel = new THREE.Vector3();
    const scratchSpherical = new THREE.Spherical();
    const scratchDesiredPos = new THREE.Vector3();

    const setFpsPillState = (text: string, state: "live" | "paused") => {
      const el = fpsPillRef.current;
      if (!el) return;
      el.textContent = text;
      el.dataset.state = state;
    };

    const renderFrame = (dt: number, advanceAnim: boolean) => {
      if (advanceAnim) {
        elapsed += dt;
        corePrism.rotation.y += dt * 0.7;
        coreOrbitRing.rotation.z -= dt * 0.9;
      }

      // Animate towers & hot-shard crimson pulse (exponential damping invariant across 60Hz/120Hz)
      const towerAlpha = advanceAnim ? 1 - Math.exp(-6.0 * dt) : 1;
      for (const t of towers) {
        const curY = t.liveMesh.scale.y;
        const nextY = THREE.MathUtils.lerp(curY, t.targetHeight, towerAlpha);
        t.liveMesh.scale.y = nextY;
        t.liveMesh.position.y = 0.28 + nextY / 2;

        const nextBloat = THREE.MathUtils.lerp(
          t.bloatMesh.scale.y,
          t.targetBloatHeight,
          towerAlpha
        );
        t.bloatMesh.scale.y = nextBloat;
        t.bloatMesh.position.y = 0.28 + nextY + nextBloat / 2 + 0.05;

        if (t.isHot) {
          const pulse = prefersReducedMotion ? 1.08 : 1 + Math.sin(elapsed * 5.2) * 0.16;
          t.haloMesh.scale.set(pulse, pulse, 1);
          t.liveMat.emissiveIntensity = prefersReducedMotion ? 0.42 : 0.35 + Math.sin(elapsed * 4.5) * 0.18;
        } else {
          t.haloMesh.scale.set(1, 1, 1);
        }
      }

      // Animate cyan WAL logical replication particle stream
      if (particleSystem.visible && tracks.length > 0) {
        const attr = particleGeom.getAttribute("position") as THREE.BufferAttribute;
        for (let i = 0; i < tracks.length; i++) {
          const tr = tracks[i];
          if (advanceAnim) {
            tr.progress = (tr.progress + dt * tr.speed) % 1;
          }
          const u = tr.progress;
          const inv = 1 - u;
          const px = inv * inv * tr.start.x + 2 * inv * u * tr.control.x + u * u * tr.end.x;
          const py = inv * inv * tr.start.y + 2 * inv * u * tr.control.y + u * u * tr.end.y;
          const pz = inv * inv * tr.start.z + 2 * inv * u * tr.control.z + u * u * tr.end.z;
          attr.setXYZ(i, px, py, pz);
        }
        attr.needsUpdate = true;
      }

      // Smoothly interpolate camera with user orbit offset (zero per-frame Vector3 allocations)
      const base = cameraTargetRef.current;
      const { theta, phi, zoom } = userOrbitOffsetRef.current;
      scratchRel.copy(base.pos).sub(base.look).multiplyScalar(zoom);
      scratchSpherical.setFromVector3(scratchRel);
      const sway =
        propsRef.current.cameraPreset === "RING" && !isDragging && !prefersReducedMotion
          ? Math.sin(elapsed * 0.18) * 0.08
          : 0;
      scratchSpherical.theta += theta + sway;
      scratchSpherical.phi = Math.max(0.08, Math.min(Math.PI / 2 - 0.08, scratchSpherical.phi + phi));
      scratchDesiredPos.setFromSpherical(scratchSpherical).add(base.look);

      const camAlpha = advanceAnim ? 1 - Math.exp(-5.5 * dt) : 1;
      camera.position.lerp(scratchDesiredPos, camAlpha);
      currentLook.lerp(base.look, camAlpha);
      camera.lookAt(currentLook);

      renderer.render(scene, camera);
    };

    const animate = (now: number) => {
      if (
        !shouldRunRenderLoop({
          hidden: isDocHidden,
          inViewport: isInViewport,
          userPaused: pausedRef.current,
          reducedMotion: prefersReducedMotion,
        })
      ) {
        rafId = null;
        lastFrameTs = null;
        return;
      }
      rafId = window.requestAnimationFrame(animate);
      const dt = lastFrameTs === null ? 0 : Math.min(clampFrameDelta(now, lastFrameTs, 0.05), 0.05);
      lastFrameTs = now;

      renderFrame(dt, true);

      const fpsText = recordFpsFrame(fpsWindow, now, 500);
      if (fpsText) {
        setFpsPillState(fpsText, "live");
      }
    };

    const syncLoop = () => {
      const active = shouldRunRenderLoop({
        hidden: isDocHidden,
        inViewport: isInViewport,
        userPaused: pausedRef.current,
        reducedMotion: prefersReducedMotion,
      });
      if (active) {
        if (rafId === null) {
          lastFrameTs = null;
          fpsWindow.frames = 0;
          fpsWindow.windowStartMs = performance.now();
          setFpsPillState(`${fpsWindow.lastFps} FPS | ${fpsWindow.lastFrameMs.toFixed(1)} ms`, "live");
          rafId = window.requestAnimationFrame(animate);
        }
      } else {
        if (rafId !== null) {
          window.cancelAnimationFrame(rafId);
          rafId = null;
        }
        lastFrameTs = null;
        setFpsPillState(prefersReducedMotion ? labelsRef.current.reduced : labelsRef.current.paused, "paused");
        if (!isDocHidden && isInViewport) {
          renderFrame(0, false);
        }
      }
    };

    syncLoopRef.current = syncLoop;
    renderOnceRef.current = () => {
      if (rafId === null && !isDocHidden && isInViewport) {
        renderFrame(0, false);
      }
    };

    const onVisibilityChange = () => {
      isDocHidden = document.hidden;
      syncLoop();
    };
    document.addEventListener("visibilitychange", onVisibilityChange);

    let intersectionObserver: IntersectionObserver | null = null;
    if (typeof IntersectionObserver !== "undefined") {
      intersectionObserver = new IntersectionObserver(
        (entries) => {
          const entry = entries[entries.length - 1];
          if (!entry) return;
          isInViewport = entry.isIntersecting;
          syncLoop();
        },
        { threshold: 0.05 }
      );
      intersectionObserver.observe(container);
    }

    const onReducedMotionChange = (ev: MediaQueryListEvent) => {
      prefersReducedMotion = ev.matches;
      syncLoop();
    };
    reducedMotionQuery?.addEventListener("change", onReducedMotionChange);

    renderFrame(0, false);
    syncLoop();

    return () => {
      syncLoopRef.current = null;
      renderOnceRef.current = null;
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      intersectionObserver?.disconnect();
      reducedMotionQuery?.removeEventListener("change", onReducedMotionChange);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      renderer.domElement.removeEventListener("wheel", onWheel);
      clearGroup(towersGroup);
      clearGroup(tethersGroup);
      clearGroup(coreGroup);
      gridPolar.geometry.dispose();
      if (Array.isArray(gridPolar.material)) {
        gridPolar.material.forEach((m) => m.dispose());
      } else {
        gridPolar.material.dispose();
      }
      floorGeom.dispose();
      floorMat.dispose();
      hashRingGeom.dispose();
      hashRingMat.dispose();
      outerRingGeom.dispose();
      outerRingMat.dispose();
      vnodeTickGeom.dispose();
      vnodeTickMat.dispose();
      particleGeom.dispose();
      particleMat.dispose();
      renderer.dispose();
      container.replaceChildren();
    };
  }, []);

  if (webglFailed) {
    return (
      <div className="relative h-[380px] w-full overflow-hidden rounded-xl border border-[#E5E2D7] bg-[#F3F1E8] sm:h-[430px]">
        <SvgRingFallback shards={shards} mode={mode} />
      </div>
    );
  }

  return (
    <div className="relative h-[380px] w-full overflow-hidden rounded-xl border border-[#E5E2D7] bg-[#F3F1E8] sm:h-[430px]">
      <div
        ref={mountRef}
        className="h-full w-full cursor-grab active:cursor-grabbing"
        aria-label="Interactive 3D Distributed PostgreSQL Shard Ring"
      />
      <span
        ref={fpsPillRef}
        className="stage-fps-pill pointer-events-none absolute right-3 top-3 rounded-full border border-[#BFDBFE] bg-white/90 px-2.5 py-1 font-mono-tech text-[11px] font-bold text-[#1D4ED8] backdrop-blur-sm"
        data-testid="stage-fps-pill"
        data-state="live"
        aria-live="off"
      >
        60 FPS | 16.7 ms
      </span>
      <div className="pointer-events-none absolute bottom-3 left-3 flex flex-wrap items-center gap-2 rounded-lg border border-[#E5E2D7]/90 bg-white/90 px-3 py-1.5 text-[11px] font-mono-tech text-[#4B5563] backdrop-blur-sm">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-[#1D4ED8]" />
          Live Heap
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-[#D97706]" />
          MVCC Bloat
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-[#DC2626]" />
          Hot Shard
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-[#06B6D4]" />
          WAL Rep Stream
        </span>
      </div>
      <div className="pointer-events-none absolute bottom-3 right-3 hidden rounded-lg border border-[#E5E2D7]/90 bg-white/90 px-2.5 py-1 text-[11px] font-mono-tech text-[#6B7280] backdrop-blur-sm sm:block">
        {dragHint}
      </div>
    </div>
  );
}
