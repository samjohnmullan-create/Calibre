import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthContext, ToolContext } from "@lovable.dev/mcp-js";
import { createTanStackMcpHandler } from "@lovable.dev/mcp-js/stacks/tanstack";
import { withMcpClient } from "@lovable.dev/mcp-js/testing/server";
import server from "@/lib/mcp";
import createLore from "@/lib/mcp/tools/create-lore-entry";
import updateLore from "@/lib/mcp/tools/update-lore-entry";
import { createWorld, updateWorld } from "@/lib/mcp/tools/worlds";
import { canWriteLore, openOwnedWorld } from "@/lib/mcp/access";
import { appendBody, mergeFacts, validateFacts } from "@/lib/mcp/lore-write";
import { documentRecoveryTools, validateRichNode, editRichDocument, previewDocumentEdit, applyDocumentEdit, previewRevision, restoreRevision, removeFact } from "@/lib/mcp/tools/document-recovery";
import searchWorldContent from "@/lib/mcp/tools/search-world-content";
import { worldAdministrationTools, inspectCollaborators, createWorldInvite, manageWorldInvite, changeWorldMember, saveRealm, saveCustomType, saveEra, removeEra, removeRelationship, inviteReference, pgTextArray } from "@/lib/mcp/tools/world-administration";
import { advancedAudioTools, previewNarrationBatch, queueNarrationBatch, previewAudioMix, saveAudioMix, prepareAudiobook, exportAudiobook, importRecording } from "@/lib/mcp/tools/advanced-audio";
import { decodePcmWav, joinPcmClips } from "@/lib/ek/audio-pcm";
import { encodeSceneWav, EXPORT_RATE } from "@/lib/ek/scene-audio-export";
import { bookAudioPlanSchema, reviewBookAudioOrder } from "@/lib/ek/audio-package-plan";
import { createHash } from "node:crypto";
import { advancedWritingTools, getWritingPlan, saveBookProfile, saveChapterVoice, saveThread, removeThread, saveRecap, readWritingDraft, generateWriting } from "@/lib/mcp/tools/advanced-writing";
import getManuscriptContent from "@/lib/mcp/tools/get-manuscript-content";
import { blankProfile } from "@/lib/ek/manuscript-style";
import { advancedAtlasTools, calculateCalibration, changeTerrain, previewCalibration, applyCalibration, previewTerrain, readGeography } from "@/lib/mcp/tools/advanced-atlas";
import { manualTerrainDraft } from "@/lib/ek/terrain-edit";
import { naturalForgeParityTools, editReaction, previewPreparation, approvePreparation, editSpeciesResponse, editVariant, editLexeme } from "@/lib/mcp/tools/natural-forge-parity";
import { emptyIngredient, readIngredientProfile, writeIngredientProfile } from "@/lib/ek/ingredient-profile";
import { emptyPreparation, writePreparation } from "@/lib/ek/natural-forge";
import { readLexicon } from "@/lib/ek/language-forge";
import { speciesAnatomyTools, saveSpeciesGroup, setSpeciesTrait, setSpeciesVisibility, saveMarking, changeMarking, saveCallouts } from "@/lib/mcp/tools/species-anatomy";
import { readRaces, saveRace } from "@/lib/ek/species-races";
import { readSpeciesRules } from "@/lib/ek/species-questionnaire";
import { emptyMarking, writeMarkings } from "@/lib/ek/anatomical-markings";
import { publicationTools, accessReport, editionReviewDigest, getPublication, previewPublication, publishEdition, unpublishEdition, rotateEditionLink } from "@/lib/mcp/tools/publication-access";
import { mediaWorkspaceTools, assignArtwork, classifySpeciesArtwork, setGalleryCaption, unlinkGalleryImage, protectedCaption, ensureUnlinked, getOwnedArtwork } from "@/lib/mcp/tools/media-workspace";
import { audioWorkspaceTools, queueLoreRecording, queueNarration, saveAudioBrief, saveCulturalDesign, validateAudioBytes, deleteAudio } from "@/lib/mcp/tools/audio-workspace";
import { worldAudioName } from "@/lib/ek/world-audio";
import { wardrobeSceneTools, editWardrobeDesign, saveWardrobeAsset, applyWardrobeAsset, setScene, reorderShots, removeShot, generateSceneDraft } from "@/lib/mcp/tools/wardrobe-scene";
import { wardrobeOf, saveWardrobe } from "@/lib/ek/wardrobe";
import { savedOutfits } from "@/lib/ek/clothing";
import { emptyScene, newSceneMember, saveScene, writeStoryboard } from "@/lib/ek/scene-studio";
import { characterWorkspaceTools, checkedCollection, setMemory, setAttitude, setBloodline, setSpecies, setVoice, removePersonalRecord } from "@/lib/mcp/tools/character-workspace";
import { readMemories, MEMORY_KEY } from "@/lib/ek/character-memories";
import { atlasWritingTools, setBeat, setIdea, setPlacement, setLayer, deleteWorkspaceRecord, replaceChapter, validatePlacement } from "@/lib/mcp/tools/atlas-writing";
import { ownerWorkspaceTools, getOwnerLore, deleteOwnerLore, replaceDocumentText, indexLoreDocument, documentChunk, updateOwnerMetadata } from "@/lib/mcp/tools/owner-workspace";

const mock = vi.hoisted(() => ({ db: { rpc: vi.fn(), from: vi.fn(), storage:{from:vi.fn()} } }));
const publicationMock=vi.hoisted(()=>({ownerPublication:vi.fn(),ownerView:vi.fn((current)=>current),preparePublication:vi.fn(),savePublication:vi.fn(),changePublication:vi.fn()}));
vi.mock("@/lib/ek/open-worlds.server",()=>publicationMock);
vi.mock("@/lib/mcp/supabase", () => ({ supabaseForUser: vi.fn(async () => mock.db) }));
const user = "11111111-1111-4111-8111-111111111111";
const world = "22222222-2222-4222-8222-222222222222";
const entry = "33333333-3333-4333-8333-333333333333";
const principal = { sub: user, claims: { sub: user }, issuer: "https://auth.invalid", resource: "https://app.invalid/mcp", acceptedAudiences: ["authenticated"], scopes: [] };
const auth = new AuthContext({ type: "oauth", principal, bearer: { token: "test-only" } });
const ctx = new ToolContext({ type: "oauth", principal, bearer: { token: "test-only" } }, undefined, { canWriteLore: true });
const updateInput = { project_id: world, entry_id: entry, expected_updated_at: "2026-11-19T00:00:00Z", name: "Vale", summary: undefined, tags: undefined, properties: undefined, append_text: undefined };
function query(data: unknown) {
  const q = { select: vi.fn(), eq: vi.fn(), maybeSingle: vi.fn(async () => ({ data, error: null })) };
  q.select.mockReturnValue(q); q.eq.mockReturnValue(q); return q;
}
beforeEach(() => { vi.clearAllMocks(); mock.db.rpc.mockResolvedValue({ data: true, error: null }); });

describe("admin-only assistant writing", () => {
  it("loads role using verified caller identity, not tool input", async () => {
    expect(await canWriteLore(auth)).toBe(true);
    expect(mock.db.rpc).toHaveBeenCalledWith("has_role", { _user_id: user, _role: "admin" });
  });
  it("rejects ordinary users even when a stale catalog context says writing is allowed", async () => {
    mock.db.rpc.mockResolvedValue({ data: false, error: null });
    await expect(createLore.handler({ project_id: world, entry_id: entry, type: "region", name: "Vale", summary: "", tags: [], properties: [], text: "" }, ctx)).rejects.toThrow("administrators");
    expect(mock.db.from).not.toHaveBeenCalled();
  });
  it("rejects updates for ordinary users", async () => {
    mock.db.rpc.mockResolvedValue({ data: false, error: null });
    await expect(updateLore.handler(updateInput, ctx)).rejects.toThrow("administrators");
  });
  it("rejects other people's worlds even for administrators", async () => {
    const q = query(null); mock.db.from.mockReturnValue(q);
    await expect(openOwnedWorld(auth, world)).rejects.toThrow("worlds you own");
    expect(q.eq).toHaveBeenCalledWith("owner_id", user);
    expect(q.eq).toHaveBeenCalledWith("id", world);
  });
  it("fails closed if role lookup fails", async () => {
    mock.db.rpc.mockResolvedValue({ data: null, error: {} });
    await expect(canWriteLore(auth)).rejects.toThrow("Could not check");
  });
  it("prevents updates from overwriting newer saved lore", async () => {
    mock.db.from.mockReturnValueOnce(query({ id: world })).mockReturnValueOnce(query({ updated_at: "2026-11-19T01:00:00Z" }));
    await expect(updateLore.handler(updateInput, ctx)).rejects.toThrow("changed");
    expect(mock.db.from).toHaveBeenCalledTimes(2);
  });
  it("creates worlds using the authenticated owner and handles a duplicate request", async () => {
    const saved = { id: world, name: "Vale", template: "world" };
    const insert = { ...query(null), insert: vi.fn(), single: vi.fn(async () => ({ data: null, error: { code: "23505" } })) };
    insert.select.mockReturnValue(insert); insert.insert.mockReturnValue(insert);
    const existing = query(saved);
    mock.db.from.mockReturnValueOnce(query(null)).mockReturnValueOnce(insert).mockReturnValueOnce(existing);
    const result = await createWorld.handler({ world_id: world, name: "Vale", template: "world", description: undefined }, ctx);
    expect(insert.insert).toHaveBeenCalledWith({ id: world, owner_id: user, name: "Vale", template: "world", description: undefined });
    expect(existing.eq).toHaveBeenCalledWith("owner_id", user);
    expect(result.structuredContent).toMatchObject({ world: saved, already_exists: true });
  });
  it("rejects world creation if admin rights were revoked after tool discovery", async () => {
    mock.db.rpc.mockResolvedValue({ data: false, error: null });
    await expect(createWorld.handler({ world_id: world, name: "Vale", template: "world", description: undefined }, ctx)).rejects.toThrow("administrators");
    expect(mock.db.from).not.toHaveBeenCalled();
  });
  it("rejects a stale world update", async () => {
    mock.db.from.mockReturnValueOnce(query({ id: world })).mockReturnValueOnce(query({ updated_at: "2026-11-19T01:00:00Z" }));
    await expect(updateWorld.handler({ project_id: world, expected_updated_at: "2026-11-19T00:00:00Z", name: "Vale", description: undefined }, ctx)).rejects.toThrow("changed");
    expect(mock.db.from).toHaveBeenCalledTimes(2);
  });
  it("preserves existing secret sections and mentions when appending text", () => {
    const body = { type: "doc", content: [{ type: "secret", content: [{ type: "text", text: "Hidden" }] }, { type: "mention", attrs: { id: entry } }] };
    expect(appendBody(body, "New lore")).toEqual({ type: "doc", content: [...body.content, { type: "paragraph", content: [{ type: "text", text: "New lore" }] }] });
  });
  it("merges authored facts without erasing artwork or other facts", () => {
    expect(mergeFacts([{ key: "Climate", value: "Cold" }, { key: "banner_path", value: "private.webp" }, { key: "Terrain", value: "Hills" }], [{ key: "Climate", value: "Warm" }])).toEqual([{ key: "banner_path", value: "private.webp" }, { key: "Terrain", value: "Hills" }, { key: "Climate", value: "Warm" }]);
    expect(() => validateFacts([{ key: "banner_path", value: "replace" }])).toThrow("system properties");
  });
});

describe("actual tools/list discovery", () => {
  afterEach(() => vi.unstubAllEnvs());
  for (const admin of [false, true]) it(`advertises ${admin ? 158 : 24} tools for ${admin ? "admin" : "ordinary"} callers`, async () => {
    vi.stubEnv("CALIBRE_MCP_PAID_GENERATION", "false");
    vi.stubEnv("CALIBRE_MCP_PAID_AUDIO", "false");
    vi.stubEnv("CALIBRE_MCP_PAID_WRITING", "false");
    // Isolate catalog filtering from the unchanged OAuth verifier; no public route is created.
    const handler = createTanStackMcpHandler({ ...server, auth: undefined, createAppContext: async () => ({ canWriteLore: admin }) });
    const names = await withMcpClient({ endpoint: "https://app.invalid/mcp", handler: request => handler({ request }) }, async client => {
      const tools = (await client.listTools()).tools.map(t => t.name);
      if (!admin) {
        await expect(client.callTool({ name: "create_lore_entry", arguments: { project_id: world, entry_id: entry, type: "region", name: "Vale", summary: "", tags: [], properties: [] } })).rejects.toThrow("not found");
      }
      return tools;
    });
    expect(names).toHaveLength(admin ? 158 : 24);
    expect(names).toContain("get_lore_entry");
    for (const tool of [...ownerWorkspaceTools,...atlasWritingTools,...characterWorkspaceTools,...wardrobeSceneTools.filter(t=>t!==generateSceneDraft)]) expect(names.includes(tool.name)).toBe(admin);
    expect(names.includes("generate_scene_draft")).toBe(false);
    for(const tool of audioWorkspaceTools.filter(t=>t!==queueLoreRecording&&t!==queueNarration))expect(names.includes(tool.name)).toBe(admin);
    for(const tool of [...mediaWorkspaceTools,...publicationTools,...speciesAnatomyTools,...naturalForgeParityTools,...advancedAtlasTools])expect(names.includes(tool.name)).toBe(admin);
    for(const tool of advancedWritingTools.filter(t=>t!==generateWriting))expect(names.includes(tool.name)).toBe(admin);
    expect(names).not.toContain("generate_reviewed_spark_writing");
    for(const tool of advancedAudioTools.filter(t=>t!==queueNarrationBatch))expect(names.includes(tool.name)).toBe(admin);
    expect(names).not.toContain("queue_reviewed_narration_batch");
    for(const tool of [...worldAdministrationTools,...documentRecoveryTools])expect(names.includes(tool.name)).toBe(admin);
    expect(names).toContain("get_mcp_access_report");
    expect(names).not.toContain("queue_lore_audio");expect(names).not.toContain("queue_chapter_narration_segment");
    for (const name of ["list_image_models","get_model_cost","get_system_health","list_gallery","get_generation_status"]) expect(names.includes(name)).toBe(admin);
    for (const name of ["generate_artwork","generate_transparent_asset","generate_reference_sheet","edit_image","generate_outfit"]) expect(names).not.toContain(name);
    expect(names.includes("create_lore_entry")).toBe(admin);
    expect(names.includes("update_lore_entry")).toBe(admin);
    for (const name of ["create_world", "update_world", "create_relationship", "update_relationship", "create_map", "update_map", "create_manuscript", "update_manuscript", "create_chapter", "update_chapter", "create_calendar", "update_calendar", "create_timeline_event", "update_timeline_event", "get_entry_image", "upload_entry_image", "upload_gallery_image"]) expect(names.includes(name)).toBe(admin);
  });
  it("advertises paid tools only for administrators when enabled", async () => {
    vi.stubEnv("CALIBRE_MCP_PAID_GENERATION","true");
    vi.stubEnv("CALIBRE_MCP_PAID_AUDIO","true");
    vi.stubEnv("CALIBRE_MCP_PAID_WRITING","true");
    for(const admin of [false,true]) {
      const handler=createTanStackMcpHandler({...server,auth:undefined,createAppContext:async()=>({canWriteLore:admin})});
      const names=await withMcpClient({endpoint:"https://app.invalid/mcp",handler:request=>handler({request})},async client=>(await client.listTools()).tools.map(t=>t.name));
      expect(names).toHaveLength(admin?168:24);
      expect(names.includes("generate_scene_draft")).toBe(admin);
      expect(names.includes("generate_reviewed_spark_writing")).toBe(admin);
      expect(names.includes("queue_reviewed_narration_batch")).toBe(admin);
      expect(names.includes("queue_lore_audio")).toBe(admin);expect(names.includes("queue_chapter_narration_segment")).toBe(admin);
      for(const name of ["generate_artwork","generate_transparent_asset","generate_reference_sheet","edit_image","generate_outfit"]) expect(names.includes(name)).toBe(admin);
    }
  });
});

describe("owner-only complete creative workspace tools", () => {
  const version="2026-11-19T00:00:00Z";
  const metadata={id:entry,project_id:world,name:"Vale",type:"flora",updated_at:version,is_secret:true,start_year:null,end_year:null,body:{type:"doc",content:[{type:"secret",content:[{type:"paragraph",content:[{type:"text",text:"Hidden lore",marks:[{type:"bold"}]}]}]},{type:"mention",attrs:{id:entry,label:"Vale"}}]},properties:[{key:"_fictional_ingredient_profile",value:"{\"version\":1,\"attributes\":[],\"modifiers\":[]}"}]};
  for (const tool of ownerWorkspaceTools) it(tool.name+" rechecks revoked administrator rights",async()=>{
    mock.db.rpc.mockResolvedValue({data:false,error:null});
    await expect(tool.handler({project_id:world} as never,ctx)).rejects.toThrow("administrators");
    expect(mock.db.from).not.toHaveBeenCalled();
  });
  it("refuses complete private document access in another owner's world",async()=>{
    mock.db.from.mockReturnValueOnce(query(null));
    await expect(getOwnerLore.handler({project_id:world,entry_id:entry,section:"body",char_offset:0,max_chars:12000},ctx)).rejects.toThrow("worlds you own");
    expect(mock.db.from).toHaveBeenCalledTimes(1);
  });
  it("reads owner-authorized hidden rich content and exact specialist keys",async()=>{
    mock.db.from.mockReturnValueOnce(query({id:world})).mockReturnValueOnce(query(metadata)).mockReturnValueOnce(query({id:world})).mockReturnValueOnce(query(metadata));
    const body=await getOwnerLore.handler({project_id:world,entry_id:entry,section:"body",char_offset:0,max_chars:12000},ctx);
    const props=await getOwnerLore.handler({project_id:world,entry_id:entry,section:"properties",char_offset:0,max_chars:12000},ctx);
    expect(JSON.parse(body.structuredContent.json_chunk as string)).toEqual(metadata.body);
    expect(JSON.parse(props.structuredContent.json_chunk as string)).toEqual(metadata.properties);
  });
  it("preserves formatting, secret blocks and mentions during exact text edits",()=>{
    const next=replaceDocumentText(metadata.body,"Hidden lore","Corrected secret");
    expect(next).toEqual({...metadata.body,content:[{type:"secret",content:[{type:"paragraph",content:[{type:"text",text:"Corrected secret",marks:[{type:"bold"}]}]}]},{type:"mention",attrs:{id:entry,label:"Vale"}}]});
    expect(indexLoreDocument(next)).toBe("Corrected secret\nVale");
    expect(()=>replaceDocumentText(metadata.body,"Not present","New")).toThrow("exactly one");
    expect(()=>replaceDocumentText({type:"doc",content:[{type:"text",text:"aaa"}]},"aa","b")).toThrow("exactly one");
  });
  it("pages exact JSON without dropping specialist fields",()=>{
    const raw=JSON.stringify(metadata.properties);
    const first=documentChunk(metadata.properties,0,20), second=documentChunk(metadata.properties,20,raw.length);
    expect(first.section.next_offset).toBe(20);
    expect(first.json_chunk+second.json_chunk).toBe(raw);
    expect(second.section.next_offset).toBeNull();
  });
  it("blocks revealing a secret without explicit approval",async()=>{
    mock.db.from.mockReturnValueOnce(query({id:world})).mockReturnValueOnce(query(metadata));
    await expect(updateOwnerMetadata.handler({project_id:world,entry_id:entry,expected_updated_at:version,is_secret:false} as never,ctx)).rejects.toThrow("Explicit approval");
    expect(mock.db.from).toHaveBeenCalledTimes(2);
  });
  it("rejects deletion on stale version or wrong name before writing",async()=>{
    mock.db.from.mockReturnValueOnce(query({id:world})).mockReturnValueOnce(query(metadata)).mockReturnValueOnce(query({id:world})).mockReturnValueOnce(query(metadata));
    await expect(deleteOwnerLore.handler({project_id:world,entry_id:entry,expected_updated_at:"2026-11-18T00:00:00Z",confirm_name:"Vale",approval:"delete_one_lore_entry"},ctx)).rejects.toThrow("changed");
    await expect(deleteOwnerLore.handler({project_id:world,entry_id:entry,expected_updated_at:version,confirm_name:"Other",approval:"delete_one_lore_entry"},ctx)).rejects.toThrow("exact current entry name");
    expect(mock.db.from).toHaveBeenCalledTimes(4);
  });
  it("scopes an explicitly approved deletion and verifies a deleted row",async()=>{
    const q={...query({id:entry}),delete:vi.fn()};q.delete.mockReturnValue(q);q.eq.mockReturnValue(q);q.select.mockReturnValue(q);
    mock.db.from.mockReturnValueOnce(query({id:world})).mockReturnValueOnce(query(metadata)).mockReturnValueOnce(q);
    const res=await deleteOwnerLore.handler({project_id:world,entry_id:entry,expected_updated_at:version,confirm_name:"Vale",approval:"delete_one_lore_entry"},ctx);
    expect(q.delete).toHaveBeenCalledOnce();expect(q.eq).toHaveBeenCalledWith("project_id",world);expect(q.eq).toHaveBeenCalledWith("id",entry);expect(q.eq).toHaveBeenCalledWith("updated_at",version);
    expect(res.structuredContent).toMatchObject({deleted:true,entry_id:entry});
  });
});

describe("Atlas and Writing Studio owner editing",()=>{
  const v="2026-11-19T00:00:00Z";
  const input={project_id:world,record_id:entry,expected_updated_at:v};
  for(const tool of atlasWritingTools)it(tool.name+" rechecks admin before touching workspace data",async()=>{
    mock.db.rpc.mockResolvedValue({data:false,error:null});
    await expect(tool.handler({project_id:world} as never,ctx)).rejects.toThrow("administrators");
    expect(mock.db.from).not.toHaveBeenCalled();
  });
  it("rejects invalid normalized geometry and degenerate areas",()=>{
    expect(()=>validatePlacement("marker",[[1.2,0]])).toThrow("normalized");
    expect(()=>validatePlacement("label",[[0,0],[1,1]])).toThrow("one point");
    expect(()=>validatePlacement("line",[[0,0],[0,0]])).toThrow("distinct vertices");
    expect(()=>validatePlacement("area",[[0,0],[0.5,0.5],[1,1]])).toThrow("enclosed");
    expect(()=>validatePlacement("area",[[0,0],[1,0],[1,1]])).not.toThrow();
  });
  it("does not edit a beat belonging to another chapter",async()=>{
    mock.db.from.mockReturnValueOnce(query({id:world})).mockReturnValueOnce(query({id:entry})).mockReturnValueOnce(query({id:entry,chapter_id:user,updated_at:v}));
    await expect(setBeat.handler({...input,chapter_id:entry,text:"New beat"} as never,ctx)).rejects.toThrow("different chapter");
    expect(mock.db.from).toHaveBeenCalledTimes(3);
  });
  it("refuses reserved manuscript documents",async()=>{
    mock.db.from.mockReturnValueOnce(query({id:world})).mockReturnValueOnce(query({id:entry})).mockReturnValueOnce(query({id:entry,manuscript_id:entry,sort_order:-2147483648,updated_at:v}));
    await expect(setIdea.handler({...input,manuscript_id:entry,text:"Changed"} as never,ctx)).rejects.toThrow("reserved");
    expect(mock.db.from).toHaveBeenCalledTimes(3);
  });
  it("requires the current layer to be unlocked before changing a placement",async()=>{
    mock.db.from.mockReturnValueOnce(query({id:world})).mockReturnValueOnce(query({id:entry})).mockReturnValueOnce(query({id:entry,map_id:entry,kind:"marker",layer_id:user,updated_at:v})).mockReturnValueOnce(query({id:user,locked:true,visible:true,category:"settlements"}));
    await expect(setPlacement.handler({...input,map_id:entry,geometry:[[0.5,0.5]]} as never,ctx)).rejects.toThrow("locked");
    expect(mock.db.from).toHaveBeenCalledTimes(4);
  });
  it("rejects a stale layer snapshot before mutating",async()=>{
    const expected={name:"Roads",category:"infrastructure",color:"#b07a3c",opacity:1,locked:false,visible:true,sort:2};
    mock.db.from.mockReturnValueOnce(query({id:world})).mockReturnValueOnce(query({id:entry,...expected,locked:true}));
    await expect(setLayer.handler({project_id:world,layer_id:entry,expected,name:"Routes"} as never,ctx)).rejects.toThrow("Layer changed");
    expect(mock.db.from).toHaveBeenCalledTimes(2);
  });
  it("protects reserved documents from deletion",async()=>{
    mock.db.from.mockReturnValueOnce(query({id:world})).mockReturnValueOnce(query({id:entry,sort_order:-2147483647}));
    await expect(deleteWorkspaceRecord.handler({...input,domain:"story_ideas",approval:"delete_one_workspace_record"},ctx)).rejects.toThrow("reserved");
    expect(mock.db.from).toHaveBeenCalledTimes(2);
  });
  it("indexes the entire chapter after a rich passage edit, not only 20,000 characters",async()=>{
    const long="word ".repeat(5000);
    const content={type:"doc",content:[{type:"paragraph",content:[{type:"text",text:long+"original"}]}]};
    const q={...query({id:entry,title:"Chapter",word_count:5001,updated_at:v}),update:vi.fn()};
    q.update.mockReturnValue(q);q.select.mockReturnValue(q);q.eq.mockReturnValue(q);
    mock.db.from.mockReturnValueOnce(query({id:world})).mockReturnValueOnce(query({content,updated_at:v})).mockReturnValueOnce(q);
    await replaceChapter.handler({project_id:world,chapter_id:entry,expected_updated_at:v,old_text:"original",new_text:"revision"},ctx);
    expect(q.update).toHaveBeenCalledWith(expect.objectContaining({content_text:long+"revision\n",word_count:5001}));
    expect(q.eq).toHaveBeenCalledWith("updated_at",v);
  });
});

describe("character intelligence MCP access",()=>{
  const version="2026-11-19T00:00:00Z";
  const args={project_id:world,entry_id:entry,expected_updated_at:version};
  const character={id:entry,name:"Vale",type:"character",updated_at:version,properties:[]};
  const memory={id:entry,title:"The crossing",kind:"Personal memory" as const,account:"My account",emotion:"Fear",effect:"Caution",private:true};
  for(const tool of characterWorkspaceTools)it(tool.name+" rechecks admin before touching character data",async()=>{
    mock.db.rpc.mockResolvedValue({data:false,error:null});
    await expect(tool.handler({project_id:world} as never,ctx)).rejects.toThrow("administrators");
    expect(mock.db.from).not.toHaveBeenCalled();
  });
  it("refuses to drop malformed or duplicate legacy memories",()=>{
    expect(()=>checkedCollection([{key:MEMORY_KEY,value:"broken"}],MEMORY_KEY,readMemories)).toThrow("Malformed");
    expect(()=>checkedCollection([{key:MEMORY_KEY,value:JSON.stringify([memory,memory])}],MEMORY_KEY,readMemories)).toThrow("duplicate");
  });
  it("requires explicit approval to include previously private memories in Spark",async()=>{
    mock.db.from.mockReturnValueOnce(query({id:world})).mockReturnValueOnce(query({...character,properties:[{key:MEMORY_KEY,value:JSON.stringify([memory])}]}));
    await expect(setMemory.handler({...args,memory:{...memory,private:false}},ctx)).rejects.toThrow("Explicit approval");
    expect(mock.db.from).toHaveBeenCalledTimes(2);
  });
  it("preserves other memories, authored lore and privacy with a versioned edit",async()=>{
    const another={...memory,id:user,title:"Earlier memory"};
    const properties=[{key:"Motto",value:"Hold fast"},{key:MEMORY_KEY,value:JSON.stringify([memory,another])}];
    const q={...query({id:entry,name:"Vale",type:"character",updated_at:version}),update:vi.fn()};
    q.update.mockReturnValue(q);q.eq.mockReturnValue(q);q.select.mockReturnValue(q);
    mock.db.from.mockReturnValueOnce(query({id:world})).mockReturnValueOnce(query({...character,properties})).mockReturnValueOnce(q);
    await setMemory.handler({...args,memory:{...memory,account:"Corrected"}},ctx);
    const saved=q.update.mock.calls[0][0].properties;
    expect(saved).toContainEqual({key:"Motto",value:"Hold fast"});
    expect(readMemories(saved)).toEqual(expect.arrayContaining([another,{...memory,account:"Corrected"}]));
    expect(q.eq).toHaveBeenCalledWith("updated_at",version);
  });
  it("rejects a self-directed attitude before attempting a linked read",async()=>{
    mock.db.from.mockReturnValueOnce(query({id:world})).mockReturnValueOnce(query(character));
    await expect(setAttitude.handler({...args,attitude:{id:user,targetId:entry,trust:40,affection:50,respect:70,fear:10,resentment:0,loyalty:50,reason:"",excludeFromSpark:false}},ctx)).rejects.toThrow("different character");
    expect(mock.db.from).toHaveBeenCalledTimes(2);
  });
  it("rejects an invalid fictional bloodline rather than changing appearance",async()=>{
    mock.db.from.mockReturnValueOnce(query({id:world})).mockReturnValueOnce(query(character));
    await expect(setBloodline.handler({...args,rule:{key:"Eye colour",variant:"Green",baseline:"Green",mode:"dominant",mutationRate:0,genotype:"Aa"}},ctx)).rejects.toThrow("valid genotype");
    expect(mock.db.from).toHaveBeenCalledTimes(2);
  });
  it("rejects a species group from outside the selected species",async()=>{
    mock.db.from.mockReturnValueOnce(query({id:world})).mockReturnValueOnce(query(character)).mockReturnValueOnce(query({id:user,name:"Elf",type:"species",is_secret:false,properties:[]}));
    await expect(setSpecies.handler({...args,species_id:user,race_id:entry,approval:"change_species_link"},ctx)).rejects.toThrow("belong to the selected species");
    expect(mock.db.from).toHaveBeenCalledTimes(3);
  });
  it("rejects malformed pronunciation rules before any provider call",async()=>{
    mock.db.from.mockReturnValueOnce(query({id:world})).mockReturnValueOnce(query(character));
    await expect(setVoice.handler({...args,profile:{model:"x-ai/grok-voice-tts-1.0",voice:"eve",description:"",accent:"",pronunciation:"",pronunciationRules:"not a rule"}},ctx)).rejects.toThrow("spoken spelling");
    expect(mock.db.from).toHaveBeenCalledTimes(2);
  });
  it("refuses deletion of an absent record",async()=>{
    mock.db.from.mockReturnValueOnce(query({id:world})).mockReturnValueOnce(query(character));
    await expect(removePersonalRecord.handler({...args,collection:"memory",record_id:entry,approval:"delete_one_character_record"},ctx)).rejects.toThrow("not found");
    expect(mock.db.from).toHaveBeenCalledTimes(2);
  });
});

describe("Wardrobe and Scene Studio MCP access",()=>{
  const version="2026-11-19T00:00:00Z";
  const args={project_id:world,entry_id:entry,expected_updated_at:version};
  const shotId=user;
  const scene={...emptyScene(),cast:[{...newSceneMember(user,0),useIdentity:false}]};
  const host={id:entry,project_id:world,type:"story",name:"Crossing",summary:"",properties:[],updated_at:version};
  for(const tool of wardrobeSceneTools)it(tool.name+" rechecks the admin role",async()=>{
    mock.db.rpc.mockResolvedValue({data:false,error:null});
    await expect(tool.handler({project_id:world} as never,ctx)).rejects.toThrow("administrators");
    expect(mock.db.from).not.toHaveBeenCalled();
  });
  it("keeps unedited wardrobe slots and preserves a previously rendered outfit",()=>{
    const design={slots:{torso:"Blue tunic",feet:"Boots"},occasion:"Everyday",material:"Linen",brief:""};
    const p=saveWardrobe([{key:"Motto",value:"Hold fast"},{key:"Clothing image",value:world+"/outfit.png"},{key:"Clothing base figure",value:world+"/figure.png"}],design);
    const next=editWardrobeDesign(p,{slots:{torso:"Red tunic"}});
    expect(wardrobeOf(next).slots).toEqual({torso:"Red tunic",feet:"Boots"});
    expect(next).toContainEqual({key:"Motto",value:"Hold fast"});
    expect(next.some(x=>x.key==="Clothing image")).toBe(false);
    expect(savedOutfits(next)).toEqual([expect.objectContaining({path:world+"/outfit.png",source:world+"/figure.png",design})]);
  });
  it("fails closed instead of losing a legacy outfit with no source",()=>{
    expect(()=>editWardrobeDesign([{key:"Clothing image",value:world+"/outfit.png"}],{brief:"New"})).toThrow("no saved source");
  });
  it("does not silently convert ordinary lore into wardrobe assets",async()=>{
    mock.db.from.mockReturnValueOnce(query({id:world})).mockReturnValueOnce(query({id:entry,type:"artefact",properties:[],updated_at:version}));
    await expect(saveWardrobeAsset.handler({...args,name:"Old artefact",summary:"",asset:{kind:"garment",slot:"torso",fields:{Material:"Linen"}}},ctx)).rejects.toThrow("not a wardrobe asset");
    expect(mock.db.from).toHaveBeenCalledTimes(2);
  });
  it("does not apply missing or inaccessible wardrobe assets",async()=>{
    mock.db.from.mockReturnValueOnce(query({id:world})).mockReturnValueOnce(query({...host,type:"character"})).mockReturnValueOnce(query(null));
    await expect(applyWardrobeAsset.handler({...args,asset_id:user,approval:"apply_saved_wardrobe_asset"},ctx)).rejects.toThrow("available in this world");
    expect(mock.db.from).toHaveBeenCalledTimes(3);
  });
  it("rejects scene cast members outside the verified world",async()=>{
    const linked={select:vi.fn(),eq:vi.fn(),in:vi.fn(async()=>({data:[],error:null}))};
    linked.select.mockReturnValue(linked);linked.eq.mockReturnValue(linked);
    mock.db.from.mockReturnValueOnce(query({id:world})).mockReturnValueOnce(query(host)).mockReturnValueOnce(linked);
    await expect(setScene.handler({...args,plan:scene},ctx)).rejects.toThrow("missing or inaccessible");
    expect(linked.eq).toHaveBeenCalledWith("project_id",world);
    expect(mock.db.from).toHaveBeenCalledTimes(3);
  });
  it("rejects a storyboard reorder that would drop an existing shot",async()=>{
    const properties=writeStoryboard([],[{id:shotId,name:"First",plan:scene}]);
    mock.db.from.mockReturnValueOnce(query({id:world})).mockReturnValueOnce(query({...host,properties}));
    await expect(reorderShots.handler({...args,shot_ids:[]},ctx)).rejects.toThrow("exact current set");
    expect(mock.db.from).toHaveBeenCalledTimes(2);
  });
  it("preserves continuity references when removing a shot",async()=>{
    const properties=saveScene(writeStoryboard([],[{id:shotId,name:"First",plan:scene}]),{...scene,continuity:{shotId,imageId:entry,mode:"next shot",notes:""}});
    mock.db.from.mockReturnValueOnce(query({id:world})).mockReturnValueOnce(query({...host,properties}));
    await expect(removeShot.handler({...args,shot_id:shotId,approval:"delete_one_storyboard_shot"},ctx)).rejects.toThrow("active scene references");
    expect(mock.db.from).toHaveBeenCalledTimes(2);
  });
  it("does not allow a scene render when paid generation is disabled",async()=>{
    vi.stubEnv("CALIBRE_MCP_PAID_GENERATION","false");
    try{
      mock.db.from.mockReturnValueOnce(query({id:world}));
      await expect(generateSceneDraft.handler({...args,approval:"one_generation"},ctx)).rejects.toThrow("paid generation is disabled");
      expect(mock.db.from).toHaveBeenCalledTimes(1);
    }finally{vi.unstubAllEnvs();}
  });
});

describe("Audio Studio MCP access",()=>{
  const version="2026-11-19T00:00:00Z",args={project_id:world,entry_id:entry,expected_updated_at:version};
  for(const tool of audioWorkspaceTools)it(tool.name+" rechecks administrator access",async()=>{
    mock.db.rpc.mockResolvedValue({data:false,error:null});
    await expect(tool.handler({project_id:world} as never,ctx)).rejects.toThrow("administrators");
    expect(mock.db.from).not.toHaveBeenCalled();
  });
  it("checks audio file signatures before saving",()=>{
    expect(()=>validateAudioBytes(Uint8Array.from([73,68,51,0]),"audio/mpeg")).not.toThrow();
    expect(()=>validateAudioBytes(Uint8Array.from([0,1,2,3]),"audio/mpeg")).toThrow("invalid MP3/WAV");
    expect(()=>validateAudioBytes(new TextEncoder().encode("RIFF0000WAVE"),"audio/wav")).not.toThrow();
    expect(()=>validateAudioBytes(Uint8Array.from([73,68,51,0]),"audio/wav")).toThrow("invalid MP3/WAV");
  });
  it("rejects stale versions before linking audio lore",async()=>{
    mock.db.from.mockReturnValueOnce(query({id:world})).mockReturnValueOnce(query({id:entry,type:"story",properties:[],updated_at:"2026-11-20T00:00:00Z"}));
    await expect(saveAudioBrief.handler({...args,design:{kind:"music",brief:{genre:"Folk",mood:"Calm",tempo:90,instrumentIds:[],prompt:"Original music"}}},ctx)).rejects.toThrow("changed");
    expect(mock.db.from).toHaveBeenCalledTimes(2);
  });
  it("does not save music with a missing or inaccessible linked instrument",async()=>{
    mock.db.from.mockReturnValueOnce(query({id:world})).mockReturnValueOnce(query({id:entry,type:"story",properties:[],updated_at:version})).mockReturnValueOnce(query(null));
    await expect(saveAudioBrief.handler({...args,design:{kind:"music",brief:{genre:"Folk",mood:"Calm",tempo:90,instrumentIds:[user],prompt:"Original music"}}},ctx)).rejects.toThrow("unavailable");
    expect(mock.db.from).toHaveBeenCalledTimes(3);
  });
  it("does not convert unrelated lore into a musical tradition",async()=>{
    mock.db.from.mockReturnValueOnce(query({id:world})).mockReturnValueOnce(query({id:entry,type:"lore",properties:[],updated_at:version}));
    await expect(saveCulturalDesign.handler({...args,name:"Tradition",summary:"",design:{kind:"tradition",instruments:[],form:"",tonal:"",rhythm:"",customs:"",teaching:"",occasion:"",purpose:"",repertoire:"",balance:""}},ctx)).rejects.toThrow("not an existing musical design");
    expect(mock.db.from).toHaveBeenCalledTimes(2);
  });
  it("refuses paid audio before looking up content when the separate gate is off",async()=>{
    vi.stubEnv("CALIBRE_MCP_PAID_AUDIO","false");
    try{
      mock.db.from.mockReturnValueOnce(query({id:world}));
      await expect(queueLoreRecording.handler({...args,job_id:user,request:{kind:"music",prompt:"An original score"},approval:"one_audio_job"},ctx)).rejects.toThrow("Paid MCP audio is disabled");
      expect(mock.db.from).toHaveBeenCalledTimes(1);
    }finally{vi.unstubAllEnvs();}
  });
  it("refuses private library deletion when the library is disabled",async()=>{
    vi.stubEnv("WORLD_AUDIO_ENABLED","false");
    try{
      mock.db.from.mockReturnValueOnce(query({id:world}));
      await expect(deleteAudio.handler({project_id:world,filename:worldAudioName("music","Theme",entry,"audio/mpeg"),approval:"delete_one_audio_recording"},ctx)).rejects.toThrow("library is not enabled");
      expect(mock.db.from).toHaveBeenCalledTimes(1);
    }finally{vi.unstubAllEnvs();}
  });
});

describe("MCP media management",()=>{
  const version="2026-11-19T00:00:00Z",args={project_id:world,entry_id:entry,expected_updated_at:version};
  const path=world+"/gallery/"+entry+"/image.png";
  const ownerEntry={id:entry,type:"character",name:"Vale",cover_path:null,properties:[],body:null,updated_at:version};
  const image={id:user,lore_entry_id:entry,caption:"Portrait",storage_path:path,created_at:version};
  for(const tool of mediaWorkspaceTools)it(tool.name+" rechecks admin access",async()=>{
    mock.db.rpc.mockResolvedValue({data:false,error:null});
    await expect(tool.handler({project_id:world} as never,ctx)).rejects.toThrow("administrators");
    expect(mock.db.from).not.toHaveBeenCalled();
  });
  it("protects reference sheet, scene, life stage and identity labels",()=>{
    for(const label of ["Reference sheet · Four views","Scene Studio · Concept art · Shot "+user,"Life stage · Adult","Identity reference","Anatomy diagram"])expect(protectedCaption(label)).toBe(true);
    expect(protectedCaption("Portrait in the forest")).toBe(false);
  });
  it("does not unlink cover, property, rich document or storyboard references",()=>{
    expect(()=>ensureUnlinked({...ownerEntry,cover_path:path},path,user,"Portrait")).toThrow("linked");
    expect(()=>ensureUnlinked({...ownerEntry,properties:[{key:"_identity_face",value:path}]},path,user,"Portrait")).toThrow("linked");
    expect(()=>ensureUnlinked({...ownerEntry,body:{type:"doc",content:[{type:"image",attrs:{src:path}}]}},path,user,"Portrait")).toThrow("linked");
    expect(()=>ensureUnlinked({...ownerEntry,properties:[{key:"_scene_storyboard",value:JSON.stringify({imageId:user})}]},path,user,"Portrait")).toThrow("linked");
    expect(()=>ensureUnlinked(ownerEntry,path,user,"Portrait")).not.toThrow();
  });
  it("rejects a stale artwork assignment before reading the gallery",async()=>{
    mock.db.from.mockReturnValueOnce(query({id:world})).mockReturnValueOnce(query({...ownerEntry,updated_at:"2026-11-20T00:00:00Z"}));
    await expect(assignArtwork.handler({...args,slot:"cover",image_id:user,approval:"assign_approved_artwork"},ctx)).rejects.toThrow("changed");
    expect(mock.db.from).toHaveBeenCalledTimes(2);
  });
  it("requires artwork membership in the same entry",async()=>{
    const lookup=query(null);
    mock.db.from.mockReturnValueOnce(query({id:world})).mockReturnValueOnce(query(ownerEntry)).mockReturnValueOnce(lookup);
    await expect(assignArtwork.handler({...args,slot:"_identity_face",image_id:user,approval:"assign_approved_artwork"},ctx)).rejects.toThrow("entry's gallery");
    expect(lookup.eq).toHaveBeenCalledWith("project_id",world);
    expect(lookup.eq).toHaveBeenCalledWith("lore_entry_id",entry);
  });
  it("rejects even a stored gallery path outside the verified world",async()=>{
    mock.db.from.mockReturnValueOnce(query({id:world})).mockReturnValueOnce(query(ownerEntry)).mockReturnValueOnce(query({...image,storage_path:user+"/other.png"}));
    await expect(getOwnedArtwork.handler({project_id:world,source:{kind:"gallery",entry_id:entry,image_id:user}},ctx)).rejects.toThrow("does not belong");
  });
  it("rejects foreign race classification before signing an image",async()=>{
    mock.db.from.mockReturnValueOnce(query({id:world})).mockReturnValueOnce(query({...ownerEntry,type:"species"})).mockReturnValueOnce(query(image));
    await expect(classifySpeciesArtwork.handler({...args,image_id:user,classification:{category:"Body anatomy",raceId:user,sex:"",lifeStage:"",notes:""},approval:"change_species_reference"},ctx)).rejects.toThrow("belonging to this species");
    expect(mock.db.from).toHaveBeenCalledTimes(3);
  });
  it("rejects changing a structured specialist caption",async()=>{
    const caption="Scene Studio · Concept art · Shot "+user;
    mock.db.from.mockReturnValueOnce(query({id:world})).mockReturnValueOnce(query(ownerEntry)).mockReturnValueOnce(query({...image,caption}));
    await expect(setGalleryCaption.handler({project_id:world,entry_id:entry,image_id:user,expected_caption:caption,caption:"New"},ctx)).rejects.toThrow("specialist studio");
  });
  it("will not remove an image that is still assigned to a cover",async()=>{
    mock.db.from.mockReturnValueOnce(query({id:world})).mockReturnValueOnce(query({...ownerEntry,cover_path:path})).mockReturnValueOnce(query(image));
    await expect(unlinkGalleryImage.handler({...args,image_id:user,expected_caption:"Portrait",approval:"remove_one_gallery_listing"},ctx)).rejects.toThrow("linked");
    expect(mock.db.from).toHaveBeenCalledTimes(3);
  });
});

describe("Open Worlds MCP publication and live permissions",()=>{
  it("does not bypass specialist validation through the generic lore writer",()=>{
    expect(()=>validateFacts([{key:"_character_memories",value:"[]"}])).toThrow("system properties");
    expect(()=>mergeFacts([{key:"_canon_status",value:"canon"}],[{key:" _canon_status",value:"draft"}])).toThrow("system properties");
    expect(mergeFacts([{key:"_canon_status",value:"canon"}],[{key:"Motto",value:"Hold fast"}])).toEqual([{key:"_canon_status",value:"canon"},{key:"Motto",value:"Hold fast"}]);
  });
  const stamp="2026-11-19T00:00:00Z";
  const sourceDigest="a".repeat(64),rev=entry;
  const draft={title:"Vale",introduction:"Welcome",theme:"hearth" as const,entries:[],maps:[]};
  const reader={...draft};
  const current={revision:rev,visibility:"link",updatedAt:stamp,code:"b".repeat(48),draft,reader};
  const args={project_id:world,draft,visibility:"members" as const,expected_revision:rev,source_digest:sourceDigest,review_digest:editionReviewDigest(world,sourceDigest,"members",rev),approval:"publish_reviewed_edition" as const,reviewed_map_artwork:false};
  function ownedPublication(value:unknown=current){
    mock.db.from.mockReturnValueOnce(query({id:world}));
    publicationMock.ownerPublication.mockResolvedValueOnce({db:mock.db,current:value});
  }
  for(const tool of publicationTools)it(tool.name+" rechecks administrator role before publication access",async()=>{
    mock.db.rpc.mockResolvedValue({data:false,error:null});
    await expect(tool.handler({project_id:world} as never,ctx)).rejects.toThrow("administrators");
    expect(mock.db.from).not.toHaveBeenCalled();
    expect(publicationMock.ownerPublication).not.toHaveBeenCalled();
  });
  it("reports live administrator and world ownership rather than cached catalogue role",async()=>{
    mock.db.rpc.mockResolvedValueOnce({data:false,error:null}).mockResolvedValueOnce({data:true,error:null});
    mock.db.from.mockReturnValueOnce(query({id:world,owner_id:user}));
    const r=await accessReport.handler({project_id:world},ctx);
    expect(r.structuredContent).toMatchObject({authenticated:true,administrator:false,world:{readable:true,owned:true,editable:true,owner_mcp_tools_available:false},paid_image_tools:false,paid_audio_tools:false});
    expect(mock.db.rpc).toHaveBeenCalledWith("has_role",{_user_id:user,_role:"admin"});
  });
  it("does not confer owner access to a different world",async()=>{
    mock.db.from.mockReturnValueOnce(query({id:world,owner_id:entry}));
    const r=await accessReport.handler({project_id:world},ctx);
    expect(r.structuredContent).toMatchObject({administrator:true,world:{readable:true,owned:false,owner_mcp_tools_available:false}});
  });
  it("binds review digest to world, audience, content and edition revision",()=>{
    const baseline=editionReviewDigest(world,sourceDigest,"members",rev);
    expect(editionReviewDigest(world,sourceDigest,"public",rev)).not.toBe(baseline);
    expect(editionReviewDigest(world,sourceDigest,"members",null)).not.toBe(baseline);
    expect(editionReviewDigest(entry,sourceDigest,"members",rev)).not.toBe(baseline);
    expect(editionReviewDigest(world,"c".repeat(64),"members",rev)).not.toBe(baseline);
  });
  it("never returns a link-only bearer path by default",async()=>{
    ownedPublication();
    const r=await getPublication.handler({project_id:world,section:"status",include_reader_path:false,char_offset:0,max_chars:12000},ctx);
    expect(r.structuredContent).toMatchObject({reader_path:null,publication:{visibility:"link",revision:rev}});
    expect(JSON.stringify(r)).not.toContain(current.code);
  });
  it("returns a requested reader path only for a nonprivate edition",async()=>{
    ownedPublication({...current,visibility:"private"});
    const r=await getPublication.handler({project_id:world,section:"status",include_reader_path:true,char_offset:0,max_chars:12000},ctx);
    expect(r.structuredContent).toMatchObject({reader_path:null});
    expect(JSON.stringify(r)).not.toContain(current.code);
  });
  it("previews exact reader content without publishing",async()=>{
    ownedPublication();
    publicationMock.preparePublication.mockResolvedValueOnce({digest:sourceDigest,reader});
    const r=await previewPublication.handler({project_id:world,draft,visibility:"members",char_offset:0,max_chars:12000},ctx);
    expect(r.structuredContent).toMatchObject({expected_revision:rev,source_digest:sourceDigest,review_digest:args.review_digest,visibility:"members"});
    expect(JSON.parse(r.structuredContent.json_chunk as string)).toEqual(reader);
    expect(publicationMock.savePublication).not.toHaveBeenCalled();
  });
  it("refuses a changed audience even with an existing preview digest",async()=>{
    ownedPublication();
    await expect(publishEdition.handler({...args,visibility:"public"},ctx)).rejects.toThrow("audience");
    expect(publicationMock.savePublication).not.toHaveBeenCalled();
  });
  it("refuses a stale publication revision",async()=>{
    ownedPublication({...current,revision:user});
    await expect(publishEdition.handler(args,ctx)).rejects.toThrow("Publication changed");
    expect(publicationMock.savePublication).not.toHaveBeenCalled();
  });
  it("requires explicit artwork review for selected maps",async()=>{
    ownedPublication();
    await expect(publishEdition.handler({...args,draft:{...draft,maps:[{id:user,markers:false}]}},ctx)).rejects.toThrow("Review every selected map");
    expect(publicationMock.savePublication).not.toHaveBeenCalled();
  });
  it("passes the approved source digest and revision to the existing publisher",async()=>{
    ownedPublication();
    publicationMock.savePublication.mockResolvedValueOnce({...current,visibility:"members",revision:user});
    const r=await publishEdition.handler(args,ctx);
    expect(publicationMock.savePublication).toHaveBeenCalledWith(mock.db,world,current,draft,"members",sourceDigest,rev);
    expect(r.structuredContent).toMatchObject({published:true,publication:{visibility:"members",revision:user}});
    expect(JSON.stringify(r)).not.toContain(current.code);
  });
  it("requires the current revision before unpublishing",async()=>{
    ownedPublication();
    await expect(unpublishEdition.handler({project_id:world,expected_revision:user,approval:"unpublish_reader_edition"},ctx)).rejects.toThrow("Publication changed");
    expect(publicationMock.changePublication).not.toHaveBeenCalled();
  });
  it("does not rotate a private edition's code",async()=>{
    ownedPublication({...current,visibility:"private"});
    await expect(rotateEditionLink.handler({project_id:world,expected_revision:rev,approval:"rotate_reader_edition_link"},ctx)).rejects.toThrow("unavailable");
    expect(publicationMock.changePublication).not.toHaveBeenCalled();
  });
});

describe("Structured species and anatomical editing through MCP",()=>{
  beforeEach(()=>{mock.db.from.mockReset();});
  const stamp="2026-11-19T00:00:00Z",args={project_id:world,entry_id:entry,expected_updated_at:stamp};
  const species={id:entry,name:"Elf",type:"species",properties:[],updated_at:stamp};
  const character={...species,type:"character"};
  const group={id:user,name:"Wood elf",kind:"race" as const,description:"Forest lineage",properties:[]};
  const marking={...emptyMarking(user),locked:true};
  const markingInput={...args,marking_id:user,type:"Scar" as const,region:"Face" as const,side:"Left" as const,location:"Cheek",shape:"Linear",dimensions:"Small",orientation:"Vertical",colour:"Pale",texture:"Smooth",notes:""};
  function saved(){
    const q={...query({id:entry,name:"Elf",type:"species",updated_at:stamp}),update:vi.fn()};
    q.update.mockReturnValue(q);q.eq.mockReturnValue(q);q.select.mockReturnValue(q);return q;
  }
  for(const tool of speciesAnatomyTools)it(tool.name+" rechecks the verified administrator role",async()=>{
    mock.db.rpc.mockResolvedValue({data:false,error:null});
    await expect(tool.handler({project_id:world} as never,ctx)).rejects.toThrow("administrators");
    expect(mock.db.from).not.toHaveBeenCalled();
  });
  it("preserves a group's recorded trait differences when editing its metadata",async()=>{
    const p=saveRace([{key:"Eyes",value:"Blue"},{key:"Motto",value:"Stay true"}],{...group,properties:[{key:"Eyes",value:"Green"}]});
    const q=saved();
    mock.db.from.mockReturnValueOnce(query({id:world})).mockReturnValueOnce(query({...species,properties:p})).mockReturnValueOnce(q);
    await saveSpeciesGroup.handler({...args,group_id:user,name:"Forest elf",kind:"race",description:"Updated",approval:"save_species_group"},ctx);
    const next=q.update.mock.calls[0][0].properties;
    expect(next).toContainEqual({key:"Motto",value:"Stay true"});
    expect(readRaces(next)).toEqual([{...group,name:"Forest elf",description:"Updated",properties:[{key:"Eyes",value:"Green"}]}]);
    expect(q.eq).toHaveBeenCalledWith("updated_at",stamp);
  });
  it("refuses duplicate species group names",async()=>{
    mock.db.from.mockReturnValueOnce(query({id:world})).mockReturnValueOnce(query({...species,properties:saveRace([],group)}));
    await expect(saveSpeciesGroup.handler({...args,group_id:entry,name:"WOOD ELF",kind:"race",description:"",approval:"save_species_group"},ctx)).rejects.toThrow("already uses");
  });
  it("requires a defined baseline before adding a group difference",async()=>{
    mock.db.from.mockReturnValueOnce(query({id:world})).mockReturnValueOnce(query({...species,properties:saveRace([],group)}));
    await expect(setSpeciesTrait.handler({...args,group_id:user,field:"Eyes",value:"Green"},ctx)).rejects.toThrow("Define this trait");
    expect(mock.db.from).toHaveBeenCalledTimes(2);
  });
  it("respects species-only trait scopes",async()=>{
    const p=saveRace([{key:"Eyes",value:"Blue"},{key:"_species_group_trait_scopes",value:JSON.stringify({"eyes":"species"})}],group);
    mock.db.from.mockReturnValueOnce(query({id:world})).mockReturnValueOnce(query({...species,properties:p}));
    await expect(setSpeciesTrait.handler({...args,group_id:user,field:"Eyes",value:"Green"},ctx)).rejects.toThrow("restricted");
  });
  it("keeps other species traits when recording a group variation rule",async()=>{
    const p=saveRace([{key:"Eyes",value:"Blue"},{key:"Hair",value:"Brown"}],group);
    const q=saved();
    mock.db.from.mockReturnValueOnce(query({id:world})).mockReturnValueOnce(query({...species,properties:p})).mockReturnValueOnce(q);
    const rule={mode:"choice" as const,options:["Green","Amber"],defaultValue:"Green"};
    await setSpeciesTrait.handler({...args,group_id:user,field:"Eyes",rule},ctx);
    const next=q.update.mock.calls[0][0].properties;
    expect(next).toContainEqual({key:"Hair",value:"Brown"});
    expect(readSpeciesRules(readRaces(next)[0].properties)["Eyes"]).toEqual(rule);
  });
  it("fails closed if a stored species group has unknown data that a reader would drop",async()=>{
    const p=[{key:"_species_races",value:JSON.stringify([{...group,futureMetadata:"retain"}])}];
    mock.db.from.mockReturnValueOnce(query({id:world})).mockReturnValueOnce(query({...species,properties:p}));
    await expect(saveSpeciesGroup.handler({...args,group_id:user,name:"New",kind:"race",description:"",approval:"save_species_group"},ctx)).rejects.toThrow("needs review");
  });
  it("cannot hide a species-only question in a group",async()=>{
    const p=saveRace([{key:"Eyes",value:"Blue"},{key:"_species_group_trait_scopes",value:JSON.stringify({"eyes":"species"})}],group);
    mock.db.from.mockReturnValueOnce(query({id:world})).mockReturnValueOnce(query({...species,properties:p}));
    await expect(setSpeciesVisibility.handler({...args,group_id:user,field:"Eyes",hidden:true},ctx)).rejects.toThrow("restricted");
  });
  it("rejects edits or removal of locked anatomical markings",async()=>{
    const p=writeMarkings([], [marking]);
    mock.db.from.mockReturnValueOnce(query({id:world})).mockReturnValueOnce(query({...character,properties:p}));
    await expect(saveMarking.handler(markingInput,ctx)).rejects.toThrow("Unlock");
    mock.db.from.mockReturnValueOnce(query({id:world})).mockReturnValueOnce(query({...character,properties:p}));
    await expect(changeMarking.handler({...args,marking_id:user,operation:"delete",approval:"change_one_marking_state"},ctx)).rejects.toThrow("Unlock");
  });
  it("rejects reversed age intervals before reading any artwork",async()=>{
    mock.db.from.mockReturnValueOnce(query({id:world})).mockReturnValueOnce(query(character));
    await expect(saveMarking.handler({...markingInput,from_age:30,until_age:20,reference_image_id:user},ctx)).rejects.toThrow("End age");
    expect(mock.db.from).toHaveBeenCalledTimes(2);
  });
  it("does not attach artwork from a different entry",async()=>{
    const lookup=query(null);
    mock.db.from.mockReturnValueOnce(query({id:world})).mockReturnValueOnce(query(character)).mockReturnValueOnce(lookup);
    await expect(saveMarking.handler({...markingInput,reference_image_id:user},ctx)).rejects.toThrow("entry's gallery");
    expect(lookup.eq).toHaveBeenCalledWith("project_id",world);
    expect(lookup.eq).toHaveBeenCalledWith("lore_entry_id",entry);
  });
  it("requires a registered scientific diagram rather than an arbitrary gallery image",async()=>{
    mock.db.from.mockReturnValueOnce(query({id:world})).mockReturnValueOnce(query(species)).mockReturnValueOnce(query({id:user,storage_path:world+"/gallery/"+entry+"/portrait.png"}));
    await expect(saveCallouts.handler({...args,image_id:user,callouts:[{x:0.2,y:0.3,label:"Eye"}],approval:"replace_reviewed_diagram_callouts"},ctx)).rejects.toThrow("registered scientific anatomy diagram");
  });
});

describe("Natural Forge parity and reviewed fictional calculations",()=>{
  beforeEach(()=>{mock.db.from.mockReset();});
  const stamp="2026-11-19T00:00:00Z";
  const args={project_id:world,entry_id:entry,expected_updated_at:stamp};
  const product={id:entry,project_id:world,type:"artefact",name:"Moonstone",properties:[],is_secret:false,updated_at:stamp,start_year:null,end_year:null};
  const source={id:user,project_id:world,type:"flora",name:"Moonleaf",properties:writeIngredientProfile([],{...emptyIngredient(),attributes:[{label:"Healing",value:30}]}),is_secret:false,updated_at:stamp,start_year:null,end_year:null};
  const prep={...emptyPreparation(),ingredientIds:[user]};
  const prepared={...product,properties:writePreparation([],prep,[user])};
  function graph(rows:unknown[]){
    const q={select:vi.fn(),eq:vi.fn(),in:vi.fn(async()=>({data:rows,error:null}))};
    q.select.mockReturnValue(q);q.eq.mockReturnValue(q);return q;
  }
  function saved(){
    const q={...query({id:entry,name:"Moonstone",type:"artefact",updated_at:stamp}),update:vi.fn()};
    q.update.mockReturnValue(q);q.eq.mockReturnValue(q);q.select.mockReturnValue(q);return q;
  }
  for(const tool of naturalForgeParityTools)it(tool.name+" requires fresh administrator access",async()=>{
    mock.db.rpc.mockResolvedValue({data:false,error:null});
    await expect(tool.handler({project_id:world} as never,ctx)).rejects.toThrow("administrators");
    expect(mock.db.from).not.toHaveBeenCalled();
  });
  it("calculates saved fictional ingredients without writing or generating",async()=>{
    const q=graph([source]);
    mock.db.from.mockReturnValueOnce(query({id:world})).mockReturnValueOnce(query(prepared)).mockReturnValueOnce(q);
    const r=await previewPreparation.handler(args,ctx);
    expect(r.structuredContent).toMatchObject({saved_preparation:true,blend:{complete:true,results:[{label:"Healing",value:30}]}});
    expect(r.structuredContent?.review_digest).toMatch(/^[a-f0-9]{64}$/);
    expect(q.eq).toHaveBeenCalledWith("project_id",world);
    expect(mock.db.from).toHaveBeenCalledTimes(3);
  });
  it("rejects product approval with an outdated calculation digest",async()=>{
    mock.db.from.mockReturnValueOnce(query({id:world})).mockReturnValueOnce(query(prepared)).mockReturnValueOnce(graph([source]));
    await expect(approvePreparation.handler({...args,review_digest:"a".repeat(64),approval:"approve_reviewed_fictional_product"},ctx)).rejects.toThrow("changed");
    expect(mock.db.from).toHaveBeenCalledTimes(3);
  });
  it("rejects a dependency not visible in the selected world",async()=>{
    mock.db.from.mockReturnValueOnce(query({id:world})).mockReturnValueOnce(query(prepared)).mockReturnValueOnce(graph([]));
    await expect(previewPreparation.handler(args,ctx)).rejects.toThrow("unavailable in this world");
  });
  it("keeps ingredient scores and market metadata when adding a reaction",async()=>{
    const profile={...emptyIngredient(),attributes:[{label:"Stability",value:60}],material:{rarity:"rare" as const,quality:"fine" as const,availability:"Winter",value:10,currency:"Crowns"}};
    const p=writeIngredientProfile([{key:"Motto",value:"Retain"}],profile);
    const q=saved();
    mock.db.from.mockReturnValueOnce(query({id:world})).mockReturnValueOnce(query({...product,properties:p})).mockReturnValueOnce(query(source)).mockReturnValueOnce(q);
    const reaction={id:entry,name:"Moon synergy",requires:{entryId:user,partId:null},kind:"synergy" as const,attribute:"Stability",points:10};
    await editReaction.handler({...args,part_id:null,change:{operation:"save",reaction}},ctx);
    const next=q.update.mock.calls[0][0].properties;
    expect(next).toContainEqual({key:"Motto",value:"Retain"});
    expect(readIngredientProfile(next)).toEqual({...profile,reactions:[reaction]});
    expect(q.eq).toHaveBeenCalledWith("updated_at",stamp);
  });
  it("rejects a reaction referring to the same whole ingredient",async()=>{
    const p=writeIngredientProfile([],emptyIngredient());
    mock.db.from.mockReturnValueOnce(query({id:world})).mockReturnValueOnce(query({...product,properties:p}));
    await expect(editReaction.handler({...args,part_id:null,change:{operation:"save",reaction:{id:user,name:"Loop",requires:{entryId:entry,partId:null},kind:"synergy",attribute:"Stability",points:5}}},ctx)).rejects.toThrow("distinct");
  });
  it("does not discard existing reactions when stored component data is malformed",async()=>{
    mock.db.from.mockReturnValueOnce(query({id:world})).mockReturnValueOnce(query({...product,properties:[{key:"_fictional_harvest_parts",value:"broken"}]}));
    await expect(editReaction.handler({...args,part_id:null,change:{operation:"remove",reaction_id:user,approval:"remove_one_fictional_reaction"}},ctx)).rejects.toThrow();
    expect(mock.db.from).toHaveBeenCalledTimes(2);
  });
  it("rejects a variant with circular dependencies",async()=>{
    mock.db.from.mockReturnValueOnce(query({id:world})).mockReturnValueOnce(query(product));
    await expect(editVariant.handler({...args,change:{operation:"save",variant_id:user,name:"Circular",preparation:{...emptyPreparation(),ingredientIds:[entry]}}},ctx)).rejects.toThrow("circular");
  });
  it("corrects an exact dictionary entry without erasing other lines",async()=>{
    const p=[{key:"Lexicon",value:"ka = Sun\nAuthor note\nra = Moon"},{key:"Grammar",value:"Verb first"}],q=saved();
    mock.db.from.mockReturnValueOnce(query({id:world})).mockReturnValueOnce(query({...product,type:"language",properties:p})).mockReturnValueOnce(q);
    await editLexeme.handler({...args,change:{operation:"replace",word:"ka",expected_meaning:"Sun",replacement:{word:"ka",meaning:"Star"}}},ctx);
    const next=q.update.mock.calls[0][0].properties;
    expect(next).toContainEqual({key:"Lexicon",value:"ka = Star\nAuthor note\nra = Moon"});
    expect(next).toContainEqual({key:"Grammar",value:"Verb first"});
    expect(readLexicon(next)).toMatchObject([{word:"ka",meaning:"Star"},{word:"ra",meaning:"Moon"}]);
  });
  it("refuses dictionary corrections that duplicate an existing word",async()=>{
    mock.db.from.mockReturnValueOnce(query({id:world})).mockReturnValueOnce(query({...product,type:"language",properties:[{key:"Lexicon",value:"ka = Sun\nra = Moon"}]}));
    await expect(editLexeme.handler({...args,change:{operation:"replace",word:"ka",expected_meaning:"Sun",replacement:{word:"RA",meaning:"Star"}}},ctx)).rejects.toThrow("duplicates");
  });
});

describe("advanced Atlas MCP calibration and terrain review",()=>{
  beforeEach(()=>{mock.db.from.mockReset();mock.db.storage.from.mockReset();});
  const stamp="2026-11-19T00:00:00Z",args={project_id:world,map_id:entry,expected_updated_at:stamp};
  const parent={id:user,project_id:world,name:"Parent",parent_map_id:null,realm_id:null,image_path:world+"/maps/"+user+"/v1.png",width:1000,height:1000,scale:"region",span_km:100,coverage:null,transform:null,calibration_status:"uncalibrated",calibration_error:null,updated_at:stamp};
  const child={...parent,id:entry,name:"Child",image_path:world+"/maps/"+entry+"/v1.png",parent_map_id:user,span_km:null};
  const placement={x0:.2,y0:.2,x1:.4,y1:.4};
  function mapList(rows:unknown[]){
    const q={select:vi.fn(),eq:vi.fn(),order:vi.fn(),range:vi.fn(async()=>({data:rows,error:null}))};
    q.select.mockReturnValue(q);q.eq.mockReturnValue(q);q.order.mockReturnValue(q);return q;
  }
  function anchorRows(rows:unknown[]){
    const q={select:vi.fn(),eq:vi.fn(),order:vi.fn(),limit:vi.fn(async()=>({data:rows,error:null}))};
    q.select.mockReturnValue(q);q.eq.mockReturnValue(q);q.order.mockReturnValue(q);return q;
  }
  for(const tool of advancedAtlasTools)it(tool.name+" requires the current administrator role",async()=>{
    mock.db.rpc.mockResolvedValue({data:false,error:null});
    await expect(tool.handler({project_id:world} as never,ctx)).rejects.toThrow("administrators");
    expect(mock.db.from).not.toHaveBeenCalled();
  });
  it("uses the same affine placement and calibration engine as Atlas",()=>{
    const result=calculateCalibration([],placement,child,parent);
    expect(result.status).toBe("approximate");expect(result.matrix).toEqual([.2,0,.2,0,.2,.2]);
    const precise=calculateCalibration([{child:[0,0],parent:[.2,.2]},{child:[1,0],parent:[.4,.2]},{child:[0,1],parent:[.2,.4]}],undefined,child,parent);
    expect(precise.status).toBe("calibrated");expect(precise.error).toBeLessThan(.000001);
  });
  it("rejects degenerate and out-of-bounds landmark fits",()=>{
    expect(()=>calculateCalibration([{child:[0,0],parent:[0,0]},{child:[0,0],parent:[.5,.5]}],undefined,child,parent)).toThrow("distinct");
    expect(()=>calculateCalibration([{child:[0,0],parent:[.9,.9]}],placement,child,parent)).toThrow("outside");
  });
  it("rejects nesting a map beneath its descendant",async()=>{
    const nested={...parent,parent_map_id:entry};
    mock.db.from.mockReturnValueOnce(query({id:world})).mockReturnValueOnce(mapList([{...child,parent_map_id:null},nested])).mockReturnValueOnce(anchorRows([]));
    await expect(previewCalibration.handler({...args,parent_map_id:user,placement},ctx)).rejects.toThrow("descendant");
  });
  it("keeps proposed replacement anchors preview-only",async()=>{
    mock.db.from.mockReturnValueOnce(query({id:world})).mockReturnValueOnce(mapList([parent,child])).mockReturnValueOnce(anchorRows([]));
    const r=await previewCalibration.handler({...args,parent_map_id:user,placement,proposed_anchors:[]},ctx);
    expect(r.structuredContent).toMatchObject({can_apply:false,calibration:{status:"approximate"}});
  });
  it("rejects a stale reviewed placement before writing the map",async()=>{
    mock.db.from.mockReturnValueOnce(query({id:world})).mockReturnValueOnce(mapList([parent,child])).mockReturnValueOnce(anchorRows([]));
    await expect(applyCalibration.handler({...args,parent_map_id:user,placement,review_digest:"a".repeat(64),approval:"apply_reviewed_map_calibration",reviewed_artwork:true},ctx)).rejects.toThrow("changed");
    expect(mock.db.from).toHaveBeenCalledTimes(3);
  });
  it("edits one terrain feature while retaining other geography",()=>{
    const base=manualTerrainDraft(null,child.image_path),withPeak=changeTerrain(base,{operation:"add",kind:"peak",points:[[.3,.4]],attributes:{height:1700,name:"Peak"}});
    const next=changeTerrain(withPeak,{operation:"add",kind:"ridge",points:[[.2,.4],[.4,.4]]});
    expect(next.peaks).toEqual(withPeak.peaks);expect(next.sourceImagePath).toEqual(child.image_path);expect(next.ridges).toHaveLength(1);
    expect(()=>changeTerrain(next,{operation:"remove",selection:{kind:"peak",index:99}})).toThrow("no longer exists");
  });
  it("reports an absent geography document instead of inventing terrain",async()=>{
    mock.db.from.mockReturnValueOnce(query({id:world})).mockReturnValueOnce(query(child));
    const bucket={list:vi.fn(async()=>({data:[],error:null})),download:vi.fn()};
    mock.db.storage.from.mockReturnValue(bucket);
    const r=await readGeography.handler({project_id:world,map_id:entry,kind:"elevation",char_offset:0,max_chars:12000},ctx);
    expect(r.structuredContent).toMatchObject({source_current:null,file_digest:null,json_chunk:"null"});
    expect(bucket.download).not.toHaveBeenCalled();
  });
  it("never applies terrain saved against earlier artwork",async()=>{
    const model=manualTerrainDraft(null,world+"/maps/"+entry+"/v0.png");
    const raw=JSON.stringify(model),bucket={list:vi.fn(async()=>({data:[{name:entry+".json",metadata:{size:raw.length}}],error:null})),download:vi.fn(async()=>({data:{size:raw.length,text:async()=>raw},error:null})),upload:vi.fn()};
    mock.db.storage.from.mockReturnValue(bucket);
    mock.db.from.mockReturnValueOnce(query({id:world})).mockReturnValueOnce(query(child));
    const r=await readGeography.handler({project_id:world,map_id:entry,kind:"elevation",char_offset:0,max_chars:12000},ctx);
    expect(r.structuredContent).toMatchObject({source_current:false});
    mock.db.from.mockReturnValueOnce(query({id:world})).mockReturnValueOnce(query(child));
    await expect(previewTerrain.handler({...args,expected_file_digest:r.structuredContent.file_digest as string,change:{operation:"settings",lowland_m:80,notes:"Updated"},char_offset:0,max_chars:12000},ctx)).rejects.toThrow("different artwork");
    expect(bucket.upload).not.toHaveBeenCalled();
  });
});

describe("advanced Writing Studio MCP planning and review",()=>{
  beforeEach(()=>{mock.db.from.mockReset();});
  const stamp="2026-11-19T00:00:00Z",args={project_id:world,manuscript_id:entry};
  const book={id:entry,title:"Moonrise",synopsis:"",status:"outline",target_word_count:50000,updated_at:stamp};
  const thread={kind:"thread" as const,title:"Lost crown",setup:"A clue",development:"A search",payoff:"A revelation",status:"planned" as const};
  const idea={id:user,project_id:world,manuscript_id:entry,chapter_id:null,sort_order:-2147483647,used:true,text:JSON.stringify(thread),updated_at:stamp};
  function selectedRows(rows:unknown[]){
    const q={select:vi.fn(),eq:vi.fn(),in:vi.fn(async()=>({data:rows,error:null})),order:vi.fn(),limit:vi.fn(async()=>({data:rows,error:null}))};
    q.select.mockReturnValue(q);q.eq.mockReturnValue(q);q.order.mockReturnValue(q);return q;
  }
  for(const tool of advancedWritingTools)it(tool.name+" requires fresh administrator rights",async()=>{
    mock.db.rpc.mockResolvedValue({data:false,error:null});
    await expect(tool.handler({project_id:world} as never,ctx)).rejects.toThrow("administrators");
    expect(mock.db.from).not.toHaveBeenCalled();
  });
  it("does not replace ordinary story notes with reserved writing profiles",async()=>{
    mock.db.from.mockReturnValueOnce(query({id:world})).mockReturnValueOnce(query(book)).mockReturnValueOnce(query({...idea,id:entry,sort_order:0,used:false}));
    await expect(saveBookProfile.handler({...args,expected_profile_updated_at:null,profile:blankProfile},ctx)).rejects.toThrow("different writing record");
  });
  it("requires approval before adding secret lore to the writing profile",async()=>{
    mock.db.from.mockReturnValueOnce(query({id:world})).mockReturnValueOnce(query(book)).mockReturnValueOnce(query(null)).mockReturnValueOnce(selectedRows([{id:user,properties:[],is_secret:true}]));
    await expect(saveBookProfile.handler({...args,expected_profile_updated_at:null,profile:{...blankProfile,lore:[user]}},ctx)).rejects.toThrow("Explicitly approve");
    expect(mock.db.from).toHaveBeenCalledTimes(4);
  });
  it("prevents a chapter voice from replacing a book profile",async()=>{
    mock.db.from.mockReturnValueOnce(query({id:world})).mockReturnValueOnce(query(book));
    await expect(saveChapterVoice.handler({...args,chapter_id:entry,expected_direction_updated_at:null,direction:"First person"},ctx)).rejects.toThrow("cannot replace");
  });
  it("checks chapter references against the same manuscript before saving a thread",async()=>{
    mock.db.from.mockReturnValueOnce(query({id:world})).mockReturnValueOnce(query(book)).mockReturnValueOnce(query(idea)).mockReturnValueOnce(query(null));
    await expect(saveThread.handler({...args,thread_id:user,expected_updated_at:stamp,thread:{...thread,setupChapter:world}},ctx)).rejects.toThrow("selected world and manuscript");
  });
  it("does not delete a different story record or stale title",async()=>{
    mock.db.from.mockReturnValueOnce(query({id:world})).mockReturnValueOnce(query(book)).mockReturnValueOnce(query(idea));
    await expect(removeThread.handler({...args,thread_id:user,expected_updated_at:stamp,expected_title:"Another story",approval:"delete_one_story_thread"},ctx)).rejects.toThrow("title changed");
    expect(mock.db.from).toHaveBeenCalledTimes(3);
  });
  it("returns the saved structured story records with their versions",async()=>{
    mock.db.from.mockReturnValueOnce(query({id:world})).mockReturnValueOnce(query(book)).mockReturnValueOnce(selectedRows([idea]));
    const r=await getWritingPlan.handler({...args,section:"threads",char_offset:0,max_chars:12000},ctx);
    expect(JSON.parse(r.structuredContent.json_chunk as string)).toEqual([{id:user,updated_at:stamp,value:thread}]);
    expect(r.structuredContent.review_digest).toMatch(/^[a-f0-9]{64}$/);
  });
  it("does not update a newer chapter recap",async()=>{
    mock.db.from.mockReturnValueOnce(query({id:world})).mockReturnValueOnce(query({id:user,updated_at:"2026-11-20T00:00:00Z"}));
    await expect(saveRecap.handler({...args,chapter_id:user,expected_updated_at:stamp,recap:"Reviewed summary",approval:"save_reviewed_chapter_recap"},ctx)).rejects.toThrow("changed");
  });
  it("returns only a completed draft from the existing NDJSON stream",async()=>{
    const response=new Response(JSON.stringify({type:"delta",text:"Draft"})+"\n"+JSON.stringify({type:"done",text:"Draft for review",words:3,stopped:false,actual:2})+"\n");
    expect(await readWritingDraft(response)).toMatchObject({text:"Draft for review",words:3,stopped:false,actual:2});
    await expect(readWritingDraft(new Response('{"type":"delta","text":"Partial"}\n'))).rejects.toThrow("No complete draft");
  });
  it("refuses a paid writing request when the separate feature gate is off",async()=>{
    vi.stubEnv("CALIBRE_MCP_PAID_WRITING","false");
    try{
      mock.db.from.mockReturnValueOnce(query({id:world}));
      await expect(generateWriting.handler({project_id:world} as never,ctx)).rejects.toThrow("Paid MCP writing is disabled");
      expect(mock.db.from).toHaveBeenCalledTimes(1);
    }finally{vi.unstubAllEnvs();}
  });
  it("does not fall back to unfiltered prose for a hidden-only chapter",async()=>{
    mock.db.from.mockReturnValueOnce(query({id:world,name:"World",description:"",template:"world"})).mockReturnValueOnce(query({id:user,manuscript_id:entry,title:"Hidden",content:{type:"doc",content:[{type:"secret",text:"Hidden prose"}]},content_text:"Hidden prose",word_count:2,updated_at:stamp}));
    const r=await getManuscriptContent.handler({project_id:world,chapter_id:user,offset:0,max_chars:12000},ctx);
    expect(r.structuredContent).toMatchObject({text:"",section:{total_chars:0}});
    expect(JSON.stringify(r)).not.toContain("Hidden prose");
  });
});

describe("advanced audio batches and reviewed private exports",()=>{
  beforeEach(()=>{mock.db.from.mockReset();mock.db.storage.from.mockReset();vi.stubEnv("WORLD_AUDIO_ENABLED","true");});
  afterEach(()=>vi.unstubAllEnvs());
  const stamp="2026-11-19T00:00:00Z",args={project_id:world,chapter_id:entry,expected_updated_at:stamp,batch_id:user};
  const wav=new Uint8Array(encodeSceneWav([Float32Array.from([.25,-.25,.5,-.5])],EXPORT_RATE,0));
  const filename=worldAudioName("voice","Chapter One",user,"audio/wav");
  const chapter={id:entry,title:"Chapter One",updated_at:stamp},book={id:user,title:"Moonrise"};
  const request={voice_filenames:[filename],gap_ms:150,voice_volume:1,duration:60,tracks:[]};
  function privateLibrary(){
    const bucket={list:vi.fn(async()=>({data:[{name:filename,metadata:{size:wav.length}}],error:null})),download:vi.fn(async()=>({data:{size:wav.length,arrayBuffer:async()=>wav.buffer.slice(wav.byteOffset,wav.byteOffset+wav.byteLength)},error:null})),upload:vi.fn(async()=>({error:null}))};
    mock.db.storage.from.mockReturnValue(bucket);return bucket;
  }
  function chapterRows(rows:unknown[]){
    const q={select:vi.fn(),eq:vi.fn(),order:vi.fn(),limit:vi.fn(async()=>({data:rows,error:null}))};
    q.select.mockReturnValue(q);q.eq.mockReturnValue(q);q.order.mockReturnValue(q);return q;
  }
  for(const tool of advancedAudioTools)it(tool.name+" rechecks verified administrator access",async()=>{
    mock.db.rpc.mockResolvedValue({data:false,error:null});
    await expect(tool.handler({project_id:world} as never,ctx)).rejects.toThrow("administrators");
    expect(mock.db.from).not.toHaveBeenCalled();
  });
  it("rejects a stale chapter before preparing any audio",async()=>{
    mock.db.from.mockReturnValueOnce(query({id:world})).mockReturnValueOnce(query({...chapter,updated_at:"2026-11-20T00:00:00Z"}));
    await expect(previewNarrationBatch.handler({...args,request:{kind:"chapter",speaker:{kind:"character",entryId:user}},char_offset:0,max_chars:12000},ctx)).rejects.toThrow("changed");
    expect(mock.db.from).toHaveBeenCalledTimes(2);
  });
  it("previews exact spoken clips and queues only a matching approved batch",async()=>{
    vi.stubEnv("CALIBRE_DURABLE_AUDIO","1");vi.stubEnv("CALIBRE_DURABLE_SCENES","1");vi.stubEnv("CALIBRE_MCP_PAID_AUDIO","true");vi.stubEnv("OPENROUTER_API_KEY","test-only");
    const coins=await import("@/lib/ek/ai/coins.server"),adapter=await import("@/lib/ek/ai/durable-audio.server");
    const mode=vi.spyOn(coins,"sparkModeOf").mockResolvedValue("lite"),submit=vi.spyOn(adapter,"startAudioScene").mockResolvedValue({ok:true,id:user});
    try{
      const speaker={kind:"narrator" as const,profile:{model:"x-ai/grok-voice-tts-1.0" as const,voice:"eve",description:"",accent:"",pronunciation:"",pronunciationRules:"Kael = Kale"}};
      const req={...args,request:{kind:"scene" as const,label:"Crossing",parts:[{text:"Kael crossed the bridge.",speaker}]}};
      function inputs(){mock.db.from.mockReturnValueOnce(query({id:world})).mockReturnValueOnce(query(chapter)).mockReturnValueOnce(query({coins:2}));}
      inputs();const preview=await previewNarrationBatch.handler({...req,char_offset:0,max_chars:12000},ctx);
      expect(preview.structuredContent).toMatchObject({clip_count:1,estimated_total_coins:2,mode:"lite"});
      expect(JSON.parse(preview.structuredContent.json_chunk as string)).toMatchObject([{position:1,speaker:"Narrator",spoken_text:"Kale crossed the bridge."}]);
      expect(submit).not.toHaveBeenCalled();
      inputs();await expect(queueNarrationBatch.handler({...req,review_digest:"a".repeat(64),approval:"queue_one_reviewed_audio_batch",accept_worker_price_variation:true},ctx)).rejects.toThrow("changed");
      expect(submit).not.toHaveBeenCalled();
      inputs();const queued=await queueNarrationBatch.handler({...req,review_digest:preview.structuredContent.review_digest as string,approval:"queue_one_reviewed_audio_batch",accept_worker_price_variation:true},ctx);
      expect(queued.structuredContent).toMatchObject({accepted:true,batch_id:user,clip_count:1});
      expect(submit).toHaveBeenCalledTimes(1);
      expect(submit).toHaveBeenCalledWith(expect.objectContaining({owner:user,projectId:world,chapterId:entry,sceneId:user}),[expect.objectContaining({speaker:"Narrator",payload:expect.objectContaining({input:"Kale crossed the bridge."})})]);
    }finally{mode.mockRestore();submit.mockRestore();}
  });
  it("does not queue a paid batch with the audio gate disabled",async()=>{
    vi.stubEnv("CALIBRE_MCP_PAID_AUDIO","false");
    mock.db.from.mockReturnValueOnce(query({id:world}));
    await expect(queueNarrationBatch.handler({project_id:world} as never,ctx)).rejects.toThrow("Paid MCP audio is disabled");
    expect(mock.db.from).toHaveBeenCalledTimes(1);
  });
  it("decodes the existing PCM WAV exporter and joins clips with exact spacing",()=>{
    const samples=decodePcmWav(wav);
    expect(samples.length).toBe(4);expect(samples[0]).toBeCloseTo(.25,3);
    expect(joinPcmClips([samples,samples],1).length).toBe(8+24);
    expect(()=>decodePcmWav(wav.slice(0,-1))).toThrow("16-bit PCM WAV");
    expect(()=>decodePcmWav(Uint8Array.from([73,68,51,0]))).toThrow("16-bit PCM WAV");
  });
  it("previews a private PCM assembly without saving and uses only the caller folder",async()=>{
    const bucket=privateLibrary();
    mock.db.from.mockReturnValueOnce(query({id:world}));
    const r=await previewAudioMix.handler({project_id:world,request,browser_project_only:false},ctx);
    expect(r.structuredContent).toMatchObject({saved:false,preview_included:true,size_bytes:wav.length});
    expect(bucket.list).toHaveBeenCalledWith(user+"/"+world,{limit:100});
    expect(bucket.download).toHaveBeenCalledWith(user+"/"+world+"/"+filename);
    expect(bucket.upload).not.toHaveBeenCalled();
  });
  it("does not save a mix whose source review digest differs",async()=>{
    const bucket=privateLibrary();
    mock.db.from.mockReturnValueOnce(query({id:world}));
    await expect(saveAudioMix.handler({project_id:world,request,review_digest:"a".repeat(64),recording_id:entry,title:"New mix",approval:"save_reviewed_audio_mix"},ctx)).rejects.toThrow("changed");
    expect(bucket.upload).not.toHaveBeenCalled();
  });
  it("builds a reviewed audiobook plan in actual chapter order",async()=>{
    const bucket=privateLibrary();
    mock.db.from.mockReturnValueOnce(query({id:world})).mockReturnValueOnce(query(book)).mockReturnValueOnce(chapterRows([chapter]));
    const r=await prepareAudiobook.handler({project_id:world,manuscript_id:user,recordings:[{chapter_id:entry,filename}]},ctx);
    const plan=bookAudioPlanSchema.parse(r.structuredContent.plan);
    expect(plan.chapters).toEqual([{id:entry,title:chapter.title,updatedAt:stamp,filename,size:wav.length,sha256:createHash("sha256").update(wav).digest("hex")}]);
    expect(reviewBookAudioOrder(plan,[chapter])).toEqual({start:1,end:1});
    expect(()=>reviewBookAudioOrder(plan,[{...chapter,updated_at:"2026-11-20T00:00:00Z"}])).toThrow("changed");
    expect(bucket.upload).not.toHaveBeenCalled();
    mock.db.from.mockReturnValueOnce(query({id:world})).mockReturnValueOnce(query(book)).mockReturnValueOnce(chapterRows([chapter]));
    const zip=await exportAudiobook.handler({project_id:world,plan,review_digest:r.structuredContent.review_digest as string,approval:"export_reviewed_audiobook"},ctx);
    const payload=zip.content.find(c=>c.type==="resource");
    expect(payload).toMatchObject({type:"resource",resource:{mimeType:"application/zip"}});
    if(payload?.type==="resource"&&"blob" in payload.resource)expect(Buffer.from(payload.resource.blob,"base64").readUInt32LE(0)).toBe(0x04034b50);
  });
  it("rejects a plan with filenames outside the private library format",()=>{
    expect(bookAudioPlanSchema.safeParse({version:1,projectId:world,bookId:user,title:"Moonrise",chapters:[{id:entry,title:"One",updatedAt:stamp,filename:"../private.wav",size:100,sha256:"a".repeat(64)}]}).success).toBe(false);
  });
  it("rejects invalid imported bytes without uploading",async()=>{
    const bucket=privateLibrary();mock.db.from.mockReturnValueOnce(query({id:world}));
    await expect(importRecording.handler({project_id:world,recording_id:entry,title:"Invalid",role:"voice",mime:"audio/wav",audio_base64:"AAAAAAA=",approval:"import_one_audio_recording"},ctx)).rejects.toThrow("invalid MP3/WAV");
    expect(bucket.upload).not.toHaveBeenCalled();
  });
});

describe("owner world collaboration and definition administration",()=>{
  beforeEach(()=>{mock.db.from.mockReset();mock.db.rpc.mockReset();mock.db.rpc.mockResolvedValue({data:true,error:null});});
  const stamp="2026-11-19T00:00:00Z",args={project_id:world};
  const other=entry;
  const invite={code:"private-invite-bearer-value",role:"viewer",created_at:stamp,expires_at:"2099-01-01T00:00:00Z",revoked:false,accepted_by:null,accepted_at:null};
  const member={user_id:other,role:"viewer",display_name:"Collaborator",email:"private@example.invalid",joined_at:stamp};
  const owner={...member,user_id:user,role:"owner"};
  const fields={name:"First Age",start_year:0,end_year:100,calendar_id:null,color:"#445566",description:null};
  const definition={key:"guild_recipe",label:"Guild recipe",category:"Objects" as const,fields:["Motto","Description"]};
  const realm={id:entry,project_id:world,name:"Moon",kind:"world",description:null,parent_realm_id:null,coordinate_system:"local",updated_at:stamp};
  function invitationRows(rows:unknown[]){
    const q={...query(null),is:vi.fn(),gt:vi.fn(),order:vi.fn(),limit:vi.fn(async()=>({data:rows,error:null}))};
    q.select.mockReturnValue(q);q.eq.mockReturnValue(q);q.is.mockReturnValue(q);q.gt.mockReturnValue(q);q.order.mockReturnValue(q);return q;
  }
  function writable(row:unknown){
    const q={...query(row),insert:vi.fn(),update:vi.fn(),delete:vi.fn(),filter:vi.fn(),is:vi.fn(),single:vi.fn(async()=>({data:row,error:null}))};
    for(const key of ["select","eq","insert","update","delete","filter","is"] as const)q[key].mockReturnValue(q);
    return q;
  }
  for(const tool of worldAdministrationTools)it(tool.name+" rechecks administrator permission",async()=>{
    mock.db.rpc.mockResolvedValue({data:false,error:null});
    await expect(tool.handler({project_id:world} as never,ctx)).rejects.toThrow("administrators");
    expect(mock.db.from).not.toHaveBeenCalled();
  });
  it("lists active invitations without exposing codes or collaborator emails",async()=>{
    mock.db.from.mockReturnValueOnce(query({id:world})).mockReturnValueOnce(invitationRows([invite]));
    mock.db.rpc.mockResolvedValueOnce({data:true,error:null}).mockResolvedValueOnce({data:[owner,member],error:null});
    const r=await inspectCollaborators.handler(args,ctx);
    expect(r.structuredContent).toMatchObject({members:[{user_id:user,role:"owner"},{user_id:other,role:"viewer"}],active_invites:[{invite_ref:inviteReference(world,invite),role:"viewer"}]});
    expect(JSON.stringify(r)).not.toContain(invite.code);
    expect(JSON.stringify(r)).not.toContain(member.email);
  });
  it("creates only the explicitly approved viewer/editor invitation",async()=>{
    mock.db.from.mockReturnValueOnce(query({id:world})).mockReturnValueOnce(query(invite));
    mock.db.rpc.mockResolvedValueOnce({data:true,error:null}).mockResolvedValueOnce({data:invite.code,error:null});
    const r=await createWorldInvite.handler({...args,role:"viewer",approval:"create_one_world_invite",include_invite_link:false},ctx);
    expect(r.structuredContent).toMatchObject({created:true,invite_path:null,invite:{role:"viewer"}});
    expect(mock.db.rpc).toHaveBeenCalledWith("create_project_invite",{_project:world,_role:"viewer"});
    expect(JSON.stringify(r)).not.toContain(invite.code);
  });
  it("requires exact scope and an unambiguous invitation reference",async()=>{
    mock.db.from.mockReturnValueOnce(query({id:world})).mockReturnValueOnce(invitationRows([invite,{...invite,code:"another-private-code"}]));
    await expect(manageWorldInvite.handler({...args,invite_ref:inviteReference(world,invite),operation:"revoke",approval:"revoke_one_world_invite"},ctx)).rejects.toThrow("ambiguous");
    expect(mock.db.rpc).not.toHaveBeenCalledWith("revoke_project_invite",expect.anything());
  });
  it("never alters the world's owner",async()=>{
    mock.db.from.mockReturnValueOnce(query({id:world}));
    await expect(changeWorldMember.handler({...args,member_id:user,expected_role:"editor",expected_joined_at:stamp,change:{operation:"remove",approval:"remove_one_world_member"}},ctx)).rejects.toThrow("owner cannot");
    expect(mock.db.rpc).toHaveBeenCalledTimes(1);
  });
  it("requires a matching role and membership date before changes",async()=>{
    mock.db.from.mockReturnValueOnce(query({id:world}));
    mock.db.rpc.mockResolvedValueOnce({data:true,error:null}).mockResolvedValueOnce({data:[member],error:null});
    await expect(changeWorldMember.handler({...args,member_id:other,expected_role:"editor",expected_joined_at:stamp,change:{operation:"remove",approval:"remove_one_world_member"}},ctx)).rejects.toThrow("changed");
    expect(mock.db.rpc).toHaveBeenCalledTimes(2);
  });
  it("changes a single reviewed member role using the existing owner RPC",async()=>{
    mock.db.from.mockReturnValueOnce(query({id:world}));
    mock.db.rpc.mockResolvedValueOnce({data:true,error:null}).mockResolvedValueOnce({data:[member],error:null}).mockResolvedValueOnce({data:null,error:null}).mockResolvedValueOnce({data:[{...member,role:"editor"}],error:null});
    const r=await changeWorldMember.handler({...args,member_id:other,expected_role:"viewer",expected_joined_at:stamp,change:{operation:"set_role",role:"editor",approval:"change_one_world_member_role"}},ctx);
    expect(r.structuredContent).toMatchObject({member_id:other,role:"editor",previous_role:"viewer"});
    expect(mock.db.rpc).toHaveBeenCalledWith("set_project_member_role",{_project:world,_user:other,_role:"editor"});
  });
  it("rejects circular realm hierarchy changes",async()=>{
    mock.db.from.mockReturnValueOnce(query({id:world})).mockReturnValueOnce(query(realm)).mockReturnValueOnce(query({...realm,id:user,parent_realm_id:entry}));
    await expect(saveRealm.handler({...args,realm_id:entry,expected_updated_at:stamp,name:"Moon",kind:"world",description:null,parent_realm_id:user},ctx)).rejects.toThrow("descendants");
    expect(mock.db.from).toHaveBeenCalledTimes(3);
  });
  it("rejects built-in type shadowing and protected custom fields",async()=>{
    mock.db.from.mockReturnValueOnce(query({id:world}));
    await expect(saveCustomType.handler({...args,type_id:entry,expected:null,definition:{...definition,key:"character"}},ctx)).rejects.toThrow("built-in");
    mock.db.from.mockReturnValueOnce(query({id:world})).mockReturnValueOnce(query(null));
    await expect(saveCustomType.handler({...args,type_id:entry,expected:null,definition:{...definition,fields:["_character_memories"]}},ctx)).rejects.toThrow("system properties");
  });
  it("retains the stable key of an existing custom type",async()=>{
    mock.db.from.mockReturnValueOnce(query({id:world})).mockReturnValueOnce(query({id:entry,...definition}));
    await expect(saveCustomType.handler({...args,type_id:entry,expected:definition,definition:{...definition,key:"changed_key"}},ctx)).rejects.toThrow("cannot be changed");
  });
  it("serializes custom field snapshots as quoted Postgres arrays",()=>{
    expect(pgTextArray(["Motto","With, comma","A\"quote"])).toBe('{"Motto","With, comma","A\\"quote"}');
  });
  it("rejects reversed era dates and calendars from outside the world",async()=>{
    mock.db.from.mockReturnValueOnce(query({id:world})).mockReturnValueOnce(query(null));
    await expect(saveEra.handler({...args,era_id:entry,expected:null,era:{...fields,end_year:-1}},ctx)).rejects.toThrow("end before");
    mock.db.from.mockReturnValueOnce(query({id:world})).mockReturnValueOnce(query(null)).mockReturnValueOnce(query(null));
    await expect(saveEra.handler({...args,era_id:entry,expected:null,era:{...fields,calendar_id:user}},ctx)).rejects.toThrow("Calendar must belong");
  });
  it("saves a new era through the existing world-scoped table",async()=>{
    const saved=writable({id:entry,...fields});
    mock.db.from.mockReturnValueOnce(query({id:world})).mockReturnValueOnce(query(null)).mockReturnValueOnce(saved);
    const r=await saveEra.handler({...args,era_id:entry,expected:null,era:fields},ctx);
    expect(r.structuredContent).toMatchObject({era:{id:entry,...fields}});
    expect(saved.insert).toHaveBeenCalledWith({project_id:world,id:entry,...fields});
  });
  it("does not remove an era whose snapshot changed",async()=>{
    mock.db.from.mockReturnValueOnce(query({id:world})).mockReturnValueOnce(query({id:entry,...fields,name:"Second Age"}));
    await expect(removeEra.handler({...args,era_id:entry,expected:fields,approval:"delete_one_timeline_era"},ctx)).rejects.toThrow("current era");
    expect(mock.db.from).toHaveBeenCalledTimes(2);
  });
  it("does not delete a relationship with changed endpoints",async()=>{
    const expected={source_id:user,target_id:entry,rel_type:"allied_with",notes:null,valid_from:null,valid_to:null};
    mock.db.from.mockReturnValueOnce(query({id:world})).mockReturnValueOnce(query({id:entry,...expected,target_id:world}));
    await expect(removeRelationship.handler({...args,relationship_id:entry,expected,approval:"delete_one_lore_relationship"},ctx)).rejects.toThrow("current relationship snapshot");
    expect(mock.db.from).toHaveBeenCalledTimes(2);
  });
});

describe("reviewed document editing and revision recovery",()=>{
  beforeEach(()=>{mock.db.from.mockReset();});
  const stamp="2026-11-19T00:00:00Z",args={project_id:world,record_id:entry,expected_updated_at:stamp};
  const visible={type:"paragraph",content:[{type:"text",text:"Visible",marks:[{type:"bold"}]}]};
  const secret={type:"secret",content:[{type:"paragraph",content:[{type:"text",text:"Hidden"}]}]};
  const body={type:"doc",content:[visible,secret]};
  const lore={id:entry,name:"Vale",type:"character",summary:"Current summary",body,body_text:"Visible Hidden",properties:[{key:"Motto",value:"Old"},{key:"_character_voice",value:"preserve"}],tags:["Current"],updated_at:stamp};
  const revision={id:user,created_at:stamp,snapshot:{name:"Older Vale",summary:"Older summary",body:{type:"doc",content:[visible]},type:"region",properties:[],tags:["Older"]}};
  const change={operation:"remove" as const,index:1};
  function writable(row:unknown){
    const q={...query(row),insert:vi.fn(),update:vi.fn(),single:vi.fn(async()=>({data:row,error:null}))};
    q.select.mockReturnValue(q);q.eq.mockReturnValue(q);q.insert.mockReturnValue(q);q.update.mockReturnValue(q);return q;
  }
  for(const tool of documentRecoveryTools)it(tool.name+" rechecks administrator permissions",async()=>{
    mock.db.rpc.mockResolvedValue({data:false,error:null});
    await expect(tool.handler({project_id:world} as never,ctx)).rejects.toThrow("administrators");
    expect(mock.db.from).not.toHaveBeenCalled();
  });
  it("preserves existing marks and hidden blocks during a block rearrangement",()=>{
    expect(editRichDocument(body,null,{operation:"move",index:1,to_index:0})).toEqual({type:"doc",content:[secret,visible]});
    expect(editRichDocument(body,null,{operation:"insert",index:1,block_json:JSON.stringify({type:"heading",attrs:{level:2},content:[{type:"text",text:"New"}]})})).toMatchObject({content:[visible,{type:"heading"},secret]});
    expect(()=>editRichDocument(body,null,{operation:"remove",index:9})).toThrow("no longer exists");
    expect(()=>editRichDocument(null,"Legacy prose",{operation:"replace_document",document_json:JSON.stringify(body)})).toThrow("legacy text");
  });
  it("rejects unsupported nodes and illegal block structure",()=>{
    expect(()=>validateRichNode({type:"doc",content:[{type:"image",attrs:{src:"https://example.invalid/image"}}]})).toThrow("Unsupported");
    expect(()=>validateRichNode({type:"doc",content:[{type:"bulletList",content:[visible]}]})).toThrow("Unsupported");
    expect(()=>validateRichNode(body)).not.toThrow();
  });
  it("requires explicit hidden-content approval before any backup or write",async()=>{
    const request={...args,subject:"lore" as const,change};
    mock.db.from.mockReturnValueOnce(query({id:world})).mockReturnValueOnce(query(lore));
    const r=await previewDocumentEdit.handler({...request,char_offset:0,max_chars:12000},ctx);
    expect(r.structuredContent).toMatchObject({hidden_changed:true,newly_visible_secret:false});
    mock.db.from.mockClear();
    mock.db.from.mockReturnValueOnce(query({id:world})).mockReturnValueOnce(query(lore));
    await expect(applyDocumentEdit.handler({...request,review_digest:r.structuredContent.review_digest as string,approval:"apply_reviewed_document_edit"},ctx)).rejects.toThrow("Explicit approval for changes to hidden content");
    expect(mock.db.from).toHaveBeenCalledTimes(2);
  });
  it("rejects new lore references outside the world",async()=>{
    const mentions={...query(null),in:vi.fn(async()=>({data:[],error:null}))};mentions.select.mockReturnValue(mentions);mentions.eq.mockReturnValue(mentions);
    mock.db.from.mockReturnValueOnce(query({id:world})).mockReturnValueOnce(query(lore)).mockReturnValueOnce(mentions);
    await expect(previewDocumentEdit.handler({...args,subject:"lore",change:{operation:"insert",index:1,block_json:JSON.stringify({type:"paragraph",content:[{type:"mention",attrs:{id:user,label:"Other"}}]})},char_offset:0,max_chars:12000},ctx)).rejects.toThrow("entries in this world");
    expect(mentions.eq).toHaveBeenCalledWith("project_id",world);
  });
  it("restores only selected revision fields and backs up the exact current version",async()=>{
    const request={...args,revision_id:user,fields:["summary","tags"] as ("summary"|"tags")[]};
    const backup=writable({id:user}),save=writable({id:entry,name:lore.name,updated_at:stamp});
    function reads(){mock.db.from.mockReturnValueOnce(query({id:world})).mockReturnValueOnce(query(lore)).mockReturnValueOnce(query(revision));}
    reads();const r=await previewRevision.handler({...request,char_offset:0,max_chars:12000},ctx);
    expect(JSON.parse(r.structuredContent.json_chunk as string)).toEqual({before:{summary:lore.summary,tags:lore.tags},after:{summary:revision.snapshot.summary,tags:revision.snapshot.tags}});
    reads();mock.db.from.mockReturnValueOnce(backup).mockReturnValueOnce(save);
    await restoreRevision.handler({...request,review_digest:r.structuredContent.review_digest as string,approval:"restore_reviewed_revision_fields"},ctx);
    expect(backup.insert).toHaveBeenCalledWith(expect.objectContaining({project_id:world,lore_entry_id:entry,snapshot:expect.objectContaining({properties:lore.properties,body:lore.body})}));
    expect(save.update).toHaveBeenCalledWith({summary:revision.snapshot.summary,tags:revision.snapshot.tags});
    expect(save.eq).toHaveBeenCalledWith("updated_at",stamp);
  });
  it("does not erase specialist fields when removing an ordinary fact",async()=>{
    const backup=writable({id:user}),save=writable({id:entry,name:lore.name,updated_at:stamp});
    mock.db.from.mockReturnValueOnce(query({id:world})).mockReturnValueOnce(query(lore)).mockReturnValueOnce(backup).mockReturnValueOnce(save);
    await removeFact.handler({...args,key:"Motto",expected_value:"Old",approval:"remove_one_ordinary_lore_fact"},ctx);
    expect(save.update).toHaveBeenCalledWith({properties:[lore.properties[1]]});
  });
  it("requires fresh owner administrator rights for private document index searches",async()=>{
    mock.db.rpc.mockResolvedValue({data:false,error:null});
    await expect(searchWorldContent.handler({project_id:world,query:"Hidden",types:["lore_entry"],include_private_document_text:true,limit:10},ctx)).rejects.toThrow("administrators");
    expect(mock.db.from).not.toHaveBeenCalled();
  });
  it("excludes the unfiltered body index from standard search",async()=>{
    const q={...query(null),or:vi.fn(),limit:vi.fn(async()=>({data:[],error:null}))};q.select.mockReturnValue(q);q.eq.mockReturnValue(q);q.or.mockReturnValue(q);
    mock.db.from.mockReturnValueOnce(query({id:world,name:"World",description:"",template:"world"})).mockReturnValueOnce(q);
    await searchWorldContent.handler({project_id:world,query:"Hidden",types:["lore_entry"],include_private_document_text:false,limit:10},ctx);
    expect(q.or).toHaveBeenCalledWith(expect.not.stringContaining("body_text"));
  });
});
