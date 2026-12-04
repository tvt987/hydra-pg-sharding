import { describe, expect, it } from "vitest";
import {
  clampFrameDelta,
  createFpsWindow,
  expDampAlpha,
  isEditableTarget,
  recordFpsFrame,
  resolveStudioShortcut,
  shouldRunRenderLoop,
} from "../utils/studioMotion";
import { TRANSLATIONS } from "../i18n/translations";

function flattenObjectKeys(obj: Record<string, unknown>, prefix = ""): string[] {
  const out: string[] = [];
  for (const [k, v] of Object.entries(obj)) {
    const next = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === "object" && !Array.isArray(v)) {
      out.push(...flattenObjectKeys(v as Record<string, unknown>, next));
    } else {
      out.push(next);
    }
  }
  return out.sort();
}

describe("Wave 9 60/120Hz Shard Ring Lifecycle & VIP Shortcuts (Hydra PG)", () => {
  it("clamps real frame delta to 0.05s and resets to 0 on resume", () => {
    expect(clampFrameDelta(1500, null)).toBe(0);
    expect(clampFrameDelta(1516.67, 1500)).toBeCloseTo(0.01667, 4);
    expect(clampFrameDelta(1508.33, 1500)).toBeCloseTo(0.00833, 4);
    expect(clampFrameDelta(9000, 1500)).toBe(0.05);
    expect(clampFrameDelta(1400, 1500)).toBe(0);
  });

  it("keeps exponential camera & shard-tower damping identical on 60Hz and 120Hz", () => {
    let y60 = 0;
    for (let i = 0; i < 60; i++) y60 += (4 - y60) * expDampAlpha(5.5, 1 / 60);
    let y120 = 0;
    for (let i = 0; i < 120; i++) y120 += (4 - y120) * expDampAlpha(5.5, 1 / 120);
    expect(Math.abs(y60 - y120)).toBeLessThan(1e-5);
  });

  it("pauses rAF on hidden document, off-screen viewport, pause toggle, or reduced motion", () => {
    expect(shouldRunRenderLoop({ hidden: false, inViewport: true, userPaused: false, reducedMotion: false })).toBe(true);
    expect(shouldRunRenderLoop({ hidden: true, inViewport: true, userPaused: false, reducedMotion: false })).toBe(false);
    expect(shouldRunRenderLoop({ hidden: false, inViewport: false, userPaused: false, reducedMotion: false })).toBe(false);
    expect(shouldRunRenderLoop({ hidden: false, inViewport: true, userPaused: true, reducedMotion: false })).toBe(false);
    expect(shouldRunRenderLoop({ hidden: false, inViewport: true, userPaused: false, reducedMotion: true })).toBe(false);
  });

  it("throttles FPS telemetry readout to 500ms windows", () => {
    const win = createFpsWindow(0);
    for (let i = 1; i <= 29; i++) {
      expect(recordFpsFrame(win, i * 16.6667, 500)).toBeNull();
    }
    expect(recordFpsFrame(win, 500, 500)).toBe("60 FPS | 16.7 ms");
  });

  it("routes VIP shortcuts (1-4, Space, R, L, ?) and ignores editable inputs", () => {
    expect(resolveStudioShortcut({ key: "1", target: null }, 4)).toEqual({ type: "tab", index: 0 });
    expect(resolveStudioShortcut({ key: "4", target: null }, 4)).toEqual({ type: "tab", index: 3 });
    expect(resolveStudioShortcut({ key: "5", target: null }, 4)).toBeNull();
    expect(resolveStudioShortcut({ key: " ", code: "Space", target: null }, 4)).toEqual({ type: "togglePlay" });
    expect(resolveStudioShortcut({ key: "r", target: null }, 4)).toEqual({ type: "resetCamera" });
    expect(resolveStudioShortcut({ key: "L", target: null }, 4)).toEqual({ type: "toggleLocale" });
    expect(resolveStudioShortcut({ key: "?", target: null }, 4)).toEqual({ type: "toggleHelp" });
    expect(resolveStudioShortcut({ key: "Escape", target: null }, 4)).toEqual({ type: "closeHelp" });

    expect(isEditableTarget({ tagName: "INPUT" } as unknown as EventTarget)).toBe(true);
    expect(resolveStudioShortcut({ key: "r", target: { tagName: "INPUT" } as unknown as EventTarget }, 4)).toBeNull();
    expect(resolveStudioShortcut({ key: " ", target: { tagName: "TEXTAREA" } as unknown as EventTarget }, 4)).toBeNull();
    expect(resolveStudioShortcut({ key: "l", target: { tagName: "SELECT" } as unknown as EventTarget }, 4)).toBeNull();
    expect(resolveStudioShortcut({ key: "3", target: { isContentEditable: true } as unknown as EventTarget }, 4)).toBeNull();
  });

  it("maintains symmetric EN/VI translation keys and zero emojis", () => {
    const enKeys = flattenObjectKeys(TRANSLATIONS.en as unknown as Record<string, unknown>);
    const viKeys = flattenObjectKeys(TRANSLATIONS.vi as unknown as Record<string, unknown>);
    expect(enKeys).toEqual(viKeys);
    const emojiRe = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
    const raw = JSON.stringify(TRANSLATIONS);
    expect(emojiRe.test(raw)).toBe(false);
  });
});
