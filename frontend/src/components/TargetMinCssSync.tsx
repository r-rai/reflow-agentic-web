import React, { useEffect, useSyncExternalStore } from "react";
import { solveMinTargetPx } from "@lib/engines/apca";
import type { SlyDataStore } from "../slyDataStore";

interface TargetMinCssSyncProps {
  slyDataStore: SlyDataStore;
  manualMinTarget: number | null;
}

/**
 * Dedicated effect subscriber for `--rf-target-min` so 40 Hz pointer reversals
 * never re-write the other 10 typography and palette root CSS custom properties.
 */
export const TargetMinCssSync = React.memo(function TargetMinCssSync({
  slyDataStore,
  manualMinTarget,
}: TargetMinCssSyncProps) {
  const slyData = useSyncExternalStore(slyDataStore.subscribe, slyDataStore.getSnapshot);

  useEffect(() => {
    const minTarget = manualMinTarget ?? solveMinTargetPx(slyData.jitterPx, slyData.zoomScale);
    document.documentElement.style.setProperty("--rf-target-min", `${minTarget}px`);
  }, [slyData.jitterPx, slyData.zoomScale, manualMinTarget]);

  return null;
});
