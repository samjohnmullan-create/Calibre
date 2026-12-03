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
        <Textarea aria-label="Direction" value={value} onValueChange={(value) => setValue(value)} />
        <Input aria-label="Saved note" defaultValue={value} key={value} />
      </WritingLore.Provider>
    );
  }
  render(<Example />);
  const field = screen.getByRole("textbox", { name: "Direction" });
  fireEvent.change(field, { target: { value: "Meet @Cal" } });
  expect(screen.getByRole("menuitem")).toHaveTextContent("Callum Grey");
  fireEvent.keyDown(field, { key: "Enter" });
  expect(screen.getByRole("textbox", { name: "Saved note" })).toHaveValue("Meet @Callum Grey ");
  expect(screen.getAllByRole("link")[0]).toHaveAttribute("href", "/p/world/lore/" + entry.id);
});

it("keeps the selected Claire's identity after editing a saved note on mobile", () => {
  const first = { ...entry, name: "Claire" };
  const second = { ...first, id: "347a86d7-5f97-469f-9fac-b7807bf1c01e" };
  const token = (id: string) => "@[Claire](" + id + ")";
  let saved = "";
  render(
    <WritingLore.Provider value={{ projectId: "world", entries: [first, second] }}>
      <Textarea
        aria-label="Saved idea"
        defaultValue={token(first.id) + " " + token(second.id)}
        onValueBlur={(v) => {
          saved = v;
        }}
      />
    </WritingLore.Provider>,
  );
  const field = screen.getByRole("textbox", { name: "Saved idea" });
  expect(field).toHaveValue("@Claire @Claire");
  fireEvent.change(field, { target: { value: "@Claire", selectionStart: 0, selectionEnd: 0 } });
  fireEvent.blur(field);
  expect(saved).toBe(token(second.id));
  fireEvent.change(field, { target: { value: "@Claire arrived." } });
  fireEvent.blur(field);
  expect(saved).toBe(token(second.id) + " arrived.");
});
