import React from "react";

interface SplitCurtainSliderProps {
  value: number;
  min?: number;
  max?: number;
  step?: number;
  pageStep?: number;
  onChange: (nextValue: number) => void;
  onPointerStart: (e: React.PointerEvent<HTMLButtonElement>) => void;
}

export default function SplitCurtainSlider({
  value,
  min = 8,
  max = 92,
  step = 4,
  pageStep = 10,
  onChange,
  onPointerStart,
}: SplitCurtainSliderProps) {
  const clamp = (next: number) => Math.max(min, Math.min(max, next));

  const handleKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    switch (e.key) {
      case "ArrowLeft":
      case "ArrowDown":
        e.preventDefault();
        onChange(clamp(value - step));
        break;
      case "ArrowRight":
      case "ArrowUp":
        e.preventDefault();
        onChange(clamp(value + step));
        break;
      case "PageDown":
        e.preventDefault();
        onChange(clamp(value - pageStep));
        break;
      case "PageUp":
        e.preventDefault();
        onChange(clamp(value + pageStep));
        break;
      case "Home":
        e.preventDefault();
        onChange(min);
        break;
      case "End":
        e.preventDefault();
        onChange(max);
        break;
      default:
        break;
    }
  };

  return (
    <button
      type="button"
      role="slider"
      aria-label="Drag to compare original and adapted text"
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={value}
      aria-valuetext={`${value}% original text`}
      onPointerDown={onPointerStart}
      onKeyDown={handleKeyDown}
      className="group absolute bottom-0 top-0 z-10 w-6 -translate-x-1/2 cursor-ew-resize focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--rf-focus-ring)]"
      style={{ left: `${value}%` }}
    >
      <span className="absolute bottom-0 left-1/2 top-0 w-0.5 -translate-x-1/2 bg-[#1d4ed8]" />
      <span className="absolute left-1/2 top-1/2 flex h-9 w-7 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-md border border-[#1d4ed8] bg-white text-xs font-semibold text-[#1d4ed8] shadow-sm group-focus-visible:ring-2 group-focus-visible:ring-[var(--rf-focus-ring)] group-focus-visible:ring-offset-2">
        ⋮
      </span>
    </button>
  );
}
