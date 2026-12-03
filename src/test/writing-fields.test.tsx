import { useState } from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import { expect, it } from "vitest";
import { WritingLore, Textarea, Input } from "@/components/ek/write/WritingFields";
const entry = {
  id: "354f4922-2b60-4d0e-8433-eeeeefa87b19",
  name: "Callum Grey",
  type: "character",
};
it("saves the chosen ID from a keyboard selection and restores a clickable lore link", () => {
  function Example() {
    const [value, setValue] = useState("");
    return (
      <WritingLore.Provider value={{ projectId: "world", entries: [entry] }}>
        <Textarea aria-label="Direction" value={value} onChange={(e) => setValue(e.target.value)} />
        <Input aria-label="Saved note" defaultValue={value} key={value} />
      </WritingLore.Provider>
    );
  }
  render(<Example />);
  const field = screen.getByRole("textbox", { name: "Direction" });
  fireEvent.change(field, { target: { value: "Meet @Cal" } });
  expect(screen.getByRole("menuitem")).toHaveTextContent("Callum Grey");
  fireEvent.keyDown(field, { key: "Enter" });
  expect(screen.getByRole("textbox", { name: "Saved note" })).toHaveValue(
    "Meet @[Callum Grey](" + entry.id + ") ",
  );
  expect(screen.getAllByRole("link")[0]).toHaveAttribute("href", "/p/world/lore/" + entry.id);
});
