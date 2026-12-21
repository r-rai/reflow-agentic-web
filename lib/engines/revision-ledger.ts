// Pure snapshot-cloning and reversible revision-ledger helpers for Reflow.
import type {
  GalleryState,
  LayoutPhenotype,
  MutationRevision,
  PrivateKinematicsSlyData,
} from "../contracts";

export interface RevisionLedgerState {
  revisions: MutationRevision[];
  currentStep: number;
}

export interface RevisionSnapshotInput {
  action: string;
  summary: string;
  phenotype: LayoutPhenotype;
  clauseSplitEnabled: boolean;
  glossesVisible: boolean;
  dialValue: number;
  manualMinTarget: number | null;
  galleryState: GalleryState;
  slyData: PrivateKinematicsSlyData;
  activeTileId: string | null;
  activePresetId: string | null;
  verbatimHash: string;
  timestamp?: string;
}

export interface RollbackSnapshot {
  stepIdx: number;
  dialValue: number;
  manualMinTarget: number | null;
  phenotype: LayoutPhenotype;
  pinnedPhenotype: LayoutPhenotype | null;
  clauseSplitEnabled: boolean;
  glossesVisible: boolean;
  galleryState: GalleryState;
  slyData: PrivateKinematicsSlyData;
  activeTileId: string | null;
  activePresetId: string | null;
}

const MAX_REVISIONS = 20;

export function cloneGalleryState(state: GalleryState): GalleryState {
  return {
    polarity: state.polarity,
    lengthScale: state.lengthScale,
    observations: state.observations.map((obs) => ({
      winner: [...obs.winner],
      losers: obs.losers.map((loser) => [...loser]),
    })),
  };
}

export function cloneSlyData(slyData: PrivateKinematicsSlyData): PrivateKinematicsSlyData {
  return {
    jitterPx: slyData.jitterPx,
    overshootRatio: slyData.overshootRatio,
    scrollRegressions: slyData.scrollRegressions,
    zoomScale: slyData.zoomScale,
    preferredPolarity: slyData.preferredPolarity,
  };
}

export function clonePhenotype(phenotype: LayoutPhenotype): LayoutPhenotype {
  return { ...phenotype };
}

export function createInitialLedger(input: {
  dialValue: number;
  manualMinTarget: number | null;
  phenotype: LayoutPhenotype;
  clauseSplitEnabled: boolean;
  glossesVisible: boolean;
  galleryState: GalleryState;
  slyData: PrivateKinematicsSlyData;
  verbatimHash: string;
}): RevisionLedgerState {
  return {
    currentStep: 0,
    revisions: [
      {
        step: 0,
        timestamp: "Initial",
        action: "init",
        summary: "Loaded baseline broadsheet layout",
        dialValue: input.dialValue,
        manualMinTarget: input.manualMinTarget,
        phenotype: clonePhenotype(input.phenotype),
        clauseSplitEnabled: input.clauseSplitEnabled,
        glossesVisible: input.glossesVisible,
        galleryState: cloneGalleryState(input.galleryState),
        slyData: cloneSlyData(input.slyData),
        activeTileId: null,
        activePresetId: null,
        verbatimHash: input.verbatimHash,
      },
    ],
  };
}

export function appendRevision(
  ledger: RevisionLedgerState,
  input: RevisionSnapshotInput
): RevisionLedgerState {
  const base = ledger.revisions.slice(0, ledger.currentStep + 1);
  const entry: MutationRevision = {
    step: base.length,
    timestamp:
      input.timestamp ??
      new Date().toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      }),
    action: input.action,
    summary: input.summary,
    dialValue: input.dialValue,
    manualMinTarget: input.manualMinTarget,
    phenotype: clonePhenotype(input.phenotype),
    clauseSplitEnabled: input.clauseSplitEnabled,
    glossesVisible: input.glossesVisible,
    galleryState: cloneGalleryState(input.galleryState),
    slyData: cloneSlyData(input.slyData),
    activeTileId: input.activeTileId,
    activePresetId: input.activePresetId,
    verbatimHash: input.verbatimHash,
  };
  const updated = [...base.slice(-(MAX_REVISIONS - 1)), entry];
  return {
    revisions: updated,
    currentStep: updated.length - 1,
  };
}

export function resolveRollbackSnapshot(
  revisions: MutationRevision[],
  stepIdx: number
): RollbackSnapshot | null {
  const target = revisions[stepIdx];
  if (!target) return null;
  const restoredPhenotype = clonePhenotype(target.phenotype);
  return {
    stepIdx,
    dialValue: target.dialValue,
    manualMinTarget: target.manualMinTarget,
    phenotype: restoredPhenotype,
    pinnedPhenotype: target.activeTileId !== null ? clonePhenotype(target.phenotype) : null,
    clauseSplitEnabled: target.clauseSplitEnabled,
    glossesVisible: target.glossesVisible,
    galleryState: cloneGalleryState(target.galleryState),
    slyData: cloneSlyData(target.slyData),
    activeTileId: target.activeTileId,
    activePresetId: target.activePresetId,
  };
}

export function shouldCommitDialRevision(
  activeRevision: MutationRevision | undefined,
  nextDial: number
): boolean {
  if (!activeRevision) return true;
  return activeRevision.dialValue !== nextDial;
}
