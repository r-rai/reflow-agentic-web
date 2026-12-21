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

const seed = seedRaw as SeedDataset;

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
  const [fedRegQuery, setFedRegQuery] = useState<string>("");
  const [fedRegError, setFedRegError] = useState<string | null>(null);
  const [fedRegLoading, setFedRegLoading] = useState<boolean>(false);

  // Split curtain position (0..100%), view mode (default single-pane focus reading), and focused paragraph index
  const [curtainPct, setCurtainPct] = useState<number>(42);
  const [compareMode, setCompareMode] = useState<"focus" | "side-by-side" | "curtain">("focus");
  const [focusedParaIdx, setFocusedParaIdx] = useState<number>(0);
  const [activeTileId, setActiveTileId] = useState<string | null>(null);
  const curtainRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef<boolean>(false);

  // Private on-device biometric sly_data (0 bytes outbound)
  const [slyData, setSlyData] = useState<PrivateKinematicsSlyData>(DEFAULT_SLY_DATA);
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

  // Synchronize whitelisted CSS custom properties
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
    const minTarget = manualMinTarget ?? solveMinTargetPx(slyData.jitterPx, slyData.zoomScale);
    root.style.setProperty("--rf-target-min", `${minTarget}px`);
  }, [palette, phenotype, slyData, manualMinTarget]);

  // Passive local pointer-kinematics tracker (strictly on device in sly_data)
  const lastMoveRef = useRef<{ x: number; y: number; dx: number; t: number } | null>(null);
  const handleReadingPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (draggingRef.current) return;
    const now = performance.now();
    const prev = lastMoveRef.current;
    if (prev && now - prev.t > 24 && now - prev.t < 200) {
      const dx = e.clientX - prev.x;
      const dy = e.clientY - prev.y;
      const dist = Math.hypot(dx, dy);
      const flipped = prev.dx !== 0 && dx * prev.dx < -18;
      if (flipped && dist > 10) {
        setSlyData((cur) => ({
          ...cur,
          jitterPx: Math.min(20, Math.round((cur.jitterPx * 0.85 + Math.min(18, dist * 0.25) * 0.15) * 10) / 10),
          overshootRatio: Math.min(0.6, Math.round((cur.overshootRatio + 0.02) * 100) / 100),
        }));
      }
    }
    lastMoveRef.current = { x: e.clientX, y: e.clientY, dx: prev ? e.clientX - prev.x : 0, t: now };
  };

  // Tamper test state (Verbatim Text Lock proof)
  const [tamperCheck, setTamperCheck] = useState<VerbatimVerification | null>(null);
  const runTamperCheck = () => {
    const res = verifyClausePreservation(
      seed.tamperTestCase.originalText,
      seed.tamperTestCase.tamperedText
    );
    setTamperCheck(res);
  };

  // Fail-closed #284 self-test state
  const [consentSelfTest, setConsentSelfTest] = useState<string | null>(null);
  const runConsentSelfTest = () => {
    const samples: unknown[] = ["no", "cancel", "deny", "", null, undefined, "allow"];
    const results = samples.map((v) => `${JSON.stringify(v)}→${resolveConsentDecision(v)}`);
    setConsentSelfTest(results.join(" · "));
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
    const anon = sanitizeKinematicsForPeer(slyData);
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
        slyData,
        timeoutMs: 10000,
      }),
      loadPeerNetwork({
        peerNetworkUrl: `${LEXICON_ORIGIN}/lexicon_peer`,
        allowedPeers: ALLOWED_PEERS,
        rawConsentDecision: decision,
        slyData,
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

  // Header Federal Register rule lookup (YYYY-NNNNN or YYYY-NNNNNN)
  const handleFedRegLookup = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const trimmed = fedRegQuery.trim();
    if (!/^\d{4}-\d{5,6}$/.test(trimmed)) {
      setFedRegError("Enter a valid Federal Register number (YYYY-NNNNN or YYYY-NNNNNN, e.g. 2026-25756).");
      return;
    }
    setFedRegError(null);
    setFedRegLoading(true);
    setLoadingLine(`Loading Federal Register rule ${trimmed}...`);
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 10000);
    try {
      const res = await fetch(`/api/fedreg-body?doc=${encodeURIComponent(trimmed)}`, {
        signal: ctrl.signal,
      });
      if (!res.ok) {
        let errMsg = `Could not load Federal Register rule ${trimmed} (HTTP ${res.status}).`;
        try {
          const payload = (await res.json()) as { error?: string };
          if (payload?.error) errMsg = payload.error;
        } catch {
          // ignore non-JSON error body
        }
        setFedRegError(errMsg);
        return;
      }
      const liveDoc = (await res.json()) as Partial<ReflowDocument>;
      if (!Array.isArray(liveDoc.paragraphs) || liveDoc.paragraphs.length === 0) {
        setFedRegError(`Rule ${trimmed} returned no readable paragraphs.`);
        return;
      }
      const docNumber = liveDoc.documentNumber || trimmed;
      const docId = liveDoc.id || `fedreg-${docNumber}`;
      const existingDoc = documents.find(
        (d) => d.documentNumber === docNumber || d.id === docId
      );
      const targetId = existingDoc ? existingDoc.id : docId;
      const incomingJargon = Array.isArray(liveDoc.jargonTerms) ? liveDoc.jargonTerms : [];

      setDocuments((prev) => {
        const idx = prev.findIndex((d) => d.documentNumber === docNumber || d.id === docId);
        if (idx >= 0) {
          const existing = prev[idx];
          const updated: ReflowDocument = {
            ...existing,
            id: existing.id,
            source: "federal-register",
            documentNumber: docNumber,
            title: liveDoc.title || existing.title,
            agencyOrDomain: liveDoc.agencyOrDomain || existing.agencyOrDomain,
            publishedDate: liveDoc.publishedDate || existing.publishedDate,
            commentCloseDate: liveDoc.commentCloseDate ?? existing.commentCloseDate,
            sourceUrl: liveDoc.sourceUrl || existing.sourceUrl,
            paragraphs: liveDoc.paragraphs!.slice(0, 5),
            jargonTerms: Array.isArray(liveDoc.jargonTerms)
              ? liveDoc.jargonTerms
              : existing.jargonTerms ?? [],
          };
          return prev.map((d, i) => (i === idx ? updated : d));
        }
        const created: ReflowDocument = {
          id: docId,
          source: "federal-register",
          documentNumber: docNumber,
          title: liveDoc.title || `Federal Register Rule ${docNumber}`,
          agencyOrDomain: liveDoc.agencyOrDomain || "Federal Register",
          publishedDate: liveDoc.publishedDate || "",
          commentCloseDate: liveDoc.commentCloseDate ?? null,
          sourceUrl:
            liveDoc.sourceUrl ||
            `https://www.federalregister.gov/d/${encodeURIComponent(docNumber)}`,
          paragraphs: liveDoc.paragraphs!.slice(0, 5),
          jargonTerms: incomingJargon,
        };
        return [...prev, created];
      });

      setActiveDocId(targetId);
      setFocusedParaIdx(0);
      setTamperCheck(null);
      setSourceStatus("Live");
      setFedRegQuery("");
    } catch {
      setFedRegError(`Could not reach Federal Register service for rule ${trimmed}.`);
    } finally {
      clearTimeout(timer);
      setFedRegLoading(false);
      setLoadingLine(null);
    }
  };

  // Standalone theme polarity switch (decoupled from applyPreset; preserves slyData, dialValue, manualMinTarget)
  const selectPolarity = (nextPolarity: PolarityMode) => {
    if (galleryState.polarity === nextPolarity) return;
    const nextState: GalleryState = { ...galleryState, polarity: nextPolarity };
    setGalleryState(nextState);
    const nextPheno = projectComfortDial(nextState, dialValue / 100);
    pushRevision(
      "polarity_change",
      `Switched theme to ${nextPolarity}`,
      nextPheno,
      clauseSplitEnabled,
      glossesVisible,
      dialValue,
      manualMinTarget
    );
  };

  // Toggle margin definitions sidebar with reversible revision entry
  const toggleGlosses = () => {
    const nextGlosses = !glossesVisible;
    setGlossesVisible(nextGlosses);
    pushRevision(
      "margin_definitions",
      nextGlosses ? "Showed margin definitions" : "Hid margin definitions",
      phenotype,
      clauseSplitEnabled,
      nextGlosses,
      dialValue,
      manualMinTarget
    );
  };

  // Toggle clause splitting with reversible revision entry
  const toggleClauseSplit = () => {
    const nextSplit = !clauseSplitEnabled;
    setClauseSplitEnabled(nextSplit);
    pushRevision(
      "clause_split",
      nextSplit ? "Split clauses" : "Collapsed clauses",
      phenotype,
      nextSplit,
      glossesVisible,
      dialValue,
      manualMinTarget
    );
  };

  // Apply Reading Strain preset
  const applyPreset = (presetId: string) => {
    const preset = seed.kinematicsPresets.find((p) => p.id === presetId);
    if (!preset) return;
    setActivePresetId(presetId);
    setSlyData(preset.slyData);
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

  // Select Sequential Gallery tile
  const selectGalleryTile = (tile: GalleryCandidate) => {
    setActiveTileId(tile.id);
    const losers = galleryGrid
      .filter((t) => t.id !== tile.id)
      .map((t) => t.normalizedVector);
    const nextState = recordPreference(galleryState, tile.normalizedVector, losers);
    setGalleryState(nextState);
    const nextPheno = projectComfortDial(nextState, dialValue / 100);
    pushRevision("gallery_select", `Evolved toward ${tile.label}`, nextPheno, clauseSplitEnabled, glossesVisible, dialValue, manualMinTarget);
  };

  // Split curtain drag handlers
  const updateCurtainFromClientX = (clientX: number) => {
    if (!curtainRef.current) return;
    const rect = curtainRef.current.getBoundingClientRect();
    const pct = ((clientX - rect.left) / rect.width) * 100;
    setCurtainPct(Math.max(8, Math.min(92, Math.round(pct))));
  };

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      if (!draggingRef.current) return;
      updateCurtainFromClientX(e.clientX);
    };
    const onUp = () => {
      draggingRef.current = false;
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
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

  // Compute readable metrics for UI + Technical proof + agent tool
  const rawBodyLc = Math.abs(calcAPCA("#3f3d38", "#f2efe9"));
  const rawFittsId = calcFittsID(240, 18);
  const adaptedTargetPx = manualMinTarget ?? solveMinTargetPx(slyData.jitterPx, slyData.zoomScale);
  const adaptedFittsId = calcFittsID(240, adaptedTargetPx);
  const avgRawSentenceWords = useMemo(() => {
    const all = activeDoc.paragraphs.flatMap((p) => p.text.split(/(?<=[.!?])\s+/).filter(Boolean));
    const words = all.reduce((s, x) => s + x.split(/\s+/).filter(Boolean).length, 0);
    return all.length ? Math.round((words / all.length) * 10) / 10 : 0;
  }, [activeDoc]);
  const avgAdaptedClauseWords = useMemo(() => {
    const allNodes = clauseBreakdowns.flatMap((b) => b.clauses);
    return averageClauseWords(allNodes);
  }, [clauseBreakdowns]);
  const allClausesValid = clauseBreakdowns.every((b) => b.verification.valid);
  const frictionScore = computeFrictionScore(slyData);
  const anonymizedGoal = useMemo(() => sanitizeKinematicsForPeer(slyData), [slyData]);
  const boundaryAudit = useMemo(
    () => auditSlyDataBoundary(slyData, anonymizedGoal),
    [slyData, anonymizedGoal]
  );

  // Grounded website_* tool executor
  const executeSiteAction = useCallback(
    async (name: string, args: Record<string, unknown>): Promise<{ ok: boolean; result: unknown }> => {
      switch (name) {
        case "website_inspect_dom_metrics":
          return {
            ok: true,
            result: {
              document: activeDoc.documentNumber,
              rawBodyLc,
              adaptedBodyLc: palette.bodyLc,
              adaptedTargetPx,
              avgRawSentenceWords,
              avgAdaptedClauseWords,
              verbatimValid: allClausesValid,
              biometricBytesLeaked: boundaryAudit.biometricBytesLeaked,
            },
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
          pushRevision(name, `Set comfort ${nextDial}, ${nextPolarity}`, nextPheno, clauseSplitEnabled, glossesVisible, nextDial, manualMinTarget);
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
            slyData,
          });
          setPeerResults((prev) => [res, ...prev.filter((p) => p.origin !== res.origin)]);
          return { ok: res.status === "loaded", result: res };
        }
        case "peer_reflow_lexicon": {
          const res = await loadPeerNetwork({
            peerNetworkUrl: `${LEXICON_ORIGIN}/lexicon_peer`,
            allowedPeers: ALLOWED_PEERS,
            rawConsentDecision: "allow",
            slyData,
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
      adaptedTargetPx,
      allClausesValid,
      avgAdaptedClauseWords,
      avgRawSentenceWords,
      boundaryAudit.biometricBytesLeaked,
      clauseSplitEnabled,
      currentStep,
      dialValue,
      galleryState,
      glossesVisible,
      palette.bodyLc,
      phenotype,
      primaryHash,
      pushRevision,
      rawBodyLc,
      revisions.length,
      rollbackToStep,
      slyData,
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
      slyData,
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
                setFocusedParaIdx(0);
                setTamperCheck(null);
                setFedRegError(null);
              }}
              className="rounded-lg border border-[#cfc9bc] bg-white px-3 py-2 text-sm text-[#181a1f] focus:border-[#1d4ed8] focus:outline-none"
            >
              {documents.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.source === "federal-register" ? `${d.agencyOrDomain.split(" ")[0]} ${d.documentNumber}` : d.title}
                </option>
              ))}
            </select>
            <form onSubmit={handleFedRegLookup} className="flex items-center gap-1.5" noValidate>
              <label htmlFor="fedreg-lookup-input" className="sr-only">
                Federal Register rule number
              </label>
              <input
                id="fedreg-lookup-input"
                type="text"
                value={fedRegQuery}
                onChange={(e) => {
                  setFedRegQuery(e.target.value);
                  if (fedRegError) setFedRegError(null);
                }}
                placeholder="Rule # 2026-25756"
                aria-invalid={fedRegError ? "true" : "false"}
                className="w-44 rounded-lg border border-[#cfc9bc] bg-white px-2.5 py-2 text-sm text-[#181a1f] placeholder:text-[#6b7280] focus:border-[#1d4ed8] focus:outline-none"
              />
              <button
                type="submit"
                disabled={fedRegLoading}
                className="rounded-lg border border-[#cfc9bc] bg-white px-3 py-2 text-sm font-medium text-[#181a1f] transition hover:border-[#1d4ed8] hover:text-[#1d4ed8] disabled:opacity-50"
              >
                {fedRegLoading ? "Loading..." : "Load rule"}
              </button>
            </form>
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
        {fedRegError && (
          <div
            role="alert"
            className="border-t border-[#b91c1c]/25 bg-[#b91c1c]/5 px-4 py-2 text-center text-xs font-medium text-[#b91c1c] sm:px-6"
          >
            {fedRegError}
          </div>
        )}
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

        {/* Primary Reading Surface: Single-Pane Focus Mode + Opt-In Comparison Views */}
        <section aria-label="Reading workspace" className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-medium text-[#4b5262]">
            <div className="flex flex-wrap items-center gap-1.5">
              <span>
                {compareMode === "focus"
                  ? "Focus reading"
                  : compareMode === "curtain"
                  ? `Drag divider (${curtainPct}%)`
                  : "Aligned comparison"}
              </span>
              {compareMode === "curtain" && clauseBreakdowns.length > 1 && (
                <div className="ml-2 flex items-center gap-1" role="tablist" aria-label="Focus paragraph in curtain">
                  {clauseBreakdowns.map((_, idx) => (
                    <button
                      key={idx}
                      type="button"
                      role="tab"
                      aria-selected={focusedParaIdx === idx}
                      onClick={() => setFocusedParaIdx(idx)}
                      className={`rounded-md border px-2 py-0.5 text-[11px] font-medium transition ${
                        focusedParaIdx === idx
                          ? "border-[#1d4ed8] bg-[#1d4ed8] text-white"
                          : "border-[#cfc9bc] bg-white text-[#4b5262] hover:border-[#1d4ed8]"
                      }`}
                    >
                      P{idx + 1}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div className="flex items-center gap-1 rounded-lg border border-[#d6d0c4] bg-white p-0.5" role="group" aria-label="Reading view mode">
              <button
                type="button"
                aria-pressed={compareMode === "focus"}
                onClick={() => setCompareMode("focus")}
                className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition ${
                  compareMode === "focus"
                    ? "bg-[#1d4ed8] text-white"
                    : "text-[#4b5262] hover:text-[#181a1f]"
                }`}
              >
                Focus
              </button>
              <button
                type="button"
                aria-pressed={compareMode === "side-by-side"}
                onClick={() => setCompareMode("side-by-side")}
                className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition ${
                  compareMode === "side-by-side"
                    ? "bg-[#1d4ed8] text-white"
                    : "text-[#4b5262] hover:text-[#181a1f]"
                }`}
              >
                Side by side
              </button>
              <button
                type="button"
                aria-pressed={compareMode === "curtain"}
                onClick={() => setCompareMode("curtain")}
                className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition ${
                  compareMode === "curtain"
                    ? "bg-[#1d4ed8] text-white"
                    : "text-[#4b5262] hover:text-[#181a1f]"
                }`}
              >
                Split curtain
              </button>
            </div>
          </div>

          <div
            onPointerMove={handleReadingPointerMove}
            className={`grid gap-4 ${glossesVisible ? "lg:grid-cols-[1fr_250px]" : ""}`}
          >
            {/* Primary Reading Surface (never slices margin definitions) */}
            <div className="min-w-0 space-y-4">
              {compareMode === "focus" ? (
                /* Single-pane Focus reading layout (zero dense original prose) */
                <div
                  className="rf-adapted-prose rounded-xl border p-5 shadow-xs sm:p-7"
                  style={{ borderColor: palette.borderHex }}
                >
                  <div className="space-y-6">
                    {clauseBreakdowns.map(({ paragraph, clauses }) => (
                      <article
                        key={paragraph.id}
                        className="rf-adapted-measure space-y-2"
                      >
                        {clauseSplitEnabled ? (
                          <div className="space-y-1.5">
                            {clauses.map((node) => (
                              <p
                                key={node.id}
                                className="rf-serif m-0 rounded-md px-2 py-0.5 transition-colors"
                                style={{
                                  marginLeft: `${node.depth * phenotype.clauseIndentPx}px`,
                                  borderLeft:
                                    node.depth > 0 ? `2px solid ${palette.accentHex}33` : "none",
                                  paddingLeft: node.depth > 0 ? "12px" : "0px",
                                }}
                              >
                                {node.text}
                              </p>
                            ))}
                          </div>
                        ) : (
                          <p className="rf-serif m-0">{paragraph.text}</p>
                        )}
                        {paragraph.citations.length > 0 && (
                          <div className="flex flex-wrap gap-2 pt-1">
                            {paragraph.citations.map((cite) => (
                              <span
                                key={cite}
                                className="inline-flex items-center rounded-md border px-2.5 text-xs font-medium"
                                style={{
                                  minHeight: "var(--rf-target-min)",
                                  borderColor: palette.borderHex,
                                  color: palette.mutedHex,
                                }}
                              >
                                {cite}
                              </span>
                            ))}
                          </div>
                        )}
                      </article>
                    ))}
                  </div>
                </div>
              ) : compareMode === "curtain" ? (
                (() => {
                  const safeIdx = Math.min(focusedParaIdx, Math.max(0, clauseBreakdowns.length - 1));
                  const focused = clauseBreakdowns[safeIdx];
                  const rest = clauseBreakdowns
                    .map((item, idx) => ({ item, idx }))
                    .filter(({ idx }) => idx !== safeIdx);

                  return (
                    <>
                      {focused && (
                        <div
                          ref={curtainRef}
                          className="relative overflow-hidden rounded-xl border border-[#d6d0c4] bg-white shadow-xs"
                          style={{ minHeight: "280px" }}
                        >
                          {/* Base layer: Adapted focused paragraph */}
                          <div className="rf-adapted-prose p-5 sm:p-7">
                            <div className="mb-2 flex items-center justify-end text-[11px] font-medium text-[#4b5262]">
                              <span>Adapted layout · P{safeIdx + 1}</span>
                            </div>
                            <article className="rf-adapted-measure space-y-2">
                              {clauseSplitEnabled ? (
                                <div className="space-y-1.5">
                                  {focused.clauses.map((node) => (
                                    <p
                                      key={node.id}
                                      className="rf-serif m-0 rounded-md px-2 py-0.5 transition-colors"
                                      style={{
                                        marginLeft: `${node.depth * phenotype.clauseIndentPx}px`,
                                        borderLeft:
                                          node.depth > 0 ? `2px solid ${palette.accentHex}33` : "none",
                                        paddingLeft: node.depth > 0 ? "12px" : "0px",
                                      }}
                                    >
                                      {node.text}
                                    </p>
                                  ))}
                                </div>
                              ) : (
                                <p className="rf-serif m-0">{focused.paragraph.text}</p>
                              )}
                              {focused.paragraph.citations.length > 0 && (
                                <div className="flex flex-wrap gap-2 pt-1">
                                  {focused.paragraph.citations.map((cite) => (
                                    <span
                                      key={cite}
                                      className="inline-flex items-center rounded-md border px-2.5 text-xs font-medium"
                                      style={{
                                        minHeight: "var(--rf-target-min)",
                                        borderColor: palette.borderHex,
                                        color: palette.mutedHex,
                                      }}
                                    >
                                      {cite}
                                    </span>
                                  ))}
                                </div>
                              )}
                            </article>
                          </div>

                          {/* Overlay layer: Original dense focused paragraph */}
                          <div
                            className="rf-original-prose pointer-events-none absolute inset-0 overflow-hidden p-5 sm:p-7"
                            style={{ clipPath: `inset(0 ${100 - curtainPct}% 0 0)` }}
                            aria-hidden="true"
                          >
                            <div className="mb-2 text-[11px] font-medium text-[#5c5850]">
                              Original dense text · P{safeIdx + 1}
                            </div>
                            <p className="rf-serif m-0 max-w-none">{focused.paragraph.text}</p>
                          </div>

                          {/* Interactive split handle — centered cleanly inside focused paragraph */}
                          <button
                            type="button"
                            aria-label="Drag to compare original and adapted text"
                            aria-valuemin={8}
                            aria-valuemax={92}
                            aria-valuenow={curtainPct}
                            role="slider"
                            onPointerDown={(e) => {
                              draggingRef.current = true;
                              (e.target as HTMLElement).setPointerCapture(e.pointerId);
                            }}
                            onKeyDown={(e) => {
                              if (e.key === "ArrowLeft") setCurtainPct((v) => Math.max(8, v - 4));
                              if (e.key === "ArrowRight") setCurtainPct((v) => Math.min(92, v + 4));
                            }}
                            className="absolute bottom-0 top-0 z-10 w-6 -translate-x-1/2 cursor-ew-resize focus:outline-none"
                            style={{ left: `${curtainPct}%` }}
                          >
                            <span className="absolute bottom-0 left-1/2 top-0 w-0.5 -translate-x-1/2 bg-[#1d4ed8]" />
                            <span className="absolute left-1/2 top-1/2 flex h-9 w-7 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-md border border-[#1d4ed8] bg-white text-xs font-semibold text-[#1d4ed8] shadow-sm">
                              ⋮
                            </span>
                          </button>
                        </div>
                      )}

                      {/* Remaining paragraphs rendered cleanly in full adapted layout */}
                      {rest.length > 0 && (
                        <div className="rf-adapted-prose space-y-4 rounded-xl border border-[#dfdbd2] p-5 sm:p-7">
                          <div className="text-[11px] font-medium" style={{ color: palette.mutedHex }}>
                            Remaining paragraphs (click any paragraph to compare in the curtain above)
                          </div>
                          {rest.map(({ item: { paragraph, clauses }, idx }) => (
                            <article
                              key={paragraph.id}
                              onClick={() => setFocusedParaIdx(idx)}
                              className="rf-adapted-measure cursor-pointer space-y-1.5 rounded-lg border border-transparent p-2 -m-2 transition hover:border-[#1d4ed8]/35"
                              title={`Focus paragraph ${idx + 1} in split curtain`}
                            >
                              {clauseSplitEnabled ? (
                                <div className="space-y-1.5">
                                  {clauses.map((node) => (
                                    <p
                                      key={node.id}
                                      className="rf-serif m-0 rounded-md px-2 py-0.5"
                                      style={{
                                        marginLeft: `${node.depth * phenotype.clauseIndentPx}px`,
                                        borderLeft:
                                          node.depth > 0 ? `2px solid ${palette.accentHex}33` : "none",
                                        paddingLeft: node.depth > 0 ? "12px" : "0px",
                                      }}
                                    >
                                      {node.text}
                                    </p>
                                  ))}
                                </div>
                              ) : (
                                <p className="rf-serif m-0">{paragraph.text}</p>
                              )}
                              {paragraph.citations.length > 0 && (
                                <div className="flex flex-wrap gap-2 pt-1">
                                  {paragraph.citations.map((cite) => (
                                    <span
                                      key={cite}
                                      className="inline-flex items-center rounded-md border px-2.5 text-xs font-medium"
                                      style={{
                                        minHeight: "var(--rf-target-min)",
                                        borderColor: palette.borderHex,
                                        color: palette.mutedHex,
                                      }}
                                    >
                                      {cite}
                                    </span>
                                  ))}
                                </div>
                              )}
                            </article>
                          ))}
                        </div>
                      )}
                    </>
                  );
                })()
              ) : (
                /* Side-by-side aligned paired rows (zero mid-word clipping) */
                <div className="space-y-3">
                  {clauseBreakdowns.map(({ paragraph, clauses }, idx) => (
                    <div
                      key={paragraph.id}
                      className="grid overflow-hidden rounded-xl border border-[#d6d0c4] bg-white md:grid-cols-2"
                    >
                      <div className="rf-original-prose border-b border-[#d6d0c4] p-4 sm:p-5 md:border-b-0 md:border-r">
                        <div className="mb-1.5 text-[11px] font-medium text-[#5c5850]">
                          Original dense text · P{idx + 1}
                        </div>
                        <p className="rf-serif m-0">{paragraph.text}</p>
                      </div>
                      <div className="rf-adapted-prose p-4 sm:p-5">
                        <div className="mb-1.5 text-[11px] font-medium" style={{ color: palette.mutedHex }}>
                          Adapted layout · P{idx + 1}
                        </div>
                        {clauseSplitEnabled ? (
                          <div className="space-y-1.5">
                            {clauses.map((node) => (
                              <p
                                key={node.id}
                                className="rf-serif m-0 rounded-md py-0.5"
                                style={{
                                  marginLeft: `${Math.min(node.depth * phenotype.clauseIndentPx, 40)}px`,
                                  borderLeft:
                                    node.depth > 0 ? `2px solid ${palette.accentHex}33` : "none",
                                  paddingLeft: node.depth > 0 ? "10px" : "0px",
                                }}
                              >
                                {node.text}
                              </p>
                            ))}
                          </div>
                        ) : (
                          <p className="rf-serif m-0">{paragraph.text}</p>
                        )}
                        {paragraph.citations.length > 0 && (
                          <div className="flex flex-wrap gap-2 pt-2">
                            {paragraph.citations.map((cite) => (
                              <span
                                key={cite}
                                className="inline-flex items-center rounded-md border px-2.5 text-xs font-medium"
                                style={{
                                  minHeight: "var(--rf-target-min)",
                                  borderColor: palette.borderHex,
                                  color: palette.mutedHex,
                                }}
                              >
                                {cite}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Dedicated unclipped Margin Definitions column */}
            {glossesVisible && (
              <aside
                className="h-fit space-y-3 rounded-xl border p-4 sm:p-5"
                style={{
                  backgroundColor: palette.surfaceHex,
                  borderColor: palette.borderHex,
                }}
              >
                <h3
                  className="text-xs font-semibold tracking-normal"
                  style={{ color: palette.mutedHex }}
                >
                  Margin definitions
                </h3>
                {activeDoc.jargonTerms.length === 0 ? (
                  <p className="m-0 text-xs leading-relaxed" style={{ color: palette.mutedHex }}>
                    No margin definitions available for this document.
                  </p>
                ) : (
                  activeDoc.jargonTerms.map((g) => (
                    <div key={g.term} className="space-y-1 border-t pt-2.5 text-xs leading-relaxed first:border-t-0 first:pt-0" style={{ borderColor: palette.borderHex }}>
                      <a
                        href={g.sourceUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center font-semibold underline underline-offset-2"
                        style={{
                          minHeight: "var(--rf-target-min)",
                          color: palette.accentHex,
                        }}
                      >
                        {g.term}
                      </a>
                      <p className="m-0" style={{ color: palette.mutedHex }}>
                        {g.definition}
                      </p>
                    </div>
                  ))
                )}
              </aside>
            )}
          </div>
        </section>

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
            <div className="grid grid-cols-2 gap-2 pt-1 sm:grid-cols-3">
              {galleryGrid.map((tile) => {
                const isSelected = activeTileId === tile.id;
                const swatchSize = Math.max(11, Math.min(18, Math.round(tile.phenotype.fontSizePx * 0.78)));
                const swatchPal = resolveClampedPalette(tile.phenotype.polarity, tile.phenotype.contrastBoost);
                return (
                  <button
                    key={tile.id}
                    type="button"
                    onClick={() => selectGalleryTile(tile)}
                    className={`rounded-lg border px-2.5 py-2 text-left transition ${
                      isSelected
                        ? "border-[#1d4ed8] bg-white ring-1 ring-[#1d4ed8]/25"
                        : tile.isTopPick
                        ? "border-[#15803d]/50 bg-[#15803d]/5 hover:border-[#1d4ed8]"
                        : "border-[#e3dfd6] bg-[#f9f7f2] hover:border-[#1d4ed8] hover:bg-white"
                    }`}
                  >
                    <div className="flex items-baseline justify-between gap-1">
                      <span
                        className="rf-serif rounded px-1.5 py-0.5 font-semibold leading-none"
                        style={{
                          fontSize: `${swatchSize}px`,
                          letterSpacing: `${tile.phenotype.letterSpacingEm}em`,
                          color: swatchPal.textHex,
                          backgroundColor: swatchPal.bgHex,
                        }}
                      >
                        Aa
                      </span>
                      {tile.isTopPick && (
                        <span className="text-[10px] font-semibold text-[#15803d]">Top pick</span>
                      )}
                    </div>
                    <div className="mt-1 text-xs font-medium text-[#181a1f]">{tile.label}</div>
                    <div className="text-[11px] text-[#4b5262] rf-tabular">
                      {tile.phenotype.fontSizePx}px · {tile.bodyLc} Lc
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-4 rounded-xl border border-[#dfdbd2] bg-white p-5">
            <div>
              <h3 className="text-sm font-semibold text-[#181a1f]">Reading controls</h3>
              <p className="text-xs text-[#4b5262]">
                Adjust strain presets, theme polarity, clause structure, and margin definitions locally
              </p>
            </div>

            <div className="space-y-2">
              <div className="text-xs font-medium text-[#4b5262]">Reading strain presets</div>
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
            </div>

            <div className="space-y-2 border-t border-[#eee9df] pt-3">
              <div className="text-xs font-medium text-[#4b5262]">Theme polarity</div>
              <div className="flex flex-wrap gap-2" role="group" aria-label="Theme polarity">
                {(
                  [
                    { id: "light", label: "Light" },
                    { id: "sepia", label: "Sepia" },
                    { id: "high-contrast", label: "High contrast" },
                  ] as const
                ).map((option) => (
                  <button
                    key={option.id}
                    type="button"
                    aria-pressed={galleryState.polarity === option.id}
                    onClick={() => selectPolarity(option.id)}
                    className={`rounded-lg border px-3 py-2 text-xs font-medium transition ${
                      galleryState.polarity === option.id
                        ? "border-[#1d4ed8] bg-[#1d4ed8] text-white"
                        : "border-[#cfc9bc] bg-[#f9f7f2] text-[#181a1f] hover:border-[#1d4ed8]"
                    }`}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 border-t border-[#eee9df] pt-3">
              <button
                type="button"
                aria-pressed={glossesVisible}
                onClick={toggleGlosses}
                className={`rounded-lg border px-3 py-2 text-xs font-medium transition ${
                  glossesVisible
                    ? "border-[#1d4ed8] bg-[#1d4ed8]/10 text-[#1d4ed8]"
                    : "border-[#cfc9bc] bg-white text-[#181a1f] hover:border-[#1d4ed8]"
                }`}
              >
                {glossesVisible ? "Margin definitions: On" : "Margin definitions: Off"}
              </button>
              <button
                type="button"
                onClick={toggleClauseSplit}
                className="rounded-lg border border-[#cfc9bc] bg-white px-3 py-2 text-xs font-medium text-[#181a1f] hover:border-[#1d4ed8]"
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
          </div>
        </section>

        {/* Collapsible Technical Proof Drawer (Benchmarks, Peer/Tamper Diagnostics & Spec Details Tucked Here) */}
        <details className="rounded-xl border border-[#dfdbd2] bg-white p-5">
          <summary className="cursor-pointer text-sm font-semibold text-[#181a1f]">
            Technical proof (MVP Profile 0.3, privacy boundary &amp; research citations)
          </summary>
          <div className="mt-4 space-y-4 text-xs text-[#4b5262]">
            {/* Measured Readability & Privacy Benchmark Strip */}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-xl border border-[#dfdbd2] bg-[#f9f7f2] p-4">
                <div className="text-xs text-[#4b5262]">Contrast gain</div>
                <div className="mt-1 text-lg font-semibold text-[#181a1f] rf-tabular">
                  {rawBodyLc} → {palette.bodyLc}
                </div>
              </div>
              <div className="rounded-xl border border-[#dfdbd2] bg-[#f9f7f2] p-4">
                <div className="text-xs text-[#4b5262]">Min tap height</div>
                <div className="mt-1 text-lg font-semibold text-[#181a1f] rf-tabular">
                  18px → {adaptedTargetPx}px
                </div>
              </div>
              <div className="rounded-xl border border-[#dfdbd2] bg-[#f9f7f2] p-4">
                <div className="text-xs text-[#4b5262]">Words per block</div>
                <div className="mt-1 text-lg font-semibold text-[#181a1f] rf-tabular">
                  {avgRawSentenceWords} → {avgAdaptedClauseWords}
                </div>
              </div>
              <div className="rounded-xl border border-[#dfdbd2] bg-[#f9f7f2] p-4">
                <div className="text-xs text-[#4b5262]">Sent to peers</div>
                <div className="mt-1 text-lg font-semibold text-[#15803d] rf-tabular">
                  {boundaryAudit.biometricBytesLeaked} bytes
                </div>
              </div>
            </div>

            {/* Interactive Verification Diagnostics */}
            <div className="space-y-3 rounded-lg border border-[#e5e0d5] bg-[#f9f7f2] p-3">
              <div className="flex flex-wrap items-center gap-2">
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
              </div>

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
                      className="flex items-center justify-between rounded-lg border border-[#e5e0d5] bg-white px-3 py-2"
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
            <div className="grid gap-4 md:grid-cols-2">
              <div className="rounded-lg border border-[#e5e0d5] bg-[#f9f7f2] p-3">
                <div className="font-semibold text-[#181a1f]">
                  Local sly_data (never leaves tab — {boundaryAudit.rawSlyDataBytes} B)
                </div>
                <pre className="mt-2 overflow-x-auto text-[11px] text-[#181a1f]">
                  {JSON.stringify({ ...slyData, frictionScore }, null, 2)}
                </pre>
              </div>
              <div className="rounded-lg border border-[#e5e0d5] bg-[#f9f7f2] p-3">
                <div className="font-semibold text-[#181a1f]">
                  Outbound peer goal ({boundaryAudit.outboundBytes} B · {boundaryAudit.biometricBytesLeaked} B leaked · key-level deny-by-default audit)
                </div>
                <pre className="mt-2 overflow-x-auto text-[11px] text-[#181a1f]">
                  {JSON.stringify(anonymizedGoal, null, 2)}
                </pre>
              </div>
            </div>

            <div className="rounded-lg border border-[#e5e0d5] bg-[#f9f7f2] p-3 rf-tabular">
              <div className="font-semibold text-[#181a1f]">SHA-256 Verbatim Text Lock &amp; Fitts Metrics</div>
              <p className="mt-1">
                Active document digest:{" "}
                <code className="break-all text-[#181a1f]" style={{ overflowWrap: "anywhere" }}>
                  {primaryHash}
                </code>
              </p>
              <p className="mt-1">
                APCA Lc (body / muted): {palette.bodyLc} / {palette.mutedLc} · Fitts ID (240px distance): {rawFittsId} bits → {adaptedFittsId} bits
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={runConsentSelfTest}
                  className="rounded border border-[#cfc9bc] bg-white px-2.5 py-1 text-xs font-medium text-[#181a1f]"
                >
                  Run fail-closed #284 consent check
                </button>
                {consentSelfTest && <span className="text-[#15803d]">{consentSelfTest}</span>}
              </div>
            </div>

            <div className="space-y-1">
              <div className="font-semibold text-[#181a1f]">Research provenance</div>
              <p>
                1. Arapakis &amp; Leiva (ACM SIGIR 2016/2020) — pointer-kinematics friction field, paired with WCAG 3.0 APCA luminance contrast and Fitts&apos;s Law target sizing.
              </p>
              <p>
                2. Koyama, Sato &amp; Goto (ACM SIGGRAPH 2020/2017) — Sequential Gallery preferential Bayesian optimization (8D layout phenotype projected onto 1D Comfort Dial + 3×3 strip).
              </p>
              <p>
                3. Open Agentic Web MVP Profile 0.3 — 3 independent Cloudflare Pages origins: <code>reflow-host</code>, <code>{ERGONOMICS_ORIGIN}</code>, and <code>{LEXICON_ORIGIN}</code>.
              </p>
            </div>
          </div>
        </details>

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
