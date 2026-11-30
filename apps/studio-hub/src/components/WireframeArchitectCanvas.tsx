import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Copy,
  Download,
  Eye,
  EyeOff,
  GitBranch,
  MoreHorizontal,
  Plus,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { Excalidraw } from "@excalidraw/excalidraw";
import "@excalidraw/excalidraw/index.css";
import type { ExcalidrawElement, NonDeleted } from "@excalidraw/excalidraw/element/types";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import type { Spec } from "@json-render/core";
import type { VerifiedCatalog } from "@genui-studio/core";
import {
  catalogToExcalidrawLibrary,
  compileExcalidrawToGenUI,
  exportExcalidrawToKiroArtifacts,
  specToInitialExcalidrawElements,
  type ExcalidrawCompileResult,
} from "../lib/excalidraw-compiler.js";
import {
  buildDashboardSampleWireframeElements,
  buildSampleWireframeElements,
} from "../lib/sample-wireframe.js";
import { WireframeDiagnosticsStrip } from "./WireframeDiagnosticsStrip.js";

export type WireframeInitialScene = "template" | "sample";

export interface WireframeArchitectCanvasProps {
  readonly slug: string;
  readonly templateTitle: string;
  readonly catalog: VerifiedCatalog<any, any>;
  readonly baseSpec: Spec | null;
  readonly colorScheme?: "dark" | "light";
  /** `template` (default) seeds the canvas from `baseSpec`; `sample` loads the sample wireframe. */
  readonly initialScene?: WireframeInitialScene;
  readonly isPreviewOpen: boolean;
  readonly onTogglePreview: () => void;
  /** Called after every compile with the result and the scene elements it was compiled from. */
  readonly onCompiledSpec: (
    result: ExcalidrawCompileResult,
    sceneElements: readonly ExcalidrawElement[],
  ) => void;
}

const DEBOUNCE_COMPILE_MS = 250;
const TOOL_MENU_ITEM =
  "inline-flex min-h-[36px] w-full items-center gap-2 rounded-lg px-2.5 text-left text-xs font-medium text-[#334155] transition hover:bg-[#F1F5F9] hover:text-[#1351D8] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#1351D8] cursor-pointer";

function computeSceneSignature(elements: readonly ExcalidrawElement[]): string {
  let activeCount = 0;
  const parts: string[] = [];
  for (let i = 0; i < elements.length; i += 1) {
    const el = elements[i];
    if (!el || el.isDeleted) continue;
    activeCount += 1;
    parts.push(`${el.id}:${el.version}:${el.versionNonce}`);
  }
  return `${activeCount}|${parts.join(",")}`;
}

function triggerJsonDownload(filename: string, content: string): void {
  const blob = new Blob([content], {
    type: "application/json;charset=utf-8",
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

export const WireframeArchitectCanvas: React.FC<WireframeArchitectCanvasProps> = ({
  slug,
  templateTitle,
  catalog,
  baseSpec,
  colorScheme = "dark",
  initialScene = "template",
  isPreviewOpen,
  onTogglePreview,
  onCompiledSpec,
}) => {
  const apiRef = useRef<ExcalidrawImperativeAPI | null>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const statusTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastSignatureRef = useRef<string>("");
  const lastStatusMessageRef = useRef<string>("");

  const libraryBundle = useMemo(
    () => catalogToExcalidrawLibrary(catalog, { baseSpec, slug }),
    [catalog, baseSpec, slug],
  );

  const initialElements = useMemo(
    () =>
      initialScene === "sample"
        ? buildSampleWireframeElements()
        : specToInitialExcalidrawElements(baseSpec, catalog),
    [initialScene, baseSpec, catalog],
  );

  const [latestResult, setLatestResult] = useState<ExcalidrawCompileResult>(() =>
    compileExcalidrawToGenUI(initialElements, { catalog, baseSpec, slug }),
  );
  const [showMermaidInspector, setShowMermaidInspector] = useState(false);
  const [insertPaletteOpen, setInsertPaletteOpen] = useState(false);
  const [statusMessage, setStatusMessage] = useState("");
  const [insertCounter, setInsertCounter] = useState(0);
  const toolsMenuRef = useRef<HTMLDetailsElement | null>(null);

  const announceStatus = useCallback((rawMessage: string) => {
    if (statusTimerRef.current) {
      clearTimeout(statusTimerRef.current);
    }
    const nextMsg =
      rawMessage === lastStatusMessageRef.current
        ? `${rawMessage}\u00A0`
        : rawMessage;
    lastStatusMessageRef.current = rawMessage;
    setStatusMessage(nextMsg);
    statusTimerRef.current = setTimeout(() => {
      setStatusMessage("");
    }, 2400);
  }, []);

  // Re-initialize library & starter scene when slug changes
  useEffect(() => {
    const initialSig = computeSceneSignature(initialElements);
    lastSignatureRef.current = initialSig;
    const compiled = compileExcalidrawToGenUI(initialElements, {
      catalog,
      baseSpec,
      slug,
    });
    setLatestResult(compiled);
    onCompiledSpec(compiled, initialElements);

    if (apiRef.current) {
      apiRef.current.updateScene({ elements: initialElements });
      void apiRef.current.updateLibrary({
        libraryItems: [...libraryBundle.libraryItems],
        merge: false,
      });
    }
  }, [slug, catalog, baseSpec, initialElements, libraryBundle.libraryItems, onCompiledSpec]);

  useEffect(() => {
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
      if (statusTimerRef.current) clearTimeout(statusTimerRef.current);
    };
  }, []);

  const compileAndEmitNow = useCallback(
    (elements: readonly ExcalidrawElement[]) => {
      const result = compileExcalidrawToGenUI(elements, {
        catalog,
        baseSpec,
        slug,
      });
      setLatestResult(result);
      onCompiledSpec(result, elements);
    },
    [catalog, baseSpec, slug, onCompiledSpec],
  );

  const handleSceneChange = useCallback(
    (elements: readonly ExcalidrawElement[]) => {
      const signature = computeSceneSignature(elements);
      if (signature === lastSignatureRef.current) {
        return;
      }
      lastSignatureRef.current = signature;

      if (debounceRef.current) {
        clearTimeout(debounceRef.current);
      }
      debounceRef.current = setTimeout(() => {
        const snapshot = apiRef.current?.getSceneElements() ?? elements;
        compileAndEmitNow(snapshot);
      }, DEBOUNCE_COMPILE_MS);
    },
    [compileAndEmitNow],
  );

  const handleSyncFromLiveSpec = useCallback(() => {
    const nextElements = specToInitialExcalidrawElements(baseSpec, catalog);
    lastSignatureRef.current = computeSceneSignature(nextElements);
    apiRef.current?.updateScene({ elements: nextElements });
    compileAndEmitNow(nextElements);
    announceStatus("Synced canvas from active template Spec");
  }, [baseSpec, catalog, compileAndEmitNow, announceStatus]);

  const handleLoadSample = useCallback(() => {
    const nextElements = buildSampleWireframeElements();
    lastSignatureRef.current = computeSceneSignature(nextElements);
    apiRef.current?.updateScene({ elements: [...nextElements] });
    compileAndEmitNow(nextElements);
    announceStatus("Loaded Product Landing wireframe sample");
  }, [compileAndEmitNow, announceStatus]);

  const handleLoadDashboardSample = useCallback(() => {
    const nextElements = buildDashboardSampleWireframeElements();
    lastSignatureRef.current = computeSceneSignature(nextElements);
    apiRef.current?.updateScene({ elements: [...nextElements] });
    compileAndEmitNow(nextElements);
    announceStatus("Loaded SaaS Dashboard wireframe sample");
  }, [compileAndEmitNow, announceStatus]);

  const handleClearCanvas = useCallback(() => {
    lastSignatureRef.current = "0|";
    apiRef.current?.updateScene({ elements: [] });
    compileAndEmitNow([]);
    announceStatus("Cleared canvas");
  }, [compileAndEmitNow, announceStatus]);

  const handleInsertCatalogBlock = useCallback(
    (componentName: string) => {
      const libItem = libraryBundle.libraryItems.find(
        (item) => item.name === componentName,
      );
      if (!libItem || libItem.elements.length === 0) return;

      const existing = apiRef.current?.getSceneElements() ?? [];
      let maxBottomY = 80;
      for (const el of existing) {
        if (el.isDeleted) continue;
        const bottom = (el.y ?? 0) + Math.abs(el.height ?? 0);
        if (bottom > maxBottomY) maxBottomY = bottom;
      }

      const nextOffset = insertCounter + 1;
      setInsertCounter(nextOffset);
      const idSuffix = `ins-${Date.now().toString(36)}-${nextOffset}`;
      const baseOriginX = 120;
      const baseOriginY = existing.length === 0 ? 90 : maxBottomY + 28;
      const idMap = new Map<string, string>();
      for (const el of libItem.elements) {
        idMap.set(el.id, `${el.id}-${idSuffix}`);
      }

      const clonedElements = libItem.elements.map((el) => {
        const nextId = idMap.get(el.id) ?? `${el.id}-${idSuffix}`;
        const rec = el as unknown as Record<string, unknown>;
        const containerId =
          typeof rec.containerId === "string"
            ? (idMap.get(rec.containerId) ?? null)
            : undefined;
        const boundElements = Array.isArray(el.boundElements)
          ? el.boundElements.map((b) => ({
              ...b,
              id: idMap.get(b.id) ?? b.id,
            }))
          : null;

        return {
          ...el,
          id: nextId,
          x: el.x + baseOriginX,
          y: el.y + baseOriginY,
          version: el.version + 1,
          versionNonce: el.versionNonce + nextOffset,
          boundElements,
          ...(containerId !== undefined ? { containerId } : {}),
        } as NonDeleted<ExcalidrawElement>;
      });

      const updated = [...existing, ...clonedElements];
      lastSignatureRef.current = computeSceneSignature(updated);
      apiRef.current?.updateScene({ elements: updated });
      compileAndEmitNow(updated);
      announceStatus(`Added ${componentName} block`);
    },
    [libraryBundle.libraryItems, insertCounter, compileAndEmitNow, announceStatus],
  );

  const handleCopyKiroDesignMd = useCallback(async () => {
    const activeElements =
      apiRef.current?.getSceneElements() ?? initialElements;
    const artifact = exportExcalidrawToKiroArtifacts({
      elements: activeElements,
      compileResult: latestResult,
      slug,
      title: templateTitle,
    });
    try {
      if (!navigator?.clipboard?.writeText) {
        throw new Error("Clipboard API unavailable");
      }
      await navigator.clipboard.writeText(artifact.designMdSection);
      announceStatus(`Copied Kiro design.md (${artifact.filenameDesignMd})`);
    } catch {
      announceStatus("Copy failed — clipboard permission denied");
    }
  }, [initialElements, latestResult, slug, templateTitle, announceStatus]);

  const handleDownloadExcalidrawJson = useCallback(() => {
    const activeElements =
      apiRef.current?.getSceneElements() ?? initialElements;
    const artifact = exportExcalidrawToKiroArtifacts({
      elements: activeElements,
      compileResult: latestResult,
      slug,
      title: templateTitle,
    });
    triggerJsonDownload(artifact.filenameExcalidraw, artifact.excalidrawJson);
    announceStatus(`Downloaded ${artifact.filenameExcalidraw}`);
  }, [initialElements, latestResult, slug, templateTitle, announceStatus]);

  const closeToolsMenu = () => {
    if (toolsMenuRef.current) toolsMenuRef.current.open = false;
  };

  return (
    <section
      data-testid="wireframe-architect-panel"
      aria-label="Wireframe Architect spatial whiteboard"
      className="hub-card flex h-[calc(100dvh-10rem)] min-h-[420px] max-h-[960px] flex-col overflow-hidden text-[#0F172A]"
    >
      {/* Keep the canvas controls visible; put secondary actions behind one compact menu. */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] bg-white px-3 py-2 sm:px-4">
        <div className="flex min-w-0 items-center gap-2.5">
          <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full bg-[#1351D8]" />
          <span className="truncate text-xs font-semibold tracking-tight text-[#0F172A] sm:text-[0.8125rem]">
            Wireframe Architect
          </span>
          <span className="shrink-0 rounded-full border border-[#E2E8F0] bg-[#F8FAFC] px-2 py-1 font-mono text-[0.625rem] font-medium tabular-nums text-[#64748B]">
            {latestResult.compiledNodeCount} blocks <span className="text-[#CBD5E1]">&middot;</span>{" "}
            {latestResult.stateBindings.length} bindings
          </span>
        </div>

        <div role="toolbar" aria-label="Wireframe Architect actions" className="ml-auto flex shrink-0 items-center gap-1.5">
          {statusMessage ? (
            <p
              role="status"
              aria-live="polite"
              data-testid="wireframe-status-live"
              className="m-0 max-w-[24ch] truncate text-[0.6875rem] font-medium text-[#047857]"
            >
              {statusMessage}
            </p>
          ) : (
            <p role="status" aria-live="polite" data-testid="wireframe-status-live" className="sr-only">
              {statusMessage}
            </p>
          )}
          <button
            type="button"
            onClick={onTogglePreview}
            aria-pressed={isPreviewOpen}
            aria-controls="viewport-stage"
            aria-label={isPreviewOpen ? "Hide live preview" : "Show live preview"}
            data-testid="wireframe-toggle-preview-btn"
            className={`inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition focus-visible:outline-2 focus-visible:outline-[#1351D8] focus-visible:outline-offset-2 cursor-pointer ${
              isPreviewOpen
                ? "border-[#1351D8] bg-[#1351D8] text-white hover:bg-[#0F42B5]"
                : "border-[#BFDBFE] bg-[#EFF6FF] text-[#1351D8] hover:bg-[#DBEAFE]"
            }`}
          >
            {isPreviewOpen ? <EyeOff aria-hidden="true" className="h-3.5 w-3.5" /> : <Eye aria-hidden="true" className="h-3.5 w-3.5" />}
            <span>{isPreviewOpen ? "Hide preview" : "Preview"}</span>
          </button>

          <button
            type="button"
            aria-expanded={insertPaletteOpen}
            aria-controls="wireframe-insert-palette"
            aria-label={insertPaletteOpen ? "Hide insert block palette" : "Insert a catalog block"}
            data-testid="wireframe-toggle-insert-palette-btn"
            onClick={() => setInsertPaletteOpen((open) => !open)}
            className={`inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition focus-visible:outline-2 focus-visible:outline-[#1351D8] focus-visible:outline-offset-2 cursor-pointer ${
              insertPaletteOpen
                ? "border-[#BFDBFE] bg-[#EFF6FF] text-[#1351D8]"
                : "border-[#E2E8F0] bg-white text-[#475569] hover:border-[#BFDBFE] hover:bg-[#F8FAFC]"
            }`}
          >
            <Plus aria-hidden="true" className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Insert</span>
          </button>

          <details
            ref={toolsMenuRef}
            className="relative"
            onPointerLeave={closeToolsMenu}
            onBlur={(event) => {
              const nextTarget = event.relatedTarget;
              if (!(nextTarget instanceof Node) || !event.currentTarget.contains(nextTarget)) {
                closeToolsMenu();
              }
            }}
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                closeToolsMenu();
                event.currentTarget.querySelector("summary")?.focus();
              }
            }}
          >
            <summary
              title="More wireframe tools"
              aria-label="More wireframe tools"
              data-testid="wireframe-tools-menu-trigger"
              className="flex min-h-[36px] w-10 list-none cursor-pointer items-center justify-center rounded-full border border-[#E2E8F0] bg-white text-[#475569] transition hover:border-[#BFDBFE] hover:bg-[#F8FAFC] hover:text-[#1351D8] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1351D8] [&::-webkit-details-marker]:hidden"
            >
              <MoreHorizontal aria-hidden="true" className="h-4 w-4" />
            </summary>
            <div className="absolute right-0 top-[calc(100%+0.5rem)] z-50 max-h-[min(75dvh,520px)] w-64 overflow-y-auto rounded-xl border border-[#E2E8F0] bg-white p-2 shadow-[0_16px_48px_-18px_rgba(15,23,42,0.32)]">
              <p className="mb-1 px-2.5 pt-1 font-mono text-[0.625rem] font-semibold uppercase tracking-wide text-[#94A3B8]">
                Canvas
              </p>
              <button
                type="button"
                onClick={() => {
                  handleSyncFromLiveSpec();
                  closeToolsMenu();
                }}
                data-testid="wireframe-sync-spec-btn"
                className={TOOL_MENU_ITEM}
              >
                <RefreshCw aria-hidden="true" className="h-3.5 w-3.5 text-[#64748B]" />
                Sync from Spec
              </button>
              <button
                type="button"
                onClick={() => {
                  handleLoadSample();
                  closeToolsMenu();
                }}
                data-testid="wireframe-load-sample-btn"
                className={TOOL_MENU_ITEM}
              >
                <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-[#1351D8]" />
                Landing sample
              </button>
              <button
                type="button"
                onClick={() => {
                  handleLoadDashboardSample();
                  closeToolsMenu();
                }}
                data-testid="wireframe-load-dashboard-btn"
                className={TOOL_MENU_ITEM}
              >
                <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-[#64748B]" />
                SaaS dashboard
              </button>
              <button
                type="button"
                onClick={() => {
                  handleClearCanvas();
                  closeToolsMenu();
                }}
                data-testid="wireframe-clear-btn"
                className={`${TOOL_MENU_ITEM} hover:bg-[#FEF2F2] hover:text-[#B91C1C]`}
              >
                <Trash2 aria-hidden="true" className="h-3.5 w-3.5" />
                Clear canvas
              </button>
              <div className="my-1.5 border-t border-[#F1F5F9]" />
              <p className="mb-1 px-2.5 pt-1 font-mono text-[0.625rem] font-semibold uppercase tracking-wide text-[#94A3B8]">
                Export &amp; inspect
              </p>
              <button
                type="button"
                onClick={() => {
                  void handleCopyKiroDesignMd();
                  closeToolsMenu();
                }}
                data-testid="wireframe-copy-design-btn"
                className={TOOL_MENU_ITEM}
              >
                <Copy aria-hidden="true" className="h-3.5 w-3.5 text-[#64748B]" />
                Copy design.md
              </button>
              <button
                type="button"
                onClick={() => {
                  handleDownloadExcalidrawJson();
                  closeToolsMenu();
                }}
                data-testid="wireframe-download-json-btn"
                aria-label="Download Excalidraw JSON"
                className={TOOL_MENU_ITEM}
              >
                <Download aria-hidden="true" className="h-3.5 w-3.5 text-[#64748B]" />
                Download Excalidraw file
              </button>
              <button
                type="button"
                aria-pressed={showMermaidInspector}
                onClick={() => {
                  setShowMermaidInspector((v) => !v);
                  closeToolsMenu();
                }}
                data-testid="wireframe-toggle-mermaid-btn"
                className={`${TOOL_MENU_ITEM} ${showMermaidInspector ? "bg-[#EFF6FF] text-[#1351D8]" : ""}`}
              >
                <GitBranch aria-hidden="true" className="h-3.5 w-3.5 text-[#64748B]" />
                Mermaid graph
              </button>
            </div>
          </details>
        </div>
      </div>

      <div
        id="wireframe-insert-palette"
        data-testid="wireframe-insert-palette"
        aria-hidden={!insertPaletteOpen}
        className={`${insertPaletteOpen ? "flex" : "hidden"} min-w-0 items-center gap-2 overflow-hidden border-b border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 sm:px-4`}
      >
        <span className="shrink-0 font-mono text-[0.625rem] font-semibold uppercase tracking-wide text-[#94A3B8]">
          Add block
        </span>
        <div className="hub-scroll-row min-w-0 items-center gap-1.5">
          {libraryBundle.componentSummaries.map((comp) => (
            <button
              key={comp.name}
              type="button"
              onClick={() => handleInsertCatalogBlock(comp.name)}
              title={comp.description}
              data-testid={`wireframe-insert-${comp.name}`}
              className="inline-flex min-h-[32px] shrink-0 items-center gap-1.5 rounded-full border border-[#E2E8F0] bg-white px-3 text-xs font-medium text-[#475569] transition hover:border-[#BFDBFE] hover:bg-[#EFF6FF] hover:text-[#1351D8] focus-visible:outline-2 focus-visible:outline-[#1351D8] focus-visible:outline-offset-1 cursor-pointer"
            >
              <Plus aria-hidden="true" className="h-3 w-3 text-[#1351D8]" />
              <span>{comp.name}</span>
            </button>
          ))}
        </div>
      </div>

      <WireframeDiagnosticsStrip result={latestResult} />

      {showMermaidInspector && (
        <div
          data-testid="wireframe-mermaid-drawer"
          className="border-b border-[#E4E4E7] bg-[#FAFAFA] p-3 font-mono text-xs text-[#09090B]"
        >
          <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 text-[0.6875rem] text-[#52525B]">
            <span>Generated `.kiro/specs/{slug}/design.md` Mermaid Architecture Graph</span>
            <span>Sorted top-to-bottom / left-to-right by (y, x)</span>
          </div>
          <pre className="hub-code-surface max-h-44 overflow-auto rounded-lg border border-white/10 p-3 text-[0.6875rem]">
            <code>{latestResult.mermaidDiagram}</code>
          </pre>
        </div>
      )}

      {/* White-Paper Excalidraw Canvas + Docked Right-Hand Wireframe Stencil Library */}
      <div className="flex min-h-0 w-full flex-1 bg-white">
        <div className="relative min-h-[320px] min-w-0 flex-1">
          <Excalidraw
            theme="light"
            excalidrawAPI={(api) => {
              apiRef.current = api;
              void api.updateLibrary({
                libraryItems: [...libraryBundle.libraryItems],
                merge: false,
              });
            }}
            initialData={{
              elements: initialElements,
              libraryItems: [...libraryBundle.libraryItems],
              appState: {
                viewBackgroundColor: "#ffffff",
                gridSize: 20,
                currentItemStrokeColor: "#09090b",
                currentItemBackgroundColor: "#ffffff",
              },
            }}
            onChange={(elements) => handleSceneChange(elements)}
            UIOptions={{
              canvasActions: {
                changeViewBackgroundColor: true,
                clearCanvas: true,
                export: false,
                loadScene: true,
                saveToActiveFile: false,
                toggleTheme: true,
                saveAsImage: true,
              },
            }}
          />
        </div>

        {/* Docked Right-Hand Wireframe Stencil Library */}
        <aside
          aria-label="Wireframe Stencil Library"
          className={`hidden w-56 shrink-0 flex-col justify-between border-l border-[#E2E8F0] bg-[#F8FAFC] p-3.5 ${
            isPreviewOpen ? "" : "2xl:flex"
          }`}
        >
          <div className="space-y-3 overflow-y-auto pr-0.5">
            <div className="flex items-center justify-between border-b border-[#E4E4E7] pb-2">
              <span className="text-xs font-semibold text-[#09090B]">
                Stencil Library
              </span>
              <span className="font-mono text-[0.625rem] tabular-nums text-[#71717A]">
                {libraryBundle.componentSummaries.length} blocks
              </span>
            </div>

            <div className="rounded-lg border border-[#E4E4E7] bg-white p-2.5 font-mono text-[0.625rem] space-y-1 text-[#52525B]">
              <div className="font-semibold text-[#09090B]">
                Blocks · Arrows · Tags
              </div>
              <div>
                Click a stencil to drop a Zod-verified block onto the canvas.
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {libraryBundle.componentSummaries.map((comp, idx) => (
                <button
                  key={`stencil-${comp.name}`}
                  type="button"
                  onClick={() => handleInsertCatalogBlock(comp.name)}
                  title={`Insert ${comp.name}: ${comp.description}`}
                  className="group flex flex-col items-center justify-between gap-1.5 rounded-lg border border-[#E4E4E7] bg-white p-2 text-left hover:border-[#09090B] focus-visible:outline-2 focus-visible:outline-[#2563EB] transition cursor-pointer"
                >
                  <div
                    aria-hidden="true"
                    className="w-full h-11 rounded border border-[#09090B] bg-white p-1.5 flex flex-col justify-between"
                  >
                    {idx % 4 === 0 ? (
                      <>
                        <div className="flex items-center justify-between gap-1">
                          <span className="h-1.5 w-5 bg-[#09090B]" />
                          <span className="h-2 w-6 rounded-2xs bg-[#09090B]" />
                        </div>
                        <div className="h-3 w-full border border-[#09090B] flex items-center justify-center">
                          <span className="h-1.5 w-1.5 rounded-full border border-[#09090B]" />
                        </div>
                      </>
                    ) : idx % 4 === 1 ? (
                      <>
                        <div className="h-1.5 w-8 bg-[#09090B]" />
                        <div className="grid grid-cols-3 gap-0.5">
                          <span className="h-3.5 border border-[#09090B]" />
                          <span className="h-3.5 border border-[#09090B]" />
                          <span className="h-3.5 border border-[#09090B]" />
                        </div>
                      </>
                    ) : idx % 4 === 2 ? (
                      <>
                        <div className="flex items-center gap-1">
                          <span className="h-2 w-2 rounded-full bg-[#09090B]" />
                          <span className="h-1.5 flex-1 border border-[#09090B]" />
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="h-1.5 w-6 bg-[#09090B]" />
                          <span className="text-[0.4375rem] font-mono font-bold text-[#09090B]">
                            →
                          </span>
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="flex justify-between">
                          <span className="h-2 w-7 bg-[#09090B] text-[0.375rem] text-white leading-none px-0.5">
                            TAG
                          </span>
                          <span className="h-2 w-2 rounded-full border border-[#09090B]" />
                        </div>
                        <div className="h-1.5 w-full bg-[#D4D4D8]" />
                      </>
                    )}
                  </div>
                  <span className="w-full truncate font-mono text-[0.5625rem] font-semibold text-[#09090B] text-center">
                    {comp.name}
                  </span>
                </button>
              ))}
            </div>
          </div>

          <button
            type="button"
            onClick={handleSyncFromLiveSpec}
            className="mt-3 inline-flex w-full min-h-[32px] items-center justify-center gap-1.5 rounded-lg bg-[#09090B] px-3 py-1.5 font-mono text-[0.6875rem] font-medium text-white hover:bg-[#18181B] focus-visible:outline-2 focus-visible:outline-[#2563EB] focus-visible:outline-offset-2 transition cursor-pointer"
          >
            <RefreshCw aria-hidden="true" className="h-3 w-3" />
            <span>Rebuild Kit</span>
          </button>
        </aside>
      </div>
    </section>
  );
};
