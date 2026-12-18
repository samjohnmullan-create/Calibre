import { useState } from "react";
import { cleanup, fireEvent, render, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { DrawCanvas } from "@/components/ek/atlas/DrawCanvas";
import { drawLandSchema, landDigest, type DrawLand } from "@/lib/ek/atlas-drawing";
import * as terrain from "@/lib/ek/atlas-textures";
import { pointInPolygon } from "@/lib/ek/geometry";
import { polygonArea } from "@/lib/ek/landmass";

const continent: DrawLand = {
  id: "dc2516d4-7a72-4312-baec-8cbd2563c542",
  name: "First",
  ring: [
    [0.1, 0.2],
    [0.5, 0.2],
    [0.5, 0.8],
    [0.1, 0.8],
  ],
  strokes: [],
};

const painted: DrawLand = {
  ...continent,
  loreId: "bf05f2f0-ef87-453e-aef2-4e0b43ba29fa",
  strokes: [
    {
      brush: "forest",
      width: 0.07,
      points: [
        [0.2, 0.4],
        [0.44, 0.4],
      ],
    },
  ],
};

beforeEach(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  vi.spyOn(Element.prototype, "clientWidth", "get").mockReturnValue(1012);
  vi.spyOn(Element.prototype, "clientHeight", "get").mockReturnValue(512);
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function setup(
  seed: DrawLand[] = [],
  lock = false,
  disabled = false,
  startPainting = false,
  finished = false,
  spanKm?: number,
) {
  const update = vi.fn(),
    draft = vi.fn();
  function Harness() {
    const [lands, setLands] = useState(seed),
      [id, setId] = useState<string | null>(seed[0]?.id ?? null);
    return (
      <DrawCanvas
        startPainting={startPainting}
        spanKm={spanKm}
        lands={lands}
        onChange={(next) => {
          setLands(next);
          update(next);
        }}
        selected={id}
        onSelect={setId}
        imageUrl={finished ? "/finished.webp" : null}
        rendered={finished ? { [seed[0].id]: landDigest(seed[0]) } : {}}
        lockedIds={new Set(lock ? [continent.id] : [])}
        disabled={disabled}
        onDraft={draft}
      />
    );
  }
  const ui = render(<Harness />);
  const surface = ui.getByRole("application");
  surface.setPointerCapture = vi.fn();
  function send(name: string, x: number, y: number, id = 1) {
    fireEvent(
      surface,
      Object.assign(
        new MouseEvent("pointer" + name, { bubbles: true, clientX: x + 6, clientY: y + 6 }),
        { pointerId: id, pointerType: "touch" },
      ),
    );
  }
  const tap = (x: number, y: number) => {
    send("down", x, y);
    send("up", x, y);
  };
  const click = (name: string) => fireEvent.click(ui.getByRole("button", { name }));
  const latest = (): DrawLand[] => update.mock.calls.at(-1)![0];
  return { ...ui, update, draft, send, tap, click, latest };
}

it("measures the 2:1 canvas and terrain brush in map units independently of zoom", () => {
  const { click, getByLabelText, getByText, queryByText, send, update, latest } =
    setup([continent], false, false, false, false, 1000);
  expect(getByLabelText("Grid")).toHaveAttribute("aria-pressed", "true");
  expect(getByText("Land 400 km × 300 km")).toBeInTheDocument();
  click("Round");
  expect(getByLabelText("Land brush size")).toHaveAttribute("aria-valuetext", "70 km");
  const first = getByText(/^Square .*equator$/).textContent;
  for (let i = 0; i < 4; i++) click("Zoom in");
  expect(getByText(/^Square .*equator$/).textContent).not.toBe(first);
  expect(getByLabelText("Land brush size")).toHaveAttribute("aria-valuetext", "70 km");
  click("Fit world");
  click("Terrain");
  expect(getByLabelText("Brush width")).toHaveAttribute("aria-valuetext", "20 km");
  send("down", 200, 200);
  send("move", 300, 300);
  expect(getByText("Stroke ≈ 120 km × 120 km")).toBeInTheDocument();
  expect(update).not.toHaveBeenCalled();
  send("up", 300, 300);
  click("Grid");
  expect(queryByText(/^Square /)).toBeNull();
  expect(queryByText(/^Stroke ≈/)).toBeNull();
  expect(update).toHaveBeenCalledOnce();
  expect(latest()[0].strokes[0].width).toBe(0.04);
});

it("shows a relative grid without inventing a width for an unscaled map", () => {
  const { getByText, getByLabelText } = setup();
  expect(getByText(/% of map width$/)).toBeInTheDocument();
  expect(getByLabelText("Land brush size")).toHaveAttribute("aria-valuetext", "14%");
});

it("starts with Coast and stamps an island on a single touch, with redo preserving identity", () => {
  const { tap, update, latest, click, getByRole } = setup();
  expect(getByRole("button", { name: "Land" })).toHaveAttribute("aria-pressed", "true");
  expect(getByRole("button", { name: "Coast" })).toHaveAttribute("aria-pressed", "true");
  const size = getByRole("slider", { name: "Land brush size" });
  expect(size).toHaveValue("14");
  expect(size).toHaveAttribute("min", "1");
  expect(size).toHaveAttribute("max", "36");
  tap(300, 250);
  expect(update).toHaveBeenCalledOnce();
  const first = latest();
  expect(first).toHaveLength(1);
  expect(drawLandSchema.safeParse(first[0]).success).toBe(true);
  expect(pointInPolygon([0.3, 0.5], first[0].ring)).toBe(true);
  click("Undo");
  expect(latest()).toEqual([]);
  click("Redo");
  expect(latest()).toEqual(first);
});

it("joins a new stroke to the existing coast, leaving a distant island separate", () => {
  const { send, tap, latest, update, draft, click } = setup();
  send("down", 100, 250);
  send("move", 250, 250);
  expect(update).not.toHaveBeenCalled();
  expect(draft).toHaveBeenLastCalledWith(true);
  send("up", 400, 250);
  expect(draft).toHaveBeenLastCalledWith(false);
  expect(update).toHaveBeenCalledOnce();
  const start = latest()[0];
  expect(pointInPolygon([0.2, 0.5], start.ring)).toBe(true);
  expect(pointInPolygon([0.55, 0.5], start.ring)).toBe(false);
  send("down", 350, 250);
  send("move", 500, 250);
  send("up", 600, 250);
  const joined = latest();
  expect(joined).toHaveLength(1);
  expect(joined[0].id).toBe(start.id);
  expect(pointInPolygon([0.2, 0.5], joined[0].ring)).toBe(true);
  expect(pointInPolygon([0.55, 0.5], joined[0].ring)).toBe(true);
  tap(850, 150);
  expect(latest()).toHaveLength(2);
  expect(new Set(latest().map((l) => l.id)).size).toBe(2);
  expect(latest().some((l) => pointInPolygon([0.85, 0.3], l.ring))).toBe(true);
  click("Undo");
  expect(latest()).toEqual(joined);
});

it("allows deliberate brush size and shape changes", () => {
  const { click, tap, getByRole, latest } = setup();
  const size = getByRole("slider", { name: "Land brush size" });
  click("Round");
  fireEvent.change(size, { target: { value: "6" } });
  tap(200, 250);
  const small = latest()[0];
  click("Rugged");
  expect(getByRole("button", { name: "Rugged" })).toHaveAttribute("aria-pressed", "true");
  fireEvent.change(size, { target: { value: "24" } });
  tap(700, 250);
  const large = latest().find((l) => l.id !== small.id)!;
  expect(drawLandSchema.safeParse(large).success).toBe(true);
  expect(polygonArea(large.ring)).toBeGreaterThan(polygonArea(small.ring) * 4);
});

it("fills the interior of a closed brush loop in one action", () => {
  const { send, update, latest } = setup();
  send("down", 100, 100);
  send("move", 500, 100);
  send("move", 500, 400);
  send("move", 100, 400);
  send("up", 100, 100);
  expect(update).toHaveBeenCalledOnce();
  expect(latest()).toHaveLength(1);
  expect(pointInPolygon([0.3, 0.5], latest()[0].ring)).toBe(true);
});

it("reopens in Land and keeps terrain and linked lore when extending the shore", () => {
  const { send, getByRole, latest } = setup([painted]);
  expect(getByRole("button", { name: "Land" })).toHaveAttribute("aria-pressed", "true");
  send("down", 490, 250);
  send("move", 550, 250);
  send("up", 600, 250);
  expect(latest()).toHaveLength(1);
  expect(latest()[0]).toMatchObject({
    id: painted.id,
    name: painted.name,
    loreId: painted.loreId,
    strokes: painted.strokes,
  });
  expect(pointInPolygon([0.55, 0.5], latest()[0].ring)).toBe(true);
});

it("cuts a bay from the coast and reverts the change on undo", () => {
  const { send, click, latest } = setup([continent]);
  click("Water");
  send("down", 300, 60);
  send("move", 300, 140);
  send("up", 300, 200);
  expect(latest()).toHaveLength(1);
  expect(pointInPolygon([0.3, 0.3], latest()[0].ring)).toBe(false);
  expect(pointInPolygon([0.3, 0.7], latest()[0].ring)).toBe(true);
  click("Undo");
  expect(latest()).toEqual([continent]);
});

it("splits one continent with a water stroke, then undoes and redoes the whole split", () => {
  const { send, click, latest, update } = setup([painted]);
  click("Water");
  send("down", 350, 50);
  send("move", 350, 250);
  send("up", 350, 450);
  expect(update).toHaveBeenCalledOnce();
  const split = latest();
  expect(split).toHaveLength(2);
  expect(new Set(split.map((l) => l.id)).size).toBe(2);
  const linked = split.filter((l) => l.loreId === painted.loreId);
  expect(linked).toHaveLength(1);
  expect(linked[0]).toMatchObject({ id: painted.id, name: painted.name });
  expect(pointInPolygon([0.2, 0.5], linked[0].ring)).toBe(true);
  for (const piece of split) expect(piece.strokes).toEqual(painted.strokes);
  expect(split.every((l) => drawLandSchema.safeParse(l).success)).toBe(true);
  expect(split.some((l) => pointInPolygon([0.2, 0.5], l.ring))).toBe(true);
  expect(split.some((l) => pointInPolygon([0.4, 0.5], l.ring))).toBe(true);
  expect(split.some((l) => pointInPolygon([0.35, 0.5], l.ring))).toBe(false);
  click("Undo");
  expect(latest()).toEqual([painted]);
  click("Redo");
  expect(latest()).toEqual(split);
});
it("keeps an unfinished point outline out of saved land until closed", () => {
  const { tap, click, draft, latest, update } = setup();
  click("Points");
  tap(100, 100);
  tap(500, 100);
  tap(500, 400);
  expect(draft).toHaveBeenLastCalledWith(true);
  expect(update).not.toHaveBeenCalled();
  click("Undo");
  click("Redo");
  tap(100, 100);
  expect(draft).toHaveBeenLastCalledWith(false);
  expect(latest()[0].ring).toHaveLength(3);
});
it("supports adding, dragging, and removing coastline handles", () => {
  const { send, tap, latest, click } = setup([continent]);
  click("Edit");
  tap(300, 100);
  expect(latest()[0].ring).toHaveLength(5);
  send("down", 300, 100);
  send("move", 300, 50);
  send("up", 300, 50);
  expect(latest()[0].ring[1]).toEqual([0.3, 0.1]);
  click("Remove point");
  expect(latest()[0].ring).toEqual(continent.ring);
});
it("protects locked coasts while allowing brushes and the eraser", () => {
  const { queryByLabelText, tap, send, click, latest, getByLabelText, update } = setup(
    [continent],
    true,
  );
  tap(500, 250);
  click("Water");
  tap(500, 250);
  expect(update).not.toHaveBeenCalled();
  click("Edit");
  expect(queryByLabelText("Delete continent")).toBeDisabled();
  expect(queryByLabelText("Coast roughness")).toBeNull();
  click("Terrain");
  click("Choose terrain");
  click("Forest");
  fireEvent.change(getByLabelText("Brush width"), { target: { value: 12 } });
  send("down", 200, 200);
  send("move", 300, 300);
  send("up", 400, 250);
  expect(latest()[0].strokes[0]).toMatchObject({
    brush: "forest",
    texture: true,
    width: 0.12,
    points: [
      [0.2, 0.4],
      [0.3, 0.6],
      [0.4, 0.5],
    ],
  });
  click("Eraser");
  tap(300, 300);
  expect(latest()[0].strokes[1].brush).toBe("erase");
  expect(latest()[0].strokes[1]).not.toHaveProperty("texture");
  click("Undo");
  expect(latest()[0].strokes).toHaveLength(1);
  expect(latest()[0].ring).toEqual(continent.ring);
});
it("opens Textures on drawn land, searches 32 materials and preserves older strokes", () => {
  const { click, getByRole, queryByRole, latest, tap } = setup([painted], false, false, true);
  expect(getByRole("button", { name: "Terrain" })).toHaveAttribute("aria-pressed", "true");
  expect(queryByRole("button", { name: "Colour" })).toBeNull();
  click("Choose terrain");
  const palette = within(getByRole("dialog", { name: "Terrain textures" }));
  const textures = palette.getAllByRole("button");
  expect(textures).toHaveLength(32);
  const samples = new Set(
    textures.map((choice) => choice.querySelector("span")?.style.backgroundImage),
  );
  expect(samples.size).toBe(32);
  for (const sample of samples) expect(sample).toContain("/atlas-textures/");
  const search = palette.getByRole("searchbox");
  fireEvent.change(search, { target: { value: "red sand" } });
  expect(palette.getAllByRole("button")).toHaveLength(1);
  click("Red sand");
  expect(queryByRole("dialog")).toBeNull();
  tap(200, 200);
  const textured = latest()[0];
  expect(textured.strokes[0]).toEqual(painted.strokes[0]);
  expect(textured.strokes[1]).toMatchObject({ brush: "redsand", texture: true });
  expect(textured.strokes[1]).not.toHaveProperty("tip");
  const tip = getByRole("combobox", { name: "Brush tip" });
  fireEvent.change(tip, { target: { value: "scatter" } });
  click("Choose terrain");
  click("Heather");
  tap(400, 250);
  const mixed = latest()[0];
  expect(mixed.strokes[2]).toEqual({
    brush: "heather",
    points: [[0.4, 0.5]],
    width: 0.04,
    texture: true,
    tip: "scatter",
  });
  expect(drawLandSchema.parse(mixed).strokes).toEqual(mixed.strokes);
  click("Undo");
  expect(latest()[0]).toEqual(textured);
  click("Redo");
  expect(latest()[0]).toEqual(mixed);
  click("Eraser");
  expect(tip).toBeDisabled();
  tap(300, 300);
  expect(latest()[0].strokes[3]).toEqual({ brush: "erase", width: 0.04, points: [[0.3, 0.6]] });
  click("Choose terrain");
  click("Cobblestone");
  expect(tip).toBeEnabled();
  fireEvent.change(tip, { target: { value: "crisp" } });
  tap(300, 300);
  expect(latest()[0].strokes[4]).toMatchObject({
    brush: "cobblestone",
    texture: true,
    tip: "crisp",
  });
});
it("confines active paint to the preview until release and discards it on pinch", () => {
  const render = vi.spyOn(terrain, "renderTerrain").mockImplementation(() => {});
  const paint = vi.spyOn(terrain, "paintTerrainStroke").mockImplementation(() => {});
  const ctx = { clearRect: vi.fn() } as unknown as CanvasRenderingContext2D;
  vi.mocked(HTMLCanvasElement.prototype.getContext).mockReturnValue(ctx);
  const { click, getByRole, send, update } = setup([continent]);
  click("Terrain");
  const surface = getByRole("application");
  const [base, preview] = surface.querySelectorAll("canvas");
  expect(preview).not.toBeVisible();
  render.mockClear();
  send("down", 200, 220);
  send("move", 300, 300);
  expect(paint).toHaveBeenLastCalledWith(
    ctx,
    continent,
    expect.objectContaining({ brush: "mountain", texture: true }),
    expect.any(Map),
  );
  expect(render).not.toHaveBeenCalled();
  expect(base).toBeVisible();
  expect(preview).toBeVisible();
  expect(getByRole("button", { name: "Choose terrain" })).toBeDisabled();
  send("down", 400, 220, 2);
  send("up", 400, 220, 2);
  send("up", 300, 300);
  expect(preview).not.toBeVisible();
  expect(update).not.toHaveBeenCalled();
  expect(render).not.toHaveBeenCalled();
});
it("does not draw with a second finger, on cancellation, or when editing is disabled", () => {
  const { send, update } = setup();
  send("down", 200, 200);
  send("move", 400, 200);
  send("move", 400, 400);
  send("down", 500, 100, 2);
  send("move", 700, 100, 2);
  send("up", 700, 100, 2);
  send("up", 200, 200);
  send("down", 300, 200);
  send("move", 400, 200);
  send("move", 400, 400);
  send("cancel", 300, 200);
  expect(update).not.toHaveBeenCalled();
  cleanup();
  const frozen = setup([], false, true);
  frozen.send("down", 200, 200);
  frozen.send("move", 400, 200);
  frozen.send("move", 400, 400);
  frozen.send("up", 200, 200);
  expect(frozen.update).not.toHaveBeenCalled();
});
it("prevents saving overlapping land", () => {
  const { tap, click, update, getByRole } = setup([continent]);
  click("Points");
  tap(300, 300);
  tap(700, 300);
  tap(700, 450);
  tap(300, 450);
  click("Finish outline");
  expect(update).not.toHaveBeenCalled();
  expect(getByRole("alert").textContent).toContain("First");
});

it("adjusts feather independently of width and keeps the settings on undo and redo", () => {
  const { click, send, tap, latest, getByLabelText, queryByLabelText, update } = setup([continent]);
  expect(queryByLabelText("Feather")).toBeNull();
  click("Terrain");
  const slider = getByLabelText("Feather");
  const tip = getByLabelText("Brush tip");
  const change = (value: number) => fireEvent.change(slider, { target: { value } });
  expect(slider).toHaveValue("50");
  expect(slider).toHaveAttribute("min", "0");
  expect(slider).toHaveAttribute("max", "100");
  change(0);
  expect(tip).toHaveValue("crisp");
  tap(200, 200);
  change(72);
  expect(tip).toHaveValue("soft");
  send("down", 300, 200);
  expect(slider).toBeDisabled();
  send("up", 400, 200);
  expect(slider).toBeEnabled();
  fireEvent.change(tip, { target: { value: "scatter" } });
  expect(slider).toHaveValue("0");
  change(100);
  tap(230, 200);
  click("Eraser");
  expect(slider).toHaveValue("0");
  change(35);
  tap(210, 210);
  click("Eraser");
  expect(slider).toHaveValue("100");
  fireEvent.change(tip, { target: { value: "soft" } });
  expect(slider).toHaveValue("72");
  expect(update).toHaveBeenCalledTimes(4);
  const saved = latest()[0];
  expect(saved.strokes).toMatchObject([
    { tip: "crisp", width: 0.04 },
    { feather: 72, width: 0.04 },
    { tip: "scatter", feather: 100, width: 0.04 },
    { brush: "erase", feather: 35, width: 0.04 },
  ]);
  click("Undo");
  expect(latest()[0].strokes).toEqual(saved.strokes.slice(0, 3));
  click("Redo");
  expect(latest()[0]).toEqual(drawLandSchema.parse(JSON.parse(JSON.stringify(saved))));
});

it("previews erasing over finished art on a copy and restores it on cancel", () => {
  const { getByRole, click, send, update, getByLabelText } = setup(
    [painted],
    false,
    false,
    true,
    true,
  );
  click("Eraser");
  fireEvent.change(getByLabelText("Feather"), { target: { value: 85 } });
  const preview = vi.spyOn(terrain, "paintTerrainStroke").mockImplementation(() => {});
  const ctx = { clearRect: vi.fn(), drawImage: vi.fn() } as unknown as CanvasRenderingContext2D;
  vi.mocked(HTMLCanvasElement.prototype.getContext).mockReturnValue(ctx);
  const [base, overlay] = getByRole("application").querySelectorAll("canvas");
  send("down", 200, 220);
  expect(preview).toHaveBeenLastCalledWith(
    ctx,
    painted,
    expect.objectContaining({ brush: "erase", feather: 85 }),
    expect.any(Map),
    true,
  );
  expect(ctx.drawImage).toHaveBeenCalledWith(base, 0, 0);
  expect(base).not.toBeVisible();
  expect(overlay).toBeVisible();
  send("cancel", 200, 220);
  expect(base).toBeVisible();
  expect(overlay).not.toBeVisible();
  expect(update).not.toHaveBeenCalled();
});

it("lets the author reshape, undo and restore rendered land without deleting its identity", () => {
  const { send, click, latest, getByLabelText } = setup([painted], false, false, false, true);
  click("Water");
  send("down", 300, 60);
  send("move", 300, 140);
  send("up", 300, 200);
  expect(latest()[0]).toMatchObject({ id: painted.id, loreId: painted.loreId, strokes: painted.strokes });
  expect(pointInPolygon([0.3, 0.3], latest()[0].ring)).toBe(false);
  click("Undo");
  expect(latest()).toEqual([painted]);
  click("Edit");
  expect(getByLabelText("Delete continent")).toBeDisabled();
  expect(getByLabelText("Coast roughness")).toBeEnabled();
});
