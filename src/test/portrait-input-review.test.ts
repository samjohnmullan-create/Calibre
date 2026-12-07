// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { handleArtworkRequest } from "@/lib/ek/ai/artwork-request.server";
import { TENCENT_IMAGE_MODEL } from "@/lib/ek/ai/cloud-artwork-models";
import {saveRace,setSpeciesTraitScope} from "@/lib/ek/species-races";
import { summarizeVisualProfile } from "@/lib/ek/portrait-input-review";

const { rpc, loadReferences, reserveCoins, startTencentJob, startDurableTencentJob, existingTencentJob } = vi.hoisted(() => ({
  rpc: vi.fn(async () => ({ data: true, error: null })),
  loadReferences: vi.fn(),
  reserveCoins: vi.fn(),
  existingTencentJob: vi.fn(async () => undefined),
  startDurableTencentJob: vi.fn(async (_input:unknown,_options:unknown,_refs:unknown) => Response.json({status:"running"},{status:202})),
  startTencentJob: vi.fn((_input: unknown, _generate: () => Promise<Response>) => Response.json({ status: "running" }, { status: 202 })),
}));
const project = "00000000-0000-4000-8000-000000000001";
const entry = "00000000-0000-4000-8000-000000000002";
const requestId = "00000000-0000-4000-8000-000000000003";
const facePath = project + "/gallery/face.png";
const stylePath = project + "/gallery/lighting.png";
const posePath = project + "/gallery/pose.png";
const lore = {
  name: "Iria", type: "character", summary: "An archivist", body_text: "Iria has a white streak over her left temple.",
  properties: [{ key: "Eye colour", value: "Copper" }, { key: "Sex", value: "Female" }, { key: "Eyes", value: "Copper" }], cover_path: facePath,
};
let loreType = lore.type;
let loreProperties=lore.properties;
vi.mock("@/lib/ek/ai/tencent-jobs.server", () => ({ existingTencentJob, startTencentJob }));
vi.mock("@/lib/ek/ai/durable-tencent-jobs.server", () => ({startDurableTencentJob}));
vi.mock("@/lib/ek/ai/user-client.server", () => ({
  clientFromRequest: async () => ({ userId: "owner", supabase: {
    rpc,
    from: (table: string) => {
      const query = {
        select: () => query, eq: () => query, in: () => query, order: () => query,
        limit: async () => ({ data: [], error: null }),
        maybeSingle: async () => ({ data: table === "lore_entries" ? { ...lore, type: loreType,properties:loreProperties } : null, error: null }),
      };
      return query;
    },
  } }),
}));
vi.mock("@/lib/ek/ai/artwork-reference.server", () => ({
  loadArtworkReferences: loadReferences, appendSpeciesReferences: vi.fn(), applyArtworkFaceCrop: vi.fn(),
}));
vi.mock("@/lib/ek/ai/visual-lore.server", () => ({
  loadVisualSpecies: async (_supabase: unknown, _project: string, subject: typeof lore) => subject.type === "character" ? ({
    name: "Sablekin", type: "species", properties: [{ key: "Covering", value: "Fine black fur" }],
  }) : null,
}));
vi.mock("@/lib/ek/ai/coins.server", () => ({ reserveCoins }));
vi.mock("@/lib/ek/ai/visual-guide.server", () => ({
  loadVisualGuide: () => ({ path: "inline", label: "Standing pose", kind: "pose", image: new Blob(["pose"], { type: "image/jpeg" }) }),
}));

function request(options: Record<string, unknown>) {
  return new Request("https://calibreco.com.au/api/generate-artwork", {
    method: "POST",
    body: JSON.stringify({
      project_id: project, entry_id: entry, reviewInputs: true, cloudModel: TENCENT_IMAGE_MODEL,
      tencent: { referenceMode: "identity", aspectRatio: "2:3" }, cloudResolution: "2K",
      portrait: { preset: "studio", framing: "full body", pose: "side profile", expression: "determined", wardrobe: "Dark wool cloak" },
      cloudReferencePaths: [facePath], styleReferencePath: stylePath,
      ...options,
    }),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  loreType = lore.type;
  loreProperties=lore.properties;
  vi.stubEnv("CALIBRE_DURABLE_TENCENT", "0");
  vi.stubEnv("OPENROUTER_API_KEY", "mock");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "mock");
  loadReferences.mockImplementation(async (_client, _project, _entry, _lore, _exclude, selection) =>
    selection.paths.map((path: string) => ({ path, label: path === facePath ? "Face" : path === posePath ? "Saved stance" : "Lighting study",
      image: new Blob(["image"], { type: "image/png" }),
    })));
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

it("reviews the compiled portrait and its separate identity, style and pose inputs without charging", async () => {
  const send = vi.fn();
  vi.stubGlobal("fetch", send);
  const response = await handleArtworkRequest(request({ visualGuide: { kind: "pose", jpeg: "AAAAAAAAAAAAAAAA" } }));
  expect(response.status).toBe(200);
  expect(response.headers.get("Cache-Control")).toContain("no-store");
  const preview = await response.json();
  expect(preview).toMatchObject({
    model: TENCENT_IMAGE_MODEL, delivery: "foreground", subject: "Iria",
    appearance: expect.arrayContaining([{ key: "Sex", value: "Female" }]),
    species: "Sablekin", inherited: expect.arrayContaining([{ key: "Covering", value: "Fine black fur" }]),
    outfit: expect.stringContaining("Dark wool cloak"), composition: expect.stringContaining("full body"),
    references: [
      { label: "Face", role: "subject identity only" },
      { label: "Lighting study", role: "lighting, palette and rendering style only" },
      { label: "Standing pose", role: "body pose and geometry only" },
    ],
  });
  expect(preview.prompt).toContain("white streak over her left temple");
  expect(preview.prompt).toContain("Full-length photographic shot");
  expect(preview.prompt).toContain("The selected art medium and explicit creator direction take precedence.");
  expect(JSON.stringify(preview)).not.toContain(facePath);
  expect(send).not.toHaveBeenCalled();
  expect(reserveCoins).not.toHaveBeenCalled();
});

it("previews a background portrait without queueing it and rejects a duplicate reference role", async () => {
  const queued = await handleArtworkRequest(request({ background: true, request_id: requestId }));
  expect(queued.status).toBe(200);
  expect(await queued.json()).toMatchObject({ delivery: "background" });
  const conflict = await handleArtworkRequest(request({ styleReferencePath: facePath }));
  expect(conflict.status).toBe(400);
  expect(reserveCoins).not.toHaveBeenCalled();
});


it("uses a saved pose image without also selecting it as identity or style", async () => {
  const reviewed = await handleArtworkRequest(request({ poseReferencePath: posePath }));
  expect(reviewed.status).toBe(200);
  expect((await reviewed.json()).references).toContainEqual({ label: "Saved stance", role: "body pose and geometry only" });
  expect(loadReferences.mock.calls[0][4]).toEqual([stylePath, posePath]);
  const duplicate = await handleArtworkRequest(request({ poseReferencePath: stylePath }));
  expect(duplicate.status).toBe(400);
  expect(reserveCoins).not.toHaveBeenCalled();
});


it("queues a standard Tencent cover with its landscape default and saved reference", async () => {
  loreType = "settlement";
  const png = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0]).toString("base64");
  const fetchImage = vi.fn().mockResolvedValue(Response.json({ data: [{ b64_json: png }] }));
  vi.stubGlobal("fetch", fetchImage);
  const response = await handleArtworkRequest(request({
    reviewInputs: undefined, portrait: undefined, styleReferencePath: undefined, tencent: undefined,
    background: true, request_id: requestId,
  }));
  expect(response.status).toBe(202);
  expect(startTencentJob).toHaveBeenCalledTimes(1);
  expect(startTencentJob.mock.calls[0][0]).toEqual({ id: requestId, userId: "owner", projectId: project, entryId: entry });
  expect(fetchImage).not.toHaveBeenCalled();
  const draft = await startTencentJob.mock.calls[0][1]();
  expect(draft.headers.get("Content-Type")).toBe("image/png");
  expect(JSON.parse(fetchImage.mock.calls[0][1].body)).toMatchObject({
    model: TENCENT_IMAGE_MODEL, resolution: "2K", aspect_ratio: "3:2", input_references: [{ type: "image_url" }],
  });
  expect(reserveCoins).not.toHaveBeenCalled();
});

it("rejects transparent artwork and prevents other providers from using the Tencent sheet queue", async () => {
  loreType = "artefact";
  const options = { reviewInputs: undefined, portrait: undefined, styleReferencePath: undefined, tencent: undefined,
    background: true, request_id: requestId };
  expect((await handleArtworkRequest(request(options))).status).toBe(400);
  loreType = "character";
  expect((await handleArtworkRequest(request({ ...options, referenceSheet: "photorealistic",
    cloudModel: "bytedance-seed/seedream-5-0-pro", cloudResolution: undefined }))).status).toBe(400);
  expect(startTencentJob).not.toHaveBeenCalled();
  expect(reserveCoins).not.toHaveBeenCalled();
});

it.each([
  { subject: "character", facts: [{ label: "Eyes", value: "Copper" }], includeSheetFacts: true },
  { subject: "species", facts: [], includeSheetFacts: false },
])("queues a Tencent reference sheet for $subject with the requested fact settings", async ({ subject, facts, includeSheetFacts }) => {
  loreType = subject;
  const png = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0]).toString("base64");
  const fetchImage = vi.fn().mockResolvedValue(Response.json({ data: [{ b64_json: png }] }));
  vi.stubGlobal("fetch", fetchImage);
  const response = await handleArtworkRequest(request({
    reviewInputs: undefined, portrait: undefined, styleReferencePath: undefined, tencent: undefined,
    background: true, request_id: requestId, referenceSheet: "photorealistic", includeSheetFacts,
  }));
  expect(response.status).toBe(202);
  expect(startTencentJob.mock.calls[0][0]).toMatchObject({
    id: requestId, entryId: entry, sheet: { name: "Iria", subject, facts },
  });
  expect(fetchImage).not.toHaveBeenCalled();
  const draft = await startTencentJob.mock.calls[0][1]();
  expect(draft.headers.get("Content-Type")).toBe("image/png");
  expect(JSON.parse(fetchImage.mock.calls[0][1].body)).toMatchObject({
    model: TENCENT_IMAGE_MODEL, resolution: "2K", aspect_ratio: "3:2", input_references: [{ type: "image_url" }],
  });
});


it("reviews ordinary lore artwork without generating or charging", async () => {
  loreType = "settlement";
  const send = vi.fn();
  vi.stubGlobal("fetch", send);
  const response = await handleArtworkRequest(request({
    portrait: undefined, styleReferencePath: undefined, tencent: undefined,
    brief: "Market square at dusk",
  }));
  expect(response.status).toBe(200);
  const review = await response.json();
  expect(review).toMatchObject({ subject: "Iria", direction: "Market square at dusk", lockedTraits: [], connectedLore: [] });
  expect(review.references).toContainEqual({ label: "Face", role: "subject appearance and visual continuity" });
  expect(review.loreCoverage).toEqual([{label:"Entry",sourceChars:lore.body_text.length,includedChars:lore.body_text.length,extracted:false}]);
  expect(send).not.toHaveBeenCalled();
  expect(reserveCoins).not.toHaveBeenCalled();
  expect(startTencentJob).not.toHaveBeenCalled();
});

it("does not allow a scene generation request to masquerade as a free review", async () => {
  const send = vi.fn();
  vi.stubGlobal("fetch", send);
  const response = await handleArtworkRequest(request({manuscriptScene:true,scenePassage:"A market scene"}));
  expect(response.status).toBe(400);
  expect(send).not.toHaveBeenCalled();
  expect(reserveCoins).not.toHaveBeenCalled();
});

it("summarizes the actual canonical profile with lock conflicts and coverage", () => {
  const profile = {
    subject:{name:"Iria",facts:[{key:"Eyes",value:"Green"}],lore:"eyes"},
    species:{name:"Elf",race:{name:"Coastal"},lore:"fur",inheritedDefaults:[{key:"Height",value:"180 cm"}],excludedTraits:["wings"]},
    lockedTraits:[{key:"Eyes",value:"Copper"},{key:"Height",value:"180 cm"}],
    anatomicalMarkings:[{type:"Scar",side:"Left",region:"Face",location:"Cheek",locked:true,referencePath:"private/path.png",id:"internal"}],
    loreExtraction:{subject:{sourceChars:100,retainedChars:4}}
  };
  const result=summarizeVisualProfile("Profile\n"+JSON.stringify(profile));
  expect(result).toMatchObject({subject:"Iria",species:"Elf",lineage:"Coastal",excludedTraits:["wings"],lockConflicts:[{key:"Eyes",locked:"Copper",current:"Green"}]});
  expect(result.loreCoverage).toEqual([{label:"Entry",sourceChars:100,includedChars:4,extracted:true},{label:"Linked species",sourceChars:3,includedChars:3,extracted:false}]);
  expect(JSON.stringify(result)).not.toContain("private/path.png");
  expect(JSON.stringify(result)).not.toContain("internal");
});

it("routes durable Tencent reference sheets through the authorised prepared job without charging or calling the provider in the browser request",async()=>{
  vi.stubEnv("CALIBRE_DURABLE_TENCENT","1");
  const send=vi.fn();vi.stubGlobal("fetch",send);
  const response=await handleArtworkRequest(request({reviewInputs:undefined,portrait:undefined,styleReferencePath:undefined,tencent:undefined,background:true,request_id:requestId,referenceSheet:"photorealistic",cloudResolution:"4K",includeSheetFacts:true}));
  expect(response.status).toBe(202);
  expect(existingTencentJob).toHaveBeenCalledWith({id:requestId,userId:"owner",projectId:project,entryId:entry});
  expect(startDurableTencentJob).toHaveBeenCalledTimes(1);
  expect(startDurableTencentJob).toHaveBeenCalledWith(expect.objectContaining({id:requestId,entryId:entry,sheet:expect.objectContaining({name:"Iria",subject:"character"})}),expect.objectContaining({size:"1536x1024",cloudResolution:"4K",prompt:expect.any(String)}),expect.arrayContaining([expect.objectContaining({path:facePath,image:expect.any(Blob)})]));
  expect(startTencentJob).not.toHaveBeenCalled();expect(reserveCoins).not.toHaveBeenCalled();expect(send).not.toHaveBeenCalled();
});

it("reviews explicitly selected historical art style, composition and format on Meta Muse without charging",async()=>{
 loreType="event";const send=vi.fn();vi.stubGlobal("fetch",send);
 const r=await handleArtworkRequest(request({portrait:undefined,styleReferencePath:undefined,tencent:undefined,cloudResolution:undefined,cloudModel:"meta/muse-image",cloudReferencePaths:[],artStyle:"photo",artFormat:"portrait",artComposition:"wide"}));
 expect(r.status).toBe(200);const preview=await r.json();
 expect(preview).toMatchObject({style:"Photorealistic",model:"meta/muse-image",output:"2:3",composition:"wide view",delivery:"foreground",references:[]});
 expect(preview.prompt).toContain("A realistic live-action photograph");
 expect(preview.prompt).toContain("Wide establishing view");
 expect(preview.prompt).not.toContain("Dramatic history painting");
 expect(send).not.toHaveBeenCalled();expect(reserveCoins).not.toHaveBeenCalled();
});
it("passes the same selected style into the actual queued Tencent generation",async()=>{
 loreType="event";const png=Buffer.from([137,80,78,71,13,10,26,10,0]).toString("base64");
 const send=vi.fn().mockResolvedValue(Response.json({data:[{b64_json:png}]}));vi.stubGlobal("fetch",send);
 const r=await handleArtworkRequest(request({reviewInputs:undefined,portrait:undefined,styleReferencePath:undefined,tencent:undefined,cloudReferencePaths:[],artStyle:"oil",artFormat:"square",artComposition:"medium",background:true,request_id:requestId}));
 expect(r.status).toBe(202);await startTencentJob.mock.calls[0][1]();
 const body=JSON.parse(send.mock.calls[0][1].body);
 expect(body.aspect_ratio).toBe("1:1");expect(body.prompt).toContain("Traditional oil painting");expect(body.prompt).toContain("Medium view");expect(body.prompt).not.toContain("Dramatic history painting");
});

it("reviews a saved population with explicit inherited biology and rejects unknown group identities",async()=>{
 loreType="species";
 const group={id:"coastal",name:"Coastal",kind:"race" as const,description:"A river population",properties:[{key:"Skin tone",value:"Blue"},{key:"Arm count",value:"4"}]};
 loreProperties=saveRace(setSpeciesTraitScope([{key:"Skin tone",value:"Green, Blue"},{key:"Arm count",value:"2"},{key:"Body plan",value:"Humanoid"}],"Arm count","species"),group);
 const send=vi.fn();vi.stubGlobal("fetch",send);
 const opts={portrait:undefined,styleReferencePath:undefined,tencent:{referenceMode:"shared",aspectRatio:"3:2"},cloudReferencePaths:[],artStyle:"photo",lineageArtwork:{lineageId:"coastal",layout:"diversity"}};
 const response=await handleArtworkRequest(request(opts));expect(response.status).toBe(200);
 const preview=await response.json();expect(preview).toMatchObject({subject:"Coastal",species:lore.name,lineage:"Coastal",composition:"diversity · Coastal"});
 expect(preview.prompt).toContain("three distinct adult representatives");expect(preview.appearance).toContainEqual({key:"Skin tone",value:"Blue"});expect(preview.appearance).toContainEqual({key:"Arm count",value:"2"});
 expect((await handleArtworkRequest(request({...opts,lineageArtwork:{lineageId:"missing",layout:"diversity"}}))).status).toBe(400);
 expect((await handleArtworkRequest(request({...opts,background:true,request_id:requestId}))).status).toBe(400);
 expect(send).not.toHaveBeenCalled();expect(reserveCoins).not.toHaveBeenCalled();
});
