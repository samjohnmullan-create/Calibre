// Browser-only document reading for imports. Word (.docx) files become Markdown so their
// headings split into separate notes; mammoth is loaded on demand to keep it out of SSR.
export const DOC_ACCEPT = ".md,.markdown,.txt,.docx";

export async function readDocument(f: File): Promise<string> {
  if (!/\.docx$/i.test(f.name)) return f.text();
  const mammoth = await import("mammoth");
  const { value } = await (mammoth as unknown as { convertToMarkdown: (i: { arrayBuffer: ArrayBuffer }) => Promise<{ value: string }> }).convertToMarkdown({ arrayBuffer: await f.arrayBuffer() });
  return value.replace(/\\([#*_\-.()[\]!])/g, "$1");
}

export const readDocuments = (files: FileList | File[] | null) => Promise.all([...(files ?? [])].map(readDocument));

/** "My Saga (draft).docx" → "My Saga (draft)" */
export const fileTitle = (name: string) => name.replace(/\.[^.]+$/, "").replace(/[_]+/g, " ").trim() || "Imported world";
