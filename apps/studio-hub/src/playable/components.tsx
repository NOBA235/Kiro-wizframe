import React from "react";
import { defineRegistry } from "@json-render/react";
import { playableCatalog } from "./catalog";

/*
 * Components for the playable catalog. They hold no domain state and attach no event
 * handlers: the host page dispatches clicks, drags, drops and key presses to the
 * interaction rule engine, and the components re-render from `$state`-bound props.
 *
 * This file is also copied verbatim into exported Next.js starters as
 * `src/template/components.tsx`.
 */

const COLUMN_CLASS: Record<number, string> = {
  1: "grid-cols-1",
  2: "grid-cols-1 sm:grid-cols-2",
  3: "grid-cols-1 sm:grid-cols-3",
};

const TONE_CLASS: Record<string, string> = {
  primary: "border-[#F59E0B] bg-[#F59E0B] text-[#0B0F14] hover:bg-[#FBBF24]",
  neutral: "border-[#2B3A4A] bg-[#16202B] text-[#E6EDF3] hover:border-[#3B4D61]",
  danger: "border-[#F87171] bg-[#2A1215] text-[#FCA5A5] hover:bg-[#3A161B]",
};

const OUTCOME_CLASS: Record<string, string> = {
  playing: "border-[#2B3A4A] bg-[#111821] text-[#9FB0C0]",
  win: "border-[#34D399] bg-[#052E22] text-[#6EE7B7]",
  lose: "border-[#F87171] bg-[#2A1215] text-[#FCA5A5]",
  complete: "border-[#60A5FA] bg-[#0B2540] text-[#93C5FD]",
};

const OUTCOME_TITLE: Record<string, string> = {
  win: "You win",
  lose: "Game over",
  complete: "Complete",
};

function powerCellTone(label: string): "amber" | "cyan" {
  return /cyan/i.test(label) ? "cyan" : "amber";
}

export const { registry: playableRegistry } = defineRegistry(playableCatalog.catalog, {
  components: {
    PlayShell: ({ props, children }) => (
      <section
        aria-label={props.title}
        className="relative isolate mx-auto w-full max-w-[920px] overflow-hidden rounded-2xl border border-[#253747] bg-[#07111A] p-4 text-[#E7EEF4] shadow-[0_24px_70px_-32px_rgba(2,8,15,0.9)] sm:p-6 lg:p-7"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(circle_at_88%_0%,rgba(245,158,11,0.12),transparent_32%),linear-gradient(145deg,#0B1924_0%,#07111A_58%,#11150F_100%)]"
        />
        <div className="relative grid gap-4 sm:gap-5">
          <header className="flex flex-col gap-3 border-b border-white/10 pb-4 sm:flex-row sm:items-end sm:justify-between sm:pb-5">
            <div className="min-w-0 space-y-2">
              <p className="m-0 inline-flex items-center gap-2 font-mono text-[0.625rem] font-semibold uppercase tracking-[0.18em] text-[#FBBF24]">
                <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-[#F59E0B] shadow-[0_0_12px_rgba(245,158,11,0.75)]" />
                {props.eyebrow}
              </p>
              <h2 className="m-0 text-xl font-semibold leading-tight tracking-tight text-white sm:text-2xl">
                {props.title}
              </h2>
              {props.subtitle ? (
                <p className="m-0 max-w-[64ch] text-xs leading-relaxed text-[#A7B6C4] sm:text-[0.8125rem]">
                  {props.subtitle}
                </p>
              ) : null}
            </div>
            <span className="inline-flex w-fit shrink-0 items-center gap-2 rounded-full border border-[#344555] bg-[#0A141D]/80 px-3 py-1.5 font-mono text-[0.5625rem] font-semibold uppercase tracking-[0.12em] text-[#B8C5D0]">
              <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-[#34D399]" />
              Live simulation
            </span>
          </header>
          <div className="grid gap-3 sm:gap-4">{children}</div>
        </div>
      </section>
    ),

    Panel: ({ props, children }) => (
      <section className="rounded-xl border border-[#263847] bg-[#0B1721]/90 p-3 shadow-[inset_0_1px_0_rgba(255,255,255,0.025)] sm:p-4">
        <header className="mb-3 flex items-center gap-2.5">
          <span aria-hidden="true" className="h-4 w-1 rounded-full bg-[#D99A27]" />
          <h3 className="m-0 font-mono text-[0.625rem] font-semibold uppercase tracking-[0.16em] text-[#AEBCC8]">
            {props.heading}
          </h3>
        </header>
        <div className={`grid gap-2.5 sm:gap-3 ${COLUMN_CLASS[props.columns] ?? COLUMN_CLASS[2]}`}>
          {children}
        </div>
      </section>
    ),

    ControlButton: ({ props }) => (
      <button
        type="button"
        data-tone={props.tone}
        data-highlight={props.highlight ? "true" : "false"}
        className={`flex min-h-[56px] w-full cursor-pointer flex-col items-start justify-center gap-1 rounded-xl border px-3.5 py-2.5 text-left transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F59E0B] ${
          TONE_CLASS[props.tone] ?? TONE_CLASS.neutral
        } ${props.highlight ? "ring-2 ring-[#34D399] ring-offset-2 ring-offset-[#0B1721]" : ""}`}
      >
        <span className="text-[0.8125rem] font-semibold leading-tight">{props.label}</span>
        {props.hint ? <span className="text-[0.6875rem] leading-snug opacity-75">{props.hint}</span> : null}
      </button>
    ),

    SignalMeter: ({ props }) => {
      const ratio = Math.max(0, Math.min(1, props.value / props.max));
      return (
        <div
          role="meter"
          aria-label={props.label}
          aria-valuemin={0}
          aria-valuemax={props.max}
          aria-valuenow={props.value}
          className="space-y-2.5 rounded-xl border border-[#243544] bg-[#08121A] p-3 sm:p-3.5"
        >
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-[0.6875rem] font-medium text-[#A7B6C4]">{props.label}</span>
            <span className="font-mono text-[0.8125rem] font-semibold tabular-nums text-[#EEF3F7]">
              {props.value} / {props.max}
              {props.unit ? ` ${props.unit}` : ""}
            </span>
          </div>
          <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#1B2A35]">
            <div
              className="h-full rounded-full bg-gradient-to-r from-[#B87918] via-[#F59E0B] to-[#FCD34D] shadow-[0_0_16px_rgba(245,158,11,0.35)] transition-[width] duration-200"
              style={{ width: `${Math.round(ratio * 100)}%` }}
            />
          </div>
        </div>
      );
    },

    CountdownDisplay: ({ props }) => {
      const warn = props.seconds <= props.warnAt;
      return (
        <div
          role="timer"
          aria-label={`${props.label}: ${props.seconds} seconds`}
          data-warning={warn ? "true" : "false"}
          className={`rounded-xl border p-3.5 ${
            warn ? "border-[#7F3436] bg-[#211214]" : "border-[#5A4825] bg-[#18170F]"
          }`}
        >
          <span className="block font-mono text-[0.625rem] font-semibold uppercase tracking-[0.14em] text-[#C4B78F]">
            {props.label}
          </span>
          <span
            className={`mt-1 block font-mono text-[1.75rem] font-semibold leading-none tracking-tight tabular-nums sm:text-[2rem] ${
              warn ? "text-[#FCA5A5]" : "text-[#F5D58A]"
            }`}
          >
            {props.seconds}s
          </span>
        </div>
      );
    },

    DragToken: ({ props }) => {
      const tone = powerCellTone(props.label);
      const cyan = tone === "cyan";
      return (
        <button
          type="button"
          draggable={!props.placed}
          aria-disabled={props.placed}
          aria-label={props.placed ? `${props.label} (placed)` : `${props.label}: drag to a slot, or click then click a slot`}
          data-placed={props.placed ? "true" : "false"}
          className={`flex min-h-[58px] w-full items-center gap-3 rounded-xl border px-3 py-2 text-left transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F59E0B] ${
            props.placed
              ? "cursor-default border-dashed border-[#344451] bg-[#0B141C] text-[#81909C]"
              : cyan
                ? "cursor-grab border-[#286477] bg-[#0C1D25] text-[#E6EDF3] hover:border-[#50B9D1] active:cursor-grabbing"
                : "cursor-grab border-[#785920] bg-[#1D1A12] text-[#E6EDF3] hover:border-[#FBBF24] active:cursor-grabbing"
          }`}
        >
          <span
            aria-hidden="true"
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg font-mono text-sm font-bold ${
              cyan ? "bg-[#0B2730] text-[#67D2E7]" : "bg-[#302512] text-[#FBBF24]"
            }`}
          >
            {props.glyph}
          </span>
          <span className="text-[0.8125rem] font-semibold">{props.label}</span>
          <span className="ml-auto font-mono text-[0.5625rem] font-semibold uppercase tracking-wide text-[#A7B6C4]">
            {props.placed ? "Secured" : "Drag / tap"}
          </span>
        </button>
      );
    },

    DropSlot: ({ props }) => {
      const cyan = powerCellTone(props.label) === "cyan";
      return (
        <button
          type="button"
          aria-label={`${props.label}: ${props.filled ? "filled" : "empty"}`}
          data-filled={props.filled ? "true" : "false"}
          className={`flex min-h-[76px] w-full flex-col items-start justify-center gap-1 rounded-xl border px-3.5 py-3 text-left transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F59E0B] ${
            props.filled
              ? "border-[#2B785B] bg-[#0B231B] text-[#9BE6C3]"
              : cyan
                ? "border-dashed border-[#286477] bg-[#09171D] text-[#A9D9E4] hover:border-[#50B9D1]"
                : "border-dashed border-[#785920] bg-[#17140D] text-[#E9CD8E] hover:border-[#FBBF24]"
          }`}
        >
          <span className="text-[0.8125rem] font-semibold leading-tight">{props.label}</span>
          <span className="text-[0.6875rem] leading-tight opacity-80">
            {props.filled ? "Cell secured" : props.hint || "Empty socket"}
          </span>
        </button>
      );
    },

    OutcomeBanner: ({ props }) => (
      <div
        role="status"
        aria-live="polite"
        data-status={props.status}
        className={`flex min-h-[76px] items-center gap-3 rounded-xl border p-3.5 ${
          OUTCOME_CLASS[props.status] ?? OUTCOME_CLASS.playing
        }`}
      >
        <span
          aria-hidden="true"
          className={`h-2.5 w-2.5 shrink-0 rounded-full ${
            props.status === "win"
              ? "bg-[#34D399] shadow-[0_0_14px_rgba(52,211,153,0.5)]"
              : props.status === "lose"
                ? "bg-[#F87171]"
                : props.status === "complete"
                  ? "bg-[#60A5FA]"
                  : "bg-[#F59E0B]"
          }`}
        />
        <div className="min-w-0">
          <span className="block font-mono text-[0.5625rem] font-semibold uppercase tracking-[0.16em] opacity-70">
            {props.status === "playing" ? "Access status" : "Mission result"}
          </span>
          <span className="block text-[0.8125rem] font-semibold leading-snug">
            {props.status === "playing"
              ? props.playingText
              : `${OUTCOME_TITLE[props.status] ?? props.status}${props.message ? `: ${props.message}` : ""}`}
          </span>
        </div>
      </div>
    ),
  },
  actions: {},
});

/** Name the exported Next.js starter imports from `src/template/components`. */
export const templateComponents = playableRegistry;
