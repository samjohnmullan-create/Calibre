import {z} from "zod";
import {defineAppTool,openOwnedWorld} from "../access";
import {fail,reply,worldIdArg,type Db} from "../common";
import {recordId,expectedVersion,EDIT,checkVersion,nonempty} from "../world-write";
import {checkedCollection} from "./character-workspace";
import {generationRequest,imageDraft,requirePaidApproval} from "./spark-studio";
import {WARDROBE_KEY,WARDROBE_SLOTS,WARDROBE_ASSET_KEY,wardrobeAssetKind,wardrobeOf,saveWardrobe,wardrobeDesignText,type WardrobeDesign} from "@/lib/ek/wardrobe";
import {garmentFields,garmentProperties,garmentDirection,outfitProperties,applyGarmentTemplate,applyOutfitTemplate,detachRenderedOutfit,garmentSourceKey,WARDROBE_SOURCE_KEY,outfitDirectionForPortrait} from "@/lib/ek/smart-wardrobe";
import {OUTFIT_LIBRARY_KEY,OUTFIT_KEY,OUTFIT_SOURCE_KEY,rememberOutfit,savedOutfits} from "@/lib/ek/clothing";
import {sceneSchema,SCENE_KEY,SCENE_LOCATIONS,STORYBOARD_KEY,readStoryboard,saveScene,writeStoryboard,sceneReferenceError,sceneEntry,resolveContinuity,type ScenePlan} from "@/lib/ek/scene-studio";
import {lifeStages} from "@/lib/ek/character-evolution";
import {readMemories,selectedMemoryContext,type MemoryEvent} from "@/lib/ek/character-memories";
import {isCanonical} from "@/lib/ek/canon-status";
import {loreFact} from "@/lib/ek/visual-lore";
import type {Property} from "@/lib/ek/api";
import type {Json} from "@/integrations/supabase/types";

const enabled=({appContext}:{appContext:{canWriteLore:boolean}})=>appContext.canWriteLore;
const target={project_id:worldIdArg,entry_id:recordId,expected_updated_at:expectedVersion};
type Target=z.infer<z.ZodObject<typeof target>>;
const people=["character","ruler"] as const;
const wardrobeTypes=[...people,"species","civilisation"] as const;
const hosts=["story","event"] as const;
function propertyList(value:Json):Property[]{
  if(!Array.isArray(value)||!value.every(p=>p!==null&&typeof p==="object"&&!Array.isArray(p)&&typeof p.key==="string"&&typeof p.value==="string"))fail("Unsupported lore property format. Review this entry in the website.");
  return value as unknown as Property[];
}
async function subject(db:Db,args:Target,types:readonly string[]){
  const {data,error}=await db.from("lore_entries").select("id,project_id,name,type,summary,properties,is_secret,updated_at").eq("project_id",args.project_id).eq("id",args.entry_id).maybeSingle();
  if(error||!data)fail("Entry not found in your world.");
  checkVersion(data.updated_at,args.expected_updated_at);
  if(!types.includes(data.type))fail("This studio does not support the selected lore type.");
  return {...data,properties:propertyList(data.properties)};
}
async function save(db:Db,args:Target,properties:Property[]){
  const {data,error}=await db.from("lore_entries").update({properties}).eq("project_id",args.project_id).eq("id",args.entry_id).eq("updated_at",args.expected_updated_at).select("id,name,type,updated_at").maybeSingle();
  if(error||!data)fail("Entry changed or could not be saved. Read the latest record.");
  return reply({entry:data});
}
const slots=Object.fromEntries(WARDROBE_SLOTS.map(s=>[s.id,z.string().max(500).optional()])) as Record<typeof WARDROBE_SLOTS[number]["id"],z.ZodOptional<z.ZodString>>;
const slotSchema=z.object(slots).strict();
const designSchema=z.object({slots:slotSchema,occasion:z.string().trim().min(1).max(100),material:z.string().trim().min(1).max(100),brief:z.string().max(2000)}).strict();
function existingWardrobe(p:Property[]){
  const values=p.filter(x=>x.key.trim().toLowerCase()===WARDROBE_KEY.toLowerCase());
  if(values.length>1||values.length===1&&values[0].key!==WARDROBE_KEY)fail("Ambiguous saved wardrobe; review the entry in the website.");
  if(values.length){
    let parsed:unknown;
    try{parsed=JSON.parse(values[0].value);}catch{fail("Malformed saved wardrobe; review it in the website.");}
    if(!designSchema.safeParse(parsed).success)fail("Unsupported wardrobe design; no changes were made.");
  }
  return wardrobeOf(p);
}
/** The active-overlay helper hides images fitted to an earlier figure. Preserve
 * the raw saved artwork and its original source even when that overlay is stale. */
function preserveRenderedOutfit(p:Property[]){
  const items=checkedCollection(p,OUTFIT_LIBRARY_KEY,savedOutfits as (v:unknown)=>ReturnType<typeof savedOutfits>);
  const paths=p.filter(x=>x.key===OUTFIT_KEY),sources=p.filter(x=>x.key===OUTFIT_SOURCE_KEY);
  if(paths.length>1||sources.length>1)fail("Ambiguous fitted outfit; review it in Wardrobe Studio.");
  const path=paths[0]?.value.trim();
  if(!path||items.some(x=>x.path===path))return p;
  const source=sources[0]?.value.trim();
  if(!source)fail("The current rendered outfit has no saved source figure. Review it in Wardrobe Studio before replacing its design.");
  return rememberOutfit(p,{name:"Previous outfit",path,source,design:wardrobeOf(p)});
}
export function editWardrobeDesign(p:Property[],patch:{slots?:WardrobeDesign["slots"];occasion?:string;material?:string;brief?:string}){
  nonempty(patch);
  const previous=existingWardrobe(p);
  const next={...previous,...patch,slots:{...previous.slots,...patch.slots}};
  const validated=designSchema.parse(next);
  // Changing a design must not present an old rendered overlay as the new outfit.
  const changedSlots=WARDROBE_SLOTS.filter(s=>patch.slots?.[s.id]!==undefined&&patch.slots[s.id]!==previous.slots[s.id]);
  const changed=changedSlots.length>0||validated.occasion!==previous.occasion||validated.material!==previous.material||validated.brief!==previous.brief;
  if(!changed)return p;
  const detached=detachRenderedOutfit(preserveRenderedOutfit(p)).filter(x=>x.key!==WARDROBE_SOURCE_KEY&&!changedSlots.some(s=>x.key===garmentSourceKey(s.id)));
  return saveWardrobe(detached,validated);
}
export const setWardrobe=defineAppTool({
  name:"update_wardrobe_design",title:"Edit wardrobe design",description:"Owner administrator only. Change selected clothing slots, occasion, materials or brief without replacing unrelated slots. A changed fitted overlay is detached and its saved artwork retained; stale garment/template links are removed. No rendering or paid generation.",
  enabled,annotations:EDIT,inputSchema:{...target,slots:slotSchema.optional(),occasion:designSchema.shape.occasion.optional(),material:designSchema.shape.material.optional(),brief:designSchema.shape.brief.optional()},
  handler:async({project_id,entry_id,expected_updated_at,...patch},ctx)=>{
    const args={project_id,entry_id,expected_updated_at};
    const db=await openOwnedWorld(ctx,project_id),old=await subject(db,args,wardrobeTypes);
    return save(db,args,editWardrobeDesign(old.properties,patch));
  }
});
const garmentShape=Object.fromEntries(garmentFields.map(key=>[key,z.string().max(240).optional()])) as Record<typeof garmentFields[number],z.ZodOptional<z.ZodString>>;
const assetSchema=z.discriminatedUnion("kind",[
  z.object({kind:z.literal("garment"),slot:z.enum(["head","neck","shoulders","torso","back","wrists","hands","fingers","waist","legs","feet"]),fields:z.object(garmentShape).strict()}).strict(),
  z.object({kind:z.literal("outfit"),design:designSchema}).strict()
]);
export const saveWardrobeAsset=defineAppTool({
  name:"save_wardrobe_asset",title:"Create or edit a reusable garment or outfit",description:"Owner administrator only. Save a garment or complete outfit design as ordinary artefact lore. Use a fresh UUID and null expected_updated_at for creation; for an existing wardrobe asset, provide its timestamp. Updates preserve other lore, artwork and links. Cannot convert an unrelated artefact or switch asset kind.",
  enabled,annotations:EDIT,inputSchema:{project_id:worldIdArg,entry_id:recordId,expected_updated_at:expectedVersion.nullable(),name:z.string().trim().min(1).max(200),summary:z.string().max(4000),asset:assetSchema},
  handler:async(args,ctx)=>{
    const db=await openOwnedWorld(ctx,args.project_id);
    const {data:old,error:readError}=await db.from("lore_entries").select("id,type,properties,updated_at").eq("project_id",args.project_id).eq("id",args.entry_id).maybeSingle();
    if(readError)fail("Could not check wardrobe asset.");
    const asset=args.asset;
    const props=asset.kind==="garment"?garmentProperties(asset.slot,asset.fields):outfitProperties(asset.design);
    if(asset.kind==="garment"&&garmentDirection({id:args.entry_id,project_id:args.project_id,name:args.name,summary:args.summary,type:"artefact",properties:props}).length>500)fail("Combined garment description must fit a 500-character wardrobe slot.");
    if(asset.kind==="outfit"&&!wardrobeDesignText(asset.design))fail("Record at least one outfit slot or design note.");
    if(args.expected_updated_at===null){
      if(old)fail("Entry already exists. Read the current record before editing.");
      const {data,error}=await db.from("lore_entries").insert({id:args.entry_id,project_id:args.project_id,type:"artefact",name:args.name,summary:args.summary,properties:props,created_by:ctx.getUserId()}).select("id,name,type,updated_at").single();
      if(error||!data)fail("Could not create wardrobe asset.");
      return reply({entry:data});
    }
    if(!old)fail("Wardrobe asset not found.");
    checkVersion(old.updated_at,args.expected_updated_at);
    if(old.type!=="artefact"||wardrobeAssetKind(old.properties)!==asset.kind)fail("Existing entry is not a wardrobe asset of this kind.");
    const ownedKeys=new Set([WARDROBE_ASSET_KEY,...(asset.kind==="garment"?["Wardrobe slot",...garmentFields]:[WARDROBE_KEY])]);
    const merged=[...propertyList(old.properties).filter(p=>!ownedKeys.has(p.key)),...props];
    const {data,error}=await db.from("lore_entries").update({name:args.name,summary:args.summary,properties:merged}).eq("project_id",args.project_id).eq("id",args.entry_id).eq("updated_at",args.expected_updated_at).select("id,name,type,updated_at").maybeSingle();
    if(error||!data)fail("Wardrobe asset changed or could not be saved.");
    return reply({entry:data});
  }
});
export const applyWardrobeAsset=defineAppTool({
  name:"apply_wardrobe_asset",title:"Apply a saved garment or outfit",description:"Owner administrator only. Apply an existing reusable garment or complete outfit from the same world to a character or supported wardrobe. Preserves the previous rendered outfit in the named library and keeps the source design linked. No generation.",
  enabled,annotations:EDIT,inputSchema:{...target,asset_id:recordId,approval:z.literal("apply_saved_wardrobe_asset")},
  handler:async(args,ctx)=>{
    const db=await openOwnedWorld(ctx,args.project_id),old=await subject(db,args,wardrobeTypes);
    if(args.approval!=="apply_saved_wardrobe_asset")fail("Explicit wardrobe application approval is required.");
    if(args.asset_id===args.entry_id)fail("Choose a separate wardrobe asset.");
    const {data:asset,error}=await db.from("lore_entries").select("id,project_id,type,name,summary,properties,is_secret").eq("project_id",args.project_id).eq("id",args.asset_id).maybeSingle();
    if(error||!asset||asset.is_secret||asset.type!=="artefact")fail("Wardrobe asset must be available in this world.");
    existingWardrobe(old.properties);
    const preserved=preserveRenderedOutfit(old.properties);
    const kind=wardrobeAssetKind(asset.properties);
    if(kind==="outfit")existingWardrobe(propertyList(asset.properties));
    if(!kind)fail("Select a reusable garment or outfit.");
    return save(db,args,kind==="garment"?applyGarmentTemplate(preserved,asset):applyOutfitTemplate(preserved,asset));
  }
});
/** Validate links against the same world and existing scene rules without starting a paid render. */
async function validateScene(db:Db,projectId:string,entryId:string,plan:ScenePlan,props:Property[]){
  const problem=sceneReferenceError(plan);
  if(problem)fail(problem);
  const ids=[...new Set([...plan.cast.flatMap(m=>[m.entryId,m.outfitId]),...plan.props.map(p=>p.entryId),plan.locationId].filter((id):id is string=>!!id))];
  const {data,error}=await db.from("lore_entries").select("id,project_id,type,name,summary,properties,is_secret,start_year,end_year").eq("project_id",projectId).eq("is_secret",false).in("id",ids);
  if(error)fail("Could not validate linked scene lore.");
  const entries=data??[];
  for(const member of plan.cast){
    const person=sceneEntry(entries,member.entryId,projectId,people);
    const dated=entries.find(e=>e.id===person.id)!;
    if(plan.year!==undefined&&((dated.start_year!=null&&plan.year<dated.start_year)||(dated.end_year!=null&&plan.year>dated.end_year)))fail("Cast member is outside their recorded active period.");
    const stage=member.lifeStageId?lifeStages(person.properties).find(s=>s.id===member.lifeStageId):undefined;
    if(member.lifeStageId&&!stage)fail("Selected life stage is unavailable.");
    if(plan.year!==undefined&&stage?.year!==undefined&&stage.year>plan.year)fail("Selected life stage occurs after the scene.");
    if(member.outfitId)outfitDirectionForPortrait(sceneEntry(entries,member.outfitId,projectId,["artefact"]),projectId);
    const eventIds=[...new Set(readMemories(person.properties).filter(m=>member.memoryIds.includes(m.id)).map(m=>m.eventId).filter((id):id is string=>!!id))];
    let events:MemoryEvent[]=[];
    if(eventIds.length){
      const r=await db.from("lore_entries").select("id,project_id,type,name,start_year,end_year,is_secret,summary,properties").eq("project_id",projectId).eq("type","event").eq("is_secret",false).in("id",eventIds);
      if(r.error)fail("Could not validate memory events.");
      events=(r.data??[]).filter(e=>isCanonical(e.properties));
    }
    selectedMemoryContext(person.properties,member.memoryIds,{year:plan.year??stage?.year,age:stage?.age,historical:!!stage},events,projectId);
  }
  if(plan.locationId)sceneEntry(entries,plan.locationId,projectId,SCENE_LOCATIONS);
  for(const prop of plan.props)sceneEntry(entries,prop.entryId,projectId,["artefact"]);
  if(plan.continuity){
    const r=await db.from("lore_gallery_images").select("id,storage_path,caption,created_at,project_id,lore_entry_id").eq("project_id",projectId).eq("lore_entry_id",entryId).eq("id",plan.continuity.imageId);
    if(r.error)fail("Could not verify approved continuity artwork.");
    resolveContinuity(plan,checkedCollection(props,STORYBOARD_KEY,readStoryboard),r.data??[],projectId,entryId);
  }
}
export const setScene=defineAppTool({
  name:"save_scene_plan",title:"Save a complete Scene Studio composition",description:"Owner administrator only. Save the cast, individual poses, historical appearance, approved memories, outfits, props, location, fictional year, lighting, composition and engine for a Story or Event. Validate all linked lore in this world. No rendering.",
  enabled,annotations:EDIT,inputSchema:{...target,plan:sceneSchema},
  handler:async(args,ctx)=>{
    const db=await openOwnedWorld(ctx,args.project_id),old=await subject(db,args,hosts);
    await validateScene(db,args.project_id,args.entry_id,args.plan,old.properties);
    return save(db,args,saveScene(old.properties,args.plan));
  }
});
export const setShot=defineAppTool({
  name:"save_storyboard_shot",title:"Create or edit one storyboard shot",description:"Owner administrator only. Store an individual composition with a stable shot UUID and name. New shots append; edits retain order and all other shots. Does not replace the active scene or render artwork.",
  enabled,annotations:EDIT,inputSchema:{...target,shot_id:recordId,name:z.string().trim().min(1).max(80),plan:sceneSchema},
  handler:async(args,ctx)=>{
    const db=await openOwnedWorld(ctx,args.project_id),old=await subject(db,args,hosts);
    const shots=checkedCollection(old.properties,STORYBOARD_KEY,readStoryboard);
    await validateScene(db,args.project_id,args.entry_id,args.plan,old.properties);
    const shot={id:args.shot_id,name:args.name,plan:args.plan};
    const next=shots.some(s=>s.id===shot.id)?shots.map(s=>s.id===shot.id?shot:s):[...shots,shot];
    return save(db,args,writeStoryboard(old.properties,next));
  }
});
export const reorderShots=defineAppTool({
  name:"reorder_storyboard_shots",title:"Reorder storyboard shots",description:"Owner administrator only. Supply every existing shot ID exactly once in the desired order. Retains all compositions, IDs and artwork references.",
  enabled,annotations:EDIT,inputSchema:{...target,shot_ids:z.array(recordId).max(20).refine(ids=>new Set(ids).size===ids.length)},
  handler:async(args,ctx)=>{
    const db=await openOwnedWorld(ctx,args.project_id),old=await subject(db,args,hosts);
    const shots=checkedCollection(old.properties,STORYBOARD_KEY,readStoryboard),byId=new Map(shots.map(s=>[s.id,s]));
    if(shots.length!==args.shot_ids.length||args.shot_ids.some(id=>!byId.has(id)))fail("Supply the exact current set of shot IDs.");
    return save(db,args,writeStoryboard(old.properties,args.shot_ids.map(id=>byId.get(id)!)));
  }
});
export const removeShot=defineAppTool({
  name:"delete_storyboard_shot",title:"Delete one storyboard shot",description:"Destructive. Owner administrator only. Remove one approved shot after reading the current storyboard. Retain gallery images and reject removal while another saved composition uses its continuity reference.",
  enabled,annotations:EDIT,inputSchema:{...target,shot_id:recordId,approval:z.literal("delete_one_storyboard_shot")},
  handler:async(args,ctx)=>{
    const db=await openOwnedWorld(ctx,args.project_id),old=await subject(db,args,hosts);
    if(args.approval!=="delete_one_storyboard_shot")fail("Explicit storyboard deletion approval is required.");
    const shots=checkedCollection(old.properties,STORYBOARD_KEY,readStoryboard);
    if(!shots.some(s=>s.id===args.shot_id))fail("Storyboard shot not found.");
    const raw=loreFact(old.properties,SCENE_KEY);
    if(raw){
      let plan:ScenePlan;
      try{plan=sceneSchema.parse(JSON.parse(raw));}catch{fail("Review the saved scene before deleting a continuity source.");}
      if(plan.continuity?.shotId===args.shot_id)fail("The active scene references this shot. Clear its continuity link first.");
    }
    if(shots.some(s=>s.id!==args.shot_id&&s.plan.continuity?.shotId===args.shot_id))fail("Another saved shot references this shot. Clear its continuity link first.");
    return save(db,args,writeStoryboard(old.properties,shots.filter(s=>s.id!==args.shot_id)));
  }
});
export const generateSceneDraft=defineAppTool({
  name:"generate_scene_draft",title:"Render a saved scene composition",description:"Paid. Owner administrator only. Render exactly one explicitly approved saved scene using its current version and existing Scene Studio pipeline. Returns a draft image only; no auto-save or retry. If the result exceeds the MCP preview limit, do not resubmit automatically.",
  enabled:({appContext})=>appContext.canWriteLore&&process.env.CALIBRE_MCP_PAID_GENERATION==="true",annotations:{readOnlyHint:false,destructiveHint:false,idempotentHint:false,openWorldHint:true},
  inputSchema:{...target,approval:z.literal("one_generation")},
  handler:async(args,ctx)=>{
    const db=await openOwnedWorld(ctx,args.project_id);
    requirePaidApproval(args.approval);
    const old=await subject(db,args,hosts);
    const raw=loreFact(old.properties,SCENE_KEY);
    if(!raw)fail("Save the scene plan before generating.");
    let plan:ScenePlan;
    try{plan=sceneSchema.parse(JSON.parse(raw));}catch{fail("Saved scene is invalid. Review it before generating.");}
    await validateScene(db,args.project_id,args.entry_id,plan,old.properties);
    const userId=ctx.getUserId();if(!userId)fail("Sign in first.");
    const {data:canEdit,error}=await db.rpc("can_edit_project",{_project:args.project_id});
    if(error||!canEdit)fail("World editing permission required.");
    const {generateScene}=await import("@/lib/ek/ai/scene-request.server");
    return imageDraft(await generateScene(generationRequest("generate-artwork",ctx.getToken()??"",{project_id:args.project_id,entry_id:args.entry_id,sceneStudio:true},ctx.signal),db,userId,args.project_id,args.entry_id,args.expected_updated_at));
  }
});
export const wardrobeSceneTools=[setWardrobe,saveWardrobeAsset,applyWardrobeAsset,setScene,setShot,reorderShots,removeShot,generateSceneDraft];
