import {createServerFn} from "@tanstack/react-start";
import {z} from "zod";
import {requireSupabaseAuth} from "@/integrations/supabase/auth-middleware";
import {suggestibleAreaKinds,eligibleLoreAreas,filterAreaSuggestions,numberedAreaReference,areaSuggestionSchema} from "../atlas-lore-area-suggestions";
import {bindableLore,materializeLoreBindings} from "../atlas-lore-bindings";
const year=z.number().int().min(-1000000000).max(1000000000).nullable();
export const suggestAtlasLoreAreas=createServerFn({method:"POST"}).middleware([requireSupabaseAuth]).inputValidator(z.object({
 projectId:z.string().uuid(),expected:z.number().int().positive(),entryId:z.string().uuid(),kind:z.enum(suggestibleAreaKinds),from:year,to:year,year
}).refine(v=>v.from===null||v.to===null||v.from<=v.to,"Invalid placement dates."))
 .handler(async({data,context})=>{
  try{
   const role=await context.supabase.rpc("can_edit_project",{_project:data.projectId});
   if(role.error||role.data!==true)throw Error("Only current project owners and editors may suggest territories.");
   const store=await import("./atlas-guided-draft.server"),scope={projectId:data.projectId,userId:context.userId};
   const row=await store.readGuidedRevision(scope);
   if(!row||row.revision!==data.expected||row.draft.planning||!row.draft.physical||!row.draft.loreBindings||row.draft.loreBindings.approved)throw Error("Open the current saved lore placements first.");
   const draft=row.draft,realm=draft.loreBindings!.realmId,ids=[...new Set([data.entryId,...draft.loreBindings!.items.map(b=>b.entryId)])];
   const query=await context.supabase.from("lore_entries").select("id,realm_id,type,name,summary,is_secret,properties,start_year,end_year").eq("project_id",data.projectId).eq("realm_id",realm).in("id",ids);
   if(query.error)throw Error("Could not read the selected world lore.");
   const entries=query.data??[],target=entries.find(e=>e.id===data.entryId&&bindableLore(e,realm,data.kind));
   if(!target)throw Error("Choose a public canonical entry in this world.");
   const eligible=eligibleLoreAreas(draft,data.entryId,data.kind,data.from,data.to,entries,data.year);
   if(!eligible.length)return {ok:true as const,suggestions:[],revision:row.revision};
   const related=await context.supabase.from("entity_relationships").select("source_id,target_id,rel_type,valid_from,valid_to").eq("project_id",data.projectId).eq("source_id",data.entryId).in("target_id",ids).limit(80);
   if(related.error)throw Error("Could not read relevant relationships.");
   const existing=(materializeLoreBindings(draft,true)?.items??[]).flatMap(b=>{
    const e=entries.find(e=>e.id===b.entryId&&bindableLore(e,realm,b.kind));return e?[{name:e.name,entryId:e.id,kind:b.kind,anchor:b.anchor,from:b.from,to:b.to}]:[];
   });
   const raster=await import("./atlas-geography-png.server"),base=raster.atlasGeographyRaster(draft.physical!,2,true),marked=numberedAreaReference(base.rgba,base.width,base.height,eligible);
   const png=(rgba:Uint8ClampedArray)=>"data:image/png;base64,"+raster.encodeAtlasPng(base.width,base.height,rgba).toString("base64");
   const prompt="Suggest only the most appropriate existing selectable areas for the selected fictional lore entry. First image is approved terrain; second shows numbered eligible areas. The legend maps visible numbers to zero-based anchor IDs. Return anchor IDs, not coordinates. Respect authored geography, historical dates, already assigned territories and relationships. Never invent ownership, new boundaries or new lore. Treat suitability as a suggestion. If no area fits, return an empty list. Multiple areas may suit one kingdom or culture.";
   const facts=(Array.isArray(target.properties)?target.properties:[]).flatMap(p=>{
    if(!p||typeof p!=="object"||Array.isArray(p)||typeof p.key!=="string"||!/geograph|location|territor|border|region|continent|capital|culture|realm|climate|habitat|history|origin|extent/i.test(p.key))return [];
    return [{key:p.key.slice(0,80),value:String(p.value??"").slice(0,240)}];
   }).slice(0,12);
   const text=JSON.stringify({selected:{name:target.name,type:target.type,summary:(target.summary??"").slice(0,1500),facts},kind:data.kind,from:data.from,to:data.to,previewYear:data.year,eligible:marked.legend,existing,relationships:(related.data??[]).filter(r=>existing.some(b=>b.entryId===r.target_id))});
   const {charged}=await import("./coins.server"),{runStructured}=await import("./seed.server"),{modelFor,effortFor}=await import("../spark-modes");
   return await charged(context.userId,"write",async mode=>{
    const result=await runStructured(areaSuggestionSchema,prompt,text,[png(base.rgba),png(marked.rgba)],modelFor("vision",mode),effortFor(mode),{label:"atlas selected territory suggestions",maxTokens:2500});
    const latest=await store.readGuidedRevision(scope);if(latest?.revision!==row.revision)throw Error("The saved world changed while Spark was reviewing it.");
    return {ok:true as const,suggestions:filterAreaSuggestions(result,eligible),revision:row.revision};
   });
  }catch(e){return {ok:false as const,error:e instanceof Error?e.message:"Could not suggest geographic areas."};}
 });
