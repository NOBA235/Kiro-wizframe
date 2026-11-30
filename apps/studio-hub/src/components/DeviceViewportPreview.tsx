import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Maximize2,
  Minimize2,
  Monitor,
  RotateCw,
  Smartphone,
  Tablet,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import type { ViewportPreset } from "./StudioHud.js";
import type { Spec } from "@json-render/core";

interface DeviceViewportPreviewProps {
  readonly viewport: ViewportPreset;
  readonly onChangeViewport: (viewport: ViewportPreset) => void;
  readonly slug: string;
  readonly spec: Spec | null;
  readonly isExpanded: boolean;
  readonly onToggleExpanded: () => void;
}

const DEVICE_PRESETS: Record<ViewportPreset, { label: string; width: number; height: number }> = {
  desktop: { label: "Desktop", width: 1440, height: 900 },
  tablet: { label: "Tablet", width: 820, height: 1180 },
  mobile: { label: "Phone", width: 390, height: 844 },
};

export const DeviceViewportPreview: React.FC<DeviceViewportPreviewProps> = ({
  viewport,
  onChangeViewport,
  slug,
  spec,
  isExpanded,
  onToggleExpanded,
}) => {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const workspaceRef = useRef<HTMLDivElement | null>(null);
  const [childReady, setChildReady] = useState(false);
  const [previewLoaded, setPreviewLoaded] = useState(false);
  const [workspaceSize, setWorkspaceSize] = useState({ width: 0, height: 0 });
  const [orientation, setOrientation] = useState<"portrait" | "landscape">("portrait");
  const [zoomMode, setZoomMode] = useState<"fit" | "actual">("fit");

  const device = useMemo(() => {
    const preset = DEVICE_PRESETS[viewport];
    const rotate = viewport !== "desktop" && orientation === "landscape";
    const width = rotate ? preset.height : preset.width;
    const height = rotate ? preset.width : preset.height;
    const bezel = viewport === "desktop" ? 1 : viewport === "tablet" ? 12 : 10;
    const browserBar = viewport === "desktop" ? 42 : 0;

    return {
      ...preset,
      width,
      height,
      bezel,
      browserBar,
      shellWidth: width + bezel * 2,
      shellHeight: height + bezel * 2 + browserBar,
    };
  }, [viewport, orientation]);

  useEffect(() => {
    setChildReady(false);
    setPreviewLoaded(false);
    const onMessage = (event: MessageEvent) => {
      if (
        event.origin !== window.location.origin ||
        event.source !== iframeRef.current?.contentWindow ||
        !event.data ||
        typeof event.data !== "object"
      ) {
        return;
      }
      const message = event.data as { type?: unknown; slug?: unknown };
      if (message.slug !== slug) return;
      if (message.type === "genui-device-preview-ready") setChildReady(true);
      if (message.type === "genui-device-preview-spec-applied") {
        setChildReady(true);
        setPreviewLoaded(true);
      }
    };

    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [slug]);

  useEffect(() => {
    if (!spec) return;
    const sendSpec = () => {
      iframeRef.current?.contentWindow?.postMessage(
        { type: "genui-device-preview-spec", slug, spec },
        window.location.origin,
      );
    };

    sendSpec();
    if (childReady) return;
    const retryTimer = window.setInterval(sendSpec, 500);
    return () => window.clearInterval(retryTimer);
  }, [childReady, slug, spec]);

  useEffect(() => {
    const workspace = workspaceRef.current;
    if (!workspace) return;

    const updateSize = () => {
      setWorkspaceSize({ width: workspace.clientWidth, height: workspace.clientHeight });
    };

    updateSize();
    const observer = new ResizeObserver(updateSize);
    observer.observe(workspace);
    return () => observer.disconnect();
  }, []);

  const scale = useMemo(() => {
    if (zoomMode === "actual") return 1;
    if (workspaceSize.width === 0 || workspaceSize.height === 0) return 0.5;
    const availableWidth = Math.max(0, workspaceSize.width - 48);
    const availableHeight = Math.max(0, workspaceSize.height - 48);
    return Math.max(
      0.1,
      Math.min(
        availableWidth / device.shellWidth,
        availableHeight / device.shellHeight,
        1,
      ),
    );
  }, [device.shellHeight, device.shellWidth, workspaceSize, zoomMode]);

  const deviceOptions = [
    ["desktop", "Desktop", Monitor],
    ["tablet", "Tablet", Tablet],
    ["mobile", "Phone", Smartphone],
  ] as const;

  return (
    <section
      aria-label="Interactive device preview"
      data-testid="device-viewport-preview"
      className="flex h-full min-h-0 w-full flex-col overflow-hidden bg-white"
    >
      <div className="flex items-center justify-between gap-3 border-b border-[#E4E4E7] bg-white px-3 py-2">
        <div className="min-w-0">
          <h2 id="wireframe-preview-heading" className="text-xs font-semibold text-[#09090B]">
            Live preview
          </h2>
          <p className="truncate text-[10px] text-[#71717A]">
            Interactive · synced from your wireframe
          </p>
        </div>
        <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[#BBF7D0] bg-[#F0FDF4] px-2 py-1 font-mono text-[9px] font-medium uppercase tracking-wide text-[#15803D]">
          <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-[#22C55E]" />
          Live
        </span>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E4E4E7] bg-white px-2.5 py-2 sm:px-3">
        <div
          role="group"
          aria-label="Preview device size"
          className="hub-scroll-row min-w-0 flex-1 items-center gap-1"
        >
          {deviceOptions.map(([key, label, Icon]) => (
            <button
              key={key}
              type="button"
              onClick={() => onChangeViewport(key)}
              aria-pressed={viewport === key}
              aria-label={`${label} preview, ${
                key === viewport ? device.width : DEVICE_PRESETS[key].width
              } by ${key === viewport ? device.height : DEVICE_PRESETS[key].height}`}
              data-testid={`device-preview-${key}-btn`}
              className={`inline-flex min-h-[34px] shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-xs transition focus-visible:outline-2 focus-visible:outline-[#2563EB] focus-visible:outline-offset-1 cursor-pointer ${
                viewport === key
                  ? "bg-[#09090B] font-semibold text-white shadow-sm"
                  : "text-[#52525B] hover:bg-[#F4F4F5] hover:text-[#09090B]"
              }`}
            >
              <Icon aria-hidden="true" className="h-3.5 w-3.5" />
              <span>{label}</span>
            </button>
          ))}
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <span
            data-testid="device-preview-resolution"
            className="hidden rounded-md bg-[#F4F4F5] px-2 py-1 font-mono text-[10px] tabular-nums text-[#52525B] sm:inline-flex"
          >
            {device.width} × {device.height}
          </span>
          {viewport !== "desktop" && (
            <button
              type="button"
              onClick={() =>
                setOrientation((current) =>
                  current === "portrait" ? "landscape" : "portrait",
                )
              }
              aria-label={`Rotate ${device.label.toLowerCase()} preview`}
              title="Rotate device"
              data-testid="device-preview-rotate-btn"
              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg px-2 text-xs text-[#52525B] transition hover:bg-[#F4F4F5] hover:text-[#09090B] focus-visible:outline-2 focus-visible:outline-[#2563EB] focus-visible:outline-offset-1 cursor-pointer"
            >
              <RotateCw aria-hidden="true" className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Rotate</span>
            </button>
          )}
          <span
            aria-live="polite"
            data-testid="device-preview-zoom-level"
            className="min-w-10 text-center font-mono text-[10px] tabular-nums text-[#71717A]"
          >
            {Math.round(scale * 100)}%
          </span>
          <button
            type="button"
            onClick={() => setZoomMode("fit")}
            aria-pressed={zoomMode === "fit"}
            aria-label="Fit device to preview area"
            data-testid="device-preview-fit-btn"
            className={`inline-flex min-h-[34px] items-center gap-1 rounded-lg px-2 text-xs transition focus-visible:outline-2 focus-visible:outline-[#2563EB] focus-visible:outline-offset-1 cursor-pointer ${
              zoomMode === "fit"
                ? "bg-[#EFF6FF] font-medium text-[#1D4ED8]"
                : "text-[#52525B] hover:bg-[#F4F4F5] hover:text-[#09090B]"
            }`}
          >
            <ZoomOut aria-hidden="true" className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Fit</span>
          </button>
          <button
            type="button"
            onClick={() => setZoomMode("actual")}
            aria-pressed={zoomMode === "actual"}
            aria-label="Show device preview at 100 percent"
            data-testid="device-preview-actual-btn"
            className={`inline-flex min-h-[34px] items-center gap-1 rounded-lg px-2 text-xs transition focus-visible:outline-2 focus-visible:outline-[#2563EB] focus-visible:outline-offset-1 cursor-pointer ${
              zoomMode === "actual"
                ? "bg-[#EFF6FF] font-medium text-[#1D4ED8]"
                : "text-[#52525B] hover:bg-[#F4F4F5] hover:text-[#09090B]"
            }`}
          >
            <ZoomIn aria-hidden="true" className="h-3.5 w-3.5" />
            <span>100%</span>
          </button>
          <button
            type="button"
            onClick={onToggleExpanded}
            aria-pressed={isExpanded}
            aria-label={isExpanded ? "Return to split workspace" : "Expand preview"}
            title={isExpanded ? "Return to split workspace" : "Expand preview"}
            data-testid="device-preview-expand-btn"
            className="hidden min-h-[34px] items-center gap-1 rounded-lg border border-[#E4E4E7] px-2 text-xs text-[#52525B] transition hover:bg-[#F4F4F5] hover:text-[#09090B] focus-visible:outline-2 focus-visible:outline-[#2563EB] focus-visible:outline-offset-1 cursor-pointer 2xl:inline-flex"
          >
            {isExpanded ? (
              <Minimize2 aria-hidden="true" className="h-3.5 w-3.5" />
            ) : (
              <Maximize2 aria-hidden="true" className="h-3.5 w-3.5" />
            )}
            <span className="hidden lg:inline">{isExpanded ? "Split view" : "Expand"}</span>
          </button>
        </div>
      </div>

      <div
        ref={workspaceRef}
        data-testid="device-preview-workspace"
        className="device-preview-workspace flex min-h-0 flex-1 items-center justify-center overflow-auto p-4 sm:p-6"
      >
        <div
          className="shrink-0"
          style={{
            width: device.shellWidth * scale,
            height: device.shellHeight * scale,
          }}
        >
          <div
            className="relative shrink-0 shadow-[0_24px_64px_-24px_rgba(15,23,42,0.55)]"
            style={{
              width: device.shellWidth,
              height: device.shellHeight,
              transform: `scale(${scale})`,
              transformOrigin: "top left",
            }}
          >
            {viewport === "desktop" ? (
              <div className="flex h-[42px] items-center gap-3 rounded-t-xl border border-b-0 border-[#D4D4D8] bg-[#F4F4F5] px-4">
                <div className="flex items-center gap-1.5" aria-hidden="true">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#F87171]" />
                  <span className="h-2.5 w-2.5 rounded-full bg-[#FBBF24]" />
                  <span className="h-2.5 w-2.5 rounded-full bg-[#4ADE80]" />
                </div>
                <div className="flex h-6 min-w-0 flex-1 items-center rounded-md border border-[#E4E4E7] bg-white px-2.5 font-mono text-[10px] text-[#71717A]">
                  <span className="truncate">preview.local/{slug}</span>
                </div>
              </div>
            ) : null}

            <div
              className={`relative box-border overflow-hidden bg-black ${
                viewport === "desktop"
                  ? "rounded-b-xl border border-[#D4D4D8]"
                  : viewport === "tablet"
                    ? "rounded-[28px] border-[12px] border-[#111827]"
                    : "rounded-[42px] border-[10px] border-[#111827]"
              }`}
              style={{
                width: device.shellWidth,
                height: device.height + device.bezel * 2,
              }}
            >
              <iframe
                ref={iframeRef}
                title={`${device.label} interactive app preview`}
                src={`/preview/${encodeURIComponent(slug)}?deviceFrame=true`}
                allow="autoplay; fullscreen; gamepad; pointer-lock"
                data-testid="device-preview-iframe"
                style={{
                  display: "block",
                  width: device.width,
                  height: device.height,
                  border: 0,
                  borderRadius: viewport === "desktop" ? 10 : viewport === "tablet" ? 16 : 32,
                  background: "white",
                }}
              />
              {!previewLoaded && (
                <div className="absolute inset-0 flex items-center justify-center bg-white/90 px-5 text-center font-mono text-xs text-[#52525B]">
                  Opening interactive preview…
                </div>
              )}
              {viewport === "mobile" && device.width < device.height ? (
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute left-1/2 top-1 h-5 w-24 -translate-x-1/2 rounded-full bg-[#05070A]"
                />
              ) : null}
            </div>
          </div>
        </div>
      </div>

    </section>
  );
};
