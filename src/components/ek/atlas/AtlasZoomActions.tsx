import { useEffect, useRef } from "react";
import { ArrowUpLeft, LogIn, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { MapRow } from "@/lib/ek/api";

interface Props {
  parent: MapRow | null;
  hint: MapRow | null;
  autoChild: boolean;
  zoom: number;
  x: number;
  y: number;
  generate?: () => void;
  enter: (m: MapRow) => void;
  back: () => void;
}

export function AtlasZoomActions({
  parent,
  hint,
  autoChild,
  zoom,
  x,
  y,
  generate,
  enter,
  back,
}: Props) {
  const previous = useRef(zoom);
  const navigation = useRef({ enter, back, hint });
  navigation.current = { enter, back, hint };
  const hintId = hint?.id;
  const outward = !!parent && zoom < 0.72;
  useEffect(() => {
    const before = previous.current;
    previous.current = zoom;
    // Only actual zoom changes can trigger navigation. Restoring a view, panning,
    // closing a dialog or returning from another map must never bounce us back.
    const goBack = outward && before > zoom;
    const goIn = autoChild && hintId && zoom > before && before > 0 && zoom >= 2;
    if (!goBack && !goIn) return;
    const timer = window.setTimeout(() => {
      if (document.querySelector('[role="dialog"],[role="alertdialog"]')) return;
      const actions = navigation.current;
      if (goBack) actions.back();
      else if (actions.hint) actions.enter(actions.hint);
    }, 480);
    return () => window.clearTimeout(timer);
  }, [zoom, x, y, autoChild, hintId, outward]);

  if (!hint && !outward && !generate) return null;
  return (
    <div className="pointer-events-none absolute inset-x-2 bottom-[calc(6rem+env(safe-area-inset-bottom))] z-30 flex justify-center">
      {outward && parent ? (
        <Button
          variant="secondary"
          className="pointer-events-auto h-11 max-w-full shadow-panel"
          onClick={back}
        >
          <ArrowUpLeft className="size-4" />
          <span className="truncate">Back to {parent.name}</span>
        </Button>
      ) : hint ? (
        <Button
          className="pointer-events-auto h-11 max-w-full shadow-panel"
          onClick={() => enter(hint)}
        >
          <LogIn className="size-4" />
          <span className="truncate">Open {hint.name}</span>
        </Button>
      ) : (
        <Button className="pointer-events-auto h-11 shadow-panel" onClick={generate}>
          <Sparkles className="size-4" />
          Generate this area
        </Button>
      )}
    </div>
  );
}
