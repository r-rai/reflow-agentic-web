// Cross-origin MVP Profile 0.3 peer manifest loader with:
// - 10,000ms hard AbortController timeout breaker (fixes upstream #252 silent hang)
// - fail-closed consent enforcement (fixes upstream #284)
// - strict allowed_peers policy check
// - zero-byte biometric sly_data boundary audit
import type { ConsentDecision, PeerLoadResult, PrivateKinematicsSlyData } from "../contracts";
import { auditSlyDataBoundary, sanitizeKinematicsForPeer } from "../engines/kinematics";
import { resolveConsentDecision } from "./consent";

export interface PeerLoadOptions {
  peerNetworkUrl: string;
  allowedPeers: string[];
  rawConsentDecision: unknown;
  slyData: PrivateKinematicsSlyData;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

interface ManifestNetworkEntry {
  name: string;
  front_man: string;
  hocon: string;
}

interface AgentManifestShape {
  networks?: ManifestNetworkEntry[];
}

interface NetworkShape {
  tools?: Array<{ name?: string; tools?: unknown[] }>;
}

function parsePeerNetworkUrl(peerNetworkUrl: string): {
  origin: string;
  base: string;
  networkName: string;
} {
  const u = new URL(peerNetworkUrl);
  const parts = u.pathname.split("/").filter(Boolean);
  const networkName = parts.pop() ?? "";
  const basePath = parts.length > 0 ? `/${parts.join("/")}` : "";
  return {
    origin: u.origin,
    base: `${u.origin}${basePath}`,
    networkName,
  };
}

export async function loadPeerNetwork(opts: PeerLoadOptions): Promise<PeerLoadResult> {
  const started = Date.now();
  const timeoutMs = opts.timeoutMs ?? 10000;
  const fetchFn = opts.fetchImpl ?? fetch;

  let parsed: { origin: string; base: string; networkName: string };
  try {
    parsed = parsePeerNetworkUrl(opts.peerNetworkUrl);
  } catch (err) {
    return {
      origin: opts.peerNetworkUrl,
      networkName: "",
      status: "error",
      consentDecision: "decline",
      frontMan: null,
      toolNames: [],
      outboundPayload: null,
      biometricBytesLeaked: 0,
      error: `Invalid peer URL: ${String(err)}`,
      latencyMs: Date.now() - started,
      fallbackUsed: true,
    };
  }

  // 1. Fail-closed consent check (#284 fix)
  const decision: ConsentDecision = resolveConsentDecision(opts.rawConsentDecision);
  if (decision !== "allow") {
    return {
      origin: parsed.origin,
      networkName: parsed.networkName,
      status: "declined",
      consentDecision: "decline",
      frontMan: null,
      toolNames: [],
      outboundPayload: null,
      biometricBytesLeaked: 0,
      error: "The user declined contact with this peer origin.",
      latencyMs: Date.now() - started,
      fallbackUsed: true,
    };
  }

  // 2. Closed peer policy check
  if (!opts.allowedPeers.includes(parsed.origin)) {
    return {
      origin: parsed.origin,
      networkName: parsed.networkName,
      status: "blocked",
      consentDecision: decision,
      frontMan: null,
      toolNames: [],
      outboundPayload: null,
      biometricBytesLeaked: 0,
      error: `Peer origin ${parsed.origin} is not listed in allowed_peers.`,
      latencyMs: Date.now() - started,
      fallbackUsed: true,
    };
  }

  // 3. Strip all biometric sly_data before any outbound request (0 bytes guarantee)
  const outboundPayload = sanitizeKinematicsForPeer(opts.slyData);
  const audit = auditSlyDataBoundary(opts.slyData, outboundPayload);

  // 4. Hard timeout breaker (#252 fix)
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);

  try {
    const manifestUrl = `${parsed.base}/agent-manifest.json`;
    const mRes = await fetchFn(manifestUrl, {
      method: "GET",
      mode: "cors",
      signal: ctrl.signal,
    });
    if (!mRes.ok) {
      throw new Error(`Manifest fetch returned HTTP ${mRes.status}`);
    }
    const manifest = (await mRes.json()) as AgentManifestShape;
    const entry = (manifest.networks ?? []).find((n) => n.name === parsed.networkName);
    if (!entry) {
      throw new Error(`Network "${parsed.networkName}" not found in ${manifestUrl}`);
    }

    const netUrl = new URL(entry.hocon, `${parsed.base}/`).toString();
    const nRes = await fetchFn(netUrl, {
      method: "GET",
      mode: "cors",
      signal: ctrl.signal,
    });
    if (!nRes.ok) {
      throw new Error(`Network definition fetch returned HTTP ${nRes.status}`);
    }
    const net = (await nRes.json()) as NetworkShape;
    const toolNames = (net.tools ?? [])
      .map((t) => t.name)
      .filter((name): name is string => typeof name === "string" && name.length > 0);

    return {
      origin: parsed.origin,
      networkName: parsed.networkName,
      status: "loaded",
      consentDecision: "allow",
      frontMan: entry.front_man,
      toolNames,
      outboundPayload,
      biometricBytesLeaked: audit.biometricBytesLeaked,
      error: null,
      latencyMs: Date.now() - started,
      fallbackUsed: false,
    };
  } catch (err) {
    const isAbort =
      (err instanceof Error && err.name === "AbortError") ||
      String(err).toLowerCase().includes("abort");
    return {
      origin: parsed.origin,
      networkName: parsed.networkName,
      status: isAbort ? "timeout" : "error",
      consentDecision: "allow",
      frontMan: null,
      toolNames: [],
      outboundPayload,
      biometricBytesLeaked: audit.biometricBytesLeaked,
      error: isAbort
        ? `Peer ${parsed.origin} timed out after ${timeoutMs}ms (circuit breaker opened).`
        : String(err),
      latencyMs: Date.now() - started,
      fallbackUsed: true,
    };
  } finally {
    clearTimeout(timer);
  }
}
