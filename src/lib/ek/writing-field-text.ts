import type { LinkEntry } from "./lore-linking";
import { writingLinks, writingToken } from "./writing-links";

type Span = { start: number; end: number; raw: string };
type View = { text: string; links: Span[] };

/** The stored UUID-bearing tokens are canonical; native fields edit only their labels. */
export function writingFieldView(value: string): View {
  let text = "", offset = 0;
  const links: Span[] = [];
  for (const link of writingLinks(value)) {
    text += value.slice(offset, link.start);
    const start = text.length;
    text += "@" + link.label;
    links.push({ start, end: text.length, raw: value.slice(link.start, link.end) });
    offset = link.end;
  }
  return { text: text + value.slice(offset), links };
}

function replaceRange(view: View, start: number, end: number, text: string, token?: string): string {
  const next = view.text.slice(0, start) + text + view.text.slice(end);
  const delta = text.length - (end - start);
  const kept = view.links.flatMap(link => {
    if (link.end <= start) return [link];
    if (link.start >= end) return [{ ...link, start: link.start + delta, end: link.end + delta }];
    // Editing any part of a linked label intentionally turns it into plain text.
    return [];
  });
  if (token) kept.push({ start, end: start + text.length, raw: token });
  let result = "", offset = 0;
  for (const link of kept.sort((a, b) => a.start - b.start)) {
    result += next.slice(offset, link.start) + link.raw;
    offset = link.end;
  }
  return result + next.slice(offset);
}

/** A native edit is normally one contiguous replacement. Use the post-edit
 * caret to disambiguate repeated identical labels, then fall back to a diff. */
export function editWritingField(value: string, next: string, caret?: number | null): string {
  const view = writingFieldView(value);
  const previous = view.text;
  if (previous === next) return value;
  let start = 0;
  let oldEnd = previous.length, newEnd = next.length;
  if (caret != null && caret >= 0 && caret <= next.length) {
    const candidate = previous.length - (next.length - caret);
    if (candidate >= 0 && previous.slice(candidate) === next.slice(caret)) {
      oldEnd = candidate;
      newEnd = caret;
    }
  }
  while (start < oldEnd && start < newEnd && previous[start] === next[start]) start++;
  while (oldEnd > start && newEnd > start && previous[oldEnd - 1] === next[newEnd - 1]) {
    oldEnd--; newEnd--;
  }
  return replaceRange(view, start, oldEnd, next.slice(start, newEnd));
}

export function chooseWritingFieldLink(value: string, start: number, end: number, entry: Pick<LinkEntry, "id" | "name">) {
  const token = writingToken(entry);
  const label = writingFieldView(token).text;
  const view = writingFieldView(value);
  if (start < 0 || end < start || end > view.text.length || !label.startsWith("@") ||
      view.links.some(link => start < link.end && end > link.start)) return null;
  const linked = replaceRange(view, start, end, label, token);
  // Space separates the selected mention from further typing; it is not part of the token.
  const next = replaceRange(writingFieldView(linked), start + label.length, start + label.length, " ");
  return { value: next, caret: start + label.length + 1 };
}
