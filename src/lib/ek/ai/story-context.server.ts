import {readJourneyPlans,journeyPlanContext} from "../chapter-journeys";
import {loadSpatialContext} from "./atlas-spatial-context.server";
import {forgeContext} from "../natural-forge-spark";
import {loadProjectChronology} from "../project-chronology";
import {referenceClock,periodAvailable,historicalRecords,projectRelationshipDates,recordYearForHistory,recordYear} from "../chronology-context";
import {calendarForRealm} from "../chronology";
import {formatYear} from "../calendar";
import {chapterStoryThreads,STORY_TRACKER_ORDER} from "../story-tracker";
import {PERSONALITY_FIELDS} from "../character-personality";
import {stageProperties,recordedStageAtYear} from "../character-evolution";
import {writingCharacterContext} from "../character-intelligence";
import { isCanonical } from "../canon-status";
import { resolveWorldContext, budgetContext, automaticContextAllowed, authoredContextFacts, budgetLoreRecords } from "../world-context";
import { writingLinks, namedInPassage } from "../writing-links";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { readProfile } from "../manuscript-style";
import type { StoryInput } from "@/lib/ek/story";
import { readAllPages } from "@/lib/ek/pagination";
import { boundDeepFacts, isDeepProperty, propertiesOf, resolvedDeepProperties } from "@/lib/ek/deep-dive";

export async function storyContext(db: SupabaseClient<Database>, input: StoryInput) {
  const { data: chapter, error } = await db.from("chapters").select("*").eq("id", input.chapterId).single();
  if (error || !chapter) throw new Error("Chapter not found or access denied.");
  const { data: edit, error: denied } = await db.rpc("can_edit_project", { _project: chapter.project_id });
  if (denied || !edit) throw new Error("Only world editors can ask Spark to write.");
  const read = async <T>(promise: PromiseLike<{ data: T | null; error: unknown }>) => { const result = await promise; if (result.error) throw new Error("The story context could not be loaded. No coins were charged."); return result.data; };
  const [cast, beats, ideas, book, previous, lore, relationships, profiles, later, tracker, chapterOrder] = await Promise.all([
    input.context.cast ? read(db.from("chapter_cast").select("lore_entry_id").eq("chapter_id", chapter.id).order("sort_order").limit(100)) : [],
    input.context.beats ? read(db.from("chapter_beats").select("text,note,done").eq("chapter_id", chapter.id).order("sort_order").limit(100)) : [],
    input.context.ideas ? read(db.from("story_ideas").select("chapter_id,text").eq("manuscript_id", chapter.manuscript_id).eq("used", false).or(`chapter_id.eq.${chapter.id},chapter_id.is.null`).order("sort_order").limit(100)) : [],
    read<{title:string;synopsis:string|null}>(db.from("manuscripts").select("title,synopsis").eq("id", chapter.manuscript_id).single()),
    input.context.previous ? read(db.from("chapters").select("id,title,summary,recap,content_text,sort_order").eq("manuscript_id", chapter.manuscript_id).lt("sort_order", chapter.sort_order).order("sort_order", { ascending: false }).limit(12)) : [],
    readAllPages(async (offset, size) => (await read(db.from("lore_entries").select("id,project_id,is_secret,mentions,name,type,summary,body_text,properties,start_year,end_year,realm_id").eq("project_id", chapter.project_id).order("id").range(offset, offset + size - 1))) ?? []),
    input.context.lore || input.context.cast || input.context.setting ? read(db.from("entity_relationships").select("project_id,source_id,target_id,rel_type,valid_from,valid_to,notes").eq("project_id", chapter.project_id).order("id").limit(500)) : [],
    read(db.from("story_ideas").select("id,text").eq("manuscript_id",chapter.manuscript_id).eq("sort_order",-2147483648).in("id",[chapter.manuscript_id,chapter.id])),
    input.action==="continuity" ? read(db.from("chapters").select("title,summary,recap,content_text").eq("manuscript_id",chapter.manuscript_id).eq("project_id",chapter.project_id).gt("sort_order",chapter.sort_order).order("sort_order").limit(12)) : [],
    input.context.threads!==false?read(db.from("story_ideas").select("text").eq("project_id",chapter.project_id).eq("manuscript_id",chapter.manuscript_id).eq("sort_order",STORY_TRACKER_ORDER).order("created_at").limit(100)):[],
    input.context.threads!==false?readAllPages(async(offset,size)=>(await read(db.from("chapters").select("id,title,sort_order").eq("project_id",chapter.project_id).eq("manuscript_id",chapter.manuscript_id).order("sort_order").order("id").range(offset,offset+size-1)))??[]):[],
  ]);
  const chronology=await loadProjectChronology(db,chapter.project_id);
  const realmIds=chronology.realms.map(r=>r.id),settingRealm=lore.find(e=>e.id===chapter.location_id)?.realm_id;
  const clock=referenceClock(realmIds,chronology.anchors,chapter.year,chapter.year_realm_id,settingRealm);
  if(chapter.year!==null&&(realmIds.length>1||chapter.year_realm_id)&&!clock.realmId)throw new Error("Choose a known chapter calendar before using dated Spark context. No coins were charged.");
  const realmName=(id?:string|null)=>chronology.realms.find(r=>r.id===id)?.name??null;
  const profile=readProfile(profiles?.find(p=>p.id===chapter.manuscript_id)?.text);
  const chapterVoice=profiles?.find(p=>p.id===chapter.id)?.text;
  const ids = new Set([...(input.context.lore?profile.lore:[]),...(input.context.cast ? [chapter.pov_character_id, ...(cast ?? []).map(c => c.lore_entry_id)] : []), ...(input.context.setting ? [chapter.location_id] : []), ...(input.context.lore ? chapter.mentions : [])].filter(Boolean));
  if(input.context.lore){
    const fields=[chapter.summary,input.direction,input.selection,chapterVoice,book?.synopsis,...(ideas??[]).map(i=>i.text),...(beats??[]).flatMap(b=>[b.text,b.note])];
    for(const text of fields)for(const link of writingLinks(text??""))ids.add(link.id);
  }
  const excluded = new Set(input.excludedLoreIds ?? []);
  for (const id of excluded) ids.delete(id);
  const terms = `${chapter.summary ?? ""} ${input.direction} ${input.selection}`.toLowerCase();
  const active = (start: number | null, end: number | null) => chapter.year == null || ((start == null || start <= chapter.year) && (end == null || end >= chapter.year));
  const automatic=(l:typeof lore[number])=>automaticContextAllowed(l,chapter.project_id)&&periodAvailable(l,clock,false);
  const visibleLore = lore.filter(l => isCanonical(l.properties) && !excluded.has(l.id) && (ids.has(l.id) || input.action === "continuity" || automatic(l)) && (!l.is_secret || ids.has(l.id) || input.action === "continuity"));
  const projectedLore=historicalRecords(visibleLore,clock),projectedById=new Map(projectedLore.map(l=>[l.id,l]));
  const datedEdges=projectRelationshipDates(relationships??[],lore,clock);
  const originalById=new Map(visibleLore.map(l=>[l.id,l]));
  const inChapterEra=(l:typeof lore[number])=>periodAvailable(l,clock);

  const nameCounts=new Map<string,number>();
  for(const item of visibleLore){const key=item.name.trim().toLowerCase();nameCounts.set(key,(nameCounts.get(key)??0)+1);}
  const nameMatches=(l:typeof visibleLore[number])=>nameCounts.get(l.name.trim().toLowerCase())===1&&namedInPassage(l.name,terms);
  const matching = visibleLore.filter(l => ids.has(l.id) || (input.context.events && l.type === "event" && inChapterEra(l)) || (input.context.lore && nameMatches(l)));
  const reasons = new Map(matching.map(l => [l.id, ids.has(l.id) ? "Selected or referenced" : l.type === "event" && input.context.events && inChapterEra(l) ? "Event in chapter era" : "Name matches writing context"]));
  matching.sort((a,b) => Number(ids.has(b.id)) - Number(ids.has(a.id)));
  // Expand only when the author enabled lore context. Existing explicit selections
  // retain their original semantics; automatic discovery excludes secret entries.
  if (input.context.lore) {
    const discovered = resolveWorldContext(projectedLore.filter(l=>automaticContextAllowed(l,chapter.project_id,chapter.year)), datedEdges, {
      projectId: chapter.project_id,
      seedIds: [...new Set([...ids,...matching.filter(nameMatches).map(l=>l.id)])].filter((id): id is string => typeof id === "string"),
      year: chapter.year ?? undefined,
      query: terms, limit: 30, maxDepth: 2,
    });
    const included = new Set(matching.map(l => l.id));
    for (const { entry, distance } of discovered) if (!included.has(entry.id)) {
      const original=originalById.get(entry.id);if(!original)continue;matching.push(original); included.add(entry.id); reasons.set(entry.id, distance === 1 ? "Direct lore connection" : "Indirect lore connection");
    }
  }
  matching.sort((a,b)=>Number(ids.has(b.id))-Number(ids.has(a.id))||Number(nameMatches(b))-Number(nameMatches(a))||Number(reasons.get(b.id)==="Direct lore connection")-Number(reasons.get(a.id)==="Direct lore connection"));
  const visibleIds = new Set(visibleLore.map(l => l.id));
  const historicalPerson=(l:typeof lore[number])=>chapter.year!=null&&["character","ruler"].includes(l.type);
  const historicalProps=(l:typeof lore[number])=>{if(!historicalPerson(l))return propertiesOf(l.properties);const local=recordYearForHistory(clock,l.realm_id);const stage=local==null?undefined:recordedStageAtYear(l.properties,local);return propertiesOf(stage?stageProperties(l.properties,stage):l.properties).filter(p=>!PERSONALITY_FIELDS.some(f=>f.key.toLowerCase()===p.key.trim().toLowerCase())&&(!stage?!["age","apparent age","life stage"].includes(p.key.trim().toLowerCase()):true));};
  const loreBudget = budgetLoreRecords(matching.slice(0,30).map(l => ({ id:l.id,name:l.name,type:l.type,summary:l.summary,realm:realmName(l.realm_id),calendar:calendarForRealm(chronology.calendars,l.realm_id)?.name??null,start_year:l.start_year,end_year:l.end_year,yearInChapterCalendar:chapter.year!==null&&projectedById.has(l.id)?{start:projectedById.get(l.id)?.start_year,end:projectedById.get(l.id)?.end_year}:null,recordYearAtChapter:recordYear(clock,l.realm_id)??null,properties: authoredContextFacts(historicalProps(l).filter(p => !isDeepProperty(p.key))), deepDive: historicalPerson(l)?[]:boundDeepFacts(resolvedDeepProperties(l, visibleLore)), body_text: l.body_text?.slice(0,2000),...(input.context.lore?{naturalForge:budgetContext((()=>{const projected=projectedById.get(l.id);const v=projected?forgeContext(projected,projectedLore,chapter.project_id,chapter.year):null;return v?[v]:[];})(),1800)}:{}) })), input.action === "draft" || input.action === "continue" ? 10000 : 3500, terms);
  const records = loreBudget.records;
  const personalContext=input.context.cast?writingCharacterContext(lore,lore.filter(l=>l.type==="event"),{projectId:chapter.project_id,year:chapter.year??undefined,clock,povId:chapter.pov_character_id,castIds:(cast??[]).map(c=>c.lore_entry_id),excludedIds:[...excluded],maxBytes:input.action==="draft"||input.action==="continue"?3000:1500}):[];
  const personalSources=personalContext.map(c=>({id:c.id,name:c.name,role:c.role,personality:c.personality.length,memories:c.personalMemories.length,knowledge:c.personalKnowledge.length,attitudes:c.personalAttitudes.length}));
  const storyThreads=budgetContext(chapterStoryThreads(tracker??[],chapterOrder??[],chapter.id,[...excluded],lore.filter(l=>["character","ruler"].includes(l.type)&&automatic(l)).map(l=>l.id),input.action==="continuity"),input.action==="draft"||input.action==="continue"?1800:900);
  const plannedJourneys=input.context.setting||input.context.lore?readJourneyPlans(chapter.journey_plan).filter(p=>![p.characterId,p.fromId,p.toId].some(id=>excluded.has(id))):[];
  const spatialSeeds=[...new Set([...(plannedJourneys.flatMap(p=>[p.fromId,p.toId])),...(input.context.setting&&chapter.location_id?[chapter.location_id]:[]),...matching.filter(l=>nameMatches(l)&&["settlement","landmark","region","continent","kingdom","territory"].includes(l.type)).map(l=>l.id),...matching.filter(l=>ids.has(l.id)||nameMatches(l)).map(l=>l.id)])];
  const atlasContext=input.context.lore||input.context.setting?await loadSpatialContext(db,{projectId:chapter.project_id,entries:lore,edges:relationships??[],seedIds:spatialSeeds,clock,excludedIds:[...excluded],seasonalRequests:plannedJourneys.flatMap(p=>p.orbitPhase===undefined?[]:[{fromId:p.fromId,toId:p.toId,phase:p.orbitPhase}])}).catch(()=>[]):[];
  const journeyPlans=journeyPlanContext(plannedJourneys,projectedLore,chapter.project_id,chapter.year,atlasContext);
  return { chapter, personalSources, names: visibleLore.map(l => l.name), sources: records.map(l => ({ id: l.id, name: l.name, reason: reasons.get(l.id) ?? "Connected lore" })), payload: {
    atlasContext,journeyPlans,personalContext, storyThreads, book, profile: {...profile, lore: profile.lore.filter(id => visibleIds.has(id))}, chapterVoice, laterEvidence:(later??[]).map(c=>({title:c.title,summary:c.recap||c.summary,passage:c.content_text.slice(0,1500)})), chapter: { title: chapter.title, premise: chapter.summary, year: chapter.year, dateRealm:realmName(clock.realmId), dateLabel:chapter.year===null?null:formatYear(chapter.year,calendarForRealm(chronology.calendars,clock.realmId)), prose: chapter.content_text.slice(-8000) },
    chronologyRule:"Recorded start/end years belong to each entry\u0027s own calendar. yearInChapterCalendar is the converted comparison, not a change to canon. Null conversion means unknown; never compare raw years across worlds. Personal historical records use their character record calendar.",
    lore: records,
    loreCoverage: {omittedRecords: loreBudget.omittedRecords + Math.max(0, matching.length-30), rule: "Partial records contain only selected whole facts. Missing facts are unknown, not permission to contradict canon."},
    worldIndex: input.context.lore ? visibleLore.map(l => ({ id:l.id, name:l.name, type:l.type, summary:l.summary?.slice(0,160) })).slice(0,250) : [],
    relationships: datedEdges.filter(r => visibleIds.has(r.source_id) && visibleIds.has(r.target_id)).filter(r => ids.has(r.source_id) || ids.has(r.target_id)).filter(r => active(r.valid_from, r.valid_to)).slice(0,80),
    beats: beats ?? [], ideas: ideas ?? [], previous: (previous ?? []).reverse().map(p => ({ title:p.title, recap:p.recap ?? p.summary, ending: p.content_text.slice(-1200) })),
  } };
}

/** Bound actual UTF-8 input bytes, never cut a multi-byte character. Lore remains labelled as data. */
export function boundedContext(value: unknown, bytes: number) {
  const text = JSON.stringify(value), encoder = new TextEncoder();
  if (encoder.encode(text).length <= bytes) return text;
  let lo=0, hi=text.length;
  while(lo<hi) { const mid=Math.ceil((lo+hi)/2); if(encoder.encode(text.slice(0,mid)).length<=bytes-80) lo=mid; else hi=mid-1; }
  return text.slice(0,lo) + "\n[Context excerpt ends; omitted facts are unknown, not permission to contradict canon.]";
}