import { useId } from "react";
import type { paintGrid } from "@/lib/ek/atlas-paint-scale";

/** An editor overlay in the same image coordinates as the brush. The
 * pattern has constant cost at deep zoom and never enters an art canvas. */
export function PaintGridLines({ width, height, grid }: {
  width: number;
  height: number;
  grid: ReturnType<typeof paintGrid>;
}) {
  const id = "paint-grid-" + useId().replace(/:/g, "");
  if (!grid || width <= 0 || height <= 0 || grid.px < 8) return null;
  const side = grid.fraction * width;
  const unit = side / grid.px;
  const lines = `M0 ${unit}H${side} M${unit} 0V${side}`;
  return (
    <g pointerEvents="none" aria-hidden="true" data-paint-grid="">
      <defs>
        <pattern id={id} width={side} height={side} patternUnits="userSpaceOnUse">
          <path d={lines} stroke="#101722" strokeOpacity=".32" strokeWidth={unit * 2} />
          <path d={lines} stroke="#fff" strokeOpacity=".52" strokeWidth={unit} />
        </pattern>
      </defs>
      <rect width={width} height={height} fill={`url(#${id})`} />
    </g>
  );
}
