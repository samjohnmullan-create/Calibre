import { fireEvent, render, screen, cleanup } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MapPin, MousePointer2 } from "lucide-react";
import { CommandDock } from "@/components/ek/atlas/CommandDock";

afterEach(cleanup);
const categories = [{ key: "select" as const, label: "Select", icon: MousePointer2 }, { key: "place" as const, label: "Place", icon: MapPin }];
describe("command dock interactions", () => {
  it("dispatches category selection and collapse independently", () => {
    const choose = vi.fn(), collapse = vi.fn();
    render(<CommandDock categories={categories} group="place" expanded onCategory={choose} onCollapse={collapse} onAction={vi.fn()}>Tools</CommandDock>);
    fireEvent.click(screen.getByRole("button", { name: "Select" }));
    expect(choose).toHaveBeenCalledWith("select");
    fireEvent.click(screen.getByRole("button", { name: "Minimise tools" }));
    expect(collapse).toHaveBeenCalledTimes(1);
  });
  it("dispatches minimisation only for an editing action, not selectors", () => {
    const action = vi.fn();
    render(<CommandDock categories={categories} group="place" expanded onCategory={vi.fn()} onCollapse={vi.fn()} onAction={action}><button data-map-action>Place fauna</button><button>Choose layer</button></CommandDock>);
    fireEvent.click(screen.getByText("Choose layer"));
    expect(action).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText("Place fauna"));
    expect(action).toHaveBeenCalledTimes(1);
  });
});