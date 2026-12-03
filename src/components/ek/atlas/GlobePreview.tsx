import { useEffect, useRef, useState, type PointerEvent } from "react";
import { Cloud, MapPin, Minus, Pause, Play, Plus, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useSignedUrl } from "@/lib/ek/api";
import { loadImage } from "@/lib/ek/ai/map-gen-client";
import { createGlobeRenderer, globeRadius, initialGlobeView, projectOnGlobe, turnGlobe } from "@/lib/ek/globe";
import type { GlobeTerrain } from "@/lib/ek/globe-weather";
import type { Pt } from "@/lib/ek/geometry";

export type GlobePlace = { id: string; name: string; point: Pt; artwork?: string; open: () => void };

function PlaceIcon({ artwork }: { artwork?: string }) {
  const { data: url } = useSignedUrl(artwork);
  const [failed, setFailed] = useState<string>();
  return url && url !== failed
    ? <img src={url} alt="" draggable={false} onError={() => setFailed(url)} className="h-7 w-7 object-contain" />
    : <MapPin className="h-4 w-4" />;
}

const clampZoom = (zoom: number) => Math.min(2.5, Math.max(0.75, zoom));

export function GlobePreview({ imageUrl, imageError, reducedMotion, places, terrain, terrainLoading, terrainReadError, onOpenTerrain }: {
  imageUrl?: string | null;
  imageError: boolean;
  reducedMotion: boolean;
  places: GlobePlace[];
  terrain?: GlobeTerrain;
  terrainLoading?: boolean;
  terrainReadError?: boolean;
  onOpenTerrain?: () => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const renderer = useRef<ReturnType<typeof createGlobeRenderer> | null>(null);
  const elapsed = useRef(0);
  const drag = useRef<{ id: number; x: number; y: number } | null>(null);
  const [view, setView] = useState(initialGlobeView);
  const [size, setSize] = useState({ width: 1, height: 1 });
  const [fit, setFit] = useState<Pt | null>(null);
  const ready = !!fit;
  const [error, setError] = useState("");
  const [paused, setPaused] = useState(false);
  const [showWeather, setShowWeather] = useState(true);
  const [showPlaces, setShowPlaces] = useState(true);
  const moving = !paused && !reducedMotion;
  const weatherVisible = showWeather && !terrainLoading && !terrainReadError;

  useEffect(() => () => { renderer.current?.dispose(); renderer.current = null; }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!imageUrl || !canvas || renderer.current) return;
    let current = true;
    loadImage(imageUrl).then((image) => {
      if (!current) return;
      renderer.current = createGlobeRenderer(canvas, image);
      setError("");
      setFit(renderer.current.fit);
    }).catch((cause: unknown) => {
      if (current) setError(cause instanceof Error ? cause.message : "The globe preview could not load.");
    });
    return () => { current = false; };
  }, [imageUrl]);

  useEffect(() => {
    const stage = stageRef.current;
    const canvas = canvasRef.current;
    if (!stage || !canvas) return;
    const resize = () => {
      const width = stage.clientWidth || 1;
      const height = stage.clientHeight || 1;
      // Cap buffer resolution independently from CSS size to keep animation affordable on phones.
      const ratio = Math.min(window.devicePixelRatio || 1, 1.5, 1440 / Math.max(width, height));
      canvas.width = Math.max(1, Math.round(width * ratio));
      canvas.height = Math.max(1, Math.round(height * ratio));
      setSize({ width, height });
    };
    const wheel = (event: WheelEvent) => {
      event.preventDefault();
      setView((prev) => ({ ...prev, zoom: clampZoom(prev.zoom * Math.exp(-Math.max(-100, Math.min(100, event.deltaY)) * 0.003)) }));
    };
    const lost = () => {
      setFit(null);
      setError("Globe graphics stopped. Close and reopen Globe view to try again.");
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(stage);
    canvas.addEventListener("wheel", wheel, { passive: false });
    canvas.addEventListener("webglcontextlost", lost);
    return () => {
      observer.disconnect();
      canvas.removeEventListener("wheel", wheel);
      canvas.removeEventListener("webglcontextlost", lost);
    };
  }, []);

  useEffect(() => {
    if (ready && terrain && !terrainLoading && !terrainReadError) renderer.current?.setClimate(terrain);
  }, [ready, terrain, terrainLoading, terrainReadError]);

  useEffect(() => {
    const engine = renderer.current;
    if (!ready || !engine) return;
    engine.draw(view, elapsed.current, weatherVisible);
    if (!moving) return;
    let frame = 0;
    let last: number | null = null;
    const draw = (now: number) => {
      if (last === null) last = now;
      const step = now - last;
      if (step >= 32) {
        last = now;
        elapsed.current += Math.min(step, 65) / 1000;
        engine.draw(view, elapsed.current, weatherVisible);
      }
      frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [moving, ready, weatherVisible, size, terrain, view]);

  function move(event: PointerEvent<HTMLCanvasElement>) {
    const start = drag.current;
    if (start?.id !== event.pointerId) return;
    const factor = 1 / globeRadius(size.width, size.height, view.zoom);
    const dx = (start.x - event.clientX) * factor;
    const dy = (event.clientY - start.y) * factor;
    drag.current = { id: start.id, x: event.clientX, y: event.clientY };
    setView((prev) => turnGlobe(prev, dx, dy));
  }

  const zoom = (factor: number) => setView((prev) => ({ ...prev, zoom: clampZoom(prev.zoom * factor) }));
  const radius = globeRadius(size.width, size.height, view.zoom);
  const problem = error || (imageError && !ready ? "Atlas could not load the map artwork." : "");

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <div ref={stageRef} className="relative min-h-40 flex-1 overflow-hidden rounded-xl border border-white/10 bg-[radial-gradient(ellipse_at_50%_42%,#20394d_0%,#0b1828_48%,#070d17_85%)]">
        <canvas
          ref={canvasRef}
          aria-label="Interactive globe. Use the arrow keys to rotate and plus or minus to zoom."
          tabIndex={ready ? 0 : -1}
          className="absolute inset-0 h-full w-full touch-none cursor-grab focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-sky-300 active:cursor-grabbing"
          onPointerDown={(event) => {
            if (event.button !== 0 || drag.current || !ready) return;
            event.currentTarget.setPointerCapture(event.pointerId);
            drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
          }}
          onPointerMove={move}
          onLostPointerCapture={(event) => { if (drag.current?.id === event.pointerId) drag.current = null; }}
          onKeyDown={(event) => {
            const direction = ({ ArrowLeft: [-0.16, 0], ArrowRight: [0.16, 0], ArrowUp: [0, 0.16], ArrowDown: [0, -0.16] } as Record<string, Pt>)[event.key];
            if (direction) {
              event.preventDefault();
              setView((prev) => turnGlobe(prev, ...direction));
            } else if (event.key === "+" || event.key === "=" || event.key === "-") {
              event.preventDefault();
              zoom(event.key === "-" ? 0.8 : 1.25);
            }
          }}
        />
        {fit && showPlaces && places.map((place) => {
          const projected = projectOnGlobe(place.point, view, fit);
          const left = size.width / 2 + projected.x * radius;
          const top = size.height / 2 - projected.y * radius;
          if (projected.depth < 0.12 || left < 22 || top < 22 || left > size.width - 22 || top > size.height - 22) return null;
          return (
            <button key={place.id} type="button" title={place.name} aria-label={`Open ${place.name}`} onClick={place.open}
              className="group absolute grid h-11 w-11 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full text-white outline-none focus-visible:ring-2 focus-visible:ring-sky-200"
              style={{ left, top }}>
              <span className="grid h-8 w-8 place-items-center rounded-full border border-white/50 bg-slate-950/85 shadow-lg group-hover:bg-sky-950"><PlaceIcon artwork={place.artwork} /></span>
              <span aria-hidden className="pointer-events-none absolute bottom-full z-10 hidden max-w-40 truncate rounded bg-slate-950 px-2 py-1 text-xs group-focus-visible:block group-hover:block">{place.name}</span>
            </button>
          );
        })}
        {(!ready || problem) && (
          <div className="absolute inset-0 grid place-items-center p-4 text-center text-sm text-slate-200" role="status">{problem || "Loading globe artwork…"}</div>
        )}
      </div>
      {fit && (fit[0] < 1 || fit[1] < 1) && <p className="text-xs text-muted-foreground">Artwork fitted to the globe. Added space is unmapped.</p>}
      {(showWeather || terrainReadError) && terrain && <p className="text-xs text-muted-foreground">
        {terrainReadError ? "Saved terrain could not be read. Climate effects are paused." : terrainLoading ? "Loading terrain…" : terrain.elevation ? "Clouds and snow estimated from terrain and climate." : "Climate preview uses latitude and sea-level temperatures. Add elevation to see mountain weather."}
        {onOpenTerrain && <> <button type="button" className="font-medium text-primary underline" onClick={onOpenTerrain}>Open Terrain</button></>}
      </p>}
      <div className="flex flex-wrap items-center justify-between gap-2" aria-label="Globe controls">
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="outline" disabled={!ready || reducedMotion} aria-pressed={paused}
            className="h-11" onClick={() => setPaused((value) => !value)}>
            {moving ? <Pause /> : <Play />}{reducedMotion ? "Reduced motion" : moving ? "Pause motion" : "Resume motion"}
          </Button>
          <Button type="button" variant="outline" disabled={!ready || terrainReadError || terrainLoading} aria-pressed={weatherVisible} className="h-11" onClick={() => setShowWeather((value) => !value)}><Cloud /> Weather</Button>
          {places.length > 0 && <Button type="button" variant="outline" disabled={!ready} aria-pressed={showPlaces} className="h-11" onClick={() => setShowPlaces((value) => !value)}><MapPin /> Places</Button>}
        </div>
        <div className="flex gap-1">
          <Button type="button" size="icon" variant="outline" disabled={!ready || view.zoom === 0.75} aria-label="Zoom globe out" onClick={() => zoom(0.8)} className="h-11 w-11"><Minus /></Button>
          <Button type="button" size="icon" variant="outline" disabled={!ready || view.zoom === 2.5} aria-label="Zoom globe in" onClick={() => zoom(1.25)} className="h-11 w-11"><Plus /></Button>
          <Button type="button" size="icon" variant="outline" disabled={!ready} aria-label="Reset globe view" onClick={() => setView(initialGlobeView)} className="h-11 w-11"><RotateCcw /></Button>
        </div>
      </div>
    </div>
  );
}
