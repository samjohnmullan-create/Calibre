import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { TerrainSculptor, type SculptSource } from "@/components/ek/atlas/TerrainSculptor";
import type { Hydrology } from "@/lib/ek/hydrology";
import type { Feature } from "@/lib/ek/api";
import { cleanModel, heightAt, type ElevationModel } from "@/lib/ek/elevation";
import type { Pt } from "@/lib/ek/geometry";

vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));

// Ten screen pixels per cell, with an offset to exercise pointer positioning on the map.
const width = 80,
  height = 40,
  bounds = { left: 12, top: 24, width: width * 10, height: height * 10 } as DOMRect;
const point = (x: number, y = 19): Pt => [(x + 0.5) / width, (y + 0.5) / height];
const button = (name: string) => screen.getByRole("button", { name });
const click = (name: string) => fireEvent.click(button(name));
const undo = "Undo terrain change",
  redo = "Redo terrain change",
  save = "Save elevation";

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

function setup(overrides: Partial<SculptSource> = {}) {
  const source: SculptSource = {
    width,
    height,
    model: cleanModel({ sourceImagePath: "project/maps/map/v1.png", lowlandM: 100 }),
    basis: "terrain1",
    waterBasis: "water1",
    land: new Uint8Array(width * height).fill(1),
    spanKm: 10,
    features: [],
    rivers: [],
    ...overrides,
  };
  const onSave = vi
    .fn<
      (
        model: ElevationModel,
        basis: SculptSource,
        added?: Hydrology["rivers"],
        terrainChanged?: boolean,
      ) => Promise<void>
    >()
    .mockResolvedValue(undefined);
  const onClose = vi.fn();
  const view = (s: SculptSource) => (
    <TerrainSculptor name="Annwn" source={s} problem="" onSave={onSave} onClose={onClose} />
  );
  const { rerender } = render(view(source));
  const canvas = screen.getByRole("application", { name: "Terrain sculpting canvas" });
  const elevation = screen.getByLabelText("Elevation at brush");
  canvas.setPointerCapture = vi.fn();
  function pointer(type: string, x: number, y = 19, id = 1) {
    fireEvent(
      canvas,
      Object.assign(
        new MouseEvent("pointer" + type, {
          bubbles: true,
          clientX: bounds.left + 10 * x + 5,
          clientY: bounds.top + 10 * y + 5,
        }),
        { pointerId: id, pointerType: "touch" },
      ),
    );
  }
  function tap(x: number) {
    pointer("down", x);
    pointer("up", x);
  }
  const refresh = (patch: Partial<SculptSource>) => rerender(view({ ...source, ...patch }));
  return { canvas, elevation, pointer, tap, source, refresh, onSave, onClose };
}

it("changes grid intervals with zoom while keeping the brush size independent of the camera", () => {
  const { canvas } = setup();
  const grid = button("Scale grid");
  const radius = screen.getByRole("slider", { name: "Radius" });
  expect(grid).toHaveAttribute("aria-pressed", "true");
  expect(grid).toHaveTextContent("1 km × 1 km");
  expect(radius).toHaveAttribute("aria-valuetext", "1.25 km");
  click("Zoom in");
  expect(grid).toHaveTextContent("500 m × 500 m");
  expect(radius).toHaveAttribute("aria-valuetext", "1.25 km");
  expect(canvas.querySelector("[data-paint-grid]")).not.toBeNull();
  click("Scale grid");
  expect(canvas.querySelector("[data-paint-grid]")).toBeNull();
  expect(button(save)).toBeDisabled();
  click("Water");
  expect(screen.getByText(/250 m wide/)).toBeVisible();
  click("River");
  expect(screen.getByText(/40 m wide/)).toBeVisible();
  expect(button("Scale grid")).toHaveAttribute("aria-pressed", "false");
});

it("does not invent a physical scale for uncalibrated terrain", () => {
  const { canvas } = setup({ spanKm: null });
  expect(canvas.querySelector("[data-paint-grid]")).toBeNull();
  expect(screen.getByRole("slider", { name: "Radius" })).toHaveAttribute("aria-valuetext", "10 cells");
});

it("previews a drag live, undoes the entire stroke in one step and saves its restored height profile", async () => {
  const { elevation, pointer, source, onSave, onClose } = setup();
  pointer("move", 15);
  expect(elevation).toHaveTextContent("100 m");
  pointer("down", 15);
  pointer("move", 40);
  await waitFor(() => expect(elevation).toHaveTextContent("600 m"));
  expect(button(undo)).toBeDisabled();
  expect(button(save)).toBeDisabled();
  pointer("up", 60);
  expect(elevation).toHaveTextContent("600 m");
  click(undo);
  expect(elevation).toHaveTextContent("100 m");
  expect(button(undo)).toBeDisabled();
  expect(button(save)).toBeDisabled();
  click(redo);
  expect(elevation).toHaveTextContent("600 m");
  expect(onSave).not.toHaveBeenCalled();
  click(save);
  await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
  expect(onSave).toHaveBeenCalledOnce();
  const [model, basis] = onSave.mock.calls[0];
  expect(basis).toBe(source);
  expect(source.model.sculpt).toBeUndefined();
  for (const x of [15, 28, 40, 55, 60]) expect(heightAt(model, ...point(x))).toBe(600);
  expect(heightAt(model, ...point(75))).toBe(100);
});

it("keeps water fixed and applies a tap to the selected target height", () => {
  const land = new Uint8Array(width * height).fill(1);
  land[19 * width + 40] = 0;
  const { elevation, pointer, tap } = setup({ land });
  tap(40);
  expect(elevation).toHaveTextContent("Water");
  expect(button(undo)).toBeDisabled();
  click("Flatten");
  fireEvent.change(screen.getByRole("spinbutton", { name: /Target elevation/ }), {
    target: { value: "720" },
  });
  tap(39);
  expect(elevation).toHaveTextContent("720 m");
  pointer("move", 40);
  expect(elevation).toHaveTextContent("Water");
  click(undo);
  expect(button(save)).toBeDisabled();
});

it("switches landform brushes, restores a stroke and saves the resulting elevations", async () => {
  const { tap, onSave } = setup();
  const radius = screen.getByRole("slider", { name: "Radius" });
  fireEvent.change(radius, { target: { value: "1" } });
  click("Plateau");
  tap(7);
  click("Crater");
  expect(radius).toHaveValue("3");
  fireEvent.change(radius, { target: { value: "10" } });
  tap(25);
  click("Valley");
  fireEvent.change(screen.getByRole("slider", { name: "Strength" }), { target: { value: "25" } });
  tap(45);
  click("Roughen");
  tap(66);
  click(undo);
  click(redo);
  click(save);
  await waitFor(() => expect(onSave).toHaveBeenCalledOnce());
  const [model] = onSave.mock.calls[0];
  expect(heightAt(model, ...point(7))).toBe(1600);
  expect(heightAt(model, ...point(25))).toBe(50);
  expect(heightAt(model, ...point(32))).toBe(360);
  expect(heightAt(model, ...point(45))).toBe(75);
  expect([63, 64, 65, 66, 67, 68, 69].some((x) => heightAt(model, ...point(x)) !== 100)).toBe(true);
});

it("builds height with repeated taps and drops the redo branch after a new stroke", () => {
  const { tap, elevation } = setup();
  fireEvent.change(screen.getByRole("slider", { name: "Strength" }), { target: { value: "20" } });
  tap(39);
  expect(elevation).toHaveTextContent("300 m");
  tap(39);
  expect(elevation).toHaveTextContent("500 m");
  click(undo);
  expect(elevation).toHaveTextContent("300 m");
  click("Lower");
  tap(39);
  expect(elevation).toHaveTextContent("100 m");
  expect(button(redo)).toBeDisabled();
  expect(button(save)).toBeDisabled();
});

it("discards cancelled strokes and a partial stroke that becomes a pinch gesture", async () => {
  const { elevation, pointer } = setup();
  pointer("down", 15);
  await waitFor(() => expect(elevation).toHaveTextContent("600 m"));
  pointer("cancel", 15);
  expect(elevation).toHaveTextContent("100 m");
  pointer("down", 30);
  pointer("down", 45, 19, 2);
  pointer("move", 55, 19, 2);
  pointer("up", 55, 19, 2);
  pointer("up", 30);
  expect(button("Zoom out")).toBeEnabled();
  expect(button(undo)).toBeDisabled();
  expect(button(save)).toBeDisabled();
});

it("keeps the 3D preview read-only for touch and keyboard input", () => {
  const { canvas, elevation, pointer } = setup();
  click("3D");
  expect(elevation).toHaveTextContent("3D preview");
  expect(canvas.querySelector("[data-paint-grid]")).toBeNull();
  pointer("down", 39);
  pointer("move", 45);
  pointer("up", 45);
  fireEvent.keyDown(canvas, { key: " " });
  expect(button(undo)).toBeDisabled();
  expect(button(save)).toBeDisabled();
  click("Return to editing");
  expect(canvas.querySelector("[data-paint-grid]")).not.toBeNull();
  fireEvent.keyDown(canvas, { key: " " });
  expect(button(undo)).toBeEnabled();
});

it("lifts a painted mountain and carves its existing river as two reversible changes", () => {
  const mountain = {
    id: "362b9a0b-3424-4dc3-8899-83259eee5f99",
    label: "Range",
    kind: "area",
    geometry: [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ],
    style: {
      atlas_draw: {
        version: 1,
        strokes: [{ brush: "mountain", points: [point(39)], width: 0.225 }],
      },
    },
  } as unknown as Feature;
  const { pointer, tap, canvas, elevation } = setup({
    features: [mountain],
    rivers: [{ name: "Whitewater", pts: [point(8), point(68)] }],
  });
  pointer("move", 39);
  click("Lift painted terrain");
  expect(elevation).toHaveTextContent((2500).toLocaleString() + " m");
  expect(button("Lift painted terrain")).toBeDisabled();
  click("Review rivers");
  // Reviewing a course should never apply the previously selected brush.
  tap(25);
  fireEvent.keyDown(canvas, { key: " " });
  expect(screen.getByText(/m uphill/)).toBeVisible();
  click("Carve gorge");
  expect(screen.getByText(/No uphill stretches/)).toBeVisible();
  click(undo);
  expect(screen.getByText(/m uphill/)).toBeVisible();
  click(undo);
  expect(button(save)).toBeDisabled();
});

it("keeps the draft after a save failure and asks before discarding it", async () => {
  const { tap, onSave, onClose, elevation } = setup();
  onSave.mockRejectedValueOnce(new Error("Network unavailable"));
  tap(39);
  click(save);
  expect(await screen.findByRole("alert")).toHaveTextContent("Network unavailable");
  expect(button(save)).toBeEnabled();
  vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
  click("Close");
  expect(onClose).not.toHaveBeenCalled();
  expect(elevation).toHaveTextContent("600 m");
  click("Close");
  expect(onClose).toHaveBeenCalledOnce();
  expect(onSave).toHaveBeenCalledOnce();
});

it("preserves a draft on an equivalent refresh and blocks a save after the water changes", () => {
  const { tap, source, refresh, elevation, onSave } = setup();
  tap(39);
  refresh({ land: source.land.slice() });
  expect(button(save)).toBeEnabled();
  refresh({ waterBasis: "water2" });
  expect(screen.getByRole("alert")).toHaveTextContent(/Reopen the sculptor/);
  expect(elevation).toHaveTextContent("600 m");
  expect(button(save)).toBeDisabled();
  click(save);
  expect(onSave).not.toHaveBeenCalled();
});

it("adds several named rivers with freehand and tap input, undo, and a single save", async () => {
  const { pointer, tap, onSave, onClose } = setup();
  click("River");
  pointer("down", 10);
  pointer("move", 21, 10);
  pointer("up", 40);
  fireEvent.change(screen.getByRole("textbox", { name: "River name" }), {
    target: { value: "Afon" },
  });
  expect(button("Save river")).toBeEnabled();
  click("Another river");
  tap(30);
  expect(button("Save rivers")).toBeDisabled();
  tap(70);
  click("Undo river change");
  expect(button("Save rivers")).toBeDisabled();
  click("Redo river change");
  click("Sculpt");
  click("Save rivers");
  await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
  expect(onSave.mock.calls[0][2]).toEqual([
    { name: "Afon", pts: [point(10), point(21, 10), point(40)], width: 0.008 },
    { name: "", pts: [point(30), point(70)], width: 0.008 },
  ]);
  expect(onSave.mock.calls[0][3]).toBe(false);
});

it("sizes each painted river, extends with taps, and undoes a slider drag in one step", async () => {
  const { pointer, tap, onSave } = setup();
  click("River");
  const size = screen.getByRole("slider", { name: "River size" });
  fireEvent.change(size, { target: { value: "1.2" } });
  expect(screen.getByText(/60 m wide/)).toBeVisible();
  pointer("down", 10);
  pointer("up", 22);
  pointer("down", 22);
  pointer("up", 30);
  tap(50);
  fireEvent.change(screen.getByRole("textbox", { name: "River name" }), {
    target: { value: "North Fork" },
  });
  pointer("down", 15, 30);
  pointer("up", 75, 30);
  expect(button("Save rivers")).toBeEnabled();
  fireEvent.pointerDown(size);
  fireEvent.change(size, { target: { value: "2" } });
  fireEvent.change(size, { target: { value: "3.5" } });
  fireEvent.pointerUp(size);
  click("Undo river change");
  expect(size).toHaveAttribute("aria-valuetext", "1.2% of map height");
  click("Redo river change");
  expect(size).toHaveAttribute("aria-valuetext", "3.5% of map height");
  click("Save rivers");
  await waitFor(() => expect(onSave).toHaveBeenCalledOnce());
  expect(onSave.mock.calls[0][2]).toEqual([
    { name: "North Fork", pts: [point(10), point(22), point(30), point(50)], width: 0.012 },
    { name: "", pts: [point(15, 30), point(75, 30)], width: 0.035 },
  ]);
});

it("routes a single tapped source to water and can undo without altering the ground", () => {
  const land = new Uint8Array(width * height).fill(1);
  for (let y = 0; y < height; y++) land[y * width + 79] = 0;
  const { tap } = setup({ land });
  click("River");
  tap(60);
  expect(button("Save river")).toBeDisabled();
  click("Follow downhill");
  expect(screen.getByText(/river reached water/)).toBeVisible();
  expect(button("Save river")).toBeEnabled();
  click("Undo river change");
  expect(button("Save river")).toBeDisabled();
  click("Clear current river");
  click("Sculpt");
  expect(button(save)).toBeDisabled();
});
