import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { AtlasStampStudio } from "@/components/ek/atlas/AtlasStampStudio";
import type { Feature, MapRow } from "@/lib/ek/api";
import {
  stampIcon,
  stampImage,
  stampInfo,
  stampKinds,
  type StampPlacement,
} from "@/lib/ek/atlas-stamps";

const map = {
  id: "m",
  name: "Annwn",
  project_id: "p",
  image_path: "p/world.webp",
  width: 1000,
  height: 500,
} as MapRow;
const button = (name: string) => screen.getByRole("button", { name });
const click = (name: string) => fireEvent.click(button(name));
const save = "Save stamps";
beforeEach(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(1_000);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(500);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
function setup(existing: Feature[] = []) {
  const onSave = vi.fn<(items: StampPlacement[]) => Promise<void>>().mockResolvedValue(undefined);
  const onClose = vi.fn();
  function view(m: MapRow) {
    return (
      <AtlasStampStudio
        map={m}
        imageUrl="signed"
        under={<span>Coast</span>}
        existing={existing}
        onSave={onSave}
        onClose={onClose}
      />
    );
  }
  const { rerender } = render(view(map));
  const area = screen.getByRole("application", { name: "Stamp placement map" });
  const stage = area.firstElementChild as HTMLElement;
  stage.setPointerCapture = vi.fn();
  function pointer(kind: string, x: number, id = 1) {
    fireEvent(
      stage,
      Object.assign(new MouseEvent("pointer" + kind, { bubbles: true, clientX: x, clientY: 250 }), {
        pointerId: id,
        pointerType: "touch",
      }),
    );
  }
  function tap(x: number) {
    pointer("down", x);
    pointer("up", x);
  }
  function icons() {
    return Array.from(stage.querySelectorAll("image")).map((i) => i.getAttribute("href"));
  }
  return {
    tap,
    pointer,
    stage,
    area,
    icons,
    onSave,
    onClose,
    refresh: (patch: Partial<MapRow>) => rerender(view({ ...map, ...patch })),
  };
}
it("places random variants on rapid taps, supports locked variations and saves only the new stamps", async () => {
  const prior = {
    style: { icon: stampIcon("rocks", 2), marker_scale: 2 },
    geometry: [[0.06, 0.3]],
  } as Feature;
  const { tap, icons, onSave, onClose } = setup([prior]);
  expect(screen.getByText("Coast")).toBeVisible();
  expect(icons()).toEqual([stampImage(prior.style.icon)]);
  expect(button("Random")).toHaveAttribute("aria-pressed", "true");
  expect(button(save)).toBeDisabled();
  tap(500);
  tap(595);
  tap(690);
  const random = icons();
  expect(random).toHaveLength(4);
  expect(random[1]).not.toEqual(random[2]);
  expect(random[2]).not.toEqual(random[3]);
  click("Cave");
  click("Variation 3");
  fireEvent.change(screen.getByRole("slider", { name: "Stamp size" }), {
    target: { value: "1.7" },
  });
  tap(405);
  tap(310);
  const cave = stampIcon("cave", 2);
  expect(icons().slice(-2)).toEqual([stampImage(cave), stampImage(cave)]);
  click("Undo stamp");
  expect(icons()).toHaveLength(5);
  click("Redo stamp");
  expect(icons()).toHaveLength(6);
  expect(onSave).not.toHaveBeenCalled();
  click(save);
  await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
  const items = onSave.mock.calls[0][0];
  expect(items).toHaveLength(5);
  expect(items.map((i) => stampImage(i.icon))).toEqual(icons().slice(1));
  expect(items[0].point).toEqual([0.5, 0.5]);
  expect(items[3]).toEqual({ point: [0.4, 0.5], icon: cave, scale: 1.7 });
});
it("allows panning and pinch zoom, and rejects cancelled or off-map taps", () => {
  const { tap, pointer, icons } = setup();
  tap(0);
  pointer("down", 500);
  pointer("cancel", 500);
  pointer("down", 500);
  pointer("move", 590);
  pointer("up", 590);
  pointer("down", 500);
  pointer("down", 650, 2);
  pointer("move", 700, 2);
  pointer("up", 700, 2);
  pointer("up", 500);
  expect(icons()).toHaveLength(0);
  click("Fit map");
  tap(500);
  click("Undo stamp");
  expect(icons()).toHaveLength(0);
  tap(250);
  expect(button("Redo stamp")).toBeDisabled();
});
it("keeps an unsaved draft after a failed batch and blocks stale artwork", async () => {
  const { refresh, tap, icons, onSave, onClose } = setup();
  tap(500);
  const placed = icons();
  onSave.mockRejectedValueOnce(new Error("Layer changed"));
  click(save);
  expect(await screen.findByRole("alert")).toHaveTextContent("Layer changed");
  expect(icons()).toEqual(placed);
  expect(button(save)).toBeEnabled();
  refresh({ image_path: "new" });
  expect(button(save)).toBeDisabled();
  expect(screen.getByRole("alert")).toHaveTextContent("The map changed");
  vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
  click("Close");
  expect(onClose).not.toHaveBeenCalled();
  click("Close");
  expect(onClose).toHaveBeenCalledOnce();
});
it("supports keyboard placement and blocks duplicate submissions while saving", async () => {
  const { area, onSave, onClose } = setup();
  let finish!: () => void;
  onSave.mockReturnValueOnce(
    new Promise<void>((resolve) => {
      finish = resolve;
    }),
  );
  click("Grove");
  click("Variation 4");
  fireEvent.keyDown(area, { key: "ArrowRight" });
  fireEvent.keyDown(area, { key: "Enter" });
  click(save);
  expect(button("Saving…")).toBeDisabled();
  click("Close");
  expect(onClose).not.toHaveBeenCalled();
  expect(onSave).toHaveBeenCalledExactlyOnceWith([
    { point: [0.51, 0.5], icon: stampIcon("grove", 3), scale: 1 },
  ]);
  finish();
  await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
});
it("switches the stamp preview and new artwork between overhead and angled without changing old placements", async () => {
  const { tap, icons, stage, onSave, onClose } = setup();
  const preview = () => button("Variation 2").querySelector("img")!.getAttribute("src");
  expect(button("Overhead")).toHaveAttribute("aria-pressed", "true");
  click("Rocks");
  click("Variation 2");
  const overhead = stampImage(stampIcon("rocks", 1, "overhead"));
  expect(preview()).toEqual(overhead);
  tap(500);
  click("Angled");
  expect(button("Angled")).toHaveAttribute("aria-pressed", "true");
  const angled = stampImage(stampIcon("rocks", 1, "angled"));
  expect(angled).not.toEqual(overhead);
  expect(preview()).toEqual(angled);
  fireEvent(
    stage,
    Object.assign(new MouseEvent("pointermove", { bubbles: true, clientX: 595, clientY: 250 }), {
      pointerId: 3,
      pointerType: "mouse",
    }),
  );
  expect(icons()).toEqual([overhead, angled]);
  tap(595);
  tap(690);
  expect(icons()).toEqual([overhead, angled, angled]);
  click("Random");
  tap(405);
  tap(310);
  const current = icons();
  expect(current[3]).not.toEqual(current[2]);
  expect(current[4]).not.toEqual(current[3]);
  click("Overhead");
  expect(icons()).toEqual(current);
  click(save);
  await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
  expect(onSave.mock.calls[0][0].map((i) => stampImage(i.icon))).toEqual(current);
});
it("keeps the stamp centred and the icon size constant when zooming", () => {
  const { tap, stage, icons } = setup();
  tap(500);
  const original = icons();
  const width = () => Number(stage.querySelector("image")!.getAttribute("width"));
  const centre = () => Number(stage.querySelector("image")!.getAttribute("x")) + width() / 2;
  const initial = width();
  expect(centre()).toBeCloseTo(500);
  click("Zoom in");
  expect(width() * 1.5).toBeCloseTo(initial);
  expect(centre()).toBeCloseTo(500);
  expect(icons()).toEqual(original);
});

it("browses all 24 new families and offers four labelled top-down images for each", () => {
  setup();
  click("Angled");
  for (const group of ["biomes", "fantasy"] as const) {
    click(group === "biomes" ? "Biomes" : "Fantasy");
    expect(screen.queryByRole("group", { name: "Stamp view" })).toBeNull();
    const kinds = within(screen.getByRole("group", { name: "Stamp type" })).getAllByRole("button");
    const entries = stampKinds.filter((entry) => entry.group === group);
    expect(kinds).toHaveLength(12);
    const list = within(screen.getByRole("group", { name: "Stamp variation" }));
    for (const [index, { id, name }] of entries.entries()) {
      const tile = kinds[index];
      expect(tile).toHaveAccessibleName(name);
      expect(tile.querySelector("img")).toHaveAttribute("src", stampImage(stampIcon(id, 0)));
      fireEvent.click(tile);
      expect(tile).toHaveAttribute("aria-pressed", "true");
      const variants = list.getAllByRole("button").slice(1);
      expect(variants).toHaveLength(4);
      variants.forEach((choice, n) => {
        const info = stampInfo(stampIcon(id, n, "overhead"))!;
        expect(choice).toHaveAttribute("title", info.label);
        expect(choice.querySelector("img")).toHaveAttribute("src", info.image);
      });
    }
  }
});

it("retains terrain angle, locked choices, size and pending placements across collections", async () => {
  const { tap, icons, onSave, onClose } = setup();
  click("Angled");
  click("Grove");
  click("Variation 2");
  tap(405);
  click("Biomes");
  click("Dunes");
  click("Variation 4");
  fireEvent.change(screen.getByRole("slider", { name: "Stamp size" }), {
    target: { value: "1.5" },
  });
  tap(500);
  click("Fantasy");
  click("Crystals");
  expect(button("Random")).toHaveAttribute("aria-pressed", "true");
  click("Variation 3");
  tap(595);
  const expected = [
    stampIcon("grove", 1, "angled"),
    stampIcon("dunes", 3),
    stampIcon("crystals", 2),
  ];
  expect(icons()).toEqual(expected.map(stampImage));
  click("Terrain");
  expect(button("Angled")).toHaveAttribute("aria-pressed", "true");
  expect(button("Grove")).toHaveAttribute("aria-pressed", "true");
  expect(button("Variation 2")).toHaveAttribute("aria-pressed", "true");
  click("Biomes");
  expect(button("Dunes")).toHaveAttribute("aria-pressed", "true");
  expect(button("Variation 4")).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByText(stampInfo(expected[1])!.label)).toBeVisible();
  tap(690);
  click(save);
  await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
  const batch = onSave.mock.calls[0][0];
  expect(batch.map((item) => item.icon)).toEqual([...expected, expected[1]]);
  expect(batch.map((item) => item.scale)).toEqual([1, 1.5, 1.5, 1.5]);
});
