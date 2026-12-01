import { queryOptions, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import type { Pt } from "./geometry";
import { readAllPages, removeProjectFiles } from "./pagination";
import { checkProjectName } from "./project-name";

type T = Database["public"]["Tables"];
export type Project = T["projects"]["Row"];
export type Realm = T["realms"]["Row"];
export type LoreEntry = T["lore_entries"]["Row"];
export type Relationship = T["entity_relationships"]["Row"];
export type MapRow = T["maps"]["Row"];
export type Layer = T["overlay_layers"]["Row"];
export type Feature = Omit<T["map_features"]["Row"], "geometry" | "style" | "is_secret"> & { is_secret?: boolean } & {
  geometry: Pt[];
  style: FeatureStyle;
};
export interface FeatureStyle { marker_scale?: number; color?: string; fill?: number; width?: number; pattern?: "solid" | "stripes" | "dashed"; icon?: string; route?: string; traffic?: string; stripe2?: string; region_feature_id?: string; border?: "solid" | "dashed" | "dotted" }
export type Property = { key: string; value: string };

function unwrap<R extends { data: unknown; error: { message: string } | null }>(r: R): NonNullable<R["data"]> {
  if (r.error) throw new Error(r.error.message);
  return r.data as NonNullable<R["data"]>;
}

export const qk = {
  projects: ["projects"] as const,
  project: (id: string) => ["project", id] as const,
  realms: (p: string) => ["realms", p] as const,
  lore: (p: string) => ["lore", p] as const,
  entry: (id: string) => ["entry", id] as const,
  rels: (p: string) => ["rels", p] as const,
  maps: (p: string) => ["maps", p] as const,
  layers: (p: string) => ["layers", p] as const,
  features: (mapId: string) => ["features", mapId] as const,
  entryFeatures: (entryId: string) => ["entryFeatures", entryId] as const,
  backlinks: (entryId: string) => ["backlinks", entryId] as const,
  revisions: (entryId: string) => ["revisions", entryId] as const,
};

export const projectsQuery = () => queryOptions({ queryKey: qk.projects, retry: 1, queryFn: async ({ signal }) => unwrap(await supabase.from("projects").select("*").order("updated_at", { ascending: false }).abortSignal(signal)) });
export const projectQuery = (id: string) => queryOptions({ queryKey: qk.project(id), retry: 1, queryFn: async ({ signal }) => unwrap(await supabase.from("projects").select("*").eq("id", id).abortSignal(signal).single()) });
export function useProjects() { return useQuery(projectsQuery()); }
export function useProject(id: string) { return useQuery(projectQuery(id)); }
/**
 * Rename a world. RLS silently filters UPDATEs the caller may not make (0 rows, no error),
 * so the updated row is selected back and a missing row is reported instead of a false "Saved".
 */
export async function renameProject(projectId: string, rawName: string, currentName?: string | null): Promise<Project> {
  const check = checkProjectName(rawName, currentName);
  if (!check.ok) throw new Error(check.error);
  const { data, error } = await supabase.from("projects").update({ name: check.name }).eq("id", projectId).select("*").maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new Error("You don't have permission to rename this world. Only its owner and editors can.");
  return data;
}
/** Rename with every cached copy of the name updated at once (header, world switcher, worlds list). */
export function useRenameProject(projectId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ name, current }: { name: string; current?: string | null }) => renameProject(projectId, name, current),
    onSuccess: (row) => {
      qc.setQueryData<Project>(qk.project(projectId), (old) => (old ? { ...old, ...row } : row));
      qc.setQueryData<Project[]>(qk.projects, (old) => old?.map((p) => (p.id === projectId ? { ...p, ...row } : p)));
    },
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: qk.project(projectId) });
      void qc.invalidateQueries({ queryKey: qk.projects });
    },
  });
}
/** Permanently delete a project: private files (maps, artwork, elevation/climate JSON) first, then the row — every table cascades. Owner only via RLS. */
export async function deleteProject(projectId: string) {
  const bucket = supabase.storage.from("project-files");
  await removeProjectFiles(projectId, async (dir, offset, size) => {
    const { data, error } = await bucket.list(dir, { limit: size, offset, sortBy: { column: "name", order: "asc" } });
    if (error) throw new Error(`Could not list world files: ${error.message}`);
    return data ?? [];
  }, async (paths) => {
    const { error } = await bucket.remove(paths);
    if (error) throw new Error(`Could not remove world files; your world was not deleted: ${error.message}`);
  });
  unwrap(await supabase.from("projects").delete().eq("id", projectId));
}
export const realmsQuery = (projectId: string) => queryOptions({ queryKey: qk.realms(projectId), retry: 1, queryFn: async ({ signal }) => unwrap(await supabase.from("realms").select("*").eq("project_id", projectId).order("created_at").abortSignal(signal)) });
export function useRealms(projectId: string) { return useQuery(realmsQuery(projectId)); }
/** Lightweight index of every entry (no body) used for names, search and linking. */
export const loreIndexQuery = (projectId: string) => queryOptions({
    queryKey: qk.lore(projectId),
    retry: 1,
    queryFn: ({ signal }) => readAllPages(async (offset, size) =>
      unwrap(await supabase.from("lore_entries")
        .select("id,project_id,realm_id,type,name,summary,tags,is_favorite,is_secret,cover_path,start_year,end_year,updated_at,created_at,properties")
        .eq("project_id", projectId).order("updated_at", { ascending: false }).order("id").range(offset, offset + size - 1).abortSignal(signal)) as unknown as LoreEntry[]),
  });
export function useLoreIndex(projectId: string, enabled = true) { return useQuery({ ...loreIndexQuery(projectId), enabled }); }
export const entryQuery = (id: string) => queryOptions({ queryKey: qk.entry(id), retry: 1, queryFn: async ({ signal }) => unwrap(await supabase.from("lore_entries").select("*").eq("id", id).abortSignal(signal).single()) });
export function useEntry(id: string) { return useQuery(entryQuery(id)); }
export const relationshipsQuery = (projectId: string) => queryOptions({ queryKey: qk.rels(projectId), queryFn: async () => unwrap(await supabase.from("entity_relationships").select("*").eq("project_id", projectId)) });
export function useRelationships(projectId: string) { return useQuery(relationshipsQuery(projectId)); }
export const mapsQuery = (projectId: string) => queryOptions({ queryKey: qk.maps(projectId), retry: 1, queryFn: async ({ signal }) => unwrap(await supabase.from("maps").select("*").eq("project_id", projectId).order("created_at").abortSignal(signal)) });
export function useMaps(projectId: string, enabled = true) { return useQuery({ ...mapsQuery(projectId), enabled }); }
export const layersQuery = (projectId: string) => queryOptions({ queryKey: qk.layers(projectId), queryFn: async () => unwrap(await supabase.from("overlay_layers").select("*").eq("project_id", projectId).order("sort")) });
export function useLayers(projectId: string) { return useQuery(layersQuery(projectId)); }
export const featuresQuery = (mapId: string) => queryOptions({
  queryKey: qk.features(mapId),
  queryFn: async () => unwrap(await supabase.from("map_features").select("*").eq("map_id", mapId).order("sort")) as unknown as Feature[],
});
export function useFeatures(mapId: string) { return useQuery(featuresQuery(mapId)); }
export function useEntryFeatures(entryId: string) {
  return useQuery({
    queryKey: qk.entryFeatures(entryId),
    queryFn: async () => unwrap(await supabase.from("map_features").select("id,map_id,kind,geometry").eq("lore_entry_id", entryId)) as unknown as Pick<Feature, "id" | "map_id" | "kind" | "geometry">[],
  });
}
export function useBacklinks(entryId: string) {
  return useQuery({
    queryKey: qk.backlinks(entryId),
    queryFn: async () => unwrap(await supabase.from("lore_entries").select("id,name,type").contains("mentions", [entryId])),
  });
}

export async function createEntry(input: { project_id: string; name: string; type: string; summary?: string | null; realm_id?: string | null; properties?: Property[]; start_year?: number | null; end_year?: number | null; body?: LoreEntry["body"]; body_text?: string }) {
  return unwrap(await supabase.from("lore_entries").insert({ ...input, properties: (input.properties ?? []) as never }).select("*").single());
}
export async function createRelationship(input: { project_id: string; source_id: string; target_id: string; rel_type: string; valid_from?: number | null; valid_to?: number | null }) {
  const r = await supabase.from("entity_relationships").upsert(input, { onConflict: "source_id,target_id,rel_type", ignoreDuplicates: true }).select("*");
  return unwrap(r);
}

/** Invalidate everything that derives from lore names so renames propagate. */
export function useInvalidateLore(projectId: string) {
  const qc = useQueryClient();
  return () => {
    qc.invalidateQueries({ queryKey: qk.lore(projectId) });
    qc.invalidateQueries({ queryKey: qk.rels(projectId) });
  };
}

export function useUpdateLayer(projectId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (l: Partial<Layer> & { id: string }) => unwrap(await supabase.from("overlay_layers").update(l).eq("id", l.id).select("*").single()),
    onMutate: async (l) => {
      qc.setQueryData<Layer[]>(qk.layers(projectId), (old) => old?.map((x) => (x.id === l.id ? { ...x, ...l } : x)));
    },
    onSettled: () => qc.invalidateQueries({ queryKey: qk.layers(projectId) }),
  });
}

const urlCache = new Map<string, { url: string; exp: number }>();
export async function signedUrl(path: string): Promise<string> {
  const hit = urlCache.get(path);
  if (hit && hit.exp > Date.now()) return hit.url;
  const { data, error } = await supabase.storage.from("project-files").createSignedUrl(path, 20);
  if (error || !data) throw new Error(error?.message ?? "Could not load file");
  // Leave enough lifetime for the next active-query refresh to obtain a new URL.
  urlCache.set(path, { url: data.signedUrl, exp: Date.now() + 10 * 1000 });
  return data.signedUrl;
}
export function useSignedUrl(path: string | null | undefined) {
  return useQuery({
    queryKey: ["signed", path], enabled: !!path,
    staleTime: 10 * 1000,
    refetchInterval: 15 * 1000,
    refetchOnWindowFocus: "always",
    refetchOnMount: "always",
    queryFn: () => {
      if (!path) throw new Error("No file selected");
      return signedUrl(path);
    },
  });
}

export const ALLOWED_IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp", "image/svg+xml"];
export const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;

/** Strip scripts, event handlers and external refs from an SVG. Maps are always rendered via <img>, which also blocks script execution. */
export async function sanitiseSvg(file: File): Promise<Blob> {
  const text = await file.text();
  const doc = new DOMParser().parseFromString(text, "image/svg+xml");
  if (doc.querySelector("parsererror")) throw new Error("That SVG file could not be read.");
  doc.querySelectorAll("script, foreignObject, iframe, object, embed").forEach((n) => n.remove());
  doc.querySelectorAll("*").forEach((el) => {
    for (const attr of Array.from(el.attributes)) {
      const v = attr.value.trim().toLowerCase();
      if (attr.name.toLowerCase().startsWith("on")) el.removeAttribute(attr.name);
      else if ((attr.name === "href" || attr.name === "xlink:href") && !v.startsWith("#") && !v.startsWith("data:image/")) el.removeAttribute(attr.name);
    }
  });
  return new Blob([new XMLSerializer().serializeToString(doc)], { type: "image/svg+xml" });
}

export function readImageSize(file: Blob): Promise<{ w: number; h: number }> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { resolve({ w: img.naturalWidth || 2000, h: img.naturalHeight || 1400 }); URL.revokeObjectURL(url); };
    img.onerror = () => { reject(new Error("That image could not be opened.")); URL.revokeObjectURL(url); };
    img.src = url;
  });
}

export async function uploadMapImage(projectId: string, mapId: string, file: File) {
  if (!ALLOWED_IMAGE_TYPES.includes(file.type)) throw new Error("Please choose a PNG, JPG, WebP or SVG image.");
  if (file.size > MAX_UPLOAD_BYTES) throw new Error("Maps can be up to 25 MB.");
  const blob = file.type === "image/svg+xml" ? await sanitiseSvg(file) : file;
  const { w, h } = await readImageSize(blob);
  const ext = file.type.split("/")[1].replace("svg+xml", "svg").replace("jpeg", "jpg");
  const { data: prev } = await supabase.from("map_assets").select("version").eq("map_id", mapId).order("version", { ascending: false }).limit(1);
  const version = (prev?.[0]?.version ?? 0) + 1;
  const path = `${projectId}/maps/${mapId}/v${version}.${ext}`;
  const up = await supabase.storage.from("project-files").upload(path, blob, { contentType: file.type, upsert: false });
  if (up.error) throw new Error(up.error.message);
  unwrap(await supabase.from("map_assets").insert({ project_id: projectId, map_id: mapId, version, storage_path: path, mime: file.type, size_bytes: blob.size, width: w, height: h }).select("id"));
  unwrap(await supabase.from("maps").update({ image_path: path, width: w, height: h }).eq("id", mapId).select("id"));
  return { path, w, h };
}

/** Current user's role in a project: "owner" | "editor" | "viewer" | null. */
export function useMyRole(projectId: string) {
  return useQuery({ queryKey: ["my-role", projectId], queryFn: async () => {
    const { data: u } = await supabase.auth.getUser();
    if (!u.user) return null;
    const { data } = await supabase.from("project_members").select("role").eq("project_id", projectId).eq("user_id", u.user.id).maybeSingle();
    return (data?.role as "owner" | "editor" | "viewer" | undefined) ?? null;
  } });
}
