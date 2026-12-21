import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import seedRaw from "../seed/demo-data.json";
import type { SeedDataset } from "../lib/contracts";
import { calcAPCA, calcFittsID, resolveClampedPalette, solveMinTargetPx } from "../lib/engines/apca";
import {
  DEFAULT_SLY_DATA,
  auditSlyDataBoundary,
  computeFrictionScore,
  sanitizeKinematicsForPeer,
} from "../lib/engines/kinematics";
import {
  createGalleryState,
  estimateComfortDial,
  generateGalleryGrid,
  projectComfortDial,
  recordPreference,
} from "../lib/engines/sequential-gallery";
import {
  appendRevision,
  createInitialLedger,
  resolveRollbackSnapshot,
  shouldCommitDialRevision,
} from "../lib/engines/revision-ledger";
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

  it("applies exact gallery tile phenotype, syncs Comfort Dial, and keeps preference learning active", () => {
    const initial = createGalleryState("light");
    const grid = generateGalleryGrid(initial);
    const maxEase = grid.find((t) => t.label === "Max ease");
    expect(maxEase).toBeDefined();
    expect(maxEase!.phenotype.fontSizePx).toBe(21.6);

    const exactPalette = resolveClampedPalette(
      maxEase!.phenotype.polarity,
      maxEase!.phenotype.contrastBoost
    );
    expect(exactPalette.bodyLc).toBe(maxEase!.bodyLc);

    // Dial syncs monotonically across templates and hits 100% for Max ease
    const syncedDial = estimateComfortDial(maxEase!.normalizedVector);
    expect(syncedDial).toBe(100);
    const tightPrint = grid.find((t) => t.label === "Tight print")!;
    expect(estimateComfortDial(tightPrint.normalizedVector)).toBeLessThan(syncedDial);

    // recordPreference still learns and assigns a Top pick badge
    const losers = grid.filter((t) => t.id !== maxEase!.id).map((t) => t.normalizedVector);
    const updated = recordPreference(initial, maxEase!.normalizedVector, losers);
    expect(updated.observations).toHaveLength(1);
    const nextGrid = generateGalleryGrid(updated);
    expect(nextGrid.filter((t) => t.isTopPick)).toHaveLength(1);

    // Resuming projectComfortDial blending when the user moves the dial stays in bounds
    const blended = projectComfortDial(updated, 0.6);
    expect(blended.fontSizePx).toBeGreaterThanOrEqual(15);
    expect(blended.fontSizePx).toBeLessThanOrEqual(22);
  });

  it("snapshots and rolls back full state including gallery observations, slyData, clause toggle, and agent actions", () => {
    const initialGallery = createGalleryState("light");
    const initialPheno = projectComfortDial(initialGallery, 0.52);
    const docHash = sha256Hex(seed.documents[0].paragraphs.map((p) => p.text).join(" "));
    let ledger = createInitialLedger({
      dialValue: 52,
      manualMinTarget: null,
      phenotype: initialPheno,
      clauseSplitEnabled: true,
      glossesVisible: true,
      galleryState: initialGallery,
      slyData: DEFAULT_SLY_DATA,
      verbatimHash: docHash,
    });

    // 1. Gallery tile selection + deep-clone isolation
    const grid0 = generateGalleryGrid(initialGallery);
    const maxEase = grid0.find((t) => t.label === "Max ease")!;
    const losers = grid0.filter((t) => t.id !== maxEase.id).map((t) => t.normalizedVector);
    const galleryAfterTile = recordPreference(initialGallery, maxEase.normalizedVector, losers);
    const syncedDial = estimateComfortDial(maxEase.normalizedVector);
    ledger = appendRevision(ledger, {
      action: "gallery_select",
      summary: `Applied ${maxEase.label}`,
      phenotype: maxEase.phenotype,
      clauseSplitEnabled: true,
      glossesVisible: true,
      dialValue: syncedDial,
      manualMinTarget: null,
      galleryState: galleryAfterTile,
      slyData: DEFAULT_SLY_DATA,
      activeTileId: maxEase.id,
      activePresetId: null,
      verbatimHash: docHash,
    });

    // Mutate caller references to confirm stored revision is deep-cloned
    galleryAfterTile.observations[0].winner[0] = -999;
    expect(ledger.revisions[1].galleryState.observations[0].winner[0]).not.toBe(-999);

    // Roll back tile selection -> observations cleared, Top pick removed, dial back to 52
    const afterTileUndo = resolveRollbackSnapshot(ledger.revisions, 0)!;
    expect(afterTileUndo.galleryState.observations).toHaveLength(0);
    expect(generateGalleryGrid(afterTileUndo.galleryState).some((t) => t.isTopPick)).toBe(false);
    expect(afterTileUndo.dialValue).toBe(52);
    expect(afterTileUndo.activeTileId).toBeNull();
    expect(afterTileUndo.pinnedPhenotype).toBeNull();

    // 2. Motor-tremor preset raises min target to 58px; undo restores prior slyData and 44px target
    const motorTremor = seed.kinematicsPresets.find((p) => p.id === "motor-tremor")!;
    const baselineTarget = solveMinTargetPx(DEFAULT_SLY_DATA.jitterPx, DEFAULT_SLY_DATA.zoomScale);
    const tremorTarget = solveMinTargetPx(motorTremor.slyData.jitterPx, motorTremor.slyData.zoomScale);
    expect(baselineTarget).toBe(44);
    expect(tremorTarget).toBe(58);

    ledger = { ...ledger, currentStep: 0 };
    ledger = appendRevision(ledger, {
      action: "reading_strain",
      summary: `Applied ${motorTremor.label}`,
      phenotype: projectComfortDial(initialGallery, 0.85),
      clauseSplitEnabled: true,
      glossesVisible: true,
      dialValue: 85,
      manualMinTarget: null,
      galleryState: initialGallery,
      slyData: motorTremor.slyData,
      activeTileId: null,
      activePresetId: motorTremor.id,
      verbatimHash: docHash,
    });
    expect(ledger.revisions[1].slyData.jitterPx).toBe(motorTremor.slyData.jitterPx);
    const afterPresetUndo = resolveRollbackSnapshot(ledger.revisions, 0)!;
    expect(afterPresetUndo.slyData).toEqual(DEFAULT_SLY_DATA);
    expect(solveMinTargetPx(afterPresetUndo.slyData.jitterPx, afterPresetUndo.slyData.zoomScale)).toBe(
      baselineTarget
    );
    expect(afterPresetUndo.activePresetId).toBeNull();

    // 3. Manual clause toggle, website_set_typography_tokens, and website_expand_hit_targets
    ledger = appendRevision(ledger, {
      action: "clause_toggle",
      summary: "Restored prose blocks",
      phenotype: initialPheno,
      clauseSplitEnabled: false,
      glossesVisible: true,
      dialValue: 85,
      manualMinTarget: null,
      galleryState: initialGallery,
      slyData: motorTremor.slyData,
      activeTileId: null,
      activePresetId: motorTremor.id,
      verbatimHash: docHash,
    });
    expect(ledger.revisions[ledger.currentStep].clauseSplitEnabled).toBe(false);
    expect(resolveRollbackSnapshot(ledger.revisions, ledger.currentStep - 1)!.clauseSplitEnabled).toBe(
      true
    );

    ledger = appendRevision(ledger, {
      action: "website_set_typography_tokens",
      summary: "Set comfort 76, sepia",
      phenotype: projectComfortDial(createGalleryState("sepia"), 0.76),
      clauseSplitEnabled: false,
      glossesVisible: true,
      dialValue: 76,
      manualMinTarget: null,
      galleryState: createGalleryState("sepia"),
      slyData: motorTremor.slyData,
      activeTileId: null,
      activePresetId: motorTremor.id,
      verbatimHash: docHash,
    });
    expect(ledger.revisions[ledger.currentStep].dialValue).toBe(76);

    ledger = appendRevision(ledger, {
      action: "website_expand_hit_targets",
      summary: "Expanded hit targets to 56px",
      phenotype: ledger.revisions[ledger.currentStep].phenotype,
      clauseSplitEnabled: false,
      glossesVisible: true,
      dialValue: 76,
      manualMinTarget: 56,
      galleryState: createGalleryState("sepia"),
      slyData: motorTremor.slyData,
      activeTileId: null,
      activePresetId: motorTremor.id,
      verbatimHash: docHash,
    });
    expect(ledger.revisions[ledger.currentStep].manualMinTarget).toBe(56);
    expect(resolveRollbackSnapshot(ledger.revisions, ledger.currentStep - 1)!.manualMinTarget).toBeNull();
  });

  it("filters no-op Comfort Dial commits when dialValue matches the active revision", () => {
    const initialGallery = createGalleryState("light");
    const ledger = createInitialLedger({
      dialValue: 52,
      manualMinTarget: null,
      phenotype: projectComfortDial(initialGallery, 0.52),
      clauseSplitEnabled: true,
      glossesVisible: true,
      galleryState: initialGallery,
      slyData: DEFAULT_SLY_DATA,
      verbatimHash: "hash",
    });
    const active = ledger.revisions[ledger.currentStep];
    expect(shouldCommitDialRevision(active, 52)).toBe(false);
    expect(shouldCommitDialRevision(active, 53)).toBe(true);
    expect(shouldCommitDialRevision(active, 40)).toBe(true);
  });
});
