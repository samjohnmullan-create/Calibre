// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { loadArtworkReferences } from "@/lib/ek/ai/artwork-reference.server";

function client({ allowed = true, galleryError = false, missing = false, gallery = [] as { storage_path: string; caption: string }[] } = {}) {
  const png = new Blob([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 0])], { type: "application/octet-stream" });
  const download = vi.fn().mockResolvedValue({ data: missing ? null : png, error: missing ? new Error("missing") : null });
  const query = { select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), order: vi.fn().mockReturnThis(), range: vi.fn().mockResolvedValue({ data: gallery, error: galleryError ? new Error("offline") : null }) };
  const db = { rpc: vi.fn().mockResolvedValue({ data: allowed, error: null }), from: vi.fn().mockReturnValue(query), storage: { from: vi.fn().mockReturnValue({ download }) } };
  return { db: db as unknown as SupabaseClient<Database>, download, query };
}

describe("server-resolved private art references", () => {
  it("loads canonical cover and gallery artwork through the caller client, scoped to this entry and world", async () => {
    const { db, download, query } = client({ gallery: [{ storage_path: "p/gallery/e/1.png", caption: "Imported fox" }] });
    const refs = await loadArtworkReferences(db, "p", "e", { cover_path: "p/covers/fox.png" });
    expect(download.mock.calls.map(([path]) => path)).toEqual(["p/covers/fox.png", "p/gallery/e/1.png"]);
    expect(query.eq).toHaveBeenCalledWith("project_id", "p"); expect(query.eq).toHaveBeenCalledWith("lore_entry_id", "e");
    expect(refs.map((r) => r.image.type)).toEqual(["image/png", "image/png"]);
  });
  it("does not load files or gallery rows for viewers", async () => {
    const { db, download, query } = client({ allowed: false });
    await expect(loadArtworkReferences(db, "p", "e", { cover_path: "p/c.png" })).rejects.toThrow(/owners and editors/);
    expect(download).not.toHaveBeenCalled(); expect(query.range).not.toHaveBeenCalled();
  });
  it("fails closed when the gallery cannot be read instead of creating unrelated art", async () => {
    const { db, download } = client({ galleryError: true });
    await expect(loadArtworkReferences(db, "p", "e", {})).rejects.toThrow(/could not be checked/); expect(download).not.toHaveBeenCalled();
  });
  it("does not silently skip missing canonical references", async () => {
    const { db } = client({ missing: true });
    await expect(loadArtworkReferences(db, "p", "e", { cover_path: "p/c.png" })).rejects.toThrow(/Restore or remove/);
  });
  it("rejects foreign-world references before fetching their bytes", async () => {
    const { db, download } = client();
    await expect(loadArtworkReferences(db, "p", "e", { cover_path: "other/c.png" })).rejects.toThrow(/does not belong/); expect(download).not.toHaveBeenCalled();
  });
  it("excludes clothing's already-loaded base figure without skipping other references", async () => {
    const { db, download } = client();
    const refs = await loadArtworkReferences(db, "p", "e", { cover_path: "p/c.png", properties: [{ key: "Figure image", value: "p/base.png" }] }, "p/base.png");
    expect(refs.map(r => r.path)).toEqual(["p/c.png"]); expect(download).toHaveBeenCalledTimes(1);
  });
});

describe("canonical identity pins", () => {
  const properties = [{key:"_identity_face",value:"p/gallery/face.png"},{key:"_identity_body",value:"p/gallery/body.png"}];
  const gallery = [{storage_path:"p/gallery/body.png",caption:"Body"},{storage_path:"p/gallery/face.png",caption:"Face"}];
  it("uses pinned face first instead of the latest cover", async () => {
    const {db,download} = client({gallery});
    const refs = await loadArtworkReferences(db,"p","e",{cover_path:"p/new-cover.png",properties},undefined,{limit:2,preferIdentity:true});
    expect(refs.map(r=>r.path)).toEqual(["p/gallery/face.png","p/gallery/body.png"]);
    expect(download).toHaveBeenCalledTimes(2);
  });
  it("honors a manual override", async () => {
    const {db} = client({gallery});
    const refs=await loadArtworkReferences(db,"p","e",{cover_path:"p/new-cover.png",properties},undefined,{limit:1,preferIdentity:true,paths:["p/new-cover.png"]});
    expect(refs.map(r=>r.path)).toEqual(["p/new-cover.png"]);
  });
  it("does not authorize or silently replace missing pins", async () => {
    const {db,download}=client();
    await expect(loadArtworkReferences(db,"p","e",{properties},undefined,{limit:4,preferIdentity:true})).rejects.toThrow(/pinned identity/);
    expect(download).not.toHaveBeenCalled();
  });
});
