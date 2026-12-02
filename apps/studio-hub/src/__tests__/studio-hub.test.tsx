import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";
import {
  clearRuntimeTemplates,
  getTemplateBySlug,
  registerRuntimeTemplate,
  showcasePreviewCatalog,
  SHOWCASE_PACK_TEMPLATES,
  useAfterdarkStore,
} from "@genui-studio/templates";
import { createTelemetryTracker } from "@genui-studio/core";
import { runCatalogInvariantSuite } from "@genui-studio/core/testing";
import { App } from "../App.js";
import { TemplateExportDialog } from "../components/TemplateExportDialog.js";
import { TemplateXRayDrawer } from "../components/TemplateXRayDrawer.js";

describe("WizFrame — Interactive UI Workbench, Scoped Preview & HUD", () => {
  afterEach(() => {
    clearRuntimeTemplates();
  });

  it("renders unified Marketplace storefront with Mode A, Mode B, and all 6 filter tags", () => {
    const base = SHOWCASE_PACK_TEMPLATES[0]!;
    registerRuntimeTemplate({
      ...base,
      manifest: {
        ...base.manifest,
        slug: "chronos-web3-standalone",
        id: "chronos-web3-standalone",
        name: "chronos-web3-standalone",
        title: "Chronos DeFi Standalone",
        mode: "standalone",
        category: "Web3 / DeFi",
        tags: ["Web3 / DeFi", "Full-Stack Standalone", "GenUI Verified"],
        verified: true,
      },
    });

    const html = renderToStaticMarkup(<App initialPath="/" />);

    expect(html).toContain("WizFrame");
    expect(html).toContain("Interactive UI Workbench");
    expect(html).toContain("SaaS Dashboard Wireframe Starter");
    expect(html).toContain("Chronos DeFi Standalone");
    expect(html).toContain("Mode A · Native");
    expect(html).toContain("Mode B · Standalone");

    // Required Hero Animated Walkthrough GIF + 4-App Showcase + Live Hero Workbench Sandbox
    expect(html).toContain('data-testid="hero-animated-walkthrough"');
    expect(html).toContain("/images/wizframe/wizframe-demo.gif");
    expect(html).toContain("/images/wizframe/wizframe-workbench.png");
    expect(html).toContain('data-testid="hero-walkthrough-pause-btn"');
    expect(html).toContain("prefers-reduced-motion: reduce");
    expect(html).toContain("/images/wizframe/app-afterdark.png");
    expect(html).toContain("/images/wizframe/app-ninety9.png");
    expect(html).toContain("/images/wizframe/app-cmos-bios.png");
    expect(html).toContain("/images/wizframe/app-chimera-lab.png");
    expect(html).toContain('data-testid="hero-workbench-preview"');
    expect(html).toContain("/wireframeBindings/selectedPlan");
    expect(html).toContain("uptimePercent: 140 → 100");
    expect(html).toContain('data-testid="marketplace-featured-flagship"');
    expect(html).toContain("AFTERDARK 2.0");
    expect(html).toContain("CHIMERA // LAB");
    expect(html).toContain("npx genui-studio add afterdark-horror");
    expect(html).toContain("3D / WebGL");
    expect(html).toContain("B2B SaaS");
    expect(html).toContain("E-Commerce");
    expect(html).toContain("Web3 / DeFi");
    expect(html).toContain("Full-Stack Standalone");
    expect(html).toContain("GenUI Verified");
  });

  it("wraps /preview/[slug] in strict data-template-theme isolation container and renders collapsible Studio HUD", () => {
    const base = SHOWCASE_PACK_TEMPLATES[0]!;
    registerRuntimeTemplate({
      ...base,
      manifest: {
        ...base.manifest,
        slug: "saas-light-starter",
        id: "saas-light-starter",
        name: "saas-light-starter",
        title: "SaaS Light Starter",
        theme: {
          ...base.manifest.theme,
          defaultColorScheme: "light",
          surfaceBg: "#f8fafc",
          surfaceElevated: "#ffffff",
          textColor: "#0f172a",
        },
      },
    });

    const darkHtml = renderToStaticMarkup(
      <App initialPath="/preview/saas-dashboard-starter" instantStreamForTest />,
    );

    expect(darkHtml).toContain('data-template-theme="saas-dashboard-starter"');
    expect(darkHtml).toContain('data-color-scheme="dark"');
    expect(darkHtml).toContain('data-template-style="saas-dashboard-starter"');
    expect(darkHtml).toContain("@scope ([data-template-theme=");
    expect(darkHtml).toContain("color-scheme: only dark");
    expect(darkHtml).toContain('data-testid="studio-hud"');
    expect(darkHtml).toContain('data-testid="viewport-btn-desktop"');
    expect(darkHtml).toContain('data-testid="viewport-btn-tablet"');
    expect(darkHtml).toContain('data-testid="viewport-btn-mobile"');
    expect(darkHtml).toContain("?fullscreen=true");
    expect(darkHtml).toContain('data-testid="toggle-remix-bar-btn"');
    expect(darkHtml).toContain('data-testid="open-hub-xray-btn"');
    expect(darkHtml).toContain('data-testid="open-hub-export-btn"');
    expect(darkHtml).toContain('data-testid="collapse-hud-btn"');

    const lightHtml = renderToStaticMarkup(
      <App initialPath="/preview/saas-light-starter" instantStreamForTest />,
    );
    expect(lightHtml).toContain('data-template-theme="saas-light-starter"');
    expect(lightHtml).toContain('data-color-scheme="light"');
    expect(lightHtml).toContain("color-scheme: only light");
  });

  it("supports ?fullscreen=true mode by hiding full HUD while keeping template theme isolation intact", () => {
    const fullscreenHtml = renderToStaticMarkup(
      <App
        initialPath="/preview/saas-dashboard-starter"
        initialFullscreen
        instantStreamForTest
      />,
    );

    expect(fullscreenHtml).toContain('data-template-theme="saas-dashboard-starter"');
    expect(fullscreenHtml).toContain('data-viewport="fullscreen"');
    expect(fullscreenHtml).toContain('data-testid="exit-fullscreen-btn"');
    expect(fullscreenHtml).not.toContain('data-testid="studio-hud"');
  });

  it("renders X-Ray PBT Inspector, Export Website dialog, and passes showcasePreviewCatalog formal PBT invariants", () => {
    const pbtReport = runCatalogInvariantSuite(showcasePreviewCatalog, {
      numRuns: 15,
    });
    expect(pbtReport.allPassed).toBe(true);

    const template = SHOWCASE_PACK_TEMPLATES[0]!;
    const noop = () => {};

    const xrayHtml = renderToStaticMarkup(
      <TemplateXRayDrawer
        isOpen
        onClose={noop}
        templateTitle={template.manifest.title}
        templateSlug={template.manifest.slug}
        catalog={template.catalog}
        telemetry={{
          ...createTelemetryTracker().getSnapshot(),
          patchCount: 4,
          evaluatedPropsCount: 4,
        }}
        patchLog={[]}
        currentSpec={template.pageSpecs.home ?? null}
      />,
    );
    expect(xrayHtml).toContain('data-testid="hub-xray-drawer"');
    expect(xrayHtml).toContain("X-Ray Telemetry &amp; PBT");

    const exportHtml = renderToStaticMarkup(
      <TemplateExportDialog
        isOpen
        onClose={noop}
        template={template}
      />,
    );
    expect(exportHtml).toContain('data-testid="hub-export-dialog"');
    expect(exportHtml).toContain("npx genui-studio add saas-dashboard-starter");
    expect(exportHtml).toContain("2. SKILL.md &amp; POWER.md");
    expect(exportHtml).toContain("3. Standalone Next.js .ZIP");
  });

  it("handles unknown template slugs gracefully without crashing", () => {
    const notFoundHtml = renderToStaticMarkup(
      <App initialPath="/preview/does-not-exist" />,
    );
    expect(notFoundHtml).toContain('data-testid="template-not-found"');
    expect(notFoundHtml).toContain("Not Found");
    expect(notFoundHtml).toContain("Return to WizFrame");
  });

  it("renders AFTERDARK in full-window Immersion Mode, timed Scene 01 typography, and ?debug=true overlay", () => {
    try {
      // 1. Default Immersion Entry (#000000 Shutdown + Hidden Studio HUD + Corner Indicator)
      useAfterdarkStore.getState().resetExperience();
      const shutdownHtml = renderToStaticMarkup(
        <App initialPath="/preview/afterdark-horror" instantStreamForTest />,
      );

      expect(shutdownHtml).toContain('data-template-theme="afterdark-horror"');
      expect(shutdownHtml).toContain('data-viewport="immersion"');
      expect(shutdownHtml).not.toContain('data-testid="studio-hud"');
      expect(shutdownHtml).toContain('data-testid="immersion-hud-indicator"');
      expect(shutdownHtml).toContain(
        "Press [Alt+G] for WizFrame / Export | [?debug=true] for Debug",
      );
      expect(shutdownHtml).toContain('data-testid="afterdark-shutdown-overlay"');
      expect(shutdownHtml).toContain("SIGNAL LOST");

      // 2. Timed Typography Progression ("2:17 AM" -> "Why did you come here?" -> "Something is waiting." -> CTA)
      useAfterdarkStore.getState().startSequence();
      useAfterdarkStore.getState().setTypographyStep(4);
      const typographyHtml = renderToStaticMarkup(
        <App initialPath="/preview/afterdark-horror" instantStreamForTest />,
      );

      expect(typographyHtml).toContain("2:17 AM");
      expect(typographyHtml).toContain("Why did you come here?");
      expect(typographyHtml).toContain("Something is waiting.");
      expect(typographyHtml).toContain("ENTER THE CEMETERY");

      // 3. Exploration + ?debug=true Telemetry Overlay + Quality Presets + Zone Teleports A-E + Clues 1-3 + Encounters 1-5
      useAfterdarkStore.getState().finishGateEntry();
      useAfterdarkStore.getState().toggleDebug(true);
      useAfterdarkStore.getState().setActiveInteractable("clue-01");
      useAfterdarkStore.getState().triggerEncounter("enc-04", Date.now(), true);
      const debugHtml = renderToStaticMarkup(
        <App initialPath="/preview/afterdark-horror" instantStreamForTest />,
      );

      expect(debugHtml).toContain('data-testid="afterdark-debug-overlay"');
      expect(debugHtml).toContain("QUALITY PRESET:");
      expect(debugHtml).toContain("TELEPORT TO ZONE:");
      expect(debugHtml).toContain("Chapel Steps");
      expect(debugHtml).toContain("Zone B: Forgotten Graves");
      expect(debugHtml).toContain("Zone C: Dead Garden");
      expect(debugHtml).toContain("Zone E: Underground Crypt");
      expect(debugHtml).toContain('data-testid="afterdark-examine-prompt"');
      expect(debugHtml).toContain('data-testid="afterdark-encounter-subtitle"');
      expect(debugHtml).toContain("looking in the wrong direction.");

      // 4. [E] Clue Reader Modal Inscription
      useAfterdarkStore.getState().examineClue("clue-01");
      const clueReaderHtml = renderToStaticMarkup(
        <App initialPath="/preview/afterdark-horror" instantStreamForTest />,
      );
      expect(clueReaderHtml).toContain('data-testid="afterdark-clue-reader"');
      expect(clueReaderHtml).toContain("THE LIGHT WAS NEVER LOST. IT WAS HIDDEN.");

      // 5. Milestone 3: Zone E LIGHT MODE Breaker Switch -> 10-Stage Dawn Transformation Overlay
      useAfterdarkStore.getState().closeClueReader();
      useAfterdarkStore.getState().setActiveInteractable("light-switch");
      const switchPromptHtml = renderToStaticMarkup(
        <App initialPath="/preview/afterdark-horror" instantStreamForTest />,
      );
      expect(switchPromptHtml).toContain("Press [E] to Activate LIGHT MODE");

      useAfterdarkStore.getState().triggerLightModeSequence();
      useAfterdarkStore.getState().setTransformationProgress(7, 1.0);
      const transformHtml = renderToStaticMarkup(
        <App initialPath="/preview/afterdark-horror" instantStreamForTest />,
      );
      expect(transformHtml).toContain('data-testid="afterdark-transformation-overlay"');
      expect(transformHtml).toContain("07/10");
      expect(transformHtml).toContain("VOLUMETRIC FOG DISSIPATION");

      // 6. Restored Illuminated Editorial Website + Survival Dossier + Remix Strip + Plunge Toggle
      useAfterdarkStore.getState().addDistanceWalked(42.5);
      useAfterdarkStore.getState().completeLightModeTransition();
      const restoredHtml = renderToStaticMarkup(
        <App initialPath="/preview/afterdark-horror" instantStreamForTest />,
      );
      expect(restoredHtml).toContain('data-testid="afterdark-restored-editorial"');
      expect(restoredHtml).toContain("YOU FOUND THE LIGHT.");
      expect(restoredHtml).toContain("BUT DID YOU REALLY LEAVE?");
      expect(restoredHtml).toContain('data-testid="afterdark-run-dossier"');
      expect(restoredHtml).toContain("1/3");
      expect(restoredHtml).toContain("1/5");
      expect(restoredHtml).toContain("42.5 m");
      expect(restoredHtml).toContain('data-testid="afterdark-restored-remix-bar"');
      expect(restoredHtml).toContain('data-testid="afterdark-plunge-darkness-btn"');
      expect(restoredHtml).toContain("Plunge Back Into Darkness");
    } finally {
      useAfterdarkStore.getState().plungeBackIntoDarkness();
      useAfterdarkStore.getState().toggleDebug(false);
    }
  });

  it("renders NINETY9 Archive across Marketplace, preview sub-routes, and monochrome corner HUD", () => {
    const marketHtml = renderToStaticMarkup(<App initialPath="/" />);
    expect(marketHtml).toContain("NINETY9");
    expect(marketHtml).toContain('data-testid="marketplace-card-ninety9-archive"');
    expect(marketHtml).toContain('data-testid="preview-btn-ninety9-archive"');

    const routes: readonly [string, string][] = [
      ["/preview/ninety9-archive", 'id="ninety9-arcade-bay"'],
      ["/preview/ninety9-archive/archive", 'data-testid="ninety9-archive-catalog-view"'],
      ["/preview/ninety9-archive/timeline", 'data-testid="ninety9-timeline-section"'],
      ["/preview/ninety9-archive/categories", 'data-testid="ninety9-categories-view"'],
      ["/preview/ninety9-archive/about", 'data-testid="ninety9-about-view"'],
      ["/preview/ninety9-archive/arcade", 'data-testid="ninety9-arcade-view"'],
    ];

    for (const [routePath, expectedSnippet] of routes) {
      const html = renderToStaticMarkup(
        <App initialPath={routePath} instantStreamForTest />,
      );
      expect(html).toContain('data-template-theme="ninety9-archive"');
      expect(html).toContain('data-testid="immersion-hud-indicator"');
      expect(html).toContain('data-testid="ninety9-cobol-boot-terminal"');
      expect(html).toContain("IDENTIFICATION DIVISION.");
      expect(html).toContain("[ALT+G] WIZFRAME // EXPORT ARCHIVE");
      expect(html).toContain("/images/ninety9/photos/");
      expect(html).toContain(expectedSnippet);
    }

    const ninety9Template = getTemplateBySlug("ninety9-archive");
    expect(ninety9Template).toBeDefined();

    const exportHtml = renderToStaticMarkup(
      <TemplateExportDialog
        isOpen
        onClose={() => {}}
        template={ninety9Template!}
      />,
    );
    expect(exportHtml).toContain("npx genui-studio add ninety9-archive");
    expect(exportHtml).toContain("2. SKILL.md &amp; POWER.md");
    expect(exportHtml).toContain("3. Standalone Next.js .ZIP");
  });

  it("declares Tailwind v4 @source paths for workspace templates and core across all Vite apps", () => {
    const testDir = path.dirname(fileURLToPath(import.meta.url));
    const repoRoot = path.resolve(testDir, "../../../..");
    const appStylesheets: readonly [string, readonly string[]][] = [
      [
        "apps/studio-hub/src/styles.css",
        ["../../../packages/templates/src", "../../../packages/genui-core/src"],
      ],
      [
        "apps/cmos-cloud-bios/src/styles.css",
        ["../../../packages/templates/src/cmos-cloud-bios", "../../../packages/genui-core/src"],
      ],
      [
        "apps/ninety9-archive/src/styles.css",
        ["../../../packages/templates/src/ninety9-archive", "../../../packages/genui-core/src"],
      ],
    ];

    for (const [relativeCssPath, expectedSources] of appStylesheets) {
      const cssFile = path.join(repoRoot, relativeCssPath);
      const cssContent = fs.readFileSync(cssFile, "utf8");
      for (const relSource of expectedSources) {
        expect(cssContent).toContain(`@source "${relSource}";`);
        const resolvedSourceDir = path.resolve(path.dirname(cssFile), relSource);
        expect(fs.existsSync(resolvedSourceDir)).toBe(true);
      }
    }
  });
});
