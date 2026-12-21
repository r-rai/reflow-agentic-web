import type { PrivateKinematicsSlyData } from "@lib/contracts";

export interface SlyDataStore {
  getSnapshot: () => PrivateKinematicsSlyData;
  set: (next: PrivateKinematicsSlyData) => void;
  recordPointerReversal: (dist: number) => void;
  subscribe: (listener: () => void) => () => void;
}

/**
 * Lightweight on-device external store for private pointer kinematics (sly_data).
 * Isolates high-frequency (up to ~41.7 Hz) pointer reversals from the root App tree
 * while keeping live snapshots synchronously readable by handlers and subscribed widgets.
 */
export function createSlyDataStore(initial: PrivateKinematicsSlyData): SlyDataStore {
  let current = initial;
  const listeners = new Set<() => void>();

  const emit = () => {
    for (const listener of listeners) {
      listener();
    }
  };

  return {
    getSnapshot: () => current,
    set: (next: PrivateKinematicsSlyData) => {
      if (next === current) return;
      current = next;
      emit();
    },
    recordPointerReversal: (dist: number) => {
      const nextJitter = Math.min(
        20,
        Math.round((current.jitterPx * 0.85 + Math.min(18, dist * 0.25) * 0.15) * 10) / 10
      );
      const nextOvershoot = Math.min(
        0.6,
        Math.round((current.overshootRatio + 0.02) * 100) / 100
      );
      if (nextJitter === current.jitterPx && nextOvershoot === current.overshootRatio) {
        return;
      }
      current = {
        ...current,
        jitterPx: nextJitter,
        overshootRatio: nextOvershoot,
      };
      emit();
    },
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
