import {z} from "zod";
import {defineAppTool,openOwnedWorld} from "../access";
import {fail,reply,worldIdArg,type Db} from "../common";
import {recordId,expectedVersion,year,EDIT,checkVersion} from "../world-write";
import {loreFact,setSpeciesLink} from "@/lib/ek/visual-lore";
import {selectedSpeciesId} from "@/lib/ek/visual-lore";
import {readRaces,setRace} from "@/lib/ek/species-races";
import {PERSONALITY_FIELDS,writePersonality,PERSONALITY_HISTORY_KEY,personalitySnapshotSchema,personalityHistory,writePersonalityHistory} from "@/lib/ek/character-personality";
import {MEMORY_KEY,memorySchema,readMemories,writeMemories} from "@/lib/ek/character-memories";
import {KNOWLEDGE_KEY,knowledgeSchema,readKnowledge,writeKnowledge} from "@/lib/ek/character-knowledge";
import {ATTITUDE_KEY,attitudeSchema,readAttitudes,writeAttitudes} from "@/lib/ek/character-attitudes";
import {EVOLUTION_KEY,EVOLUTION_FIELDS,lifeStages,saveLifeStage,removeLifeStage,type LifeStage} from "@/lib/ek/character-evolution";
import {isVisualDNAKey,readVisualDNALocks,setVisualDNALock} from "@/lib/ek/visual-dna";
import {BLOODLINE_KEY,BLOODLINE_TEMPLATE_KEY,BLOODLINE_TRAITS,bloodlineRules,writeBloodlineRules,speciesBloodlineTemplates,writeSpeciesBloodlineTemplates,cleanBloodlineRule} from "@/lib/ek/bloodline";
import {voiceProfileSchema,writeVoiceProfile,parsePronunciationRules} from "@/lib/ek/character-voice";
import type {Property} from "@/lib/ek/api";

const enabled=({appContext}:{appContext:{canWriteLore:boolean}})=>appContext.canWriteLore;
const target={project_id:worldIdArg,entry_id:recordId,expected_updated_at:expectedVersion};
type Target={project_id:string;entry_id:string;expected_updated_at:string};
const characters=["character","ruler"] as const;
async function openSubject(db:Db,args:Target,types:readonly string[]=characters){
  const {data,error}=await db.from("lore_entries").select("id,name,type,properties,updated_at").eq("project_id",args.project_id).eq("id",args.entry_id).maybeSingle();
  if(error||!data)fail("Lore entry not found in your world.");
  checkVersion(data.updated_at,args.expected_updated_at);
  if(!types.includes(data.type))fail("This tool is not available for the selected lore type.");
  const raw=data.properties;
  if(!Array.isArray(raw)||!raw.every(p=>p!==null&&typeof p==="object"&&!Array.isArray(p)&&typeof p.key==="string"&&typeof p.value==="string"))fail("Unsupported property format. Review the entry in Forge & Ink.");
  return {...data,properties:raw as unknown as Property[]};
}
async function saveSubject(db:Db,args:Target,properties:Property[]){
  const {data,error}=await db.from("lore_entries").update({properties}).eq("project_id",args.project_id).eq("id",args.entry_id).eq("updated_at",args.expected_updated_at).select("id,name,type,updated_at").maybeSingle();
  if(error||!data)fail("Entry changed or could not be saved. Read the current record before retrying.");
  return reply({entry:data});
}
async function reference(db:Db,projectId:string,id:string,types:readonly string[]){
  const {data,error}=await db.from("lore_entries").select("id,name,type,is_secret,properties").eq("project_id",projectId).eq("id",id).maybeSingle();
  if(error||!data||data.is_secret||!types.includes(data.type))fail("Referenced lore must be visible, of the correct type, and belong to this world.");
  return data;
}
/** Readers intentionally skip malformed/duplicate legacy records. Never silently
 * rewrite a collection if that would discard an unrecognised saved record. */
export function checkedCollection<T>(properties:Property[],key:string,read:(p:unknown)=>T[]):T[]{
  const matches=properties.filter(p=>p.key.trim().toLowerCase()===key.toLowerCase());
  if(matches.length>1)fail("Duplicate stored specialist properties require review in Forge & Ink.");
  const records=read(properties);
  const raw=matches[0]?.value;
  if(raw?.trim()){
    let parsed:unknown;
    try{parsed=JSON.parse(raw);}catch{fail("Malformed stored specialist collection requires review in Forge & Ink.");}
    if(!Array.isArray(parsed)||parsed.length!==records.length)fail("Stored specialist collection contains unsupported or duplicate records. No changes were made.");
  }
  return records;
}
function upsert<T extends {id:string}>(items:T[],record:T){return [...items.filter(x=>x.id!==record.id),record];}
function confirmExposure(before:boolean|undefined,after:boolean,approval:unknown){
  if(before===true&&!after&&approval!=="include_in_spark")fail("Explicit approval is required to include previously excluded personal information in Spark.");
}
const personalityField=z.string().refine(key=>PERSONALITY_FIELDS.some(f=>f.key===key),"Choose an existing personality field key.");
export const setPersonality=defineAppTool({
  name:"set_character_personality",title:"Edit character personality",description:"Owner administrator only. Edit an individual character's motivations, temperament, values, fears, mannerisms or other existing personality fields. Read the owned lore properties first. Empty value clears only that field.",
  enabled,annotations:EDIT,inputSchema:{...target,field:personalityField,value:z.string().max(1200)},
  handler:async(args,ctx)=>{
    const db=await openOwnedWorld(ctx,args.project_id),old=await openSubject(db,args);
    return saveSubject(db,args,writePersonality(old.properties,args.field,args.value,old.type));
  }
});
export const setPersonalityHistory=defineAppTool({
  name:"save_character_personality_snapshot",title:"Record historical personality",description:"Owner administrator only. Create or edit one dated personality snapshot using a stable UUID. Distinct from current personality; one snapshot per trait per world year.",
  enabled,annotations:EDIT,inputSchema:{...target,snapshot:personalitySnapshotSchema},
  handler:async(args,ctx)=>{
    const db=await openOwnedWorld(ctx,args.project_id),old=await openSubject(db,args);
    const items=checkedCollection(old.properties,PERSONALITY_HISTORY_KEY,personalityHistory);
    return saveSubject(db,args,writePersonalityHistory(old.properties,upsert(items,args.snapshot)));
  }
});
export const setMemory=defineAppTool({
  name:"save_character_memory",title:"Create or edit a personal memory",description:"Owner administrator only. Add or edit one memory, optionally linked to an existing public event in this world. Personal accounts are not objective canon; private memories remain excluded from Spark unless explicitly authorised.",
  enabled,annotations:EDIT,inputSchema:{...target,memory:memorySchema,confirm_include:z.literal("include_in_spark").optional()},
  handler:async(args,ctx)=>{
    const db=await openOwnedWorld(ctx,args.project_id),old=await openSubject(db,args);
    const items=checkedCollection(old.properties,MEMORY_KEY,readMemories);
    confirmExposure(items.find(m=>m.id===args.memory.id)?.private,args.memory.private,args.confirm_include);
    if(args.memory.eventId)await reference(db,args.project_id,args.memory.eventId,["event"]);
    return saveSubject(db,args,writeMemories(old.properties,upsert(items,args.memory)));
  }
});
export const setKnowledge=defineAppTool({
  name:"save_character_knowledge",title:"Create or edit personal knowledge",description:"Owner administrator only. Record what a character knows, believes, suspects, misunderstands or has heard, including a fictional learned year and source. Does not turn beliefs into objective lore.",
  enabled,annotations:EDIT,inputSchema:{...target,knowledge:knowledgeSchema},
  handler:async(args,ctx)=>{
    const db=await openOwnedWorld(ctx,args.project_id),old=await openSubject(db,args);
    const items=checkedCollection(old.properties,KNOWLEDGE_KEY,readKnowledge);
    return saveSubject(db,args,writeKnowledge(old.properties,upsert(items,args.knowledge)));
  }
});
export const setAttitude=defineAppTool({
  name:"save_character_attitude",title:"Edit a character's personal attitude",description:"Owner administrator only. Record trust, affection, respect, fear, resentment and loyalty (0–100) toward another character, with a reason and optional world year. This is a subjective opinion, not a reciprocal relationship or canon fact.",
  enabled,annotations:EDIT,inputSchema:{...target,attitude:attitudeSchema,confirm_include:z.literal("include_in_spark").optional()},
  handler:async(args,ctx)=>{
    const db=await openOwnedWorld(ctx,args.project_id),old=await openSubject(db,args);
    const items=checkedCollection(old.properties,ATTITUDE_KEY,readAttitudes);
    confirmExposure(items.find(a=>a.id===args.attitude.id)?.excludeFromSpark,args.attitude.excludeFromSpark,args.confirm_include);
    if(args.attitude.targetId===args.entry_id)fail("Choose a different character.");
    await reference(db,args.project_id,args.attitude.targetId,characters);
    return saveSubject(db,args,writeAttitudes(old.properties,upsert(items,args.attitude)));
  }
});
const changesShape=Object.fromEntries(EVOLUTION_FIELDS.map(key=>[key,z.string().trim().max(300).optional()])) as Record<typeof EVOLUTION_FIELDS[number],z.ZodOptional<z.ZodString>>;
const stageSchema=z.object({id:recordId,name:z.string().trim().min(1).max(80),age:z.number().finite().min(0).max(1000000),year:year.optional(),eventId:recordId.optional(),notes:z.string().max(1200),changes:z.object(changesShape).strict()}).strict();
export const setLifeStage=defineAppTool({
  name:"save_character_life_stage",title:"Edit historical appearance and life stage",description:"Owner administrator only. Record one named life stage, age, optional fictional year, linked event, notes and explicit appearance changes. Current appearance, unrelated DNA locks and gallery images remain intact.",
  enabled,annotations:EDIT,inputSchema:{...target,stage:stageSchema},
  handler:async(args,ctx)=>{
    const db=await openOwnedWorld(ctx,args.project_id),old=await openSubject(db,args);
    checkedCollection(old.properties,EVOLUTION_KEY,lifeStages);
    if(args.stage.eventId)await reference(db,args.project_id,args.stage.eventId,["event"]);
    return saveSubject(db,args,saveLifeStage(old.properties,args.stage as LifeStage));
  }
});
export const setDNA=defineAppTool({
  name:"set_character_visual_dna_lock",title:"Edit a visual DNA lock",description:"Owner administrator only. Save one exact approved appearance snapshot used for consistent artwork, or unlock it with null and explicit approval. Does not alter the authored lore value. Use a visual DNA key from the existing dossier; do not infer a likeness.",
  enabled,annotations:EDIT,inputSchema:{...target,field:z.string().refine(isVisualDNAKey,"Choose a valid visual DNA trait."),snapshot:z.string().trim().min(1).max(4000).nullable(),approval:z.literal("change_visual_dna_lock")},
  handler:async(args,ctx)=>{
    const db=await openOwnedWorld(ctx,args.project_id),old=await openSubject(db,args);
    checkedCollection(old.properties,"_visual_dna_locks",readVisualDNALocks);
    if(args.approval!=="change_visual_dna_lock")fail("Explicit visual DNA lock approval is required.");
    return saveSubject(db,args,setVisualDNALock(old.properties,args.field,args.snapshot));
  }
});
const ruleFields={key:z.enum(BLOODLINE_TRAITS),variant:z.string().trim().min(1).max(160),baseline:z.string().trim().min(1).max(160),mode:z.enum(["dominant","recessive","codominant"]),mutationRate:z.number().finite().min(0).max(100)};
export const setBloodline=defineAppTool({
  name:"save_fictional_bloodline_rule",title:"Edit fictional inheritance rule",description:"Owner administrator only. Set one fictional character genotype or species inheritance template using the Bloodline Designer's two-allele rules. Does not infer ancestry or overwrite phenotype lore or other rules. A character genotype is required; omit it for a species template.",
  enabled,annotations:EDIT,inputSchema:{...target,rule:z.object({...ruleFields,genotype:z.enum(["AA","Aa","aa"]).optional()}).strict()},
  handler:async(args,ctx)=>{
    const db=await openOwnedWorld(ctx,args.project_id),old=await openSubject(db,args,[...characters,"species"]);
    if(old.type==="species"){
      if(args.rule.genotype!==undefined)fail("A species inheritance template has no individual genotype.");
      const r=cleanBloodlineRule({...args.rule,genotype:"aa"});
      if(!r)fail("Enter a valid distinct fictional inheritance rule.");
      const {genotype,...template}=r;
      const items=checkedCollection(old.properties,BLOODLINE_TEMPLATE_KEY,speciesBloodlineTemplates);
      return saveSubject(db,args,writeSpeciesBloodlineTemplates(old.properties,[...items.filter(x=>x.key!==template.key),template]));
    }
    const r=cleanBloodlineRule(args.rule);
    if(!r)fail("A character requires a valid genotype and two distinct allele expressions.");
    const items=checkedCollection(old.properties,BLOODLINE_KEY,bloodlineRules);
    return saveSubject(db,args,writeBloodlineRules(old.properties,[...items.filter(x=>x.key!==r.key),r]));
  }
});
export const setSpecies=defineAppTool({
  name:"set_character_species_link",title:"Link character to species and optional race",description:"Owner administrator only. Link to an existing species in the same world and optionally choose one of its saved groups. Use existing species-link rules; changing species resets incompatible race and trait exclusions. No automatic inheritance or phenotype generation.",
  enabled,annotations:EDIT,inputSchema:{...target,species_id:recordId.nullable(),race_id:recordId.nullable().optional(),approval:z.literal("change_species_link")},
  handler:async(args,ctx)=>{
    const db=await openOwnedWorld(ctx,args.project_id),old=await openSubject(db,args);
    if(args.approval!=="change_species_link")fail("Explicit species link approval required.");
    const previous=selectedSpeciesId(old.properties);
    if(!args.species_id){
      if(args.race_id)fail("Select a species before a race.");
      return saveSubject(db,args,setRace(setSpeciesLink(old.properties,null),undefined));
    }
    const species=await reference(db,args.project_id,args.species_id,["species"]);
    let next=setSpeciesLink(old.properties,{id:species.id,name:species.name});
    if(args.race_id){
      const race=readRaces(species.properties).find(r=>r.id===args.race_id);
      if(!race)fail("Race or group must belong to the selected species.");
      next=setRace(next,race);
    }else if(args.race_id===null||previous!==args.species_id)next=setRace(next,undefined);
    return saveSubject(db,args,next);
  }
});
export const setVoice=defineAppTool({
  name:"set_character_voice_profile",title:"Edit persistent character voice",description:"Owner administrator only. Save a model and supported voice, accent, description and pronunciation rules. Checks the existing speech catalogue for supported voice IDs. Does not generate audio, spend coins or start a provider job.",
  enabled,annotations:EDIT,inputSchema:{...target,profile:voiceProfileSchema},
  handler:async(args,ctx)=>{
    const db=await openOwnedWorld(ctx,args.project_id),old=await openSubject(db,args);
    parsePronunciationRules(args.profile.pronunciationRules??"");
    const {validateCatalogVoice}=await import("@/lib/ek/ai/speech-catalog.server");
    if(!await validateCatalogVoice(args.profile))fail("Voice is not available for this model.");
    return saveSubject(db,args,writeVoiceProfile(old.properties,args.profile));
  }
});
export const removePersonalRecord=defineAppTool({
  name:"delete_character_personal_record",title:"Delete one character specialist record",description:"Destructive. Owner administrator only. Remove exactly one approved memory, belief, attitude, historical personality snapshot or life stage by UUID. Leaves all other personal records, lore and gallery artwork intact. Read the current entry and obtain user approval first.",
  enabled,annotations:EDIT,inputSchema:{...target,collection:z.enum(["memory","knowledge","attitude","personality_history","life_stage"]),record_id:recordId,approval:z.literal("delete_one_character_record")},
  handler:async(args,ctx)=>{
    const db=await openOwnedWorld(ctx,args.project_id),old=await openSubject(db,args);
    if(args.approval!=="delete_one_character_record")fail("Explicit deletion approval required.");
    const p=old.properties,id=args.record_id;
    const remove=<T extends {id:string}>(items:T[])=>{if(!items.some(r=>r.id===id))fail("Personal record not found.");return items.filter(r=>r.id!==id);};
    switch(args.collection){
      case "memory":return saveSubject(db,args,writeMemories(p,remove(checkedCollection(p,MEMORY_KEY,readMemories))));
      case "knowledge":return saveSubject(db,args,writeKnowledge(p,remove(checkedCollection(p,KNOWLEDGE_KEY,readKnowledge))));
      case "attitude":return saveSubject(db,args,writeAttitudes(p,remove(checkedCollection(p,ATTITUDE_KEY,readAttitudes))));
      case "personality_history":return saveSubject(db,args,writePersonalityHistory(p,remove(checkedCollection(p,PERSONALITY_HISTORY_KEY,personalityHistory))));
      case "life_stage":remove(checkedCollection(p,EVOLUTION_KEY,lifeStages));return saveSubject(db,args,removeLifeStage(p,id));
    }
  }
});
export const characterWorkspaceTools=[setPersonality,setPersonalityHistory,setMemory,setKnowledge,setAttitude,setLifeStage,setDNA,setBloodline,setSpecies,setVoice,removePersonalRecord];
