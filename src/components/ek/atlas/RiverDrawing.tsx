import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { DEFAULT_RIVER_WIDTH, RiverSize } from "./RiverSize";
import { Button } from "@/components/ui/button";
import type { Pt } from "@/lib/ek/geometry";
import type { Hydrology } from "@/lib/ek/hydrology";
import { followDownhill } from "@/lib/ek/sculpt-river";
import { appendRiverStroke } from "@/lib/ek/sculpt-water-path";

type Draft = {
  ready: Hydrology["rivers"];
  points: Pt[];
  width: number;
  name: string;
  message: string;
};
const empty: Draft = { ready: [], points: [], width: DEFAULT_RIVER_WIDTH, name: "", message: "" };
const outletText = {
  water: "The river reached water.",
  confluence: "The river joins another river.",
  lake: "The river reached a lake.",
  sink: "The river ends in a basin. Draw to extend it if needed.",
  limit: "This reach ends at a bend. Draw to extend it.",
};

// Taps always extend the current course. Dragging away from its mouth paints
// a separate river. Use the same decision for the preview and the saved path.
export function startsNewRiver(
  points: Pt[],
  segment: Pt[],
  diameter: number,
  width: number,
  height: number,
) {
  if (points.length < 2 || segment.length < 2) return false;
  const [x, y] = points.at(-1)!;
  const distance = Math.hypot((x - segment[0][0]) * width, (y - segment[0][1]) * height);
  return distance > Math.max(1, height * Math.max(0.018, diameter));
}

export function useRiverDrawing(
  field: Float32Array,
  land: Uint8Array,
  width: number,
  height: number,
  rivers: Hydrology["rivers"],
  lakes: Hydrology["lakes"],
  setError: (message: string) => void,
) {
  const [mode, setMode] = useState<"draw" | "downhill">("draw");
  const [draft, set] = useState(empty);
  const [past, back] = useState<Draft[]>([]);
  const [future, ahead] = useState<Draft[]>([]);
  const { ready, name, points, message } = draft;
  const base = [...rivers, ...ready];
  const course = points.length > 1 ? { name: name.trim(), pts: points, width: draft.width } : null;
  const added = course ? [...ready, course] : ready;
  const full = base.length >= 80;
  function commit(next: Draft) {
    back([...past.slice(-79), draft]);
    ahead([]);
    set(next);
    setError("");
  }
  function undo() {
    if (!past.length) return;
    ahead([draft, ...future]);
    set(past.at(-1)!);
    back(past.slice(0, -1));
    setError("");
  }
  function redo() {
    if (!future.length) return;
    back([...past, draft]);
    set(future[0]);
    ahead(future.slice(1));
    setError("");
  }
  function stroke(segment: Pt[], downhill = mode === "downhill") {
    if (full) {
      setError("This map already has 80 rivers.");
      return;
    }
    try {
      if (downhill) {
        const route = followDownhill(field, land, width, height, segment[0], {
          rivers: base,
          lakes,
        });
        commit({ ...draft, points: route.points, message: outletText[route.outlet] });
      } else {
        const separate = startsNewRiver(points, segment, draft.width, width, height);
        if (separate && base.length >= 79) {
          setError("This map has reached 80 rivers. Continue at the mouth or clear a river.");
          return;
        }
        commit({
          ...(separate ? { ...empty, ready: added, width: draft.width } : draft),
          points: appendRiverStroke(separate ? [] : points, segment, land, width, height),
          message: "",
        });
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Try a different source.");
    }
  }
  const controls = (
    <div className="space-y-1">
      <div role="group" aria-label="River tools" className="grid grid-cols-2 gap-1.5">
        <Button
          type="button"
          aria-pressed={mode === "draw"}
          variant={mode === "draw" ? "default" : "outline"}
          className="min-h-11"
          onClick={() => {
            setError("");
            setMode("draw");
          }}
        >
          Draw river
        </Button>
        <Button
          type="button"
          aria-pressed={mode === "downhill"}
          variant={mode === "downhill" ? "default" : "outline"}
          className="min-h-11 px-1"
          onClick={() => {
            setError("");
            setMode("downhill");
            if (points.length === 1) stroke(points, true);
          }}
        >
          Follow downhill
        </Button>
      </div>
      <RiverSize
        width={draft.width}
        disabled={full}
        onChange={(next, merge) => {
          const resized = { ...draft, width: next };
          if (course && !merge) commit(resized);
          else set(resized);
        }}
      />
      <p role="status" className="text-xs leading-4">
        {full
          ? "This map has reached 80 rivers."
          : mode === "draw"
            ? points.length === 0
              ? "Drag across land or tap from the source to the mouth."
              : points.length === 1
                ? "Tap the mouth or add bends along the way."
                : "Tap to extend. Drag elsewhere to paint another river."
            : course
              ? message + " Tap a new source to reroute."
              : "Tap a source on land. Atlas will use your current slopes."}
      </p>
      <div className="flex items-center gap-2">
        <input
          aria-label="River name"
          placeholder="River name (optional)"
          type="text"
          className="min-w-0 h-11 flex-1 rounded-md border bg-background px-2 text-base"
          maxLength={60}
          value={name}
          onChange={(e) => set({ ...draft, name: e.target.value })}
        />
        <Button
          type="button"
          variant="outline"
          size="icon"
          className="size-11"
          disabled={!points.length}
          aria-label="Clear current river"
          onClick={() => commit({ ...empty, ready, width: draft.width })}
        >
          <Trash2 />
        </Button>
        {course && base.length < 79 && (
          <Button
            type="button"
            variant="outline"
            className="min-h-11 px-2"
            aria-label="Another river"
            onClick={() => commit({ ...empty, ready: added, width: draft.width })}
          >
            <Plus />
            Another
          </Button>
        )}
      </div>
    </div>
  );
  return {
    mode,
    width: draft.width,
    points,
    base,
    added,
    course,
    controls,
    undo,
    redo,
    canUndo: !!past.length,
    canRedo: !!future.length,
    stroke,
    full,
  };
}
