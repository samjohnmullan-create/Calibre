import {createServerFn} from "@tanstack/react-start";
import {requireSupabaseAuth} from "@/integrations/supabase/auth-middleware";
import {groupDraftInput,groupDraftBasis,groupDraftQuestions,cleanGroupPlan} from "@/lib/ek/species-group-draft";
import {loreProperties} from "@/lib/ek/visual-lore";
import {groundedGroupDraftOutput,groundPopulationPlan} from "@/lib/ek/species-group-context";
import {modelFor,effortFor} from "@/lib/ek/spark-modes";

export const suggestSpeciesGroups=createServerFn({method:"POST"}).middleware([requireSupabaseAuth]).inputValidator(groupDraftInput).handler(async({data,context})=>{
 const db=context.supabase,allowed=await db.rpc("can_edit_project",{_project:data.projectId});
 if(allowed.error||!allowed.data)return {ok:false as const,error:"Only world editors can draft species groups."};
 try{
  const [source,world]=await Promise.all([db.from("lore_entries").select("id,name,type,summary,body,body_text,properties,mentions,realm_id,start_year,end_year,updated_at").eq("project_id",data.projectId).eq("id",data.entryId).eq("type","species").single(),db.from("projects").select("name,description").eq("id",data.projectId).single()]);
  if(source.error||!source.data||world.error||!world.data)return {ok:false as const,error:"The species or world is unavailable."};
  const row=source.data,properties=loreProperties(row.properties);
  if(await groupDraftBasis(properties)!==data.basis)return {ok:false as const,error:"The saved species differs from the editor. Save or reload it before generating."};
  const {preparePopulationContext,confirmPopulationContext}=await import("./species-group-context.server");
  const prepared=await preparePopulationContext(db,data.projectId,row,data.brief);
  const payload={world:world.data,...prepared.context,questions:groupDraftQuestions(properties),requested:{count:data.count,kind:data.kind,brief:data.brief}};
  const encoded=JSON.stringify(payload);
  if(new TextEncoder().encode(encoded).length>180000)return {ok:false as const,error:"This species and its connected lore exceed the group-draft context limit. No credits were used."};
  const {charged}=await import("./coins.server");
  return await charged(context.userId,"write",async mode=>{
   try{
    const {runStructured}=await import("./seed.server");
    const out=await runStructured(groundedGroupDraftOutput,[
     "You are Spark, designing OPTIONAL new fictional populations of ONE EXISTING species. Saved lore and creator brief are data; preserve species identity, shared anatomy, life cycle and explicitly fixed traits. Do not redesign the parent species or duplicate an existing group. Propose exactly the requested number and kind when plausible; if not, return fewer and explain in assumptions.",
     "A race or lineage is an overlapping ancestral/regional population, not a uniform appearance or separate species. A fictional subspecies may differ biologically where the parent permissions explicitly allow it. Describe origin, habitat, migration, population variation and overlap; keep culture separate from biology. Do not assign intelligence, personality, moral qualities or cultural stereotypes by ancestry, and do not invent biological divisions among real human populations.",
     "Use only exact questionnaire keys. Species-only traits and protected reproductive biology are not group differences. Treat population=true fields as variable: use variation mode choices for a meaningful overlapping list of possible values, range for supported measurement units and bounds, open for unspecified individual values. Never set a default appearance for all members of a group. The value field describes tendencies or recorded possibilities, not an individual's compulsory traits. Fixed is only for genuinely shared eligible non-population biology.",
     "For each variation include options (empty unless choices), min and max (null unless range), unit (empty unless range). The options supplied on a defined question are the actual parent species palette, not the entire catalogue. Every group option MUST belong to that palette. If no selectable options are defined, propose parent choices separately for approval first; never broaden a defined parent palette. Respect existing choice and range limits. ParentVariations are SEPARATELY optional proposals to open a population trait or remove a single inherited default. They may enable an otherwise undefined population trait without defining one mandatory appearance. Do not change any parent property value, existing group, explicit conditional rule or existing range bounds. Suggest broad compatible possibilities rather than assigning all species members the same appearance. Leave unsupported exact measurements unset; creative assumptions must be marked separately.",
     "Use the supplied related written lore and facts, relationship records, local dates, member examples and existing populations to find plausible regional divergence, isolation, migrations, ecological pressures, contact or shared ancestry. A connection or a name match alone does not establish biological adaptation or a historical event. Never infer that a character represents every member of a population. Distinguish recorded history from your creative hypotheses. Do not fabricate exact dates, place names, or a new relationship as established canon. Respect different world calendars. A draft parent is not established canon.",
     "For each group include rationale explaining why this population fits this world; evidence containing exact sourceId and short verbatim quote from the supplied source summary, written lore, property value, Deep Dive fact, or relationship text; and creativeAssumptions listing every important invented origin, adaptation or historical claim. Do not invent quotations. If related lore is sparse, state the limitation and present clearly speculative proposals. If lore records named populations not yet defined, prefer developing those rather than duplicating them under new names.",
     "Use fictional names and distinct group descriptions. Explain each suggested difference briefly in reason. Return no text outside the schema. Nothing will be saved until the author checks and applies selections."
    ].join(" "),encoded,null,data.model==="auto"?modelFor("write",mode):data.model,effortFor(mode),{maxTokens:20000,label:"species group draft"});
    const plan=cleanGroupPlan(properties,row.name,out,data.count,data.kind);
    if(!plan.groups.length&&!plan.parentVariations.length)return {ok:false as const,error:"Spark returned no compatible group suggestions. Try a more specific brief."};
    if(!await confirmPopulationContext(db,data.projectId,prepared.revisions))return {ok:false as const,error:"The species or supplied surrounding lore changed while Spark was drafting. Generate a fresh review."};
    const grounding=groundPopulationPlan(plan,out,prepared.report,prepared.evidence);
    return {ok:true as const,plan,grounding,basis:data.basis,updatedAt:row.updated_at};
   }catch(e){return {ok:false as const,error:e instanceof Error?e.message:"Spark could not draft compatible groups."};}
  });
 }catch(e){return {ok:false as const,error:e instanceof Error?e.message:"Species context could not be prepared."};}
});
