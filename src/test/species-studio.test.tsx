import { render, screen, fireEvent } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { SpeciesTabs, SPECIES_QUESTION_GROUPS, SPECIES_SECTION_TABS, speciesToolTab } from "@/components/ek/SpeciesTabs";
import { SpeciesCreator } from "@/components/ek/SpeciesCreator";
import { SPECIES_QUESTIONNAIRE } from "@/lib/ek/species-questionnaire";

describe("species workspace", () => {
  it("assigns every existing questionnaire section exactly once", () => {
    const ids = Object.values(SPECIES_QUESTION_GROUPS).flat();
    expect([...ids].sort()).toEqual(SPECIES_QUESTIONNAIRE.map(section => section.id).sort());
    expect(new Set(ids).size).toBe(ids.length);
  });
  it("shows an accessible workspace selector", () => {
    const change = vi.fn();
    render(<SpeciesTabs value="overview" onChange={change}/>);
    const picker = screen.getByRole("combobox", { name: "Species workspace" });
    fireEvent.change(picker, { target: { value: "anatomy" } });
    expect(change).toHaveBeenCalledWith("anatomy");
  });
  it("keeps legacy and Spark destinations in the correct workspace", () => {
    expect(SPECIES_SECTION_TABS["species-editor"]).toBe("overview");
    expect(SPECIES_SECTION_TABS["specimen-catalogue"]).toBe("anatomy");
    expect(SPECIES_SECTION_TABS["ecology-forge"]).toBe("ecology");
    expect(SPECIES_SECTION_TABS["species-inheritance"]).toBe("biology");
    expect(SPECIES_SECTION_TABS["gallery"]).toBe("visual");
    expect(speciesToolTab("references")).toBe("visual");
    expect(speciesToolTab("science")).toBe("anatomy");
  });
  it("mounts tools on demand and retains already visited editor state", () => {
    const props = { properties: [], onChange: vi.fn(), references: <div>Reference tool fixture</div>, scientificView: <div>Science tool fixture</div> };
    const { rerender } = render(<SpeciesCreator tab="overview" {...props}/>);
    const classification = screen.getByRole("button", { name: /Classification & origins/ });
    fireEvent.click(classification);
    expect(classification.getAttribute("aria-expanded")).toBe("true");
    expect(screen.queryByText("Reference tool fixture")).toBeNull();
    expect(screen.queryByText("Science tool fixture")).toBeNull();
    rerender(<SpeciesCreator tab="visual" {...props}/>);
    expect(screen.getByText("Reference tool fixture")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Classification & origins/ })).toBeNull();
    rerender(<SpeciesCreator tab="overview" {...props}/>);
    expect(screen.getByRole("button", { name: /Classification & origins/ }).getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByText("Reference tool fixture")).toBeTruthy();
  });
});
