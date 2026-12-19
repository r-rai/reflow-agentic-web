// Deterministic WCAG 3.0 APCA contrast solver and Fitts's Law hit-target engine.
import type { PaletteTokens, PolarityMode } from "../contracts";

const sRGBtrc = 2.4;
const normBG = 0.56;
const normTXT = 0.57;
const revTXT = 0.62;
const revBG = 0.65;
const blkThrs = 0.022;
const blkClmp = 1.414;
const scaleBoW = 1.14;
const scaleWoB = 1.14;
const loBoWoffset = 0.027;
const loWoBoffset = 0.027;
const loClip = 0.1;
const deltaYmin = 0.0005;

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace("#", "").trim();
  const full =
    clean.length === 3
      ? clean
          .split("")
          .map((c) => c + c)
          .join("")
      : clean;
  const n = parseInt(full, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  return (
    "#" +
    [clamp(r), clamp(g), clamp(b)]
      .map((v) => v.toString(16).padStart(2, "0"))
      .join("")
  );
}

export function sRGBtoY(hex: string): number {
  const [r, g, b] = hexToRgb(hex);
  const Y =
    0.2126729 * Math.pow(r / 255, sRGBtrc) +
    0.7151522 * Math.pow(g / 255, sRGBtrc) +
    0.072175 * Math.pow(b / 255, sRGBtrc);
  return Y > blkThrs ? Y : Y + Math.pow(blkThrs - Y, blkClmp);
}

/**
 * Signed APCA Lc value (positive = dark text on light bg; negative = light text on dark bg).
 */
export function calcAPCA(textHex: string, bgHex: string): number {
  const txtY = sRGBtoY(textHex);
  const bgY = sRGBtoY(bgHex);
  if (Math.abs(bgY - txtY) < deltaYmin) return 0;

  let outputContrast = 0;
  if (bgY > txtY) {
    const SAPC = (Math.pow(bgY, normBG) - Math.pow(txtY, normTXT)) * scaleBoW;
    outputContrast = SAPC < loClip ? 0 : SAPC - loBoWoffset;
  } else {
    const SAPC = (Math.pow(bgY, revBG) - Math.pow(txtY, revTXT)) * scaleWoB;
    outputContrast = SAPC > -loClip ? 0 : SAPC + loWoBoffset;
  }
  return Math.round(outputContrast * 1000) / 10;
}

function darkenUntilLc(textHex: string, bgHex: string, minLc: number): string {
  let [r, g, b] = hexToRgb(textHex);
  for (let i = 0; i < 20; i++) {
    const candidate = rgbToHex(r, g, b);
    if (Math.abs(calcAPCA(candidate, bgHex)) >= minLc) return candidate;
    r *= 0.85;
    g *= 0.85;
    b *= 0.85;
  }
  return "#0A0A0A";
}

function lightenUntilLc(textHex: string, bgHex: string, minLc: number): string {
  let [r, g, b] = hexToRgb(textHex);
  for (let i = 0; i < 20; i++) {
    const candidate = rgbToHex(r, g, b);
    if (Math.abs(calcAPCA(candidate, bgHex)) >= minLc) return candidate;
    r = r + (255 - r) * 0.25;
    g = g + (255 - g) * 0.25;
    b = b + (255 - b) * 0.25;
  }
  return "#FFFFFF";
}

const BASE_PALETTES: Record<
  PolarityMode,
  {
    bg: string;
    surface: string;
    textLow: string;
    textHigh: string;
    muted: string;
    accent: string;
    border: string;
    dark: boolean;
  }
> = {
  light: {
    bg: "#F9F7F2",
    surface: "#FFFFFF",
    textLow: "#3E434F",
    textHigh: "#0B0D11",
    muted: "#4B5262",
    accent: "#1D4ED8",
    border: "#DFDBD2",
    dark: false,
  },
  sepia: {
    bg: "#F4ECD8",
    surface: "#FAF5E8",
    textLow: "#4A3C2C",
    textHigh: "#140E08",
    muted: "#574938",
    accent: "#1D4ED8",
    border: "#D8CCB0",
    dark: false,
  },
  "high-contrast": {
    bg: "#101216",
    surface: "#171B22",
    textLow: "#D4D9E2",
    textHigh: "#FFFFFF",
    muted: "#C8CDD6",
    accent: "#7AA2F7",
    border: "#343B48",
    dark: true,
  },
};

function lerpHex(hexA: string, hexB: string, t: number): string {
  const c = Math.max(0, Math.min(1, t));
  const a = hexToRgb(hexA);
  const b = hexToRgb(hexB);
  return rgbToHex(
    a[0] + (b[0] - a[0]) * c,
    a[1] + (b[1] - a[1]) * c,
    a[2] + (b[2] - a[2]) * c
  );
}

/**
 * Resolves a polarity palette clamped deterministically so body text |Lc| >= 75
 * and secondary label text |Lc| >= 60, while interpolating smoothly across contrastBoost.
 */
export function resolveClampedPalette(
  polarity: PolarityMode,
  contrastBoost = 0
): PaletteTokens {
  const base = BASE_PALETTES[polarity];
  const boost = Math.max(0, Math.min(1, contrastBoost));
  const targetBody = 75;
  const targetMuted = 62;
  const interpolated = lerpHex(base.textLow, base.textHigh, boost);

  const textHex = base.dark
    ? lightenUntilLc(interpolated, base.bg, targetBody)
    : darkenUntilLc(interpolated, base.bg, targetBody);
  const mutedHex = base.dark
    ? lightenUntilLc(base.muted, base.bg, targetMuted)
    : darkenUntilLc(base.muted, base.bg, targetMuted);

  return {
    polarity,
    bgHex: base.bg,
    surfaceHex: base.surface,
    textHex,
    mutedHex,
    accentHex: base.accent,
    borderHex: base.border,
    bodyLc: Math.abs(calcAPCA(textHex, base.bg)),
    mutedLc: Math.abs(calcAPCA(mutedHex, base.bg)),
  };
}

/**
 * Fitts's Law Index of Difficulty: ID = log2(D / W + 1) in bits.
 */
export function calcFittsID(distancePx: number, widthPx: number): number {
  const d = Math.max(1, distancePx);
  const w = Math.max(1, widthPx);
  return Math.round(Math.log2(d / w + 1) * 100) / 100;
}

/**
 * Minimum recommended interactive target height (px) given on-device jitter & zoom.
 */
export function solveMinTargetPx(jitterPx: number, zoomScale: number): number {
  const base = 36;
  const jitterPad = Math.max(0, jitterPx) * 1.4;
  const zoomPad = Math.max(0, zoomScale - 1) * 10;
  return Math.min(64, Math.max(44, Math.round(base + jitterPad + zoomPad)));
}
