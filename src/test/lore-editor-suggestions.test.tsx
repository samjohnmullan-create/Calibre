import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { Editor } from "@tiptap/core";
import type { JSONContent } from "@tiptap/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { LoreEditor, extractMentions } from "@/components/ek/LoreEditor";

vi.mock("@/lib/ek/api", () => ({ useSignedUrl: () => ({ data: null }) }));
vi.mock("@/components/ek/MentionPreview", () => ({ MentionPreview: () => null }));
vi.mock("@/components/ek/CreateLinkedLore", () => ({ CreateLinkedLore: () => null }));

const entries = [{ id: "town-id", name: "Halewick", type: "settlement" }];
const paragraph = (text: string): JSONContent => ({ type: "doc", content: [{ type: "paragraph", ...(text ? { content: [{ type: "text", text }] } : {}) }] });
const rect = () => ({ x: 20, y: 20, left: 20, top: 20, right: 140, bottom: 44, width: 120, height: 24, toJSON: () => ({}) }) as DOMRect;
const rectList = (visible: boolean) => Object.assign(visible ? [rect()] : [], { item: (index: number) => visible && index === 0 ? rect() : null }) as unknown as DOMRectList;

beforeAll(() => {
  // jsdom has no layout. Keep visibility meaningful for native disclosure/page ancestors.
  Object.defineProperty(Range.prototype, "getBoundingClientRect", { configurable: true, value: rect });
  Object.defineProperty(Range.prototype, "getClientRects", { configurable: true, value: () => rectList(true) });
});
beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, "getClientRects").mockImplementation(function () {
    return rectList(this.isConnected && !this.closest("[hidden], details:not([open])"));
  });
});
afterEach(() => vi.restoreAllMocks());

async function mountEditor({ text = "", open = true }: { text?: string; open?: boolean } = {}) {
  const mounted: { editor: Editor | null } = { editor: null };
  const changed = vi.fn();
  const ready = (next: Editor | null) => { mounted.editor = next; };
  const result = render(<div data-testid="lore-page"><details data-testid="biography" open={open}><summary>Biography</summary>
    <LoreEditor projectId="project" content={paragraph(text)} entries={entries} onChange={changed} onOpenMention={() => {}} onEditorReady={ready} />
  </details></div>);
  await waitFor(() => expect(mounted.editor).not.toBeNull());
  if (!mounted.editor) throw new Error("Lore editor did not mount");
  return { ...result, editor: mounted.editor, changed };
}

async function typeQuery(editor: Editor, text = "@Hal") {
  await act(async () => { editor.view.dom.focus(); });
  await waitFor(() => expect(editor.view.hasFocus()).toBe(true));
  await act(async () => { editor.commands.insertContent(text); });
  return screen.findByRole("menu", { name: "Link lore" });
}

describe("lore mention suggestion lifecycle", () => {
  it.each([true, false])("does not open a portal for saved @ text when unfocused (biography open: %s)", async (open) => {
    const { editor, changed } = await mountEditor({ text: "@Hal", open });
    await act(async () => { editor.commands.setTextSelection(editor.state.doc.content.size - 1); });
    expect(editor.view.hasFocus()).toBe(false);
    expect(screen.queryByRole("menu", { name: "Link lore" })).toBeNull();
    expect(editor.getText()).toBe("@Hal");
    expect(changed).not.toHaveBeenCalled();
  });

  it("keeps focused @ typing and keyboard selection linked to the canonical entry", async () => {
    const { editor } = await mountEditor();
    await typeQuery(editor);
    await screen.findByRole("menuitem", { name: /Halewick/ });
    await act(async () => { fireEvent.keyDown(editor.view.dom, { key: "Enter" }); });
    await waitFor(() => expect(extractMentions(editor.getJSON())).toEqual(["town-id"]));
    expect(editor.getText()).toContain("Halewick");
    expect(screen.queryByRole("menu", { name: "Link lore" })).toBeNull();
  });

  it("dismisses a hidden or collapsed editor's popup while keeping its document and editor instance", async () => {
    const { editor, changed, getByTestId } = await mountEditor();
    await typeQuery(editor);
    const body = editor.getJSON();
    const updateCount = changed.mock.calls.length;
    await act(async () => { (getByTestId("biography") as HTMLDetailsElement).open = false; });
    await waitFor(() => expect(screen.queryByRole("menu", { name: "Link lore" })).toBeNull());
    expect(editor.isDestroyed).toBe(false);
    expect(editor.getJSON()).toEqual(body);
    expect(changed).toHaveBeenCalledTimes(updateCount);

    await act(async () => { (getByTestId("biography") as HTMLDetailsElement).open = true; });
    await typeQuery(editor, "e");
    const continuedBody = editor.getJSON();
    const continuedUpdates = changed.mock.calls.length;
    await act(async () => { getByTestId("lore-page").hidden = true; });
    await waitFor(() => expect(screen.queryByRole("menu", { name: "Link lore" })).toBeNull());
    expect(editor.isDestroyed).toBe(false);
    expect(editor.getJSON()).toEqual(continuedBody);
    expect(changed).toHaveBeenCalledTimes(continuedUpdates);
  });
});
