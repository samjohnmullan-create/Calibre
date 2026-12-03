import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { GenerateIndividual } from "@/components/ek/GenerateIndividual";
import { setSpeciesRule } from "@/lib/ek/species-questionnaire";
import { readVisualDNALocks } from "@/lib/ek/visual-dna";
import type { Property } from "@/lib/ek/api";

it("lets the creator keep a preview value, reroll other traits and approve only selected visual locks", () => {
  let properties: Property[] = [{ key: "Available sexes", value: "Male, Female" }];
  properties = setSpeciesRule(properties, "Eyes", { mode: "choice", options: ["Green", "Blue"] });
  properties = setSpeciesRule(properties, "Typical adult height", { mode: "range", min: 170, max: 190, unit: "cm" });
  const species = { name: "Elf", properties };
  const onChange = vi.fn();
  const random = vi.spyOn(Math, "random").mockReturnValue(0.99);
  try {
    const { container } = render(<GenerateIndividual properties={[]} species={species} onChange={onChange} />);
    container.querySelector("details")!.open = true;
    fireEvent.click(screen.getByRole("button", { name: "Generate candidate" }));
    fireEvent.click(screen.getByRole("button", { name: "Keep Eyes on reroll" }));
    random.mockReturnValue(0);
    fireEvent.click(screen.getByRole("button", { name: "Reroll unkept traits" }));
    expect(screen.getByText("Blue")).toBeVisible();
    expect(screen.getByText("Male")).toBeVisible();
    expect(screen.getByText("170 cm")).toBeVisible();
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Lock Eyes DNA when applied" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Include Height" }));
    fireEvent.click(screen.getByRole("button", { name: "Apply 2 selected" }));
    expect(onChange).toHaveBeenCalledTimes(1);
    const next = onChange.mock.calls[0][0] as Property[];
    expect(next).toContainEqual({ key: "Eyes", value: "Blue" });
    expect(next).toContainEqual({ key: "Sex", value: "Male" });
    expect(next.some(p => p.key === "Height")).toBe(false);
    expect(readVisualDNALocks(next)).toEqual([{ key: "Eyes", value: "Blue" }]);
  } finally {
    random.mockRestore();
  }
});
