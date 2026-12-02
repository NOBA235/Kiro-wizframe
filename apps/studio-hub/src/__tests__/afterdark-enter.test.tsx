// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAfterdarkStore } from "@genui-studio/templates";
import { App } from "../App.js";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

describe("AFTERDARK opening sequence CTA interaction", () => {
  beforeEach(() => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("activates ENTER THE CEMETERY via click and unfocused Enter key", () => {
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);

    try {
      act(() => {
        useAfterdarkStore.getState().resetExperience();
        root.render(<App initialPath="/preview/afterdark-horror" instantStreamForTest />);
      });

      act(() => {
        useAfterdarkStore.getState().startSequence();
        useAfterdarkStore.getState().setTypographyStep(4);
      });

      const enterBtn = container.querySelector<HTMLButtonElement>(
        '[data-testid="enter-cemetery-btn"]',
      );
      expect(enterBtn).not.toBeNull();
      expect(document.activeElement).toBe(enterBtn);

      // 1. Clicking ENTER THE CEMETERY transitions into gate_transition
      act(() => {
        enterBtn!.click();
      });
      expect(useAfterdarkStore.getState().phase).toBe("gate_transition");

      // 2. Pressing Enter when unfocused at step 4 also transitions into gate_transition
      act(() => {
        useAfterdarkStore.getState().resetExperience();
        useAfterdarkStore.getState().startSequence();
        useAfterdarkStore.getState().setTypographyStep(4);
      });
      act(() => {
        (document.activeElement as HTMLElement | null)?.blur?.();
        window.dispatchEvent(
          new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }),
        );
      });
      expect(useAfterdarkStore.getState().phase).toBe("gate_transition");
    } finally {
      act(() => {
        root.unmount();
        useAfterdarkStore.getState().resetExperience();
      });
      container.remove();
    }
  });
});
