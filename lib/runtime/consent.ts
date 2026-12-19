// Fail-closed cross-origin consent gate (fixes upstream cognizant-ai-labs/agentic-web #284).
// Only exact literal "allow" grants contact. Any other answer ("no", "deny", "cancel", "", null, undefined)
// resolves to "decline".
import type { ConsentDecision } from "../contracts";

export function resolveConsentDecision(raw: unknown): ConsentDecision {
  if (raw === "allow") return "allow";
  return "decline";
}

export function formatConsentPreview(
  destinationOrigin: string,
  purpose: string,
  outboundSummary: string,
): {
  origin: string;
  purpose: string;
  preview: string;
  confirmLabel: string;
  declineLabel: string;
} {
  return {
    origin: destinationOrigin,
    purpose,
    preview: outboundSummary.slice(0, 140),
    confirmLabel: "Allow",
    declineLabel: "Decline",
  };
}
