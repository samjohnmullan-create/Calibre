import { useState } from "react";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { DrawCanvas } from "@/components/ek/atlas/DrawCanvas";
import type { DrawLand } from "@/lib/ek/atlas-drawing";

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

function setup(seed: DrawLand[] = [], lock = false, disabled = false) {
  const update = vi.fn(),
    draft = vi.fn();
  function Harness() {
    const [lands, setLands] = useState(seed),
      [id, setId] = useState<string | null>(seed[0]?.id ?? null);
    return (
      <DrawCanvas
        lands={lands}
        onChange={(next) => {
          setLands(next);
          update(next);
        }}
        selected={id}
        onSelect={setId}
        imageUrl={null}
        rendered={{}}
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

it("creates a single closed freehand land, then undoes and restores it", () => {
  const { send, update, latest, click } = setup();
  send("down", 100, 100);
  send("move", 500, 100);
  send("move", 500, 400);
  send("move", 100, 400);
  expect(update).not.toHaveBeenCalled();
  send("up", 100, 100);
  expect(latest()[0].ring).toHaveLength(4);
  click("Undo");
  expect(latest()).toEqual([]);
  click("Redo");
  expect(latest()[0].ring).toHaveLength(4);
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
  const { queryByLabelText, tap, send, click, latest, getByLabelText } = setup([continent], true);
  expect(queryByLabelText("Delete continent")).toBeNull();
  expect(queryByLabelText("Coast roughness")).toBeNull();
  click("Terrain");
  click("Forest");
  fireEvent.change(getByLabelText("Brush width"), { target: { value: 12 } });
  send("down", 200, 200);
  send("move", 300, 300);
  send("up", 400, 250);
  expect(latest()[0].strokes[0]).toMatchObject({
    brush: "forest",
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
  click("Undo");
  expect(latest()[0].strokes).toHaveLength(1);
  expect(latest()[0].ring).toEqual(continent.ring);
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
  const { send, click, update, getByRole } = setup([continent]);
  click("Freehand");
  send("down", 300, 300);
  send("move", 700, 300);
  send("move", 700, 450);
  send("up", 300, 450);
  expect(update).not.toHaveBeenCalled();
  expect(getByRole("alert").textContent).toContain("First");
});
