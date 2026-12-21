import { supabase } from "@/integrations/supabase/client";
import {
  filename,
  revision,
  readDocument,
  type Revision,
  type Snapshot,
} from "./terrain-document";
const folder = (project: string) => project + "/terrain-lab/v1";
const bucket = () => supabase.storage.from("project-files");
const limit = 8 * 1024 * 1024;
export async function listWorlds(project: string) {
  const versions: Revision[] = [];
  for (let offset = 0; ; offset += 100) {
    const { data, error } = await bucket().list(folder(project), {
      limit: 100,
      offset,
      sortBy: { column: "name", order: "asc" },
    });
    if (error || !data) throw Error("Could not list worlds");
    for (const f of data) {
      const v = revision(f.name);
      if (v) versions.push(v);
    }
    if (data.length < 100) break;
  }
  return versions.sort((a, b) => b.time - a.time);
}
export async function loadWorld(project: string, v: Revision) {
  if (!revision(v.file)) throw Error("Invalid revision");
  const { data, error } = await bucket().download(
    folder(project) + "/" + v.file,
  );
  if (error || !data || data.size > limit)
    throw Error("Could not open this revision");
  return readDocument(JSON.parse(await data.text()), project);
}
export async function saveWorld(
  project: string,
  id: string,
  name: string,
  source: string,
  data: Snapshot,
) {
  const doc = readDocument(
    { ...data, project, name, source, version: 1 },
    project,
  );
  const file = filename(id, name),
    body = new Blob([JSON.stringify(doc)], { type: "application/json" });
  if (body.size > limit) throw Error("World exceeds the 8 MB revision limit");
  const { error } = await bucket().upload(folder(project) + "/" + file, body, {
    upsert: false,
    contentType: "application/json",
  });
  if (error) throw Error("Storage rejected this save. Your edits remain open.");
  return revision(file)!;
}
