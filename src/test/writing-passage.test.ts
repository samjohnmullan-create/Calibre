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

import { manuscriptSceneEntries } from "@/lib/ek/writing-links";
import { selectedPassage } from "@/components/ek/write/selected-passage";
import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import Mention from "@tiptap/extension-mention";

it("gives an explicit link priority over another character with the same name", () => {
  const cast = [{ id: "a", name: "Callum" }, { id: "b", name: "Callum" }];
  const resolve = (links: string[], defaults: string[] = []) => manuscriptSceneEntries(cast, ["b","a"], links, defaults, "Callum winds the watch.");
  expect(resolve(["b"], ["a"])).toEqual([cast[1]]);
  expect(resolve([])).toEqual([]);
  expect(resolve(["a", "b"])).toEqual([cast[1], cast[0]]);
});
it("keeps a highlighted mention and its action together, with neighbouring prose as context", () => {
  const editor = new Editor({ extensions:[StarterKit,Mention], content:proseDocument("Before. "+writingToken({id,name:"Callum"})+" winds the watch. After.") });
  try {
    editor.commands.setTextSelection({from:9,to:27});
    const result=selectedPassage(editor);
    expect(readableWriting(result!.text)).toBe("Callum winds the watch.");
    expect(writingLinks(result!.text)[0].id).toBe(id);
    expect(result!.context).toBe("Before. \n[Selected passage]\n After.");
    editor.commands.setTextSelection(1);
    expect(selectedPassage(editor)).toBeNull();
  } finally { editor.destroy(); }
});
