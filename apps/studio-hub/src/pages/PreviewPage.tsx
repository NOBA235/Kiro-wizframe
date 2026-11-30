import React, {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { ArrowLeft, Monitor, PenTool } from "lucide-react";
import type { Spec } from "@json-render/core";
import { JSONUIProvider } from "@json-render/react";
import {
  createGuardrailedStreamCompiler,
  createTelemetryTracker,
  createTimeTravelStateStore,
  GuardrailedStreamCompiler,
  GuardrailedStreamStepResult,
  HealedDiagnosticsByElement,
  SafeGenUIRenderer,
  specToJsonlStream,
  StreamTelemetrySnapshot,
  wrapRegistryWithTelemetry,
} from "@genui-studio/core";
import { getTemplateBySlug } from "@genui-studio/templates";
import { ScopedTemplateContainer } from "../components/ScopedTemplateContainer.js";
import { DeviceViewportPreview } from "../components/DeviceViewportPreview.js";
import { StudioHud, type ViewportPreset } from "../components/StudioHud.js";
import { TemplateExportDialog } from "../components/TemplateExportDialog.js";
import {
  TemplateXRayDrawer,
  type HubPatchLogItem,
} from "../components/TemplateXRayDrawer.js";
import type { WireframeInitialScene } from "../components/WireframeArchitectCanvas.js";
import type { ExcalidrawCompileResult } from "../lib/excalidraw-compiler.js";
import { buildWireframeExport } from "../lib/wireframe-export.js";

const LazyWireframeArchitectCanvas = React.lazy(() =>
  import("../components/WireframeArchitectCanvas.js").then((mod) => ({
    default: mod.WireframeArchitectCanvas,
  })),
);

export interface PreviewPageProps {
  readonly slug: string;
  readonly initialSubPath?: string;
  readonly isFullscreen: boolean;
  readonly onToggleFullscreen: () => void;
  readonly onNavigateHome: () => void;
  readonly instantStreamForTest?: boolean;
  readonly initialWireframeMode?: boolean;
  /** Scene Wireframe Architect starts from (`?wireframe=sample` selects `sample`). */
  readonly initialWireframeScene?: WireframeInitialScene;
}

const VIEWPORT_WIDTH_CLASS: Record<ViewportPreset, string> = {
  desktop: "w-full max-w-none",
  tablet: "w-[768px] max-w-full",
  mobile: "w-[390px] max-w-full",
};

function defaultRemixSynthesizer(prompt: string, baseSpec: Spec): string {
  const keys = Object.keys(baseSpec.elements);
  const nextElements: Record<string, (typeof baseSpec.elements)[string]> = {
    ...baseSpec.elements,
  };

  for (const key of keys) {
    const el = nextElements[key];
    if (!el || !el.props) continue;
    if (typeof el.props.headline === "string") {
      nextElements[key] = {
        ...el,
        props: {
          ...el.props,
          headline: prompt.slice(0, 120),
        },
      };
      break;
    }
    if (typeof el.props.title === "string") {
      nextElements[key] = {
        ...el,
        props: {
          ...el.props,
          title: prompt.slice(0, 120),
        },
      };
      break;
    }
  }

  return specToJsonlStream({ ...baseSpec, elements: nextElements });
}

function resolveInitialPageId(
  pages: readonly { readonly id: string; readonly route: string }[] | undefined,
  subPath?: string,
): string {
  const defaultId = pages?.[0]?.id ?? "home";
  if (!subPath || !pages) return defaultId;
  const normalized = `/${subPath.replace(/^\/+|\/+$/g, "")}`;
  const exactMatch = pages.find((p) => p.route === normalized || p.id === subPath);
  if (exactMatch) return exactMatch.id;
  if (normalized.startsWith("/dossier/")) return "archive";
  return defaultId;
}

function isDevicePreviewSpecMessage(
  value: unknown,
  slug: string,
): value is { readonly type: "genui-device-preview-spec"; readonly slug: string; readonly spec: Spec } {
  if (!value || typeof value !== "object") return false;
  const message = value as Record<string, unknown>;
  if (message.type !== "genui-device-preview-spec" || message.slug !== slug) {
    return false;
  }
  const spec = message.spec;
  if (!spec || typeof spec !== "object" || Array.isArray(spec)) return false;
  const candidate = spec as Record<string, unknown>;
  return (
    typeof candidate.root === "string" &&
    candidate.elements !== null &&
    typeof candidate.elements === "object" &&
    !Array.isArray(candidate.elements)
  );
}

export const PreviewPage: React.FC<PreviewPageProps> = ({
  slug,
  initialSubPath,
  isFullscreen,
  onToggleFullscreen,
  onNavigateHome,
  instantStreamForTest = false,
  initialWireframeMode = false,
  initialWireframeScene = "template",
}) => {
  const template = useMemo(() => getTemplateBySlug(slug), [slug]);
  const isDeviceFrame =
    typeof window !== "undefined" &&
    new URLSearchParams(window.location.search).get("deviceFrame") === "true";

  const isImmersiveTemplate = Boolean(template?.manifest.immersiveExperience);
  const isMonochromeArchive = slug === "ninety9-archive";
  const isCmosBios = slug === "cmos-cloud-bios";
  const isChimeraLab = slug === "neuro-chimera-synth";
  const [viewport, setViewport] = useState<ViewportPreset>("desktop");
  const [isHudCollapsed, setIsHudCollapsed] = useState(false);
  const [immersionHudOpen, setImmersionHudOpen] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    return new URLSearchParams(window.location.search).get("hud") === "true";
  });
  const [lightModeRestored, setLightModeRestored] = useState(false);
  const wasPointerLockedRef = useRef(false);
  const [isRemixOpen, setIsRemixOpen] = useState(false);
  const [isWireframeMode, setIsWireframeMode] = useState(initialWireframeMode);
  const [isWireframePreviewOpen, setIsWireframePreviewOpen] = useState(false);
  const [isWireframePreviewExpanded, setIsWireframePreviewExpanded] =
    useState(false);
  const [isXRayOpen, setIsXRayOpen] = useState(false);
  const [isExportOpen, setIsExportOpen] = useState(false);

  const firstPageId = resolveInitialPageId(template?.manifest.pages, initialSubPath);
  const [activePageId, setActivePageId] = useState<string>(firstPageId);

  useEffect(() => {
    setActivePageId(resolveInitialPageId(template?.manifest.pages, initialSubPath));
    setImmersionHudOpen(
      typeof window !== "undefined" &&
        new URLSearchParams(window.location.search).get("hud") === "true",
    );
    setLightModeRestored(false);
    setIsWireframeMode(initialWireframeMode);
    setIsWireframePreviewOpen(false);
    setIsWireframePreviewExpanded(false);
    wasPointerLockedRef.current = false;
  }, [slug, template, initialSubPath, initialWireframeMode]);

  // Immersion Mode hotkeys ([Alt+G]), Pointer Lock ESC release recovery, and Light Mode reveal
  useEffect(() => {
    if (!isImmersiveTemplate || typeof window === "undefined") return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.altKey && e.key.toLowerCase() === "g") {
        e.preventDefault();
        setImmersionHudOpen((prev) => {
          const next = !prev;
          if (next && isMonochromeArchive) {
            setIsRemixOpen(true);
          }
          return next;
        });
      }
    };

    const onPointerLockChange = () => {
      const locked = document.pointerLockElement !== null;
      if (locked) {
        wasPointerLockedRef.current = true;
      } else if (wasPointerLockedRef.current) {
        // Releasing Pointer Lock (ESC) brings back Studio controls without trapping the user
        wasPointerLockedRef.current = false;
        setImmersionHudOpen(true);
      }
    };

    const onLightModeRestored = (ev: Event) => {
      const custom = ev as CustomEvent<{ slug?: string; restored?: boolean }>;
      if (custom.detail?.slug === slug) {
        setLightModeRestored(Boolean(custom.detail.restored));
        if (custom.detail.restored) {
          setImmersionHudOpen(true);
        }
      }
    };

    window.addEventListener("keydown", onKeyDown);
    document.addEventListener("pointerlockchange", onPointerLockChange);
    window.addEventListener("genui:template-light-mode-restored", onLightModeRestored);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("pointerlockchange", onPointerLockChange);
      window.removeEventListener("genui:template-light-mode-restored", onLightModeRestored);
    };
  }, [isImmersiveTemplate, slug]);

  const timeTravelStore = useMemo(
    () => createTimeTravelStateStore(template?.initialState ?? {}),
    [template],
  );
  const telemetryTracker = useMemo(() => createTelemetryTracker(), [template]);

  const safeRegistry = useMemo(() => {
    if (!template) return {};
    return wrapRegistryWithTelemetry(template.catalog, template.registry, {
      telemetryTracker,
      showHealedBadges: true,
    });
  }, [template, telemetryTracker]);

  const [telemetry, setTelemetry] = useState<StreamTelemetrySnapshot>(() =>
    telemetryTracker.getSnapshot(),
  );
  useEffect(() => {
    setTelemetry(telemetryTracker.getSnapshot());
    return telemetryTracker.subscribe(() => {
      setTelemetry(telemetryTracker.getSnapshot());
    });
  }, [telemetryTracker]);

  const compilerRef = useRef<GuardrailedStreamCompiler | null>(null);
  const patchIdRef = useRef(0);
  // Bumped whenever a new spec source takes over the preview (template stream or wireframe
  // compile) so an in-flight line-by-line stream stops overwriting it.
  const streamGenerationRef = useRef(0);
  const [wireframeSnapshot, setWireframeSnapshot] = useState<{
    readonly result: ExcalidrawCompileResult;
    readonly sceneElements: readonly unknown[];
  } | null>(null);
  const [currentSpec, setCurrentSpec] = useState<Spec | null>(() => {
    if (isDeviceFrame) return null;
    if ((!instantStreamForTest && !isImmersiveTemplate) || !template) {
      return null;
    }
    const baseSpec =
      template.pageSpecs[firstPageId] ?? Object.values(template.pageSpecs)[0];
    if (!baseSpec) return null;
    const compiler = createGuardrailedStreamCompiler({
      catalog: template.catalog,
      telemetryTracker,
    });
    compiler.push(specToJsonlStream(baseSpec));
    return { ...compiler.finalize().spec };
  });
  const [specHistory, setSpecHistory] = useState<Spec[]>([]);
  const [healedDiagnostics, setHealedDiagnostics] =
    useState<HealedDiagnosticsByElement>({});
  const [patchLog, setPatchLog] = useState<HubPatchLogItem[]>([]);
  const [isStreaming, setIsStreaming] = useState(false);

  const applyStep = useCallback(
    (step: GuardrailedStreamStepResult, recordHistory = true) => {
      const next = { ...step.spec };
      setCurrentSpec(next);
      setHealedDiagnostics(step.healedDiagnostics);
      if (recordHistory && next.root) {
        setSpecHistory((prev) => [...prev.slice(-24), next]);
      }
    },
    [],
  );

  const streamSpecJsonl = useCallback(
    (jsonl: string, isChaos = false) => {
      if (!template) return;
      const compiler =
        isChaos && compilerRef.current
          ? compilerRef.current
          : createGuardrailedStreamCompiler({
              catalog: template.catalog,
              telemetryTracker,
            });
      compilerRef.current = compiler;

      const lines = jsonl
        .split("\n")
        .map((l) => l.trim())
        .filter(Boolean);

      if (!isChaos) {
        // A template / remix stream replaces the preview, so the last wireframe compile
        // is no longer what the user sees and must not be exported.
        setWireframeSnapshot(null);
      }
      const generation = ++streamGenerationRef.current;

      if (instantStreamForTest || isChaos || isImmersiveTemplate) {
        const step = compiler.push(jsonl);
        const finalStep = isChaos ? step : compiler.finalize();
        applyStep(finalStep);
        setPatchLog((prev) => [
          ...lines.map((rawLine) => ({
            id: ++patchIdRef.current,
            rawLine,
            timestamp: new Date().toISOString().slice(11, 23),
            isChaos,
          })),
          ...(isChaos ? prev : []),
        ]);
        setIsStreaming(false);
        return;
      }

      setIsStreaming(true);
      setPatchLog([]);
      let idx = 0;
      const pushNext = () => {
        if (generation !== streamGenerationRef.current) {
          return;
        }
        if (idx >= lines.length) {
          const finalStep = compiler.finalize();
          applyStep(finalStep);
          setIsStreaming(false);
          return;
        }
        const line = lines[idx++]!;
        const step = compiler.push(line + "\n");
        applyStep(step, false);
        setPatchLog((prev) => [
          {
            id: ++patchIdRef.current,
            rawLine: line,
            timestamp: new Date().toISOString().slice(11, 23),
            isChaos,
          },
          ...prev,
        ]);
        setTimeout(pushNext, 16);
      };
      pushNext();
    },
    [template, telemetryTracker, instantStreamForTest, isImmersiveTemplate, applyStep],
  );

  // Load page spec when template or activePageId changes
  useEffect(() => {
    if (!template || isDeviceFrame) return;
    const baseSpec =
      template.pageSpecs[activePageId] ??
      Object.values(template.pageSpecs)[0] ??
      null;
    if (!baseSpec) return;
    setSpecHistory([]);
    streamSpecJsonl(specToJsonlStream(baseSpec));
  }, [template, activePageId, streamSpecJsonl, isDeviceFrame]);

  useEffect(() => {
    if (!isDeviceFrame || typeof window === "undefined") return;

    let readyRetryTimer: number | undefined;
    const onParentMessage = (event: MessageEvent) => {
      if (
        event.origin !== window.location.origin ||
        event.source !== window.parent ||
        !isDevicePreviewSpecMessage(event.data, slug)
      ) {
        return;
      }

      streamGenerationRef.current += 1;
      compilerRef.current = null;
      setWireframeSnapshot(null);
      setCurrentSpec({ ...event.data.spec });
      setHealedDiagnostics({});
      setIsStreaming(false);
      setSpecHistory((previous) => [...previous.slice(-24), event.data.spec]);
      timeTravelStore.reset(
        event.data.spec.state ?? template?.initialState ?? {},
      );
      if (readyRetryTimer !== undefined) {
        window.clearInterval(readyRetryTimer);
      }
      window.parent.postMessage(
        { type: "genui-device-preview-spec-applied", slug },
        window.location.origin,
      );
    };

    window.addEventListener("message", onParentMessage);
    const announceReady = () =>
      window.parent.postMessage(
        { type: "genui-device-preview-ready", slug },
        window.location.origin,
      );
    announceReady();
    readyRetryTimer = window.setInterval(announceReady, 500);
    return () => {
      window.removeEventListener("message", onParentMessage);
      if (readyRetryTimer !== undefined) {
        window.clearInterval(readyRetryTimer);
      }
    };
  }, [isDeviceFrame, slug, template, timeTravelStore]);

  const handleSubmitRemixPrompt = useCallback(
    (prompt: string) => {
      if (!template) return;
      const base =
        currentSpec ??
        template.pageSpecs[activePageId] ??
        Object.values(template.pageSpecs)[0];
      if (!base) return;
      const jsonl = template.buildRemixJsonl
        ? template.buildRemixJsonl(prompt, base)
        : defaultRemixSynthesizer(prompt, base);
      streamSpecJsonl(jsonl);
    },
    [template, currentSpec, activePageId, streamSpecJsonl],
  );

  const handleUndoRemix = () => {
    if (specHistory.length < 2) return;
    const previous = specHistory[specHistory.length - 2]!;
    setSpecHistory((prev) => prev.slice(0, -1));
    setCurrentSpec(previous);
  };

  const handleResetSpec = () => {
    if (!template) return;
    const baseSpec =
      template.pageSpecs[activePageId] ?? Object.values(template.pageSpecs)[0];
    if (!baseSpec) return;
    streamSpecJsonl(specToJsonlStream(baseSpec));
  };

  const handleWireframeCompiled = useCallback(
    (result: ExcalidrawCompileResult, sceneElements: readonly unknown[]) => {
      streamGenerationRef.current += 1;
      setIsStreaming(false);
      setWireframeSnapshot({ result, sceneElements });
      const next = { ...result.spec };
      setCurrentSpec(next);
      // Surface props the catalog healed during compile as <DiagnosticHealedBadge /> in the preview.
      const healedByElement: Record<string, (typeof result.propDiagnostics)[number][]> = {};
      for (const d of result.propDiagnostics) {
        if (d.status !== "healed") continue;
        (healedByElement[d.elementKey] ??= []).push(d);
      }
      setHealedDiagnostics(healedByElement);
      setSpecHistory((prev) => [...prev.slice(-24), next]);
      if (result.spec.state?.wireframeBindings) {
        timeTravelStore.set(
          "/wireframeBindings",
          result.spec.state.wireframeBindings,
        );
      }
      setPatchLog((prev) => [
        {
          id: ++patchIdRef.current,
          rawLine: JSON.stringify({
            op: "wireframe_compile",
            nodes: result.compiledNodeCount,
            stateBindings: result.stateBindings.length,
            root: result.spec.root,
          }),
          timestamp: new Date().toISOString().slice(11, 23),
        },
        ...prev.slice(0, 60),
      ]);
    },
    [timeTravelStore],
  );

  const wireframeExport = useMemo(
    () =>
      wireframeSnapshot && template
        ? buildWireframeExport({
            result: wireframeSnapshot.result,
            sceneElements: wireframeSnapshot.sceneElements,
            slug: template.manifest.slug,
            title: template.manifest.title,
          })
        : null,
    [wireframeSnapshot, template],
  );

  const handleInjectChaosPacket = useCallback(() => {
    if (!template) return;
    const rootKey = currentSpec?.root ?? "site-shell";
    const lines = template.buildChaosPackets
      ? template.buildChaosPackets(rootKey)
      : [
          JSON.stringify({
            op: "add",
            path: "/elements/chaos-cycle-node",
            value: {
              type: template.catalog.metadata.componentNames[0] ?? "SiteShell",
              props: {},
              children: ["chaos-cycle-node"],
            },
          }),
          JSON.stringify({
            op: "add",
            path: `/elements/${rootKey}/children/-`,
            value: "chaos-cycle-node",
          }),
        ];
    streamSpecJsonl(lines.join("\n") + "\n", true);
  }, [template, currentSpec, streamSpecJsonl]);

  // Allow Restored Website / immersive widgets to trigger Live Remix or Chaos Self-Healing
  useEffect(() => {
    if (typeof window === "undefined") return;
    const onStreamRemix = (ev: Event) => {
      const custom = ev as CustomEvent<{ prompt?: string }>;
      if (custom.detail?.prompt) {
        handleSubmitRemixPrompt(custom.detail.prompt);
      }
    };
    const onInjectChaos = () => {
      handleInjectChaosPacket();
    };
    window.addEventListener("genui:stream-remix", onStreamRemix);
    window.addEventListener("genui:inject-chaos", onInjectChaos);
    return () => {
      window.removeEventListener("genui:stream-remix", onStreamRemix);
      window.removeEventListener("genui:inject-chaos", onInjectChaos);
    };
  }, [handleSubmitRemixPrompt, handleInjectChaosPacket]);

  if (!template) {
    return (
      <div className="min-h-dvh bg-[#FAFAFA] text-[#09090B] flex items-center justify-center p-4 sm:p-8">
        <div
          data-testid="template-not-found"
          className="hub-card w-full max-w-md p-6 text-center space-y-4 sm:p-8"
        >
          <h1 className="text-lg font-semibold tracking-tight text-[#09090B]">
            Template &quot;{slug}&quot; Not Found
          </h1>
          <p className="text-sm text-[#52525B]">
            No Mode A native website or Mode B standalone project is registered
            under slug{" "}
            <code className="font-mono text-xs text-[#2563EB]">{slug}</code>.
          </p>
          <button
            type="button"
            onClick={onNavigateHome}
            className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg bg-[#09090B] px-4 py-2 text-xs font-medium text-white hover:bg-[#18181B] focus-visible:outline-2 focus-visible:outline-[#2563EB] focus-visible:outline-offset-2 transition cursor-pointer"
          >
            <ArrowLeft aria-hidden="true" className="h-3.5 w-3.5" />
            <span>Return to WizFrame</span>
          </button>
        </div>
      </div>
    );
  }

  const templateBaseSpec =
    template.pageSpecs[activePageId] ??
    Object.values(template.pageSpecs)[0] ??
    null;

  const isImmersedHidden =
    isImmersiveTemplate &&
    !immersionHudOpen &&
    !lightModeRestored &&
    !isFullscreen &&
    !isWireframeMode;
  const isFullBleedViewport =
    (isFullscreen || isImmersedHidden || isDeviceFrame) && !isWireframeMode;

  return (
    <div
      className={`min-h-dvh flex flex-col ${
        isFullBleedViewport
          ? isMonochromeArchive
            ? "bg-[#FFFFFF] text-[#000000]"
            : "bg-[#000000] text-zinc-100"
          : "bg-[#FAFAFA] text-[#09090B]"
      }`}
    >
      {isDeviceFrame ? null : !isImmersedHidden ? (
        <StudioHud
          manifest={template.manifest}
          activePageId={activePageId}
          onSelectPage={setActivePageId}
          viewport={viewport}
          onChangeViewport={setViewport}
          isFullscreen={isFullscreen}
          onToggleFullscreen={onToggleFullscreen}
          isCollapsed={isHudCollapsed}
          onToggleCollapsed={() => setIsHudCollapsed((v) => !v)}
          isRemixOpen={isRemixOpen}
          onToggleRemix={() => setIsRemixOpen((v) => !v)}
          isWireframeMode={isWireframeMode}
          onToggleWireframe={() => {
            setIsWireframeMode((v) => !v);
            setIsWireframePreviewOpen(false);
            setIsWireframePreviewExpanded(false);
          }}
          onOpenXRay={() => setIsXRayOpen(true)}
          onOpenExport={() => setIsExportOpen(true)}
          onNavigateHome={onNavigateHome}
          patchCount={telemetry.patchCount}
          isStreaming={isStreaming}
          canUndo={specHistory.length > 1}
          onUndo={handleUndoRemix}
          onResetSpec={handleResetSpec}
          onSubmitRemixPrompt={handleSubmitRemixPrompt}
        />
      ) : isCmosBios ? (
        <div
          data-testid="immersion-hud-indicator"
          data-hub-own-design=""
          className="fixed top-2 right-2 z-40 flex max-w-[calc(100vw-1rem)] items-center border-4 border-double border-[#FFFFFF] bg-[#0000AA] px-2 py-0.5 font-mono text-[11px] uppercase text-[#FFFF55] shadow-[4px_4px_0px_#000000]"
        >
          <button
            type="button"
            onClick={() => {
              setImmersionHudOpen(true);
              setIsRemixOpen(true);
            }}
            data-testid="open-immersion-hud-btn"
            aria-label="Open WizFrame HUD and export (Alt+G)"
            className="truncate text-left hover:bg-[#AA0000] cursor-pointer"
          >
            [ALT+G] WIZFRAME // EXPORT CMOS
          </button>
        </div>
      ) : isChimeraLab ? (
        <div
          data-testid="immersion-hud-indicator"
          data-hub-own-design=""
          className="fixed bottom-3 right-3 z-40 flex max-w-[calc(100vw-1.5rem)] items-center rounded-full border border-[rgba(0,245,184,0.25)] bg-[rgba(2,18,24,0.78)] px-3 py-1 font-mono text-[10px] uppercase tracking-wider text-[#00F5B8] backdrop-blur-md sm:text-[11px]"
        >
          <button
            type="button"
            onClick={() => {
              setImmersionHudOpen(true);
              setIsRemixOpen(true);
            }}
            data-testid="open-immersion-hud-btn"
            aria-label="Open WizFrame HUD and export (Alt+G)"
            className="truncate text-left hover:text-[#FFB000] cursor-pointer"
          >
            [ALT+G] WIZFRAME // EXPORT CHIMERA LAB
          </button>
        </div>
      ) : isMonochromeArchive ? (
        <div
          data-testid="immersion-hud-indicator"
          data-hub-own-design=""
          className="fixed bottom-3 right-3 z-40 flex max-w-[calc(100vw-1.5rem)] items-center gap-2 border-2 border-[#000000] bg-[#FFFFFF] px-3 py-1.5 font-mono text-[10px] font-bold uppercase tracking-wider text-[#000000] shadow-[2px_2px_0px_#000000] sm:text-[11px]"
        >
          <button
            type="button"
            onClick={() => {
              setImmersionHudOpen(true);
              setIsRemixOpen(true);
            }}
            data-testid="open-immersion-hud-btn"
            className="truncate text-left hover:underline cursor-pointer"
          >
            [ALT+G] WIZFRAME // EXPORT ARCHIVE
          </button>
        </div>
      ) : (
        <div
          data-testid="immersion-hud-indicator"
          data-hub-own-design=""
          className="fixed bottom-3 right-3 z-40 flex max-w-[calc(100vw-1.5rem)] flex-wrap items-center gap-2 rounded-full border border-zinc-800/75 bg-black/75 px-3 py-1 font-mono text-[10px] text-zinc-400 backdrop-blur-sm transition hover:border-red-900/70 hover:text-zinc-200"
        >
          <button
            type="button"
            onClick={() => setImmersionHudOpen(true)}
            data-testid="open-immersion-hud-btn"
            className="text-left hover:text-white cursor-pointer"
          >
            Press [Alt+G] for WizFrame / Export | [?debug=true] for Debug
          </button>
          <button
            type="button"
            onClick={() => {
              if (typeof window !== "undefined") {
                window.dispatchEvent(new CustomEvent("genui:toggle-debug"));
              }
            }}
            data-testid="toggle-immersion-debug-btn"
            className="rounded border border-zinc-800 bg-zinc-950/90 px-1.5 py-0.5 text-[9px] text-zinc-300 hover:border-red-500/60 hover:text-red-300 cursor-pointer"
          >
            Debug
          </button>
        </div>
      )}

      <main
        className={`flex min-w-0 flex-1 flex-col items-center ${
          isFullBleedViewport ? "p-0" : "p-3 sm:p-5 lg:p-6 bg-[#FAFAFA]"
        }`}
      >
        {isWireframeMode && (
          <div
            role="group"
            aria-label="Wireframe workspace view"
            data-testid="wireframe-view-switcher"
            className="mb-2 flex w-fit self-start items-center gap-1 rounded-full border border-[#E2E8F0] bg-white p-1 shadow-sm 2xl:hidden"
          >
            <button
              type="button"
              onClick={() => {
                setIsWireframePreviewOpen(false);
                setIsWireframePreviewExpanded(false);
              }}
              aria-pressed={!isWireframePreviewOpen}
              data-testid="wireframe-show-canvas-btn"
              className={`inline-flex min-h-[34px] items-center justify-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition focus-visible:outline-2 focus-visible:outline-[#1351D8] focus-visible:outline-offset-1 cursor-pointer ${
                !isWireframePreviewOpen
                  ? "bg-[#1351D8] text-white shadow-xs"
                  : "text-[#64748B] hover:bg-[#F8FAFC] hover:text-[#0F172A]"
              }`}
            >
              <PenTool aria-hidden="true" className="h-4 w-4" />
              Canvas
            </button>
            <button
              type="button"
              onClick={() => {
                setIsWireframePreviewOpen(true);
                setIsWireframePreviewExpanded(false);
              }}
              aria-pressed={isWireframePreviewOpen}
              data-testid="wireframe-show-preview-btn"
              className={`inline-flex min-h-[34px] items-center justify-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition focus-visible:outline-2 focus-visible:outline-[#1351D8] focus-visible:outline-offset-1 cursor-pointer ${
                isWireframePreviewOpen
                  ? "bg-[#1351D8] text-white shadow-xs"
                  : "text-[#64748B] hover:bg-[#F8FAFC] hover:text-[#0F172A]"
              }`}
            >
              <Monitor aria-hidden="true" className="h-4 w-4" />
              Preview
            </button>
          </div>
        )}
        <div
          className={
            isWireframeMode
              ? "grid w-full max-w-[1760px] grid-cols-1 items-start gap-3 sm:gap-5 2xl:grid-cols-12"
              : "contents"
          }
        >
          {isWireframeMode && (
            <div
              className={
                isWireframePreviewOpen
                  ? isWireframePreviewExpanded
                    ? "hidden"
                    : "hidden min-w-0 2xl:col-span-6 2xl:block"
                  : "min-w-0 2xl:col-span-12"
              }
            >
              <Suspense
                fallback={
                  <div
                    data-testid="wireframe-architect-loading"
                    className="hub-card flex h-[calc(100dvh-10rem)] min-h-[420px] max-h-[960px] items-center justify-center font-mono text-xs text-[#52525B]"
                  >
                    Loading Wireframe Architect (@excalidraw/excalidraw)...
                  </div>
                }
              >
                <LazyWireframeArchitectCanvas
                  slug={template.manifest.slug}
                  templateTitle={template.manifest.title}
                  catalog={template.catalog}
                  baseSpec={templateBaseSpec}
                  colorScheme={
                    lightModeRestored
                      ? "light"
                      : template.manifest.theme.defaultColorScheme
                  }
                  initialScene={initialWireframeScene}
                  isPreviewOpen={isWireframePreviewOpen}
                  onTogglePreview={() => {
                    setIsWireframePreviewOpen((isOpen) => !isOpen);
                    setIsWireframePreviewExpanded(false);
                  }}
                  onCompiledSpec={handleWireframeCompiled}
                />
              </Suspense>
            </div>
          )}

          <div
            className={
              isWireframeMode
                ? isWireframePreviewOpen
                  ? isWireframePreviewExpanded
                    ? "flex w-full min-w-0 flex-col justify-center 2xl:col-span-12"
                    : "flex w-full min-w-0 flex-col justify-center 2xl:col-span-6"
                  : "hidden"
                : "contents"
            }
          >
            <div
              id="viewport-stage"
              aria-labelledby={isWireframeMode ? "wireframe-preview-heading" : undefined}
              data-testid="viewport-stage"
              data-viewport={
                isFullscreen
                  ? "fullscreen"
                  : isImmersedHidden
                    ? "immersion"
                    : viewport
              }
              className={`studio-viewport-stage min-w-0 overflow-hidden ${
                isWireframeMode
                  ? "h-[calc(100dvh-10rem)] min-h-[420px] max-h-[960px] w-full rounded-xl border border-[#D4D4D8] shadow-[0_16px_48px_-22px_rgba(9,9,11,0.3)]"
                  : isFullBleedViewport
                    ? "w-full min-h-dvh"
                    : `${VIEWPORT_WIDTH_CLASS[viewport]} rounded-xl border border-[#E4E4E7] shadow-[0_12px_36px_-16px_rgba(9,9,11,0.12)]`
              }`}
            >
              {isWireframeMode ? (
                isWireframePreviewOpen ? (
                  <DeviceViewportPreview
                    viewport={viewport}
                    onChangeViewport={setViewport}
                    slug={template.manifest.slug}
                    spec={currentSpec}
                    isExpanded={isWireframePreviewExpanded}
                    onToggleExpanded={() =>
                      setIsWireframePreviewExpanded((expanded) => !expanded)
                    }
                  />
                ) : null
              ) : (
                <ScopedTemplateContainer
                  slug={template.manifest.slug}
                  themeCss={template.themeCss}
                  theme={template.manifest.theme}
                  colorSchemeOverride={lightModeRestored ? "light" : undefined}
                >
                  <JSONUIProvider registry={safeRegistry} store={timeTravelStore}>
                    <SafeGenUIRenderer
                      spec={currentSpec}
                      registry={safeRegistry}
                      catalog={template.catalog}
                      loading={isStreaming}
                      telemetryTracker={telemetryTracker}
                      healedDiagnostics={healedDiagnostics}
                    />
                  </JSONUIProvider>
                </ScopedTemplateContainer>
              )}
            </div>
          </div>
        </div>
      </main>

      <TemplateXRayDrawer
        isOpen={isXRayOpen}
        onClose={() => setIsXRayOpen(false)}
        templateTitle={template.manifest.title}
        templateSlug={template.manifest.slug}
        catalog={template.catalog}
        telemetry={telemetry}
        patchLog={patchLog}
        currentSpec={currentSpec}
        onInjectChaosPacket={handleInjectChaosPacket}
      />

      <TemplateExportDialog
        isOpen={isExportOpen}
        onClose={() => setIsExportOpen(false)}
        template={template}
        wireframeExport={wireframeExport}
      />
    </div>
  );
};
