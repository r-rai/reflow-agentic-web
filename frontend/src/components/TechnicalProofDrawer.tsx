import React, { useMemo, useState, useSyncExternalStore } from "react";
import { calcFittsID, solveMinTargetPx } from "@lib/engines/apca";
import {
  auditSlyDataBoundary,
  computeFrictionScore,
  sanitizeKinematicsForPeer,
} from "@lib/engines/kinematics";
import { resolveConsentDecision } from "@lib/runtime/consent";
import type { SlyDataStore } from "../slyDataStore";

export interface TechnicalProofDrawerProps {
  slyDataStore: SlyDataStore;
  manualMinTarget: number | null;
  primaryHash: string;
  bodyLc: number;
  mutedLc: number;
  rawFittsId: number;
  ergonomicsOrigin: string;
  lexiconOrigin: string;
}

function TechnicalProofBody({
  slyDataStore,
  manualMinTarget,
  primaryHash,
  bodyLc,
  mutedLc,
  rawFittsId,
  ergonomicsOrigin,
  lexiconOrigin,
}: TechnicalProofDrawerProps) {
  const slyData = useSyncExternalStore(slyDataStore.subscribe, slyDataStore.getSnapshot);
  const [consentSelfTest, setConsentSelfTest] = useState<string | null>(null);

  const frictionScore = computeFrictionScore(slyData);
  const anonymizedGoal = useMemo(() => sanitizeKinematicsForPeer(slyData), [slyData]);
  const boundaryAudit = useMemo(
    () => auditSlyDataBoundary(slyData, anonymizedGoal),
    [slyData, anonymizedGoal]
  );
  const adaptedTargetPx = manualMinTarget ?? solveMinTargetPx(slyData.jitterPx, slyData.zoomScale);
  const adaptedFittsId = calcFittsID(240, adaptedTargetPx);

  const slyDataJson = useMemo(
    () => JSON.stringify({ ...slyData, frictionScore }, null, 2),
    [slyData, frictionScore]
  );
  const anonymizedGoalJson = useMemo(
    () => JSON.stringify(anonymizedGoal, null, 2),
    [anonymizedGoal]
  );

  const runConsentSelfTest = () => {
    const samples: unknown[] = ["no", "cancel", "deny", "", null, undefined, "allow"];
    const results = samples.map((v) => `${JSON.stringify(v)}→${resolveConsentDecision(v)}`);
    setConsentSelfTest(results.join(" · "));
  };

  return (
    <div className="mt-4 space-y-4 text-xs text-[#4b5262]">
      <div className="grid gap-4 md:grid-cols-2">
        <div className="rounded-lg border border-[#e5e0d5] bg-[#f9f7f2] p-3">
          <div className="font-semibold text-[#181a1f]">
            Local sly_data (never leaves tab — {boundaryAudit.rawSlyDataBytes} B)
          </div>
          <pre className="mt-2 overflow-x-auto text-[11px] text-[#181a1f]">{slyDataJson}</pre>
        </div>
        <div className="rounded-lg border border-[#e5e0d5] bg-[#f9f7f2] p-3">
          <div className="font-semibold text-[#181a1f]">
            Outbound peer goal ({boundaryAudit.outboundBytes} B ·{" "}
            {boundaryAudit.biometricBytesLeaked} B leaked · key-level deny-by-default audit)
          </div>
          <pre className="mt-2 overflow-x-auto text-[11px] text-[#181a1f]">
            {anonymizedGoalJson}
          </pre>
        </div>
      </div>

      <div className="rounded-lg border border-[#e5e0d5] bg-[#f9f7f2] p-3 rf-tabular">
        <div className="font-semibold text-[#181a1f]">
          SHA-256 Verbatim Text Lock &amp; Fitts Metrics
        </div>
        <p className="mt-1">
          Active document digest:{" "}
          <code className="break-all text-[#181a1f]" style={{ overflowWrap: "anywhere" }}>
            {primaryHash}
          </code>
        </p>
        <p className="mt-1">
          APCA Lc (body / muted): {bodyLc} / {mutedLc} · Fitts ID (240px distance): {rawFittsId}{" "}
          bits → {adaptedFittsId} bits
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
          1. Arapakis &amp; Leiva (ACM SIGIR 2016/2020) — pointer-kinematics friction field, paired
          with WCAG 3.0 APCA luminance contrast and Fitts&apos;s Law target sizing.
        </p>
        <p>
          2. Koyama, Sato &amp; Goto (ACM SIGGRAPH 2020/2017) — Sequential Gallery preferential
          Bayesian optimization (8D layout phenotype projected onto 1D Comfort Dial + 3×3 strip).
        </p>
        <p>
          3. Open Agentic Web MVP Profile 0.3 — 3 independent Cloudflare Pages origins:{" "}
          <code>reflow-host</code>, <code>{ergonomicsOrigin}</code>, and{" "}
          <code>{lexiconOrigin}</code>.
        </p>
      </div>
    </div>
  );
}

export const TechnicalProofDrawer = React.memo(function TechnicalProofDrawer(
  props: TechnicalProofDrawerProps
) {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <details
      className="rounded-xl border border-[#dfdbd2] bg-white p-5"
      onToggle={(e) => setIsOpen(e.currentTarget.open)}
    >
      <summary className="cursor-pointer text-sm font-semibold text-[#181a1f]">
        Technical proof (MVP Profile 0.3, privacy boundary &amp; research citations)
      </summary>
      {isOpen && <TechnicalProofBody {...props} />}
    </details>
  );
});
