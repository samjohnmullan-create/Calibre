import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { SculptCanvas, type SculptSurface } from "@/components/ek/atlas/SculptCanvas";
import { PaintedWater } from "@/components/ek/atlas/PaintedWater";
import type { Pt } from "@/lib/ek/geometry";
import { terrainTileSpan } from "@/lib/ek/terrain-grain";

// The map sits inside a taller phone viewport, with 100 px of space above and below.
const bounds = { left: 10, top: 22, width: 400, height: 400 } as DOMRect;
beforeEach(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue(bounds);
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
    createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }),
    putImageData: vi.fn(),
  } as unknown as CanvasRenderingContext2D);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function mapSurface() {
  // Different map and grid aspect ratios catch using grid cells for map coordinates.
  const view = { x: -40, y: 60, k: 0.5 };
  const current = {
    getView: () => view,
    setView: vi.fn(),
    zoomBy: vi.fn(),
    fitK: () => 0.4,
    fit: vi.fn(),
    focus: vi.fn(),
    size: () => ({ w: bounds.width, h: bounds.height }),
    pointAt: vi.fn(),
  };
  return { api: { current }, view, W: 960, H: 640 };
}

type Mode = "draw" | "downhill" | "lake" | "brush";
function setup(initial: Mode = "draw", surface?: SculptSurface, selected = -1) {
  const width = 80,
    height = 40;
  const land = new Uint8Array(width * height).fill(1);
  land.fill(0, 30 * width);
  const field = new Float32Array(width * height).fill(350);
  const onStroke = vi.fn(),
    onDrawing = vi.fn(),
    onCommit = vi.fn();
  function view(mode: Mode, points: Pt[] = [], tilt = false, disabled = false, diameter?: number) {
    return (
      <SculptCanvas
        surface={surface}
        land={land}
        field={field}
        width={width}
        height={height}
        riverInput={mode === "brush" ? undefined : { mode, points, onStroke, diameter }}
        review={mode !== "brush"}
        onCommit={onCommit}
        onDrawing={onDrawing}
        brush={{ tool: "raise", radius: 10, strength: 0.5, target: 0 }}
        rivers={
          surface
            ? [
                {
                  pts: [
                    [0.5, 0.5],
                    [0.5, 1],
                  ],
                  width: 0.025,
                },
              ]
            : []
        }
        lakes={
          surface
            ? [
                {
                  pts: [
                    [0, 0],
                    [0.25, 0.25],
                    [0, 0.5],
                  ],
                },
              ]
            : []
        }
        selected={selected}
        falls={selected === -1 ? [] : [[0.5, 0.75]]}
        tilt={tilt}
        onTilt={vi.fn()}
        disabled={disabled}
      />
    );
  }
  const { rerender } = render(view(initial));
  const stage = screen.getByRole("application");
  stage.setPointerCapture = vi.fn();
  function pointer(type: string, x: number, y: number, id = 1) {
    fireEvent(
      stage,
      Object.assign(
        new MouseEvent("pointer" + type, {
          bubbles: true,
          clientX: bounds.left + x,
          clientY: bounds.top + 100 + y,
        }),
        { pointerId: id, pointerType: "touch" },
      ),
    );
  }
  const tap = (x: number, y: number) => {
    pointer("down", x, y);
    pointer("up", x, y);
  };
  return {
    stage,
    pointer,
    tap,
    onStroke,
    onDrawing,
    onCommit,
    refresh: (...args: Parameters<typeof view>) => rerender(view(...args)),
  };
}

it("previews a drag from a tapped source and submits only the new points, including the mouth over water", async () => {
  const { stage, pointer, refresh, onStroke, onCommit, onDrawing } = setup();
  pointer("down", 100, 50);
  pointer("move", 102, 51);
  pointer("up", 101, 51);
  expect(onStroke).toHaveBeenCalledWith([[0.25, 0.25]]);
  refresh("draw", [[0.25, 0.25]]);
  const preview = () => stage.querySelector("[data-river-draft] polyline");
  expect(preview()).toBeNull();
  pointer("down", 150, 75);
  pointer("move", 200, 100);
  await waitFor(() => expect(preview()).toHaveAttribute("points", "20,10 30,15 40,20"));
  expect(onDrawing).toHaveBeenLastCalledWith(true);
  expect(onStroke).toHaveBeenCalledTimes(1);
  pointer("up", 300, 175);
  expect(onStroke).toHaveBeenLastCalledWith([
    [0.375, 0.375],
    [0.5, 0.5],
    [0.75, 0.875],
  ]);
  expect(onDrawing).toHaveBeenLastCalledWith(false);
  refresh("draw", [
    [0.25, 0.25],
    [0.375, 0.375],
    [0.5, 0.5],
    [0.75, 0.875],
  ]);
  expect(preview()).toHaveAttribute("points", "20,10 30,15 40,20 60,35");
  expect(stage.querySelectorAll("[data-river-draft] circle")).toHaveLength(2);
  expect(onCommit).not.toHaveBeenCalled();
});

it("ignores starts in the margin, finishes at the map edge and drops cancellations and pinches", () => {
  const { stage, pointer, tap, onStroke, onCommit, onDrawing } = setup();
  tap(50, -50);
  pointer("down", 100, 50);
  pointer("move", 200, 100);
  pointer("cancel", 200, 100);
  expect(stage.querySelector("[data-river-draft]")).toBeNull();
  expect(onDrawing).toHaveBeenLastCalledWith(false);
  pointer("down", 200, 100);
  pointer("up", 350, 245);
  expect(onStroke).toHaveBeenCalledExactlyOnceWith([
    [0.5, 0.5],
    [0.875, 1],
  ]);
  pointer("down", 100, 100);
  pointer("move", 140, 90);
  pointer("down", 300, 100, 2);
  pointer("move", 390, 100, 2);
  pointer("up", 390, 100, 2);
  pointer("up", 140, 90);
  expect(screen.getByRole("button", { name: "Zoom out" })).toBeEnabled();
  expect(onStroke).toHaveBeenCalledTimes(1);
  expect(onCommit).not.toHaveBeenCalled();
});

it("starts downhill on tap only, and pans on drag even if the finger comes back", () => {
  const { tap, pointer, onStroke, onCommit } = setup("downhill");
  pointer("down", 125, 50);
  pointer("move", 200, 50);
  pointer("up", 125, 50);
  pointer("down", 125, 50);
  pointer("up", 200, 50);
  expect(onStroke).not.toHaveBeenCalled();
  tap(300, 100);
  expect(onStroke).toHaveBeenCalledExactlyOnceWith([[0.75, 0.5]]);
  fireEvent.click(screen.getByRole("button", { name: "Zoom in" }));
  pointer("down", 200, 100);
  pointer("move", 280, 100);
  pointer("up", 280, 100);
  tap(280, 100);
  expect(onStroke).toHaveBeenLastCalledWith([[0.5, 0.5]]);
  expect(onCommit).not.toHaveBeenCalled();
});

it("resets hand pan on entering draw mode and keeps keyboard river placement separate from terrain", () => {
  const { stage, tap, onStroke, refresh, onCommit } = setup("brush");
  const pan = screen.getByRole("button", { name: "Pan map" });
  fireEvent.click(pan);
  expect(pan).toHaveAttribute("aria-pressed", "true");
  refresh("draw");
  expect(pan).toHaveAttribute("aria-pressed", "false");
  fireEvent.keyDown(stage, { key: "Enter" });
  expect(onStroke).toHaveBeenCalledExactlyOnceWith([[0.5, 0.5]]);
  fireEvent.keyDown(stage, { key: "ArrowRight" });
  fireEvent.keyDown(stage, { key: " " });
  expect(onStroke).toHaveBeenLastCalledWith([[0.5125, 0.5]]);
  fireEvent.click(pan);
  tap(150, 50);
  refresh("downhill", [], true);
  tap(150, 50);
  fireEvent.keyDown(stage, { key: "Enter" });
  refresh("draw", [], false, true);
  tap(150, 50);
  fireEvent.keyDown(stage, { key: " " });
  expect(onStroke).toHaveBeenCalledTimes(2);
  expect(onCommit).not.toHaveBeenCalled();
});

it("paints independent water dabs and drags with the selected diameter over a zoomed main map", async () => {
  const surface = mapSurface();
  const { stage, pointer, refresh, onStroke, onCommit } = setup("lake", surface);
  refresh("lake", [], false, false, 0.05);
  const canvas = stage.querySelector("canvas")!;
  expect(stage).toHaveClass("absolute", "inset-0");
  expect(canvas.parentElement).toHaveStyle({
    left: "-40px",
    top: "60px",
    width: "480px",
    height: "320px",
  });
  expect(stage.querySelector("polygon")).toHaveAttribute("points", "0,0 240,160 0,320");
  const lake = stage.querySelector('pattern[id$="-lake"]')!;
  const tile = surface.H * terrainTileSpan("lake");
  expect(tile).toBeLessThan(surface.H * 0.15);
  expect(lake).toHaveAttribute("patternUnits", "userSpaceOnUse");
  expect(lake).toHaveAttribute("height", String(tile));
  expect(lake).toHaveAttribute("width", String(tile));
  expect(lake.querySelector("image")).toHaveAttribute("href", "/atlas-textures/lake.webp");
  expect(lake.querySelector("rect")).toHaveAttribute("fill", "#2e6478");
  expect(stage.querySelector("polygon")).toHaveAttribute("fill", `url(#${lake.id})`);
  expect(stage.querySelector("polyline")).toHaveAttribute("stroke-width", "16");
  expect(stage.querySelector("polyline")).not.toHaveAttribute("vector-effect");
  pointer("down", 80, 40);
  expect(stage.querySelector("[data-lake-draft] circle")).toHaveAttribute("r", "16");
  expect(stage.querySelector("[data-lake-draft] circle")).toHaveAttribute(
    "fill",
    `url(#${lake.id})`,
  );
  expect(stage.querySelector("[data-water-cursor]")).toHaveAttribute("r", "16");
  pointer("up", 80, 40);
  expect(onStroke).toHaveBeenCalledExactlyOnceWith([[0.25, 0.25]]);
  expect(stage.querySelector("[data-lake-draft]")).toBeNull();

  surface.view = { x: -100, y: 20, k: 0.75 };
  refresh("lake", [], false, false, 0.1);
  expect(canvas.parentElement).toHaveStyle({ width: "720px", height: "480px" });
  expect(stage.querySelector('pattern[id$="-lake"]')).toHaveAttribute("height", String(tile));
  expect(stage.querySelector("[data-water-cursor]")).toHaveAttribute("r", "32");
  pointer("down", 260, 160);
  pointer("move", 80, 160);
  const line = () => stage.querySelector("[data-lake-draft] polyline");
  await waitFor(() => expect(line()).toHaveAttribute("points", "480,320 240,320"));
  expect(line()).toHaveAttribute("stroke-width", "64");
  expect(line()).toHaveAttribute("stroke", `url(#${lake.id})`);
  pointer("up", 80, 160);
  expect(onStroke).toHaveBeenLastCalledWith([
    [0.5, 0.5],
    [0.25, 0.5],
  ]);
  expect(onCommit).not.toHaveBeenCalled();
});

it("keeps textured live courses and saved water independent with clear review markers", () => {
  const surface = mapSurface();
  const { stage, refresh } = setup("brush", surface, 0);
  const pts: Pt[] = [
    [0.5, 0.5],
    [0.5, 1],
  ];
  const { container } = render(
    <PaintedWater
      width={surface.W}
      height={surface.H}
      water={{
        version: 1,
        sourceImagePath: "map.webp",
        rivers: [{ name: "Branch", pts, width: 0.025 }],
        lakes: [],
      }}
    />,
  );
  const live = stage.querySelector('pattern[id$="-river"]')!;
  const saved = container.querySelector('pattern[id$="-river"]')!;
  expect(live.id).not.toBe(saved.id);
  const tile = surface.H * terrainTileSpan("river");
  expect(tile).toBeLessThan(surface.H * 0.15);
  for (const pattern of [live, saved]) {
    expect(pattern).toHaveAttribute("patternUnits", "userSpaceOnUse");
    expect(pattern).toHaveAttribute("width", String(tile));
    expect(pattern).toHaveAttribute("height", String(tile));
  }
  expect(live.querySelector("image")).toHaveAttribute("href", "/atlas-textures/river.webp");
  expect(live.querySelector("rect")).toHaveAttribute("fill", "#3b8394");
  expect(stage.querySelector("polyline")).toHaveAttribute("stroke", `url(#${live.id})`);
  expect(container.querySelector("polyline")).toHaveAttribute("stroke", `url(#${saved.id})`);
  expect(stage.querySelector('polyline[stroke="#9ef5ff"]')).toHaveAttribute(
    "vector-effect",
    "non-scaling-stroke",
  );
  expect(stage.querySelector('circle[fill="#ffe496"]')).not.toBeNull();
  refresh("draw", pts, false, false, 0.025);
  expect(stage.querySelector("[data-river-draft] polyline")).toHaveAttribute(
    "stroke",
    `url(#${live.id})`,
  );
});

it("keeps separate drag previews disconnected from the previous river", async () => {
  const { stage, pointer, refresh } = setup("draw", mapSurface());
  refresh(
    "draw",
    [
      [0, 0.25],
      [0.25, 0.25],
    ],
    false,
    false,
    0.025,
  );
  const line = () => stage.querySelector("[data-river-draft] polyline");
  pointer("down", 200, 120);
  expect(line()).toHaveAttribute("points", "0,160 240,160");
  pointer("move", 320, 120);
  await waitFor(() => expect(line()).toHaveAttribute("points", "480,320 720,320"));
  expect(line()).toHaveAttribute("stroke-width", "16");
  expect(stage.querySelector('[points="0,160 240,160"]')).not.toBeNull();
  pointer("up", 320, 120);
});

it("routes pinch, pan, wheel and camera controls to the main map without leaving paint behind", () => {
  const surface = mapSurface();
  const { stage, pointer, onStroke, onCommit } = setup("lake", surface);
  const { setView, zoomBy, fit } = surface.api.current;
  pointer("down", 80, 40);
  pointer("down", 200, 40, 2);
  pointer("move", 320, 40, 2);
  expect(setView).toHaveBeenLastCalledWith({ x: -160, y: -20, k: 1 });
  pointer("up", 320, 40, 2);
  pointer("up", 80, 40);
  const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
  press("Pan map");
  pointer("down", 80, 40);
  pointer("move", 160, 80);
  pointer("up", 160, 80);
  expect(setView).toHaveBeenLastCalledWith({ x: 40, y: 100, k: 0.5 });
  fireEvent.wheel(stage, { clientX: 90, clientY: 162, deltaY: -100 });
  const wheel = setView.mock.lastCall![0];
  expect(wheel.k).toBeGreaterThan(surface.view.k);
  expect(wheel.x + wheel.k * 240).toBeCloseTo(80);
  expect(wheel.y + wheel.k * 160).toBeCloseTo(140);
  press("Zoom in");
  press("Zoom out");
  press("Fit map");
  expect(zoomBy.mock.calls).toEqual([[1.6], [1 / 1.6]]);
  expect(fit).toHaveBeenCalledOnce();
  expect(onStroke).not.toHaveBeenCalled();
  expect(onCommit).not.toHaveBeenCalled();
});

it("shows transparent live relief in map coordinates and restores it after 3D preview", async () => {
  const { stage, pointer, refresh, onCommit } = setup("brush", mapSurface());
  const ctx = stage.querySelector("canvas")!.getContext("2d")!;
  const pixels = () => vi.mocked(ctx.putImageData).mock.lastCall![0].data;
  expect(pixels().some(Boolean)).toBe(false);
  pointer("down", 80, 40);
  await waitFor(() => expect(pixels().some(Boolean)).toBe(true));
  pointer("up", 80, 40);
  const heights = onCommit.mock.lastCall![0];
  expect(heights[10 * 80 + 20]).toBeGreaterThan(350);
  expect(heights[20 * 80 + 40]).toBe(350);
  refresh("brush", [], true);
  expect(pixels().some(Boolean)).toBe(true);
  refresh("brush");
  expect(pixels().some(Boolean)).toBe(false);
});
