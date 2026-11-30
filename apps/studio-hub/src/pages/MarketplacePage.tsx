import React, { useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  ArrowUp,
  ArrowUpRight,
  Check,
  Copy,
  Cpu,
  Download,
  ExternalLink,
  FileCode2,
  FileText,
  Layers,
  PackageCheck,
  Pause,
  Play,
  Plus,
  Search,
  ShieldCheck,
  Sparkles,
  Terminal,
  X,
} from "lucide-react";
import {
  getTemplateBySlug,
  getTemplateCounts,
  listTemplates,
  MARKETPLACE_FILTER_TAGS,
  type DualModeTemplateEntry,
  type MarketplaceFilterTag,
  type TemplateMode,
} from "@genui-studio/templates";
import { HeroWorkbenchDemo } from "../components/HeroWorkbenchDemo.js";
import { TemplateExportDialog } from "../components/TemplateExportDialog.js";
import {
  SAMPLE_WIREFRAME_FALLBACK_SLUG,
  SAMPLE_WIREFRAME_SLUG,
} from "../lib/workbench-entry.js";

export interface MarketplacePageProps {
  onOpenPreview: (slug: string) => void;
  /** Opens the workbench with Wireframe Architect and the sample scene loaded. */
  onOpenSampleWireframe?: () => void;
  /** Opens the playable workbench (`/play`) with the flagship playable starter. */
  onOpenPlayableStarter?: () => void;
}

type ComposerMode = "playable" | "wireframe" | "master-prompt";

const COMPOSER_TABS: readonly {
  readonly id: ComposerMode;
  readonly label: string;
  readonly placeholder: string;
  readonly helperLabel: string;
  readonly icon: typeof Sparkles;
}[] = [
  {
    id: "playable",
    label: "Playable UI",
    placeholder:
      "Describe an interactive UI, puzzle, or state flow to launch in WizFrame (or press Enter to play Signal Relay Vault offline)...",
    helperLabel: "Offline Ready · 0 API keys",
    icon: Sparkles,
  },
  {
    id: "wireframe",
    label: "Wireframe to UI",
    placeholder:
      "Sketch catalog blocks and arrow bindings in Excalidraw Wireframe Architect — compiles deterministically with zero LLM calls...",
    helperLabel: "Excalidraw · Zero-LLM Compiler",
    icon: Layers,
  },
  {
    id: "master-prompt",
    label: "Master Prompt (.md)",
    placeholder:
      "Paste a structured Markdown PRD or launch /play to upload a .md spec with preserved backend constraints and reachability audit...",
    helperLabel: "BYO-LLM Optional · Spec Audit",
    icon: FileText,
  },
];

const PIPELINE_STEPS: readonly {
  readonly title: string;
  readonly detail: string;
}[] = [
  {
    title: "Create or load a spec",
    detail: "Start from Signal Relay Vault, a wireframe sketch, or optional Quick Vibe / Master Prompt",
  },
  {
    title: "Configure rules",
    detail: "Sanitized Trigger → Guard → Effect rules with schema-healed props and offline Pivot Macros",
  },
  {
    title: "Play & inspect flow",
    detail: "Click, drag, and tick through the live UI while Flow Map pulses fired rules and history records snapshots",
  },
  {
    title: "Fuzz & replay traces",
    detail: "Verify whether win/lose outcomes are reachable with fast-check, catch dead rules, and replay shortest traces",
  },
  {
    title: "Export the result",
    detail: "Download a runnable Next.js 15 starter or an executable Agent Skill & Contract Pack (.zip)",
  },
];

const FLAGSHIP_SLUGS = [
  "afterdark-horror",
  "ninety9-archive",
  "cmos-cloud-bios",
  "neuro-chimera-synth",
] as const;

const FLAGSHIP_ARCHITECTURAL_NOTES: Record<string, string> = {
  "afterdark-horror":
    "5 WebGL cemetery & crypt scenes via THREE.InstancedMesh, procedural Web Audio synthesis, and dark-to-light theme restoration inside a scoped container.",
  "ninety9-archive":
    "Strict 5-tone monochrome token governance, 6 multi-page routes, 34 indexed 1990s dossiers, playable 1-bit arcade, and deterministic live JSONL remixes.",
  "cmos-cloud-bios":
    "Keyboard-first 1994 Award BIOS state machine, 3D PCB thermal twin, FSK modem audio, and deterministic Terraform, Docker Compose, and Vercel IaC compilation.",
  "neuro-chimera-synth":
    "Physarum bio-SQL network simulator, recursive-descent SQL parser with EXPLAIN cost planner, 3 local deterministic optimizer agents, and Web Audio FM synth.",
};

const CORE_PILLARS: readonly {
  readonly icon: typeof Cpu;
  readonly title: string;
  readonly summary: string;
  readonly metric: string;
}[] = [
  {
    icon: Cpu,
    title: "Playable behavioral engine & live Flow Map",
    summary:
      "Execute declarative Trigger → Guard → Effect rules on TimeTravelStateStore with Web Audio synth, live SVG rule pulses, and fast-check winnability fuzzing.",
    metric: "/play Signal Relay Vault · shortestTraces",
  },
  {
    icon: ShieldCheck,
    title: "Dual-mode BYO-LLM & zero-LLM wireframe compiler",
    summary:
      "Stream Quick Vibes or Markdown Master Prompts via Yantra AI / OpenAI / Gemini / Ollama with rollback safety, or compile Excalidraw & Pivot Macros offline.",
    metric: "0 fake NLP · 3-color DFS + Zod healing",
  },
  {
    icon: PackageCheck,
    title: "Universal Agent Skill Packs & Next.js 15 export",
    summary:
      "Export executable AppDriver contract suites (passing reference-driver vs failing production stub) for Kiro/Cursor/Claude Code/Codex, or runnable Next.js 15 starters.",
    metric: "MIT license · 163 automated tests",
  },
];

const SHOWCASE_SCREENSHOTS: Record<
  string,
  { readonly src: string; readonly alt: string; readonly badge: string }
> = {
  "afterdark-horror": {
    src: "/images/wizframe/app-afterdark.png",
    alt: "AFTERDARK 2.0 3D WebGL cemetery gates and Light Mode warning sign",
    badge: "WebGL · 5 Zones",
  },
  "ninety9-archive": {
    src: "/images/wizframe/app-ninety9.png",
    alt: "NINETY9 1997 monochrome workstation archive with 5-tone palette and archival plates",
    badge: "5-Tone Mono · 6 Routes",
  },
  "cmos-cloud-bios": {
    src: "/images/wizframe/app-cmos-bios.png",
    alt: "BIOS // NECROMANCER 1994 Award CMOS setup utility with 3D motherboard twin and cloud telemetry",
    badge: "3D PCB · IaC Compiler",
  },
  "neuro-chimera-synth": {
    src: "/images/wizframe/app-chimera-lab.png",
    alt: "CHIMERA // LAB bioluminescent Physarum query network and SQL EXPLAIN cost optimizer",
    badge: "Bio-SQL · 3 Local Agents",
  },
};

/**
 * Live-captured responsive screenshots for the 4 featured foundation applications
 * (served from docs/screenshots via /images/wizframe/* with explicit 16:10 dimensions).
 */
const ShowcaseThumbnail: React.FC<{ readonly slug: string }> = ({ slug }) => {
  const media = SHOWCASE_SCREENSHOTS[slug] ?? SHOWCASE_SCREENSHOTS["neuro-chimera-synth"]!;
  return (
    <div className="relative aspect-[16/10] w-full overflow-hidden border-b border-[#E2E8F0] bg-[#09090B]">
      <img
        src={media.src}
        alt={media.alt}
        width={1440}
        height={900}
        loading="lazy"
        decoding="async"
        className="h-full w-full object-cover object-top"
      />
      <span className="pointer-events-none absolute top-3 right-3 rounded-full border border-white/15 bg-[#0F172A]/80 px-2.5 py-0.5 font-mono text-[0.625rem] font-medium text-white backdrop-blur-xs">
        {media.badge}
      </span>
    </div>
  );
};

/**
 * Split editorial showcase cloning the clean white card + two-tone heading + curved arrow
 * composition, spotlighting our single responsive animated walkthrough GIF.
 */
const WalkthroughShowcaseSection: React.FC<{
  readonly onOpenPlayableStarter?: () => void;
  readonly onOpenWorkbench: () => void;
}> = ({ onOpenPlayableStarter, onOpenWorkbench }) => {
  const [paused, setPaused] = useState(false);

  return (
    <section
      id="walkthrough"
      className="scroll-mt-20 mx-auto max-w-[1160px] px-4 pt-6 pb-14 sm:px-6 sm:pt-10 sm:pb-20"
    >
      <div
        data-testid="hero-animated-walkthrough"
        className="wiz-showcase-frame p-5 sm:p-8 lg:p-11"
      >
        <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12 lg:gap-10">
          {/* Left Editorial Column: Two-Tone Heading + Curved Arrow + Floating Mini-Card */}
          <div className="space-y-6 lg:col-span-5">
            <div className="space-y-2">
              <div className="relative inline-block">
                <h2 className="font-bold tracking-[-0.035em] text-[#0F172A] text-[clamp(1.75rem,1.25rem+1.7vw,2.5rem)] leading-[1.08]">
                  Play &amp; Verify Flows
                  <span className="block text-[#1351D8]">in seconds!</span>
                </h2>
                {/* Delicate curved cobalt arrow pointing toward the walkthrough frame on desktop */}
                <svg
                  aria-hidden="true"
                  viewBox="0 0 116 42"
                  fill="none"
                  className="pointer-events-none hidden lg:block absolute -right-24 bottom-1 w-24 text-[#1351D8]"
                >
                  <path
                    d="M4 33C36 33 74 26 108 7"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                  />
                  <path
                    d="M96 5L110 6.5L103 19"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </div>
              <p className="hub-body-copy max-w-[40ch] text-sm text-[#475569] leading-relaxed">
                Watch Signal Relay Vault run live from first click to verified win,
                fast-check reachability fuzzing, Live Flow Map, and dual export.
              </p>
            </div>

            {/* Floating Summary Card (echoes the floating white card in reference Image 1) */}
            <div className="wiz-float-card p-4 sm:p-5 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-0.5">
                  <div className="text-sm font-bold tracking-tight text-[#0F172A]">
                    Signal Relay Vault
                  </div>
                  <div className="font-mono text-[0.6875rem] text-[#64748B]">
                    14 rules · 300 fuzz sessions · 0 API keys
                  </div>
                </div>
                <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[#BFDBFE] bg-[#EFF6FF] px-2.5 py-0.5 font-mono text-[0.625rem] font-semibold text-[#1351D8]">
                  <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-[#1351D8]" />
                  Live GIF
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-2 py-2">
                  <div className="font-mono text-xs font-bold text-[#0F172A]">Play</div>
                  <div className="text-[0.6875rem] text-[#64748B]">Rules live</div>
                </div>
                <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-2 py-2">
                  <div className="font-mono text-xs font-bold text-[#1351D8]">Fuzz</div>
                  <div className="text-[0.6875rem] text-[#64748B]">Win trace</div>
                </div>
                <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-2 py-2">
                  <div className="font-mono text-xs font-bold text-[#0F172A]">Export</div>
                  <div className="text-[0.6875rem] text-[#64748B]">Next / Skill</div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                {onOpenPlayableStarter ? (
                  <button
                    type="button"
                    onClick={onOpenPlayableStarter}
                    className="inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-full bg-[#1351D8] px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-[#0F42B5] transition cursor-pointer focus-visible:outline-2 focus-visible:outline-[#1351D8] focus-visible:outline-offset-2"
                  >
                    <span>Launch Workbench</span>
                    <ArrowRight aria-hidden="true" className="h-3.5 w-3.5" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={onOpenWorkbench}
                    className="inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-full bg-[#1351D8] px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-[#0F42B5] transition cursor-pointer focus-visible:outline-2 focus-visible:outline-[#1351D8] focus-visible:outline-offset-2"
                  >
                    <span>Open Workbench</span>
                    <ArrowRight aria-hidden="true" className="h-3.5 w-3.5" />
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setPaused((prev) => !prev)}
                  data-testid="hero-walkthrough-pause-btn"
                  className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-full border border-[#CBD5E1] bg-white px-3.5 py-2 text-xs font-medium text-[#0F172A] hover:bg-[#F8FAFC] transition cursor-pointer focus-visible:outline-2 focus-visible:outline-[#1351D8] focus-visible:outline-offset-2"
                >
                  {paused ? (
                    <>
                      <Play aria-hidden="true" className="h-3.5 w-3.5 text-[#1351D8]" />
                      <span>Play</span>
                    </>
                  ) : (
                    <>
                      <Pause aria-hidden="true" className="h-3.5 w-3.5 text-[#475569]" />
                      <span>Pause</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>

          {/* Right Media Column: Single Responsive 16:10 Animated Walkthrough GIF */}
          <figure className="m-0 lg:col-span-7">
            <div className="wiz-float-card overflow-hidden p-1.5 sm:p-2">
              <div className="relative aspect-[16/10] w-full overflow-hidden rounded-[0.875rem] bg-[#09090B]">
                {paused ? (
                  <img
                    src="/images/wizframe/wizframe-workbench.png"
                    alt="WizFrame Signal Relay Vault playable workbench in its winning state"
                    width={1440}
                    height={900}
                    fetchPriority="high"
                    decoding="async"
                    className="h-full w-full object-contain"
                  />
                ) : (
                  <picture className="block h-full w-full">
                    <source
                      media="(prefers-reduced-motion: reduce)"
                      srcSet="/images/wizframe/wizframe-workbench.png"
                    />
                    <img
                      src="/images/wizframe/wizframe-demo.gif"
                      alt="WizFrame animated walkthrough: play Signal Relay Vault to win, verify reachability with fast-check fuzzing, inspect the Live Flow Map, and open the dual Export dialog"
                      width={1080}
                      height={675}
                      fetchPriority="high"
                      decoding="async"
                      className="h-full w-full object-contain"
                    />
                  </picture>
                )}
              </div>
            </div>
          </figure>
        </div>
      </div>
    </section>
  );
};

export const MarketplacePage: React.FC<MarketplacePageProps> = ({
  onOpenPreview,
  onOpenSampleWireframe,
  onOpenPlayableStarter,
}) => {
  const [composerMode, setComposerMode] = useState<ComposerMode>("playable");
  const [promptDraft, setPromptDraft] = useState("");
  const [scrolled, setScrolled] = useState(false);
  const [modeFilter, setModeFilter] = useState<"all" | TemplateMode>("all");
  const [activeTag, setActiveTag] = useState<"all" | MarketplaceFilterTag>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [copiedSlug, setCopiedSlug] = useState<string | null>(null);
  const [exportTemplate, setExportTemplate] =
    useState<DualModeTemplateEntry | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const onScroll = () => setScrolled(window.scrollY > 36);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const counts = getTemplateCounts();

  const filteredTemplates = useMemo(
    () =>
      listTemplates({
        mode: modeFilter,
        tag: activeTag,
        tier: "all",
        searchQuery,
      }),
    [modeFilter, activeTag, searchQuery],
  );

  const featuredFlagships = useMemo(
    () =>
      FLAGSHIP_SLUGS.map((slug) => getTemplateBySlug(slug)).filter(
        (t): t is DualModeTemplateEntry => Boolean(t),
      ),
    [],
  );

  const primaryWorkbenchSlug = useMemo(() => {
    const preferred =
      getTemplateBySlug(SAMPLE_WIREFRAME_SLUG) ??
      getTemplateBySlug(SAMPLE_WIREFRAME_FALLBACK_SLUG);
    return (
      preferred?.manifest.slug ??
      filteredTemplates[0]?.manifest.slug ??
      SAMPLE_WIREFRAME_FALLBACK_SLUG
    );
  }, [filteredTemplates]);

  const openWorkbench = () => {
    if (onOpenSampleWireframe) onOpenSampleWireframe();
    else onOpenPreview(primaryWorkbenchSlug);
  };

  const handleComposerLaunch = () => {
    if (composerMode === "wireframe") {
      openWorkbench();
      return;
    }
    if (onOpenPlayableStarter) onOpenPlayableStarter();
    else openWorkbench();
  };

  const handleCopyCommand = (command: string, key: string) => {
    if (navigator?.clipboard?.writeText) {
      void navigator.clipboard.writeText(command);
      setCopiedSlug(key);
      setTimeout(() => setCopiedSlug(null), 1800);
    }
  };

  const activeComposerTab =
    COMPOSER_TABS.find((t) => t.id === composerMode) ?? COMPOSER_TABS[0]!;

  const hasActiveFilters =
    modeFilter !== "all" || activeTag !== "all" || searchQuery.trim().length > 0;

  return (
    <div className="min-h-dvh bg-white text-[#0F172A] flex flex-col selection:bg-[#DBEAFE] selection:text-[#1E3A8A]">
      {/* Skip link targeting the main heading per WCAG 2.4.1 & screen magnifier best practice */}
      <a href="#main-content" className="visually-hidden hub-skip-link">
        Skip to main content
      </a>

      {/* 1. Adaptive Minimal Navigation Bar (transparent over cobalt hero, crisp white when scrolled) */}
      <header
        className={`fixed inset-x-0 top-0 z-30 transition-colors duration-200 ${
          scrolled
            ? "border-b border-[#E2E8F0] bg-white/92 backdrop-blur-md shadow-2xs"
            : "border-b border-white/10 bg-[#1252BE]/30 backdrop-blur-md"
        }`}
      >
        <div className="mx-auto flex h-16 max-w-[1160px] items-center justify-between gap-2 px-4 sm:gap-3 sm:px-6">
          <a
            href="#top"
            className={`flex min-w-0 items-center gap-2.5 rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 ${
              scrolled
                ? "text-[#0F172A] focus-visible:outline-[#1351D8]"
                : "text-white focus-visible:outline-white"
            }`}
          >
            <span
              aria-hidden="true"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#1E3A8A] shadow-sm ring-2 ring-[#BFDBFE]"
            >
              <svg viewBox="0 0 32 32" className="h-8 w-8" fill="none">
                <path
                  d="M7.6 13.2c3.3-1.1 6.3-3.4 9.4-9.1 1.4 3.6 4 6.2 7.4 8.1-5.1 2.2-11.2 2.8-16.8 1Z"
                  fill="#60A5FA"
                  stroke="#BFDBFE"
                  strokeLinejoin="round"
                  strokeWidth="1.1"
                />
                <path
                  d="M6 14.1c5.9-2.1 14.2-2.1 20 0-2.6 2.5-16.9 3.3-20 0Z"
                  fill="#FBBF24"
                />
                <path
                  d="m16.7 6.8.7 1.5 1.6.2-1.2 1.1.3 1.6-1.4-.8-1.4.8.3-1.6-1.2-1.1 1.6-.2.7-1.5Z"
                  fill="#FEF3C7"
                />
                <path
                  d="M10 15.1c1.7-1 9.9-1 11.8.1l-.4 5.4c-.2 2.6-2.1 4.5-5.6 7.1-3.5-2.6-5.4-4.5-5.6-7.1l-.2-5.5Z"
                  fill="#F8FAFC"
                />
                <path
                  d="M12.1 15.5c1.1-.8 5.9-.8 7 0l-.5 3.4c-.3 1.6-1.4 2.4-3 2.4s-2.7-.8-3-2.4l-.5-3.4Z"
                  fill="#F4C99A"
                />
                <path
                  d="M13.8 17.4h.1m3.9 0h.1"
                  stroke="#1E293B"
                  strokeLinecap="round"
                  strokeWidth="1.3"
                />
                <path
                  d="M14.4 19.2c.8.5 1.6.5 2.4 0"
                  stroke="#92400E"
                  strokeLinecap="round"
                  strokeWidth=".9"
                />
              </svg>
            </span>
            <span className="wiz-brand-wordmark truncate font-normal">
              WizFrame
            </span>
            <span
              className={`hidden rounded-full px-2 py-0.5 font-mono text-[0.625rem] font-medium lg:inline ${
                scrolled
                  ? "border border-[#E2E8F0] bg-[#F8FAFC] text-[#475569]"
                  : "border border-white/25 bg-white/15 text-white"
              }`}
            >
              Interactive UI Workbench
            </span>
          </a>

          <nav
            aria-label="Primary"
            className="hidden items-center gap-1 md:flex"
          >
            {(
              [
                ["#walkthrough", "Walkthrough"],
                ["#workflow", "Architecture"],
                ["#featured", "Applications"],
                ["#catalog", `Registry (${counts.total})`],
              ] as const
            ).map(([href, label]) => (
              <a
                key={href}
                href={href}
                className={`inline-flex min-h-[34px] items-center rounded-full px-3 text-[0.8125rem] font-medium transition focus-visible:outline-2 focus-visible:outline-offset-2 ${
                  scrolled
                    ? "text-[#475569] hover:bg-[#F1F5F9] hover:text-[#0F172A] focus-visible:outline-[#1351D8]"
                    : "text-white/95 hover:bg-white/15 hover:text-white focus-visible:outline-white"
                }`}
              >
                {label}
              </a>
            ))}
          </nav>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={openWorkbench}
              data-testid="header-open-sample-wireframe"
              className={`hidden sm:inline-flex min-h-[36px] items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold transition cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 ${
                scrolled
                  ? "border border-[#1351D8] bg-white text-[#1351D8] hover:bg-[#EFF6FF] focus-visible:outline-[#1351D8]"
                  : "bg-white text-[#0F172A] shadow-xs hover:bg-[#F8FAFC] focus-visible:outline-white"
              }`}
            >
              <span>Wireframe Architect</span>
            </button>
            {onOpenPlayableStarter ? (
              <button
                type="button"
                onClick={onOpenPlayableStarter}
                data-testid="header-open-playable-starter"
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full bg-[#1351D8] px-3.5 py-1.5 text-xs font-semibold text-white shadow-xs hover:bg-[#0F42B5] transition cursor-pointer focus-visible:outline-2 focus-visible:outline-white focus-visible:outline-offset-2 sm:px-4"
              >
                <span>Play Workbench</span>
                <ArrowUpRight aria-hidden="true" className="h-3.5 w-3.5" />
              </button>
            ) : null}
          </div>
        </div>
      </header>

      <main id="top" className="flex-1">
        {/* 2. Atmospheric Sky-Blue Hero + Tabbed Composer Card + Preset Pills */}
        <section className="wiz-hero-sky relative overflow-hidden pt-28 pb-16 sm:pt-36 sm:pb-24">
          <div className="relative mx-auto max-w-[1160px] px-4 sm:px-6">
            {/* Editorial Dual-Font Display Heading */}
            <div className="mx-auto max-w-[820px] text-center space-y-2">
              <h1
                id="main-content"
                tabIndex={-1}
                className="text-white focus:outline-none"
              >
                <span className="hub-display-heading block font-bold tracking-[-0.04em] text-white drop-shadow-[0_2px_14px_rgba(12,52,131,0.18)]">
                  wizframe ui workbench.
                </span>
                <span className="wiz-hero-serif block text-white/95 drop-shadow-[0_2px_14px_rgba(12,52,131,0.16)]">
                  from wireframe to playable app.
                </span>
              </h1>
            </div>

            {/* Docked 3-Tab Composer Box */}
            <div className="mx-auto mt-8 max-w-[760px] sm:mt-10">
              {/* Top Docked Mode Tabs (single flush row across mobile & desktop) */}
              <div
                role="tablist"
                aria-label="WizFrame authoring input mode"
                className="hub-scroll-row items-end justify-start gap-1 px-1 sm:justify-center sm:gap-1.5 sm:px-2"
              >
                {COMPOSER_TABS.map(({ id, label, icon: Icon }) => {
                  const active = composerMode === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setComposerMode(id)}
                      className={`inline-flex min-h-[36px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-t-xl px-3 py-1.5 text-[0.75rem] font-semibold transition cursor-pointer focus-visible:outline-2 focus-visible:outline-[#1351D8] focus-visible:outline-offset-1 sm:min-h-[38px] sm:px-4 sm:py-2 sm:text-[0.8125rem] ${
                        active
                          ? "bg-white text-[#1351D8] shadow-[0_-4px_18px_rgba(15,23,42,0.08)]"
                          : "bg-white/80 text-[#334155] backdrop-blur-xs hover:bg-white hover:text-[#0F172A]"
                      }`}
                    >
                      <Icon aria-hidden="true" className="h-3.5 w-3.5" />
                      <span>{label}</span>
                    </button>
                  );
                })}
              </div>

              {/* White Composer Shell */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleComposerLaunch();
                }}
                className="wiz-composer-shell p-3.5 sm:p-4"
              >
                <label htmlFor="wizframe-hero-brief" className="visually-hidden">
                  Describe the interactive UI or wireframe you want to build
                </label>
                <textarea
                  id="wizframe-hero-brief"
                  rows={3}
                  value={promptDraft}
                  onChange={(e) => setPromptDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      handleComposerLaunch();
                    }
                  }}
                  placeholder={activeComposerTab.placeholder}
                  className="w-full resize-none border-0 bg-transparent px-1.5 py-1 text-sm text-[#0F172A] placeholder:text-[#64748B] focus:outline-none sm:text-[0.9375rem]"
                />

                <div className="mt-2 flex items-end justify-between gap-2 border-t border-[#F1F5F9] pt-3">
                  <div className="flex min-w-0 flex-wrap items-center gap-1.5 sm:gap-2">
                    {onOpenPlayableStarter ? (
                      <button
                        type="button"
                        onClick={onOpenPlayableStarter}
                        data-testid="hero-open-playable-starter"
                        className="inline-flex min-h-[34px] items-center gap-1.5 rounded-full border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-1 text-xs font-semibold text-[#0F172A] hover:border-[#BFDBFE] hover:bg-[#EFF6FF] hover:text-[#1351D8] transition cursor-pointer focus-visible:outline-2 focus-visible:outline-[#1351D8] focus-visible:outline-offset-1"
                      >
                        <Plus aria-hidden="true" className="h-3.5 w-3.5 text-[#1351D8]" />
                        <span>Play Signal Relay Vault</span>
                      </button>
                    ) : null}

                    <button
                      type="button"
                      onClick={openWorkbench}
                      data-testid="hero-open-sample-wireframe"
                      className="inline-flex min-h-[34px] items-center gap-1.5 rounded-full border border-[#E2E8F0] bg-white px-3 py-1 text-xs font-medium text-[#334155] hover:border-[#CBD5E1] hover:bg-[#F8FAFC] transition cursor-pointer focus-visible:outline-2 focus-visible:outline-[#1351D8] focus-visible:outline-offset-1"
                    >
                      <Layers aria-hidden="true" className="h-3.5 w-3.5 text-[#475569]" />
                      <span>Open Sample Wireframe in Workbench</span>
                    </button>

                    <span className="hidden items-center gap-1 rounded-full border border-[#E2E8F0] bg-white px-2.5 py-1 font-mono text-[0.6875rem] text-[#475569] sm:inline-flex">
                      <FileCode2 aria-hidden="true" className="h-3 w-3 text-[#1351D8]" />
                      <span>{activeComposerTab.helperLabel}</span>
                    </span>
                  </div>

                  <button
                    type="submit"
                    aria-label={
                      composerMode === "wireframe"
                        ? "Open Wireframe Architect"
                        : "Launch WizFrame Playable Workbench"
                    }
                    className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#1351D8] text-white shadow-xs hover:bg-[#0F42B5] transition cursor-pointer focus-visible:outline-2 focus-visible:outline-[#1351D8] focus-visible:outline-offset-2"
                  >
                    <ArrowUp aria-hidden="true" className="h-4 w-4" />
                  </button>
                </div>
              </form>

              {/* Frosted Preset Pills Directly Below the Composer (Image 2 Rhythm) */}
              <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
                {onOpenPlayableStarter ? (
                  <button
                    type="button"
                    onClick={onOpenPlayableStarter}
                    className="inline-flex min-h-[34px] items-center gap-1.5 rounded-full border border-white/25 bg-[#0F172A]/50 px-3.5 py-1.5 text-xs font-medium text-white backdrop-blur-md hover:bg-[#0F172A]/65 transition cursor-pointer focus-visible:outline-2 focus-visible:outline-white focus-visible:outline-offset-2"
                  >
                    <Sparkles aria-hidden="true" className="h-3.5 w-3.5 text-[#93C5FD]" />
                    <span>Signal Relay Vault</span>
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={openWorkbench}
                  className="inline-flex min-h-[34px] items-center gap-1.5 rounded-full border border-white/25 bg-[#0F172A]/50 px-3.5 py-1.5 text-xs font-medium text-white backdrop-blur-md hover:bg-[#0F172A]/65 transition cursor-pointer focus-visible:outline-2 focus-visible:outline-white focus-visible:outline-offset-2"
                >
                  <Layers aria-hidden="true" className="h-3.5 w-3.5 text-[#93C5FD]" />
                  <span>Wireframe Sample</span>
                </button>
                {(
                  [
                    ["afterdark-horror", "AFTERDARK 2.0"],
                    ["ninety9-archive", "NINETY9 Archive"],
                    ["cmos-cloud-bios", "BIOS // NECROMANCER"],
                    ["neuro-chimera-synth", "CHIMERA // LAB"],
                  ] as const
                ).map(([slug, label]) => (
                  <button
                    key={slug}
                    type="button"
                    onClick={() => onOpenPreview(slug)}
                    className="inline-flex min-h-[34px] items-center gap-1.5 rounded-full border border-white/25 bg-[#0F172A]/50 px-3.5 py-1.5 text-xs font-medium text-white backdrop-blur-md hover:bg-[#0F172A]/65 transition cursor-pointer focus-visible:outline-2 focus-visible:outline-white focus-visible:outline-offset-2"
                  >
                    <span>{label}</span>
                  </button>
                ))}
              </div>

              <div className="mt-5 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 font-mono text-[0.6875rem] text-[#334155]">
                <span>MIT licensed</span>
                <span aria-hidden="true">·</span>
                <span>Offline-ready + optional BYO-LLM (.env.local)</span>
                <span aria-hidden="true">·</span>
                <span>163 automated tests &amp; fast-check PBT</span>
              </div>
            </div>
          </div>
        </section>

        {/* 3. Editorial White Showcase Card (Image 1 Layout) with Single Responsive Animated GIF */}
        <WalkthroughShowcaseSection
          onOpenPlayableStarter={onOpenPlayableStarter}
          onOpenWorkbench={openWorkbench}
        />

        {/* 4. 5-Step Pipeline Rail + Live Wireframe Compiler Sandbox */}
        <section className="mx-auto max-w-[1160px] px-4 pb-16 sm:px-6 sm:pb-20 space-y-8">
          <ol
            role="list"
            data-testid="first-success-steps"
            aria-label="Wireframe-to-application pipeline"
            className="grid grid-cols-1 gap-px overflow-hidden rounded-2xl border border-[#E2E8F0] bg-[#E2E8F0] sm:grid-cols-2 lg:grid-cols-5"
          >
            {PIPELINE_STEPS.map((step, idx) => (
              <li
                key={step.title}
                className="bg-white px-4 py-4 flex flex-col justify-between gap-1.5"
              >
                <div className="flex items-center gap-2">
                  <span className="font-mono text-[0.6875rem] font-semibold tabular-nums text-[#1351D8]">
                    0{idx + 1}
                  </span>
                  <span className="text-xs font-semibold text-[#0F172A]">
                    {step.title}
                  </span>
                </div>
                <p className="text-xs text-[#475569] leading-snug">
                  {step.detail}
                </p>
              </li>
            ))}
          </ol>

          <HeroWorkbenchDemo
            onOpenWorkbench={(slug, loadSample) => {
              if (loadSample && onOpenSampleWireframe) onOpenSampleWireframe();
              else onOpenPreview(slug);
            }}
          />
        </section>

        {/* 5. Engineering Architecture Guarantees */}
        <section
          id="workflow"
          className="scroll-mt-20 border-t border-[#E2E8F0] bg-[#F8FAFC]"
        >
          <div className="mx-auto max-w-[1160px] px-4 py-14 sm:px-6 sm:py-16 space-y-8">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
              <div className="space-y-1.5">
                <p className="font-mono text-xs font-semibold text-[#1351D8]">
                  @genui-studio/core
                </p>
                <h2 className="hub-section-heading font-bold text-[#0F172A]">
                  Built for deterministic UI generation, not fragile prompts.
                </h2>
              </div>
              <p className="max-w-[44ch] text-sm text-[#475569]">
                One guardrailed runtime powers every template, wireframe, and
                standalone app in the workspace.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              {CORE_PILLARS.map((pillar) => {
                const Icon = pillar.icon;
                return (
                  <div
                    key={pillar.title}
                    className="hub-card p-5 flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-3">
                      <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[#DBEAFE] bg-[#EFF6FF] text-[#1351D8]">
                        <Icon aria-hidden="true" className="h-4 w-4" />
                      </div>
                      <h3 className="text-sm font-semibold text-[#0F172A]">
                        {pillar.title}
                      </h3>
                      <p className="hub-body-copy text-xs text-[#475569] leading-relaxed">
                        {pillar.summary}
                      </p>
                    </div>
                    <div className="border-t border-[#F1F5F9] pt-3 font-mono text-[0.6875rem] text-[#64748B]">
                      {pillar.metric}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Copyable CLI Quickstart Bar */}
            <div className="hub-code-surface flex flex-col items-stretch justify-between gap-3 rounded-2xl border border-white/10 px-4 py-3.5 sm:flex-row sm:items-center">
              <div className="flex items-center gap-2.5 min-w-0 font-mono text-xs">
                <Terminal aria-hidden="true" className="h-4 w-4 shrink-0 text-[#60A5FA]" />
                <code className="truncate text-slate-100 select-all">
                  npx genui-studio add product-landing-starter
                </code>
              </div>
              <button
                type="button"
                onClick={() =>
                  handleCopyCommand(
                    "npx genui-studio add product-landing-starter",
                    "cli-quickstart",
                  )
                }
                className="inline-flex min-h-[32px] shrink-0 items-center justify-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-3.5 py-1 font-mono text-[0.6875rem] font-medium text-white hover:bg-white/15 transition cursor-pointer focus-visible:outline-2 focus-visible:outline-white focus-visible:outline-offset-2"
              >
                {copiedSlug === "cli-quickstart" ? (
                  <>
                    <Check aria-hidden="true" className="h-3.5 w-3.5 text-emerald-400" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy aria-hidden="true" className="h-3.5 w-3.5" />
                    <span>Copy command</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </section>

        {/* 6. Featured Applications Built on the Same Core Engine */}
        <section
          id="featured"
          data-testid="marketplace-featured-flagship"
          className="scroll-mt-20 border-y border-[#E2E8F0] bg-white"
        >
          <div className="mx-auto max-w-[1160px] px-4 py-14 sm:px-6 sm:py-16 space-y-8">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
              <div className="space-y-1.5">
                <p className="font-mono text-xs font-semibold text-[#1351D8]">
                  Foundation Examples
                </p>
                <h2 className="hub-section-heading font-bold text-[#0F172A]">
                  Example apps built on the same core engine.
                </h2>
              </div>
              <p className="max-w-[46ch] text-sm text-[#475569]">
                Supporting MIT-licensed examples demonstrating what the
                underlying @genui-studio/core engine can run—previewable inside
                scoped containers and exportable as Next.js starters.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
              {featuredFlagships.map((entry) => {
                const { manifest } = entry;
                const cliCmd = `npx genui-studio add ${manifest.slug}`;
                const modeLabel =
                  manifest.mode === "standalone"
                    ? "Mode B · Standalone"
                    : "Mode A · Native";

                return (
                  <article
                    key={manifest.slug}
                    className="hub-card overflow-hidden flex flex-col justify-between transition hover:border-[#CBD5E1] hover:shadow-md"
                  >
                    <div>
                      <ShowcaseThumbnail slug={manifest.slug} />
                      <div className="p-5 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h3 className="text-base font-bold tracking-tight text-[#0F172A]">
                            {manifest.title}
                          </h3>
                          <span className="rounded-full border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-0.5 font-mono text-[0.625rem] font-medium text-[#475569]">
                            {modeLabel}
                          </span>
                        </div>

                        <p className="hub-body-copy text-xs text-[#475569] leading-relaxed">
                          {FLAGSHIP_ARCHITECTURAL_NOTES[manifest.slug] ??
                            manifest.description}
                        </p>

                        {/* Copyable CLI Install Command */}
                        <div className="flex items-center justify-between gap-2 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-1.5 font-mono text-[0.6875rem] text-[#334155]">
                          <code className="truncate select-all">{cliCmd}</code>
                          <button
                            type="button"
                            onClick={() => handleCopyCommand(cliCmd, manifest.slug)}
                            aria-label={`Copy CLI command for ${manifest.title}`}
                            className="inline-flex min-h-[24px] shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[0.625rem] font-medium text-[#475569] hover:bg-[#E2E8F0]/60 hover:text-[#0F172A] transition cursor-pointer focus-visible:outline-2 focus-visible:outline-[#1351D8] focus-visible:outline-offset-1"
                          >
                            {copiedSlug === manifest.slug ? (
                              <>
                                <Check aria-hidden="true" className="h-3 w-3 text-[#047857]" />
                                <span>Copied</span>
                              </>
                            ) : (
                              <>
                                <Copy aria-hidden="true" className="h-3 w-3" />
                                <span>Copy</span>
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 border-t border-[#F1F5F9] bg-[#F8FAFC]/80 px-5 py-3.5">
                      <button
                        type="button"
                        onClick={() => onOpenPreview(manifest.slug)}
                        aria-label={`Open Preview for ${manifest.title}`}
                        className="inline-flex min-h-[36px] flex-1 items-center justify-center gap-1.5 rounded-full bg-[#1351D8] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#0F42B5] transition cursor-pointer focus-visible:outline-2 focus-visible:outline-[#1351D8] focus-visible:outline-offset-2"
                      >
                        <span>Open Preview</span>
                        <ExternalLink aria-hidden="true" className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setExportTemplate(entry)}
                        aria-label={`Export ${manifest.title}`}
                        className="inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-full border border-[#CBD5E1] bg-white px-4 py-1.5 text-xs font-semibold text-[#0F172A] hover:bg-[#F8FAFC] transition cursor-pointer focus-visible:outline-2 focus-visible:outline-[#1351D8] focus-visible:outline-offset-2"
                      >
                        <Download aria-hidden="true" className="h-3.5 w-3.5" />
                        <span>Export</span>
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        </section>

        {/* 7. Filterable Starter & Template Registry */}
        <section
          id="catalog"
          className="scroll-mt-20 bg-[#F8FAFC]"
        >
          <div className="mx-auto max-w-[1160px] px-4 py-14 sm:px-6 sm:py-16 space-y-6">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
              <div className="space-y-1">
                <p className="font-mono text-xs font-semibold text-[#1351D8]">
                  Catalog Registry
                </p>
                <h2 className="hub-section-heading font-bold text-[#0F172A]">
                  Starter packs &amp; dual-mode templates
                </h2>
              </div>
              <div className="font-mono text-xs tabular-nums text-[#64748B]">
                Showing {filteredTemplates.length} of {counts.total} packs ·{" "}
                {counts.native} native · {counts.standalone} standalone
              </div>
            </div>

            {/* Unified Filter Toolbar */}
            <div className="hub-card p-3.5 space-y-3">
              <div className="flex flex-col gap-2.5 md:flex-row md:items-center md:justify-between">
                {/* Accessible Search Input */}
                <div className="relative flex-1 max-w-md">
                  <label htmlFor="registry-search" className="visually-hidden">
                    Search templates and starter packs
                  </label>
                  <Search
                    aria-hidden="true"
                    className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]"
                  />
                  <input
                    id="registry-search"
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search by title, slug, or capability..."
                    className="min-h-[38px] w-full rounded-full border border-[#E2E8F0] bg-[#F8FAFC] pl-10 pr-4 py-1.5 text-xs text-[#0F172A] placeholder:text-[#64748B] focus:border-[#1351D8] focus:bg-white focus-visible:outline-2 focus-visible:outline-[#1351D8] focus-visible:outline-offset-1 transition"
                  />
                </div>

                {/* Segmented Mode Filter */}
                <div
                  role="group"
                  aria-label="Filter by template mode"
                  className="inline-flex items-center rounded-full border border-[#E2E8F0] bg-[#F8FAFC] p-0.5 text-xs self-start md:self-auto"
                >
                  {(
                    [
                      ["all", `All (${counts.total})`],
                      ["native", "Mode A · Native"],
                      ["standalone", "Mode B · Standalone"],
                    ] as const
                  ).map(([mode, label]) => (
                    <button
                      key={mode}
                      type="button"
                      aria-pressed={modeFilter === mode}
                      onClick={() => setModeFilter(mode)}
                      className={`min-h-[30px] rounded-full px-3.5 py-1 font-medium transition cursor-pointer focus-visible:outline-2 focus-visible:outline-[#1351D8] focus-visible:outline-offset-1 ${
                        modeFilter === mode
                          ? "bg-white text-[#1351D8] shadow-2xs font-semibold"
                          : "text-[#475569] hover:text-[#0F172A]"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Category Tag Strip */}
              <div
                role="group"
                aria-label="Filter by capability tag"
                className="hub-scroll-row items-center gap-1.5 border-t border-[#F1F5F9] pt-2.5 sm:flex-wrap"
              >
                <button
                  type="button"
                  aria-pressed={activeTag === "all"}
                  onClick={() => setActiveTag("all")}
                  className={`min-h-[28px] rounded-full border px-3 py-1 text-xs font-medium transition cursor-pointer focus-visible:outline-2 focus-visible:outline-[#1351D8] focus-visible:outline-offset-1 ${
                    activeTag === "all"
                      ? "border-[#1351D8] bg-[#1351D8] text-white"
                      : "border-[#E2E8F0] bg-white text-[#475569] hover:border-[#CBD5E1] hover:text-[#0F172A]"
                  }`}
                >
                  All tags
                </button>
                {MARKETPLACE_FILTER_TAGS.map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    aria-pressed={activeTag === tag}
                    onClick={() => setActiveTag(tag)}
                    className={`min-h-[28px] rounded-full border px-3 py-1 text-xs font-medium transition cursor-pointer focus-visible:outline-2 focus-visible:outline-[#1351D8] focus-visible:outline-offset-1 ${
                      activeTag === tag
                        ? "border-[#1351D8] bg-[#1351D8] text-white"
                        : "border-[#E2E8F0] bg-white text-[#475569] hover:border-[#CBD5E1] hover:text-[#0F172A]"
                    }`}
                  >
                    {tag}
                  </button>
                ))}
                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={() => {
                      setModeFilter("all");
                      setActiveTag("all");
                      setSearchQuery("");
                    }}
                    className="ml-auto inline-flex min-h-[28px] items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium text-[#475569] hover:text-[#0F172A] cursor-pointer focus-visible:outline-2 focus-visible:outline-[#1351D8] focus-visible:outline-offset-1"
                  >
                    <X aria-hidden="true" className="h-3.5 w-3.5" />
                    <span>Reset</span>
                  </button>
                )}
              </div>
            </div>

            {/* Registry Grid */}
            {filteredTemplates.length === 0 ? (
              <div className="hub-card p-10 text-center space-y-2">
                <p className="text-sm font-semibold text-[#0F172A]">
                  No templates match the current filters.
                </p>
                <p className="text-xs text-[#64748B]">
                  Try clearing the search query or switching back to all modes.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
                {filteredTemplates.map((entry) => {
                  const { manifest } = entry;
                  const componentCount = entry.catalog.metadata.componentNames.length;
                  const modeLabel =
                    manifest.mode === "standalone"
                      ? "Mode B · Standalone"
                      : "Mode A · Native";

                  return (
                    <article
                      key={manifest.slug}
                      data-testid={`marketplace-card-${manifest.slug}`}
                      className="hub-card hub-registry-card p-5 flex flex-col justify-between gap-4 transition hover:border-[#CBD5E1] hover:shadow-sm"
                    >
                      <div className="space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-[0.625rem] font-medium ${
                              manifest.mode === "standalone"
                                ? "border-[#FDE68A] bg-[#FFFBEB] text-[#B45309]"
                                : "border-[#E2E8F0] bg-[#F8FAFC] text-[#475569]"
                            }`}
                          >
                            <span
                              aria-hidden="true"
                              className="h-1.5 w-1.5 rounded-full"
                              style={{ backgroundColor: manifest.theme.accentColor }}
                            />
                            {modeLabel}
                          </span>
                          <span className="font-mono text-[0.625rem] text-[#64748B]">
                            {manifest.license}
                          </span>
                        </div>

                        <div className="space-y-1">
                          <h3 className="text-sm font-bold tracking-tight text-[#0F172A]">
                            {manifest.title}
                          </h3>
                          <p className="line-clamp-2 text-xs text-[#475569] leading-relaxed">
                            {manifest.description}
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[0.6875rem] tabular-nums text-[#64748B]">
                          <span>{componentCount} blocks</span>
                          <span aria-hidden="true">·</span>
                          <span>
                            {manifest.pages.length}{" "}
                            {manifest.pages.length === 1 ? "route" : "routes"}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{manifest.category}</span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 border-t border-[#F1F5F9] pt-3.5">
                        <button
                          type="button"
                          onClick={() => onOpenPreview(manifest.slug)}
                          data-testid={`preview-btn-${manifest.slug}`}
                          aria-label={`Open Preview for ${manifest.title}`}
                          className="inline-flex min-h-[34px] flex-1 items-center justify-center gap-1.5 rounded-full bg-[#1351D8] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#0F42B5] transition cursor-pointer focus-visible:outline-2 focus-visible:outline-[#1351D8] focus-visible:outline-offset-2"
                        >
                          <span>Open Preview</span>
                          <ArrowUpRight aria-hidden="true" className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setExportTemplate(entry)}
                          aria-label={`Export ${manifest.title}`}
                          className="inline-flex min-h-[34px] items-center justify-center gap-1.5 rounded-full border border-[#CBD5E1] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#0F172A] hover:bg-[#F8FAFC] transition cursor-pointer focus-visible:outline-2 focus-visible:outline-[#1351D8] focus-visible:outline-offset-2"
                        >
                          <Download aria-hidden="true" className="h-3.5 w-3.5" />
                          <span>Export</span>
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      </main>

      {/* 8. Clean Editorial Footer */}
      <footer className="border-t border-[#E2E8F0] bg-white">
        <div className="mx-auto flex max-w-[1160px] flex-col items-start justify-between gap-3 px-4 py-6 text-xs text-[#64748B] sm:flex-row sm:items-center sm:px-6">
          <div className="flex flex-wrap items-center gap-2">
            <span className="wiz-brand-wordmark text-base text-[#0F172A]">WizFrame</span>
            <span aria-hidden="true">·</span>
            <span>Interactive UI Workbench</span>
            <span aria-hidden="true">·</span>
            <span>MIT License</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono text-[0.6875rem]">@genui-studio/core</span>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <a
              href="#walkthrough"
              className="hover:text-[#0F172A] transition focus-visible:outline-2 focus-visible:outline-[#1351D8] focus-visible:outline-offset-2 rounded"
            >
              Walkthrough
            </a>
            <a
              href="#workflow"
              className="hover:text-[#0F172A] transition focus-visible:outline-2 focus-visible:outline-[#1351D8] focus-visible:outline-offset-2 rounded"
            >
              Architecture
            </a>
            <a
              href="#featured"
              className="hover:text-[#0F172A] transition focus-visible:outline-2 focus-visible:outline-[#1351D8] focus-visible:outline-offset-2 rounded"
            >
              Applications
            </a>
            <a
              href="#catalog"
              className="hover:text-[#0F172A] transition focus-visible:outline-2 focus-visible:outline-[#1351D8] focus-visible:outline-offset-2 rounded"
            >
              Registry
            </a>
          </div>
        </div>
      </footer>

      {exportTemplate && (
        <TemplateExportDialog
          isOpen
          onClose={() => setExportTemplate(null)}
          template={exportTemplate}
        />
      )}
    </div>
  );
};
