import { describe, it, expect } from "vitest";
import {
  writingLinks,
  writingToken,
  readableWriting,
  namedInPassage,
} from "@/lib/ek/writing-links";
import { proseDocument } from "@/lib/ek/story";
const id = "354f4922-2b60-4d0e-8433-eeeeefa87b19";
describe("writing lore", () => {
  it("preserves entry identity when a reviewed passage enters the manuscript", () => {
    const token = writingToken({ id, name: "Callum Grey" });
    expect(writingLinks(token)[0].id).toBe(id);
    expect(readableWriting(token + " turns.")).toBe("Callum Grey turns.");
    expect(proseDocument(token + " turns.").content[0].content).toEqual([
      { type: "mention", attrs: { id, label: "Callum Grey" } },
      { type: "text", text: " turns." },
    ]);
  });
  it("matches complete names including punctuation, not fragments of another name", () => {
    expect(namedInPassage("Ann", "Joanne")).toBe(false);
    expect(namedInPassage("A. Grey", "A. GREY’s coat")).toBe(true);
    expect(namedInPassage("A. Grey", "Ax Grey")).toBe(false);
  });
});
