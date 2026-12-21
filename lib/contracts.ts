// Frozen shared contracts for Reflow (Open Agentic Web MVP Profile 0.3).
// Changes require a note in docs/HANDOFF.md.

export type PolarityMode = "light" | "sepia" | "high-contrast";

export interface DocumentParagraph {
  id: string;
  text: string;
  citations: string[];
}

export interface JargonGloss {
  term: string;
  definition: string;
  sourceUrl: string;
}

export interface ReflowDocument {
  id: string;
  source: "federal-register" | "wikipedia" | "custom";
  documentNumber: string;
  title: string;
  agencyOrDomain: string;
  publishedDate: string;
  commentCloseDate: string | null;
  sourceUrl: string;
  paragraphs: DocumentParagraph[];
  jargonTerms: JargonGloss[];
}

export interface PrivateKinematicsSlyData {
  jitterPx: number;
  overshootRatio: number;
  scrollRegressions: number;
  zoomScale: number;
  preferredPolarity: PolarityMode;
}

export interface KinematicsPreset {
  id: string;
  label: string;
  description: string;
  slyData: PrivateKinematicsSlyData;
}

export interface TamperTestCase {
  documentId: string;
  paragraphId: string;
  description: string;
  originalText: string;
  tamperedText: string;
}

export interface SeedDataset {
  version: string;
  fetchedAt: string;
  documents: ReflowDocument[];
  kinematicsPresets: KinematicsPreset[];
  tamperTestCase: TamperTestCase;
}

/**
 * Coarse, anonymized layout target safe to transmit to cross-origin peers or LLM prompts.
 * Contains ZERO raw biometric/kinematic fields (no jitterPx, overshootRatio, scrollRegressions, zoomScale).
 */
export interface AnonymizedLayoutGoal {
  strainBand: "low" | "moderate" | "elevated";
  targetMinHitPx: number;
  targetMinContrastLc: number;
  targetMeasureCh: number;
  targetPolarity: PolarityMode;
  suggestClauseSplit: boolean;
}

export interface LayoutPhenotype {
  measureCh: number;
  lineHeight: number;
  fontSizePx: number;
  paragraphGapEm: number;
  letterSpacingEm: number;
  clauseIndentPx: number;
  targetPadPx: number;
  contrastBoost: number; // 0..1
  polarity: PolarityMode;
}

export interface PaletteTokens {
  polarity: PolarityMode;
  bgHex: string;
  surfaceHex: string;
  textHex: string;
  mutedHex: string;
  accentHex: string;
  borderHex: string;
  bodyLc: number;
  mutedLc: number;
}

export interface GalleryCandidate {
  id: string;
  label: string;
  phenotype: LayoutPhenotype;
  normalizedVector: number[];
  predictedPreference: number;
  isTopPick?: boolean;
  bodyLc: number;
  minTargetPx: number;
}

export interface ClauseNode {
  id: string;
  text: string;
  depth: number;
  connector: string | null;
}

export interface VerbatimVerification {
  valid: boolean;
  originalHash: string;
  candidateHash: string;
  tokenCountOriginal: number;
  tokenCountCandidate: number;
  firstMismatch: {
    index: number;
    expected: string | null;
    actual: string | null;
  } | null;
}

export type ConsentDecision = "allow" | "decline";

export interface PreferenceObservation {
  winner: number[]; // normalized [0,1]^8
  losers: number[][];
}

export interface GalleryState {
  observations: PreferenceObservation[];
  polarity: PolarityMode;
  lengthScale: number;
}

export interface MutationRevision {
  step: number;
  timestamp: string;
  action: string;
  summary: string;
  dialValue: number;
  manualMinTarget: number | null;
  phenotype: LayoutPhenotype;
  clauseSplitEnabled: boolean;
  glossesVisible: boolean;
  galleryState: GalleryState;
  slyData: PrivateKinematicsSlyData;
  activeTileId: string | null;
  activePresetId: string | null;
  verbatimHash: string;
}

export interface SiteActionDef {
  name: string;
  description: string;
  effect: "read" | "write" | "irreversible";
  parameters: Record<string, unknown>;
}

export interface ProviderPreset {
  id: "otari" | "openrouter" | "openai" | "minimax" | "gemini";
  label: string;
  baseUrl: string;
  defaultModel: string;
  usesProxy: boolean;
  keyPrefixHint: string;
}

export interface AgentMessage {
  id: string;
  role: "user" | "assistant" | "system";
  content: string;
  toolTrace?: string[];
  timestamp: string;
}

export interface AgentRunResult {
  reply: string;
  toolCalls: Array<{
    name: string;
    args: Record<string, unknown>;
    outcome: "succeeded" | "declined" | "error" | "unknown";
    detail: string;
  }>;
  contactedOrigins: string[];
  biometricBytesLeaked: number;
  latencyMs: number;
  fallbackUsed: boolean;
}

export interface PeerLoadResult {
  origin: string;
  networkName: string;
  status: "loaded" | "declined" | "blocked" | "timeout" | "error";
  consentDecision: ConsentDecision;
  frontMan: string | null;
  toolNames: string[];
  outboundPayload: AnonymizedLayoutGoal | null;
  biometricBytesLeaked: number;
  error: string | null;
  latencyMs: number;
  fallbackUsed: boolean;
}

export interface BoundaryAuditResult {
  biometricBytesLeaked: number;
  leakedKeys: string[];
  rawSlyDataBytes: number;
  outboundBytes: number;
}
