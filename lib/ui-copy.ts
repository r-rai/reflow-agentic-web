// Centralized plain-language UI copy and label registry for Reflow.
// Maps internal protocol identifiers, provider presets, peer origins, peer statuses,
// and consent payloads to clear, respectful plain-language copy while preserving
// exact technical identifiers for optional disclosure and conformance checks.
import type { PeerLoadResult, ProviderPreset } from "./contracts";

export type SourceStatusMode = "snapshot" | "live";

export const SOURCE_STATUS_LABELS: Record<SourceStatusMode, string> = {
  snapshot: "Saved snapshot",
  live: "Live",
};

export const PROVIDER_LABELS: Record<ProviderPreset["id"], string> = {
  otari: "Mozilla Otari",
  openrouter: "OpenRouter",
  openai: "OpenAI",
  minimax: "MiniMax",
  gemini: "Gemini",
};

export function getProviderLabel(providerId: ProviderPreset["id"]): string {
  return PROVIDER_LABELS[providerId];
}

export const SITE_ACTION_LABELS: Record<string, string> = {
  website_inspect_dom_metrics: "Check reading metrics",
  website_set_typography_tokens: "Adjust reading comfort",
  website_restructure_block: "Toggle clause layout",
  website_expand_hit_targets: "Enlarge tap targets",
  website_mount_margin_gloss: "Show or hide definitions",
  website_rollback_revision: "Undo layout change",
  website_export_verified_brief: "Export verified brief",
  peer_reflow_ergonomics: "Layout and contrast helper",
  peer_reflow_lexicon: "Glossary helper",
};

export function getSiteActionLabel(actionName: string): string {
  const mapped = SITE_ACTION_LABELS[actionName];
  if (mapped) return mapped;
  const cleaned = actionName
    .replace(/^(website|peer)_/, "")
    .replace(/_/g, " ")
    .trim();
  if (!cleaned) return "Reading action";
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}

export const ASSISTANT_COPY = {
  personaId: "surface_director",
  personaName: "Reading assistant",
  drawerHeading: "AI reading assistant & model settings",
  readyStatus: "Ready · Exporting a verified brief always asks you first",
  runningStatus: "Reading assistant is working...",
  inputPlaceholder: "Ask the reading assistant to check readability or adjust the layout...",
  fallbackStatus: "Saved snapshot (no live key or provider unreachable)",
  offlineFallbackReply:
    "No API key is saved yet. The interactive reading surface still works offline in Saved snapshot mode; enter a key in AI reading assistant settings to run a live model turn.",
  keySavedLocally: (providerId: ProviderPreset["id"]) =>
    `Saved locally for ${getProviderLabel(providerId)}. Never sent to external helpers.`,
  completedStatus: (latencyMs: number) =>
    `Completed in ${latencyMs}ms · No private data shared`,
} as const;

export const PEER_SERVICE_LABELS = {
  ergonomics: "Layout and contrast helper",
  lexicon: "Glossary helper",
  fallback: "External reading helper",
} as const;

export interface KnownPeerOrigins {
  ergonomicsOrigin?: string;
  lexiconOrigin?: string;
}

export function getPeerDisplayName(
  originOrUrl: string,
  networkName?: string,
  knownOrigins?: KnownPeerOrigins
): string {
  if (knownOrigins?.ergonomicsOrigin && originOrUrl === knownOrigins.ergonomicsOrigin) {
    return PEER_SERVICE_LABELS.ergonomics;
  }
  if (knownOrigins?.lexiconOrigin && originOrUrl === knownOrigins.lexiconOrigin) {
    return PEER_SERVICE_LABELS.lexicon;
  }
  const combined = `${originOrUrl} ${networkName ?? ""}`.toLowerCase();
  if (combined.includes("ergonomics")) return PEER_SERVICE_LABELS.ergonomics;
  if (combined.includes("lexicon")) return PEER_SERVICE_LABELS.lexicon;
  return PEER_SERVICE_LABELS.fallback;
}

export function formatPeerStatus(
  status: PeerLoadResult["status"],
  biometricBytesLeaked: number
): string {
  const privacySuffix =
    biometricBytesLeaked === 0
      ? "no private data shared"
      : `${biometricBytesLeaked} bytes flagged by privacy check`;

  switch (status) {
    case "loaded":
      return `Connected, ${privacySuffix}`;
    case "declined":
      return `Not connected (declined), ${privacySuffix}`;
    case "blocked":
      return `Blocked by policy, ${privacySuffix}`;
    case "timeout":
      return `Timed out, ${privacySuffix}`;
    case "error":
      return `Unavailable, ${privacySuffix}`;
  }
}

export const TOOL_OUTCOME_LABELS: Record<
  "succeeded" | "declined" | "error" | "unknown",
  string
> = {
  succeeded: "done",
  declined: "declined",
  error: "failed",
  unknown: "finished",
};

export function formatToolTraceEntry(
  actionName: string,
  outcome: "succeeded" | "declined" | "error" | "unknown"
): string {
  return `${getSiteActionLabel(actionName)}: ${TOOL_OUTCOME_LABELS[outcome]}`;
}

export interface ConsentTechnicalDetails {
  actionName?: string;
  originUrl: string;
  argumentsJson?: string;
}

export interface ConsentPromptRequest {
  title: string;
  destinationLabel: string;
  summary: string;
  technicalDetails?: ConsentTechnicalDetails;
}

export function buildIrreversibleActionConsent(
  actionName: string,
  originUrl: string,
  args: Record<string, unknown>
): ConsentPromptRequest {
  const argumentsJson = JSON.stringify(args, null, 2);

  if (actionName === "website_export_verified_brief") {
    const formatLabel = args.format === "json" ? "JSON" : "Markdown";
    return {
      title: "Export verified reading brief",
      destinationLabel: "This reading tab (local export)",
      summary: `Creates a verified ${formatLabel} reading brief with the document title, source checksum, and current contrast score. Nothing is sent to external servers.`,
      technicalDetails: {
        actionName,
        originUrl,
        argumentsJson,
      },
    };
  }

  return {
    title: `Confirm ${getSiteActionLabel(actionName).toLowerCase()}`,
    destinationLabel: "This reading tab",
    summary:
      "This action requires your approval before running. Open technical details below to inspect the exact parameters.",
    technicalDetails: {
      actionName,
      originUrl,
      argumentsJson,
    },
  };
}

export function buildPeerConnectionConsent(options: {
  peerOrigins: string[];
  actionName?: string;
  outboundPayload: unknown;
  knownOrigins?: KnownPeerOrigins;
}): ConsentPromptRequest {
  const { peerOrigins, actionName, outboundPayload, knownOrigins } = options;
  const displayNames = peerOrigins.map((origin) =>
    getPeerDisplayName(origin, actionName, knownOrigins)
  );
  const uniqueNames = Array.from(new Set(displayNames));
  const isSingle = uniqueNames.length === 1;

  const title = isSingle
    ? `Connect to ${uniqueNames[0]}`
    : "Connect reading helpers";

  const destinationLabel = uniqueNames.join(", ");

  let summary: string;
  if (isSingle && uniqueNames[0] === PEER_SERVICE_LABELS.ergonomics) {
    summary =
      "Requests contrast and spacing recommendations using only general reading preferences. No private reading or pointer data leaves your device.";
  } else if (isSingle && uniqueNames[0] === PEER_SERVICE_LABELS.lexicon) {
    summary =
      "Requests plain-language definitions for document terms. No private reading or pointer data leaves your device.";
  } else {
    summary =
      "Sends only general reading preferences (comfort band and target layout size) to the selected reading helpers. No private reading or pointer data leaves your device.";
  }

  return {
    title,
    destinationLabel,
    summary,
    technicalDetails: {
      actionName,
      originUrl: peerOrigins.join(", "),
      argumentsJson: JSON.stringify(outboundPayload, null, 2),
    },
  };
}
