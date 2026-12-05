import { describe, expect, it } from "vitest";
import viteCfg from "../../vite.config.ts?raw";
import indexHtml from "../../index.html?raw";
import appSrc from "../App.tsx?raw";
import stageSrc from "../components/HydraAstrolabeStage.tsx?raw";
import runtimeSrc from "../graphics/studioStageRuntime.ts?raw";
import sceneSrc from "../graphics/hydraAstrolabeScene.ts?raw";
import shadersSrc from "../graphics/hydraShaders.ts?raw";
import { computeUnifiedHudClock } from "../graphics/studioStageRuntime";
import { TRANSLATIONS } from "../i18n/translations";

async function readCssSource(): Promise<string> {
  const fsMod = (await import(/* @vite-ignore */ "node:" + "fs")) as {
    readFileSync: (path: string, encoding: string) => string;
  };
  return fsMod.readFileSync("src/index.css", "utf-8");
}

describe("Wave 11 Field-Hardening Rules 1-14 Static & Runtime Contracts", () => {
  it("Rule 5: Vite config uses base './' and normalizes Windows backslash separators", () => {
    expect(viteCfg).toContain('base: "./"');
    expect(viteCfg).toContain('split("\\\\").join("/")');
    expect(viteCfg).toContain("workbench-deep");
    expect(viteCfg).toContain("graphics-aaa");
  });

  it("Rule 10: StudioStageRuntime enforces preserveDrawingBuffer: false and SW shadowMap.autoUpdate = false", () => {
    expect(runtimeSrc).toContain("preserveDrawingBuffer: false");
    expect(runtimeSrc).toContain("shadowAutoUpdate: false");
    expect(runtimeSrc).toContain("fenceSync");
  });

  it("Rule 11: Zero backdrop-blur or backdrop-filter over live WebGL2 canvas", async () => {
    const indexCss = await readCssSource();
    expect(indexCss.length).toBeGreaterThan(200);
    expect(indexCss).not.toMatch(/backdrop-filter\s*:/i);
    expect(appSrc).not.toMatch(/backdrop-blur/i);
    expect(stageSrc).not.toMatch(/backdrop-blur/i);
  });

  it("Rule 12: CSS uses overflow-x: clip only, zero overscroll-behavior: contain on html/body, and zero global smooth scroll", async () => {
    const indexCss = await readCssSource();
    expect(indexCss).toContain("overflow-x: clip");
    expect(indexCss).not.toMatch(/overflow-x:\s*hidden/i);
    expect(indexCss).not.toMatch(/overscroll-behavior:\s*contain/i);
    expect(indexCss).not.toMatch(/scroll-behavior:\s*smooth/i);
  });

  it("Rule 12: 3D canvas wheel handler gates preventDefault strictly behind Ctrl/Meta/Alt modifiers", () => {
    expect(sceneSrc).toMatch(/if\s*\(\s*ev\.ctrlKey\s*\|\|\s*ev\.metaKey\s*\|\|\s*ev\.altKey\s*\)/);
  });

  it("Rule 13: 5-ray Hero Frustum Line-of-Sight evaluator is wired into stage telemetry", () => {
    expect(runtimeSrc).toContain("evaluateFiveRayHeroLineOfSight");
    expect(runtimeSrc).toContain("heroLineOfSightClear");
    expect(runtimeSrc).toContain("heroLineOfSightRatio");
  });

  it("Rule 14: Unified CPU-Work HUD Clock always clamps FPS <= 60, ms >= 0.1, and maintains intra-pill mathematical consistency", () => {
    const samples = [0.01, 0.5, 1.8, 4.2, 16.6, 33.3, 120.0, 354.6, Number.NaN];
    for (const ms of samples) {
      const { fps, cpuMs } = computeUnifiedHudClock(ms);
      expect(fps).toBeGreaterThanOrEqual(1);
      expect(fps).toBeLessThanOrEqual(60);
      expect(cpuMs).toBeGreaterThanOrEqual(0.1);
      const maxAllowed = Math.min(60, Math.ceil(1000 / Math.max(0.1, cpuMs)) + 2);
      expect(fps).toBeLessThanOrEqual(maxAllowed);
    }
  });

  it("OWASP CSP & Zero External CDN: index.html enforces strict CSP without unsafe-eval or external font CDNs", () => {
    expect(indexHtml).toContain('http-equiv="Content-Security-Policy"');
    expect(indexHtml.toLowerCase()).not.toContain("unsafe-eval");
    expect(indexHtml).not.toMatch(/https?:\/\//i);
  });

  it("Bilingual EN/VI studio & wal2pc keys are 100% symmetric and emoji-free", () => {
    expect(Object.keys(TRANSLATIONS.en.studio).sort()).toEqual(
      Object.keys(TRANSLATIONS.vi.studio).sort()
    );
    expect(Object.keys(TRANSLATIONS.en.wal2pc).sort()).toEqual(
      Object.keys(TRANSLATIONS.vi.wal2pc).sort()
    );
    const emojiRe = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
    expect(emojiRe.test(JSON.stringify(TRANSLATIONS))).toBe(false);
  });

  it("Zero-Ellipsis Guard: Hero App and Stage omit CSS truncate class on buttons and headers", () => {
    expect(appSrc).not.toMatch(/\btruncate\b/);
    expect(stageSrc).not.toMatch(/\btruncate\b/);
  });

  it("Squadron 11G Shaders: Hydra shaders export MvccBloatStrataGLSL, PacketStreamBusGLSL & AstrolabeHorizonDomeGLSL", () => {
    expect(shadersSrc).toContain("MvccBloatStrataGLSL");
    expect(shadersSrc).toContain("PacketStreamBusGLSL");
    expect(shadersSrc).toContain("AstrolabeHorizonDomeGLSL");
  });

  it("Squadron 11G 1,024-Vnode Batching: Scene packs 1,024 vnodes into 1 InstancedMesh", () => {
    expect(sceneSrc).toContain("MAX_VNODES_INST = 1024");
    expect(sceneSrc).toContain("new THREE.InstancedMesh(vnodeGeo, vnodeMat, MAX_VNODES_INST)");
  });
});
