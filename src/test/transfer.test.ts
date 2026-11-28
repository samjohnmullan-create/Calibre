import { describe, expect, it } from "vitest";
import { documentNotes, manuscriptText, parseMarkdown, remapBackup, toMarkdown } from "@/lib/ek/transfer";
import { fileTitle } from "@/lib/ek/doc-import";

describe("remapBackup", () => {
  it("gives every row a new id and rewires references, mentions and parents", () => {
    let n = 0; const b = { schema: "forgeandink.project", schema_version: 2,
      lore_entries: [{ id: "a", project_id: "old", name: "A", mentions: ["b"], cover_path: "old/x.png" }, { id: "b", project_id: "old", name: "B", mentions: [] }],
      entity_relationships: [{ id: "r", project_id: "old", source_id: "a", target_id: "b" }],
      maps: [{ id: "child", parent_map_id: "root" }, { id: "root", parent_map_id: null }],
      lore_types: [{ id: "t1", key: "ship" }, { id: "t2", key: "character" }] };
    const out = remapBackup(b, "new", { existingTypeKeys: ["character"], newId: () => `n${++n}` });
    const [a, bb] = out.lore_entries;
    expect(a.project_id).toBe("new"); expect(a.id).not.toBe("a"); expect(a.mentions).toEqual([bb.id]); expect(a.cover_path).toBeNull();
    expect(out.entity_relationships[0]).toMatchObject({ source_id: a.id, target_id: bb.id });
    expect(out.maps.map((m) => m.parent_map_id)).toEqual([null, out.maps[0].id]);
    expect(out.lore_types.map((t) => t.key)).toEqual(["ship"]);
  });
});

describe("markdown", () => {
  it("round-trips entries with properties and wikilinks", () => {
    const md = toMarkdown([{ id: "1", name: "Saltmere", type: "settlement", summary: "A port: busy.", body_text: "Near @[Grey River](2).", properties: [{ key: "Population", value: "4000" }] }, { id: "2", name: "Grey River", type: "region", body_text: "" }]);
    expect(md).toContain("[[Grey River]]");
    const notes = parseMarkdown(md);
    expect(notes.map((x) => x.name)).toEqual(["Saltmere", "Grey River"]);
    expect(notes[0]).toMatchObject({ type: "settlement", summary: "A port: busy.", properties: [{ key: "Population", value: "4000" }] });
  });
  it("reads plain heading notes", () => {
    expect(parseMarkdown("# Arvel\nDuchess of Saltmere.\n\n# Saltmere\nA port.").map((x) => x.name)).toEqual(["Arvel", "Saltmere"]);
  });
  it("orders chapters within books", () => {
    expect(manuscriptText([{ id: "b", title: "Book", sort_order: 0 }], [{ manuscript_id: "b", title: "Two", content_text: "y", sort_order: 1 }, { manuscript_id: "b", title: "One", content_text: "x", sort_order: 0 }])).toMatch(/One[\s\S]*Two/);
  });
});

describe("document import", () => {
  it("splits a document with headings into one note per heading", () => {
    const notes = documentNotes("# Ashford\nA river town.\n\n# Vermithrax\nA red dragon.", "Saga");
    expect(notes.map((n) => n.name)).toEqual(["Ashford", "Vermithrax"]);
  });
  it("keeps a document without headings as one note named after the file", () => {
    const notes = documentNotes("The realm was young.\n\nDragons ruled the peaks.", "My Saga");
    expect(notes).toHaveLength(1);
    expect(notes[0].name).toBe("My Saga");
    expect(notes[0].text).toContain("Dragons ruled the peaks.");
  });
  it("ignores empty documents", () => {
    expect(documentNotes("  \n ", "Empty")).toEqual([]);
  });
  it("names a world after its file without the extension", () => {
    expect(fileTitle("The_Shattered Realms.docx")).toBe("The Shattered Realms");
  });
});
