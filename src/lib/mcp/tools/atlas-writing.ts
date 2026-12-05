import { z } from "zod";
import { defineAppTool, openOwnedWorld } from "../access";
import { fail, reply, worldIdArg, type Db } from "../common";
import { recordId, expectedVersion, checkVersion, checkYears, nonempty, EDIT, year, requireReference } from "../world-write";
import { replaceDocumentText, indexLoreDocument } from "./owner-workspace";
import { wordCount } from "@/lib/ek/writing";
import { ARCHETYPES, toolAllowed } from "@/lib/ek/lenses";
import type { Database } from "@/integrations/supabase/types";

const enabled = ({appContext}: {appContext:{canWriteLore:boolean}}) => appContext.canWriteLore;
const sort = z.number().int().min(0).max(1000000);
const versioned = {project_id:worldIdArg,record_id:recordId,expected_updated_at:expectedVersion.nullable().describe("Null for an explicit new record. Otherwise use the timestamp returned by reading the current record.")};
const shortText=z.string().trim().min(1).max(200);
const prose=z.string().trim().min(1).max(24000);
type Tables=Database["public"]["Tables"];

async function ownedReference(db:Db,projectId:string,table:"maps"|"chapters"|"manuscripts",id:string){
  const {data,error}=await db.from(table).select("id").eq("project_id",projectId).eq("id",id).maybeSingle();
  if(error||!data)fail("Parent record must exist in this world.");
}
function ensureVersion(row:{updated_at:string}|null,expected:string|null){
  if(expected===null){if(row)fail("Record already exists. Read its version before editing.");}
  else{if(!row)fail("Record no longer exists.");checkVersion(row.updated_at,expected);}
}
async function chapterInBook(db:Db,projectId:string,chapterId:string,bookId:string){
  const {data,error}=await db.from("chapters").select("id").eq("project_id",projectId).eq("manuscript_id",bookId).eq("id",chapterId).maybeSingle();
  if(error||!data)fail("The chapter must belong to this manuscript and world.");
}
export const replaceChapter=defineAppTool({
  name:"replace_owned_chapter_text",title:"Edit an exact chapter passage",description:"Owner administrator only. Replace one exact text-node occurrence without rebuilding the document, including hidden passages. Preserve marks and mentions; regenerate the complete writing index and word count. Read the chapter document first.",
  enabled,annotations:EDIT,inputSchema:{project_id:worldIdArg,chapter_id:recordId,expected_updated_at:expectedVersion,old_text:z.string().min(1).max(24000),new_text:z.string().min(1).max(24000)},
  handler:async(args,ctx)=>{
    const db=await openOwnedWorld(ctx,args.project_id);
    const {data:old,error:readError}=await db.from("chapters").select("content,updated_at").eq("project_id",args.project_id).eq("id",args.chapter_id).maybeSingle();
    if(readError||!old)fail("Chapter not found in your world.");
    checkVersion(old.updated_at,args.expected_updated_at);
    const content=replaceDocumentText(old.content,args.old_text,args.new_text),content_text=indexLoreDocument(content,Number.MAX_SAFE_INTEGER);
    const {data,error}=await db.from("chapters").update({content,content_text,word_count:wordCount(content_text)}).eq("project_id",args.project_id).eq("id",args.chapter_id).eq("updated_at",args.expected_updated_at).select("id,title,word_count,updated_at").maybeSingle();
    if(error||!data)fail("Chapter changed or could not be saved.");
    return reply({chapter:data});
  }
});
export const setBeat=defineAppTool({
  name:"save_chapter_beat",title:"Create or edit an outline beat",description:"Owner administrator only. Create with a fresh UUID and null version, or update one existing chapter beat using its current timestamp. Can set text, note, completion and outline order; does not overwrite the whole outline.",
  enabled,annotations:EDIT,inputSchema:{...versioned,chapter_id:recordId,text:prose.optional(),note:z.string().max(12000).optional(),done:z.boolean().optional(),sort_order:sort.optional()},
  handler:async({project_id,record_id,expected_updated_at,chapter_id,...patch},ctx)=>{
    const db=await openOwnedWorld(ctx,project_id);
    await ownedReference(db,project_id,"chapters",chapter_id);
    const {data:old,error:readError}=await db.from("chapter_beats").select("id,chapter_id,updated_at").eq("project_id",project_id).eq("id",record_id).maybeSingle();
    if(readError)fail("Could not check outline beat.");
    ensureVersion(old,expected_updated_at);
    if(old){
      if(old.chapter_id!==chapter_id)fail("Beat belongs to a different chapter.");
      nonempty(patch);
      const {data,error}=await db.from("chapter_beats").update(patch).eq("project_id",project_id).eq("chapter_id",chapter_id).eq("id",record_id).eq("updated_at",old.updated_at).select("id,chapter_id,text,note,done,sort_order,updated_at").maybeSingle();
      if(error||!data)fail("Beat changed or could not be saved.");
      return reply({beat:data});
    }
    if(!patch.text||patch.sort_order===undefined)fail("A new beat requires text and an explicit sort_order.");
    const {data,error}=await db.from("chapter_beats").insert({...patch,text:patch.text,sort_order:patch.sort_order,id:record_id,chapter_id,project_id}).select("id,chapter_id,text,note,done,sort_order,updated_at").single();
    if(error||!data)fail("Could not create beat. Check for an existing record before retrying.");
    return reply({beat:data});
  }
});
export const setCast=defineAppTool({
  name:"save_chapter_cast_member",title:"Create or edit a chapter cast member",description:"Owner administrator only. Assign an existing lore entry to a chapter, or edit the role and order of an existing cast record. Prevents cross-world references and duplicate new cast assignments.",
  enabled,annotations:EDIT,inputSchema:{...versioned,chapter_id:recordId,lore_entry_id:recordId,role:shortText.optional(),sort_order:sort.optional()},
  handler:async({project_id,record_id,expected_updated_at,chapter_id,lore_entry_id,...patch},ctx)=>{
    const db=await openOwnedWorld(ctx,project_id);
    await ownedReference(db,project_id,"chapters",chapter_id);
    await requireReference(db,project_id,"lore_entries",lore_entry_id);
    const {data:old,error:readError}=await db.from("chapter_cast").select("id,chapter_id,lore_entry_id,updated_at").eq("project_id",project_id).eq("id",record_id).maybeSingle();
    if(readError)fail("Could not check cast membership.");
    ensureVersion(old,expected_updated_at);
    if(old){
      if(old.chapter_id!==chapter_id||old.lore_entry_id!==lore_entry_id)fail("Cast record belongs to a different chapter or lore entry.");
      nonempty(patch);
      const {data,error}=await db.from("chapter_cast").update(patch).eq("project_id",project_id).eq("chapter_id",chapter_id).eq("id",record_id).eq("updated_at",old.updated_at).select("id,chapter_id,lore_entry_id,role,sort_order,updated_at").maybeSingle();
      if(error||!data)fail("Cast record changed or could not be saved.");
      return reply({cast_member:data});
    }
    if(!patch.role||patch.sort_order===undefined)fail("A new cast member requires a role and sort_order.");
    const {data:duplicate,error:duplicateError}=await db.from("chapter_cast").select("id").eq("project_id",project_id).eq("chapter_id",chapter_id).eq("lore_entry_id",lore_entry_id).limit(1).maybeSingle();
    if(duplicateError||duplicate)fail("That lore entry is already assigned or could not be checked.");
    const {data,error}=await db.from("chapter_cast").insert({...patch,id:record_id,project_id,chapter_id,lore_entry_id}).select("id,chapter_id,lore_entry_id,role,sort_order,updated_at").single();
    if(error||!data)fail("Could not create cast member. Read the cast before retrying.");
    return reply({cast_member:data});
  }
});
export const setIdea=defineAppTool({
  name:"save_story_idea",title:"Create or edit a mind dump idea",description:"Owner administrator only. Add or update a manuscript mind dump record, optionally attach it to a chapter of the same manuscript, change text, order or used status. Reserved internal studio documents cannot be edited through this tool.",
  enabled,annotations:EDIT,inputSchema:{...versioned,manuscript_id:recordId,chapter_id:recordId.nullable().optional(),text:prose.optional(),used:z.boolean().optional(),sort_order:sort.optional()},
  handler:async({project_id,record_id,expected_updated_at,manuscript_id,...patch},ctx)=>{
    const db=await openOwnedWorld(ctx,project_id);
    await ownedReference(db,project_id,"manuscripts",manuscript_id);
    if(patch.chapter_id)await chapterInBook(db,project_id,patch.chapter_id,manuscript_id);
    const {data:old,error:readError}=await db.from("story_ideas").select("id,manuscript_id,sort_order,updated_at").eq("project_id",project_id).eq("id",record_id).maybeSingle();
    if(readError)fail("Could not check story idea.");
    ensureVersion(old,expected_updated_at);
    if(old){
      if(old.manuscript_id!==manuscript_id)fail("Idea belongs to a different manuscript.");
      if(old.sort_order<0)fail("This is a reserved internal studio document.");
      nonempty(patch);
      const {data,error}=await db.from("story_ideas").update(patch).eq("project_id",project_id).eq("manuscript_id",manuscript_id).eq("id",record_id).eq("updated_at",old.updated_at).gte("sort_order",0).select("id,manuscript_id,chapter_id,text,used,sort_order,updated_at").maybeSingle();
      if(error||!data)fail("Idea changed or could not be saved.");
      return reply({idea:data});
    }
    if(!patch.text||patch.sort_order===undefined)fail("A new idea requires text and sort_order.");
    const {data,error}=await db.from("story_ideas").insert({...patch,text:patch.text,sort_order:patch.sort_order,id:record_id,project_id,manuscript_id}).select("id,manuscript_id,chapter_id,text,used,sort_order,updated_at").single();
    if(error||!data)fail("Could not create idea. Read current ideas before retrying.");
    return reply({idea:data});
  }
});
const point=z.tuple([z.number().finite().min(0).max(1),z.number().finite().min(0).max(1)]);
const kind=z.enum(["marker","label","line","area"]);
type Kind=z.infer<typeof kind>;
export function validatePlacement(kind:Kind,points:[number,number][]){
  if(points.some(p=>!point.safeParse(p).success))fail("Map coordinates must be normalized 0..1.");
  if(kind==="marker"||kind==="label"){if(points.length!==1)fail("Markers and labels require one point.");return;}
  if(new Set(points.map(p=>p.join(","))).size<(kind==="line"?2:3))fail("Route or area requires distinct vertices.");
  if(kind==="area"){
    const area=points.reduce((s,p,i)=>{const n=points[(i+1)%points.length];return s+p[0]*n[1]-n[0]*p[1];},0);
    if(Math.abs(area)<1e-12)fail("Area has no enclosed surface.");
  }
}
async function checkLayer(db:Db,projectId:string,layerId:string,featureKind?:Kind,requireVisible=false){
  const {data,error}=await db.from("overlay_layers").select("id,locked,visible,category").eq("project_id",projectId).eq("id",layerId).maybeSingle();
  if(error||!data)fail("Layer must exist in this world.");
  if(data.locked)fail("Layer is locked; unlock it explicitly before editing.");
  if(requireVisible&&!data.visible)fail("Choose a visible destination layer.");
  if(featureKind&&!toolAllowed(data.category,featureKind))fail("This layer does not support the requested placement kind.");
}
export const setPlacement=defineAppTool({
  name:"save_atlas_placement",title:"Create or edit an Atlas map placement",description:"Owner administrator only. Place markers, labels, routes or areas in normalized image coordinates, optionally linked to existing lore. Existing style, hierarchy, calibration and map images are retained. Requires an unlocked layer; geometry is validated. For new records provide kind, geometry, layer_id and sort. Read current record before updates.",
  enabled,annotations:EDIT,inputSchema:{...versioned,map_id:recordId,kind:kind.optional(),geometry:z.array(point).min(1).max(2000).optional(),layer_id:recordId.optional(),lore_entry_id:recordId.nullable().optional(),label:z.string().max(200).nullable().optional(),note:z.string().max(12000).nullable().optional(),sort:sort.optional(),valid_from:year.nullable().optional(),valid_to:year.nullable().optional(),is_secret:z.boolean().optional(),confirm_reveal:z.literal("reveal_to_world_members").optional()},
  handler:async({project_id,record_id,expected_updated_at,map_id,kind,geometry,confirm_reveal,...fields},ctx)=>{
    const db=await openOwnedWorld(ctx,project_id);
    await ownedReference(db,project_id,"maps",map_id);
    const {data:old,error:readError}=await db.from("map_features").select("id,map_id,kind,layer_id,lore_entry_id,is_secret,valid_from,valid_to,updated_at").eq("project_id",project_id).eq("id",record_id).maybeSingle();
    if(readError)fail("Could not check map placement.");
    ensureVersion(old,expected_updated_at);
    if(old&&old.map_id!==map_id)fail("Placement belongs to a different map.");
    const existingKind=old?z.enum(["marker","label","line","area"]).safeParse(old.kind):null;
    if(old&&(!existingKind?.success||kind!==undefined&&kind!==old.kind))fail("Existing placement kind cannot be changed by this tool.");
    const placementKind=existingKind?.success?existingKind.data:kind;
    if(!placementKind)fail("New placement requires a kind.");
    if(old?.layer_id)await checkLayer(db,project_id,old.layer_id);
    if(fields.layer_id)await checkLayer(db,project_id,fields.layer_id,placementKind,true);
    if(geometry)validatePlacement(placementKind,geometry);
    checkYears(fields.valid_from===undefined?old?.valid_from:fields.valid_from,fields.valid_to===undefined?old?.valid_to:fields.valid_to);
    if(old?.is_secret&&fields.is_secret===false&&confirm_reveal!=="reveal_to_world_members")fail("Explicit approval is required to reveal a private placement.");
    const link=fields.lore_entry_id===undefined?old?.lore_entry_id:fields.lore_entry_id;
    if(link){
      const {data,error}=await db.from("lore_entries").select("id,is_secret").eq("project_id",project_id).eq("id",link).maybeSingle();
      if(error||!data)fail("Linked lore must exist in this world.");
      if(data.is_secret&&!(fields.is_secret??old?.is_secret))fail("A placement linked to secret lore must remain private.");
    }
    const patch:Tables["map_features"]["Update"]={...fields,...(geometry?{geometry}:{})};
    if(old){
      nonempty(patch);
      const {data,error}=await db.from("map_features").update(patch).eq("project_id",project_id).eq("map_id",map_id).eq("id",record_id).eq("updated_at",old.updated_at).select("id,map_id,kind,label,layer_id,lore_entry_id,updated_at").maybeSingle();
      if(error||!data)fail("Placement changed or could not be saved.");
      return reply({placement:data});
    }
    if(!geometry||!fields.layer_id||fields.sort===undefined)fail("New placement requires geometry, layer_id and sort.");
    const {data,error}=await db.from("map_features").insert({...fields,geometry,kind:placementKind,style:placementKind==="area"?{fill:0.25}:{},id:record_id,map_id,project_id}).select("id,map_id,kind,label,layer_id,lore_entry_id,updated_at").single();
    if(error||!data)fail("Could not create placement. Read the map before retrying.");
    return reply({placement:data});
  }
});
const layerFields={name:shortText,color:z.string().regex(/^#[0-9a-f]{6}$/i),opacity:z.number().finite().min(0).max(1),locked:z.boolean(),visible:z.boolean(),sort};
const layerSnapshot=z.object({...layerFields,category:z.string().min(1).max(100)}).strict();
export const setLayer=defineAppTool({
  name:"save_atlas_layer",title:"Create or edit an Atlas overlay layer",description:"Owner administrator only. Create a new layer using an existing archetype, or edit one layer's name, color, opacity, visibility, lock and order. Supply the exact current snapshot for existing layers; the layer category remains unchanged. Null snapshot explicitly creates a new layer.",
  enabled,annotations:EDIT,inputSchema:{project_id:worldIdArg,layer_id:recordId,expected:layerSnapshot.nullable(),category:z.string().optional(),name:layerFields.name.optional(),color:layerFields.color.optional(),opacity:layerFields.opacity.optional(),locked:z.boolean().optional(),visible:z.boolean().optional(),sort:sort.optional()},
  handler:async({project_id,layer_id,expected,category,...patch},ctx)=>{
    const db=await openOwnedWorld(ctx,project_id);
    const {data:old,error:readError}=await db.from("overlay_layers").select("id,name,category,color,opacity,locked,visible,sort").eq("project_id",project_id).eq("id",layer_id).maybeSingle();
    if(readError)fail("Could not check layer.");
    if(expected===null){
      if(old)fail("Layer already exists. Read it before updating.");
      const spec=ARCHETYPES.find(a=>a.category===category);
      if(!spec||!patch.name||patch.sort===undefined)fail("New layer requires a known category, name and sort.");
      const {data,error}=await db.from("overlay_layers").insert({...patch,name:patch.name,color:patch.color??spec.color,category:spec.category,id:layer_id,project_id}).select("id,name,category,color,opacity,locked,visible,sort").single();
      if(error||!data)fail("Layer could not be created.");
      return reply({layer:data});
    }
    if(!old||Object.entries(expected).some(([k,v])=>old[k as keyof typeof expected]!==v))fail("Layer changed. Read its current snapshot.");
    if(category!==undefined&&category!==old.category)fail("Changing the category can invalidate existing placements.");
    nonempty(patch);
    const {data,error}=await db.from("overlay_layers").update(patch).eq("project_id",project_id).eq("id",layer_id).eq("name",expected.name).eq("category",expected.category).eq("color",expected.color).eq("opacity",expected.opacity).eq("locked",expected.locked).eq("visible",expected.visible).eq("sort",expected.sort).select("id,name,category,color,opacity,locked,visible,sort").maybeSingle();
    if(error||!data)fail("Layer changed or could not be saved.");
    return reply({layer:data});
  }
});
const removable=z.enum(["chapter_beats","chapter_cast","story_ideas","map_features"]);
export const deleteWorkspaceRecord=defineAppTool({
  name:"delete_owned_workspace_record",title:"Delete one owned writing or map record",description:"Destructive. Owner administrator only. Delete one explicitly approved beat, cast assignment, mind dump idea or unlocked map placement. Read exact record first, obtain user approval, supply its ID and current timestamp. Reserved studio records and nested territory parents are protected.",
  enabled,annotations:EDIT,inputSchema:{project_id:worldIdArg,domain:removable,record_id:recordId,expected_updated_at:expectedVersion,approval:z.literal("delete_one_workspace_record")},
  handler:async({project_id,domain,record_id,expected_updated_at,approval},ctx)=>{
    const db=await openOwnedWorld(ctx,project_id);
    if(approval!=="delete_one_workspace_record")fail("Explicit deletion approval required.");
    if(domain==="story_ideas"){
      const {data,error}=await db.from("story_ideas").select("id,sort_order").eq("project_id",project_id).eq("id",record_id).maybeSingle();
      if(error||!data||data.sort_order<0)fail("Record unavailable or reserved for internal studio data.");
    }
    if(domain==="map_features"){
      const {data,error}=await db.from("map_features").select("id,layer_id,kind").eq("project_id",project_id).eq("id",record_id).maybeSingle();
      if(error||!data)fail("Placement unavailable.");
      if(data.layer_id)await checkLayer(db,project_id,data.layer_id);
      if(data.kind==="area"){
        const {data:children,error:childrenError}=await db.from("map_features").select("id").eq("project_id",project_id).eq("style->>region_feature_id",record_id).limit(1);
        if(childrenError||children?.length)fail("Review nested regions in Atlas before deleting this territory.");
      }
    }
    // Fixed table enum and version predicate; no generic arbitrary database access.
    let q=db.from(domain).delete().eq("project_id",project_id).eq("id",record_id).eq("updated_at",expected_updated_at);
    if(domain==="story_ideas")q=q.gte("sort_order",0);
    const {data,error}=await q.select("id").maybeSingle();
    if(error||!data)fail("Record changed, is unavailable, or was not deleted.");
    return reply({domain,record_id,deleted:true});
  }
});
export const atlasWritingTools=[replaceChapter,setBeat,setCast,setIdea,setPlacement,setLayer,deleteWorkspaceRecord];
