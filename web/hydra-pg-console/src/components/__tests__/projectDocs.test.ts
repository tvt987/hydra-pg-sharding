import { describe, expect, it } from "vitest";
import {
  extractMarkdownToc,
  parseMarkdownBlocks,
  PROJECT_DOCS,
} from "../ProjectDocsDrawer";
import drawerSrc from "../ProjectDocsDrawer.tsx?raw";

const FORBIDDEN_EMOJI_OR_DINGBAT_RE = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
const FORBIDDEN_HTML_INJECTION_RE =
  /<\s*(script|iframe|object|embed|svg|img|style|link)\b|on(error|load|click)\s*=|javascript:/i;

describe("Wave 18 Project Documentation Dossier & Embedded Docs Reader", () => {
  it("loads all 4 standalone markdown docs non-empty with ordered indices 0..3", () => {
    expect(PROJECT_DOCS).toHaveLength(4);
    expect(PROJECT_DOCS.map((d) => d.index)).toEqual([0, 1, 2, 3]);
    expect(PROJECT_DOCS.map((d) => d.filename)).toEqual([
      "docs/01-project-overview.md",
      "docs/02-user-guide.md",
      "docs/03-tech-architecture.md",
      "docs/04-engineering-skills.md",
    ]);

    for (const doc of PROJECT_DOCS) {
      expect(doc.raw.trim().length).toBeGreaterThan(4000);
      expect(doc.tabLabelVi.length).toBeGreaterThan(3);
      expect(doc.tabLabelEn.length).toBeGreaterThan(3);
    }
  });

  it("verifies each doc contains required domain sections grounded in hydra-pg-sharding", () => {
    const [overview, guide, arch, skills] = PROJECT_DOCS;

    // 01 Project Overview
    expect(overview.raw).toContain("HYDRA PG v3.0");
    expect(overview.raw).toContain(".NET 10");
    expect(overview.raw).toContain("golden_vectors.json");
    expect(overview.raw).toContain("pgoutput");
    expect(overview.raw).toContain("shard-03");
    expect(overview.raw).toContain("Brass Shard-Splitter");
    expect(overview.raw).toContain("Autovacuum Sweeper");
    for (const doc of PROJECT_DOCS) {
      expect(doc.raw).not.toMatch(/Principal Database Architect|Principal DBA|Kiến Trúc Sư DBA/i);
    }

    // 02 User Guide
    expect(guide.raw).toContain("steady_oltp");
    expect(guide.raw).toContain("hotspot_skew");
    expect(guide.raw).toContain("online_split");
    expect(guide.raw).toContain("balanced_ring");
    expect(guide.raw).toContain("Ring Hero");
    expect(guide.raw).toContain("synchronous_commit");
    expect(guide.raw).toContain("EXPLAIN (ANALYZE, BUFFERS, VERBOSE)");

    // 03 Tech Architecture
    expect(arch.raw).toContain("React ^18.3.1");
    expect(arch.raw).toContain("Three.js ^0.176.0");
    expect(arch.raw).toContain("MvccBloatStrataGLSL");
    expect(arch.raw).toContain("PacketStreamBusGLSL");
    expect(arch.raw).toContain("InstancedMesh");
    expect(arch.raw).toContain("fenceSync");
    expect(arch.raw).toContain("tvt:pause-bg-webgl");
    expect(arch.raw).toContain("Content Security Policy");

    // 04 Engineering Skills Matrix
    expect(skills.raw).toContain("ConsistentHashRing");
    expect(skills.raw).toContain("Jump Consistent");
    expect(skills.raw).toContain("TwoPhaseCommitEngine");
    expect(skills.raw).toContain("MvccVacuumSimulator");
    expect(skills.raw).toContain("TreatWarningsAsErrors");
    expect(skills.raw).toContain("OWASP");
  });

  it("enforces zero forbidden UI emojis/dingbats and zero HTML injection vectors across all 4 docs", () => {
    for (const doc of PROJECT_DOCS) {
      expect(
        FORBIDDEN_EMOJI_OR_DINGBAT_RE.test(doc.raw),
        `Forbidden emoji/dingbat in ${doc.filename}`,
      ).toBe(false);
      expect(
        FORBIDDEN_HTML_INJECTION_RE.test(doc.raw),
        `Forbidden HTML/JS injection token in ${doc.filename}`,
      ).toBe(false);
    }
  });

  it("parses every standalone markdown file into structured AST blocks and section TOC cleanly", () => {
    for (const doc of PROJECT_DOCS) {
      const blocks = parseMarkdownBlocks(doc.raw);
      const toc = extractMarkdownToc(blocks);

      expect(blocks.length).toBeGreaterThan(10);
      expect(blocks.some((b) => b.type === "heading" && b.level === 1)).toBe(true);
      expect(blocks.some((b) => b.type === "table")).toBe(true);
      expect(toc.length).toBeGreaterThanOrEqual(4);
    }
  });

  it("enforces XSS-proof pure-JSX, zero backdrop-filter, portal, and WebGL pause contracts in ProjectDocsDrawer.tsx", () => {
    expect(drawerSrc).not.toMatch(/dangerouslySetInnerHTML/);
    expect(drawerSrc).not.toMatch(/\binnerHTML\b/);
    expect(drawerSrc).not.toMatch(/\beval\s*\(/);
    expect(drawerSrc).not.toMatch(/backdrop-blur|backdrop-filter/i);
    expect(FORBIDDEN_EMOJI_OR_DINGBAT_RE.test(drawerSrc)).toBe(false);
    expect(drawerSrc).toContain("createPortal");
    expect(drawerSrc).toContain('data-testid="project-docs-drawer"');
    expect(drawerSrc).toContain("project-docs-tab-");
    expect(drawerSrc).toContain("tvt:pause-bg-webgl");
  });
});
