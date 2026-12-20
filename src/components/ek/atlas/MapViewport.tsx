import {TiledArtwork} from "./TiledArtwork";
import { createContext, forwardRef, useCallback, useContext, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { centreCamera, type CameraCentre } from "@/lib/ek/atlas-camera";
import type { Pt } from "@/lib/ek/geometry";

/** Max screen px per image px: beyond ~3× an image turns to visible blocks, so deeper detail comes from a zoomed-in child map. */
export const MAX_PIXEL_ZOOM = 3;
export interface View { x: number; y: number; k: number }
export interface ViewportApi {
  fit: () => void; getView: () => View; setView: (v: View) => void;
  focus: (p: Pt, zoomFactor?: number) => void; zoomBy: (f: number) => void; fitK: () => number;
  size: () => { w: number; h: number };
  pointAt: (clientX: number, clientY: number) => Pt | null;
}
interface Ctx { k: number; W: number; H: number; toNorm: (cx: number, cy: number) => Pt }
const VpCtx = createContext<Ctx>({ k: 1, W: 1, H: 1, toNorm: () => [0, 0] });
export const useViewport = () => useContext(VpCtx);

/**
 * Pan/zoom surface for an imported map. Image and SVG overlay share one CSS transform,
 * so vectors stay aligned at any zoom. Overlay coordinates are image pixels (normalised * W/H).
 */
export const MapViewport = forwardRef<ViewportApi, {
  artworkKey?:string; imageUrl?: string | null; W: number; H: number; initialView?: View | null; initialCamera?: CameraCentre | null;
  onViewChange?: (v: View) => void; onTap?: (p: Pt, e: PointerEvent | React.PointerEvent) => void; onDoubleTap?: (p: Pt) => void;
  overlay?: ReactNode; className?: string; cursor?: string; under?: ReactNode;
  /** Rendered beneath the map image in the same pixel space (e.g. dimmed parent map for edge context). */
  behind?: ReactNode; animating?: boolean;
  brushMode?: boolean; placementMode?: boolean; singleTapMode?: boolean; onHover?: (point: Pt | null) => void;
  onObjectStart?: (point: Pt, held: boolean) => boolean; onObjectMove?: (point: Pt) => void;
  onObjectEnd?: (point: Pt) => void; onObjectCancel?: () => void;
}>(function MapViewport({ artworkKey, imageUrl, W, H, initialView, initialCamera, onViewChange, onTap, onDoubleTap, overlay, className, cursor, under, behind, animating, brushMode, placementMode, singleTapMode, onHover, onObjectStart, onObjectMove, onObjectEnd, onObjectCancel }, ref) {
  const el = useRef<HTMLDivElement>(null);
  const [view, setViewState] = useState<View>({ x: 0, y: 0, k: 0.1 });
  const viewRef = useRef(view); viewRef.current = view;
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<{ moved: boolean; startX: number; startY: number; dist?: number; mid?: { x: number; y: number }; startView: View } | null>(null);
  const lastTap = useRef<{time:number;x:number;y:number}|null>(null);
  const objectGesture = useRef(false);
  const cbs = useRef({ onViewChange, onTap, onDoubleTap }); cbs.current = { onViewChange, onTap, onDoubleTap };

  const fitK = useCallback(() => {
    const n = el.current;
    if (!n) return 1;
    return Math.min(n.clientWidth / W, n.clientHeight / H) * 0.95;
  }, [W, H]);
  const clampK = (k: number) => { const f = fitK(); return Math.min(Math.max(k, f * 0.35), Math.max(f, MAX_PIXEL_ZOOM)); };

  const setView = useCallback((v: View) => { viewRef.current=v; setViewState(v); cbs.current.onViewChange?.(v); }, []);
  const fit = useCallback(() => {
    const n = el.current; if (!n) return; const r = { width: n.clientWidth, height: n.clientHeight };
    const k = fitK();
    setView({ k, x: (r.width - W * k) / 2, y: (r.height - H * k) / 2 });
  }, [W, H, fitK, setView]);

  const inited = useRef(false);
  const brushes = useRef(!!brushMode);
  brushes.current = !!brushMode;
  useLayoutEffect(() => {
    const node = el.current; if (!node) return;
    let wasBrushing = brushes.current;
    let previousSize = { w: node.clientWidth, h: node.clientHeight };
    const init = () => {
      const next = { w: node.clientWidth, h: node.clientHeight };
      if (next.w < 10 || next.h < 10) return;
      if (inited.current) {
        if (next.w !== previousSize.w || next.h !== previousSize.h) {
          const v = viewRef.current;
          // Opening the brush controls should leave the same point and zoom at centre.
          const factor = wasBrushing !== brushes.current ? 1 : Math.min(next.w / W, next.h / H) / Math.min(previousSize.w / W, previousSize.h / H);
          wasBrushing = brushes.current;
          const k = v.k * factor;
          setView({ k, x: next.w / 2 - (previousSize.w / 2 - v.x) * factor, y: next.h / 2 - (previousSize.h / 2 - v.y) * factor });
          previousSize = next;
        }
        return;
      }
      inited.current = true;
      previousSize = next;
      if (initialCamera) setView(centreCamera(initialCamera, next));
      else if (initialView) setView(initialView); else fit();
    };
    init();
    const ro = new ResizeObserver(init); ro.observe(node);
    return () => ro.disconnect();
  }, [W, H]); // eslint-disable-line react-hooks/exhaustive-deps

  const zoomAt = useCallback((px: number, py: number, nk: number) => {
    const v = viewRef.current; const k = clampK(nk); const f = k / v.k;
    setView({ k, x: px - (px - v.x) * f, y: py - (py - v.y) * f });
  }, [setView]); // eslint-disable-line react-hooks/exhaustive-deps

  const toNorm = useCallback((cx: number, cy: number): Pt => {
    const r = el.current!.getBoundingClientRect(); const v = viewRef.current;
    return [(cx - r.left - v.x) / v.k / W, (cy - r.top - v.y) / v.k / H];
  }, [W, H]);

  useImperativeHandle(ref, () => ({
    fit, getView: () => viewRef.current, setView, fitK,
    pointAt: (x, y) => {
      const stage = el.current;
      // Reject covered controls, the letterbox and in-flight zoom transitions.
      if (!stage || animating || !stage.contains(document.elementFromPoint(x, y))) return null;
      const point = toNorm(x, y);
      return point.every(n => n >= 0 && n <= 1) ? point : null;
    },
    size: () => ({ w: el.current!.clientWidth, h: el.current!.clientHeight }),
    zoomBy: (f) => { const n = el.current!; zoomAt(n.clientWidth / 2, n.clientHeight / 2, viewRef.current.k * f); },
    focus: (p, zf = 3) => {
      const r = { width: el.current!.clientWidth, height: el.current!.clientHeight }; const k = clampK(fitK() * zf);
      setView({ k, x: r.width / 2 - p[0] * W * k, y: r.height / 2 - p[1] * H * k });
    },
  }), [fit, setView, fitK, zoomAt, W, H, animating, toNorm]); // eslint-disable-line react-hooks/exhaustive-deps

  // wheel: native non-passive listener
  useEffect(() => {
    const node = el.current; if (!node) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = node.getBoundingClientRect();
      const dy = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 100 : 1);
      if (e.ctrlKey || !e.deltaX || Math.abs(dy) > Math.abs(e.deltaX)) {
        zoomAt(e.clientX - r.left, e.clientY - r.top, viewRef.current.k * Math.exp(-dy * (e.ctrlKey ? 0.01 : 0.0018)));
      } else {
        const v = viewRef.current; setView({ ...v, x: v.x - e.deltaX, y: v.y - dy });
      }
    };
    node.addEventListener("wheel", onWheel, { passive: false });
    return () => node.removeEventListener("wheel", onWheel);
  }, [zoomAt, setView]);


  const hold = useRef<number | undefined>(undefined);
  const startObject = useRef(onObjectStart);
  startObject.current = onObjectStart;
  function clearHold() {
    window.clearTimeout(hold.current);
    hold.current = undefined;
  }
  function cancelGesture() {
    lastTap.current=null;
    clearHold();
    if (objectGesture.current) onObjectCancel?.();
    objectGesture.current = false;
    pointers.current.clear();
    gesture.current = null;
  }
  useEffect(() => clearHold, []);
  function onPointerDown(e: React.PointerEvent) {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const pts = [...pointers.current.values()];
    clearHold();
    if (pts.length === 1) { gesture.current = { moved: false, startX: e.clientX, startY: e.clientY, startView: viewRef.current };
      const point = toNorm(e.clientX, e.clientY);
      objectGesture.current = onObjectStart?.(point, false) ?? false;
      if (!objectGesture.current && onObjectStart && !placementMode && !singleTapMode) {
        hold.current = window.setTimeout(() => {
          if (gesture.current && !gesture.current.moved && pointers.current.size === 1)
            objectGesture.current = startObject.current?.(point, true) ?? false;
        }, 400);
      }
    }
    else if (pts.length === 2) {
      lastTap.current=null;
      if (objectGesture.current) onObjectCancel?.(); objectGesture.current = false;
      const r = el.current!.getBoundingClientRect();
      gesture.current = { moved: true, startX: 0, startY: 0, startView: viewRef.current,
        dist: Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y),
        mid: { x: (pts[0].x + pts[1].x) / 2 - r.left, y: (pts[0].y + pts[1].y) / 2 - r.top } };
    }
  }
  function onPointerMove(e: React.PointerEvent) {
    if (e.pointerType === "mouse") onHover?.(toNorm(e.clientX, e.clientY));
    if (!pointers.current.has(e.pointerId)) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const g = gesture.current; if (!g) return;
    const pts = [...pointers.current.values()];
    if (pts.length >= 2 && g.dist && g.mid) {
      const r = el.current!.getBoundingClientRect();
      const d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      const mid = { x: (pts[0].x + pts[1].x) / 2 - r.left, y: (pts[0].y + pts[1].y) / 2 - r.top };
      const k = clampK(g.startView.k * (d / g.dist)); const f = k / g.startView.k;
      setView({ k, x: mid.x - (g.mid.x - g.startView.x) * f, y: mid.y - (g.mid.y - g.startView.y) * f });
    } else if (pts.length === 1) {
      const dx = e.clientX - g.startX, dy = e.clientY - g.startY;
      if (!g.moved && Math.hypot(dx, dy) > 6) { clearHold(); lastTap.current=null; g.moved = true; }
      if (g.moved && objectGesture.current) onObjectMove?.(toNorm(e.clientX, e.clientY));
      else if (g.moved && !placementMode) setView({ ...g.startView, x: g.startView.x + dx, y: g.startView.y + dy });
    }
  }
  function onPointerUp(e: React.PointerEvent) {
    const g = gesture.current;
    clearHold();
    const wasSingle = pointers.current.size === 1;
    pointers.current.delete(e.pointerId);
    if (pointers.current.size === 0) {
      if (objectGesture.current) { if (g?.moved) onObjectEnd?.(toNorm(e.clientX, e.clientY)); else onObjectCancel?.(); objectGesture.current = false; }
      if (g && !g.moved && wasSingle) {
        const p = toNorm(e.clientX, e.clientY);
        const now = Date.now();
        if (placementMode || singleTapMode) { cbs.current.onTap?.(p, e); lastTap.current = null; }
        else if (cbs.current.onDoubleTap&&lastTap.current&&now-lastTap.current.time<300&&Math.hypot(e.clientX-lastTap.current.x,e.clientY-lastTap.current.y)<24) { cbs.current.onDoubleTap(p); lastTap.current = null; }
        else { lastTap.current = {time:now,x:e.clientX,y:e.clientY}; cbs.current.onTap?.(p, e); }
      }
      gesture.current = null;
    } else if (pointers.current.size === 1) {
      const [only] = [...pointers.current.values()];
      gesture.current = { moved: true, startX: only.x, startY: only.y, startView: viewRef.current };
    }
  }

  return (
    <div ref={el} className={"map-stage relative h-full w-full overflow-hidden bg-canvas " + (className ?? "")} style={{ cursor: cursor ?? "grab" }}
      onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerLeave={() => onHover?.(null)} onPointerCancel={cancelGesture}
      onLostPointerCapture={e => { if (pointers.current.has(e.pointerId)) cancelGesture(); }}
      onContextMenu={e => { if (pointers.current.size) e.preventDefault(); }}>
      <div className="absolute left-0 top-0 origin-top-left" style={{ width: W, height: H, transform: `translate(${view.x}px, ${view.y}px) scale(${view.k})`, transition: animating ? "transform 420ms cubic-bezier(.4,0,.2,1)" : undefined }}>
        {behind}
        {imageUrl && (artworkKey&&W*H>=6000000&&/\.(png|jpe?g|webp)$/i.test(artworkKey)?
          <TiledArtwork key={artworkKey} src={imageUrl} stage={el} w={W} h={H} view={view} animating={animating}/>:
          <img src={imageUrl} alt="" draggable={false} width={W} height={H} className="pointer-events-none relative block h-full w-full max-w-none select-none" />)}
        {under}
        <VpCtx.Provider value={{ k: view.k, W, H, toNorm }}>
          <svg className="absolute inset-0 h-full w-full overflow-visible" viewBox={`0 0 ${W} ${H}`}>{overlay}</svg>
        </VpCtx.Provider>
      </div>
    </div>
  );
});
