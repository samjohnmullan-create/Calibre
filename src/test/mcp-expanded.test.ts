import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToolContext } from "@lovable.dev/mcp-js";
import server from "@/lib/mcp";
import createRelationship from "@/lib/mcp/tools/create-relationship";
import updateCalendar from "@/lib/mcp/tools/update-calendar";
import uploadImage from "@/lib/mcp/tools/upload-entry-image";
import uploadGalleryImage from "@/lib/mcp/tools/upload-gallery-image";
import createMap from "@/lib/mcp/tools/create-map";
import updateMap from "@/lib/mcp/tools/update-map";
import createManuscript from "@/lib/mcp/tools/create-manuscript";
import updateManuscript from "@/lib/mcp/tools/update-manuscript";
import createChapter from "@/lib/mcp/tools/create-chapter";
import updateChapter from "@/lib/mcp/tools/update-chapter";
import createCalendar from "@/lib/mcp/tools/create-calendar";
import updateRelationship from "@/lib/mcp/tools/update-relationship";
import createEvent from "@/lib/mcp/tools/create-timeline-event";
import updateEvent from "@/lib/mcp/tools/update-timeline-event";
import getImage from "@/lib/mcp/tools/get-entry-image";
import { checkImagePath, decodeImage, MAX_IMAGE_BYTES } from "@/lib/mcp/images";
import { checkYears } from "@/lib/mcp/world-write";
import { safeAsset } from "@/lib/ek/open-worlds";
const mock = vi.hoisted(() => ({ db: { rpc: vi.fn(), from: vi.fn(), storage: { from: vi.fn() } } }));
vi.mock("@/lib/mcp/supabase", () => ({ supabaseForUser: vi.fn(async () => mock.db) }));
const world = "22222222-2222-4222-8222-222222222222";
const id = "33333333-3333-4333-8333-333333333333";
const user = "11111111-1111-4111-8111-111111111111";
const ctx = new ToolContext({ type: "oauth", principal: { sub: user, claims: { sub: user }, issuer: "https://auth.invalid", resource: "https://app.invalid/mcp", acceptedAudiences: ["authenticated"], scopes: [] }, bearer: { token: "test-only" } }, undefined, { canWriteLore: true });
function query(data: unknown) {
  const q = { select: vi.fn(), eq: vi.fn(), maybeSingle: vi.fn(async () => ({ data, error: null })) };
  q.select.mockReturnValue(q); q.eq.mockReturnValue(q); return q;
}
beforeEach(() => { vi.clearAllMocks(); mock.db.rpc.mockResolvedValue({ data: true, error: null }); });
describe("expanded admin-only MCP actions", () => {
  const tools = [createRelationship, updateRelationship, createMap, updateMap, createManuscript, updateManuscript, createChapter, updateChapter, createCalendar, updateCalendar, createEvent, updateEvent, getImage, uploadImage, uploadGalleryImage];
  for (const tool of tools) it(`${tool.name} rechecks admin rights even with stale discovery context`, async () => {
    expect(server.tools.some(t => t.name === tool.name)).toBe(true);
    mock.db.rpc.mockResolvedValue({ data: false, error: null });
    // The role guard precedes all input-dependent work in every handler.
    await expect(tool.handler({ project_id: world } as never, ctx)).rejects.toThrow("administrators");
    expect(mock.db.from).not.toHaveBeenCalled(); expect(mock.db.storage.from).not.toHaveBeenCalled();
  });
  it("refuses relationship references from another world", async () => {
    mock.db.from.mockReturnValueOnce(query({ id: world })).mockReturnValue(query(null));
    await expect(createRelationship.handler({ project_id: world, relationship_id: id, source_id: id, target_id: user, rel_type: "controls", notes: "", valid_from: null, valid_to: null }, ctx)).rejects.toThrow("this world");
  });
  it("refuses stale calendar updates", async () => {
    mock.db.from.mockReturnValueOnce(query({ id: world })).mockReturnValueOnce(query({ updated_at: "2026-11-19T01:00:00Z" }));
    await expect(updateCalendar.handler({ project_id: world, calendar_id: id, expected_updated_at: "2026-11-19T00:00:00Z", name: "New", year_suffix: undefined, months: undefined, weekdays: undefined }, ctx)).rejects.toThrow("changed");
  });
  it("does not replace existing map artwork or disturb calibration", async () => {
    mock.db.from.mockReturnValueOnce(query({ id: world })).mockReturnValueOnce(query({ id, name: "Map", image_path: `${world}/map.png`, updated_at: "2026-11-19T00:00:00Z" }));
    await expect(uploadImage.handler({ project_id: world, kind: "map", record_id: id, expected_updated_at: "2026-11-19T00:00:00Z", image_base64: "AAAA" }, ctx)).rejects.toThrow("calibration");
    expect(mock.db.storage.from).not.toHaveBeenCalled();
  });
  it("registers first MCP map uploads in the same version format accepted by Open Worlds", async () => {
    const stamp="2026-11-19T00:00:00Z",path=world+"/maps/"+id+"/v1.png";
    const history={...query(null),limit:vi.fn(async()=>({data:[],error:null}))};
    history.select.mockReturnValue(history);history.eq.mockReturnValue(history);
    const update={...query({id,name:"Map",updated_at:stamp}),update:vi.fn(),is:vi.fn()};
    update.select.mockReturnValue(update);update.eq.mockReturnValue(update);update.update.mockReturnValue(update);update.is.mockReturnValue(update);
    const asset={insert:vi.fn(async(_row:{map_id:string;project_id:string;storage_path:string;size_bytes:number;mime:string})=>({error:null}))};
    const bucket={upload:vi.fn(async()=>({error:null})),remove:vi.fn()};
    mock.db.storage.from.mockReturnValue(bucket);
    mock.db.from.mockReturnValueOnce(query({id:world})).mockReturnValueOnce(query({id,name:"Map",image_path:null,updated_at:stamp})).mockReturnValueOnce(history).mockReturnValueOnce(update).mockReturnValueOnce(asset);
    const result=await uploadImage.handler({project_id:world,kind:"map",record_id:id,expected_updated_at:stamp,image_base64:"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl6T7sAAAAASUVORK5CYII="},ctx);
    expect(result.structuredContent).toMatchObject({saved:true,width:1,height:1});
    expect(bucket.upload).toHaveBeenCalledWith(path,expect.any(Uint8Array),{contentType:"image/png",upsert:false});
    expect(asset.insert).toHaveBeenCalledWith(expect.objectContaining({storage_path:path,version:1}));
    expect(safeAsset({id,project_id:world,parent_map_id:null,lore_entry_id:null,name:"Map",scale:"world",image_path:path,width:1,height:1},asset.insert.mock.calls[0][0],world)).toBe(true);
  });
  it("does not overwrite history when an empty map still has registered assets",async()=>{
    const stamp="2026-11-19T00:00:00Z";
    const history={...query(null),limit:vi.fn(async()=>({data:[{id}],error:null}))};
    history.select.mockReturnValue(history);history.eq.mockReturnValue(history);
    mock.db.from.mockReturnValueOnce(query({id:world})).mockReturnValueOnce(query({id,name:"Map",image_path:null,updated_at:stamp})).mockReturnValueOnce(history);
    await expect(uploadImage.handler({project_id:world,kind:"map",record_id:id,expected_updated_at:stamp,image_base64:"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl6T7sAAAAASUVORK5CYII="},ctx)).rejects.toThrow("Existing map artwork history");
    expect(mock.db.storage.from).not.toHaveBeenCalled();
  });
  it("refuses invalid image data and enforces 4 MB", () => {
    expect(MAX_IMAGE_BYTES).toBe(4194304);
    for (const input of ["https://example.com/x.png", "data:image/png;base64,AAAA", "AAAA", "A".repeat(5592409)]) expect(() => decodeImage(input)).toThrow();
  });
  it("returns the existing private gallery image on retry without uploading again", async () => {
    const saved = { id, caption: "Reference", created_at: "2026-11-19T00:00:00Z", storage_path: `${world}/gallery/file.png` };
    mock.db.from.mockReturnValueOnce(query({ id: world })).mockReturnValueOnce(query({ id })).mockReturnValueOnce(query(saved));
    const result = await uploadGalleryImage.handler({ project_id: world, entry_id: id, image_id: id, caption: "Reference", image_base64: "AAAA" }, ctx);
    expect(result.structuredContent).toEqual({ image: { id, caption: saved.caption, created_at: saved.created_at }, already_exists: true });
    expect(mock.db.storage.from).not.toHaveBeenCalled();
  });
  it("uploads gallery artwork and registers it against the lore entry without returning its storage path", async () => {
    const saved = { id, caption: "Reference", created_at: "2026-11-19T00:00:00Z" };
    const insert = { ...query(null), insert: vi.fn(), single: vi.fn(async () => ({ data: saved, error: null })) };
    insert.select.mockReturnValue(insert); insert.insert.mockReturnValue(insert);
    const bucket = { upload: vi.fn(async () => ({ error: null })) };
    mock.db.storage.from.mockReturnValue(bucket);
    mock.db.from.mockReturnValueOnce(query({ id: world })).mockReturnValueOnce(query({ id })).mockReturnValueOnce(query(null)).mockReturnValueOnce(insert);
    const result = await uploadGalleryImage.handler({ project_id: world, entry_id: id, image_id: id, caption: "Reference", image_base64: "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl6T7sAAAAASUVORK5CYII=" }, ctx);
    expect(bucket.upload).toHaveBeenCalledWith(expect.stringMatching(new RegExp(`^${world}/gallery/${id}/`)), expect.any(Uint8Array), { contentType: "image/png", upsert: false });
    expect(insert.insert).toHaveBeenCalledWith(expect.objectContaining({ project_id: world, lore_entry_id: id, id, caption: "Reference" }));
    expect(result.structuredContent).toEqual({ image: saved, width: 1, height: 1, already_exists: false });
  });
  it("accepts PNG bytes without resizing or cropping", () => {
    const image = decodeImage("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl6T7sAAAAASUVORK5CYII=");
    expect(image).toMatchObject({ width: 1, height: 1, mime: "image/png" });
  });
  it("validates image-sized base64 without overflowing the regex stack", () => {
    expect(() => decodeImage("A".repeat(5_500_000))).toThrow("Invalid or unsupported image");
  });
  it("rejects private image paths belonging to someone else's world", () => {
    expect(() => checkImagePath(world, `${user}/image.png`)).toThrow("this world");
    expect(() => checkImagePath(world, `${world}/../other/image.png`)).toThrow("this world");
  });
  it("validates fictional event and relationship year ordering", () => {
    expect(() => checkYears(10, 9)).toThrow("before"); expect(() => checkYears(-50, 20)).not.toThrow();
  });
});
