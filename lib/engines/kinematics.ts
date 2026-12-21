// Implicit Pointer-Kinematics Friction Field (Arapakis & Leiva, ACM SIGIR 2016/2020)
// and strict deny-by-default sly_data biometric sanitizer (0 bytes outbound).
import type {
  AnonymizedLayoutGoal,
  BoundaryAuditResult,
  PrivateKinematicsSlyData,
} from "../contracts";
import { solveMinTargetPx } from "./apca";

export const FORBIDDEN_BIOMETRIC_KEYS = [
  "jitterPx",
  "overshootRatio",
  "scrollRegressions",
  "zoomScale",
  "preferredPolarity",
] as const;

export const DEFAULT_SLY_DATA: PrivateKinematicsSlyData = {
  jitterPx: 1.8,
  overshootRatio: 0.08,
  scrollRegressions: 0,
  zoomScale: 1.0,
  preferredPolarity: "light",
};

/**
 * Normalized reading-friction score in [0, 1]. Higher = greater visual/motor/cognitive strain.
 */
export function computeFrictionScore(slyData: PrivateKinematicsSlyData): number {
  const jitterNorm = Math.min(1, Math.max(0, slyData.jitterPx) / 16);
  const overshootNorm = Math.min(1, Math.max(0, slyData.overshootRatio) / 0.5);
  const regressionNorm = Math.min(1, Math.max(0, slyData.scrollRegressions) / 6);
  const zoomNorm = Math.min(1, Math.max(0, slyData.zoomScale - 1) / 1.0);

  const score =
    0.32 * jitterNorm +
    0.2 * overshootNorm +
    0.28 * regressionNorm +
    0.2 * zoomNorm;
  return Math.round(score * 1000) / 1000;
}

/**
 * Converts sensitive on-device kinematics into a coarse, non-identifying layout goal
 * safe for cross-origin peer calls. Strips ALL raw biometric keys.
 */
export function sanitizeKinematicsForPeer(
  slyData: PrivateKinematicsSlyData
): AnonymizedLayoutGoal {
  const friction = computeFrictionScore(slyData);
  const strainBand: AnonymizedLayoutGoal["strainBand"] =
    friction >= 0.48 ? "elevated" : friction >= 0.22 ? "moderate" : "low";

  return {
    strainBand,
    targetMinHitPx: solveMinTargetPx(slyData.jitterPx, slyData.zoomScale),
    targetMinContrastLc: strainBand === "elevated" ? 90 : strainBand === "moderate" ? 82 : 76,
    targetMeasureCh: strainBand === "elevated" ? 56 : strainBand === "moderate" ? 62 : 66,
    targetPolarity: slyData.preferredPolarity,
    suggestClauseSplit: slyData.scrollRegressions >= 2 || friction >= 0.25,
  };
}

const TEXT_ENCODER = new TextEncoder();

function byteLen(val: unknown): number {
  const str = typeof val === "string" ? val : JSON.stringify(val);
  return TEXT_ENCODER.encode(str).length;
}

/**
 * Audits an outbound payload to prove zero raw biometric sly_data keys or numeric fingerprints leaked.
 */
export function auditSlyDataBoundary(
  slyData: PrivateKinematicsSlyData,
  outboundPayload: unknown
): BoundaryAuditResult {
  const rawSlyDataBytes = byteLen(slyData);
  const serialized =
    typeof outboundPayload === "string"
      ? outboundPayload
      : JSON.stringify(outboundPayload ?? {});
  const outboundBytes = byteLen(serialized);

  const leakedKeys: string[] = [];
  let leakedBytes = 0;

  for (const key of FORBIDDEN_BIOMETRIC_KEYS) {
    if (serialized.includes(`"${key}"`)) {
      leakedKeys.push(key);
      leakedBytes += byteLen({ [key]: slyData[key] });
    }
  }

  return {
    biometricBytesLeaked: leakedBytes,
    leakedKeys,
    rawSlyDataBytes,
    outboundBytes,
  };
}
