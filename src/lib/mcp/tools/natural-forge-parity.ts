import {createHash} from "node:crypto";
import {z} from "zod";
import {defineAppTool,openOwnedWorld} from "../access";
import {fail,reply,READ,worldIdArg,type Db} from "../common";
import {recordId,expectedVersion,checkVersion,EDIT} from "../world-write";
import {checkedCollection} from "./character-workspace";
import {loreFact,setLoreFact} from "@/lib/ek/visual-lore";
import {isCanonical} from "@/lib/ek/canon-status";
import {INGREDIENT_PROFILE_KEY,HARVEST_PARTS_KEY,PRODUCT_SNAPSHOT_KEY,ingredientProfileSchema,readIngredientProfile,writeIngredientProfile,readHarvestParts,writeHarvestParts,ingredientSelectionProfile,attributeKey,fictionalBlend,approveProductProfile,productSnapshotStatus} from "@/lib/ek/ingredient-profile";
import {PREPARATION_KEY,preparationSchema,ingredientSelectionSchema,ingredientCandidates,preparationSelections,readPreparation,selectionKey,type Preparation} from "@/lib/ek/natural-forge";
import {SPECIES_RESPONSE_KEY,readSpeciesResponses,writeSpeciesResponses,speciesCandidates,recordedIngredientValues,speciesResponsePreview} from "@/lib/ek/natural-forge-context";
import {PREPARATION_VARIANTS_KEY,readPreparationVariants,writePreparationVariants,newPreparationVariant} from "@/lib/ek/preparation-variants";
import {readLexicon,normalizeWord,lexemeSchema} from "@/lib/ek/language-forge";
import type {Property} from "@/lib/ek/api";
import type {Json} from "@/integrations/supabase/types";

const enabled=({appContext}:{appContext:{canWriteLore:boolean}})=>appContext.canWriteLore;
const target={project_id:worldIdArg,entry_id:recordId,expected_updated_at:expectedVersion};
type Target={project_id:string;entry_id:string;expected_updated_at:string};
const ingredientTypes=["flora","fauna","artefact"] as const;
function properties(value:Json):Property[]{
  if(!Array.isArray(value)||!value.every(p=>p!==null&&typeof p==="object"&&!Array.isArray(p)&&typeof p.key==="string"&&typeof p.value==="string"))fail("Unsupported property format. Review this entry in Forge & Ink.");
  return value as unknown as Property[];
}
async function getEntry(db:Db,projectId:string,id:string){
  const {data,error}=await db.from("lore_entries").select("id,project_id,type,name,properties,is_secret,updated_at,start_year,end_year").eq("project_id",projectId).eq("id",id).maybeSingle();
  if(error||!data)fail("Lore entry unavailable in this world.");
  return data;
}
type Entry=Awaited<ReturnType<typeof getEntry>>;
async function subject(db:Db,args:Target,types:readonly string[]){
  const row=await getEntry(db,args.project_id,args.entry_id);
  checkVersion(row.updated_at,args.expected_updated_at);
  if(!types.includes(row.type))fail("This specialist tool does not support that lore type.");
  return {...row,properties:properties(row.properties)};
}
async function save(db:Db,args:Target,p:Property[]){
  const {data,error}=await db.from("lore_entries").update({properties:p}).eq("project_id",args.project_id).eq("id",args.entry_id).eq("updated_at",args.expected_updated_at).select("id,name,type,updated_at").maybeSingle();
  if(error||!data)fail("Entry changed or could not be saved. Read it again.");
  return reply({entry:data});
}
function profile(p:unknown){
  const current=readIngredientProfile(p);
  if(loreFact(p,INGREDIENT_PROFILE_KEY)&&!current)fail("Stored ingredient profile is invalid. Review it before editing.");
  return current;
}
function parts(p:Property[]){return checkedCollection(p,HARVEST_PARTS_KEY,readHarvestParts);}
function preparation(p:unknown){
  const current=readPreparation(p);
  if(loreFact(p,PREPARATION_KEY)&&!current)fail("Stored preparation is invalid. Review it before editing.");
  return current;
}
async function loadGraph(db:Db,projectId:string,subjectId:string,prep:Preparation){
  const found:Entry[]=[],seen=new Set([subjectId]),pending=[...prep.ingredientIds];
  while(pending.length){
    const ids=[...new Set(pending.splice(0,40))].filter(id=>!seen.has(id));
    if(!ids.length)continue;
    if(seen.size+ids.length>501)fail("Preparation dependency exceeds the review limit.");
    ids.forEach(id=>seen.add(id));
    const r=await db.from("lore_entries").select("id,project_id,type,name,properties,is_secret,updated_at,start_year,end_year").eq("project_id",projectId).in("id",ids);
    if(r.error||!r.data)fail("Could not review the ingredient dependency graph.");
    if(ids.some(id=>!r.data.some(row=>row.id===id)))fail("A preparation dependency is unavailable in this world.");
    for(const row of r.data){
      if(!ingredientCandidates([row],projectId,"").length)fail("A preparation dependency is restricted, noncanonical or unsupported.");
      preparation(row.properties);
      profile(row.properties);
      if(loreFact(row.properties,HARVEST_PARTS_KEY))parts(properties(row.properties));
      found.push(row);
      pending.push(...(readPreparation(row.properties)?.ingredientIds??[]));
    }
  }
  return found.sort((a,b)=>a.id.localeCompare(b.id));
}
/** Same engine as the website, plus a review fingerprint for all reachable saved inputs. */
async function review(db:Db,args:Target,old:{properties:Property[]},prep:Preparation){
  const entries=await loadGraph(db,args.project_id,args.entry_id,prep);
  const selections=preparationSelections(prep);
  const blend=fictionalBlend(entries,args.project_id,args.entry_id,prep.ingredientIds,selections);
  const values=recordedIngredientValues(entries,args.project_id,args.entry_id,selections);
  const digest=createHash("sha256").update(JSON.stringify([args.project_id,args.entry_id,args.expected_updated_at,prep,entries.map(e=>[e.id,e.updated_at]),blend.results,blend.complete])).digest("hex");
  return {entries,blend,values,digest};
}
const label=z.string().trim().min(1).max(50).regex(/^[\p{L}\p{N}][\p{L}\p{N} _-]*$/u);
const reaction=z.object({id:recordId,name:label,requires:ingredientSelectionSchema,kind:z.enum(["synergy","suppress","convert"]),attribute:label,target:label.optional(),points:z.number().int().min(1).max(100)}).strict().refine(r=>r.kind!=="convert"||!!r.target&&attributeKey(r.target)!==attributeKey(r.attribute),"Conversion needs a different target attribute.");
const reactionChange=z.discriminatedUnion("operation",[
  z.object({operation:z.literal("save"),reaction}).strict(),
  z.object({operation:z.literal("remove"),reaction_id:recordId,approval:z.literal("remove_one_fictional_reaction")}).strict()
]);
export const editReaction=defineAppTool({
  name:"edit_fictional_ingredient_reaction",title:"Edit a fictional ingredient reaction",description:"Owner administrator only. Save or remove one conditional fantasy ingredient reaction by stable ID. Works on a whole ingredient or harvestable component. Validate the exact fictional partner and preserve all other scores, modifiers, market values and reactions. Abstract game points only; not real-world chemistry, medicine or preparation instructions.",
  enabled,annotations:EDIT,inputSchema:{...target,part_id:recordId.nullable().default(null),change:reactionChange},
  handler:async(args,ctx)=>{
    const db=await openOwnedWorld(ctx,args.project_id),old=await subject(db,args,ingredientTypes),p=old.properties;
    const components=parts(p),component=args.part_id?components.find(x=>x.id===args.part_id):undefined;
    if(args.part_id&&!component)fail("Harvestable component not found.");
    const current=component?.profile??profile(p);
    if(!current)fail("Save an ingredient profile first.");
    const rules=current.reactions??[],c=args.change;
    let next;
    if(c.operation==="save"){
      const r=c.reaction;
      if(selectionKey(r.requires)===selectionKey({entryId:args.entry_id,partId:args.part_id})||r.requires.entryId===args.entry_id&&(r.requires.partId===null||args.part_id===null))fail("Select a distinct compatible partner component or ingredient.");
      const partner=r.requires.entryId===args.entry_id?old:await getEntry(db,args.project_id,r.requires.entryId);
      if(!ingredientCandidates([partner],args.project_id,"").length)fail("Reaction partner is unavailable.");
      if(r.requires.partId!==null&&!readHarvestParts(partner.properties).some(x=>x.id===r.requires.partId))fail("Reaction partner component is unavailable.");
      next=[...rules.filter(x=>x.id!==r.id),r];
    }else{
      if(c.approval!=="remove_one_fictional_reaction"||!rules.some(r=>r.id===c.reaction_id))fail("Select an existing reaction and explicitly approve removal.");
      next=rules.filter(r=>r.id!==c.reaction_id);
    }
    const updated=ingredientProfileSchema.parse({...current,reactions:next});
    return save(db,args,component?writeHarvestParts(p,components.map(x=>x.id===component.id?{...x,profile:updated}:x)):writeIngredientProfile(p,updated));
  }
});
export const previewPreparation=defineAppTool({
  name:"preview_fictional_preparation",title:"Calculate an Alchemist preparation",description:"Owner administrator only. Calculate the saved preparation or an explicitly supplied unsaved fictional experiment using the website's abstract scoring engine, modifiers, reactions and nested dependencies. Read-only, no AI or paid calls. Return a review digest and recorded fictional market values. No real-world recipes or biological effects.",
  enabled,annotations:READ,inputSchema:{...target,experiment:preparationSchema.optional(),species_id:recordId.optional()},
  handler:async(args,ctx)=>{
    const db=await openOwnedWorld(ctx,args.project_id),old=await subject(db,args,["artefact"]);
    const prep=args.experiment??preparation(old.properties);
    if(!prep||!prep.ingredientIds.length)fail("Save or supply a fictional preparation with ingredients.");
    const r=await review(db,args,old,prep);
    let species=null;
    if(args.species_id){
      const e=await getEntry(db,args.project_id,args.species_id);
      if(!speciesCandidates([e],args.project_id).length)fail("Fictional species unavailable.");
      species={id:e.id,name:e.name,results:speciesResponsePreview(r.blend.results,readSpeciesResponses(old.properties),e.id,[e.id])};
    }
    return reply({entry_id:old.id,updated_at:old.updated_at,review_digest:r.digest,saved_preparation:!args.experiment,blend:r.blend,values:r.values,species,product_status:productSnapshotStatus(old.properties,r.entries,args.project_id,args.entry_id),note:"Scores are abstract fictional points. Review before approving a reusable product."});
  }
});
export const approvePreparation=defineAppTool({
  name:"approve_fictional_product_profile",title:"Approve the calculated fictional product",description:"Owner administrator only. Approve the current saved Alchemist preparation as a reusable ingredient using its exact reviewed digest and current version. Recalculate all dependencies, reject stale or incomplete products, and preserve other profile fields. Obtain explicit approval of the displayed scores. No actual chemical preparation or medical advice.",
  enabled,annotations:EDIT,inputSchema:{...target,review_digest:z.string().regex(/^[0-9a-f]{64}$/),approval:z.literal("approve_reviewed_fictional_product")},
  handler:async(args,ctx)=>{
    const db=await openOwnedWorld(ctx,args.project_id),old=await subject(db,args,["artefact"]);
    if(args.approval!=="approve_reviewed_fictional_product")fail("Explicit product approval required.");
    const prep=preparation(old.properties);
    if(!prep||!prep.ingredientIds.length)fail("Save a preparation with ingredients first.");
    profile(old.properties);
    const r=await review(db,args,old,prep);
    if(r.digest!==args.review_digest)fail("Preparation or ingredient inputs changed. Review the new calculation.");
    if(!r.blend.complete||!r.blend.results.length)fail("Resolve incomplete ingredients and dependencies before approving.");
    // Recheck all dependency versions immediately before updating the product.
    // The existing snapshot engine also flags a product stale if a dependency changes later.
    const second=await review(db,args,old,prep);
    if(second.digest!==r.digest)fail("An ingredient changed during review. Recalculate before approving.");
    return save(db,args,approveProductProfile(old.properties,second.entries,args.project_id,args.entry_id));
  }
});
const responseChange=z.discriminatedUnion("operation",[
  z.object({operation:z.literal("save"),species_id:recordId,attribute:z.string().trim().min(1).max(50),percent:z.number().int().min(-100).max(100),note:z.string().max(400)}).strict(),
  z.object({operation:z.literal("remove"),species_id:recordId,attribute:z.string().trim().min(1).max(50),approval:z.literal("remove_one_species_response")}).strict()
]);
export const editSpeciesResponse=defineAppTool({
  name:"edit_fictional_species_response",title:"Edit a fictional species response",description:"Owner administrator only. Save or remove a species-specific preview modifier for an Alchemist product. Uses the existing abstract fictional response scores; never changes approved base product scores or represents real biological effects.",
  enabled,annotations:EDIT,inputSchema:{...target,change:responseChange},
  handler:async(args,ctx)=>{
    const db=await openOwnedWorld(ctx,args.project_id),old=await subject(db,args,["artefact"]);
    const existing=checkedCollection(old.properties,SPECIES_RESPONSE_KEY,readSpeciesResponses),c=args.change;
    const matches=(r:{speciesId:string;attribute:string})=>r.speciesId===c.species_id&&attributeKey(r.attribute)===attributeKey(c.attribute);
    let next=existing.filter(r=>!matches(r));
    if(c.operation==="save"){
      const prep=preparation(old.properties);
      if(!prep)fail("Save a preparation first.");
      const r=await review(db,args,old,prep);
      if(!r.blend.complete||!r.blend.results.some(x=>attributeKey(x.label)===attributeKey(c.attribute)))fail("Choose an available calculated fictional property.");
      next=[...next,{speciesId:c.species_id,attribute:c.attribute,percent:c.percent,note:c.note}];
    }else if(c.approval!=="remove_one_species_response"||next.length===existing.length)fail("Select an existing response and approve removal.");
    const allowed:string[]=[];
    for(const id of [...new Set(next.map(r=>r.speciesId))]){
      const e=await getEntry(db,args.project_id,id);
      if(!speciesCandidates([e],args.project_id).length)fail("A selected fictional species is unavailable.");
      allowed.push(id);
    }
    return save(db,args,writeSpeciesResponses(old.properties,next,allowed));
  }
});
const variantChange=z.discriminatedUnion("operation",[
  z.object({operation:z.literal("save"),variant_id:recordId,name:z.string().trim().min(1).max(80),preparation:preparationSchema}).strict(),
  z.object({operation:z.literal("remove"),variant_id:recordId,approval:z.literal("remove_one_preparation_variant")}).strict()
]);
export const editVariant=defineAppTool({
  name:"edit_fictional_preparation_variant",title:"Save or remove a fictional Alchemist experiment",description:"Owner administrator only. Save one named alternative preparation or remove an explicitly approved experiment. Validate linked fictional ingredients and dependencies. Does not change the active preparation or its approved product. Abstract worldbuilding only.",
  enabled,annotations:EDIT,inputSchema:{...target,change:variantChange},
  handler:async(args,ctx)=>{
    const db=await openOwnedWorld(ctx,args.project_id),old=await subject(db,args,["artefact"]),c=args.change;
    const rows=checkedCollection(old.properties,PREPARATION_VARIANTS_KEY,readPreparationVariants);
    let next=rows.filter(v=>v.id!==c.variant_id);
    if(c.operation==="save"){
      const r=await review(db,args,old,c.preparation);
      if(r.blend.dependencyIssue||r.blend.unavailable.length)fail("Resolve unavailable or circular fictional dependencies.");
      next=[...next,newPreparationVariant(c.variant_id,c.name,c.preparation)];
    }else if(c.approval!=="remove_one_preparation_variant"||next.length===rows.length)fail("Select an existing experiment and approve removal.");
    return save(db,args,writePreparationVariants(old.properties,next));
  }
});
const lexiconChange=z.discriminatedUnion("operation",[
  z.object({operation:z.literal("replace"),word:lexemeSchema.shape.word,expected_meaning:lexemeSchema.shape.meaning,replacement:lexemeSchema}).strict(),
  z.object({operation:z.literal("remove"),word:lexemeSchema.shape.word,expected_meaning:lexemeSchema.shape.meaning,approval:z.literal("remove_one_lexeme")}).strict()
]);
export const editLexeme=defineAppTool({
  name:"edit_language_lexeme",title:"Correct or remove one fictional dictionary entry",description:"Owner administrator only. Replace one existing dictionary word or meaning, or remove one explicitly approved entry. Match the exact recorded meaning, retain all unrelated dictionary lines and prevent duplicate normalized words.",
  enabled,annotations:EDIT,inputSchema:{...target,change:lexiconChange},
  handler:async(args,ctx)=>{
    const db=await openOwnedWorld(ctx,args.project_id),old=await subject(db,args,["language"]),c=args.change;
    const raw=loreFact(old.properties,"Lexicon"),lines=raw.split(/\r?\n/),words=readLexicon(old.properties);
    const matches=words.filter(w=>normalizeWord(w.word)===normalizeWord(c.word)&&w.meaning===c.expected_meaning);
    if(matches.length!==1)fail("The dictionary entry is unavailable, ambiguous or changed. Read it again.");
    const match=matches[0];
    if(c.operation==="replace"){
      if(words.some(w=>w.index!==match.index&&normalizeWord(w.word)===normalizeWord(c.replacement.word)))fail("Replacement duplicates an existing dictionary word.");
      lines[match.index]=c.replacement.word+" = "+c.replacement.meaning;
    }else{
      if(c.approval!=="remove_one_lexeme")fail("Explicit dictionary removal approval required.");
      lines.splice(match.index,1);
    }
    const next=lines.join("\n");
    if(next.length>100000)fail("Dictionary too large.");
    return save(db,args,setLoreFact(old.properties,"Lexicon",next));
  }
});
export const naturalForgeParityTools=[editReaction,previewPreparation,approvePreparation,editSpeciesResponse,editVariant,editLexeme];
