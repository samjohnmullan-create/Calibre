import { useRef } from "react";

export const DEFAULT_RIVER_WIDTH = 0.008;

export function RiverSize({
  width,
  disabled,
  onChange,
}: {
  width?: number;
  disabled?: boolean;
  onChange: (width: number, merge: boolean) => void;
}) {
  // Keep one undo step per drag. Keyboard adjustments remain individual edits.
  const dragging = useRef<boolean | null>(null);
  const percent = Math.round((width ?? DEFAULT_RIVER_WIDTH) * 1000) / 10;
  const label = width === undefined ? "Auto" : percent + "%";
  return (
    <label className="flex min-w-0 items-center gap-2 text-xs">
      River size
      <input
        type="range"
        min={0.1}
        max={5}
        step={0.1}
        value={percent}
        disabled={disabled}
        aria-label="River size"
        aria-valuetext={width === undefined ? "Automatic" : label + " of map height"}
        className="h-10 min-w-0 flex-1 accent-sky-500"
        onPointerDown={() => {
          dragging.current = false;
        }}
        onPointerUp={() => {
          dragging.current = null;
        }}
        onPointerCancel={() => {
          dragging.current = null;
        }}
        onBlur={() => {
          dragging.current = null;
        }}
        onChange={(e) => {
          onChange(
            Math.round(e.currentTarget.valueAsNumber * 10) / 1000,
            dragging.current === true,
          );
          if (dragging.current !== null) dragging.current = true;
        }}
      />
      <b className="w-10 text-right tabular-nums">{label}</b>
    </label>
  );
}
