import type { Editor } from "@tiptap/react";
import type { Node } from "@tiptap/pm/model";
import { writingToken } from "@/lib/ek/writing-links";

export type ScenePassage = { text: string; context: string };
export function selectedPassage(editor: Editor | null): ScenePassage | null {
  if (!editor || editor.state.selection.empty) return null;
  const {
    doc,
    selection: { from, to },
  } = editor.state;
  const label = (node: Node) => (node.type.name === "mention" ? String(node.attrs.label) : "");
  const text = doc.textBetween(from, to, "\n", (node) =>
    node.type.name === "mention" ? writingToken({ id: node.attrs.id, name: label(node) }) : "",
  );
  return {
    text,
    context: [
      doc.textBetween(Math.max(0, from - 1800), from, "\n", label),
      doc.textBetween(to, Math.min(doc.content.size, to + 1800), "\n", label),
    ].join("\n[Selected passage]\n"),
  };
}
