import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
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
import { PROVIDER_PRESETS, runAgentTurn, stripReasoningTags } from "../lib/runtime/agent-loop";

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
    expect(timedOut.error).toContain("timed out");
  });

  it("propagates specific peer errors for blocked origins and HTTP failures", async () => {
    const blocked = await loadPeerNetwork({
      peerNetworkUrl: "https://untrusted-peer.example/ergonomics_peer",
      allowedPeers: ["https://reflow-ergonomics.pages.dev"],
      rawConsentDecision: "allow",
      slyData: seed.kinematicsPresets[0].slyData,
    });
    expect(blocked.status).toBe("blocked");
    expect(blocked.error).toContain("allowed_peers");
    expect(blocked.biometricBytesLeaked).toBe(0);

    const httpErrorFetch: typeof fetch = async () =>
      new Response("Bad Gateway", { status: 502, statusText: "Bad Gateway" });

    const httpFailed = await loadPeerNetwork({
      peerNetworkUrl: "https://reflow-ergonomics.pages.dev/ergonomics_peer",
      allowedPeers: ["https://reflow-ergonomics.pages.dev"],
      rawConsentDecision: "allow",
      slyData: seed.kinematicsPresets[0].slyData,
      fetchImpl: httpErrorFetch,
    });
    expect(httpFailed.status).toBe("error");
    expect(httpFailed.error).toContain("HTTP 502");
    expect(httpFailed.fallbackUsed).toBe(true);
    expect(httpFailed.biometricBytesLeaked).toBe(0);
  });

  it("classifies HTTP 401, 403, 429, 504, timeout, and network errors in runAgentTurn", async () => {
    const baseParams = {
      userMessage: "Inspect reading metrics",
      apiKey: "demo-bearer-token-local",
      baseUrl: "https://router.example/v1",
      model: "demo-model",
      slyData: seed.kinematicsPresets[0].slyData,
      documentSummary: "2026-25756 (Short Position Reporting) — 4 paragraphs",
      ergonomicsOrigin: "https://reflow-ergonomics.pages.dev",
      lexiconOrigin: "https://reflow-lexicon.pages.dev",
      executeAction: async () => ({ ok: true, result: {} }),
      requestConsent: async () => "decline" as const,
    };

    const missingKey = await runAgentTurn({ ...baseParams, apiKey: "" });
    expect(missingKey.errorKind).toBe("missing-key");
    expect(missingKey.fallbackUsed).toBe(true);
    expect(missingKey.reply).not.toContain("Error from tool:");

    const httpCases: Array<{ status: number; expectedKind: string }> = [
      { status: 401, expectedKind: "auth" },
      { status: 403, expectedKind: "forbidden" },
      { status: 429, expectedKind: "rate-limit" },
      { status: 504, expectedKind: "server" },
    ];

    for (const { status, expectedKind } of httpCases) {
      const mockFetch: typeof fetch = async (input) => {
        const url = String(input);
        if (url.endsWith("/reflow_host.network.json")) {
          return new Response("Not Found", { status: 404 });
        }
        return new Response(JSON.stringify({ error: `Simulated ${status}` }), { status });
      };
      const res = await runAgentTurn({ ...baseParams, fetchImpl: mockFetch });
      expect(res.errorKind).toBe(expectedKind);
      expect(res.errorMessage).toBeTruthy();
      expect(res.fallbackUsed).toBe(true);
      expect(res.reply).toBe(res.errorMessage);
      expect(res.reply).not.toContain("Error from tool:");
      expect(res.biometricBytesLeaked).toBe(0);
    }

    const abortFetch: typeof fetch = (input, init) => {
      if (String(input).endsWith("/reflow_host.network.json")) {
        return Promise.resolve(new Response("Not Found", { status: 404 }));
      }
      return new Promise((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => {
          const e = new Error("Request aborted");
          e.name = "AbortError";
          reject(e);
        });
      });
    };
    const timedOut = await runAgentTurn({
      ...baseParams,
      timeoutMs: 30,
      fetchImpl: abortFetch,
    });
    expect(timedOut.errorKind).toBe("timeout");
    expect(timedOut.errorMessage).toContain("timed out");
    expect(timedOut.fallbackUsed).toBe(true);
    expect(timedOut.reply).not.toContain("Error from tool:");

    const networkFetch: typeof fetch = async (input) => {
      if (String(input).endsWith("/reflow_host.network.json")) {
        return new Response("Not Found", { status: 404 });
      }
      throw new TypeError("Failed to fetch");
    };
    const netFailed = await runAgentTurn({ ...baseParams, fetchImpl: networkFetch });
    expect(netFailed.errorKind).toBe("network");
    expect(netFailed.errorMessage).toContain("Could not reach");
    expect(netFailed.fallbackUsed).toBe(true);
    expect(netFailed.reply).not.toContain("Error from tool:");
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
