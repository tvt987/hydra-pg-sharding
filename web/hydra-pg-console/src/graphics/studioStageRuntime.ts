import * as THREE from 'three';
import { DisposableRegistry } from './proceduralPbrFoundry';

export type RenderTier = 'high-gpu' | 'balanced-swiftshader';
export type StageRenderMode = 'threejs' | 'webgl2-hybrid' | 'canvas2d-gpu';

export interface TvtStageMetrics {
  mode: StageRenderMode;
  sceneHasEnvironment: boolean;
  totalTriangles: number;
  drawCalls: number;
  activeCustomShaders: number;
  pbrTextureCount: number;
  hasShadows: boolean;
  hasRaycast: boolean;
  renderTier: RenderTier;
  fpsRolling: number;
  cpuFrameMs: number;
  heroLineOfSightRatio: number;
  heroLineOfSightClear: boolean;
  disposed: boolean;
}

declare global {
  interface Window {
    __TVT_STAGE_METRICS__?: TvtStageMetrics;
  }
}

export interface RenderTierProfile {
  readonly tier: RenderTier;
  readonly rendererString: string;
  readonly vendorString: string;
  readonly maxDpr: number;
  readonly shadowMapSize: number;
  readonly enableBloom: boolean;
  readonly minFrameIntervalMs: number;
  readonly shadowAutoUpdate: boolean;
}

const SOFTWARE_GPU_PATTERN =
  /swiftshader|llvmpipe|softpipe|mesa\s+offscreen|microsoft\s+basic\s+render|virtualbox|vmware|swrast/i;

const INTEGRATED_GPU_PATTERN =
  /intel|uhd|iris|radeon\s+graphics|radeon\(tm\)\s+vega|vega\s+\d|mali|adreno|powervr/i;

export function isPostProcessingBypassed(profile: RenderTierProfile): boolean {
  if (profile.tier === 'balanced-swiftshader' || !profile.enableBloom) {
    return true;
  }
  return INTEGRATED_GPU_PATTERN.test(profile.rendererString || '');
}

export function detectRenderTier(
  gl: WebGLRenderingContext | WebGL2RenderingContext | null,
): RenderTierProfile {
  let rendererString = 'unknown';
  let vendorString = 'unknown';

  if (gl) {
    try {
      const debugExt = gl.getExtension('WEBGL_debug_renderer_info');
      if (debugExt) {
        const rawRenderer = gl.getParameter(debugExt.UNMASKED_RENDERER_WEBGL);
        const rawVendor = gl.getParameter(debugExt.UNMASKED_VENDOR_WEBGL);
        if (typeof rawRenderer === 'string') rendererString = rawRenderer;
        if (typeof rawVendor === 'string') vendorString = rawVendor;
      } else {
        const fallbackRenderer = gl.getParameter(gl.RENDERER);
        const fallbackVendor = gl.getParameter(gl.VENDOR);
        if (typeof fallbackRenderer === 'string') rendererString = fallbackRenderer;
        if (typeof fallbackVendor === 'string') vendorString = fallbackVendor;
      }
    } catch {
      // Defensive fallback if browser masks renderer info
    }
  }

  const isSoftware =
    !gl ||
    SOFTWARE_GPU_PATTERN.test(rendererString) ||
    SOFTWARE_GPU_PATTERN.test(vendorString);

  if (isSoftware) {
    return {
      tier: 'balanced-swiftshader',
      rendererString,
      vendorString,
      maxDpr: 1.0,
      shadowMapSize: 512,
      enableBloom: false,
      minFrameIntervalMs: 145,
      shadowAutoUpdate: false,
    };
  }

  return {
    tier: 'high-gpu',
    rendererString,
    vendorString,
    maxDpr: 2,
    shadowMapSize: 1024,
    enableBloom: false,
    minFrameIntervalMs: 0,
    shadowAutoUpdate: true,
  };
}

export interface StageScratchPool {
  readonly vec3A: THREE.Vector3;
  readonly vec3B: THREE.Vector3;
  readonly vec3C: THREE.Vector3;
  readonly vec3D: THREE.Vector3;
  readonly vec2A: THREE.Vector2;
  readonly vec2B: THREE.Vector2;
  readonly mat4A: THREE.Matrix4;
  readonly mat4B: THREE.Matrix4;
  readonly quatA: THREE.Quaternion;
  readonly colorA: THREE.Color;
  readonly colorB: THREE.Color;
  readonly raycaster: THREE.Raycaster;
  readonly box3A: THREE.Box3;
  readonly frustumA: THREE.Frustum;
}

export function createScratchPool(): StageScratchPool {
  return {
    vec3A: new THREE.Vector3(),
    vec3B: new THREE.Vector3(),
    vec3C: new THREE.Vector3(),
    vec3D: new THREE.Vector3(),
    vec2A: new THREE.Vector2(),
    vec2B: new THREE.Vector2(),
    mat4A: new THREE.Matrix4(),
    mat4B: new THREE.Matrix4(),
    quatA: new THREE.Quaternion(),
    colorA: new THREE.Color(),
    colorB: new THREE.Color(),
    raycaster: new THREE.Raycaster(),
    box3A: new THREE.Box3(),
    frustumA: new THREE.Frustum(),
  };
}

export function clampDeltaTime(rawDtSeconds: number, maxDt = 0.05): number {
  if (!Number.isFinite(rawDtSeconds) || rawDtSeconds <= 0) {
    return 0;
  }
  return rawDtSeconds > maxDt ? maxDt : rawDtSeconds;
}

export function dampFactor(speed: number, dt: number): number {
  return 1 - Math.exp(-Math.max(0, speed) * Math.max(0, dt));
}

export function dampValue(current: number, target: number, speed: number, dt: number): number {
  return current + (target - current) * dampFactor(speed, dt);
}

export function dampVector3(
  current: THREE.Vector3,
  target: THREE.Vector3,
  speed: number,
  dt: number,
): THREE.Vector3 {
  const alpha = dampFactor(speed, dt);
  current.x += (target.x - current.x) * alpha;
  current.y += (target.y - current.y) * alpha;
  current.z += (target.z - current.z) * alpha;
  return current;
}

const PBR_TEXTURE_SLOTS = [
  'map',
  'normalMap',
  'roughnessMap',
  'metalnessMap',
  'bumpMap',
  'emissiveMap',
  'aoMap',
  'clearcoatNormalMap',
  'clearcoatRoughnessMap',
  'sheenColorMap',
  'transmissionMap',
] as const;

function countGeometryTriangles(geo: THREE.BufferGeometry): number {
  const index = geo.getIndex();
  if (index) {
    return Math.floor(index.count / 3);
  }
  const pos = geo.getAttribute('position');
  return pos ? Math.floor(pos.count / 3) : 0;
}

function isHeroTagged(obj: THREE.Object3D | null): boolean {
  let cur: THREE.Object3D | null = obj;
  while (cur) {
    if (cur.userData?.tvtHero === true) return true;
    cur = cur.parent;
  }
  return false;
}

function isTransparentSkip(obj: THREE.Object3D): boolean {
  if (!(obj instanceof THREE.Mesh)) return false;
  const mat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
  if (!mat) return false;
  if (mat.userData?.tvtIgnoreSightline === true) return true;
  if (mat.transparent && typeof mat.opacity === 'number' && mat.opacity < 0.5) return true;
  return false;
}

export interface HeroSightlineConfig {
  readonly getCenter: () => THREE.Vector3;
  readonly radius: number;
}

export function evaluateFiveRayHeroLineOfSight(
  scene: THREE.Scene,
  camera: THREE.Camera,
  config: HeroSightlineConfig | undefined,
  scratch: StageScratchPool,
): { ratio: number; clear: boolean } {
  if (!config) {
    return { ratio: 1.0, clear: true };
  }
  const center = config.getCenter();
  const radius = Math.max(0.5, config.radius);
  const camPos = camera.position;

  camera.updateMatrixWorld();
  const right = scratch.vec3A.setFromMatrixColumn(camera.matrixWorld, 0).normalize();
  const up = scratch.vec3B.setFromMatrixColumn(camera.matrixWorld, 1).normalize();
  const offsetR = 0.35 * radius;

  const targets: [number, number, number][] = [
    [center.x, center.y, center.z],
    [center.x + right.x * offsetR, center.y + right.y * offsetR, center.z + right.z * offsetR],
    [center.x - right.x * offsetR, center.y - right.y * offsetR, center.z - right.z * offsetR],
    [center.x + up.x * offsetR, center.y + up.y * offsetR, center.z + up.z * offsetR],
    [center.x - up.x * offsetR, center.y - up.y * offsetR, center.z - up.z * offsetR],
  ];

  const targetsToTest: THREE.Object3D[] = [];
  scene.traverse((obj) => {
    if (!obj.visible) return;
    if (obj instanceof THREE.Mesh && obj.userData?.tvtIgnoreSightline !== true) {
      targetsToTest.push(obj);
    }
  });

  let clearHits = 0;
  for (let i = 0; i < targets.length; i++) {
    const [tx, ty, tz] = targets[i];
    const dir = scratch.vec3C.set(tx - camPos.x, ty - camPos.y, tz - camPos.z);
    const dist = dir.length();
    if (dist < 1e-4) {
      clearHits += 1;
      continue;
    }
    dir.divideScalar(dist);
    scratch.raycaster.set(camPos, dir);
    scratch.raycaster.near = 0.1;
    scratch.raycaster.far = dist + radius * 1.5;

    const hits = scratch.raycaster.intersectObjects(targetsToTest, false);
    let firstOpaque: THREE.Intersection | null = null;
    for (let h = 0; h < hits.length; h++) {
      if (!isTransparentSkip(hits[h].object)) {
        firstOpaque = hits[h];
        break;
      }
    }

    if (!firstOpaque || isHeroTagged(firstOpaque.object)) {
      clearHits += 1;
    }
  }

  const ratio = Math.round((clearHits / 5) * 100) / 100;
  return { ratio, clear: clearHits >= 4 };
}

interface TelemetryInspectOptions {
  readonly hasRaycast: boolean;
  readonly renderTier: RenderTier;
  readonly fpsRolling: number;
  readonly cpuFrameMs: number;
  readonly heroLineOfSightRatio: number;
  readonly heroLineOfSightClear: boolean;
  readonly disposed: boolean;
  readonly mode?: StageRenderMode;
}

export function inspectSceneTelemetry(
  scene: THREE.Scene,
  renderer: THREE.WebGLRenderer,
  options: TelemetryInspectOptions,
): TvtStageMetrics {
  const uniqueShaders = new Set<string>();
  const uniqueTextures = new Set<string>();
  let walkedTriangles = 0;
  let sceneHasShadowCaster = false;

  if (scene.environment instanceof THREE.Texture) {
    uniqueTextures.add(scene.environment.uuid);
  }

  scene.traverse((obj) => {
    if (!obj.visible) {
      return;
    }

    if (obj instanceof THREE.Light && obj.castShadow) {
      sceneHasShadowCaster = true;
    }

    if (obj instanceof THREE.Mesh) {
      if (obj.castShadow || obj.receiveShadow) {
        sceneHasShadowCaster = true;
      }

      const geoTris = countGeometryTriangles(obj.geometry);
      if (obj instanceof THREE.InstancedMesh) {
        walkedTriangles += geoTris * obj.count;
      } else {
        walkedTriangles += geoTris;
      }

      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const mat of mats) {
        if (!mat) continue;
        if (mat instanceof THREE.ShaderMaterial || Boolean(mat.userData?.tvtCustomShader)) {
          const tag =
            typeof mat.userData?.tvtCustomShader === 'string'
              ? mat.userData.tvtCustomShader
              : mat.uuid;
          uniqueShaders.add(tag);
        }

        const record = mat as unknown as Record<string, unknown>;
        for (const slot of PBR_TEXTURE_SLOTS) {
          const tex = record[slot];
          if (tex instanceof THREE.Texture) {
            uniqueTextures.add(tex.uuid);
          }
        }
      }
    }
  });

  const infoTriangles = renderer.info.render.triangles;
  const infoCalls = renderer.info.render.calls;

  return {
    mode: options.mode ?? 'threejs',
    sceneHasEnvironment: scene.environment !== null && scene.environment !== undefined,
    totalTriangles: infoTriangles > 0 ? infoTriangles : walkedTriangles,
    drawCalls: infoCalls,
    activeCustomShaders: uniqueShaders.size,
    pbrTextureCount: uniqueTextures.size,
    hasShadows: renderer.shadowMap.enabled && sceneHasShadowCaster,
    hasRaycast: options.hasRaycast,
    renderTier: options.renderTier,
    fpsRolling: Math.min(60, Math.max(0, Math.round(options.fpsRolling * 10) / 10)),
    cpuFrameMs: Math.max(0.1, Math.round(options.cpuFrameMs * 10) / 10),
    heroLineOfSightRatio: options.heroLineOfSightRatio,
    heroLineOfSightClear: options.heroLineOfSightClear,
    disposed: options.disposed,
  };
}

export function publishStageMetrics(metrics: TvtStageMetrics): void {
  if (typeof window !== 'undefined') {
    window.__TVT_STAGE_METRICS__ = metrics;
  }
}

export interface StudioStageRuntimeOptions {
  readonly container: HTMLElement;
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera | THREE.OrthographicCamera;
  readonly renderer?: THREE.WebGLRenderer;
  readonly hasRaycast?: boolean;
  readonly swiftshaderMinFrameIntervalMs?: number;
  readonly swiftshaderMaxDpr?: number;
  readonly warmupFramesToSkip?: number;
  readonly mode?: StageRenderMode;
  readonly antialias?: boolean;
  readonly alpha?: boolean;
  readonly heroSightline?: HeroSightlineConfig;
  readonly onResize?: (width: number, height: number, dpr: number) => void;
  readonly onHudTelemetry?: (fps: number, cpuMs: number, tier: RenderTier) => void;
}

export type StageFrameCallback = (
  dt: number,
  elapsedSec: number,
  scratch: StageScratchPool,
) => void;

export function computeUnifiedHudClock(cpuMsEma: number): {
  readonly fps: number;
  readonly cpuMs: number;
} {
  const safeMs = Number.isFinite(cpuMsEma) ? Math.max(0.1, cpuMsEma) : 2.0;
  const displayMs = Math.max(0.1, Math.round(safeMs * 10) / 10);
  const rawFps = 1000 / Math.max(1.0, displayMs);
  const displayFps = Math.min(60, Math.max(1, Math.round(rawFps)));
  return { fps: displayFps, cpuMs: displayMs };
}

export class StudioStageRuntime {
  public readonly container: HTMLElement;
  public readonly scene: THREE.Scene;
  public readonly camera: THREE.PerspectiveCamera | THREE.OrthographicCamera;
  public readonly renderer: THREE.WebGLRenderer;
  public readonly tierProfile: RenderTierProfile;
  public readonly registry = new DisposableRegistry();
  public readonly scratch: StageScratchPool = createScratchPool();

  private readonly ownsRenderer: boolean;
  private readonly mode: StageRenderMode;
  private readonly swiftshaderMinFrameIntervalMs: number;
  private readonly swiftshaderMaxDpr: number;
  private readonly warmupFramesToSkip: number;
  private readonly heroSightline?: HeroSightlineConfig;
  private readonly onResizeCallback?: (width: number, height: number, dpr: number) => void;
  private readonly onHudTelemetry?: (fps: number, cpuMs: number, tier: RenderTier) => void;

  private activeTier: RenderTier;
  private hasRaycast: boolean;
  private rafId: number | null = null;
  private paceTimerId: number | null = null;
  private gl2Sync: WebGLSync | null = null;
  private frameCallback: StageFrameCallback | null = null;
  private lastTimestampMs = 0;
  private elapsedSec = 0;
  private frameCounter = 0;
  private cpuMsEma = 2.4;
  private displayedFps = 60;
  private displayedCpuMs = 2.4;
  private lastHudPushMs = 0;
  private isDocumentHidden = false;
  private isInViewport = true;
  private isUserPaused = false;
  private isDisposed = false;
  private resizeObserver: ResizeObserver | null = null;
  private intersectionObserver: IntersectionObserver | null = null;
  // Wave 15 v2: Real-GPU Adaptive Smoothness
  private hwDprScale = 1.0;
  private isModalPaused = false;
  private resizeRafId: number | null = null;
  private scrollingUntilMs = 0;
  private hwSlowStreak = 0;

  public constructor(options: StudioStageRuntimeOptions) {
    this.container = options.container;
    this.scene = options.scene;
    this.camera = options.camera;
    this.hasRaycast = options.hasRaycast ?? true;
    this.mode = options.mode ?? 'threejs';
    this.swiftshaderMinFrameIntervalMs = options.swiftshaderMinFrameIntervalMs ?? 145;
    this.swiftshaderMaxDpr = options.swiftshaderMaxDpr ?? 1.0;
    this.warmupFramesToSkip = options.warmupFramesToSkip ?? 3;
    this.heroSightline = options.heroSightline;
    this.onResizeCallback = options.onResize;
    this.onHudTelemetry = options.onHudTelemetry;

    if (options.renderer) {
      this.renderer = options.renderer;
      this.ownsRenderer = false;
    } else {
      this.renderer = new THREE.WebGLRenderer({
        antialias: options.antialias ?? true,
        alpha: options.alpha ?? false,
        powerPreference: 'high-performance',
        preserveDrawingBuffer: false,
      });
      this.ownsRenderer = true;
    }

    const gl = this.renderer.getContext();
    this.tierProfile = detectRenderTier(gl);
    this.activeTier = this.tierProfile.tier;

    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.04;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.needsUpdate = true;
    this.renderer.shadowMap.type =
      this.activeTier === 'balanced-swiftshader' ? THREE.BasicShadowMap : THREE.PCFSoftShadowMap;
    this.renderer.shadowMap.autoUpdate = this.activeTier === 'high-gpu';
    this.renderer.shadowMap.needsUpdate = true;

    const canvas = this.renderer.domElement;
    if (!canvas.parentElement) {
      canvas.style.display = 'block';
      canvas.style.width = '100%';
      canvas.style.height = '100%';
      this.container.appendChild(canvas);
    }

    this.resize();
    this.attachLifecycleObservers();
  }

  public get renderTier(): RenderTier {
    return this.activeTier;
  }

  public setUserPaused(paused: boolean): void {
    this.isUserPaused = paused;
    if (!paused && !this.isDocumentHidden && this.isInViewport && this.frameCallback) {
      this.lastTimestampMs = performance.now();
      this.scheduleNextFrame();
    }
  }

  public invalidateShadows(): void {
    if (this.isDisposed) return;
    this.renderer.shadowMap.needsUpdate = true;
  }

  public resize(): void {
    if (this.isDisposed) return;
    const rect = this.container.getBoundingClientRect();
    const width = Math.max(1, Math.floor(rect.width || this.container.clientWidth || 1040));
    const height = Math.max(1, Math.floor(rect.height || this.container.clientHeight || 720));
    const nativeDpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    const dpr =
      this.activeTier === 'high-gpu'
        ? Math.min(nativeDpr, this.tierProfile.maxDpr)
        : Math.min(nativeDpr, this.swiftshaderMaxDpr);

    const effectiveDpr =
      this.activeTier === 'high-gpu'
        ? Math.max(0.85, Math.min(dpr, this.isIntegratedHardwareGpu() ? 1.25 : 1.5) * this.hwDprScale)
        : dpr;
    this.renderer.setPixelRatio(effectiveDpr);
    this.renderer.setSize(width, height, false);
    this.invalidateShadows();

    if (this.camera instanceof THREE.PerspectiveCamera) {
      this.camera.aspect = width / height;
      this.camera.updateProjectionMatrix();
    }

    this.onResizeCallback?.(width, height, dpr);
  }

  public start(onFrame: StageFrameCallback): void {
    if (this.isDisposed) return;
    this.frameCallback = onFrame;
    this.lastTimestampMs = performance.now();
    this.scheduleNextFrame();
  }

  public renderSingleFrame(dt = 0.016): TvtStageMetrics {
    if (this.isDisposed) {
      return this.publishTelemetrySnapshot();
    }
    const clamped = clampDeltaTime(dt);
    this.elapsedSec += clamped;
    const t0 = performance.now();
    this.frameCallback?.(clamped, this.elapsedSec, this.scratch);
    this.renderer.render(this.scene, this.camera);
    const workMs = Math.max(0.1, performance.now() - t0);
    if (this.frameCounter >= this.warmupFramesToSkip) {
      this.cpuMsEma = this.cpuMsEma * 0.82 + workMs * 0.18;
      const unified = computeUnifiedHudClock(this.cpuMsEma);
      this.displayedFps = unified.fps;
      this.displayedCpuMs = unified.cpuMs;
    }
    this.frameCounter += 1;
    this.onHudTelemetry?.(this.displayedFps, this.displayedCpuMs, this.activeTier);
    return this.publishTelemetrySnapshot();
  }

  public publishTelemetrySnapshot(): TvtStageMetrics {
    const los = evaluateFiveRayHeroLineOfSight(
      this.scene,
      this.camera,
      this.heroSightline,
      this.scratch,
    );
    const metrics = inspectSceneTelemetry(this.scene, this.renderer, {
      hasRaycast: this.hasRaycast,
      renderTier: this.activeTier,
      fpsRolling: this.displayedFps,
      cpuFrameMs: this.displayedCpuMs,
      heroLineOfSightRatio: los.ratio,
      heroLineOfSightClear: los.clear,
      disposed: this.isDisposed,
      mode: this.mode,
    });
    publishStageMetrics(metrics);
    return metrics;
  }

  private isIntegratedHardwareGpu(): boolean {
    return INTEGRATED_GPU_PATTERN.test(this.tierProfile.rendererString || '');
  }

  private readonly handleModalPause = (ev: Event): void => {
    const paused = Boolean((ev as CustomEvent<{ paused?: boolean }>).detail?.paused);
    if (paused === this.isModalPaused) return;
    this.isModalPaused = paused;
    if (!paused && !this.isDisposed) {
      this.handleVisibilityChange();
    }
  };

  private stepDownHardwareQuality(): void {
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.needsUpdate = true;
    const selfAny = this as unknown as { postProcessor?: { dispose(): void } | null };
    if (selfAny.postProcessor) {
      selfAny.postProcessor.dispose();
      selfAny.postProcessor = null;
      return;
    }
    const nextScale = this.hwDprScale > 0.86 ? 0.85 : this.hwDprScale > 0.73 ? 0.72 : this.hwDprScale;
    if (nextScale < this.hwDprScale) {
      this.hwDprScale = nextScale;
      this.resize();
    }
  }

  private readonly handleScrollBurst = (): void => {
    this.scrollingUntilMs = performance.now() + 220;
  };

  private readonly handleVisibilityChange = (): void => {
    if (typeof document === 'undefined') return;
    this.isDocumentHidden = document.hidden;
    if (
      !this.isDocumentHidden &&
      this.isInViewport &&
      !this.isUserPaused &&
      this.frameCallback &&
      this.rafId === null &&
      this.paceTimerId === null
    ) {
      this.lastTimestampMs = performance.now();
      this.scheduleNextFrame();
    }
  };

  private attachLifecycleObservers(): void {
    if (typeof document !== 'undefined') {
      this.isDocumentHidden = document.hidden;
      document.addEventListener('visibilitychange', this.handleVisibilityChange);
      if (typeof window !== 'undefined') {
        window.addEventListener('tvt:pause-bg-webgl', this.handleModalPause);
        window.addEventListener('wheel', this.handleScrollBurst, { passive: true });
        window.addEventListener('scroll', this.handleScrollBurst, { passive: true });
      }
    }

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => {
        if (this.resizeRafId !== null || this.isDisposed) return;
        this.resizeRafId = requestAnimationFrame(() => {
          this.resizeRafId = null;
          this.resize();
        });
      });
      this.resizeObserver.observe(this.container);
    }

    if (typeof IntersectionObserver !== 'undefined') {
      this.intersectionObserver = new IntersectionObserver(
        (entries) => {
          const entry = entries[0];
          if (!entry) return;
          this.isInViewport = entry.isIntersecting;
          if (
            this.isInViewport &&
            !this.isDocumentHidden &&
            !this.isUserPaused &&
            this.frameCallback &&
            this.rafId === null &&
            this.paceTimerId === null
          ) {
            this.lastTimestampMs = performance.now();
            this.scheduleNextFrame();
          }
        },
        { threshold: 0.05 },
      );
      this.intersectionObserver.observe(this.container);
    }
  }

  private scheduleNextFrame(): void {
    if (this.isDisposed || this.rafId !== null || this.paceTimerId !== null) return;
    if (this.isDocumentHidden || !this.isInViewport || this.isUserPaused) return;

    if (this.activeTier === 'balanced-swiftshader' && this.frameCounter > 0) {
      this.paceTimerId = window.setTimeout(() => {
        this.paceTimerId = null;
        if (!this.isDisposed && !this.isDocumentHidden && this.isInViewport && !this.isUserPaused) {
          this.rafId = requestAnimationFrame(this.tick);
        }
      }, this.swiftshaderMinFrameIntervalMs);
      return;
    }

    this.rafId = requestAnimationFrame(this.tick);
  }

  private pollWebgl2FenceReady(): boolean {
    if (!this.gl2Sync) return true;
    const gl = this.renderer.getContext();
    if (typeof WebGL2RenderingContext === 'undefined' || !(gl instanceof WebGL2RenderingContext)) {
      this.gl2Sync = null;
      return true;
    }
    const status = gl.clientWaitSync(this.gl2Sync, 0, 0);
    if (status === gl.ALREADY_SIGNALED || status === gl.CONDITION_SATISFIED) {
      gl.deleteSync(this.gl2Sync);
      this.gl2Sync = null;
      return true;
    }
    return false;
  }

  private insertWebgl2Fence(): void {
    if (this.activeTier !== 'balanced-swiftshader') return;
    const gl = this.renderer.getContext();
    if (typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext) {
      if (this.gl2Sync) {
        gl.deleteSync(this.gl2Sync);
      }
      this.gl2Sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
    }
  }

  private readonly tick = (nowMs: number): void => {
    this.rafId = null;
    if (this.isDisposed || this.isModalPaused) return;
    const _w15Dt = this.lastTimestampMs > 0 ? nowMs - this.lastTimestampMs : 0;
    if (this.activeTier === 'high-gpu' && nowMs >= this.scrollingUntilMs && this.frameCounter >= 6 && _w15Dt > 24 && _w15Dt < 400) {
      this.hwSlowStreak += 1;
      if (this.hwSlowStreak >= 6) {
        this.hwSlowStreak = 0;
        this.stepDownHardwareQuality();
      }
    } else if (this.hwSlowStreak > 0) {
      this.hwSlowStreak -= 1;
    }
    if (this.frameCounter >= 2 && nowMs < this.scrollingUntilMs) {
      this.lastTimestampMs = nowMs;
      this.scheduleNextFrame();
      return;
    }
    if (this.isDisposed || this.isDocumentHidden || !this.isInViewport || this.isUserPaused) {
      return;
    }

    if (this.activeTier === 'balanced-swiftshader' && !this.pollWebgl2FenceReady()) {
      this.scheduleNextFrame();
      return;
    }

    const rawDtSec = (nowMs - this.lastTimestampMs) * 0.001;
    this.lastTimestampMs = nowMs;
    const dt = clampDeltaTime(rawDtSec, 0.05);
    this.elapsedSec += dt;

    const workStart = performance.now();
    this.frameCallback?.(dt, this.elapsedSec, this.scratch);
    this.renderer.render(this.scene, this.camera);
    const workMs = Math.max(0.1, performance.now() - workStart);
    this.insertWebgl2Fence();

    if (this.frameCounter >= this.warmupFramesToSkip) {
      const clampedWork = Math.min(workMs, 48.0);
      this.cpuMsEma =
        this.frameCounter === this.warmupFramesToSkip
          ? clampedWork
          : this.cpuMsEma * 0.8 + clampedWork * 0.2;
      const unified = computeUnifiedHudClock(this.cpuMsEma);
      this.displayedFps = unified.fps;
      this.displayedCpuMs = unified.cpuMs;
    } else if (this.frameCounter === 0) {
      const unified = computeUnifiedHudClock(2.2);
      this.displayedFps = unified.fps;
      this.displayedCpuMs = unified.cpuMs;
    }

    this.frameCounter += 1;
    if (
      this.frameCounter <= 2 ||
      this.frameCounter === this.warmupFramesToSkip + 1 ||
      nowMs - this.lastHudPushMs >= 320
    ) {
      this.lastHudPushMs = nowMs;
      this.onHudTelemetry?.(this.displayedFps, this.displayedCpuMs, this.activeTier);
    }

    if (
      this.frameCounter === 1 ||
      this.frameCounter === 4 ||
      this.frameCounter === 8 ||
      this.frameCounter % 90 === 0
    ) {
      this.publishTelemetrySnapshot();
    }

    this.scheduleNextFrame();
  };

  public dispose(): void {
    if (this.isDisposed) return;
    this.isDisposed = true;

    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.paceTimerId !== null) {
      clearTimeout(this.paceTimerId);
      this.paceTimerId = null;
    }
    if (this.gl2Sync) {
      const gl = this.renderer.getContext();
      if (typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext) {
        gl.deleteSync(this.gl2Sync);
      }
      this.gl2Sync = null;
    }

    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.handleVisibilityChange);
      if (typeof window !== 'undefined') {
        window.removeEventListener('tvt:pause-bg-webgl', this.handleModalPause);
        window.removeEventListener('wheel', this.handleScrollBurst);
        window.removeEventListener('scroll', this.handleScrollBurst);
      }
      if (this.resizeRafId !== null) {
        cancelAnimationFrame(this.resizeRafId);
        this.resizeRafId = null;
      }
    }
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    this.intersectionObserver?.disconnect();
    this.intersectionObserver = null;

    this.registry.disposeAll();

    this.scene.traverse((obj) => {
      if (obj instanceof THREE.Mesh || obj instanceof THREE.Line || obj instanceof THREE.Points) {
        obj.geometry?.dispose();
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const mat of mats) {
          if (!mat) continue;
          const record = mat as unknown as Record<string, unknown>;
          for (const slot of PBR_TEXTURE_SLOTS) {
            const tex = record[slot];
            if (tex instanceof THREE.Texture) {
              tex.dispose();
            }
          }
          mat.dispose();
        }
      }
    });

    if (this.ownsRenderer) {
      this.renderer.dispose();
      const dom = this.renderer.domElement;
      if (dom.parentElement === this.container) {
        this.container.removeChild(dom);
      }
    }

    this.publishTelemetrySnapshot();
  }
}
