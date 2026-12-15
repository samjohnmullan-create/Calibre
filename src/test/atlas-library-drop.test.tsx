import { createRef } from "react";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { LibraryPlaceButton } from "@/components/ek/atlas/LibraryPlaceButton";
import { MapViewport, type ViewportApi } from "@/components/ek/atlas/MapViewport";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(document, "elementFromPoint");
});

const entry = {
  id: "church",
  project_id: "world",
  name: "Abbey",
  type: "landmark",
  summary: null,
  tags: [],
  properties: [],
};
function setup() {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  vi.spyOn(Element.prototype, "clientWidth", "get").mockReturnValue(500);
  vi.spyOn(Element.prototype, "clientHeight", "get").mockReturnValue(500);
  const api = createRef<ViewportApi>();
  const onPlace = vi.fn(),
    onDrop = vi.fn();
  const ui = render(
    <>
      <MapViewport W={200} H={100} ref={api} initialView={{ k: 2, x: 25, y: 100 }} />
      <section className="atlas-tool-drawer">
        <LibraryPlaceButton entry={entry} onPlace={onPlace} onDropEntry={onDrop} mapViewport={api}>
          <span data-drag-icon>Thumbnail</span>
          <span>Abbey</span>
        </LibraryPlaceButton>
      </section>
    </>,
  );
  const button = ui.getByRole("button"),
    drawer = button.parentElement!;
  const stage = ui.container.querySelector(".map-stage");
  document.elementFromPoint = (x) => (x < 400 ? stage : button);
  button.setPointerCapture = vi.fn();
  function pointer(
    name: string,
    x: number,
    y: number,
    type = "touch",
    target: HTMLElement = button,
  ) {
    fireEvent(
      target,
      Object.assign(new MouseEvent("pointer" + name, { bubbles: true, clientX: x, clientY: y }), {
        pointerId: 1,
        isPrimary: true,
        pointerType: type,
      }),
    );
  }
  return {
    onDrop,
    onPlace,
    button,
    drawer,
    pointer,
    icon: ui.getByText("Thumbnail"),
    unmount: ui.unmount,
  };
}

it.each(["touch", "mouse"])(
  "drops once from a %s pointer using the current zoom and pan",
  (type) => {
    const { onDrop, onPlace, button, drawer, pointer, icon } = setup();
    pointer("down", 5, 5, type, type === "touch" ? icon : button);
    pointer("move", 225, 150, type);
    expect(drawer).toHaveClass("pointer-events-none");
    expect(onDrop).not.toHaveBeenCalled();
    pointer("up", 225, 150, type);
    fireEvent.click(button);
    expect(drawer).not.toHaveClass("pointer-events-none");
    expect(onDrop).toHaveBeenCalledExactlyOnceWith(entry, [0.5, 0.25]);
    expect(onPlace).not.toHaveBeenCalled();
  },
);

it("ignores covered controls and empty space beside the image", () => {
  const { onDrop, pointer, icon } = setup();
  for (const [x, y] of [
    [405, 150],
    [225, 65],
  ]) {
    pointer("down", 5, 5, "touch", icon);
    pointer("move", x, y);
    pointer("up", x, y);
  }
  expect(onDrop).not.toHaveBeenCalled();
});

it("retains tap placement and leaves touch scrolling over text alone", () => {
  const { onDrop, onPlace, button, pointer, icon } = setup();
  pointer("down", 5, 5);
  expect(button.setPointerCapture).not.toHaveBeenCalled();
  pointer("down", 5, 5, "touch", icon);
  pointer("move", 6, 6);
  pointer("up", 6, 6);
  fireEvent.click(button);
  expect(onDrop).not.toHaveBeenCalled();
  expect(onPlace).toHaveBeenCalledExactlyOnceWith(entry);
});

it("cancels on escape or pointer loss and restores the drawer", () => {
  const { onDrop, pointer, icon, drawer } = setup();
  for (const escape of [true, false]) {
    pointer("down", 5, 5, "touch", icon);
    pointer("move", 225, 150);
    if (escape) fireEvent.keyDown(window, { key: "Escape" });
    else pointer("cancel", 225, 150);
    pointer("up", 225, 150);
    expect(drawer).not.toHaveClass("opacity-0");
  }
  expect(onDrop).not.toHaveBeenCalled();
});
