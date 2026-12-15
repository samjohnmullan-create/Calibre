import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import { Mountain } from "lucide-react";
import type { Pt } from "@/lib/ek/geometry";
import { fmtAlt } from "@/lib/ek/elevation";

export type HeightProbe = { read: (p: Pt | null, tap?: boolean) => void };

/** Keep pointer readings local so hovering never re-renders the entire map.
 * A touch gets a short-lived reading even after the finger leaves the glass. */
export const ElevationReadout = forwardRef<HeightProbe, { sample: (p: Pt) => number | null }>(
  function ElevationReadout({ sample }, ref) {
    const [reading, setReading] = useState<number | null>(null);
    const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
    function clearTimer() {
      if (timer.current !== null) clearTimeout(timer.current);
      timer.current = null;
    }
    useEffect(() => {
      setReading(null);
      return clearTimer;
    }, [sample]);
    useImperativeHandle(
      ref,
      () => ({
        read(p, tap = false) {
          if (!p && timer.current !== null && !tap) return;
          clearTimer();
          const z = p ? sample(p) : null;
          setReading(z === null ? null : Math.round(z));
          if (tap && z !== null)
            timer.current = setTimeout(() => {
              timer.current = null;
              setReading(null);
            }, 3400);
        },
      }),
      [sample],
    );
    if (reading === null) return null;
    return (
      <div
        aria-label="Ground elevation"
        className="pointer-events-none absolute bottom-16 left-1/2 z-20 flex -translate-x-1/2 items-center gap-1 rounded-md bg-popover/95 px-2 py-1 text-xs font-semibold text-popover-foreground tabular-nums shadow-panel"
      >
        <Mountain className="size-3.5" aria-hidden />
        {fmtAlt(reading)}
      </div>
    );
  },
);
