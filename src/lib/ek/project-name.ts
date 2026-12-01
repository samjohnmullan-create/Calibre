/** World (project) names: one trimmed line, never blank, bounded so headers and exports stay readable. */
export const PROJECT_NAME_MAX = 120;

export type ProjectNameCheck =
  { ok: true; name: string } | { ok: false; name: string; error: string };

/** Collapse whitespace (including pasted newlines/tabs) and validate a proposed world name. */
export function checkProjectName(raw: string, current?: string | null): ProjectNameCheck {
  const name = raw.replace(/\s+/g, " ").trim();
  if (!name) return { ok: false, name, error: "Give your world a name." };
  if (name.length > PROJECT_NAME_MAX)
    return { ok: false, name, error: `Keep the name to ${PROJECT_NAME_MAX} characters or fewer.` };
  if (current != null && name === current.replace(/\s+/g, " ").trim())
    return { ok: false, name, error: "That is already the world's name." };
  return { ok: true, name };
}
