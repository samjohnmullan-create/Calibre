import {z} from "zod";
import {defineAppTool,openOwnedWorld} from "../access";
import {fail,reply,READ,worldIdArg,type Db} from "../common";
import {recordId,expectedVersion,checkVersion,nonempty,EDIT} from "../world-write";
import {checkedCollection} from "./character-workspace";
import {loreFact,setLoreFact} from "@/lib/ek/visual-lore";
import {SPECIES_BODY_PLAN,SPECIES_QUESTIONNAIRE,SPECIES_QUESTION_KEYS,readSpeciesRules,setSpeciesRule,type TraitRule} from "@/lib/ek/species-questionnaire";
import {readRaces,saveRace,speciesGroupAccess,groupTraitKeys,hiddenTraits,setHiddenTraits,setRaceLabel,setSpeciesTraitScope,type RaceProfile} from "@/lib/ek/species-races";
import {MARKINGS_KEY,MARKING_TYPES,MARKING_REGIONS,MARKING_SIDES,MARKING_VIEWS,readMarkings,upsertMarking,deleteMarking,toggleMarkingLock,markingAgeRangeValid,type AnatomicalMarking} from "@/lib/ek/anatomical-markings";
import {anatomyDiagramScope,readAnatomyCallouts,setAnatomyCallouts,MAX_ANATOMY_CALLOUTS,MAX_ANATOMY_LABEL} from "@/lib/ek/species-scientific-plate";
import {isWorldArtworkPath} from "@/lib/ek/artwork-reference";
import type {Property} from "@/lib/ek/api";
import type {Json} from "@/integrations/supabase/types";

const enabled=({appContext}:{appContext:{canWriteLore:boolean}})=>appContext.canWriteLore;
const target={project_id:worldIdArg,entry_id:recordId,expected_updated_at:expectedVersion};
type Target={project_id:string;entry_id:string;expected_updated_at:string};
const GROUP_KEY="_species_races",RULE_KEY="_species_trait_rules",SCOPE_KEY="_species_group_trait_scopes",HIDDEN_KEY="_species_hidden_traits";
const characters=["character","ruler"] as const;
const kindSchema=z.enum(["race","subspecies","lineage"]);
const traitScope=z.enum(["species","any","race","subspecies"]);
const norm=(s:string)=>s.trim().toLowerCase();
const questions=[SPECIES_BODY_PLAN,...SPECIES_QUESTIONNAIRE.flatMap(s=>s.questions)];
const traitKey=z.string().refine(k=>questions.some(q=>q.key===k),"Use an exact Species Creator question key.");
function listProps(value:Json):Property[]{
  if(!Array.isArray(value)||!value.every(p=>p!==null&&typeof p==="object"&&!Array.isArray(p)&&typeof p.key==="string"&&typeof p.value==="string"))fail("Unsupported property format. Review the entry in Forge & Ink.");
  return value as unknown as Property[];
}
async function subject(db:Db,args:Target,types:readonly string[]){
  const {data,error}=await db.from("lore_entries").select("id,name,type,properties,updated_at").eq("project_id",args.project_id).eq("id",args.entry_id).maybeSingle();
  if(error||!data)fail("Entry unavailable in this world.");
  checkVersion(data.updated_at,args.expected_updated_at);
  if(!types.includes(data.type))fail("This specialist editor does not support the selected lore type.");
  return {...data,properties:listProps(data.properties)};
}
async function save(db:Db,args:Target,properties:Property[]){
  const {data,error}=await db.from("lore_entries").update({properties}).eq("project_id",args.project_id).eq("id",args.entry_id).eq("updated_at",args.expected_updated_at).select("id,name,type,updated_at").maybeSingle();
  if(error||!data)fail("Entry changed or could not be saved. Read it again.");
  return reply({entry:data});
}
function canonical(value:unknown):string{
  if(value===null||typeof value!=="object")return JSON.stringify(value);
  if(Array.isArray(value))return "["+value.map(canonical).join(",")+"]";
  return "{"+Object.entries(value).sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>JSON.stringify(k)+":"+canonical(v)).join(",")+"}";
}
/** Preserve even legacy data: if an existing editor reader would normalize away
 * unknown fields or invalid records, decline the write rather than erase them. */
function assertLossless(p:Property[],key:string,normalized:unknown){
  const values=p.filter(x=>norm(x.key)===norm(key));
  if(values.length>1||values.length===1&&values[0].key!==key)fail("Ambiguous specialist data; review it in Forge & Ink.");
  if(!values[0]?.value.trim())return;
  let raw:unknown;
  try{raw=JSON.parse(values[0].value);}catch{fail("Malformed specialist data; no changes were made.");}
  if(canonical(raw)!==canonical(normalized))fail("Stored specialist data needs review before editing; no changes were made.");
}
function groups(p:Property[]){
  const items=checkedCollection(p,GROUP_KEY,readRaces);
  assertLossless(p,GROUP_KEY,items);
  if(new Set(items.map(r=>r.id)).size!==items.length)fail("Duplicate species group IDs require review.");
  return items;
}
function rules(p:Property[]){const items=readSpeciesRules(p);assertLossless(p,RULE_KEY,items);return items;}
function currentScopes(p:Property[]){
  const keys=p.filter(v=>norm(v.key)===norm(SCOPE_KEY));
  if(keys.length>1||keys.length===1&&keys[0].key!==SCOPE_KEY)fail("Ambiguous species trait scopes require review.");
  if(!keys[0]?.value.trim())return;
  let raw:unknown;
  try{raw=JSON.parse(keys[0].value);}catch{fail("Malformed species trait scopes.");}
  if(!raw||typeof raw!=="object"||Array.isArray(raw)||Object.values(raw).some(v=>!traitScope.safeParse(v).success))fail("Unsupported species trait scopes.");
}
const word=z.string().trim().min(1).max(300);
const ruleSchema=z.discriminatedUnion("mode",[
  z.object({mode:z.literal("choice"),options:z.array(word).min(1).max(60),defaultValue:word.optional()}).strict(),
  z.object({mode:z.literal("range"),min:z.number().finite(),max:z.number().finite(),typical:z.number().finite().optional(),unit:z.string().trim().max(40)}).strict(),
  z.object({mode:z.literal("conditional"),conditions:z.array(z.object({field:z.enum(["Sex","Life stage"]),equals:word,value:z.string().trim().min(1).max(1000)}).strict()).min(1).max(40)}).strict(),
]).superRefine((r,ctx)=>{
  const issue=(message:string)=>ctx.addIssue({code:"custom",message});
  if(r.mode==="choice"&&(new Set(r.options.map(norm)).size!==r.options.length||r.defaultValue!==undefined&&!r.options.includes(r.defaultValue)))issue("Use distinct options and a default from those options.");
  if(r.mode==="range"&&(r.min>r.max||r.typical!==undefined&&(r.typical<r.min||r.typical>r.max)))issue("Use an ordered range with the typical value inside it.");
  if(r.mode==="conditional"&&new Set(r.conditions.map(c=>c.field+":"+norm(c.equals))).size!==r.conditions.length)issue("Use distinct conditions.");
});
export const listSpeciesQuestions=defineAppTool({
  name:"list_species_trait_questions",title:"Discover structured species trait fields",description:"Owner administrator only. List existing Species Creator question keys, options, rule eligibility and current group access. For each question returns the saved value, variation rule and trait scope; no generated or inferred biology.",
  enabled,annotations:READ,inputSchema:{...target,group_id:recordId.optional(),offset:z.number().int().min(0).max(1000).default(0),limit:z.number().int().min(1).max(50).default(30)},
  handler:async(args,ctx)=>{
    const db=await openOwnedWorld(ctx,args.project_id),old=await subject(db,args,["species"]);
    const p=old.properties,group=args.group_id?groups(p).find(g=>g.id===args.group_id):undefined;
    if(args.group_id&&!group)fail("Species group not found.");
    const active=group?.properties??p,access=speciesGroupAccess(p),rr=readSpeciesRules(active),hidden=hiddenTraits(active);
    const items=questions.slice(args.offset,args.offset+args.limit).map(q=>({key:q.key,hint:q.hint,options:q.options??[],multi:!!q.multi,rule_allowed:!!q.rule&&SPECIES_QUESTION_KEYS.includes(q.key),units:q.units?[...q.units]:[],value:loreFact(active,q.key),notes:loreFact(active,q.key+" notes"),rule:rr[q.key]??null,scope:access.scope(q.key),group_allowed:group?access.allows(q.key,group.kind):null,group_can_add:group?access.canAddDifference(q.key,group.kind):null,hidden:hidden.some(k=>norm(k)===norm(q.key))}));
    return reply({entry_id:old.id,updated_at:old.updated_at,group_id:group?.id??null,questions:items,next_offset:questions.length>args.offset+args.limit?args.offset+args.limit:null});
  }
});
export const saveSpeciesGroup=defineAppTool({
  name:"save_species_group",title:"Create or edit a race, subspecies or lineage",description:"Owner administrator only. Create a new group with a stable UUID, or edit its name, description or group type. Retains all existing trait differences, inheritance rules and linked references. Changing group type can change which existing differences are active.",
  enabled,annotations:EDIT,inputSchema:{...target,group_id:recordId,name:z.string().trim().min(1).max(120),description:z.string().max(4000),kind:kindSchema,approval:z.literal("save_species_group")},
  handler:async(args,ctx)=>{
    const db=await openOwnedWorld(ctx,args.project_id),old=await subject(db,args,["species"]);
    if(args.approval!=="save_species_group")fail("Explicit species group approval required.");
    const items=groups(old.properties),existing=items.find(g=>g.id===args.group_id);
    if(items.some(g=>g.id!==args.group_id&&norm(g.name)===norm(args.name)))fail("A species group already uses that name.");
    const group:RaceProfile={id:args.group_id,name:args.name,description:args.description,kind:args.kind,properties:existing?.properties??[]};
    return save(db,args,saveRace(old.properties,group));
  }
});
export const setGroupLabel=defineAppTool({
  name:"set_species_group_label",title:"Change the species group label",description:"Owner administrator only. Change the label used by Character Creator for races, subspecies or lineages. Does not alter or rename existing groups.",
  enabled,annotations:EDIT,inputSchema:{...target,label:z.string().trim().min(1).max(40)},
  handler:async(args,ctx)=>{
    const db=await openOwnedWorld(ctx,args.project_id),old=await subject(db,args,["species"]);
    return save(db,args,setRaceLabel(old.properties,args.label));
  }
});
export const setSpeciesTrait=defineAppTool({
  name:"set_species_trait",title:"Edit a structured species or group trait",description:"Owner administrator only. Change one Species Creator field, notes, variation rule or allowed group scope. Optional group_id selects a saved group. Group differences must be allowed by the species baseline and, for new differences, already defined on the species. Null rule restores fixed-value inheritance. Empty value clears the selected field. Does not overwrite other traits or individual character exceptions.",
  enabled,annotations:EDIT,inputSchema:{...target,group_id:recordId.optional(),field:traitKey,value:z.string().max(4000).optional(),notes:z.string().max(4000).optional(),rule:ruleSchema.nullable().optional(),scope:traitScope.nullable().optional()},
  handler:async(args,ctx)=>{
    const db=await openOwnedWorld(ctx,args.project_id),old=await subject(db,args,["species"]);
    nonempty({value:args.value,notes:args.notes,rule:args.rule,scope:args.scope});
    const p=old.properties,q=questions.find(q=>q.key===args.field);
    if(!q)fail("Choose an existing species question.");
    if(args.rule!==undefined&&(!q.rule||!SPECIES_QUESTION_KEYS.includes(q.key)))fail("This species question does not support variation rules.");
    let base=p,group:RaceProfile|undefined;
    if(args.group_id){
      group=groups(p).find(g=>g.id===args.group_id);
      if(!group)fail("Species group not found.");
      if(args.scope!==undefined)fail("Trait scope belongs to the species baseline, not an individual group.");
      const access=speciesGroupAccess(p),existing=groupTraitKeys(group).some(k=>norm(k)===norm(args.field)||norm(k)===norm(args.field+" notes"));
      if(!access.allows(args.field,group.kind))fail("This difference is restricted by the species trait scope.");
      if(!existing&&!access.canAddDifference(args.field,group.kind))fail("Define this trait or variation rule on the species before adding a group difference.");
      base=group.properties;
    }
    if(args.rule!==undefined)rules(base);
    if(args.scope!==undefined)currentScopes(base);
    let next=base;
    if(args.value!==undefined)next=setLoreFact(next,q.key,args.value);
    if(args.notes!==undefined)next=setLoreFact(next,q.key+" notes",args.notes);
    if(args.rule!==undefined)next=setSpeciesRule(next,q.key,args.rule as TraitRule|null);
    if(args.scope!==undefined)next=setSpeciesTraitScope(next,q.key,args.scope);
    return save(db,args,group?saveRace(p,{...group,properties:next}):next);
  }
});
export const setSpeciesVisibility=defineAppTool({
  name:"set_species_trait_visibility",title:"Hide or restore an inherited character question",description:"Owner administrator only. Change the visibility of a single inherited question on the species or an eligible group. Existing individual character values are retained. No deletion of authored lore.",
  enabled,annotations:EDIT,inputSchema:{...target,group_id:recordId.optional(),field:z.string().refine(k=>questions.some(q=>q.key===k)||["Hair style","Chest / bust","Body fat distribution","Markings","Marking placement"].includes(k)),hidden:z.boolean()},
  handler:async(args,ctx)=>{
    const db=await openOwnedWorld(ctx,args.project_id),old=await subject(db,args,["species"]);
    const p=old.properties,group=args.group_id?groups(p).find(g=>g.id===args.group_id):undefined;
    if(args.group_id&&!group)fail("Species group not found.");
    if(group&&args.hidden&&!speciesGroupAccess(p).allows(args.field,group.kind))fail("This question is restricted by the species trait scope.");
    const base=group?.properties??p,items=hiddenTraits(base);
    assertLossless(base,HIDDEN_KEY,items);
    const next=setHiddenTraits(base,[...items.filter(k=>norm(k)!==norm(args.field)),...(args.hidden?[args.field]:[])]);
    return save(db,args,group?saveRace(p,{...group,properties:next}):next);
  }
});
async function galleryPath(db:Db,args:Target,id:string){
  const {data,error}=await db.from("lore_gallery_images").select("id,storage_path").eq("project_id",args.project_id).eq("lore_entry_id",args.entry_id).eq("id",id).maybeSingle();
  if(error||!data||!isWorldArtworkPath(args.project_id,data.storage_path))fail("Reference must be an existing image in this entry's gallery.");
  return data.storage_path;
}
const age=z.number().finite().min(0).max(1000000);
const text=z.string().max(400);
const placement=z.object({image_id:recordId,view:z.enum(MARKING_VIEWS),x:z.number().finite().min(0).max(1),y:z.number().finite().min(0).max(1)}).strict();
export const saveMarking=defineAppTool({
  name:"save_character_anatomical_marking",title:"Create or edit a character anatomical marking",description:"Owner administrator only. Record one stable scar, birthmark, tattoo, injury, prosthetic or other marking with body region, side, appearance and optional age interval. Existing locked markings cannot be edited. Optional gallery image references resolve only within this character. Omit image or placement fields to retain them, or explicitly supply null to clear them.",
  enabled,annotations:EDIT,inputSchema:{...target,marking_id:recordId,type:z.enum(MARKING_TYPES),region:z.enum(MARKING_REGIONS),side:z.enum(MARKING_SIDES),location:text,shape:text,dimensions:text,orientation:text,colour:text,texture:text,notes:z.string().max(1200),from_age:age.nullable().optional(),until_age:age.nullable().optional(),reference_image_id:recordId.nullable().optional(),placement:placement.nullable().optional()},
  handler:async(args,ctx)=>{
    const db=await openOwnedWorld(ctx,args.project_id),old=await subject(db,args,characters);
    const p=old.properties,items=checkedCollection(p,MARKINGS_KEY,readMarkings);
    assertLossless(p,MARKINGS_KEY,items);
    const existing=items.find(m=>m.id===args.marking_id);
    if(existing?.locked)fail("Unlock this marking before editing.");
    const mark:AnatomicalMarking={id:args.marking_id,type:args.type,region:args.region,side:args.side,location:args.location,shape:args.shape,dimensions:args.dimensions,orientation:args.orientation,colour:args.colour,texture:args.texture,notes:args.notes,locked:false,referencePath:existing?.referencePath??""};
    const from=args.from_age===undefined?existing?.fromAge:args.from_age??undefined;
    const until=args.until_age===undefined?existing?.untilAge:args.until_age??undefined;
    if(from!==undefined)mark.fromAge=from;if(until!==undefined)mark.untilAge=until;
    if(!markingAgeRangeValid(mark))fail("End age must be later than start age.");
    if(args.reference_image_id!==undefined)mark.referencePath=args.reference_image_id?await galleryPath(db,args,args.reference_image_id):"";
    if(args.placement===undefined){if(existing?.placement)mark.placement=existing.placement;}
    else if(args.placement){const {image_id,view,x,y}=args.placement;mark.placement={path:await galleryPath(db,args,image_id),view,x,y};}
    return save(db,args,upsertMarking(p,mark));
  }
});
export const changeMarking=defineAppTool({
  name:"change_character_marking_state",title:"Lock, unlock or remove one anatomical marking",description:"Owner administrator only. Explicitly approve the selected lock, unlock or removal operation for one existing marking. Locked markings cannot be removed until separately unlocked. Gallery artwork and other marking records are retained.",
  enabled,annotations:EDIT,inputSchema:{...target,marking_id:recordId,operation:z.enum(["lock","unlock","delete"]),approval:z.literal("change_one_marking_state")},
  handler:async(args,ctx)=>{
    const db=await openOwnedWorld(ctx,args.project_id),old=await subject(db,args,characters);
    if(args.approval!=="change_one_marking_state")fail("Explicit marking state approval required.");
    const p=old.properties,items=checkedCollection(p,MARKINGS_KEY,readMarkings);
    assertLossless(p,MARKINGS_KEY,items);
    const mark=items.find(m=>m.id===args.marking_id);
    if(!mark)fail("Marking not found.");
    if(args.operation==="delete")return save(db,args,deleteMarking(p,mark.id));
    if(mark.locked===(args.operation==="lock"))return reply({entry:{id:old.id,name:old.name,type:old.type,updated_at:old.updated_at},unchanged:true});
    return save(db,args,toggleMarkingLock(p,mark.id));
  }
});
export const saveCallouts=defineAppTool({
  name:"save_species_anatomy_callouts",title:"Edit numbered scientific diagram annotations",description:"Owner administrator only. Replace the reviewed annotation list for one existing species or fauna scientific diagram. Coordinates are normalized 0–1. The diagram image, other diagrams, species traits and groups are unchanged. Supply all annotations in intended order and explicit approval.",
  enabled,annotations:EDIT,inputSchema:{...target,image_id:recordId,callouts:z.array(z.object({x:z.number().finite().min(0).max(1),y:z.number().finite().min(0).max(1),label:z.string().trim().min(1).max(MAX_ANATOMY_LABEL)}).strict()).max(MAX_ANATOMY_CALLOUTS),approval:z.literal("replace_reviewed_diagram_callouts")},
  handler:async(args,ctx)=>{
    const db=await openOwnedWorld(ctx,args.project_id),old=await subject(db,args,["species","fauna"]);
    if(args.approval!=="replace_reviewed_diagram_callouts")fail("Explicit annotation approval required.");
    const path=await galleryPath(db,args,args.image_id),scope=anatomyDiagramScope(path);
    if(scope===undefined)fail("Choose a registered scientific anatomy diagram.");
    if(scope&&(old.type!=="species"||!groups(old.properties).some(g=>g.id===scope)))fail("This diagram's species group is unavailable.");
    assertLossless(old.properties,"_anatomy_callouts:"+path,readAnatomyCallouts(old.properties,path));
    return save(db,args,setAnatomyCallouts(old.properties,path,args.callouts));
  }
});
export const speciesAnatomyTools=[listSpeciesQuestions,saveSpeciesGroup,setGroupLabel,setSpeciesTrait,setSpeciesVisibility,saveMarking,changeMarking,saveCallouts];
