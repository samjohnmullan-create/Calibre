import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { AtlasBuildToolbar } from "@/components/ek/atlas/AtlasBuildToolbar";

afterEach(cleanup);
it("keeps Render outside the scrolling editing tools and only opens the review", () => {
  const onRender = vi.fn();
  render(<AtlasBuildToolbar onRender={onRender} disabled={false}><button>River</button><button>Stamps</button></AtlasBuildToolbar>);
  const action = screen.getByRole("button", { name: "Render map" });
  const tools = screen.getByRole("group", { name: "Map editing tools" });
  expect(tools).toHaveClass("overflow-x-auto");
  expect(tools.contains(action)).toBe(false);
  expect(tools.contains(screen.getByRole("button", { name: "River" }))).toBe(true);
  expect(onRender).not.toHaveBeenCalled();
  fireEvent.click(action);
  expect(onRender).toHaveBeenCalledOnce();
});
it("keeps the render entry visible but disabled when the map is not ready", () => {
  const onRender = vi.fn();
  render(<AtlasBuildToolbar onRender={onRender} disabled disabledReason="Draw and save a landmass first."><button>Draw</button></AtlasBuildToolbar>);
  const action = screen.getByRole("button", { name: "Render map" });
  expect(action).toBeDisabled();
  expect(action).toHaveAttribute("title", "Draw and save a landmass first.");
  fireEvent.click(action);
  expect(onRender).not.toHaveBeenCalled();
});
