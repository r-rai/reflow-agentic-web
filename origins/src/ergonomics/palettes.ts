// Shared APCA palette helper for the Ergonomics peer page and cross-origin action bridge.
// Derives all hex tokens, bodyLc, and mutedLc directly from lib/engines/apca.ts.
import type { PolarityMode } from "../../../lib/contracts";
import { resolveClampedPalette } from "../../../lib/engines/apca";

export interface PeerPaletteResult {
  bgHex: string;
  textHex: string;
  mutedHex: string;
  bodyLc: number;
  mutedLc: number;
}

function buildPeerPalette(polarity: PolarityMode): PeerPaletteResult {
  const { bgHex, textHex, mutedHex, bodyLc, mutedLc } = resolveClampedPalette(polarity);
  return { bgHex, textHex, mutedHex, bodyLc, mutedLc };
}

export const PEER_PALETTES: Record<PolarityMode, PeerPaletteResult> = {
  light: buildPeerPalette("light"),
  sepia: buildPeerPalette("sepia"),
  "high-contrast": buildPeerPalette("high-contrast"),
};

export function getPeerPalette(polarity: unknown): PeerPaletteResult {
  if (typeof polarity === "string" && Object.prototype.hasOwnProperty.call(PEER_PALETTES, polarity)) {
    return PEER_PALETTES[polarity as PolarityMode];
  }
  return PEER_PALETTES.light;
}
