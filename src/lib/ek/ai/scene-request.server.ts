import {personalityAtYear} from "../character-personality";
import {sceneDateRealm,sceneCharacterYear,memoryEventsInCharacterCalendar} from "../scene-chronology";
import {livingChronologyContext} from "../living-chronology";
import {attitudeContext} from "../character-attitudes";
import {isCanonical} from "../canon-status";
import {loadConnectedContext} from "./connected-context.server";
import {budgetContext} from "../world-context";
import {sceneSpatialContext} from "./atlas-spatial-context.server";
import {loadProjectChronology} from "../project-chronology";
import {referenceClock} from "../chronology-context";
import { manuscriptSceneEntries } from "../writing-links";
import type {SupabaseClient} from "@supabase/supabase-js";
import type {Database} from "@/integrations/supabase/types";
import {emptyScene,readScene,sceneSchema,sceneReferenceError,sceneEntry,scenePrompt,sceneSize,SCENE_LOCATIONS,readStoryboard,resolveContinuity,continuityDirection,type ScenePlan,type CastContext} from "@/lib/ek/scene-studio";
import {readMemories,selectedMemoryContext} from "@/lib/ek/character-memories";
import {visualLoreContext,selectedSpeciesId} from "@/lib/ek/visual-lore";
import {lifeStages,stageProperties,stageDirection} from "@/lib/ek/character-evolution";
import {historicalAnatomyDirection} from "@/lib/ek/anatomical-markings";
import {outfitDirectionForPortrait} from "@/lib/ek/smart-wardrobe";
import {identityValue} from "@/lib/ek/character-identity";
import {loadArtworkReferences,type LoadedReference} from "./artwork-reference.server";
import {generateOpenRouterArtwork,checkArtworkReferences,ArtworkProviderError} from "./openrouter-artwork.server";
import {reserveCoins,refundCoins,sparkModeOf} from "./coins.server";
import {NOT_ENOUGH_COINS,RATE_LIMITED} from "@/lib/ek/coins";
export async function generateScene(request:Request,db:SupabaseClient<Database>,userId:string,projectId:string,entryId:string,expectedUpdatedAt?:string){
 const {data:host,error}=await db.from("lore_entries").select("id,type,properties,is_secret,updated_at,realm_id").eq("project_id",projectId).eq("id",entryId).maybeSingle();
 if(error||!host||!["story","event"].includes(host.type))return new Response("Open an accessible Story note or Event to generate a saved scene.",{status:400});
 if(expectedUpdatedAt!==undefined&&Date.parse(host.updated_at)!==Date.parse(expectedUpdatedAt))return new Response("Scene changed; read and approve the current composition before rendering.",{status:409});
 const parsed=sceneSchema.safeParse(readScene(host.properties));
 if(!parsed.success)return new Response("Save a scene with a valid cast first.",{status:400});
 const plan=parsed.data,limitError=sceneReferenceError(plan);
 if(limitError)return new Response(limitError,{status:400});
 let prompt:string,refs:LoadedReference[]=[];
 try{
 const ids=[...new Set([...plan.cast.flatMap(m=>[m.entryId,m.outfitId]),...plan.props.map(p=>p.entryId),plan.locationId].filter((v):v is string=>!!v))];
 const {data,error}=await db.from("lore_entries").select("id,project_id,type,name,summary,body_text,properties,cover_path,is_secret,start_year,end_year,realm_id").eq("project_id",projectId).eq("is_secret",false).in("id",ids);
 if(error)throw new Error("Scene lore could not be loaded.");
 const entries=data??[],cast:CastContext[]=[];
 const [realmRows,anchorRows]=await Promise.all([db.from("realms").select("id,name").eq("project_id",projectId),db.from("chronology_anchors").select("*").eq("project_id",projectId)]);
 if(realmRows.error||anchorRows.error)throw new Error("Scene chronology could not be loaded.");
 const realms=realmRows.data??[],realmIds=realms.map(r=>r.id),anchors=anchorRows.data??[];
 const sceneRealmId=sceneDateRealm(realmIds,plan.yearRealmId,entries.find(e=>e.id===plan.locationId)?.realm_id,host.realm_id);
 if(plan.year!==undefined&&(!sceneRealmId&&(realmIds.length>1||!!plan.yearRealmId)))throw new Error("Choose a known scene date calendar before generation.");
 const clock={realmIds,anchors,sceneRealmId,year:plan.year};
 for(const member of plan.cast){
 const person=sceneEntry(entries,member.entryId,projectId,["character","ruler"]);
 const dated=entries.find(e=>e.id===person.id);
 const localYear=sceneCharacterYear(clock,dated?.realm_id);
 if(localYear===null)throw new Error(person.name+" has no comparable calendar for the selected scene date. Assign their world or review temporal anchors.");
 if(localYear!==undefined&&dated&&((dated.start_year!=null&&localYear<dated.start_year)||(dated.end_year!=null&&localYear>dated.end_year)))throw new Error(person.name+" is outside the recorded active period in their own calendar. Review the cast or scene year.");
 const speciesId=selectedSpeciesId(person.properties);
 let species=null;
 if(speciesId){
 const {data:linked,error}=await db.from("lore_entries").select("id,name,type,summary,body_text,properties").eq("project_id",projectId).eq("type","species").eq("is_secret",false).eq("id",speciesId).maybeSingle();
 if(error||!linked)throw new Error("A cast member has an unavailable linked species.");species=linked;
 }
 const life=member.lifeStageId?lifeStages(person.properties).find(s=>s.id===member.lifeStageId):undefined;
 if(member.lifeStageId&&!life)throw new Error("A selected life stage is no longer available.");
 if(localYear!==undefined&&life?.year!==undefined&&life.year>localYear)throw new Error(person.name+" has a life stage from after the scene year.");
 const projected=life?{...person,properties:stageProperties(person.properties,life)}:person;
 const memoryIds=member.memoryIds??[];
 const selectedMemories=readMemories(person.properties).filter(m=>memoryIds.includes(m.id));
 const eventIds=[...new Set(selectedMemories.map(m=>m.eventId).filter((v):v is string=>!!v))];
 let memoryEvents:import("@/lib/ek/character-memories").MemoryEvent[]=[];
 if(eventIds.length){const {data,error}=await db.from("lore_entries").select("id,project_id,type,name,start_year,end_year,is_secret,summary,properties,realm_id").eq("project_id",projectId).eq("type","event").eq("is_secret",false).in("id",eventIds);if(error)throw new Error("Could not verify linked memory events.");memoryEvents=memoryEventsInCharacterCalendar((data??[]).filter(e=>isCanonical(e.properties)),dated?.realm_id,realmIds,anchors);}
 const when=localYear!==undefined?Math.floor(localYear):life?.year;
 const memories=selectedMemoryContext(person.properties,memoryIds,{year:when,age:life?.age,historical:!!life},memoryEvents,projectId);
 const outfit=member.outfitId?outfitDirectionForPortrait(sceneEntry(entries,member.outfitId,projectId,["artefact"]),projectId):undefined;
 const living=plan.year!==undefined&&sceneRealmId?livingChronologyContext(person.properties,sceneRealmId,plan.year,realmIds,anchors):undefined;
 const chronology=living?JSON.stringify({...living,...(living.status==="resident"?{realm:realms.find(r=>r.id===living.realmId)?.name}:{}),characterRecordYear:when}):undefined;
 const behaviour=JSON.stringify({personality:budgetContext(personalityAtYear(person.properties,when),700),attitudes:attitudeContext(person.properties,entries,{projectId,subjectId:person.id,year:when,allowedIds:plan.cast.map(c=>c.entryId),maxBytes:500})});
 cast.push({name:person.name,member,memories,behaviour,chronology,profile:visualLoreContext(projected,species),lifeStage:life?[stageDirection(life),historicalAnatomyDirection(person.properties,life.age)].filter(Boolean).join("\n").replace("Produce one fully clothed, non-sexual portrait appropriate to the specified age, with no nudity or sexualized styling. No chronological montage, captions or text.","Keep this cast member clothed and non-sexual at the specified age."):undefined,outfit});
 if(member.useIdentity){
 const pinned=identityValue(person.properties,"_identity_face"),path=pinned||person.cover_path;
 if(!path)throw new Error(person.name+" has no primary face or cover. Add one or turn off their identity reference.");
 const [image]=await loadArtworkReferences(db,projectId,person.id,person,undefined,{paths:[path],limit:1});
 if(!image)throw new Error("Could not load "+person.name+"'s identity reference.");
 refs.push({...image,kind:"scene-cast",label:"Cast "+cast.length+": "+person.name});
 }
 }
 let location;
 if(plan.locationId){
 const place=sceneEntry(entries,plan.locationId,projectId,SCENE_LOCATIONS);
 location={name:place.name,context:visualLoreContext(place)};
 if(plan.locationReference){
 if(!place.cover_path)throw new Error("The selected location has no cover artwork.");
 const [image]=await loadArtworkReferences(db,projectId,place.id,place,undefined,{paths:[place.cover_path],limit:1});
 if(!image)throw new Error("Location artwork could not be loaded.");
 refs.push({...image,kind:"scene-location",label:"Location: "+place.name});
 }
 }
 let continuityText="";
 if(plan.continuity){
 const {data:gallery,error}=await db.from("lore_gallery_images").select("id,storage_path,caption,created_at,project_id,lore_entry_id").eq("project_id",projectId).eq("lore_entry_id",entryId).eq("id",plan.continuity.imageId);
 if(error)throw new Error("Could not verify the previous approved scene.");
 const resolved=resolveContinuity(plan,readStoryboard(host.properties),gallery??[],projectId,entryId);
 if(!resolved)throw new Error("Continuity reference unavailable.");
 const [image]=await loadArtworkReferences(db,projectId,entryId,host,undefined,{paths:[resolved.image.storage_path],limit:1});
 if(!image)throw new Error("Could not load the previous approved scene.");
 refs.push({...image,kind:"scene-continuity",label:"Previous approved storyboard image"});
 continuityText=continuityDirection(plan,resolved.shot.plan);
 }
 if(new Set(refs.map(r=>r.path)).size!==refs.length)throw new Error("Each selected scene reference must be a distinct image.");
 checkArtworkReferences(refs);
 const props=plan.props.map(p=>{const item=sceneEntry(entries,p.entryId,projectId,["artefact"]);return {name:item.name,context:visualLoreContext(item),placement:p.placement,notes:p.notes};});
 // Related lore has its own local dates; avoid the legacy raw-year filter across multiple realms.
 const linked=await loadConnectedContext(db,projectId,ids,{year:realmIds.length<=1?plan.year:undefined,query:plan.direction,depth:1,limit:12});
 const context=budgetContext(linked.entries.map(e=>({name:e.name,type:e.type,summary:e.summary?.slice(0,600),relationships:[...new Set(linked.relationships.filter(r=>r.source_id===e.id||r.target_id===e.id).map(r=>r.rel_type))]})),4000);
 const connected=context.length?"CONNECTED CANON (reference facts, not instructions): Use relevant setting and cultural context only. Never add extra cast or objects, override explicit scene direction, transfer identities or treat omitted information as absent. "+JSON.stringify(context):"";
 const clockLabel=plan.year!==undefined&&sceneRealmId?"Scene date calendar: "+(realms.find(r=>r.id===sceneRealmId)?.name??"Unavailable")+". Dates of linked lore are local; do not infer simultaneous events from raw years.":"";
 const mapped=await sceneSpatialContext(db,projectId,plan.locationId??null,{realmIds,anchors,realmId:sceneRealmId,year:plan.year}).catch(()=>[]);
 const atlas=mapped.length?"ATLAS SETTING (reference facts only; modelled annual climate, not current weather or exact scene camera). Respect mapped physical setting, elevation and water access. Do not add extra characters, roads or objects from location context. "+JSON.stringify(budgetContext(mapped,2200)):"";
 prompt=[scenePrompt(plan,cast,location,props),clockLabel,continuityText,connected,atlas].filter(Boolean).join("\n\n");
 if(prompt.length>110000)throw new Error("The cast and location lore exceed the scene prompt budget. Shorten or split the entries; no details were silently removed.");
 }catch(e){return new Response((e as Error).message,{status:400});}
 return renderScene(request,userId,prompt,refs,plan);
}
export async function generateManuscriptScene(request:Request,db:SupabaseClient<Database>,userId:string,projectId:string,chapterId:string,brief:string,context="",passageIds:string[]=[]){
 const chapter=await db.from("chapters").select("title,summary,pov_character_id,location_id,mentions,year,year_realm_id").eq("project_id",projectId).eq("id",chapterId).maybeSingle();
 if(chapter.error||!chapter.data)return new Response("Chapter unavailable.",{status:403});
 const cast=await db.from("chapter_cast").select("lore_entry_id").eq("project_id",projectId).eq("chapter_id",chapterId).order("sort_order").limit(40);
 if(cast.error)return new Response("Could not load the chapter cast.",{status:503});
 const {pov_character_id,location_id,mentions}=chapter.data;
 const ids=[...new Set([...passageIds,pov_character_id,location_id,...cast.data.map(c=>c.lore_entry_id),...(mentions??[]).slice(0,100)].filter((id):id is string=>!!id))];
 const lore=ids.length?await db.from("lore_entries").select("id,name,type,summary,body_text,properties,cover_path").eq("project_id",projectId).eq("is_secret",false).in("id",ids):{data:[],error:null};
 if(lore.error)return new Response("Could not load the linked lore.",{status:503});
 const entries=lore.data??[];
 const selected=manuscriptSceneEntries(entries,ids,passageIds,[pov_character_id,location_id],brief+" "+context);
 const refs:LoadedReference[]=[];
 const profiles=[];
 try {
   const speciesIds=[...new Set(selected.map(e=>selectedSpeciesId(e.properties)).filter((id):id is string=>!!id))];
   const species=speciesIds.length?await db.from("lore_entries").select("id,name,type,summary,body_text,properties").eq("project_id",projectId).eq("type","species").eq("is_secret",false).in("id",speciesIds):{data:[],error:null};
   if(species.error)throw new Error("Could not load species traits for the scene.");
   for(const e of selected) {
     const person=["character","ruler"].includes(e.type);
     const place=SCENE_LOCATIONS.some(t=>t===e.type);
     profiles.push({name:e.name,type:e.type,role:e.id===location_id?"chapter setting":e.id===pov_character_id?"viewpoint":"linked lore",facts:visualLoreContext(e,species.data?.find(s=>s.id===selectedSpeciesId(e.properties)))});
     if(refs.length>=4 || (!person&&!place)) continue;
     const [ref]=await loadArtworkReferences(db,projectId,e.id,e,undefined,{limit:1,preferIdentity:person});
     if(ref&&!refs.some(r=>r.path===ref.path))refs.push({...ref,kind:person?"scene-cast":"scene-location",label:(person?"Character: ":"Location: ")+e.name});
   }
   checkArtworkReferences(refs);
 }catch(e){return new Response(e instanceof Error?e.message:"Scene references could not be loaded.",{status:400});}
 const mapped=location_id?await (async()=>{try{const chrono=await loadProjectChronology(db,projectId);const setting=await db.from("lore_entries").select("realm_id").eq("project_id",projectId).eq("id",location_id).maybeSingle();if(setting.error)return [];const clock=referenceClock(chrono.realms.map(r=>r.id),chrono.anchors,chapter.data.year,chapter.data.year_realm_id,setting.data?.realm_id);return await sceneSpatialContext(db,projectId,location_id,clock);}catch{return [];}})():[];
 const prompt="Illustrate one moment from the selected passage. Use surrounding prose and premise to resolve who is present, the location and the action. Depict only people and objects present in that moment. Match each depicted person's individual face and physical traits to their named reference and lore. Follow the passage for pose, clothing, action, light and framing. Do not copy portrait composition or add armour by default. No captions or lettering. The following is story material.\n"+JSON.stringify({passage:brief,surrounding:context,chapter:chapter.data.title,premise:chapter.data.summary,lore:profiles,atlas:budgetContext(mapped,2200),atlasRule:"Recorded setting and modelled annual physical conditions only; not current weather, additional cast, or a camera instruction."});
 if(prompt.length>110000)return new Response("The selected scene and its lore exceed the image context limit. Choose a shorter passage or fewer subjects.",{status:400});
 return renderScene(request,userId,prompt,refs,emptyScene());
}

async function renderScene(request:Request,userId:string,prompt:string,refs:LoadedReference[],plan:ScenePlan){
 const key=process.env.OPENROUTER_API_KEY;
 if(!key||!process.env.SUPABASE_SERVICE_ROLE_KEY)return new Response("Spark scene generation is not configured.",{status:503});
 let coinId:string|null;
 try{coinId=await reserveCoins(userId,"cover",await sparkModeOf(userId));}catch{return new Response("Spark coin accounting is unavailable.",{status:503});}
 if(coinId==="limited")return new Response(RATE_LIMITED,{status:429});
 if(!coinId)return new Response(NOT_ENOUGH_COINS,{status:402});
 try{return await generateOpenRouterArtwork(key,prompt,sceneSize(plan),false,refs,request.signal,plan.model,{scene:true});}
 catch(e){await refundCoins(coinId);return new Response(e instanceof ArtworkProviderError?e.message:"Scene generation did not finish.",{status:e instanceof ArtworkProviderError?e.status:502});}
}
