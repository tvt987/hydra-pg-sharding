import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import {
  BookOpen,
  Check,
  Copy,
  FileText,
  Layers,
  ListTree,
  ShieldCheck,
  Terminal,
  X,
} from "lucide-react";
import overviewDoc from "../../docs/01-project-overview.md?raw";
import userGuideDoc from "../../docs/02-user-guide.md?raw";
import techArchDoc from "../../docs/03-tech-architecture.md?raw";
import skillsDoc from "../../docs/04-engineering-skills.md?raw";
import type { Lang } from "../i18n/translations";

export interface ProjectDocEntry {
  readonly id: "overview" | "guide" | "architecture" | "skills";
  readonly index: 0 | 1 | 2 | 3;
  readonly filename: string;
  readonly tabLabelVi: string;
  readonly tabLabelEn: string;
  readonly subtitleVi: string;
  readonly subtitleEn: string;
  readonly raw: string;
}

export const PROJECT_DOCS: readonly ProjectDocEntry[] = [
  {
    id: "overview",
    index: 0,
    filename: "docs/01-project-overview.md",
    tabLabelVi: "01 Tổng Quan",
    tabLabelEn: "01 Overview",
    subtitleVi: "Bài toán doanh nghiệp, Living World 3D & ROI",
    subtitleEn: "Enterprise Problem, Living World 3D & ROI",
    raw: overviewDoc,
  },
  {
    id: "guide",
    index: 1,
    filename: "docs/02-user-guide.md",
    tabLabelVi: "02 Hướng Dẫn",
    tabLabelEn: "02 User Guide",
    subtitleVi: "Điều khiển 3D, 4 pha Living Sharding & 5 Lab",
    subtitleEn: "3D Stage Controls, 4 Living Phases & 5 Labs",
    raw: userGuideDoc,
  },
  {
    id: "architecture",
    index: 2,
    filename: "docs/03-tech-architecture.md",
    tabLabelVi: "03 Công Nghệ",
    tabLabelEn: "03 Tech & Arch",
    subtitleVi: ".NET 10 + TS Twin, GLSL 60 FPS & OWASP CSP",
    subtitleEn: ".NET 10 + TS Twin, 60 FPS GLSL & OWASP CSP",
    raw: techArchDoc,
  },
  {
    id: "skills",
    index: 3,
    filename: "docs/04-engineering-skills.md",
    tabLabelVi: "04 Kỹ Năng",
    tabLabelEn: "04 Skills Matrix",
    subtitleVi: "Ma trận năng lực Solution Architect & Bằng chứng",
    subtitleEn: "Solution Architect Competency & Code Evidence",
    raw: skillsDoc,
  },
] as const;

export type MarkdownBlock =
  | { readonly type: "heading"; readonly level: 1 | 2 | 3 | 4; readonly text: string; readonly id: string }
  | { readonly type: "code"; readonly lang: string; readonly content: string }
  | {
      readonly type: "table";
      readonly headers: readonly string[];
      readonly alignments: readonly ("left" | "center" | "right")[];
      readonly rows: readonly (readonly string[])[];
    }
  | { readonly type: "blockquote"; readonly lines: readonly string[] }
  | { readonly type: "ul"; readonly items: readonly string[] }
  | { readonly type: "ol"; readonly items: readonly string[] }
  | { readonly type: "hr" }
  | { readonly type: "paragraph"; readonly text: string };

export interface TocHeading {
  readonly id: string;
  readonly level: 2 | 3;
  readonly text: string;
}

function slugifyHeading(text: string, fallbackIndex: number): string {
  const ascii = text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return ascii ? `doc-sec-${ascii}` : `doc-sec-${fallbackIndex}`;
}

function splitTableRow(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, "").replace(/\|$/, "");
  return trimmed.split("|").map((cell) => cell.trim());
}

function isTableSeparator(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed.includes("|")) return false;
  const cells = splitTableRow(trimmed);
  return cells.length > 0 && cells.every((c) => /^:?-{3,}:?$/.test(c));
}

function parseTableAlignments(line: string): ("left" | "center" | "right")[] {
  return splitTableRow(line).map((cell) => {
    const starts = cell.startsWith(":");
    const ends = cell.endsWith(":");
    if (starts && ends) return "center";
    if (ends) return "right";
    return "left";
  });
}

export function parseMarkdownBlocks(rawContent: string): readonly MarkdownBlock[] {
  const normalized = rawContent.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n");
  const lines = normalized.split("\n");
  const blocks: MarkdownBlock[] = [];
  const usedIds = new Map<string, number>();

  const uniqueHeadingId = (text: string, idx: number): string => {
    const base = slugifyHeading(text, idx);
    const seen = usedIds.get(base) ?? 0;
    usedIds.set(base, seen + 1);
    return seen === 0 ? base : `${base}-${seen}`;
  };

  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    // Fenced code block
    const fenceMatch = /^```([a-zA-Z0-9_-]*)\s*$/.exec(trimmed);
    if (fenceMatch) {
      const lang = fenceMatch[1] || "text";
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !/^```\s*$/.test(lines[i].trim())) {
        codeLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length) i += 1;
      blocks.push({ type: "code", lang, content: codeLines.join("\n") });
      continue;
    }

    // Horizontal rule
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      blocks.push({ type: "hr" });
      i += 1;
      continue;
    }

    // Heading (# to ####)
    const headingMatch = /^(#{1,4})\s+(.+)$/.exec(trimmed);
    if (headingMatch) {
      const level = headingMatch[1].length as 1 | 2 | 3 | 4;
      const text = headingMatch[2].trim();
      blocks.push({
        type: "heading",
        level,
        text,
        id: uniqueHeadingId(text, blocks.length),
      });
      i += 1;
      continue;
    }

    // Table (header + separator + body rows)
    if (trimmed.includes("|") && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
      const headers = splitTableRow(trimmed);
      const alignments = parseTableAlignments(lines[i + 1]);
      const rows: string[][] = [];
      i += 2;
      while (i < lines.length) {
        const rowTrim = lines[i].trim();
        if (!rowTrim || !rowTrim.includes("|")) break;
        rows.push(splitTableRow(rowTrim));
        i += 1;
      }
      blocks.push({ type: "table", headers, alignments, rows });
      continue;
    }

    // Blockquote
    if (trimmed.startsWith(">")) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith(">")) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ""));
        i += 1;
      }
      blocks.push({ type: "blockquote", lines: quoteLines });
      continue;
    }

    // Unordered list
    if (/^[-*]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length) {
        const cur = lines[i];
        const curTrim = cur.trim();
        if (/^[-*]\s+/.test(curTrim)) {
          items.push(curTrim.replace(/^[-*]\s+/, ""));
          i += 1;
        } else if (items.length > 0 && /^\s{2,}\S/.test(cur) && !/^(\d+\.\s+|#|>|```)/.test(curTrim)) {
          items[items.length - 1] = `${items[items.length - 1]} ${curTrim}`;
          i += 1;
        } else {
          break;
        }
      }
      blocks.push({ type: "ul", items });
      continue;
    }

    // Ordered list
    if (/^\d+\.\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length) {
        const cur = lines[i];
        const curTrim = cur.trim();
        if (/^\d+\.\s+/.test(curTrim)) {
          items.push(curTrim.replace(/^\d+\.\s+/, ""));
          i += 1;
        } else if (items.length > 0 && /^\s{2,}\S/.test(cur) && !/^([-*]\s+|#|>|```)/.test(curTrim)) {
          items[items.length - 1] = `${items[items.length - 1]} ${curTrim}`;
          i += 1;
        } else {
          break;
        }
      }
      blocks.push({ type: "ol", items });
      continue;
    }

    // Paragraph
    const paraLines: string[] = [trimmed];
    i += 1;
    while (i < lines.length) {
      const nextTrim = lines[i].trim();
      if (
        !nextTrim ||
        /^(#{1,4}\s+|```|>|[-*]\s+|\d+\.\s+|-{3,}|\*{3,})/.test(nextTrim) ||
        (nextTrim.includes("|") && i + 1 < lines.length && isTableSeparator(lines[i + 1]))
      ) {
        break;
      }
      paraLines.push(nextTrim);
      i += 1;
    }
    blocks.push({ type: "paragraph", text: paraLines.join(" ") });
  }

  return blocks;
}

export function extractMarkdownToc(blocks: readonly MarkdownBlock[]): readonly TocHeading[] {
  const toc: TocHeading[] = [];
  for (const b of blocks) {
    if (b.type === "heading" && (b.level === 2 || b.level === 3)) {
      const cleanText = b.text.replace(/`|\*\*/g, "").trim();
      toc.push({ id: b.id, level: b.level, text: cleanText });
    }
  }
  return toc;
}

function isSafeHref(href: string): boolean {
  const clean = href.trim();
  return (
    clean.startsWith("https://") ||
    clean.startsWith("http://") ||
    clean.startsWith("#") ||
    clean.startsWith("/")
  );
}

function renderInlineMarkdown(text: string, keyPrefix: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  const tokenRe =
    /(`[^`]+`|\*\*[^*]+\*\*|\*[^*]+\*|\[[^\]]+\]\([^)]+\))/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null = tokenRe.exec(text);
  let seq = 0;

  while (match !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }

    const token = match[0];
    const key = `${keyPrefix}-${seq++}`;

    if (token.startsWith("`") && token.endsWith("`")) {
      nodes.push(
        <code
          key={key}
          className="rounded border border-[#DDD6C7] bg-[#F1ECE1] px-1.5 py-0.5 font-mono-tech text-[12px] font-semibold text-[#1E3A8A]"
        >
          {token.slice(1, -1)}
        </code>,
      );
    } else if (token.startsWith("**") && token.endsWith("**")) {
      const inner = token.slice(2, -2);
      nodes.push(
        <strong key={key} className="font-bold text-[#0F172A]">
          {renderInlineMarkdown(inner, `${key}-b`)}
        </strong>,
      );
    } else if (token.startsWith("*") && token.endsWith("*")) {
      const inner = token.slice(1, -1);
      nodes.push(
        <em key={key} className="italic text-[#334155]">
          {renderInlineMarkdown(inner, `${key}-i`)}
        </em>,
      );
    } else if (token.startsWith("[")) {
      const linkMatch = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(token);
      if (linkMatch && isSafeHref(linkMatch[2])) {
        const external = linkMatch[2].startsWith("http");
        nodes.push(
          <a
            key={key}
            href={linkMatch[2]}
            target={external ? "_blank" : undefined}
            rel={external ? "noopener noreferrer" : undefined}
            className="font-semibold text-[#1D4ED8] underline decoration-[#93C5FD] underline-offset-2 transition hover:text-[#1E40AF]"
          >
            {linkMatch[1]}
          </a>,
        );
      } else {
        nodes.push(token);
      }
    }

    lastIndex = match.index + token.length;
    match = tokenRe.exec(text);
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }

  return nodes;
}

interface ProjectDocsDrawerProps {
  readonly open: boolean;
  readonly lang: Lang;
  readonly onClose: () => void;
}

export default function ProjectDocsDrawer({
  open,
  lang,
  onClose,
}: ProjectDocsDrawerProps) {
  const [activeIndex, setActiveIndex] = useState<0 | 1 | 2 | 3>(0);
  const [copied, setCopied] = useState<boolean>(false);
  const contentScrollRef = useRef<HTMLDivElement | null>(null);

  // Pause background WebGL2 rendering while reading docs (0% GPU burn!)
  useEffect(() => {
    if (!open) return;
    window.dispatchEvent(
      new CustomEvent("tvt:pause-bg-webgl", { detail: { paused: true } }),
    );
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") {
        ev.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);

    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = prevOverflow;
      window.dispatchEvent(
        new CustomEvent("tvt:pause-bg-webgl", { detail: { paused: false } }),
      );
    };
  }, [open, onClose]);

  const activeDoc = PROJECT_DOCS[activeIndex];

  const blocks = useMemo(
    () => parseMarkdownBlocks(activeDoc.raw),
    [activeDoc.raw],
  );

  const toc = useMemo(() => extractMarkdownToc(blocks), [blocks]);

  const byteSize = useMemo(
    () => new TextEncoder().encode(activeDoc.raw).length,
    [activeDoc.raw],
  );

  useEffect(() => {
    setCopied(false);
    if (contentScrollRef.current) {
      contentScrollRef.current.scrollTop = 0;
    }
  }, [activeIndex]);

  if (!open || typeof document === "undefined") {
    return null;
  }

  const isVi = lang === "vi";

  const handleCopyMarkdown = async () => {
    try {
      await navigator.clipboard.writeText(activeDoc.raw);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  const handleJumpToSection = (sectionId: string) => {
    const container = contentScrollRef.current;
    if (!container) return;
    const el = container.querySelector<HTMLElement>(`#${sectionId}`);
    if (el) {
      el.scrollIntoView({ block: "start" });
    }
  };

  const tabIcon = (idx: 0 | 1 | 2 | 3) => {
    if (idx === 0) return <BookOpen className="h-3.5 w-3.5 shrink-0" />;
    if (idx === 1) return <Terminal className="h-3.5 w-3.5 shrink-0" />;
    if (idx === 2) return <Layers className="h-3.5 w-3.5 shrink-0" />;
    return <ShieldCheck className="h-3.5 w-3.5 shrink-0" />;
  };

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/65 p-2 sm:p-5"
      onClick={(ev) => {
        if (ev.target === ev.currentTarget) {
          onClose();
        }
      }}
      role="presentation"
    >
      <div
        data-testid="project-docs-drawer"
        role="dialog"
        aria-modal="true"
        aria-labelledby="project-docs-title"
        className="flex h-[min(90vh,860px)] w-full max-w-[1160px] flex-col overflow-hidden rounded-2xl border border-[#CBD5E1] bg-[#FAF7F0] text-[#111827] shadow-2xl"
      >
        {/* Top Engineering Dossier Header */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-[#DDD6C7] bg-[#FCFBF8] px-4 py-3 sm:px-5">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#1D4ED8] text-white">
              <FileText className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2
                  id="project-docs-title"
                  className="text-sm font-bold tracking-tight text-[#0F172A] sm:text-base"
                >
                  {isVi
                    ? "HYDRA PG // Hồ Sơ Tài Liệu Kỹ Thuật"
                    : "HYDRA PG // Engineering Dossier"}
                </h2>
                <span className="rounded border border-[#A7F3D0] bg-[#ECFDF5] px-2 py-0.5 font-mono-tech text-[10px] font-bold text-[#047857] whitespace-nowrap">
                  WEBGL PAUSED · 0% GPU
                </span>
              </div>
              <p className="font-mono-tech text-[11px] text-[#475569]">
                {isVi ? activeDoc.subtitleVi : activeDoc.subtitleEn}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={handleCopyMarkdown}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 font-mono-tech text-xs font-semibold whitespace-nowrap transition ${
                copied
                  ? "border-[#047857] bg-[#ECFDF5] text-[#047857]"
                  : "border-[#D6CFC0] bg-white text-[#1E293B] hover:border-[#1D4ED8] hover:text-[#1D4ED8]"
              }`}
            >
              {copied ? (
                <Check className="h-3.5 w-3.5 shrink-0" />
              ) : (
                <Copy className="h-3.5 w-3.5 shrink-0" />
              )}
              <span>
                {copied
                  ? isVi
                    ? "Đã chép MD"
                    : "Copied MD"
                  : isVi
                    ? "Chép Markdown"
                    : "Copy Markdown"}
              </span>
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label={isVi ? "Đóng tài liệu" : "Close documentation"}
              className="inline-flex items-center gap-1 rounded-lg border border-[#D6CFC0] bg-[#F5F1E7] px-2.5 py-1.5 font-mono-tech text-xs font-bold text-[#1E293B] whitespace-nowrap transition hover:border-[#1D4ED8] hover:bg-white hover:text-[#1D4ED8]"
            >
              <X className="h-3.5 w-3.5 shrink-0" />
              <span>ESC</span>
            </button>
          </div>
        </div>

        {/* 4 Standalone Markdown Document Tabs */}
        <div
          role="tablist"
          aria-label={isVi ? "Danh mục tài liệu dự án" : "Project documentation tabs"}
          className="flex flex-wrap items-center justify-between gap-2 border-b border-[#DDD6C7] bg-[#F5F1E7] px-3 py-2 sm:px-5"
        >
          <div className="flex flex-wrap items-center gap-1.5">
            {PROJECT_DOCS.map((doc) => {
              const selected = activeIndex === doc.index;
              return (
                <button
                  key={doc.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  data-testid={`project-docs-tab-${doc.index}`}
                  onClick={() => setActiveIndex(doc.index)}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 font-mono-tech text-xs font-bold whitespace-nowrap transition ${
                    selected
                      ? "border-[#1D4ED8] bg-[#1D4ED8] text-white"
                      : "border-[#D6CFC0] bg-[#FCFBF8] text-[#334155] hover:border-[#1D4ED8] hover:text-[#1D4ED8]"
                  }`}
                >
                  {tabIcon(doc.index)}
                  <span>{isVi ? doc.tabLabelVi : doc.tabLabelEn}</span>
                </button>
              );
            })}
          </div>

          <span className="hidden rounded-md border border-[#DDD6C7] bg-[#FCFBF8] px-2 py-1 font-mono-tech text-[11px] font-semibold text-[#475569] md:inline-flex">
            {activeDoc.filename} · {(byteSize / 1024).toFixed(1)} KB
          </span>
        </div>

        {/* Main 2-Column Body: Quick Section Jump Rail + Pure React JSX Markdown Viewport */}
        <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[248px_1fr]">
          {/* Quick Section Jump Rail */}
          <aside
            aria-label={isVi ? "Mục lục nhanh" : "Quick section jump"}
            className="hidden min-h-0 flex-col justify-between overflow-y-auto border-r border-[#DDD6C7] bg-[#F5F1E7] p-3.5 lg:flex"
          >
            <div>
              <div className="mb-2.5 flex items-center gap-1.5 font-mono-tech text-[11px] font-bold tracking-wide text-[#1D4ED8] uppercase">
                <ListTree className="h-3.5 w-3.5 shrink-0" />
                <span>{isVi ? "Mục Lục Nhanh" : "Quick Section Jump"}</span>
              </div>
              <nav className="space-y-1">
                {toc.map((heading) => (
                  <button
                    key={heading.id}
                    type="button"
                    onClick={() => handleJumpToSection(heading.id)}
                    className={`block w-full rounded-md px-2 py-1.5 text-left text-xs leading-snug transition hover:bg-white hover:text-[#1D4ED8] ${
                      heading.level === 2
                        ? "font-semibold text-[#1E293B]"
                        : "pl-4 font-normal text-[#475569]"
                    }`}
                  >
                    {heading.text}
                  </button>
                ))}
              </nav>
            </div>

            <div className="mt-4 rounded-xl border border-[#DDD6C7] bg-[#FCFBF8] p-3 font-mono-tech text-[10.5px] text-[#475569]">
              <div className="font-bold text-[#0F172A]">{activeDoc.filename}</div>
              <div className="mt-1">
                {toc.length} {isVi ? "đề mục" : "sections"} ·{" "}
                {byteSize.toLocaleString()} bytes
              </div>
              <div className="mt-1 text-[#047857]">
                Pure JSX · Zero Raw HTML · VI/EN
              </div>
            </div>
          </aside>

          {/* Document Viewport */}
          <div
            ref={contentScrollRef}
            className="min-h-0 overflow-y-auto bg-[#FCFBF8] px-4 py-5 sm:px-7 sm:py-6"
          >
            {/* Mobile Compact Section Jump Strip */}
            {toc.length > 0 && (
              <div className="mb-4 flex flex-wrap gap-1.5 rounded-xl border border-[#DDD6C7] bg-[#F5F1E7] p-2 lg:hidden">
                {toc
                  .filter((h) => h.level === 2)
                  .map((heading) => (
                    <button
                      key={heading.id}
                      type="button"
                      onClick={() => handleJumpToSection(heading.id)}
                      className="rounded-md border border-[#D6CFC0] bg-white px-2 py-1 font-mono-tech text-[11px] font-semibold text-[#1E293B] hover:border-[#1D4ED8] hover:text-[#1D4ED8]"
                    >
                      {heading.text}
                    </button>
                  ))}
              </div>
            )}

            <article className="mx-auto max-w-[820px] space-y-4 text-[14px] leading-relaxed text-[#1F2937]">
              {blocks.map((block, bIdx) => {
                const key = `b-${activeDoc.id}-${bIdx}`;
                switch (block.type) {
                  case "heading": {
                    if (block.level === 1) {
                      return (
                        <h1
                          key={key}
                          id={block.id}
                          className="border-b-2 border-[#1D4ED8]/25 pb-2.5 text-xl font-extrabold tracking-tight text-[#0F172A] sm:text-2xl"
                        >
                          {renderInlineMarkdown(block.text, key)}
                        </h1>
                      );
                    }
                    if (block.level === 2) {
                      return (
                        <h2
                          key={key}
                          id={block.id}
                          className="mt-7 border-b border-[#DDD6C7] pb-1.5 text-base font-bold tracking-tight text-[#1D4ED8] sm:text-lg"
                        >
                          {renderInlineMarkdown(block.text, key)}
                        </h2>
                      );
                    }
                    if (block.level === 3) {
                      return (
                        <h3
                          key={key}
                          id={block.id}
                          className="mt-4 text-[15px] font-bold text-[#0F172A]"
                        >
                          {renderInlineMarkdown(block.text, key)}
                        </h3>
                      );
                    }
                    return (
                      <h4
                        key={key}
                        id={block.id}
                        className="mt-3 font-mono-tech text-xs font-bold tracking-wide text-[#334155] uppercase"
                      >
                        {renderInlineMarkdown(block.text, key)}
                      </h4>
                    );
                  }

                  case "hr":
                    return <hr key={key} className="my-5 border-[#DDD6C7]" />;

                  case "blockquote":
                    return (
                      <blockquote
                        key={key}
                        className="rounded-r-xl border-l-4 border-[#1D4ED8] bg-[#EFF6FF] px-4 py-2.5 text-[13px] text-[#1E3A8A]"
                      >
                        {block.lines.map((line, lIdx) => (
                          <p key={`${key}-q-${lIdx}`} className={lIdx > 0 ? "mt-1" : ""}>
                            {renderInlineMarkdown(line, `${key}-q-${lIdx}`)}
                          </p>
                        ))}
                      </blockquote>
                    );

                  case "code":
                    return (
                      <div
                        key={key}
                        className="overflow-hidden rounded-xl border border-[#1E293B] bg-[#0F172A]"
                      >
                        <div className="flex items-center justify-between border-b border-[#1E293B] bg-[#1E293B] px-3 py-1 font-mono-tech text-[10.5px] font-bold tracking-wide text-[#93C5FD] uppercase">
                          <span>{block.lang}</span>
                          <span>HYDRA PG</span>
                        </div>
                        <pre className="overflow-x-auto p-3.5 font-mono-tech text-[12px] leading-relaxed text-[#E2E8F0]">
                          <code>{block.content}</code>
                        </pre>
                      </div>
                    );

                  case "table":
                    return (
                      <div
                        key={key}
                        className="overflow-x-auto rounded-xl border border-[#DDD6C7] bg-white"
                      >
                        <table className="w-full border-collapse text-left text-[12.5px]">
                          <thead>
                            <tr className="border-b border-[#DDD6C7] bg-[#F5F1E7] font-mono-tech text-[11px] font-bold text-[#0F172A]">
                              {block.headers.map((head, hIdx) => (
                                <th
                                  key={`${key}-th-${hIdx}`}
                                  style={{ textAlign: block.alignments[hIdx] ?? "left" }}
                                  className="px-3 py-2"
                                >
                                  {renderInlineMarkdown(head, `${key}-th-${hIdx}`)}
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {block.rows.map((row, rIdx) => (
                              <tr
                                key={`${key}-tr-${rIdx}`}
                                className={`border-b border-[#EDE7DA] last:border-b-0 ${
                                  rIdx % 2 === 1 ? "bg-[#FAF7F0]/65" : "bg-white"
                                }`}
                              >
                                {row.map((cell, cIdx) => (
                                  <td
                                    key={`${key}-td-${rIdx}-${cIdx}`}
                                    style={{ textAlign: block.alignments[cIdx] ?? "left" }}
                                    className="px-3 py-2 align-top text-[#1F2937]"
                                  >
                                    {renderInlineMarkdown(
                                      cell,
                                      `${key}-td-${rIdx}-${cIdx}`,
                                    )}
                                  </td>
                                ))}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    );

                  case "ul":
                    return (
                      <ul
                        key={key}
                        className="list-disc space-y-1.5 pl-5 marker:text-[#1D4ED8]"
                      >
                        {block.items.map((item, idx) => (
                          <li key={`${key}-li-${idx}`} className="pl-0.5">
                            {renderInlineMarkdown(item, `${key}-li-${idx}`)}
                          </li>
                        ))}
                      </ul>
                    );

                  case "ol":
                    return (
                      <ol
                        key={key}
                        className="list-decimal space-y-2 pl-5 marker:font-mono-tech marker:font-bold marker:text-[#1D4ED8]"
                      >
                        {block.items.map((item, idx) => (
                          <li key={`${key}-oli-${idx}`} className="pl-0.5">
                            {renderInlineMarkdown(item, `${key}-oli-${idx}`)}
                          </li>
                        ))}
                      </ol>
                    );

                  default:
                    return (
                      <p key={key} className="text-[#1F2937]">
                        {renderInlineMarkdown(block.text, key)}
                      </p>
                    );
                }
              })}
            </article>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
