import { useEffect, useRef, useState } from "react";
import { measureMask } from "@/lib/ek/atlas-mask-measure";
import { paintArea, paintDistance } from "@/lib/ek/atlas-paint-scale";
import type { WorldMask, WorldMaskCoast } from "@/lib/ek/atlas-world-masks";

/** Sample a live stroke at most eight times per second. Always take a
 * final measurement on release, selection or a change in the coastline. */
export function MaskFootprint({ mask, coast, width, height, spanKm, drawing, label }: {
  mask: WorldMask;
  coast: WorldMaskCoast | null;
  width: number;
  height: number;
  spanKm: number;
  drawing: boolean;
  label: string;
}) {
  const last = useRef(0);
  const [size, setSize] = useState<ReturnType<typeof measureMask>>(null);
  useEffect(() => {
    const read = () => {
      last.current = performance.now();
      setSize(measureMask(mask, coast, width, height, spanKm));
    };
    const wait = drawing ? last.current + 125 - performance.now() : 0;
    if (wait <= 0) { read(); return; }
    const timer = window.setTimeout(read, wait);
    return () => window.clearTimeout(timer);
  }, [mask, coast, width, height, spanKm, drawing]);

  if (!size) return null;
  return <div className="font-medium" aria-label="Painted mask estimate">
    {label} ≈ {paintDistance(size.widthKm)} × {paintDistance(size.heightKm)} · {paintArea(size.areaKm2)}
  </div>;
}
