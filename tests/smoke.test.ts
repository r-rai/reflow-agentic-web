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

  it("blocks cross-origin and non-HTTP(S) entry.hocon URLs in loadPeerNetwork", async () => {
    const allowedOrigin = "https://allowed.example";
    const disallowedCases = [
      "https://disallowed.example/net.json",
      "//disallowed.example/net.json",
      "data:application/json,{}",
      "javascript:alert(1)",
    ];

    for (const badHocon of disallowedCases) {
      const requestedUrls: string[] = [];
      const mockFetch: typeof fetch = async (input) => {
        const url = String(input);
        requestedUrls.push(url);
        if (url === `${allowedOrigin}/agent-manifest.json`) {
          return new Response(
            JSON.stringify({
              networks: [{ name: "demo", front_man: "demo_agent", hocon: badHocon }],
            }),
            { status: 200, headers: { "content-type": "application/json" } }
          );
        }
        throw new Error(`Unexpected fetch to ${url}`);
      };

      const result = await loadPeerNetwork({
        peerNetworkUrl: `${allowedOrigin}/demo`,
        allowedPeers: [allowedOrigin],
        rawConsentDecision: "allow",
        slyData: seed.kinematicsPresets[0].slyData,
        fetchImpl: mockFetch,
      });

      expect(result.status).toBe("blocked");
      expect(result.fallbackUsed).toBe(true);
      expect(result.biometricBytesLeaked).toBe(0);
      expect(requestedUrls).toEqual([`${allowedOrigin}/agent-manifest.json`]);
    }
  });

  it("rejects empty or non-string entry.hocon and cross-origin response redirects, while allowing valid same-origin hocon", async () => {
    const allowedOrigin = "https://allowed.example";

    // Empty / non-string entry.hocon
    for (const invalidHocon of ["", "   ", null, 42]) {
      const requestedUrls: string[] = [];
      const mockFetch: typeof fetch = async (input) => {
        const url = String(input);
        requestedUrls.push(url);
        return new Response(
          JSON.stringify({
            networks: [{ name: "demo", front_man: "demo_agent", hocon: invalidHocon }],
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        );
      };

      const res = await loadPeerNetwork({
        peerNetworkUrl: `${allowedOrigin}/demo`,
        allowedPeers: [allowedOrigin],
        rawConsentDecision: "allow",
        slyData: seed.kinematicsPresets[0].slyData,
        fetchImpl: mockFetch,
      });
      expect(res.status).toBe("error");
      expect(res.fallbackUsed).toBe(true);
      expect(requestedUrls).toEqual([`${allowedOrigin}/agent-manifest.json`]);
    }

    // Cross-origin redirect reflected on Response.url
    const redirectedFetch: typeof fetch = async () => {
      const response = new Response(
        JSON.stringify({
          networks: [{ name: "demo", front_man: "demo_agent", hocon: "./demo.network.json" }],
        }),
        { status: 200, headers: { "content-type": "application/json" } }
      );
      Object.defineProperty(response, "url", {
        value: "https://disallowed.example/agent-manifest.json",
      });
      return response;
    };

    const redirected = await loadPeerNetwork({
      peerNetworkUrl: `${allowedOrigin}/demo`,
      allowedPeers: [allowedOrigin],
      rawConsentDecision: "allow",
      slyData: seed.kinematicsPresets[0].slyData,
      fetchImpl: redirectedFetch,
    });
    expect(redirected.status).toBe("blocked");
    expect(redirected.fallbackUsed).toBe(true);

    // Valid relative same-origin entry.hocon
    const requestedUrls: string[] = [];
    const redirectModes: Array<RequestRedirect | undefined> = [];
    const validFetch: typeof fetch = async (input, init) => {
      const url = String(input);
      requestedUrls.push(url);
      redirectModes.push(init?.redirect);
      if (url === `${allowedOrigin}/agent-manifest.json`) {
        return new Response(
          JSON.stringify({
            networks: [{ name: "demo", front_man: "demo_agent", hocon: "./demo.network.json" }],
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        );
      }
      if (url === `${allowedOrigin}/demo.network.json`) {
        return new Response(
          JSON.stringify({
            tools: [{ name: "demo_agent" }, { name: "layout_helper" }],
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        );
      }
      throw new Error(`Unexpected fetch to ${url}`);
    };

    const loaded = await loadPeerNetwork({
      peerNetworkUrl: `${allowedOrigin}/demo`,
      allowedPeers: [allowedOrigin],
      rawConsentDecision: "allow",
      slyData: seed.kinematicsPresets[0].slyData,
      fetchImpl: validFetch,
    });
    expect(loaded.status).toBe("loaded");
    expect(loaded.fallbackUsed).toBe(false);
    expect(loaded.frontMan).toBe("demo_agent");
    expect(loaded.toolNames).toEqual(["demo_agent", "layout_helper"]);
    expect(loaded.biometricBytesLeaked).toBe(0);
    expect(requestedUrls).toEqual([
      `${allowedOrigin}/agent-manifest.json`,
      `${allowedOrigin}/demo.network.json`,
    ]);
    expect(redirectModes).toEqual(["error", "error"]);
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
