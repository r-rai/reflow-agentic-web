// @vitest-environment jsdom
import React, { Profiler, act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as apca from "../lib/engines/apca";
import { DEFAULT_SLY_DATA, auditSlyDataBoundary, sanitizeKinematicsForPeer } from "../lib/engines/kinematics";
import { createGalleryState, generateGalleryGrid } from "../lib/engines/sequential-gallery";
import { splitIntoClauses, averageClauseWords } from "../lib/engines/clause-parser";
import { verifyClausePreservation } from "../lib/engines/verbatim-guard";
import seedRaw from "../seed/demo-data.json";
import type { SeedDataset } from "../lib/contracts";
import { createSlyDataStore } from "../frontend/src/slyDataStore";

const renderCounts = vi.hoisted(() => ({
  ReadingSurface: 0,
  GalleryGrid: 0,
  TechnicalProofDrawer: 0,
}));

vi.mock("../frontend/src/components/ReadingSurface", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../frontend/src/components/ReadingSurface")>();
  const TrackedReadingSurface = React.memo(function TrackedReadingSurface(
    props: React.ComponentProps<typeof actual.ReadingSurface>
  ) {
    renderCounts.ReadingSurface += 1;
    return React.createElement(actual.ReadingSurface, props);
  });
  return { ...actual, ReadingSurface: TrackedReadingSurface };
});

vi.mock("../frontend/src/components/GalleryGrid", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../frontend/src/components/GalleryGrid")>();
  const TrackedGalleryGrid = React.memo(function TrackedGalleryGrid(
    props: React.ComponentProps<typeof actual.GalleryGrid>
  ) {
    renderCounts.GalleryGrid += 1;
    return React.createElement(actual.GalleryGrid, props);
  });
  return { ...actual, GalleryGrid: TrackedGalleryGrid };
});

vi.mock("../frontend/src/components/TechnicalProofDrawer", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../frontend/src/components/TechnicalProofDrawer")>();
  const TrackedTechnicalProofDrawer = React.memo(function TrackedTechnicalProofDrawer(
    props: React.ComponentProps<typeof actual.TechnicalProofDrawer>
  ) {
    renderCounts.TechnicalProofDrawer += 1;
    return React.createElement(actual.TechnicalProofDrawer, props);
  });
  return { ...actual, TechnicalProofDrawer: TrackedTechnicalProofDrawer };
});

import App, { RAW_BODY_LC, computeDomMetrics } from "../frontend/src/App";
import { GalleryGrid } from "../frontend/src/components/GalleryGrid";
import { TechnicalProofDrawer } from "../frontend/src/components/TechnicalProofDrawer";

const seed = seedRaw as SeedDataset;

// React 19 requires this flag for act() in jsdom
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function dispatchPointerEvent(
  target: EventTarget,
  type: string,
  init: { clientX?: number; clientY?: number; pointerId?: number; bubbles?: boolean } = {}
) {
  const evt = new MouseEvent(type, {
    bubbles: init.bubbles ?? true,
    cancelable: true,
    clientX: init.clientX ?? 0,
    clientY: init.clientY ?? 0,
  });
  Object.defineProperty(evt, "pointerId", { value: init.pointerId ?? 1 });
  target.dispatchEvent(evt);
}

describe("Interactive state isolation and memoized UI subtrees", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    renderCounts.ReadingSurface = 0;
    renderCounts.GalleryGrid = 0;
    renderCounts.TechnicalProofDrawer = 0;
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    container.remove();
    vi.restoreAllMocks();
  });

  it("populates textHex matching resolveClampedPalette for light, sepia, and high-contrast modes and calls resolveClampedPalette 0 times in GalleryGrid", () => {
    for (const polarity of ["light", "sepia", "high-contrast"] as const) {
      const grid = generateGalleryGrid(createGalleryState(polarity));
      expect(grid).toHaveLength(9);
      for (const tile of grid) {
        const expected = apca.resolveClampedPalette(
          tile.phenotype.polarity,
          tile.phenotype.contrastBoost
        );
        expect(tile.textHex).toBe(expected.textHex);
        expect(tile.bodyLc).toBe(expected.bodyLc);
      }
    }

    const grid = generateGalleryGrid(createGalleryState("light"));
    const paletteSpy = vi.spyOn(apca, "resolveClampedPalette");
    const onSelect = vi.fn();

    act(() => {
      root.render(
        React.createElement(GalleryGrid, {
          galleryGrid: grid,
          activeTileId: null,
          onSelectTile: onSelect,
        })
      );
    });
    act(() => {
      root.render(
        React.createElement(GalleryGrid, {
          galleryGrid: grid,
          activeTileId: grid[2].id,
          onSelectTile: onSelect,
        })
      );
    });

    expect(paletteSpy).toHaveBeenCalledTimes(0);
    const swatchSpans = container.querySelectorAll("button span.rf-serif");
    expect(swatchSpans.length).toBe(9);
  });

  it("triggers 0 App renders, 0 GalleryGrid renders, and 0 getBoundingClientRect calls per pointermove during 20 split curtain drags", () => {
    let appCommitCount = 0;
    const rafCallbacks: FrameRequestCallback[] = [];
    vi.spyOn(window, "requestAnimationFrame").mockImplementation((cb) => {
      rafCallbacks.push(cb);
      return rafCallbacks.length;
    });
    vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => {});

    act(() => {
      root.render(
        React.createElement(
          Profiler,
          {
            id: "App",
            onRender: () => {
              appCommitCount += 1;
            },
          },
          React.createElement(App)
        )
      );
    });

    // Switch to Split curtain mode
    const splitBtn = Array.from(container.querySelectorAll("button")).find(
      (b) => b.textContent?.trim() === "Split curtain"
    );
    expect(splitBtn).toBeDefined();
    act(() => {
      splitBtn!.click();
    });

    const slider = container.querySelector('button[role="slider"]') as HTMLButtonElement | null;
    expect(slider).not.toBeNull();
    const curtainEl = slider!.parentElement as HTMLDivElement;

    const rectSpy = vi.spyOn(curtainEl, "getBoundingClientRect").mockReturnValue({
      left: 100,
      top: 0,
      right: 900,
      bottom: 300,
      width: 800,
      height: 300,
      x: 100,
      y: 0,
      toJSON: () => ({}),
    } as DOMRect);

    const commitsBeforeDrag = appCommitCount;
    const galleryRendersBeforeDrag = renderCounts.GalleryGrid;

    act(() => {
      dispatchPointerEvent(slider!, "pointerdown", { clientX: 436, pointerId: 1 });
    });
    expect(rectSpy).toHaveBeenCalledTimes(1);

    // Fire 20 pointermove frames
    for (let i = 0; i < 20; i++) {
      act(() => {
        dispatchPointerEvent(window, "pointermove", { clientX: 200 + i * 25, pointerId: 1 });
        while (rafCallbacks.length > 0) {
          const cb = rafCallbacks.shift()!;
          cb(performance.now());
        }
      });
    }

    // Zero App commits, zero GalleryGrid re-renders, and zero extra getBoundingClientRect calls during drag
    expect(appCommitCount - commitsBeforeDrag).toBe(0);
    expect(renderCounts.GalleryGrid - galleryRendersBeforeDrag).toBe(0);
    expect(rectSpy).toHaveBeenCalledTimes(1);

    // Live DOM updated via CSS custom property and aria-valuenow
    const expectedLastPct = Math.round(((200 + 19 * 25 - 100) / 800) * 100);
    expect(curtainEl.style.getPropertyValue("--rf-curtain-pct")).toBe(`${expectedLastPct}%`);
    expect(slider!.getAttribute("aria-valuenow")).toBe(String(expectedLastPct));

    // Sync final state on pointerup
    act(() => {
      dispatchPointerEvent(window, "pointerup", { pointerId: 1 });
    });
    expect(slider!.getAttribute("aria-valuenow")).toBe(String(expectedLastPct));
    expect(renderCounts.GalleryGrid - galleryRendersBeforeDrag).toBe(0);
  });

  it("preserves keyboard ArrowLeft and ArrowRight navigation on the split curtain handle", () => {
    act(() => {
      root.render(React.createElement(App));
    });

    const splitBtn = Array.from(container.querySelectorAll("button")).find(
      (b) => b.textContent?.trim() === "Split curtain"
    );
    act(() => {
      splitBtn!.click();
    });

    const slider = container.querySelector('button[role="slider"]') as HTMLButtonElement;
    const curtainEl = slider.parentElement as HTMLDivElement;
    expect(slider.getAttribute("aria-valuemin")).toBe("8");
    expect(slider.getAttribute("aria-valuemax")).toBe("92");
    expect(slider.getAttribute("aria-valuenow")).toBe("42");

    act(() => {
      slider.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true }));
    });
    expect(slider.getAttribute("aria-valuenow")).toBe("38");
    expect(curtainEl.style.getPropertyValue("--rf-curtain-pct")).toBe("38%");

    act(() => {
      slider.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
      slider.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    });
    expect(slider.getAttribute("aria-valuenow")).toBe("46");
    expect(curtainEl.style.getPropertyValue("--rf-curtain-pct")).toBe("46%");
  });

  it("triggers 0 ReadingSurface, 0 GalleryGrid, and 0 collapsed TechnicalProofDrawer re-renders across 20 pointer reversal ticks", () => {
    let fakeNow = 1000;
    vi.spyOn(performance, "now").mockImplementation(() => fakeNow);

    act(() => {
      root.render(React.createElement(App));
    });

    const readingSection = container.querySelector(
      'section[aria-label="Original and adapted reading comparison"]'
    );
    expect(readingSection).not.toBeNull();
    const pointerSurface = readingSection!.querySelector("div.grid") as HTMLDivElement;
    expect(pointerSurface).not.toBeNull();

    const readingBefore = renderCounts.ReadingSurface;
    const galleryBefore = renderCounts.GalleryGrid;
    const drawerBefore = renderCounts.TechnicalProofDrawer;

    // Seed initial pointer position + direction
    act(() => {
      dispatchPointerEvent(pointerSurface, "pointermove", { clientX: 100, clientY: 100 });
      fakeNow += 40;
      dispatchPointerEvent(pointerSurface, "pointermove", { clientX: 180, clientY: 100 });
    });

    // Trigger 20 rapid pointer reversals (alternating +/-80px every 40ms)
    for (let i = 0; i < 20; i++) {
      fakeNow += 40;
      const nextX = i % 2 === 0 ? 100 : 180;
      act(() => {
        dispatchPointerEvent(pointerSurface, "pointermove", { clientX: nextX, clientY: 100 });
      });
    }

    expect(renderCounts.ReadingSurface - readingBefore).toBe(0);
    expect(renderCounts.GalleryGrid - galleryBefore).toBe(0);
    expect(renderCounts.TechnicalProofDrawer - drawerBefore).toBe(0);

    // Verify --rf-target-min was updated by the isolated TargetMinCssSync effect
    const targetMin = document.documentElement.style.getPropertyValue("--rf-target-min");
    expect(targetMin).toMatch(/^\d+px$/);
    expect(Number.parseInt(targetMin, 10)).toBeGreaterThanOrEqual(44);
  });

  it("performs 0 JSON.stringify calls while TechnicalProofDrawer is collapsed and renders formatted JSON when opened", () => {
    const store = createSlyDataStore(DEFAULT_SLY_DATA);
    const stringifySpy = vi.spyOn(JSON, "stringify");

    act(() => {
      root.render(
        React.createElement(TechnicalProofDrawer, {
          slyDataStore: store,
          manualMinTarget: null,
          primaryHash: "abc123",
          bodyLc: 92,
          mutedLc: 68,
          rawFittsId: 3.84,
          ergonomicsOrigin: "https://reflow-ergonomics-9gm.pages.dev",
          lexiconOrigin: "https://reflow-lexicon-d6r.pages.dev",
        })
      );
    });

    // Collapsed: 0 JSON.stringify calls, even when store updates
    expect(stringifySpy).toHaveBeenCalledTimes(0);
    act(() => {
      store.recordPointerReversal(60);
    });
    expect(stringifySpy).toHaveBeenCalledTimes(0);

    // Open the <details> drawer
    const details = container.querySelector("details") as HTMLDetailsElement;
    expect(details).not.toBeNull();
    act(() => {
      details.open = true;
      details.dispatchEvent(new Event("toggle"));
    });

    expect(stringifySpy.mock.calls.length).toBeGreaterThanOrEqual(2);
    const preBlocks = container.querySelectorAll("pre");
    expect(preBlocks.length).toBe(2);
    expect(preBlocks[0].textContent).toContain('"jitterPx"');
    expect(preBlocks[0].textContent).toContain('"frictionScore"');
    expect(preBlocks[1].textContent).toContain('"strainBand"');
    expect(preBlocks[1].textContent).not.toContain('"jitterPx"');
  });

  it("computes identical website_inspect_dom_metrics with zero biometric leakage", () => {
    const doc = seed.documents[0];
    const breakdowns = doc.paragraphs.map((p) => {
      const clauses = splitIntoClauses(p.text);
      return { paragraph: p, clauses, verification: verifyClausePreservation(p.text, clauses) };
    });
    const allSentences = doc.paragraphs.flatMap((p) =>
      p.text.split(/(?<=[.!?])\s+/).filter(Boolean)
    );
    const rawWords = allSentences.reduce((s, x) => s + x.split(/\s+/).filter(Boolean).length, 0);
    const avgRawSentenceWords = Math.round((rawWords / allSentences.length) * 10) / 10;
    const avgAdaptedClauseWords = averageClauseWords(breakdowns.flatMap((b) => b.clauses));
    const allValid = breakdowns.every((b) => b.verification.valid);
    const pal = apca.resolveClampedPalette("light", 0.57);

    const metrics = computeDomMetrics({
      documentNumber: doc.documentNumber,
      adaptedBodyLc: pal.bodyLc,
      slyData: DEFAULT_SLY_DATA,
      manualMinTarget: null,
      avgRawSentenceWords,
      avgAdaptedClauseWords,
      verbatimValid: allValid,
    });

    const expectedAudit = auditSlyDataBoundary(
      DEFAULT_SLY_DATA,
      sanitizeKinematicsForPeer(DEFAULT_SLY_DATA)
    );
    expect(metrics).toEqual({
      document: doc.documentNumber,
      rawBodyLc: RAW_BODY_LC,
      adaptedBodyLc: pal.bodyLc,
      adaptedTargetPx: apca.solveMinTargetPx(DEFAULT_SLY_DATA.jitterPx, DEFAULT_SLY_DATA.zoomScale),
      avgRawSentenceWords,
      avgAdaptedClauseWords,
      verbatimValid: true,
      biometricBytesLeaked: expectedAudit.biometricBytesLeaked,
    });
    expect(metrics.biometricBytesLeaked).toBe(0);
  });
});
