import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import seedRaw from "@seed/demo-data.json";
import type {
  AgentMessage,
  ConsentDecision,
  GalleryCandidate,
  LayoutPhenotype,
  MutationRevision,
  PeerLoadResult,
  PolarityMode,
  PrivateKinematicsSlyData,
  ProviderPreset,
  ReflowDocument,
  SeedDataset,
  VerbatimVerification,
} from "@lib/contracts";
import { calcAPCA, calcFittsID, resolveClampedPalette, solveMinTargetPx } from "@lib/engines/apca";
import {
  DEFAULT_SLY_DATA,
  auditSlyDataBoundary,
  computeFrictionScore,
  sanitizeKinematicsForPeer,
} from "@lib/engines/kinematics";
import {
  createGalleryState,
  generateGalleryGrid,
  projectComfortDial,
  recordPreference,
  type GalleryState,
} from "@lib/engines/sequential-gallery";
import { averageClauseWords, splitIntoClauses } from "@lib/engines/clause-parser";
import { sha256Hex, verifyClausePreservation } from "@lib/engines/verbatim-guard";
import { loadPeerNetwork } from "@lib/runtime/peer-loader";
import { resolveConsentDecision } from "@lib/runtime/consent";
import {
  PROVIDER_PRESETS,
  REFLOW_SITE_ACTIONS,
  detectPresetFromKey,
  runAgentTurn,
} from "@lib/runtime/agent-loop";
import { createSlyDataStore } from "./slyDataStore";
import { ReadingSurface } from "./components/ReadingSurface";
import { GalleryGrid } from "./components/GalleryGrid";
import { ReadabilitySummary } from "./components/ReadabilitySummary";
import { TargetMinCssSync } from "./components/TargetMinCssSync";
import { TechnicalProofDrawer } from "./components/TechnicalProofDrawer";

const seed = seedRaw as SeedDataset;

// Hoisted constant baseline metrics (invariant across renders)
export const RAW_BODY_LC = Math.abs(calcAPCA("#3f3d38", "#f2efe9"));
export const RAW_FITTS_ID = calcFittsID(240, 18);

export function computeDomMetrics(params: {
  documentNumber: string;
  adaptedBodyLc: number;
  slyData: PrivateKinematicsSlyData;
  manualMinTarget: number | null;
  avgRawSentenceWords: number;
  avgAdaptedClauseWords: number;
  verbatimValid: boolean;
}) {
  const adaptedTargetPx =
    params.manualMinTarget ?? solveMinTargetPx(params.slyData.jitterPx, params.slyData.zoomScale);
  const anonymizedGoal = sanitizeKinematicsForPeer(params.slyData);
  const boundaryAudit = auditSlyDataBoundary(params.slyData, anonymizedGoal);
  return {
    document: params.documentNumber,
    rawBodyLc: RAW_BODY_LC,
    adaptedBodyLc: params.adaptedBodyLc,
    adaptedTargetPx,
    avgRawSentenceWords: params.avgRawSentenceWords,
    avgAdaptedClauseWords: params.avgAdaptedClauseWords,
    verbatimValid: params.verbatimValid,
    biometricBytesLeaked: boundaryAudit.biometricBytesLeaked,
  };
}

const ERGONOMICS_ORIGIN =
  (import.meta.env.VITE_ERGONOMICS_ORIGIN as string | undefined) ||
  "https://reflow-ergonomics-9gm.pages.dev";
const LEXICON_ORIGIN =
  (import.meta.env.VITE_LEXICON_ORIGIN as string | undefined) ||
  "https://reflow-lexicon-d6r.pages.dev";
const ALLOWED_PEERS = [ERGONOMICS_ORIGIN, LEXICON_ORIGIN];
const KEY_STORAGE = "reflow_byok_profile_v1";

interface PendingConsent {
  title: string;
  origin: string;
  detail: string;
  resolve: (decision: ConsentDecision) => void;
}

export default function App() {
  const [documents, setDocuments] = useState<ReflowDocument[]>(seed.documents);
  const [activeDocId, setActiveDocId] = useState<string>(seed.documents[0].id);
  const [sourceStatus, setSourceStatus] = useState<"Recorded Run" | "Live">("Recorded Run");
  const [loadingLine, setLoadingLine] = useState<string | null>(null);

  const [activeTileId, setActiveTileId] = useState<string | null>(null);

  // Isolated private on-device biometric sly_data store (0 bytes outbound, 0 root re-renders on pointer reversals)
  const [slyDataStore] = useState(() => createSlyDataStore(DEFAULT_SLY_DATA));
  const [activePresetId, setActivePresetId] = useState<string | null>(null);

  // Sequential Gallery state & Comfort Dial (0..100)
  const [dialValue, setDialValue] = useState<number>(52);
  const [galleryState, setGalleryState] = useState<GalleryState>(() => createGalleryState("light"));
  const [clauseSplitEnabled, setClauseSplitEnabled] = useState<boolean>(true);
  const [glossesVisible, setGlossesVisible] = useState<boolean>(true);
  const [manualMinTarget, setManualMinTarget] = useState<number | null>(null);

  // Current phenotype derived deterministically from Sequential Gallery projection
  const phenotype: LayoutPhenotype = useMemo(
    () => projectComfortDial(galleryState, dialValue / 100),
    [galleryState, dialValue]
  );

  const palette = useMemo(
    () => resolveClampedPalette(phenotype.polarity, phenotype.contrastBoost),
    [phenotype.polarity, phenotype.contrastBoost]
  );

  const galleryGrid: GalleryCandidate[] = useMemo(
    () => generateGalleryGrid(galleryState),
    [galleryState]
  );

  const activeDoc: ReflowDocument = useMemo(
    () => documents.find((d) => d.id === activeDocId) ?? documents[0],
    [documents, activeDocId]
  );

  const clauseBreakdowns = useMemo(
    () =>
      activeDoc.paragraphs.map((p) => {
        const clauses = splitIntoClauses(p.text);
        const verification = verifyClausePreservation(p.text, clauses);
        return { paragraph: p, clauses, verification };
      }),
    [activeDoc]
  );

  const primaryHash = useMemo(
    () => sha256Hex(activeDoc.paragraphs.map((p) => p.text).join(" ")),
    [activeDoc]
  );

  // Reversible mutation ledger
  const [revisions, setRevisions] = useState<MutationRevision[]>(() => [
    {
      step: 0,
      timestamp: "Initial",
      action: "init",
      summary: "Loaded baseline broadsheet layout",
      dialValue: 52,
      manualMinTarget: null,
      phenotype: projectComfortDial(createGalleryState("light"), 0.52),
      clauseSplitEnabled: true,
      glossesVisible: true,
      verbatimHash: sha256Hex(seed.documents[0].paragraphs.map((p) => p.text).join(" ")),
    },
  ]);
  const [currentStep, setCurrentStep] = useState<number>(0);

  const pushRevision = useCallback(
    (
      action: string,
      summary: string,
      nextPhenotype: LayoutPhenotype,
      nextSplit: boolean,
      nextGlosses: boolean,
      nextDial: number = dialValue,
      nextManualTarget: number | null = manualMinTarget
    ) => {
      setRevisions((prev) => {
        const base = prev.slice(0, currentStep + 1);
        const entry: MutationRevision = {
          step: base.length,
          timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" }),
          action,
          summary,
          dialValue: nextDial,
          manualMinTarget: nextManualTarget,
          phenotype: nextPhenotype,
          clauseSplitEnabled: nextSplit,
          glossesVisible: nextGlosses,
          verbatimHash: primaryHash,
        };
        const updated = [...base.slice(-19), entry];
        setCurrentStep(updated.length - 1);
        return updated;
      });
    },
    [currentStep, dialValue, manualMinTarget, primaryHash]
  );

  const rollbackToStep = useCallback(
    (stepIdx: number) => {
      const target = revisions[stepIdx];
      if (!target) return;
      setCurrentStep(stepIdx);
      setDialValue(target.dialValue);
      setManualMinTarget(target.manualMinTarget);
      setGalleryState((s) => ({ ...s, polarity: target.phenotype.polarity }));
      setClauseSplitEnabled(target.clauseSplitEnabled);
      setGlossesVisible(target.glossesVisible);
      setActiveTileId(null);
      setActivePresetId(null);
    },
    [revisions]
  );

  // Synchronize the 10 typography and palette root CSS custom properties
  // (`--rf-target-min` is isolated in TargetMinCssSync)
  useEffect(() => {
    const root = document.documentElement;
    root.style.setProperty("--rf-bg", palette.bgHex);
    root.style.setProperty("--rf-fg", palette.textHex);
    root.style.setProperty("--rf-fg-muted", palette.mutedHex);
    root.style.setProperty("--rf-card-border", palette.borderHex);
    root.style.setProperty("--rf-measure", `${phenotype.measureCh}ch`);
    root.style.setProperty("--rf-leading", String(phenotype.lineHeight));
    root.style.setProperty("--rf-font-size", `${phenotype.fontSizePx}px`);
    root.style.setProperty("--rf-para-gap", `${phenotype.paragraphGapEm}em`);
    root.style.setProperty("--rf-tracking", `${phenotype.letterSpacingEm}em`);
    root.style.setProperty("--rf-indent", `${phenotype.clauseIndentPx}px`);
  }, [palette, phenotype]);

  // Stable callback for passive local pointer reversals (updates isolated store without re-rendering App)
  const handlePointerReversal = useCallback(
    (dist: number) => {
      slyDataStore.recordPointerReversal(dist);
    },
    [slyDataStore]
  );

  // Tamper test state (Verbatim Text Lock proof)
  const [tamperCheck, setTamperCheck] = useState<VerbatimVerification | null>(null);
  const runTamperCheck = () => {
    const res = verifyClausePreservation(
      seed.tamperTestCase.originalText,
      seed.tamperTestCase.tamperedText
    );
    setTamperCheck(res);
  };

  // Cross-origin peer connection + consent modal
  const [pendingConsent, setPendingConsent] = useState<PendingConsent | null>(null);
  const [peerResults, setPeerResults] = useState<PeerLoadResult[]>([]);
  const [lastExportBrief, setLastExportBrief] = useState<string | null>(null);

  const requestConsent = useCallback((title: string, origin: string, detail: string) => {
    return new Promise<ConsentDecision>((resolve) => {
      setPendingConsent({
        title,
        origin,
        detail,
        resolve: (decision) => {
          setPendingConsent(null);
          resolve(resolveConsentDecision(decision));
        },
      });
    });
  }, []);

  // Esc key closes consent card cleanly with fail-closed "decline" (#284)
  useEffect(() => {
    if (!pendingConsent) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") pendingConsent.resolve("decline");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [pendingConsent]);

  const connectPeers = async () => {
    const currentSlyData = slyDataStore.getSnapshot();
    const anon = sanitizeKinematicsForPeer(currentSlyData);
    const preview = JSON.stringify(anon);
    const decision = await requestConsent(
      "Connect independent reading peers",
      `${ERGONOMICS_ORIGIN}, ${LEXICON_ORIGIN}`,
      `Sends anonymized band only (${preview.length} bytes). Zero biometric fields leave device.`
    );

    setLoadingLine("Contacting cross-origin peers...");
    const [ergRes, lexRes] = await Promise.all([
      loadPeerNetwork({
        peerNetworkUrl: `${ERGONOMICS_ORIGIN}/ergonomics_peer`,
        allowedPeers: ALLOWED_PEERS,
        rawConsentDecision: decision,
        slyData: currentSlyData,
        timeoutMs: 10000,
      }),
      loadPeerNetwork({
        peerNetworkUrl: `${LEXICON_ORIGIN}/lexicon_peer`,
        allowedPeers: ALLOWED_PEERS,
        rawConsentDecision: decision,
        slyData: currentSlyData,
        timeoutMs: 10000,
      }),
    ]);
    setPeerResults([ergRes, lexRes]);
    if (ergRes.status === "loaded" || lexRes.status === "loaded") {
      setSourceStatus("Live");
    }
    setLoadingLine(null);
  };

  // Live Federal Register fetch
  const fetchLiveFedReg = async () => {
    const docNum = activeDoc.source === "federal-register" ? activeDoc.documentNumber : "2026-25756";
    setLoadingLine(`Fetching live Federal Register rule ${docNum}...`);
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 10000);
    try {
      const res = await fetch(`/api/fedreg-body?doc=${encodeURIComponent(docNum)}`, {
        signal: ctrl.signal,
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const liveDoc = (await res.json()) as Partial<ReflowDocument>;
      if (liveDoc.paragraphs && liveDoc.paragraphs.length > 0) {
        setDocuments((prev) =>
          prev.map((d) =>
            d.documentNumber === docNum
              ? { ...d, paragraphs: liveDoc.paragraphs!.slice(0, 4) }
              : d
          )
        );
        setSourceStatus("Live");
      } else {
        setSourceStatus("Recorded Run");
      }
    } catch {
      setSourceStatus("Recorded Run");
    } finally {
      clearTimeout(timer);
      setLoadingLine(null);
    }
  };

  // Apply Reading Strain preset
  const applyPreset = (presetId: string) => {
    const preset = seed.kinematicsPresets.find((p) => p.id === presetId);
    if (!preset) return;
    setActivePresetId(presetId);
    slyDataStore.set(preset.slyData);
    setManualMinTarget(null);
    const friction = computeFrictionScore(preset.slyData);
    const nextDial = Math.min(100, Math.max(35, Math.round(40 + friction * 60)));
    setDialValue(nextDial);
    const nextState: GalleryState = { ...galleryState, polarity: preset.slyData.preferredPolarity };
    setGalleryState(nextState);
    const nextPheno = projectComfortDial(nextState, nextDial / 100);
    setClauseSplitEnabled(true);
    pushRevision("reading_strain", `Applied ${preset.label}`, nextPheno, true, glossesVisible, nextDial, null);
  };

  // Keep latest gallery/control values in a ref so selectGalleryTile stays referentially stable
  const galleryActionRef = useRef({
    galleryGrid,
    galleryState,
    dialValue,
    clauseSplitEnabled,
    glossesVisible,
    manualMinTarget,
    pushRevision,
  });
  galleryActionRef.current = {
    galleryGrid,
    galleryState,
    dialValue,
    clauseSplitEnabled,
    glossesVisible,
    manualMinTarget,
    pushRevision,
  };

  // Select Sequential Gallery tile (stable callback for React.memo GalleryGrid)
  const selectGalleryTile = useCallback((tile: GalleryCandidate) => {
    const cur = galleryActionRef.current;
    setActiveTileId(tile.id);
    const losers = cur.galleryGrid
      .filter((t) => t.id !== tile.id)
      .map((t) => t.normalizedVector);
    const nextState = recordPreference(cur.galleryState, tile.normalizedVector, losers);
    setGalleryState(nextState);
    const nextPheno = projectComfortDial(nextState, cur.dialValue / 100);
    cur.pushRevision(
      "gallery_select",
      `Evolved toward ${tile.label}`,
      nextPheno,
      cur.clauseSplitEnabled,
      cur.glossesVisible,
      cur.dialValue,
      cur.manualMinTarget
    );
  }, []);

  // BYOK Agent Console state
  const [selectedPresetId, setSelectedPresetId] = useState<ProviderPreset["id"]>("otari");
  const [apiKey, setApiKey] = useState<string>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(KEY_STORAGE) || "{}");
      return typeof saved.apiKey === "string" ? saved.apiKey : "";
    } catch {
      return "";
    }
  });
  const [modelOverride, setModelOverride] = useState<string>("");
  const [agentInput, setAgentInput] = useState<string>("");
  const [agentStatus, setAgentStatus] = useState<string>(
    "Ready · website_export_verified_brief (asks you first)"
  );
  const [agentMessages, setAgentMessages] = useState<AgentMessage[]>([]);
  const [agentBusy, setAgentBusy] = useState<boolean>(false);

  const activePreset = useMemo(
    () => detectPresetFromKey(apiKey, selectedPresetId),
    [apiKey, selectedPresetId]
  );

  const saveByokKey = () => {
    try {
      localStorage.setItem(
        KEY_STORAGE,
        JSON.stringify({ apiKey: apiKey.trim(), presetId: selectedPresetId, model: modelOverride.trim() })
      );
      setAgentStatus(`Saved locally for ${activePreset.label}. Never sent to peer origins.`);
    } catch {
      setAgentStatus("Saved for current session.");
    }
  };

  const clearByokKey = () => {
    setApiKey("");
    try {
      localStorage.removeItem(KEY_STORAGE);
    } catch {
      // ignore storage errors
    }
    setAgentStatus("Stored key removed.");
  };

  // Compute document-derived readable metrics
  const avgRawSentenceWords = useMemo(() => {
    const all = activeDoc.paragraphs.flatMap((p) => p.text.split(/(?<=[.!?])\s+/).filter(Boolean));
    const words = all.reduce((s, x) => s + x.split(/\s+/).filter(Boolean).length, 0);
    return all.length ? Math.round((words / all.length) * 10) / 10 : 0;
  }, [activeDoc]);
  const avgAdaptedClauseWords = useMemo(() => {
    const allNodes = clauseBreakdowns.flatMap((b) => b.clauses);
    return averageClauseWords(allNodes);
  }, [clauseBreakdowns]);
  const allClausesValid = useMemo(
    () => clauseBreakdowns.every((b) => b.verification.valid),
    [clauseBreakdowns]
  );

  // Grounded website_* tool executor
  const executeSiteAction = useCallback(
    async (name: string, args: Record<string, unknown>): Promise<{ ok: boolean; result: unknown }> => {
      const currentSlyData = slyDataStore.getSnapshot();
      switch (name) {
        case "website_inspect_dom_metrics":
          return {
            ok: true,
            result: computeDomMetrics({
              documentNumber: activeDoc.documentNumber,
              adaptedBodyLc: palette.bodyLc,
              slyData: currentSlyData,
              manualMinTarget,
              avgRawSentenceWords,
              avgAdaptedClauseWords,
              verbatimValid: allClausesValid,
            }),
          };
        case "website_set_typography_tokens": {
          const nextDial =
            typeof args.comfortDial === "number"
              ? Math.max(0, Math.min(100, Math.round(args.comfortDial)))
              : dialValue;
          const nextPolarity = (
            args.polarity === "light" || args.polarity === "sepia" || args.polarity === "high-contrast"
              ? args.polarity
              : phenotype.polarity
          ) as PolarityMode;
          setDialValue(nextDial);
          const nextState = { ...galleryState, polarity: nextPolarity };
          setGalleryState(nextState);
          const nextPheno = projectComfortDial(nextState, nextDial / 100);
          pushRevision(name, `Set comfort ${nextDial}, ${nextPolarity}`, nextPheno, clauseSplitEnabled, glossesVisible);
          return { ok: true, result: { comfortDial: nextDial, polarity: nextPolarity, bodyLc: palette.bodyLc } };
        }
        case "website_restructure_block": {
          const enabled = Boolean(args.enabled);
          setClauseSplitEnabled(enabled);
          pushRevision(name, enabled ? "Enabled verbatim clauses" : "Restored prose blocks", phenotype, enabled, glossesVisible);
          return { ok: true, result: { clauseSplitEnabled: enabled, verbatimValid: allClausesValid } };
        }
        case "website_expand_hit_targets": {
          const px = typeof args.minTargetPx === "number" ? Math.max(44, Math.min(64, Math.round(args.minTargetPx))) : 48;
          setManualMinTarget(px);
          return { ok: true, result: { minTargetPx: px, fittsIdBits: calcFittsID(240, px) } };
        }
        case "website_mount_margin_gloss": {
          const visible = Boolean(args.visible);
          setGlossesVisible(visible);
          pushRevision(name, visible ? "Mounted margin definitions" : "Hid margin definitions", phenotype, clauseSplitEnabled, visible);
          return { ok: true, result: { glossesVisible: visible, glossCount: activeDoc.jargonTerms.length } };
        }
        case "website_rollback_revision": {
          const step = typeof args.step === "number" ? Math.max(0, Math.min(revisions.length - 1, Math.round(args.step))) : Math.max(0, currentStep - 1);
          rollbackToStep(step);
          return { ok: true, result: { rolledBackToStep: step } };
        }
        case "website_export_verified_brief": {
          const format = args.format === "json" ? "json" : "markdown";
          const brief =
            format === "json"
              ? JSON.stringify(
                  {
                    document: activeDoc.documentNumber,
                    title: activeDoc.title,
                    sha256: primaryHash,
                    verbatimValid: allClausesValid,
                    bodyLc: palette.bodyLc,
                  },
                  null,
                  2
                )
              : `# ${activeDoc.title}\nSource: ${activeDoc.sourceUrl}\nSHA-256: ${primaryHash}\nContrast: ${palette.bodyLc} Lc\n`;
          setLastExportBrief(brief);
          return { ok: true, result: { exported: true, format, sha256: primaryHash } };
        }
        case "peer_reflow_ergonomics": {
          const res = await loadPeerNetwork({
            peerNetworkUrl: `${ERGONOMICS_ORIGIN}/ergonomics_peer`,
            allowedPeers: ALLOWED_PEERS,
            rawConsentDecision: "allow",
            slyData: currentSlyData,
          });
          setPeerResults((prev) => [res, ...prev.filter((p) => p.origin !== res.origin)]);
          return { ok: res.status === "loaded", result: res };
        }
        case "peer_reflow_lexicon": {
          const res = await loadPeerNetwork({
            peerNetworkUrl: `${LEXICON_ORIGIN}/lexicon_peer`,
            allowedPeers: ALLOWED_PEERS,
            rawConsentDecision: "allow",
            slyData: currentSlyData,
          });
          setPeerResults((prev) => [res, ...prev.filter((p) => p.origin !== res.origin)]);
          return { ok: res.status === "loaded", result: res };
        }
        default:
          return { ok: false, result: `Unknown tool: ${name}` };
      }
    },
    [
      activeDoc,
      allClausesValid,
      avgAdaptedClauseWords,
      avgRawSentenceWords,
      clauseSplitEnabled,
      currentStep,
      dialValue,
      galleryState,
      glossesVisible,
      manualMinTarget,
      palette.bodyLc,
      phenotype,
      primaryHash,
      pushRevision,
      revisions.length,
      rollbackToStep,
      slyDataStore,
    ]
  );

  const handleSendAgent = async () => {
    const text = agentInput.trim();
    if (!text || agentBusy) return;
    setAgentInput("");
    setAgentBusy(true);
    const userMsg: AgentMessage = {
      id: `u-${Date.now()}`,
      role: "user",
      content: text,
      timestamp: new Date().toLocaleTimeString(),
    };
    setAgentMessages((prev) => [...prev, userMsg]);
    setAgentStatus("Running surface_director...");

    const result = await runAgentTurn({
      userMessage: text,
      apiKey,
      baseUrl: activePreset.baseUrl,
      model: modelOverride.trim() || activePreset.defaultModel,
      slyData: slyDataStore.getSnapshot(),
      documentSummary: `${activeDoc.documentNumber} (${activeDoc.title}) — ${activeDoc.paragraphs.length} paragraphs`,
      ergonomicsOrigin: ERGONOMICS_ORIGIN,
      lexiconOrigin: LEXICON_ORIGIN,
      executeAction: executeSiteAction,
      requestConsent,
      onStatus: setAgentStatus,
    });

    if (!result.fallbackUsed) setSourceStatus("Live");
    setAgentMessages((prev) => [
      ...prev,
      {
        id: `a-${Date.now()}`,
        role: "assistant",
        content: result.reply,
        toolTrace: result.toolCalls.map((c) => `${c.name}: ${c.outcome}`),
        timestamp: new Date().toLocaleTimeString(),
      },
    ]);
    setAgentStatus(
      result.fallbackUsed
        ? "Recorded Run (no live key or router unreachable)"
        : `Completed in ${result.latencyMs}ms · 0 bytes biometric leaked`
    );
    setAgentBusy(false);
  };

  return (
    <div className="min-h-screen bg-[#f9f7f2] text-[#181a1f]">
      <TargetMinCssSync slyDataStore={slyDataStore} manualMinTarget={manualMinTarget} />
      {/* Quiet Editorial Header (1 single status indicator) */}
      <header className="border-b border-[#dfdbd2] bg-[#f9f7f2]/95">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-6">
          <div className="min-w-0">
            <h1 className="rf-serif text-2xl font-semibold tracking-tight text-[#181a1f]">
              Reflow
            </h1>
            <p className="text-sm text-[#4b5262]">
              Public regulations reshaped around your reading strain without changing a word
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="doc-select" className="sr-only">
              Select document
            </label>
            <select
              id="doc-select"
              value={activeDocId}
              onChange={(e) => {
                setActiveDocId(e.target.value);
                setTamperCheck(null);
              }}
              className="rounded-lg border border-[#cfc9bc] bg-white px-3 py-2 text-sm text-[#181a1f] focus:border-[#1d4ed8] focus:outline-none"
            >
              {documents.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.source === "federal-register" ? `${d.agencyOrDomain.split(" ")[0]} ${d.documentNumber}` : d.title}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={fetchLiveFedReg}
              className="rounded-lg border border-[#cfc9bc] bg-white px-3 py-2 text-sm font-medium text-[#181a1f] transition hover:border-[#1d4ed8] hover:text-[#1d4ed8]"
            >
              Refresh source
            </button>
            <span
              className={`rounded-full border px-2.5 py-1 text-xs font-medium rf-tabular ${
                sourceStatus === "Live"
                  ? "border-[#15803d]/30 bg-[#15803d]/10 text-[#15803d]"
                  : "border-[#b45309]/30 bg-[#b45309]/10 text-[#b45309]"
              }`}
            >
              {sourceStatus}
            </span>
          </div>
        </div>
        {loadingLine && (
          <div className="border-t border-[#e8e3d9] bg-white px-4 py-1.5 text-center text-xs text-[#4b5262] sm:px-6">
            {loadingLine}
          </div>
        )}
      </header>

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6">
        {/* Source Metadata Strip */}
        <section className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[#e5e0d5] pb-3">
          <div className="min-w-0">
            <h2 className="rf-serif text-xl font-medium text-[#181a1f] sm:text-2xl">
              {activeDoc.title}
            </h2>
            <p className="mt-0.5 text-sm text-[#4b5262]">
              {activeDoc.agencyOrDomain} · Published {activeDoc.publishedDate}
              {activeDoc.commentCloseDate ? ` · Comments close ${activeDoc.commentCloseDate}` : ""} ·{" "}
              <a
                href={activeDoc.sourceUrl}
                target="_blank"
                rel="noreferrer"
                className="text-[#1d4ed8] underline underline-offset-2"
              >
                Official source
              </a>
            </p>
          </div>
          <div className="text-xs font-medium text-[#15803d] rf-tabular">
            {allClausesValid ? "Verbatim text verified" : "Mismatch blocked"} · Private on device (0 bytes sent)
          </div>
        </section>

        {/* Bright Hero: Draggable Original / Adapted Split Curtain + Unclipped Margin Definitions */}
        <ReadingSurface
          docId={activeDoc.id}
          clauseBreakdowns={clauseBreakdowns}
          jargonTerms={activeDoc.jargonTerms}
          clauseSplitEnabled={clauseSplitEnabled}
          glossesVisible={glossesVisible}
          clauseIndentPx={phenotype.clauseIndentPx}
          palette={palette}
          onPointerReversal={handlePointerReversal}
        />

        {/* Hands-On Interactive Control Bar */}
        <section className="grid gap-4 lg:grid-cols-[1.2fr_1fr]">
          <div className="space-y-4 rounded-xl border border-[#dfdbd2] bg-white p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-[#181a1f]">Comfort dial</h3>
                <p className="text-xs text-[#4b5262]">
                  Adjust spacing, type size, and contrast together or pick a preview tile below
                </p>
              </div>
              <span className="text-sm font-semibold text-[#1d4ed8] rf-tabular">{dialValue}%</span>
            </div>

            <input
              type="range"
              min={0}
              max={100}
              value={dialValue}
              aria-label="Comfort dial"
              onChange={(e) => setDialValue(Number(e.target.value))}
              onPointerUp={() =>
                pushRevision("comfort_dial", `Dial set to ${dialValue}%`, phenotype, clauseSplitEnabled, glossesVisible, dialValue, manualMinTarget)
              }
              onKeyUp={() =>
                pushRevision("comfort_dial", `Dial set to ${dialValue}%`, phenotype, clauseSplitEnabled, glossesVisible, dialValue, manualMinTarget)
              }
              className="rf-slider w-full"
            />

            {/* 3x3 Preview Strip (2 columns on narrow phones, 3 on sm+) */}
            <GalleryGrid
              galleryGrid={galleryGrid}
              activeTileId={activeTileId}
              onSelectTile={selectGalleryTile}
            />
          </div>

          <div className="space-y-4 rounded-xl border border-[#dfdbd2] bg-white p-5">
            <div>
              <h3 className="text-sm font-semibold text-[#181a1f]">Reading strain & checks</h3>
              <p className="text-xs text-[#4b5262]">
                Test how the page reshapes locally and refuses altered legal text
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              {seed.kinematicsPresets.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => applyPreset(preset.id)}
                  className={`rounded-lg border px-3 py-2 text-xs font-medium transition ${
                    activePresetId === preset.id
                      ? "border-[#1d4ed8] bg-[#1d4ed8] text-white"
                      : "border-[#cfc9bc] bg-[#f9f7f2] text-[#181a1f] hover:border-[#1d4ed8]"
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2 border-t border-[#eee9df] pt-3">
              <button
                type="button"
                onClick={connectPeers}
                className="rounded-lg border border-[#1d4ed8] bg-[#1d4ed8] px-3 py-2 text-xs font-medium text-white hover:bg-[#1e40af]"
              >
                Connect peers
              </button>
              <button
                type="button"
                onClick={runTamperCheck}
                className="rounded-lg border border-[#cfc9bc] bg-white px-3 py-2 text-xs font-medium text-[#181a1f] hover:border-[#b91c1c] hover:text-[#b91c1c]"
              >
                Verify text lock
              </button>
              <button
                type="button"
                onClick={() => setClauseSplitEnabled((v) => !v)}
                className="rounded-lg border border-[#cfc9bc] bg-white px-3 py-2 text-xs font-medium text-[#181a1f]"
              >
                {clauseSplitEnabled ? "Collapse clauses" : "Split clauses"}
              </button>
              <button
                type="button"
                onClick={() => rollbackToStep(Math.max(0, currentStep - 1))}
                disabled={currentStep === 0}
                className="rounded-lg border border-[#cfc9bc] bg-white px-3 py-2 text-xs font-medium text-[#181a1f] disabled:opacity-40"
              >
                Undo step ({currentStep}/{revisions.length - 1})
              </button>
            </div>

            {/* Quiet inline verification outcomes */}
            {tamperCheck && (
              <div
                className={`rounded-lg border p-3 text-xs ${
                  tamperCheck.valid
                    ? "border-[#15803d]/30 bg-[#15803d]/10 text-[#15803d]"
                    : "border-[#b91c1c]/30 bg-[#b91c1c]/10 text-[#b91c1c]"
                }`}
              >
                <div className="font-semibold">
                  {tamperCheck.valid ? "Text verified unchanged" : "Tampered edit rejected"}
                </div>
                <div className="mt-1 text-[#181a1f]">
                  {seed.tamperTestCase.description}
                  {tamperCheck.firstMismatch && (
                    <span className="ml-1 font-medium">
                      Expected “{tamperCheck.firstMismatch.expected}”, got “{tamperCheck.firstMismatch.actual}”.
                    </span>
                  )}
                </div>
              </div>
            )}

            {peerResults.length > 0 && (
              <div className="space-y-1.5 text-xs">
                {peerResults.map((pr) => (
                  <div
                    key={pr.origin}
                    className="flex items-center justify-between rounded-lg border border-[#e5e0d5] bg-[#f9f7f2] px-3 py-2"
                  >
                    <span className="truncate font-medium text-[#181a1f]">
                      {pr.origin.replace("https://", "")}
                    </span>
                    <span
                      className={`ml-2 font-medium rf-tabular ${
                        pr.status === "loaded" ? "text-[#15803d]" : "text-[#b45309]"
                      }`}
                    >
                      {pr.status} · {pr.biometricBytesLeaked}B leaked
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* Measured Readability Summary Row (clean, quiet, tabular) */}
        <ReadabilitySummary
          rawBodyLc={RAW_BODY_LC}
          adaptedBodyLc={palette.bodyLc}
          avgRawSentenceWords={avgRawSentenceWords}
          avgAdaptedClauseWords={avgAdaptedClauseWords}
          manualMinTarget={manualMinTarget}
          slyDataStore={slyDataStore}
        />

        {/* Collapsible Technical Proof Drawer (Academic & Spec Details Tucked Here) */}
        <TechnicalProofDrawer
          slyDataStore={slyDataStore}
          manualMinTarget={manualMinTarget}
          primaryHash={primaryHash}
          bodyLc={palette.bodyLc}
          mutedLc={palette.mutedLc}
          rawFittsId={RAW_FITTS_ID}
          ergonomicsOrigin={ERGONOMICS_ORIGIN}
          lexiconOrigin={LEXICON_ORIGIN}
        />

        {/* Collapsible AI Model Settings & Agent Console (Stage-1 Conformance Marked) */}
        <details className="rounded-xl border border-[#dfdbd2] bg-white p-5">
          <summary className="cursor-pointer text-sm font-semibold text-[#181a1f]">
            AI model settings &amp; agent runner (BYOK)
          </summary>
          <div className="mt-4 space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block text-xs font-medium text-[#181a1f]">
                Provider
                <select
                  value={selectedPresetId}
                  onChange={(e) => setSelectedPresetId(e.target.value as ProviderPreset["id"])}
                  className="mt-1 w-full rounded-lg border border-[#cfc9bc] bg-white px-3 py-2 text-sm"
                >
                  {PROVIDER_PRESETS.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block text-xs font-medium text-[#181a1f]">
                Model override (optional)
                <input
                  type="text"
                  value={modelOverride}
                  onChange={(e) => setModelOverride(e.target.value)}
                  placeholder={activePreset.defaultModel}
                  className="mt-1 w-full rounded-lg border border-[#cfc9bc] bg-white px-3 py-2 text-sm"
                />
              </label>
            </div>

            <div className="flex flex-wrap items-end gap-2">
              <label className="min-w-[220px] flex-1 text-xs font-medium text-[#181a1f]">
                API key (kept only in your browser)
                <input
                  type="password"
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                  placeholder={`Paste key (${activePreset.keyPrefixHint}...)`}
                  data-agent-check="key"
                  className="mt-1 w-full rounded-lg border border-[#cfc9bc] bg-white px-3 py-2 text-sm"
                />
              </label>
              <button
                type="button"
                onClick={saveByokKey}
                data-agent-check="key-save"
                className="rounded-lg bg-[#1d4ed8] px-4 py-2 text-sm font-medium text-white hover:bg-[#1e40af]"
              >
                Save key
              </button>
              <button
                type="button"
                onClick={clearByokKey}
                className="rounded-lg border border-[#cfc9bc] bg-white px-3 py-2 text-sm text-[#4b5262]"
              >
                Clear
              </button>
            </div>

            <div className="ns-action-status rounded-lg border border-[#e5e0d5] bg-[#f9f7f2] px-3 py-2 text-xs text-[#4b5262]">
              {agentStatus}
            </div>

            <div className="ns-action-list flex flex-wrap gap-2 text-[11px] text-[#4b5262]">
              {REFLOW_SITE_ACTIONS.map((a) => (
                <span key={a.name} className="rounded border border-[#e5e0d5] bg-[#f9f7f2] px-2 py-0.5">
                  {a.name}
                  {a.effect === "irreversible" ? " (asks you first)" : ""}
                </span>
              ))}
            </div>

            <div className="flex flex-wrap gap-2">
              <input
                type="text"
                value={agentInput}
                onChange={(e) => setAgentInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    handleSendAgent();
                  }
                }}
                placeholder="Ask surface_director to inspect metrics or adapt reading layout..."
                data-agent-check="input"
                className="min-w-[220px] flex-1 rounded-lg border border-[#cfc9bc] bg-white px-3 py-2 text-sm"
              />
              <button
                type="button"
                onClick={handleSendAgent}
                disabled={agentBusy}
                data-agent-check="send"
                className="rounded-lg bg-[#1d4ed8] px-4 py-2 text-sm font-medium text-white hover:bg-[#1e40af] disabled:opacity-50"
              >
                Send
              </button>
            </div>

            {agentMessages.length > 0 && (
              <div className="space-y-2 border-t border-[#eee9df] pt-3">
                {agentMessages.map((m) => (
                  <div
                    key={m.id}
                    className={`rounded-lg border p-3 text-xs ${
                      m.role === "user"
                        ? "border-[#dfdbd2] bg-[#f9f7f2] text-[#181a1f]"
                        : "border-[#1d4ed8]/20 bg-white text-[#181a1f]"
                    }`}
                  >
                    <div className="font-semibold text-[#4b5262]">
                      {m.role === "user" ? "You" : "surface_director"} · {m.timestamp}
                    </div>
                    <p className="mt-1 whitespace-pre-wrap">{m.content}</p>
                    {m.toolTrace && m.toolTrace.length > 0 && (
                      <div className="mt-1.5 text-[11px] text-[#4b5262]">
                        Tools: {m.toolTrace.join(" · ")}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}

            {lastExportBrief && (
              <div className="rounded-lg border border-[#15803d]/30 bg-[#15803d]/5 p-3 text-xs">
                <div className="font-semibold text-[#15803d]">Verified brief exported</div>
                <pre className="mt-1 overflow-x-auto text-[11px] text-[#181a1f]">{lastExportBrief}</pre>
              </div>
            )}
          </div>
        </details>
      </main>

      {/* Fail-Closed Consent Card Modal (#284 fixed; data-d="decline" preserved) */}
      {pendingConsent && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => pendingConsent.resolve("decline")}
        >
          <div
            className="w-full max-w-md rounded-xl border border-[#dfdbd2] bg-white p-6 shadow-lg"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-base font-semibold text-[#181a1f]">{pendingConsent.title}</h3>
            <p className="mt-2 text-xs text-[#4b5262]">
              Destination:{" "}
              <code className="break-all text-[#181a1f]" style={{ overflowWrap: "anywhere" }}>
                {pendingConsent.origin}
              </code>
            </p>
            <p className="mt-2 rounded-lg border border-[#e5e0d5] bg-[#f9f7f2] p-3 text-xs text-[#181a1f]">
              {pendingConsent.detail}
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                data-d="decline"
                onClick={() => pendingConsent.resolve("decline")}
                className="rounded-lg border border-[#cfc9bc] bg-white px-4 py-2 text-sm font-medium text-[#181a1f] hover:border-[#b91c1c]"
              >
                Decline
              </button>
              <button
                type="button"
                data-d="allow"
                onClick={() => pendingConsent.resolve("allow")}
                className="rounded-lg bg-[#1d4ed8] px-4 py-2 text-sm font-medium text-white hover:bg-[#1e40af]"
              >
                Allow
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
