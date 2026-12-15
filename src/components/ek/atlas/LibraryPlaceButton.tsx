import {
  useEffect,
  useRef,
  useState,
  type PointerEvent,
  type ReactNode,
  type RefObject,
} from "react";
import { createPortal } from "react-dom";
import { GripVertical, MapPin } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Pt } from "@/lib/ek/geometry";
import type { NavigationEntry } from "@/lib/ek/map-navigation";
import type { ViewportApi } from "./MapViewport";

export type LibraryDropProps = {
  mapViewport?: RefObject<ViewportApi | null>;
  onDropEntry?: (entry: NavigationEntry, point: Pt) => void;
};

type Gesture = {
  id: number;
  x: number;
  y: number;
  drawer: HTMLElement | null;
  cleanup: () => void;
};

/** The drawer stays mounted during pointer capture, preserving its scroll and filters. */
export function LibraryPlaceButton({
  entry,
  onPlace,
  mapViewport,
  onDropEntry,
  children,
}: LibraryDropProps & {
  entry: NavigationEntry;
  onPlace?: (entry: NavigationEntry) => void;
  children: ReactNode;
}) {
  const gesture = useRef<Gesture | null>(null);
  const suppressClick = useRef(false);
  const [preview, setPreview] = useState<{ x: number; y: number; valid: boolean } | null>(null);

  function cancel() {
    gesture.current?.cleanup();
    gesture.current = null;
    setPreview(null);
  }
  useEffect(() => () => gesture.current?.cleanup(), []);

  function start(e: PointerEvent<HTMLButtonElement>) {
    if (e.button !== 0 || !e.isPrimary) return;
    suppressClick.current = false;
    if (!mapViewport?.current || !onDropEntry) return;
    // The name remains a vertical scroll target on a touch screen.
    if (e.pointerType === "touch" && !(e.target as Element).closest("[data-drag-icon]")) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const drawer = e.currentTarget.closest<HTMLElement>(".atlas-tool-drawer");
    const abort = () => {
      suppressClick.current = true;
      cancel();
    };
    const onKey = (key: KeyboardEvent) => {
      if (key.key === "Escape") abort();
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("blur", abort);
    window.addEventListener("pointerdown", abort, true);
    gesture.current = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      drawer,
      cleanup() {
        window.removeEventListener("keydown", onKey);
        window.removeEventListener("blur", abort);
        window.removeEventListener("pointerdown", abort, true);
        drawer?.classList.remove("opacity-0", "pointer-events-none");
      },
    };
  }
  function move(e: PointerEvent<HTMLButtonElement>) {
    const g = gesture.current;
    if (!g || g.id !== e.pointerId) return;
    if (!suppressClick.current && Math.hypot(e.clientX - g.x, e.clientY - g.y) < 9) return;
    suppressClick.current = true;
    g.drawer?.classList.add("opacity-0", "pointer-events-none");
    setPreview({
      x: e.clientX,
      y: e.clientY,
      valid: !!mapViewport?.current?.pointAt(e.clientX, e.clientY),
    });
  }
  function finish(e: PointerEvent<HTMLButtonElement>) {
    if (gesture.current?.id !== e.pointerId) return;
    const point = suppressClick.current && mapViewport?.current?.pointAt(e.clientX, e.clientY);
    cancel();
    if (point) onDropEntry?.(entry, point);
  }

  return (
    <Button
      type="button"
      variant="ghost"
      aria-label={`Place ${entry.name}`}
      disabled={!onPlace}
      onPointerDown={start}
      onPointerMove={move}
      onPointerUp={finish}
      onPointerCancel={cancel}
      onLostPointerCapture={cancel}
      onContextMenu={(e) => {
        if (gesture.current) e.preventDefault();
      }}
      onKeyDown={() => {
        if (!gesture.current) suppressClick.current = false;
      }}
      onClick={() => {
        if (!suppressClick.current) onPlace?.(entry);
      }}
      className="h-auto min-h-11 w-full select-none justify-start gap-2 whitespace-normal px-1 py-1"
    >
      {children}
      {onDropEntry ? (
        <span
          data-drag-icon
          className="grid size-11 shrink-0 cursor-grab touch-none place-items-center text-primary"
          aria-hidden
        >
          <GripVertical />
        </span>
      ) : (
        <span className="shrink-0 text-xs text-primary">Place</span>
      )}
      {preview &&
        createPortal(
          <div
            className="pointer-events-none fixed z-[100] flex -translate-x-1/2 -translate-y-full flex-col items-center"
            style={{ left: preview.x, top: preview.y }}
          >
            <span className="max-w-48 truncate rounded-md bg-popover px-3 py-1 text-xs font-medium text-popover-foreground shadow-panel">
              {preview.valid ? entry.name : "Move onto the map"}
            </span>
            <MapPin
              className={`size-7 fill-popover ${preview.valid ? "text-primary" : "text-muted-foreground"}`}
            />
          </div>,
          document.fullscreenElement ?? document.body,
        )}
    </Button>
  );
}
