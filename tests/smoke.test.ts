// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import App from "../frontend/src/App";
import seedRaw from "../seed/demo-data.json";
import type { SeedDataset } from "../lib/contracts";
import { calcAPCA, calcFittsID, resolveClampedPalette, solveMinTargetPx } from "../lib/engines/apca";
import {
  auditSlyDataBoundary,
  computeFrictionScore,
  sanitizeKinematicsForPeer,
} from "../lib/engines/kinematics";
import {
  createGalleryState,
  generateGalleryGrid,
  projectComfortDial,
  recordPreference,
} from "../lib/engines/sequential-gallery";
import { splitIntoClauses } from "../lib/engines/clause-parser";
import { sha256Hex, verifyClausePreservation } from "../lib/engines/verbatim-guard";
import { resolveConsentDecision } from "../lib/runtime/consent";
import { loadPeerNetwork } from "../lib/runtime/peer-loader";
import { PROVIDER_PRESETS, stripReasoningTags } from "../lib/runtime/agent-loop";

const seed = seedRaw as SeedDataset;
const ROOT = path.resolve(import.meta.dirname, "..");

describe("Reflow offline smoke suite", () => {
  it("loads 3 real public seed documents with non-empty glosses", () => {
    expect(seed.documents).toHaveLength(3);
    expect(seed.kinematicsPresets).toHaveLength(3);
    for (const doc of seed.documents) {
      expect(doc.paragraphs.length).toBeGreaterThanOrEqual(3);
      expect(doc.jargonTerms.length).toBeGreaterThanOrEqual(3);
      expect(doc.sourceUrl.startsWith("https://")).toBe(true);
    }
  });

  it("clamps WCAG 3.0 APCA contrast >= 75 Lc body and >= 60 Lc muted across all polarities", () => {
    for (const polarity of ["light", "sepia", "high-contrast"] as const) {
      for (const boost of [0, 0.5, 1]) {
        const pal = resolveClampedPalette(polarity, boost);
        expect(pal.bodyLc).toBeGreaterThanOrEqual(75);
        expect(pal.mutedLc).toBeGreaterThanOrEqual(60);
        expect(Math.abs(calcAPCA(pal.textHex, pal.bgHex))).toBe(pal.bodyLc);
      }
    }
    expect(solveMinTargetPx(14.2, 1.25)).toBeGreaterThanOrEqual(44);
    expect(calcFittsID(240, 48)).toBeLessThan(calcFittsID(240, 18));
  });

  it("sanitizes biometric sly_data with 0 bytes leaked outbound", () => {
    for (const preset of seed.kinematicsPresets) {
      const friction = computeFrictionScore(preset.slyData);
      expect(friction).toBeGreaterThan(0);
      expect(friction).toBeLessThanOrEqual(1);
      const outbound = sanitizeKinematicsForPeer(preset.slyData);
      const audit = auditSlyDataBoundary(preset.slyData, outbound);
      expect(audit.biometricBytesLeaked).toBe(0);
      expect(audit.leakedKeys).toHaveLength(0);
    }
  });

  it("evolves Sequential Gallery candidates within APCA and Fitts bounds", () => {
    const initial = createGalleryState("light");
    const grid1 = generateGalleryGrid(initial);
    expect(grid1).toHaveLength(9);
    for (const c of grid1) {
      expect(c.bodyLc).toBeGreaterThanOrEqual(75);
      expect(c.minTargetPx).toBeGreaterThanOrEqual(44);
    }
    const chosen = grid1[7];
    const losers = grid1.filter((t) => t.id !== chosen.id).map((t) => t.normalizedVector);
    const updated = recordPreference(initial, chosen.normalizedVector, losers);
    const grid2 = generateGalleryGrid(updated);
    expect(grid2[7].predictedPreference).toBeGreaterThan(grid2[0].predictedPreference);
    const topPicks = grid2.filter((t) => t.isTopPick);
    expect(topPicks).toHaveLength(1);
    const maxPref = Math.max(...grid2.map((t) => t.predictedPreference));
    expect(topPicks[0].predictedPreference).toBe(maxPref);
    expect(topPicks[0].predictedPreference).toBeGreaterThan(grid2[0].predictedPreference);
    const lowPal = resolveClampedPalette("light", 0);
    const highPal = resolveClampedPalette("light", 1);
    expect(highPal.bodyLc).toBeGreaterThan(lowPal.bodyLc);
    const pheno = projectComfortDial(updated, 0.8);
    expect(pheno.measureCh).toBeGreaterThanOrEqual(48);
    expect(pheno.measureCh).toBeLessThanOrEqual(78);
  });

  it("preserves 100% SHA-256 verbatim tokens on all real seed paragraphs", () => {
    // Known FIPS 180-4 SHA-256 test vector
    expect(sha256Hex("abc")).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
    );

    for (const doc of seed.documents) {
      for (const p of doc.paragraphs) {
        const clauses = splitIntoClauses(p.text);
        expect(clauses.length).toBeGreaterThanOrEqual(1);
        const res = verifyClausePreservation(p.text, clauses);
        expect(res.valid).toBe(true);
        expect(res.originalHash).toBe(res.candidateHash);
        expect(res.tokenCountOriginal).toBe(res.tokenCountCandidate);
      }
    }
  });

  it("rejects tampered legal edit via SHA-256 Verbatim Text Lock", () => {
    const t = seed.tamperTestCase;
    const res = verifyClausePreservation(t.originalText, t.tamperedText);
    expect(res.valid).toBe(false);
    expect(res.originalHash).not.toBe(res.candidateHash);
    expect(res.firstMismatch).not.toBeNull();
    expect(res.firstMismatch?.expected).not.toBe(res.firstMismatch?.actual);
  });

  it("fails closed on cross-origin consent (#284 fix)", () => {
    expect(resolveConsentDecision("allow")).toBe("allow");
    for (const bad of ["no", "deny", "cancel", "ALLOW", "", null, undefined, true, false, {}]) {
      expect(resolveConsentDecision(bad)).toBe("decline");
    }
  });

  it("opens peer timeout circuit breaker (#252 fix) and declines safely", async () => {
    const declined = await loadPeerNetwork({
      peerNetworkUrl: "https://reflow-ergonomics.pages.dev/ergonomics_peer",
      allowedPeers: ["https://reflow-ergonomics.pages.dev"],
      rawConsentDecision: "no",
      slyData: seed.kinematicsPresets[0].slyData,
    });
    expect(declined.status).toBe("declined");
    expect(declined.consentDecision).toBe("decline");
    expect(declined.fallbackUsed).toBe(true);
    expect(declined.biometricBytesLeaked).toBe(0);

    const hangingFetch: typeof fetch = (_url, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => {
          const e = new Error("Aborted");
          e.name = "AbortError";
          reject(e);
        });
      });

    const timedOut = await loadPeerNetwork({
      peerNetworkUrl: "https://reflow-ergonomics.pages.dev/ergonomics_peer",
      allowedPeers: ["https://reflow-ergonomics.pages.dev"],
      rawConsentDecision: "allow",
      slyData: seed.kinematicsPresets[0].slyData,
      timeoutMs: 40,
      fetchImpl: hangingFetch,
    });
    expect(timedOut.status).toBe("timeout");
    expect(timedOut.fallbackUsed).toBe(true);
    expect(timedOut.biometricBytesLeaked).toBe(0);
  });

  it("strips reasoning <think> tags and configures gemini-3.1-flash-lite preset", () => {
    expect(stripReasoningTags("<think>internal plan</think>\nAdapted layout.")).toBe(
      "Adapted layout."
    );
    const gemini = PROVIDER_PRESETS.find((p) => p.id === "gemini");
    expect(gemini?.defaultModel).toBe("gemini-3.1-flash-lite");
  });

  it("validates MVP Profile 0.3 manifests and networks across all 3 origins", () => {
    const dirs = [
      path.join(ROOT, "frontend/public"),
      path.join(ROOT, "origins/ergonomics"),
      path.join(ROOT, "origins/lexicon"),
    ];
    for (const dir of dirs) {
      const manifest = JSON.parse(fs.readFileSync(path.join(dir, "agent-manifest.json"), "utf8"));
      const links = JSON.parse(fs.readFileSync(path.join(dir, "links.json"), "utf8"));
      expect(Array.isArray(manifest.networks)).toBe(true);
      expect(manifest.networks.length).toBeGreaterThanOrEqual(1);
      expect(links.version).toBe(1);
      for (const entry of manifest.networks) {
        const netPath = path.join(dir, entry.hocon);
        const net = JSON.parse(fs.readFileSync(netPath, "utf8"));
        const toolNames = new Set((net.tools ?? []).map((t: { name: string }) => t.name));
        expect(toolNames.has(entry.front_man)).toBe(true);
        // No wildcard "*" in sly_data allow rule
        const serializedAllow = JSON.stringify(net.allow ?? {});
        expect(serializedAllow.includes('"*"')).toBe(false);
        // Must declare grounded toolbox/actions
        expect(Array.isArray(manifest.actions?.agentTools)).toBe(true);
        expect(manifest.actions.agentTools.length).toBeGreaterThanOrEqual(2);
      }
    }
  });
});

// Minimal jsdom stub for native <dialog> showModal() / close()
function ensureDialogStub() {
  if (typeof HTMLDialogElement === "undefined") return;
  if (!HTMLDialogElement.prototype.showModal) {
    HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
      this.setAttribute("open", "");
      Object.defineProperty(this, "open", { value: true, configurable: true, writable: true });
      const firstFocusable = this.querySelector<HTMLElement>(
        'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
      );
      firstFocusable?.focus();
    };
  }
  if (!HTMLDialogElement.prototype.close) {
    HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
      this.removeAttribute("open");
      Object.defineProperty(this, "open", { value: false, configurable: true, writable: true });
    };
  }
}

describe("Reflow WCAG 2.2 accessibility controls", () => {
  let container: HTMLDivElement | null = null;
  let root: Root | null = null;

  afterEach(() => {
    if (root) {
      act(() => {
        root!.unmount();
      });
      root = null;
    }
    if (container) {
      container.remove();
      container = null;
    }
  });

  function renderApp() {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    ensureDialogStub();
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    act(() => {
      root!.render(React.createElement(App));
    });
    return container;
  }

  it("opens native <dialog> for consent, maps cancel to fail-closed decline, and restores focus", async () => {
    const host = renderApp();
    const connectBtn = Array.from(host.querySelectorAll("button")).find(
      (b) => b.textContent?.trim() === "Connect peers"
    );
    expect(connectBtn).toBeTruthy();

    connectBtn!.focus();
    expect(document.activeElement).toBe(connectBtn);

    act(() => {
      connectBtn!.click();
    });

    const dialog = host.querySelector("dialog");
    expect(dialog).toBeTruthy();
    expect(dialog!.open).toBe(true);

    const labelledBy = dialog!.getAttribute("aria-labelledby");
    const describedBy = dialog!.getAttribute("aria-describedby");
    expect(labelledBy).toBeTruthy();
    expect(describedBy).toBeTruthy();
    expect(document.getElementById(labelledBy!)?.textContent).toContain(
      "Connect independent reading peers"
    );
    expect(document.getElementById(describedBy!)?.textContent).toContain("Destination:");
    expect(dialog!.querySelector('button[data-d="decline"]')).toBeTruthy();
    expect(dialog!.querySelector('button[data-d="allow"]')).toBeTruthy();

    await act(async () => {
      dialog!.dispatchEvent(new Event("cancel", { cancelable: true }));
    });

    expect(dialog!.open).toBe(false);
    expect(document.activeElement).toBe(connectBtn);
  });

  it("supports full keyboard navigation and aria-valuetext on SplitCurtainSlider", () => {
    const host = renderApp();
    const curtainBtn = Array.from(host.querySelectorAll("button")).find(
      (b) => b.textContent?.trim() === "Split curtain"
    );
    expect(curtainBtn).toBeTruthy();

    act(() => {
      curtainBtn!.click();
    });

    const slider = host.querySelector<HTMLButtonElement>('[role="slider"]');
    expect(slider).toBeTruthy();
    expect(slider!.getAttribute("aria-valuenow")).toBe("42");
    expect(slider!.getAttribute("aria-valuetext")).toBe("42% original text");

    const press = (key: string) => {
      const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
      act(() => {
        slider!.dispatchEvent(event);
      });
      return event;
    };

    expect(press("ArrowLeft").defaultPrevented).toBe(true);
    expect(slider!.getAttribute("aria-valuenow")).toBe("38");
    expect(slider!.getAttribute("aria-valuetext")).toBe("38% original text");

    expect(press("ArrowRight").defaultPrevented).toBe(true);
    expect(slider!.getAttribute("aria-valuenow")).toBe("42");

    expect(press("ArrowUp").defaultPrevented).toBe(true);
    expect(slider!.getAttribute("aria-valuenow")).toBe("46");

    expect(press("ArrowDown").defaultPrevented).toBe(true);
    expect(slider!.getAttribute("aria-valuenow")).toBe("42");

    expect(press("PageUp").defaultPrevented).toBe(true);
    expect(slider!.getAttribute("aria-valuenow")).toBe("52");

    expect(press("PageDown").defaultPrevented).toBe(true);
    expect(slider!.getAttribute("aria-valuenow")).toBe("42");

    expect(press("Home").defaultPrevented).toBe(true);
    expect(slider!.getAttribute("aria-valuenow")).toBe("8");
    expect(slider!.getAttribute("aria-valuetext")).toBe("8% original text");

    expect(press("End").defaultPrevented).toBe(true);
    expect(slider!.getAttribute("aria-valuenow")).toBe("92");
    expect(slider!.getAttribute("aria-valuetext")).toBe("92% original text");
  });

  it("records Comfort Dial undo revisions on keyboard navigation and blur without duplicates", () => {
    const host = renderApp();
    const dial = host.querySelector<HTMLInputElement>('input[type="range"][aria-label="Comfort dial"]');
    expect(dial).toBeTruthy();

    const getUndoText = () =>
      Array.from(host.querySelectorAll("button"))
        .find((b) => b.textContent?.includes("Undo step"))
        ?.textContent?.trim();

    expect(getUndoText()).toBe("Undo step (0/0)");

    // Non-navigation key should not record a revision
    act(() => {
      dial!.dispatchEvent(new KeyboardEvent("keyup", { key: "Tab", bubbles: true }));
    });
    expect(getUndoText()).toBe("Undo step (0/0)");

    const setNativeValue = Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value"
    )!.set!;

    // Keyboard adjustment records a revision
    act(() => {
      setNativeValue.call(dial, "68");
      dial!.dispatchEvent(new Event("input", { bubbles: true }));
      dial!.dispatchEvent(new KeyboardEvent("keyup", { key: "ArrowRight", bubbles: true }));
    });
    expect(getUndoText()).toBe("Undo step (1/1)");

    // Subsequent blur with unchanged value does not duplicate
    act(() => {
      dial!.focus();
      dial!.blur();
    });
    expect(getUndoText()).toBe("Undo step (1/1)");

    // Blur after a value change records a new revision
    act(() => {
      dial!.focus();
      setNativeValue.call(dial, "76");
      dial!.dispatchEvent(new Event("input", { bubbles: true }));
      dial!.blur();
    });
    expect(getUndoText()).toBe("Undo step (2/2)");
  });

  it("exposes agent prompt label, preset aria-pressed states, and ARIA live regions", () => {
    const host = renderApp();

    // Agent prompt label
    const promptInput = host.querySelector<HTMLInputElement>("#agent-prompt-input");
    const promptLabel = host.querySelector<HTMLLabelElement>('label[for="agent-prompt-input"]');
    expect(promptInput).toBeTruthy();
    expect(promptLabel).toBeTruthy();
    expect(promptLabel!.textContent?.trim().length).toBeGreaterThan(0);

    // Preset buttons expose aria-pressed
    const presetButtons = seed.kinematicsPresets.map((preset) =>
      Array.from(host.querySelectorAll("button")).find(
        (b) => b.textContent?.trim() === preset.label
      )
    );
    expect(presetButtons.every(Boolean)).toBe(true);
    for (const btn of presetButtons) {
      expect(btn!.getAttribute("aria-pressed")).toBe("false");
    }

    act(() => {
      presetButtons[0]!.click();
    });
    expect(presetButtons[0]!.getAttribute("aria-pressed")).toBe("true");
    expect(presetButtons[1]!.getAttribute("aria-pressed")).toBe("false");

    // Live regions
    expect(host.querySelector('.ns-action-status[role="status"][aria-live="polite"]')).toBeTruthy();
    expect(host.querySelector('[role="log"][aria-live="polite"]')).toBeTruthy();
    expect(host.querySelectorAll('[role="status"][aria-live="polite"]').length).toBeGreaterThanOrEqual(4);

    // Tamper check uses role="alert" when invalid
    const tamperBtn = Array.from(host.querySelectorAll("button")).find(
      (b) => b.textContent?.trim() === "Verify text lock"
    );
    expect(tamperBtn).toBeTruthy();
    act(() => {
      tamperBtn!.click();
    });
    const alertEl = host.querySelector('[role="alert"]');
    expect(alertEl).toBeTruthy();
    expect(alertEl!.textContent).toContain("Tampered edit rejected");
  });

  it("defines WCAG contrast/focus CSS tokens and mirrors them in both peer origins", () => {
    const css = fs.readFileSync(path.join(ROOT, "frontend/src/index.css"), "utf8");
    expect(css).toContain("--rf-control-border: #78716c;");
    expect(css).toContain("--rf-slider-track: #78716c;");
    expect(css).toContain("--rf-focus-ring: #1d4ed8;");
    expect(css).toContain("--rf-ok-ink: #166534;");
    expect(css).toContain("--rf-warn-ink: #92400e;");
    expect(css).toContain('input[type="range"].rf-slider:focus-visible');
    expect(css).not.toMatch(/input\[type="range"\]\.rf-slider\s*\{[^}]*outline:\s*none/);

    for (const peerFile of ["origins/ergonomics/index.html", "origins/lexicon/index.html"]) {
      const html = fs.readFileSync(path.join(ROOT, peerFile), "utf8");
      expect(html).toContain("border: 1px solid #78716c");
      expect(html).toContain(":focus-visible");
      expect(html).toContain('id="status" role="status" aria-live="polite"');
    }
  });
});
