import { useEffect, useRef, useState, type PointerEvent } from "react";
import { pointInPolygon, type Pt } from "@/lib/ek/geometry";
import { screenDistance, simplifyBorderDrag, snapBorder } from "@/lib/ek/atlas-border-drawing";

import type { BorderDivider } from "@/lib/ek/atlas-border-planner";

type Tool = "line" | "dots";
type Event = PointerEvent<SVGSVGElement>;
type Down = { id: number; start: Pt; stroke: Pt[] };

export function useBorderSketch(
  parts: Pt[][],
  dividers: BorderDivider[],
  width: number,
  height: number,
  finish: (line: Pt[]) => void,
  warn: (text: string) => void,
) {
  const [tool, setTool] = useState<Tool | null>(null);
  const [dots, setDots] = useState<Pt[]>([]);
  const [preview, setPreview] = useState<Pt[]>([]);
  const [snap, setSnap] = useState<Pt | null>(null);
  const pointer = useRef<Down | null>(null);

  function release() {
    pointer.current = null;
    setPreview([]);
    setSnap(null);
  }
  useEffect(() => {
    window.addEventListener("blur", release);
    return () => window.removeEventListener("blur", release);
  }, []);
  function choose(next: Tool | null) {
    release();
    setDots([]);
    setTool(next);
    warn("");
  }
  function sample(e: Event) {
    const m = e.currentTarget.getScreenCTM();
    if (!m) return null;
    const { x, y } = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    const point: Pt = [x / width, y / height];
    const scale: Pt = [width * (Math.hypot(m.a, m.b) || 1), height * (Math.hypot(m.c, m.d) || 1)];
    const hit = snapBorder(point, parts, scale, e.pointerType === "mouse" ? 10 : 16, dividers);
    return { point, scale, hit };
  }
  function down(e: Event) {
    if (!tool || !e.isPrimary || e.button !== 0 || pointer.current) return;
    const input = sample(e);
    if (!input) return;
    const { point, hit } = input;
    warn("");
    if (!hit && (tool === "line" || !dots.length)) {
      warn("Start on a coastline or a border.");
      return;
    }
    pointer.current = { id: e.pointerId, start: point, stroke: [hit ?? point] };
    e.currentTarget.setPointerCapture(e.pointerId);
    setPreview([hit ?? point]);
    setSnap(hit);
  }
  function move(e: Event) {
    const drag = pointer.current;
    if (
      !tool ||
      !e.isPrimary ||
      (!drag && e.pointerType === "touch") ||
      (drag && drag.id !== e.pointerId)
    )
      return;
    const input = sample(e);
    if (!input) return;
    const { point, hit, scale } = input;
    setSnap(hit);
    if (tool === "dots" || !drag) {
      setPreview(tool === "dots" && dots.length ? [hit ?? point] : []);
      return;
    }
    const line = drag.stroke;
    if (screenDistance(line[line.length - 1], point, scale) >= 3) {
      // Preserve the full gesture, even when a stylus sends many move events.
      if (line.length >= 512) drag.stroke = line.filter((_, i) => i % 2 === 0);
      drag.stroke.push(point);
    }
    setPreview([...drag.stroke, hit ?? point]);
  }
  function up(e: Event) {
    const drag = pointer.current;
    if (!drag || drag.id !== e.pointerId || !tool) return;
    const input = sample(e);
    release();
    if (!input) return;
    const { point, scale, hit } = input;
    if (tool === "line") {
      const start = drag.stroke[0];
      if (!hit || screenDistance(start, hit, scale) < 5) {
        warn("Drag from one edge to another. Release when the end snaps into place.");
        return;
      }
      // Drop small fingertip offsets between the touched positions and the
      // snapped endpoints to avoid hooks at the very start and end.
      const line = drag.stroke.slice(1);
      while (line.length && screenDistance(start, line[0], scale) < 16) line.shift();
      while (line.length && screenDistance(hit, line[line.length - 1], scale) < 16) line.pop();
      finish(simplifyBorderDrag([start, ...line, hit], scale));
      return;
    }
    if (screenDistance(point, drag.start, scale) > 12) return;
    const previous = dots.at(-1);
    if (hit && previous) {
      if (screenDistance(dots[0], hit, scale) < 5 || screenDistance(previous, hit, scale) < 2) {
        warn("Finish at a different point on the edge.");
        return;
      }
      finish([...dots, hit]);
    } else if (!previous) {
      if (hit) setDots([hit]);
      else warn("Tap the first point on an edge.");
    } else if (!parts.some((part) => pointInPolygon(point, part))) {
      warn("Tap inside a proposed area, or tap its edge to finish.");
    } else if (dots.length >= 255) {
      warn("Tap an edge to finish this border.");
    } else if (screenDistance(previous, point, scale) > 3) setDots([...dots, point]);
  }
  function cancel(e: Event) {
    if (pointer.current?.id === e.pointerId) release();
  }
  function undo() {
    release();
    setDots(dots.slice(0, -1));
    warn("");
  }
  function leave() {
    if (!pointer.current) release();
  }
  return { tool, choose, dots, undo, down, move, up, cancel, leave, preview, snap };
}
