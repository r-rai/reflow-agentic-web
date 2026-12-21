import React from "react";
import type { GalleryCandidate } from "@lib/contracts";

export interface GalleryGridProps {
  galleryGrid: GalleryCandidate[];
  activeTileId: string | null;
  onSelectTile: (tile: GalleryCandidate) => void;
}

export const GalleryGrid = React.memo(function GalleryGrid({
  galleryGrid,
  activeTileId,
  onSelectTile,
}: GalleryGridProps) {
  return (
    <div className="grid grid-cols-2 gap-2 pt-1 sm:grid-cols-3">
      {galleryGrid.map((tile) => {
        const isSelected = activeTileId === tile.id;
        const swatchSize = Math.max(11, Math.min(18, Math.round(tile.phenotype.fontSizePx * 0.78)));
        return (
          <button
            key={tile.id}
            type="button"
            onClick={() => onSelectTile(tile)}
            className={`rounded-lg border px-2.5 py-2 text-left transition ${
              isSelected
                ? "border-[#1d4ed8] bg-white ring-1 ring-[#1d4ed8]/25"
                : tile.isTopPick
                ? "border-[#15803d]/50 bg-[#15803d]/5 hover:border-[#1d4ed8]"
                : "border-[#e3dfd6] bg-[#f9f7f2] hover:border-[#1d4ed8] hover:bg-white"
            }`}
          >
            <div className="flex items-baseline justify-between gap-1">
              <span
                className="rf-serif font-semibold leading-none"
                style={{
                  fontSize: `${swatchSize}px`,
                  letterSpacing: `${tile.phenotype.letterSpacingEm}em`,
                  color: tile.textHex ?? "#181a1f",
                }}
              >
                Aa
              </span>
              {tile.isTopPick && (
                <span className="text-[10px] font-semibold text-[#15803d]">Top pick</span>
              )}
            </div>
            <div className="mt-1 text-xs font-medium text-[#181a1f]">{tile.label}</div>
            <div className="text-[11px] text-[#4b5262] rf-tabular">
              {tile.phenotype.fontSizePx}px · {tile.bodyLc} Lc
            </div>
          </button>
        );
      })}
    </div>
  );
});
