import { useState } from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { WritingLore, Textarea, Input } from "@/components/ek/write/WritingFields";
import { writingToken } from "@/lib/ek/writing-links";
const entry = {
  id: "354f4922-2b60-4d0e-8433-eeeeefa87b19",
  name: "Callum Grey",
  type: "character",
};
const token = writingToken(entry);
it("displays a readable mention but sends the canonical ID to the parent", () => {
  function Example() {
    const [value, setValue] = useState("");
    return (
      <WritingLore.Provider value={{ projectId: "world", entries: [entry] }}>
        <Textarea aria-label="Direction" value={value} onValueChange={setValue} />
        <Input aria-label="Saved note" defaultValue={value} key={value} />
        <output data-testid="canonical">{value}</output>
      </WritingLore.Provider>
    );
  }
  render(<Example />);
  const field = screen.getByRole("textbox", { name: "Direction" });
  fireEvent.change(field, { target: { value: "Meet @Cal" } });
  expect(screen.getByRole("menuitem")).toHaveTextContent("Callum Grey");
  fireEvent.keyDown(field, { key: "Enter" });
  expect(field).toHaveValue("Meet @Callum Grey ");
  expect(screen.getByRole("textbox", { name: "Saved note" })).toHaveValue("Meet @Callum Grey ");
  expect(screen.getByTestId("canonical").textContent).toBe("Meet " + token + " ");
  expect(screen.getAllByRole("link")[0]).toHaveAttribute("href", "/p/world/lore/" + entry.id);
  fireEvent.change(field, { target: { value: "Meet @Callum Grey tonight" } });
  expect(screen.getByTestId("canonical").textContent).toBe("Meet " + token + " tonight");
});

it("commits the stored reference on blur for existing story notes", () => {
  const commit = vi.fn();
  render(<WritingLore.Provider value={{projectId:"world",entries:[entry]}}>
    <Textarea aria-label="Beat" defaultValue={token + " waits"} onValueCommit={commit}/>
  </WritingLore.Provider>);
  const field = screen.getByRole("textbox", { name: "Beat" });
  expect(field).toHaveValue("@Callum Grey waits");
  fireEvent.change(field, {target:{value:"@Callum Grey waits outside"}});
  fireEvent.blur(field);
  expect(commit).toHaveBeenCalledWith(token + " waits outside");
});

it("leaves numeric fields as native inputs", () => {
  const change = vi.fn();
  render(<Input type="number" aria-label="Count" defaultValue="2" onValueChange={change}/>);
  fireEvent.change(screen.getByRole("spinbutton"), {target:{value:"3"}});
  expect(change).toHaveBeenCalledWith("3");
});

it("shows a readable fallback for a missing entry without creating a broken link", () => {
  render(<Textarea aria-label="Note" defaultValue={token}/>);
  expect(screen.getByRole("textbox", {name:"Note"})).toHaveValue("@Callum Grey");
  expect(screen.queryByRole("link")).toBeNull();
});
