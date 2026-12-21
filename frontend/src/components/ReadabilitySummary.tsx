import React, { useMemo, useSyncExternalStore } from "react";
import { solveMinTargetPx } from "@lib/engines/apca";
import { auditSlyDataBoundary, sanitizeKinematicsForPeer } from "@lib/engines/kinematics";
import type { SlyDataStore } from "../slyDataStore";

export interface ReadabilitySummaryProps {
  rawBodyLc: number;
  adaptedBodyLc: number;
  avgRawSentenceWords: number;
  avgAdaptedClauseWords: number;
  manualMinTarget: number | null;
  slyDataStore: SlyDataStore;
}

export const ReadabilitySummary = React.memo(function ReadabilitySummary({
  rawBodyLc,
  adaptedBodyLc,
  avgRawSentenceWords,
  avgAdaptedClauseWords,
  manualMinTarget,
  slyDataStore,
}: ReadabilitySummaryProps) {
  const slyData = useSyncExternalStore(slyDataStore.subscribe, slyDataStore.getSnapshot);
  const adaptedTargetPx = manualMinTarget ?? solveMinTargetPx(slyData.jitterPx, slyData.zoomScale);
  const biometricBytesLeaked = useMemo(() => {
    const anonymizedGoal = sanitizeKinematicsForPeer(slyData);
    return auditSlyDataBoundary(slyData, anonymizedGoal).biometricBytesLeaked;
  }, [slyData]);

  return (
    <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      <div className="rounded-xl border border-[#dfdbd2] bg-white p-4">
        <div className="text-xs text-[#4b5262]">Contrast gain</div>
        <div className="mt-1 text-lg font-semibold text-[#181a1f] rf-tabular">
          {rawBodyLc} → {adaptedBodyLc}
        </div>
      </div>
      <div className="rounded-xl border border-[#dfdbd2] bg-white p-4">
        <div className="text-xs text-[#4b5262]">Min tap height</div>
        <div className="mt-1 text-lg font-semibold text-[#181a1f] rf-tabular">
          18px → {adaptedTargetPx}px
        </div>
      </div>
      <div className="rounded-xl border border-[#dfdbd2] bg-white p-4">
        <div className="text-xs text-[#4b5262]">Words per block</div>
        <div className="mt-1 text-lg font-semibold text-[#181a1f] rf-tabular">
          {avgRawSentenceWords} → {avgAdaptedClauseWords}
        </div>
      </div>
      <div className="rounded-xl border border-[#dfdbd2] bg-white p-4">
        <div className="text-xs text-[#4b5262]">Sent to peers</div>
        <div className="mt-1 text-lg font-semibold text-[#15803d] rf-tabular">
          {biometricBytesLeaked} bytes
        </div>
      </div>
    </section>
  );
});
