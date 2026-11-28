/** Text-only lore output always omits hidden body sections, including nested secrets. */
export function safeLoreText(value: unknown): string {
  if (!value || typeof value !== "object" || Array.isArray(value)) return "";
  const node = value as Record<string, unknown>;
  if (node.type === "secret") return "";
  if (typeof node.text === "string") return node.text;
  return Array.isArray(node.content) ? node.content.map(safeLoreText).filter(Boolean).join("\n") : "";
}
