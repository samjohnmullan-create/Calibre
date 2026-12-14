import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { LoreWorkspaceFooter, LoreWorkspaceNav } from "@/components/ek/LoreWorkspaceNav";
import { loreWorkspacePages } from "@/lib/ek/lore-workspace";

const pages = loreWorkspacePages(["story", "details", "connections", "active-period", "gallery"]);

describe("lore workspace navigation", () => {
  it("uses the same available pages in the mobile selector and desktop navigation", () => {
    const change = vi.fn();
    render(<LoreWorkspaceNav pages={pages} value="details" onChange={change} />);
    const picker = screen.getByRole("combobox", { name: "Lore page" }) as HTMLSelectElement;
    expect(picker.value).toBe("details");
    expect([...picker.options].map(option => option.value)).toEqual(pages.map(page => page.id));
    const nav = screen.getByRole("navigation", { name: "Lore pages" });
    expect(within(nav).getByRole("button", { name: "Details" }).getAttribute("aria-current")).toBe("page");
    fireEvent.click(within(nav).getByRole("button", { name: "Connections" }));
    expect(change).toHaveBeenLastCalledWith("connections");
    fireEvent.change(picker, { target: { value: "artwork" } });
    expect(change).toHaveBeenLastCalledWith("artwork");
  });

  it("shows a safe overview when a previously selected specialist page disappears", () => {
    const change = vi.fn();
    render(<LoreWorkspaceNav pages={pages} value="wardrobe" onChange={change} />);
    expect((screen.getByRole("combobox", { name: "Lore page" }) as HTMLSelectElement).value).toBe("overview");
    expect(screen.getByRole("heading", { name: "Overview" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Wardrobe" })).toBeNull();
    expect(change).not.toHaveBeenCalled();
  });

  it("continues to available pages and offers no false final save action", () => {
    const change = vi.fn();
    const { rerender } = render(<LoreWorkspaceFooter pages={pages} value="overview" onChange={change} />);
    expect(screen.queryByRole("button", { name: /^Back/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Continue to details" }));
    expect(change).toHaveBeenCalledWith("details");
    rerender(<LoreWorkspaceFooter pages={pages} value="artwork" onChange={change} />);
    expect(screen.queryByRole("button", { name: /^Continue/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Back to history" }));
    expect(change).toHaveBeenLastCalledWith("history");
  });

  it("honours a temporary navigation lock without altering selection", () => {
    const change = vi.fn();
    render(<><LoreWorkspaceNav pages={pages} value="details" onChange={change} disabled /><LoreWorkspaceFooter pages={pages} value="details" onChange={change} disabled /></>);
    expect((screen.getByRole("combobox", { name: "Lore page" }) as HTMLSelectElement).disabled).toBe(true);
    for (const button of screen.getAllByRole("button")) expect((button as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Continue to connections" }));
    expect(change).not.toHaveBeenCalled();
  });
});
