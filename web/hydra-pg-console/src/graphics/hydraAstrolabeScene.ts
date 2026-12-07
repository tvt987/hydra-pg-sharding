import * as THREE from 'three';
import type { RingVnode, ShardActivityPhaseId, ShardLoadSnapshot } from '../engine';
import {
  createMutableCameraPose,
  HydraGuidedTourController,
  type HydraTourCancelReason,
  type HydraTourSnapshot,
  type HydraTourStopSpec,
} from '../engines/hydraGuidedTour';
import {
  createLivingShardActors,
  type LivingShardActorsRig,
} from './livingShardActors';
import {
  AtelierSoftboxPMREM,
  ClinicalDaylightPMREM,
  ObsidianLabPMREM,
  type StudioPmremRig,
} from './proceduralPmrem';
import {
  createArchitecturalConcretePbr,
  createBrushedMetalPbr,
  createCopperPcbPbr,
  createItalianTravertinePbr,
} from './proceduralPbrFoundry';
import {
  createSectionCutawayMaterial,
  createVolumetricFieldMaterial,
  updateSectionCutawayUniforms,
  updateVolumetricFieldUniforms,
} from './glslShaderLibrary';
import {
  createAstrolabeHorizonDomeMaterial,
  createMvccBloatStrataMaterial,
  createPacketStreamBusMaterial,
} from './hydraShaders';
import {
  dampValue,
  dampVector3,
  StudioStageRuntime,
  type RenderTier,
  type StageScratchPool,
} from './studioStageRuntime';
import { projectWorldToViewport } from './spatialToolsOverlay';

export type HydraLightingPreset = 'daylight' | 'atelier' | 'night';
export type HydraCameraPreset = 'HERO' | 'MVCC_MACRO' | 'TOP_WAL' | 'KEY_PROBE';
export type HydraClusterMode = 'BALANCED' | 'HOT_SPIKE' | 'REBALANCED' | 'FAILOVER' | 'TWO_PC';

export interface HydraSceneState {
  readonly shards: readonly ShardLoadSnapshot[];
  readonly vnodes: readonly RingVnode[];
  readonly hotShardId: string;
  readonly selectedShardId: string;
  readonly failedShardId: string | null;
  readonly mode: HydraClusterMode;
  readonly lighting: HydraLightingPreset;
  readonly cameraPreset: HydraCameraPreset;
  readonly cutawayEnabled: boolean;
  readonly vacuumActive: boolean;
  readonly probeAngleDeg: number;
  readonly probeTargetShardId: string;
  readonly walLagMs: number;
  readonly twoPcContentionPct: number;
  readonly paused: boolean;
  readonly activityPhase?: ShardActivityPhaseId;
}

export interface ShardCalloutPayload {
  readonly visible: boolean;
  readonly x: number;
  readonly y: number;
  readonly shardId: string;
  readonly title: string;
  readonly subtitle: string;
  readonly statusTone: 'healthy' | 'hot' | 'split' | 'failed';
}

export interface HydraStageCallbacks {
  readonly onHudTelemetry?: (fps: number, cpuMs: number, tier: RenderTier) => void;
  readonly onCalloutUpdate?: (payload: ShardCalloutPayload) => void;
  readonly onSelectShard?: (shardId: string) => void;
  readonly onTourStateChange?: (snapshot: HydraTourSnapshot) => void;
  readonly onTourStopChanged?: (stop: HydraTourStopSpec) => void;
}

const MAX_TOWERS = 8;
const MAX_VNODES_INST = 1024;
const RING_RADIUS = 6.35;
const NVME_BLADES_PER_TOWER = 10;

const SHARD_PALETTE = [
  '#1d4ed8', // shard-01 cobalt
  '#0284c7', // shard-02 cerulean
  '#b45309', // shard-03 burnished copper-amber
  '#0f766e', // shard-04 deep teal
  '#4338ca', // shard-05 indigo
  '#0369a1', // shard-06 ocean steel
  '#059669', // shard-07 split emerald
  '#0d9488', // shard-08 split jade
];

function shardAngleRad(index: number): number {
  return (index / MAX_TOWERS) * Math.PI * 2 - Math.PI * 0.5;
}

function buildTowerFlangeGeometry(): THREE.LatheGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(1.06, 0.0),
    new THREE.Vector2(1.06, 0.14),
    new THREE.Vector2(0.96, 0.22),
    new THREE.Vector2(0.92, 0.38),
    new THREE.Vector2(0.84, 0.44),
    new THREE.Vector2(0.76, 0.44),
    new THREE.Vector2(0.72, 0.36),
    new THREE.Vector2(0.0, 0.36),
  ];
  return new THREE.LatheGeometry(pts, 20);
}

function buildTowerCrownGeometry(): THREE.LatheGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.78, 0.0),
    new THREE.Vector2(0.92, 0.10),
    new THREE.Vector2(0.88, 0.24),
    new THREE.Vector2(0.64, 0.32),
    new THREE.Vector2(0.42, 0.36),
    new THREE.Vector2(0.0, 0.36),
  ];
  return new THREE.LatheGeometry(pts, 20);
}

interface TowerRig {
  readonly index: number;
  readonly shardId: string;
  readonly angleRad: number;
  readonly baseX: number;
  readonly baseZ: number;
  readonly group: THREE.Group;
  readonly glassMesh: THREE.Mesh;
  readonly glassMat: THREE.ShaderMaterial;
  readonly shroudMesh: THREE.Mesh;
  readonly shroudMat: THREE.ShaderMaterial;
  readonly walTube: THREE.Mesh;
  readonly walMat: THREE.ShaderMaterial;
  currentHeight: number;
  targetHeight: number;
  currentRise: number;
  targetRise: number;
}

export class HydraAstrolabeController {
  public readonly runtime: StudioStageRuntime;
  public readonly scene: THREE.Scene;
  public readonly camera: THREE.PerspectiveCamera;

  private readonly callbacks: HydraStageCallbacks;
  private readonly pmremDaylight: StudioPmremRig;
  private readonly pmremAtelier: StudioPmremRig;
  private readonly pmremNight: StudioPmremRig;
  private readonly domeMat: THREE.ShaderMaterial;
  private readonly keyLight: THREE.DirectionalLight;
  private readonly rimLight: THREE.DirectionalLight;
  private readonly hemiLight: THREE.HemisphereLight;

  private readonly vnodeInstMesh: THREE.InstancedMesh;
  private readonly baseFlangeInst: THREE.InstancedMesh;
  private readonly capCrownInst: THREE.InstancedMesh;
  private readonly statusHaloInst: THREE.InstancedMesh;
  private readonly nvmeBladesInst: THREE.InstancedMesh;
  private readonly verticalStrutsInst: THREE.InstancedMesh;

  private readonly towers: TowerRig[] = [];
  private readonly towerById = new Map<string, TowerRig>();
  private readonly shardMap = new Map<string, ShardLoadSnapshot>();
  private readonly hitTargets: THREE.Object3D[] = [];
  private readonly centralChamberMat: THREE.ShaderMaterial;
  private readonly centralShroudMat: THREE.ShaderMaterial;
  private readonly raftRingMesh: THREE.Mesh;
  private readonly raftFieldMat: THREE.ShaderMaterial;
  private readonly splitBeamMeshes: THREE.Mesh[] = [];
  private readonly splitBeamMats: THREE.ShaderMaterial[] = [];
  private readonly probeArmGroup: THREE.Group;
  private readonly probeReticleMesh: THREE.Mesh;
  private readonly livingActors: LivingShardActorsRig;
  private readonly tour = new HydraGuidedTourController();
  private readonly tourPoseOut = createMutableCameraPose();
  private readonly tourPoseStart = createMutableCameraPose();
  private lastTourWallMs = 0;

  private readonly heroCenter = new THREE.Vector3(0, 1.4, 0);
  private readonly camTargetCurrent = new THREE.Vector3(0, 1.35, 0);
  private readonly camTargetDesired = new THREE.Vector3(0, 1.35, 0);

  private orbitYaw = 0.0;
  private orbitPitch = 0.46;
  private orbitRadius = 17.0;
  private targetOrbitYaw = 0.0;
  private targetOrbitPitch = 0.46;
  private targetOrbitRadius = 17.0;
  private isDragging = false;
  private dragStartX = 0;
  private dragStartY = 0;
  private dragMovedPx = 0;

  private hoveredShardId: string | null = null;
  private activeLightingApplied: HydraLightingPreset | null = null;
  private lastVnodeSignature = '';
  private lastCalloutSig = '';
  private cutawayProgress = 0.0;
  private vacuumWaveLevel = 0.0;
  private currentState: HydraSceneState;
  private viewportW = 1040;
  private viewportH = 720;

  private readonly dummyObj = new THREE.Object3D();
  private readonly tmpColor = new THREE.Color();
  private readonly projScratch = new THREE.Vector3();
  private readonly calloutWorldPos: [number, number, number] = [0, 0, 0];

  public constructor(
    container: HTMLElement,
    initialState: HydraSceneState,
    callbacks: HydraStageCallbacks = {},
  ) {
    this.currentState = initialState;
    this.callbacks = callbacks;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#ebe5d8');

    const rect = container.getBoundingClientRect();
    this.viewportW = Math.max(1, Math.floor(rect.width || 1040));
    this.viewportH = Math.max(1, Math.floor(rect.height || 720));

    this.camera = new THREE.PerspectiveCamera(40, this.viewportW / this.viewportH, 0.25, 140);
    this.camera.position.set(0, 8.6, 15.2);
    this.camera.lookAt(0, 1.35, 0);

    this.runtime = new StudioStageRuntime({
      container,
      scene: this.scene,
      camera: this.camera,
      hasRaycast: true,
      swiftshaderMinFrameIntervalMs: 145,
      swiftshaderMaxDpr: 1.0,
      warmupFramesToSkip: 3,
      heroSightline: {
        getCenter: () => this.heroCenter,
        radius: 6.2,
      },
      onResize: (w, h) => {
        this.viewportW = w;
        this.viewportH = h;
      },
      onHudTelemetry: callbacks.onHudTelemetry,
    });

    const isSw = this.runtime.renderTier === 'balanced-swiftshader';
    const texSize: 256 | 512 = isSw ? 256 : 512;
    const reg = this.runtime.registry;

    // 1. Pre-baked Studio PMREM Rigs (3 atmospheres — dirty-checked!)
    this.pmremDaylight = reg.track(new ClinicalDaylightPMREM(this.runtime.renderer));
    this.pmremAtelier = reg.track(new AtelierSoftboxPMREM(this.runtime.renderer));
    this.pmremNight = reg.track(new ObsidianLabPMREM(this.runtime.renderer));

    // 2. Lights (ZERO PointLights — 1 Directional shadow caster + 1 rim + 1 Hemisphere)
    this.hemiLight = new THREE.HemisphereLight('#f2f7fd', '#cfc6b5', 0.95);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight('#fffaf0', 2.05);
    this.keyLight.position.set(11, 18, 12);
    this.keyLight.castShadow = true;
    const shadowSize = isSw ? 512 : Math.min(1024, this.runtime.tierProfile.shadowMapSize);
    this.keyLight.shadow.mapSize.set(shadowSize, shadowSize);
    this.keyLight.shadow.camera.near = 2;
    this.keyLight.shadow.camera.far = 48;
    this.keyLight.shadow.camera.left = -12;
    this.keyLight.shadow.camera.right = 12;
    this.keyLight.shadow.camera.top = 12;
    this.keyLight.shadow.camera.bottom = -12;
    this.keyLight.shadow.bias = -0.0005;
    this.scene.add(this.keyLight);

    this.rimLight = new THREE.DirectionalLight('#b9d7ff', 0.72);
    this.rimLight.position.set(-14, 9, -11);
    this.scene.add(this.rimLight);

    // 3. Architectural Cyclorama Dome (AstrolabeHorizonDomeGLSL)
    this.domeMat = reg.track(createAstrolabeHorizonDomeMaterial());
    const domeMesh = new THREE.Mesh(reg.track(new THREE.SphereGeometry(52, 28, 16)), this.domeMat);
    domeMesh.userData.tvtIgnoreSightline = true;
    this.scene.add(domeMesh);

    // 4. Procedural PBR Stacks (>= 22 unique textures! Normal scale <= 0.25 per Rule 2)
    const limestonePbr = createItalianTravertinePbr({
      size: texSize,
      repeatX: 2.6,
      repeatY: 2.6,
      normalStrength: 0.45,
      registry: reg,
    });
    const concretePbr = createArchitecturalConcretePbr({
      size: texSize,
      repeatX: 3.4,
      repeatY: 3.4,
      normalStrength: 0.4,
      registry: reg,
    });
    const steelPbr = createBrushedMetalPbr({
      preset: 'brushed-titanium',
      size: texSize,
      repeatX: 2.0,
      repeatY: 2.0,
      normalStrength: 0.45,
      registry: reg,
    });
    const brassPbr = createBrushedMetalPbr({
      preset: 'champagne-gold',
      size: texSize,
      repeatX: 5.0,
      repeatY: 1.0,
      normalStrength: 0.42,
      registry: reg,
    });
    const bronzePbr = createBrushedMetalPbr({
      preset: 'fluted-bronze',
      size: texSize,
      repeatX: 2.2,
      repeatY: 1.4,
      normalStrength: 0.45,
      registry: reg,
    });
    const copperPcbPbr = createCopperPcbPbr({
      size: texSize,
      repeatX: 2.4,
      repeatY: 2.4,
      normalStrength: 0.42,
      registry: reg,
    });

    const limestoneMat = reg.track(
      new THREE.MeshStandardMaterial({
        map: limestonePbr.map,
        normalMap: limestonePbr.normalMap,
        normalScale: new THREE.Vector2(0.22, 0.22),
        roughnessMap: limestonePbr.roughnessMap,
        roughness: 0.72,
        metalness: 0.04,
      }),
    );
    const floorMat = reg.track(
      new THREE.MeshStandardMaterial({
        map: concretePbr.map,
        normalMap: concretePbr.normalMap,
        normalScale: new THREE.Vector2(0.18, 0.18),
        roughnessMap: concretePbr.roughnessMap,
        roughness: 0.84,
        metalness: 0.05,
        color: new THREE.Color('#eae4d8'),
      }),
    );
    const steelMat = reg.track(
      new THREE.MeshStandardMaterial({
        map: steelPbr.map,
        normalMap: steelPbr.normalMap,
        normalScale: new THREE.Vector2(0.22, 0.22),
        roughnessMap: steelPbr.roughnessMap,
        metalnessMap: steelPbr.metalnessMap,
        roughness: 0.34,
        metalness: 0.84,
      }),
    );
    const brassMat = reg.track(
      new THREE.MeshStandardMaterial({
        map: brassPbr.map,
        normalMap: brassPbr.normalMap,
        normalScale: new THREE.Vector2(0.2, 0.2),
        roughnessMap: brassPbr.roughnessMap,
        metalnessMap: brassPbr.metalnessMap,
        roughness: 0.28,
        metalness: 0.9,
      }),
    );
    const bronzeMat = reg.track(
      new THREE.MeshStandardMaterial({
        map: bronzePbr.map,
        normalMap: bronzePbr.normalMap,
        normalScale: new THREE.Vector2(0.24, 0.24),
        roughnessMap: bronzePbr.roughnessMap,
        metalnessMap: bronzePbr.metalnessMap,
        roughness: 0.38,
        metalness: 0.82,
      }),
    );
    const copperDeckMat = reg.track(
      new THREE.MeshStandardMaterial({
        map: copperPcbPbr.map,
        normalMap: copperPcbPbr.normalMap,
        normalScale: new THREE.Vector2(0.22, 0.22),
        roughnessMap: copperPcbPbr.roughnessMap,
        metalnessMap: copperPcbPbr.metalnessMap,
        roughness: 0.42,
        metalness: 0.72,
      }),
    );

    // 5. Stepped Honed-Limestone & Stainless Engineering Plinth
    const floorDisc = new THREE.Mesh(reg.track(new THREE.CylinderGeometry(28, 28, 0.3, 48)), floorMat);
    floorDisc.position.y = -0.6;
    floorDisc.receiveShadow = true;
    floorDisc.userData.tvtIgnoreSightline = true;
    this.scene.add(floorDisc);

    const heroRoot = new THREE.Group();
    heroRoot.userData.tvtHero = true;
    this.scene.add(heroRoot);

    const lowerPlinth = new THREE.Mesh(
      reg.track(new THREE.CylinderGeometry(9.0, 9.45, 0.44, 48)),
      limestoneMat,
    );
    lowerPlinth.position.y = -0.22;
    lowerPlinth.receiveShadow = true;
    heroRoot.add(lowerPlinth);

    const upperDeck = new THREE.Mesh(
      reg.track(new THREE.CylinderGeometry(8.15, 8.35, 0.16, 48)),
      steelMat,
    );
    upperDeck.position.y = 0.08;
    upperDeck.receiveShadow = true;
    heroRoot.add(upperDeck);

    const outerBrassRim = new THREE.Mesh(
      reg.track(new THREE.TorusGeometry(8.32, 0.11, 12, 64)),
      brassMat,
    );
    outerBrassRim.rotation.x = Math.PI * 0.5;
    outerBrassRim.position.y = 0.16;
    heroRoot.add(outerBrassRim);

    const innerDatumRing = new THREE.Mesh(
      reg.track(new THREE.TorusGeometry(3.85, 0.075, 10, 48)),
      bronzeMat,
    );
    innerDatumRing.rotation.x = Math.PI * 0.5;
    innerDatumRing.position.y = 0.18;
    heroRoot.add(innerDatumRing);

    // 6. Machined 360-deg Consistent-Hash Astrolabe Ring Tracks
    const outerHashTrack = new THREE.Mesh(
      reg.track(new THREE.TorusGeometry(RING_RADIUS + 0.38, 0.17, 14, 72)),
      brassMat,
    );
    outerHashTrack.rotation.x = Math.PI * 0.5;
    outerHashTrack.position.y = 0.34;
    outerHashTrack.castShadow = true;
    outerHashTrack.receiveShadow = true;
    heroRoot.add(outerHashTrack);

    const cobaltTrackMat = reg.track(
      new THREE.MeshStandardMaterial({
        color: new THREE.Color('#1e40af'),
        roughness: 0.28,
        metalness: 0.78,
        emissive: new THREE.Color('#1d4ed8'),
        emissiveIntensity: 0.24,
      }),
    );
    const innerHashTrack = new THREE.Mesh(
      reg.track(new THREE.TorusGeometry(RING_RADIUS - 0.42, 0.11, 12, 64)),
      cobaltTrackMat,
    );
    innerHashTrack.rotation.x = Math.PI * 0.5;
    innerHashTrack.position.y = 0.32;
    heroRoot.add(innerHashTrack);

    // 7. 1 Single InstancedMesh for ALL 1,024 (128 x 8) Virtual-Node Tick Prisms (<= 8 tris/tick -> 8,192 tris, 1 drawCall!)
    const vnodeGeo = reg.track(new THREE.CylinderGeometry(0.024, 0.044, 0.22, 3, 1));
    const vnodeMat = reg.track(
      new THREE.MeshStandardMaterial({
        color: new THREE.Color('#ffffff'),
        roughness: 0.3,
        metalness: 0.65,
      }),
    );
    this.vnodeInstMesh = new THREE.InstancedMesh(vnodeGeo, vnodeMat, MAX_VNODES_INST);
    this.vnodeInstMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    heroRoot.add(this.vnodeInstMesh);

    // 4 Quadrant Vernier Caliper Brackets (0x00, 0x40, 0x80, 0xC0) in 1 InstancedMesh
    const vernierGeo = reg.track(new THREE.BoxGeometry(0.46, 0.34, 1.05));
    const vernierInst = new THREE.InstancedMesh(vernierGeo, bronzeMat, 4);
    for (let q = 0; q < 4; q++) {
      const ang = (q * Math.PI) / 2;
      this.dummyObj.position.set(Math.cos(ang) * RING_RADIUS, 0.34, Math.sin(ang) * RING_RADIUS);
      this.dummyObj.rotation.set(0, -ang + Math.PI * 0.5, 0);
      this.dummyObj.scale.set(1, 1, 1);
      this.dummyObj.updateMatrix();
      vernierInst.setMatrixAt(q, this.dummyObj.matrix);
    }
    vernierInst.instanceMatrix.needsUpdate = true;
    heroRoot.add(vernierInst);

    // 8. Central PostgreSQL Coordinator & Cutaway B-Tree / MVCC Vacuum Chamber Hub (low profile, zero occlusion)
    const hubPedestal = new THREE.Mesh(
      reg.track(new THREE.CylinderGeometry(1.85, 2.18, 0.42, 32)),
      bronzeMat,
    );
    hubPedestal.position.y = 0.36;
    hubPedestal.castShadow = true;
    hubPedestal.receiveShadow = true;
    heroRoot.add(hubPedestal);

    const pcbDeck = new THREE.Mesh(
      reg.track(new THREE.CylinderGeometry(1.56, 1.62, 0.14, 32)),
      copperDeckMat,
    );
    pcbDeck.position.y = 0.64;
    heroRoot.add(pcbDeck);

    // Central Cutaway B-Tree & MVCC Chamber Core
    this.centralChamberMat = reg.track(
      createMvccBloatStrataMaterial({
        bloatRatio: 0.12,
        loadLevel: 0.62,
        liveColorHex: '#0284c7',
        bloatColorHex: '#d97706',
        dangerColorHex: '#dc2626',
        vacuumColorHex: '#10b981',
      }),
    );
    const centralGlass = new THREE.Mesh(
      reg.track(new THREE.CylinderGeometry(1.06, 1.12, 1.48, 28, 1, false)),
      this.centralChamberMat,
    );
    centralGlass.position.y = 1.45;
    heroRoot.add(centralGlass);

    this.centralShroudMat = reg.track(
      createSectionCutawayMaterial({
        baseColorHex: '#cfd6df',
        pocheColorHex: '#2c3442',
        rimColorHex: '#d4954a',
        rimWidth: 0.14,
        cutHeight: 6.5,
        cutEnabled: false,
      }),
    );
    const centralShroud = new THREE.Mesh(
      reg.track(new THREE.CylinderGeometry(1.24, 1.28, 1.38, 24, 1, true, Math.PI * 0.2, Math.PI * 1.32)),
      this.centralShroudMat,
    );
    centralShroud.position.y = 1.42;
    centralShroud.castShadow = true;
    heroRoot.add(centralShroud);

    // Internal sculpted B-Tree hierarchy prism cluster (15 nodes in 1 InstancedMesh)
    const btreeNodeGeo = reg.track(new THREE.BoxGeometry(0.24, 0.12, 0.24));
    const btreeMat = reg.track(
      new THREE.MeshStandardMaterial({
        color: new THREE.Color('#38bdf8'),
        emissive: new THREE.Color('#0284c7'),
        emissiveIntensity: 0.55,
        roughness: 0.22,
        metalness: 0.72,
      }),
    );
    const btreeInst = new THREE.InstancedMesh(btreeNodeGeo, btreeMat, 15);
    const btreeLayout: [number, number, number][] = [
      // Root page
      [0, 1.92, 0],
      // 4 internal branch pages
      [0.42, 1.48, 0],
      [-0.42, 1.48, 0],
      [0, 1.48, 0.42],
      [0, 1.48, -0.42],
      // 10 leaf index pages
      ...Array.from({ length: 10 }, (_, k): [number, number, number] => {
        const a = (k / 10) * Math.PI * 2;
        return [Math.cos(a) * 0.72, 1.04, Math.sin(a) * 0.72];
      }),
    ];
    for (let i = 0; i < btreeLayout.length; i++) {
      const [bx, by, bz] = btreeLayout[i];
      this.dummyObj.position.set(bx, by, bz);
      this.dummyObj.rotation.set(0, i * 0.4, 0);
      this.dummyObj.scale.set(i === 0 ? 1.35 : i < 5 ? 1.0 : 0.78, 1, i === 0 ? 1.35 : i < 5 ? 1.0 : 0.78);
      this.dummyObj.updateMatrix();
      btreeInst.setMatrixAt(i, this.dummyObj.matrix);
    }
    btreeInst.instanceMatrix.needsUpdate = true;
    heroRoot.add(btreeInst);

    const centralCap = new THREE.Mesh(
      reg.track(new THREE.CylinderGeometry(0.95, 1.28, 0.24, 28)),
      brassMat,
    );
    centralCap.position.y = 2.26;
    heroRoot.add(centralCap);

    // Spinning Raft Quorum Brass Telemetry Ring
    this.raftRingMesh = new THREE.Mesh(
      reg.track(new THREE.TorusGeometry(2.05, 0.06, 10, 48)),
      brassMat,
    );
    this.raftRingMesh.rotation.x = Math.PI * 0.5;
    this.raftRingMesh.position.y = 1.46;
    heroRoot.add(this.raftRingMesh);

    // VolumetricFieldGLSL Raft Quorum Halo Ribbon
    this.raftFieldMat = reg.track(
      createVolumetricFieldMaterial({
        mode: 'streamline-ribbon',
        primaryColorHex: '#0284c7',
        accentColorHex: '#38bdf8',
        opacity: 0.45,
      }),
    );
    const raftFieldMesh = new THREE.Mesh(
      reg.track(new THREE.CylinderGeometry(2.38, 2.38, 0.24, 48, 1, true)),
      this.raftFieldMat,
    );
    raftFieldMesh.position.y = 1.46;
    raftFieldMesh.userData.tvtIgnoreSightline = true;
    heroRoot.add(raftFieldMesh);

    // 9. Shared Instanced Geometry for all 8 Shard Silo Towers (lean O(1) drawCalls!)
    this.baseFlangeInst = new THREE.InstancedMesh(
      reg.track(buildTowerFlangeGeometry()),
      steelMat,
      MAX_TOWERS,
    );
    this.baseFlangeInst.castShadow = true;
    this.baseFlangeInst.receiveShadow = true;
    heroRoot.add(this.baseFlangeInst);

    this.capCrownInst = new THREE.InstancedMesh(
      reg.track(buildTowerCrownGeometry()),
      brassMat,
      MAX_TOWERS,
    );
    this.capCrownInst.castShadow = true;
    heroRoot.add(this.capCrownInst);

    const haloMat = reg.track(
      new THREE.MeshStandardMaterial({
        color: new THREE.Color('#ffffff'),
        emissive: new THREE.Color('#38bdf8'),
        emissiveIntensity: 0.65,
        roughness: 0.25,
        metalness: 0.4,
      }),
    );
    this.statusHaloInst = new THREE.InstancedMesh(
      reg.track(new THREE.TorusGeometry(0.86, 0.055, 8, 24)),
      haloMat,
      MAX_TOWERS,
    );
    heroRoot.add(this.statusHaloInst);

    const nvmeMat = reg.track(
      new THREE.MeshStandardMaterial({
        color: new THREE.Color('#ffffff'),
        emissive: new THREE.Color('#1d4ed8'),
        emissiveIntensity: 0.45,
        roughness: 0.26,
        metalness: 0.72,
      }),
    );
    this.nvmeBladesInst = new THREE.InstancedMesh(
      reg.track(new THREE.BoxGeometry(0.76, 0.09, 0.34)),
      nvmeMat,
      MAX_TOWERS * NVME_BLADES_PER_TOWER,
    );
    heroRoot.add(this.nvmeBladesInst);

    const strutGeo = reg.track(new THREE.BoxGeometry(0.11, 2.6, 0.14));
    this.verticalStrutsInst = new THREE.InstancedMesh(strutGeo, bronzeMat, MAX_TOWERS * 4);
    this.verticalStrutsInst.castShadow = true;
    heroRoot.add(this.verticalStrutsInst);

    // 10. Per-Tower Bespoke MVCC Glass Core + Cutaway Armor Shroud + WAL Conduit
    const glassGeo = reg.track(new THREE.CylinderGeometry(0.66, 0.7, 1.0, 24, 1, false));
    const shroudGeo = reg.track(
      new THREE.CylinderGeometry(0.84, 0.88, 1.0, 22, 1, true, 0, Math.PI * 1.25),
    );

    for (let i = 0; i < MAX_TOWERS; i++) {
      const shardId = `shard-${String(i + 1).padStart(2, '0')}`;
      const ang = shardAngleRad(i);
      const bx = Math.cos(ang) * RING_RADIUS;
      const bz = Math.sin(ang) * RING_RADIUS;

      const group = new THREE.Group();
      group.position.set(bx, 0.36, bz);
      group.userData.shardId = shardId;
      group.userData.tvtHero = true;
      heroRoot.add(group);

      const glassMat = reg.track(
        createMvccBloatStrataMaterial({
          bloatRatio: 0.1,
          loadLevel: 0.45,
          liveColorHex: SHARD_PALETTE[i % SHARD_PALETTE.length],
          bloatColorHex: '#d97706',
          dangerColorHex: '#dc2626',
          vacuumColorHex: '#10b981',
        }),
      );
      const glassMesh = new THREE.Mesh(glassGeo, glassMat);
      glassMesh.position.y = 1.6;
      glassMesh.scale.y = 2.6;
      glassMesh.userData.shardId = shardId;
      glassMesh.userData.tvtHero = true;
      group.add(glassMesh);

      const shroudMat = reg.track(
        createSectionCutawayMaterial({
          baseColorHex: '#d5dde7',
          pocheColorHex: '#253042',
          rimColorHex: '#d4954a',
          rimWidth: 0.16,
          cutHeight: 8.5,
          cutEnabled: false,
        }),
      );
      const shroudMesh = new THREE.Mesh(shroudGeo, shroudMat);
      shroudMesh.position.y = 1.6;
      shroudMesh.scale.y = 2.45;
      // Rotate shroud so the open architectural glazing window faces outward & toward hero camera
      shroudMesh.rotation.y = -ang + Math.PI * 0.88;
      shroudMesh.castShadow = true;
      shroudMesh.userData.shardId = shardId;
      shroudMesh.userData.tvtHero = true;
      group.add(shroudMesh);

      this.hitTargets.push(glassMesh, shroudMesh);

      // WAL Optical Conduit Tube from Central Coordinator Hub -> Shard Silo
      const p0 = new THREE.Vector3(Math.cos(ang) * 1.75, 0.85, Math.sin(ang) * 1.75);
      const p1 = new THREE.Vector3(Math.cos(ang) * 3.5, 1.55, Math.sin(ang) * 3.5);
      const p2 = new THREE.Vector3(Math.cos(ang) * (RING_RADIUS - 0.85), 0.72, Math.sin(ang) * (RING_RADIUS - 0.85));
      const curve = new THREE.QuadraticBezierCurve3(p0, p1, p2);
      const tubeGeo = reg.track(new THREE.TubeGeometry(curve, 22, 0.068, 8, false));
      const walMat = reg.track(
        createPacketStreamBusMaterial({ speed: 1.35, direction: 1.0, mode: 0.0, intensity: 1.05 }),
      );
      const walTube = new THREE.Mesh(tubeGeo, walMat);
      walTube.userData.tvtHero = true;
      heroRoot.add(walTube);

      const rig: TowerRig = {
        index: i,
        shardId,
        angleRad: ang,
        baseX: bx,
        baseZ: bz,
        group,
        glassMesh,
        glassMat,
        shroudMesh,
        shroudMat,
        walTube,
        walMat,
        currentHeight: 2.6,
        targetHeight: 2.6,
        currentRise: i < 6 ? 1.0 : 0.15,
        targetRise: i < 6 ? 1.0 : 0.15,
      };
      this.towers.push(rig);
      this.towerById.set(shardId, rig);
    }

    // 11. Zero-Downtime Hot-Shard Split Rebalance Particle Beams (shard-03 -> shard-07 & shard-08)
    const hotAng = shardAngleRad(2);
    const splitTargets = [6, 7];
    for (let s = 0; s < splitTargets.length; s++) {
      const tAng = shardAngleRad(splitTargets[s]);
      const startPt = new THREE.Vector3(Math.cos(hotAng) * RING_RADIUS, 3.1, Math.sin(hotAng) * RING_RADIUS);
      const midPt = new THREE.Vector3(
        (Math.cos(hotAng) + Math.cos(tAng)) * RING_RADIUS * 0.42,
        4.65 + s * 0.45,
        (Math.sin(hotAng) + Math.sin(tAng)) * RING_RADIUS * 0.42,
      );
      const endPt = new THREE.Vector3(Math.cos(tAng) * RING_RADIUS, 2.75, Math.sin(tAng) * RING_RADIUS);
      const splitCurve = new THREE.QuadraticBezierCurve3(startPt, midPt, endPt);
      const splitGeo = reg.track(new THREE.TubeGeometry(splitCurve, 28, 0.115, 10, false));
      const splitMat = reg.track(
        createVolumetricFieldMaterial({
          mode: 'streamline-ribbon',
          primaryColorHex: '#059669',
          accentColorHex: '#38bdf8',
          opacity: 0.85,
        }),
      );
      const splitMesh = new THREE.Mesh(splitGeo, splitMat);
      splitMesh.userData.tvtIgnoreSightline = true;
      heroRoot.add(splitMesh);
      this.splitBeamMeshes.push(splitMesh);
      this.splitBeamMats.push(splitMat);
    }

    // 12. Deterministic Key-Probe Laser Arm & Ring Reticle
    this.probeArmGroup = new THREE.Group();
    this.probeArmGroup.position.y = 0.48;
    const probeRayMat = reg.track(
      new THREE.MeshBasicMaterial({
        color: new THREE.Color('#0284c7'),
        transparent: true,
        opacity: 0.82,
      }),
    );
    const probeRay = new THREE.Mesh(
      reg.track(new THREE.CylinderGeometry(0.025, 0.025, RING_RADIUS - 1.9, 8)),
      probeRayMat,
    );
    probeRay.rotation.z = Math.PI * 0.5;
    probeRay.position.x = 1.9 + (RING_RADIUS - 1.9) * 0.5;
    this.probeArmGroup.add(probeRay);

    this.probeReticleMesh = new THREE.Mesh(
      reg.track(new THREE.TorusGeometry(0.28, 0.045, 8, 24)),
      probeRayMat,
    );
    this.probeReticleMesh.rotation.x = Math.PI * 0.5;
    this.probeReticleMesh.position.set(RING_RADIUS, 0.08, 0);
    this.probeArmGroup.add(this.probeReticleMesh);
    this.probeArmGroup.userData.tvtIgnoreSightline = true;
    heroRoot.add(this.probeArmGroup);

    // 13. Subtle Architectural Gallery Perimeter Context (far behind ring at r = 17.5, never occludes hero!)
    const pilasterGeo = reg.track(new THREE.CylinderGeometry(0.38, 0.44, 11.2, 14));
    const pilasterInst = new THREE.InstancedMesh(pilasterGeo, limestoneMat, 12);
    for (let c = 0; c < 12; c++) {
      const a = (c / 12) * Math.PI * 2 + Math.PI / 12;
      this.dummyObj.position.set(Math.cos(a) * 18.2, 5.0, Math.sin(a) * 18.2);
      this.dummyObj.rotation.set(0, -a, 0);
      this.dummyObj.scale.set(1, 1, 1);
      this.dummyObj.updateMatrix();
      pilasterInst.setMatrixAt(c, this.dummyObj.matrix);
    }
    pilasterInst.instanceMatrix.needsUpdate = true;
    pilasterInst.userData.tvtIgnoreSightline = true;
    this.scene.add(pilasterInst);

    const cofferRing = new THREE.Mesh(
      reg.track(new THREE.TorusGeometry(15.5, 0.28, 12, 48)),
      steelMat,
    );
    cofferRing.rotation.x = Math.PI * 0.5;
    cofferRing.position.y = 10.6;
    cofferRing.userData.tvtIgnoreSightline = true;
    this.scene.add(cofferRing);

    // 14. Wave 21C Horological Automata: Brass Shard-Splitter Arm, Router Console, Autovacuum Sweeper Drones & WAL Couriers
    this.livingActors = createLivingShardActors(reg, isSw);
    heroRoot.add(this.livingActors.root);

    // Initial state sync + event listeners + start loop
    this.syncStateToScene(initialState, true);
    this.attachPointerControls();
    this.runtime.start(this.onFrame);
  }

  public syncStateToScene(next: HydraSceneState, immediate = false): void {
    const prev = this.currentState;
    this.currentState = next;

    this.runtime.setUserPaused(next.paused);

    // 1. Lighting / PMREM atmosphere (dirty-checked per Rule 10!)
    if (this.activeLightingApplied !== next.lighting) {
      this.applyLightingPreset(next.lighting);
      this.activeLightingApplied = next.lighting;
    }

    // 2. Camera preset transitions (respect active Guided Tour unless user explicitly changes camera preset)
    if (immediate) {
      this.applyCameraPreset(next.cameraPreset, true);
    } else if (prev.cameraPreset !== next.cameraPreset) {
      this.cancelGuidedTourInternal('manual-camera');
      this.applyCameraPreset(next.cameraPreset, false);
    } else if (!this.tour.isActive() && prev.selectedShardId !== next.selectedShardId) {
      this.applyCameraPreset(next.cameraPreset, false);
    }

    // 3. Rebuild 1,024-vnode InstancedMesh only when vnode ring changes (O(1) dirty check)
    const vnodeSig = `${next.vnodes.length}:${next.vnodes[0]?.token ?? 0}:${next.vnodes[next.vnodes.length - 1]?.token ?? 0}:${next.hotShardId}:${next.mode}`;
    if (vnodeSig !== this.lastVnodeSignature) {
      this.rebuildVnodeInstances(next);
      this.lastVnodeSignature = vnodeSig;
    }

    // 4. Update tower target heights, active rise, MVCC bloat strata & WAL conduit mode (pre-allocated Map!)
    this.shardMap.clear();
    for (const s of next.shards) {
      this.shardMap.set(s.shardId, s);
    }

    const nightFactor = next.lighting === 'night' ? 1.0 : next.lighting === 'atelier' ? 0.45 : 0.0;

    for (const t of this.towers) {
      const snap = this.shardMap.get(t.shardId);
      const isPresent = Boolean(snap);
      const isHot = Boolean(snap?.isHotShard) || (next.mode === 'HOT_SPIKE' && t.shardId === next.hotShardId);
      const isSplitTarget = Boolean(snap?.isSplitTarget);
      const isFailed = next.failedShardId === t.shardId;

      const loadPct = snap ? snap.loadSharePct : 6.0;
      const bloatPct = snap ? snap.deadTupleBloatPct : 5.0;

      // Sculpted height variation: balanced ~2.55, hot-shard spikes dramatically up to ~4.65!
      t.targetRise = isPresent ? 1.0 : 0.14;
      t.targetHeight = isPresent ? Math.min(4.75, 1.85 + (loadPct / 100) * 3.35) : 0.8;
      if (immediate) {
        t.currentRise = t.targetRise;
        t.currentHeight = t.targetHeight;
      }

      // Update MvccBloatStrataGLSL uniforms
      t.glassMat.uniforms.uBloatRatio.value = Math.min(0.62, Math.max(0.04, bloatPct / 100));
      t.glassMat.uniforms.uLoadLevel.value = Math.min(0.95, Math.max(0.22, (loadPct / 100) * 1.15 + 0.18));
      t.glassMat.uniforms.uFailed.value = isFailed ? 1.0 : 0.0;
      t.glassMat.uniforms.uNightFactor.value = nightFactor;

      const liveHex = isSplitTarget
        ? '#059669'
        : isHot
          ? '#b45309'
          : SHARD_PALETTE[t.index % SHARD_PALETTE.length];
      (t.glassMat.uniforms.uLiveColor.value as THREE.Color).set(liveHex);

      // Update WAL conduit PacketStreamBusGLSL mode
      t.walTube.visible = isPresent;
      if (isFailed) {
        t.walMat.uniforms.uMode.value = 1.0; // crimson fault
        t.walMat.uniforms.uSpeed.value = 0.35;
      } else if (next.mode === 'TWO_PC') {
        t.walMat.uniforms.uMode.value = 3.0; // gold 2PC prepare/commit wave
        t.walMat.uniforms.uSpeed.value = 1.65;
      } else if (next.mode === 'REBALANCED' && (isSplitTarget || t.shardId === next.hotShardId)) {
        t.walMat.uniforms.uMode.value = 2.0; // emerald zero-downtime migration
        t.walMat.uniforms.uSpeed.value = 2.1;
      } else if (isHot) {
        t.walMat.uniforms.uMode.value = 1.0; // crimson hot-shard backpressure
        t.walMat.uniforms.uSpeed.value = 2.35;
      } else {
        t.walMat.uniforms.uMode.value = 0.0; // cyan pgoutput WAL
        t.walMat.uniforms.uSpeed.value = 1.25;
      }
      t.walMat.uniforms.uIntensity.value = next.lighting === 'night' ? 1.38 : 1.05;
    }

    // 5. Split Rebalance Particle Beams (soft shimmer accent underneath Living World Golden-Emerald Split Stream)
    const activePhase = next.activityPhase ?? 'steady_oltp';
    const showSplitBeams =
      activePhase === 'online_split' ||
      (next.mode === 'REBALANCED' && activePhase !== 'balanced_ring' && activePhase !== 'steady_oltp');
    for (let s = 0; s < this.splitBeamMeshes.length; s++) {
      this.splitBeamMeshes[s].visible = showSplitBeams;
      this.splitBeamMats[s].uniforms.uOpacity.value =
        activePhase === 'online_split' ? 0.3 : 0.24;
    }

    // 5b. Sync Wave 21C Horological Automata (Brass Shard-Splitter Arm, Router Console, Autovacuum Sweepers & WAL Couriers)
    this.livingActors.setPhase(activePhase, next.lighting, next.shards.length);
    if (immediate) {
      this.livingActors.update(0.016, 0.0, this.towers);
    }

    // 6. Central chamber & probe reticle
    this.centralChamberMat.uniforms.uNightFactor.value = nightFactor;
    this.centralChamberMat.uniforms.uBloatRatio.value =
      next.mode === 'HOT_SPIKE' ? 0.36 : next.mode === 'FAILOVER' ? 0.42 : 0.12;
    this.centralChamberMat.uniforms.uFailed.value = next.mode === 'FAILOVER' ? 0.65 : 0.0;

    const probeRad = (next.probeAngleDeg * Math.PI) / 180 - Math.PI * 0.5;
    this.probeArmGroup.rotation.y = -probeRad;

    this.updateInstancedTowerParts(0, true);
    this.runtime.invalidateShadows();
    this.pushActiveCallout();
  }

  public zoomStep(delta: number): void {
    this.cancelGuidedTourInternal('wheel');
    this.targetOrbitRadius = Math.min(24.5, Math.max(7.2, this.targetOrbitRadius + delta));
  }

  public resetCamera(): void {
    this.cancelGuidedTourInternal('manual-camera');
    this.applyCameraPreset('HERO', false);
  }

  public isTourActive(): boolean {
    return this.tour.isActive();
  }

  public getTourSnapshot(): HydraTourSnapshot {
    return this.tour.getSnapshot();
  }

  public startGuidedTour(stopIndex = 0): HydraTourSnapshot {
    this.captureCurrentPose(this.tourPoseStart);
    this.lastTourWallMs = typeof performance !== 'undefined' ? performance.now() : 0;
    const snap = this.tour.start(this.tourPoseStart, stopIndex);
    this.callbacks.onTourStateChange?.(snap);
    this.callbacks.onTourStopChanged?.(snap.stop);
    return snap;
  }

  public goToTourStop(stopIndex: number): HydraTourSnapshot {
    this.captureCurrentPose(this.tourPoseStart);
    this.lastTourWallMs = typeof performance !== 'undefined' ? performance.now() : 0;
    const snap = this.tour.goToStop(this.tourPoseStart, stopIndex);
    this.callbacks.onTourStateChange?.(snap);
    this.callbacks.onTourStopChanged?.(snap.stop);
    return snap;
  }

  public nextTourStop(): HydraTourSnapshot {
    this.captureCurrentPose(this.tourPoseStart);
    this.lastTourWallMs = typeof performance !== 'undefined' ? performance.now() : 0;
    const snap = this.tour.nextStop(this.tourPoseStart);
    this.callbacks.onTourStateChange?.(snap);
    this.callbacks.onTourStopChanged?.(snap.stop);
    return snap;
  }

  public prevTourStop(): HydraTourSnapshot {
    this.captureCurrentPose(this.tourPoseStart);
    this.lastTourWallMs = typeof performance !== 'undefined' ? performance.now() : 0;
    const snap = this.tour.prevStop(this.tourPoseStart);
    this.callbacks.onTourStateChange?.(snap);
    this.callbacks.onTourStopChanged?.(snap.stop);
    return snap;
  }

  public stopGuidedTour(reason: HydraTourCancelReason = 'user-stop'): HydraTourSnapshot {
    return this.cancelGuidedTourInternal(reason);
  }

  private captureCurrentPose(dst: {
    yaw: number;
    pitch: number;
    radius: number;
    targetX: number;
    targetY: number;
    targetZ: number;
  }): void {
    dst.yaw = this.orbitYaw;
    dst.pitch = this.orbitPitch;
    dst.radius = this.orbitRadius;
    dst.targetX = this.camTargetCurrent.x;
    dst.targetY = this.camTargetCurrent.y;
    dst.targetZ = this.camTargetCurrent.z;
  }

  private cancelGuidedTourInternal(reason: HydraTourCancelReason): HydraTourSnapshot {
    if (!this.tour.isActive()) {
      return this.tour.getSnapshot();
    }
    const snap = this.tour.cancel(reason);
    this.targetOrbitYaw = this.orbitYaw;
    this.targetOrbitPitch = this.orbitPitch;
    this.targetOrbitRadius = this.orbitRadius;
    this.camTargetDesired.copy(this.camTargetCurrent);
    this.callbacks.onTourStateChange?.(snap);
    return snap;
  }

  private setSceneBackgroundHex(hex: string): void {
    if (this.scene.background instanceof THREE.Color) {
      this.scene.background.set(hex);
    } else {
      this.scene.background = new THREE.Color(hex);
    }
  }

  private applyLightingPreset(preset: HydraLightingPreset): void {
    const u = this.domeMat.uniforms;
    if (preset === 'daylight') {
      this.pmremDaylight.applyToScene(this.scene, 0.94);
      this.setSceneBackgroundHex('#ece7dc');
      (u.uZenithColor.value as THREE.Color).set('#d5e1ee');
      (u.uHorizonColor.value as THREE.Color).set('#f3eee3');
      (u.uFloorColor.value as THREE.Color).set('#ded6c6');
      (u.uAccentGlow.value as THREE.Color).set('#ffffff');
      u.uAccentStrength.value = 0.72;
      this.keyLight.color.set('#fffaf0');
      this.keyLight.intensity = 2.08;
      this.keyLight.position.set(11, 18, 12);
      this.rimLight.color.set('#c4dfff');
      this.rimLight.intensity = 0.72;
      this.hemiLight.color.set('#f4f8ff');
      this.hemiLight.groundColor.set('#cfc5b4');
      this.hemiLight.intensity = 0.95;
      this.runtime.renderer.toneMappingExposure = 1.04;
    } else if (preset === 'atelier') {
      this.pmremAtelier.applyToScene(this.scene, 1.08);
      this.setSceneBackgroundHex('#27231e');
      (u.uZenithColor.value as THREE.Color).set('#211e1a');
      (u.uHorizonColor.value as THREE.Color).set('#3e352c');
      (u.uFloorColor.value as THREE.Color).set('#191613');
      (u.uAccentGlow.value as THREE.Color).set('#f6cb91');
      u.uAccentStrength.value = 0.85;
      this.keyLight.color.set('#ffe0b5');
      this.keyLight.intensity = 2.35;
      this.keyLight.position.set(14, 15, 9);
      this.rimLight.color.set('#9ec6ff');
      this.rimLight.intensity = 0.88;
      this.hemiLight.color.set('#e5d2ba');
      this.hemiLight.groundColor.set('#2c241d');
      this.hemiLight.intensity = 0.65;
      this.runtime.renderer.toneMappingExposure = 1.08;
    } else {
      this.pmremNight.applyToScene(this.scene, 0.98);
      this.setSceneBackgroundHex('#071022');
      (u.uZenithColor.value as THREE.Color).set('#060c1a');
      (u.uHorizonColor.value as THREE.Color).set('#122446');
      (u.uFloorColor.value as THREE.Color).set('#040814');
      (u.uAccentGlow.value as THREE.Color).set('#38bdf8');
      u.uAccentStrength.value = 0.92;
      this.keyLight.color.set('#b4dbff');
      this.keyLight.intensity = 1.85;
      this.keyLight.position.set(-10, 17, 13);
      this.rimLight.color.set('#f59e0b');
      this.rimLight.intensity = 0.85;
      this.hemiLight.color.set('#3869b8');
      this.hemiLight.groundColor.set('#0a1120');
      this.hemiLight.intensity = 0.56;
      this.runtime.renderer.toneMappingExposure = 1.12;
    }

    // Sync cutaway ambient/sun colors so armor shrouds match lighting cleanly
    const shroudBase = preset === 'night' ? '#334155' : preset === 'atelier' ? '#b8b2a7' : '#d5dde7';
    const sunCol = preset === 'night' ? '#93c5fd' : preset === 'atelier' ? '#ffd9a8' : '#fff7eb';
    const ambCol = preset === 'night' ? '#3b5998' : preset === 'atelier' ? '#8c7e6d' : '#9eb3cc';
    for (const t of this.towers) {
      (t.shroudMat.uniforms.uBaseColor.value as THREE.Color).set(shroudBase);
      (t.shroudMat.uniforms.uSunColor.value as THREE.Color).set(sunCol);
      (t.shroudMat.uniforms.uAmbientColor.value as THREE.Color).set(ambCol);
    }
    (this.centralShroudMat.uniforms.uBaseColor.value as THREE.Color).set(shroudBase);
    (this.centralShroudMat.uniforms.uSunColor.value as THREE.Color).set(sunCol);
    (this.centralShroudMat.uniforms.uAmbientColor.value as THREE.Color).set(ambCol);

    this.runtime.invalidateShadows();
  }

  private applyCameraPreset(preset: HydraCameraPreset, immediate: boolean): void {
    if (preset === 'HERO') {
      this.targetOrbitYaw = 0.28;
      this.targetOrbitPitch = 0.43;
      this.targetOrbitRadius = 17.4;
      this.camTargetDesired.set(0.25, 1.15, 0.35);
    } else if (preset === 'MVCC_MACRO') {
      const targetTower =
        this.towers.find((t) => t.shardId === this.currentState.selectedShardId) ??
        this.towers.find((t) => t.shardId === this.currentState.hotShardId) ??
        this.towers[2];
      this.targetOrbitYaw = -targetTower.angleRad + Math.PI * 0.5 + 0.35;
      this.targetOrbitPitch = 0.32;
      this.targetOrbitRadius = 7.6;
      this.camTargetDesired.set(targetTower.baseX * 0.82, 2.05, targetTower.baseZ * 0.82);
    } else if (preset === 'TOP_WAL') {
      this.targetOrbitYaw = 0.0;
      this.targetOrbitPitch = 1.28;
      this.targetOrbitRadius = 18.2;
      this.camTargetDesired.set(0, 0.4, 0);
    } else {
      // KEY_PROBE
      const probeRad = (this.currentState.probeAngleDeg * Math.PI) / 180 - Math.PI * 0.5;
      this.targetOrbitYaw = -probeRad + Math.PI * 0.5 + 0.4;
      this.targetOrbitPitch = 0.52;
      this.targetOrbitRadius = 12.2;
      this.camTargetDesired.set(
        Math.cos(probeRad) * RING_RADIUS * 0.48,
        1.35,
        Math.sin(probeRad) * RING_RADIUS * 0.48,
      );
    }

    if (immediate) {
      this.orbitYaw = this.targetOrbitYaw;
      this.orbitPitch = this.targetOrbitPitch;
      this.orbitRadius = this.targetOrbitRadius;
      this.camTargetCurrent.copy(this.camTargetDesired);
      this.updateCameraTransform();
    }
  }

  private updateCameraTransform(): void {
    const cosP = Math.cos(this.orbitPitch);
    const sinP = Math.sin(this.orbitPitch);
    const cx = this.camTargetCurrent.x + Math.sin(this.orbitYaw) * cosP * this.orbitRadius;
    const cy = this.camTargetCurrent.y + sinP * this.orbitRadius;
    const cz = this.camTargetCurrent.z + Math.cos(this.orbitYaw) * cosP * this.orbitRadius;
    this.camera.position.set(cx, Math.max(1.2, cy), cz);
    this.camera.lookAt(this.camTargetCurrent);
  }

  private rebuildVnodeInstances(state: HydraSceneState): void {
    const vnodes = state.vnodes;
    const count = Math.min(MAX_VNODES_INST, vnodes.length);
    this.vnodeInstMesh.count = count;

    for (let i = 0; i < count; i++) {
      const vn = vnodes[i];
      const rad = (vn.ringAngleDeg * Math.PI) / 180 - Math.PI * 0.5;
      const radialJitter = (vn.vnodeIndex % 2 === 0 ? 0.14 : -0.14);
      const r = RING_RADIUS + radialJitter;

      this.dummyObj.position.set(Math.cos(rad) * r, 0.52, Math.sin(rad) * r);
      this.dummyObj.rotation.set(0, -rad, 0);
      const isHotVn = vn.shardId === state.hotShardId && state.mode === 'HOT_SPIKE';
      this.dummyObj.scale.set(1, isHotVn ? 1.45 : 1.0, 1);
      this.dummyObj.updateMatrix();
      this.vnodeInstMesh.setMatrixAt(i, this.dummyObj.matrix);

      const shardIdx = Math.max(0, Number.parseInt(vn.shardId.replace('shard-', ''), 10) - 1);
      const hex = isHotVn ? '#dc2626' : SHARD_PALETTE[shardIdx % SHARD_PALETTE.length];
      this.tmpColor.set(hex);
      this.vnodeInstMesh.setColorAt(i, this.tmpColor);
    }

    this.vnodeInstMesh.instanceMatrix.needsUpdate = true;
    if (this.vnodeInstMesh.instanceColor) {
      this.vnodeInstMesh.instanceColor.needsUpdate = true;
    }
  }

  private updateInstancedTowerParts(elapsedSec: number, force = false): void {
    const state = this.currentState;

    let bladeIdx = 0;
    let strutIdx = 0;

    for (let i = 0; i < this.towers.length; i++) {
      const t = this.towers[i];
      const snap = this.shardMap.get(t.shardId);
      const isHot = Boolean(snap?.isHotShard) || (state.mode === 'HOT_SPIKE' && t.shardId === state.hotShardId);
      const isSplit = Boolean(snap?.isSplitTarget);
      const isFailed = state.failedShardId === t.shardId;
      const isSelected = state.selectedShardId === t.shardId;

      const h = t.currentHeight * t.currentRise;
      const baseY = 0.36;

      // Update per-tower glass & cutaway shroud transforms (group.position.y is already baseY = 0.36!)
      t.glassMesh.scale.y = Math.max(0.25, h);
      t.glassMesh.position.y = h * 0.5;
      t.shroudMesh.scale.y = Math.max(0.25, h * 0.94);
      t.shroudMesh.position.y = h * 0.48;

      // Update SectionCutawayGLSL world-Y plane height cleanly across mid-body when active
      const cutEnabled = this.cutawayProgress > 0.02;
      const cutPlaneY = baseY + h * (1.06 - this.cutawayProgress * 0.62);
      updateSectionCutawayUniforms(t.shroudMat, cutPlaneY, cutEnabled);

      // Base Flange
      this.dummyObj.position.set(t.baseX, 0.16, t.baseZ);
      this.dummyObj.rotation.set(0, -t.angleRad, 0);
      this.dummyObj.scale.set(1, 0.5 + t.currentRise * 0.5, 1);
      this.dummyObj.updateMatrix();
      this.baseFlangeInst.setMatrixAt(i, this.dummyObj.matrix);

      // Cap Crown seated 100% flush onto top of glass silo (world Y = baseY + h)
      this.dummyObj.position.set(t.baseX, baseY + h - 0.02, t.baseZ);
      this.dummyObj.rotation.set(0, -t.angleRad + elapsedSec * 0.15, 0);
      this.dummyObj.scale.set(t.currentRise > 0.3 ? 1 : 0.78, 1, t.currentRise > 0.3 ? 1 : 0.78);
      this.dummyObj.updateMatrix();
      this.capCrownInst.setMatrixAt(i, this.dummyObj.matrix);

      // Status Halo Ring seated cleanly around crown flange
      const pulse = isSelected ? 1.06 + 0.03 * Math.sin(elapsedSec * 5.0) : 1.0;
      this.dummyObj.position.set(t.baseX, baseY + h + 0.12, t.baseZ);
      this.dummyObj.rotation.set(Math.PI * 0.5, 0, 0);
      this.dummyObj.scale.set(pulse, pulse, 1);
      this.dummyObj.updateMatrix();
      this.statusHaloInst.setMatrixAt(i, this.dummyObj.matrix);
      const haloHex = isFailed
        ? '#ef4444'
        : isHot
          ? '#f97316'
          : isSplit
            ? '#10b981'
            : isSelected
              ? '#38bdf8'
              : '#2563eb';
      this.tmpColor.set(haloHex);
      this.statusHaloInst.setColorAt(i, this.tmpColor);

      // 4 Vertical Structural Ribs per tower
      for (let r = 0; r < 4; r++) {
        const ra = t.angleRad + (r * Math.PI) / 2 + Math.PI / 4;
        const rx = t.baseX + Math.cos(ra) * 0.85;
        const rz = t.baseZ + Math.sin(ra) * 0.85;
        const ribScaleY = Math.max(0.12, (h * (1.0 - this.cutawayProgress * 0.48)) / 2.6);
        this.dummyObj.position.set(rx, baseY + ribScaleY * 1.3, rz);
        this.dummyObj.rotation.set(0, -ra, 0);
        this.dummyObj.scale.set(1, ribScaleY, 1);
        this.dummyObj.updateMatrix();
        this.verticalStrutsInst.setMatrixAt(strutIdx++, this.dummyObj.matrix);
      }

      // 10 Glowing NVMe Storage & B-Tree Blades stacked cleanly inside each silo
      for (let b = 0; b < NVME_BLADES_PER_TOWER; b++) {
        const frac = (b + 0.5) / NVME_BLADES_PER_TOWER;
        const by = baseY + 0.16 + frac * Math.max(0.2, h - 0.34);
        const visibleBlade = t.currentRise > 0.35;
        this.dummyObj.position.set(t.baseX, by, t.baseZ);
        this.dummyObj.rotation.set(0, -t.angleRad + (b % 2) * 0.25, 0);
        this.dummyObj.scale.set(visibleBlade ? 1 : 0.001, visibleBlade ? 1 : 0.001, visibleBlade ? 1 : 0.001);
        this.dummyObj.updateMatrix();
        this.nvmeBladesInst.setMatrixAt(bladeIdx, this.dummyObj.matrix);

        const bloatThresh = 1.0 - Math.min(0.65, (snap?.deadTupleBloatPct ?? 8) / 100 * 1.4);
        const bladeHex = isFailed
          ? '#dc2626'
          : frac > bloatThresh
            ? (isHot ? '#ef4444' : '#f59e0b')
            : isSplit
              ? '#10b981'
              : '#38bdf8';
        this.tmpColor.set(bladeHex);
        this.nvmeBladesInst.setColorAt(bladeIdx, this.tmpColor);
        bladeIdx += 1;
      }
    }

    if (force || true) {
      this.baseFlangeInst.instanceMatrix.needsUpdate = true;
      this.capCrownInst.instanceMatrix.needsUpdate = true;
      this.statusHaloInst.instanceMatrix.needsUpdate = true;
      if (this.statusHaloInst.instanceColor) this.statusHaloInst.instanceColor.needsUpdate = true;
      this.verticalStrutsInst.instanceMatrix.needsUpdate = true;
      this.nvmeBladesInst.instanceMatrix.needsUpdate = true;
      if (this.nvmeBladesInst.instanceColor) this.nvmeBladesInst.instanceColor.needsUpdate = true;
    }

    // Update central cutaway shroud
    updateSectionCutawayUniforms(
      this.centralShroudMat,
      2.2 - this.cutawayProgress * 1.35,
      this.cutawayProgress > 0.02,
    );
  }

  private readonly onFrame = (dt: number, elapsedSec: number, _scratch: StageScratchPool): void => {
    // 1. Guided Cinematic Camera Tour (C2 smoothstep) OR smooth damped orbit camera
    if (this.tour.isActive() && !this.currentState.paused) {
      const nowMs = typeof performance !== 'undefined' ? performance.now() : 0;
      const rawWallDt =
        this.lastTourWallMs > 0 && nowMs > this.lastTourWallMs
          ? (nowMs - this.lastTourWallMs) * 0.001
          : dt;
      this.lastTourWallMs = nowMs;
      const tourDt = Math.min(0.25, Math.max(dt, rawWallDt));
      const outcome = this.tour.step(tourDt, this.tourPoseOut);
      if (outcome.active) {
        this.orbitYaw = this.tourPoseOut.yaw;
        this.orbitPitch = this.tourPoseOut.pitch;
        this.orbitRadius = this.tourPoseOut.radius;
        this.targetOrbitYaw = this.tourPoseOut.yaw;
        this.targetOrbitPitch = this.tourPoseOut.pitch;
        this.targetOrbitRadius = this.tourPoseOut.radius;
        this.camTargetCurrent.set(
          this.tourPoseOut.targetX,
          this.tourPoseOut.targetY,
          this.tourPoseOut.targetZ,
        );
        this.camTargetDesired.copy(this.camTargetCurrent);
        if (outcome.stopChanged) {
          this.callbacks.onTourStateChange?.(this.tour.getSnapshot());
          this.callbacks.onTourStopChanged?.(outcome.stop);
        }
      }
    } else {
      if (!this.isDragging && this.currentState.cameraPreset === 'HERO' && !this.currentState.paused) {
        this.targetOrbitYaw += dt * 0.065;
      }
      this.orbitYaw = dampValue(this.orbitYaw, this.targetOrbitYaw, 6.2, dt);
      this.orbitPitch = dampValue(this.orbitPitch, this.targetOrbitPitch, 6.2, dt);
      this.orbitRadius = dampValue(this.orbitRadius, this.targetOrbitRadius, 6.2, dt);
      dampVector3(this.camTargetCurrent, this.camTargetDesired, 6.2, dt);
    }
    this.updateCameraTransform();

    // 2. Smoothly damp cutaway & autovacuum wash & tower heights
    const targetCut = this.currentState.cutawayEnabled ? 1.0 : 0.0;
    this.cutawayProgress = dampValue(this.cutawayProgress, targetCut, 6.0, dt);

    const targetVac = this.currentState.vacuumActive ? 1.0 : 0.0;
    this.vacuumWaveLevel = dampValue(this.vacuumWaveLevel, targetVac, 5.0, dt);

    for (const t of this.towers) {
      t.currentHeight = dampValue(t.currentHeight, t.targetHeight, 9.5, dt);
      t.currentRise = dampValue(t.currentRise, t.targetRise, 9.5, dt);
      t.glassMat.uniforms.uTime.value = elapsedSec;
      t.glassMat.uniforms.uVacuumWave.value = this.vacuumWaveLevel;
      t.walMat.uniforms.uTime.value = elapsedSec;
    }

    this.centralChamberMat.uniforms.uTime.value = elapsedSec;
    this.centralChamberMat.uniforms.uVacuumWave.value = this.vacuumWaveLevel;
    this.raftRingMesh.rotation.z = elapsedSec * 0.42;
    updateVolumetricFieldUniforms(this.raftFieldMat, elapsedSec);
    for (const mat of this.splitBeamMats) {
      updateVolumetricFieldUniforms(mat, elapsedSec);
    }

    this.updateInstancedTowerParts(elapsedSec);
    this.livingActors.update(dt, elapsedSec, this.towers);
    this.pushActiveCallout();
  };

  private pushActiveCallout(): void {
    if (!this.callbacks.onCalloutUpdate) return;
    const focusId = this.hoveredShardId ?? this.currentState.selectedShardId;
    const tower = this.towerById.get(focusId);
    const snap = this.shardMap.get(focusId);

    if (!tower || !snap) {
      if (this.lastCalloutSig !== 'hidden') {
        this.lastCalloutSig = 'hidden';
        this.callbacks.onCalloutUpdate({
          visible: false,
          x: 0,
          y: 0,
          shardId: '',
          title: '',
          subtitle: '',
          statusTone: 'healthy',
        });
      }
      return;
    }

    const worldY = 0.65 + tower.currentHeight * tower.currentRise + 0.62;
    this.calloutWorldPos[0] = tower.baseX;
    this.calloutWorldPos[1] = worldY;
    this.calloutWorldPos[2] = tower.baseZ;
    const proj = projectWorldToViewport(
      this.calloutWorldPos,
      this.camera,
      this.viewportW,
      this.viewportH,
      this.projScratch,
      -12,
    );

    const isFailed = this.currentState.failedShardId === snap.shardId;
    const isHot = snap.isHotShard || (this.currentState.mode === 'HOT_SPIKE' && snap.shardId === this.currentState.hotShardId);
    const tone: ShardCalloutPayload['statusTone'] = isFailed
      ? 'failed'
      : isHot
        ? 'hot'
        : snap.isSplitTarget
          ? 'split'
          : 'healthy';

    const roleTag = isFailed
      ? 'FAILOVER TRIPPED'
      : isHot
        ? 'HOT-TENANT SPIKE'
        : snap.isSplitTarget
          ? 'SPLIT TARGET'
          : 'PRIMARY · RAFT SYNC';

    const cx = Math.round(Math.max(96, Math.min(this.viewportW - 110, proj.x)));
    const cy = Math.round(Math.max(64, Math.min(this.viewportH - 72, proj.y)));
    const sig = `${proj.visible ? 1 : 0}:${cx}:${cy}:${snap.shardId}:${tone}:${snap.loadSharePct.toFixed(1)}:${snap.deadTupleBloatPct.toFixed(1)}:${snap.vnodeCount}`;
    if (sig === this.lastCalloutSig) return;
    this.lastCalloutSig = sig;

    this.callbacks.onCalloutUpdate({
      visible: proj.visible,
      x: cx,
      y: cy,
      shardId: snap.shardId,
      title: `${snap.shardId.toUpperCase()} · ${roleTag}`,
      subtitle: `Load ${snap.loadSharePct.toFixed(1)}% · Bloat ${snap.deadTupleBloatPct.toFixed(1)}% · ${snap.vnodeCount} vn`,
      statusTone: tone,
    });
  }

  private raycastShardAt(clientX: number, clientY: number): string | null {
    const dom = this.runtime.renderer.domElement;
    const rect = dom.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const ndcX = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ndcY = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.runtime.scratch.vec2A.set(ndcX, ndcY);
    this.runtime.scratch.raycaster.setFromCamera(this.runtime.scratch.vec2A, this.camera);
    const hits = this.runtime.scratch.raycaster.intersectObjects(this.hitTargets, false);
    for (let i = 0; i < hits.length; i++) {
      const sid = hits[i].object.userData?.shardId;
      if (typeof sid === 'string') return sid;
    }
    return null;
  }

  private readonly onPointerDown = (ev: PointerEvent): void => {
    this.isDragging = true;
    this.dragStartX = ev.clientX;
    this.dragStartY = ev.clientY;
    this.dragMovedPx = 0;
  };

  private lastHoverRaycastMs = 0;

  private readonly onPointerMove = (ev: PointerEvent): void => {
    if (this.isDragging) {
      const dx = ev.clientX - this.dragStartX;
      const dy = ev.clientY - this.dragStartY;
      this.dragStartX = ev.clientX;
      this.dragStartY = ev.clientY;
      this.dragMovedPx += Math.hypot(dx, dy);
      if (this.dragMovedPx >= 3 && this.tour.isActive()) {
        this.cancelGuidedTourInternal('pointer-drag');
      }
      this.targetOrbitYaw -= dx * 0.0065;
      this.targetOrbitPitch = Math.min(1.38, Math.max(0.16, this.targetOrbitPitch + dy * 0.0055));
      return;
    }

    const _nowH = performance.now();
    if (_nowH - this.lastHoverRaycastMs < 45) return;
    this.lastHoverRaycastMs = _nowH;
    const hitShard = this.raycastShardAt(ev.clientX, ev.clientY);
    if (hitShard !== this.hoveredShardId) {
      this.hoveredShardId = hitShard;
      this.runtime.renderer.domElement.style.cursor = hitShard ? 'pointer' : 'grab';
      this.pushActiveCallout();
    }
  };

  private readonly onPointerUp = (ev: PointerEvent): void => {
    if (!this.isDragging) return;
    this.isDragging = false;
    if (this.dragMovedPx < 6) {
      const hitShard = this.raycastShardAt(ev.clientX, ev.clientY);
      if (hitShard) {
        this.callbacks.onSelectShard?.(hitShard);
      }
    }
  };

  private readonly onPointerLeave = (): void => {
    this.isDragging = false;
    this.hoveredShardId = null;
    this.pushActiveCallout();
  };

  // Rule 12 Anti-Scroll-Trap: NEVER call preventDefault() on bare mouse wheel!
  // Bare wheel scrolls page natively; Ctrl/Meta/Alt + Wheel zooms 3D camera.
  private readonly onWheel = (ev: WheelEvent): void => {
    if (this.tour.isActive()) {
      this.cancelGuidedTourInternal('wheel');
    }
    if (ev.ctrlKey || ev.metaKey || ev.altKey) {
      ev.preventDefault();
      this.zoomStep(ev.deltaY * 0.012);
    }
  };

  private attachPointerControls(): void {
    const dom = this.runtime.renderer.domElement;
    dom.style.cursor = 'grab';
    dom.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove, { passive: true });
    window.addEventListener('pointerup', this.onPointerUp);
    dom.addEventListener('pointerleave', this.onPointerLeave);
    dom.addEventListener('wheel', this.onWheel, { passive: false });
  }

  public dispose(): void {
    const dom = this.runtime.renderer.domElement;
    dom.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    dom.removeEventListener('pointerleave', this.onPointerLeave);
    dom.removeEventListener('wheel', this.onWheel);
    this.runtime.dispose();
  }
}
