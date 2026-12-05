import {createHash} from "node:crypto";
import {z} from "zod";
import {defineAppTool,openOwnedWorld} from "../access";
import {fail,reply,READ,worldIdArg,type Db,type JObj} from "../common";
import {recordId,expectedVersion,checkVersion,EDIT} from "../world-write";
import {documentChunk} from "./owner-workspace";
import {generationRequest} from "./spark-studio";
import {profileSchema,readProfile} from "@/lib/ek/manuscript-style";
import {storyThreadSchema,readStoryThread,STORY_TRACKER_ORDER} from "@/lib/ek/story-tracker";
import {manuscriptOverview} from "@/lib/ek/manuscript-intelligence";
import {BIBLE_SECTIONS,buildStoryBible} from "@/lib/ek/story-bible-export";
import {isCanonical} from "@/lib/ek/canon-status";
import {storyInput,isLongStory} from "@/lib/ek/story";
import type {LoreEntry} from "@/lib/ek/api";
import type {Database} from "@/integrations/supabase/types";

const enabled=({appContext}:{appContext:{canWriteLore:boolean}})=>appContext.canWriteLore;
const paidEnabled=()=>process.env.CALIBRE_MCP_PAID_WRITING==="true";
const bookScope={project_id:worldIdArg,manuscript_id:recordId};
const page={char_offset:z.number().int().min(0).default(0),max_chars:z.number().int().min(500).max(24000).default(12000)};
const STYLE_ORDER=-2147483648;
type Idea=Database["public"]["Tables"]["story_ideas"]["Row"];
const hash=(value:unknown)=>createHash("sha256").update(JSON.stringify(value)).digest("hex");
async function book(db:Db,p:string,id:string){
 const r=await db.from("manuscripts").select("id,title,synopsis,status,target_word_count,updated_at").eq("project_id",p).eq("id",id).maybeSingle();
 if(r.error||!r.data)fail("Manuscript not found in your world.");return r.data;
}
async function chapter(db:Db,p:string,id:string,bookId?:string){
 let q=db.from("chapters").select("id,project_id,manuscript_id,title,updated_at").eq("project_id",p).eq("id",id);
 if(bookId)q=q.eq("manuscript_id",bookId);
 const r=await q.maybeSingle();
 if(r.error||!r.data)fail("Chapter must belong to the selected world and manuscript.");return r.data;
}
async function chapters(db:Db,p:string,b:string){
 const r=await db.from("chapters").select("id,title,summary,year,word_count,status,sort_order,pov_character_id,location_id,updated_at").eq("project_id",p).eq("manuscript_id",b).order("sort_order").order("id").limit(501);
 if(r.error||!r.data)fail("Could not load manuscript chapters.");
 if(r.data.length>500)fail("Manuscript exceeds the 500-chapter planning review limit.");
 return r.data;
}
async function idea(db:Db,p:string,b:string,id:string):Promise<Idea|null>{
 const r=await db.from("story_ideas").select("*").eq("project_id",p).eq("manuscript_id",b).eq("id",id).maybeSingle();
 if(r.error)fail("Could not check the saved writing record.");return r.data;
}
function reserved(row:Idea|null,kind:number,chapterId:string|null){
 if(row&&(row.sort_order!==kind||row.used!==true||row.chapter_id!==chapterId))fail("This ID belongs to a different writing record. No data was changed.");
 return row;
}
function version(row:Idea|null,expected:string|null){
 if(expected===null){if(row)fail("Writing record already exists. Read its version first.");}
 else{if(!row)fail("Writing record no longer exists.");checkVersion(row.updated_at,expected);}
}
async function threads(db:Db,p:string,b:string){
 const r=await db.from("story_ideas").select("*").eq("project_id",p).eq("manuscript_id",b).eq("sort_order",STORY_TRACKER_ORDER).order("created_at").order("id").limit(101);
 if(r.error||!r.data)fail("Could not read story tracker.");
 if(r.data.length>100)fail("Story tracker exceeds the 100-record review limit.");return r.data;
}
async function lore(db:Db,p:string,ids:string[]){
 if(!ids.length)return [];
 const r=await db.from("lore_entries").select("*").eq("project_id",p).in("id",ids);
 if(r.error||!r.data||ids.some(id=>!r.data.some(e=>e.id===id)))fail("Selected lore is unavailable in this world.");
 return r.data;
}
const profileInput=profileSchema.strict().refine(p=>JSON.stringify(p).length<=8000,"Book profile exceeds 8,000 characters.").refine(p=>new Set(p.lore).size===p.lore.length,"Select distinct lore entries.");
function existingProfile(row:Idea|null){
 if(!row)return readProfile();
 try{return profileInput.parse(JSON.parse(row.text));}catch{fail("Saved book profile has an unsupported format. Review it in Writing Studio.");}
}
async function saveIdea(db:Db,p:string,b:string,id:string,old:Idea|null,sort:number,chapterId:string|null,text:string){
 const fields={text,used:true,sort_order:sort,chapter_id:chapterId};
 const r=old?await db.from("story_ideas").update(fields).eq("project_id",p).eq("manuscript_id",b).eq("id",id).eq("sort_order",sort).eq("updated_at",old.updated_at).eq("text",old.text).select("id,updated_at").maybeSingle():await db.from("story_ideas").insert({project_id:p,manuscript_id:b,id,...fields}).select("id,updated_at").single();
 if(r.error||!r.data)fail("Writing record changed or could not be saved. Read it again.");
 return r.data;
}
export const getWritingPlan=defineAppTool({
 name:"get_owned_manuscript_plan",title:"Read manuscript planning and voice settings",description:"Owner administrator only. Inspect book style, author-only plot records, chapter voice direction or manuscript statistics using the same planning engine as Writing Studio. Pages include a digest; private working notes and spoilers are not reader material.",
 enabled,annotations:READ,inputSchema:{...bookScope,section:z.enum(["overview","profile","threads","chapter_voice"]).default("overview"),chapter_id:recordId.optional(),...page},
 handler:async(args,ctx)=>{
  const db=await openOwnedWorld(ctx,args.project_id),b=await book(db,args.project_id,args.manuscript_id);
  let value:unknown;
  if(args.section==="profile"){
   const row=reserved(await idea(db,args.project_id,b.id,b.id),STYLE_ORDER,null);
   value={profile:existingProfile(row),updated_at:row?.updated_at??null};
  }else if(args.section==="chapter_voice"){
   if(!args.chapter_id||args.chapter_id===b.id)fail("Choose a chapter in this manuscript.");
   const ch=await chapter(db,args.project_id,args.chapter_id,b.id),row=reserved(await idea(db,args.project_id,b.id,ch.id),STYLE_ORDER,ch.id);
   value={chapter_id:ch.id,direction:row?.text??"",updated_at:row?.updated_at??null};
  }else{
   const rows=await threads(db,args.project_id,b.id),parsed=rows.map(r=>({id:r.id,updated_at:r.updated_at,value:readStoryThread(r.text)}));
   value=args.section==="threads"?parsed:{book:b,...manuscriptOverview(await chapters(db,args.project_id,b.id),parsed.flatMap(r=>r.value?[{id:r.id,value:r.value}]:[])),invalid_thread_ids:parsed.filter(r=>!r.value).map(r=>r.id)};
  }
  return reply({manuscript_id:b.id,section_name:args.section,review_digest:hash(value),...documentChunk(value,args.char_offset,args.max_chars)});
 }
});
export const saveBookProfile=defineAppTool({
 name:"save_manuscript_writing_profile",title:"Save genre, voice and writing preferences",description:"Owner administrator only. Save the exact book profile using its current reserved record version (null for first save), including genre, tense, viewpoint, voice, preferences and selected lore. Newly selected secret lore requires specific approval; these settings are private author context and do not publish anything.",
 enabled,annotations:EDIT,inputSchema:{...bookScope,expected_profile_updated_at:expectedVersion.nullable(),profile:profileInput,confirm_private_lore:z.literal("include_private_lore_in_writing_context").optional()},
 handler:async(args,ctx)=>{
  const db=await openOwnedWorld(ctx,args.project_id),b=await book(db,args.project_id,args.manuscript_id);
  const old=reserved(await idea(db,args.project_id,b.id,b.id),STYLE_ORDER,null);
  version(old,args.expected_profile_updated_at);
  const previous=existingProfile(old),selected=await lore(db,args.project_id,args.profile.lore);
  if(selected.some(e=>!isCanonical(e.properties)))fail("Only established canonical lore may be selected for the writing profile.");
  if(selected.some(e=>e.is_secret&&!previous.lore.includes(e.id))&&args.confirm_private_lore!=="include_private_lore_in_writing_context")fail("Explicitly approve the new secret lore for writing context.");
  return reply({profile:await saveIdea(db,args.project_id,b.id,b.id,old,STYLE_ORDER,null,JSON.stringify(args.profile))});
 }
});
export const saveChapterVoice=defineAppTool({
 name:"save_chapter_writing_direction",title:"Save chapter-specific writing direction",description:"Owner administrator only. Edit the existing chapter voice record used by Spark's chapter-specific style context. Use its current record version (null for a new direction). No change to chapter prose or book voice.",
 enabled,annotations:EDIT,inputSchema:{...bookScope,chapter_id:recordId,expected_direction_updated_at:expectedVersion.nullable(),direction:z.string().max(8000)},
 handler:async(args,ctx)=>{
  const db=await openOwnedWorld(ctx,args.project_id),b=await book(db,args.project_id,args.manuscript_id);
  if(args.chapter_id===b.id)fail("Chapter direction cannot replace the book profile.");
  const ch=await chapter(db,args.project_id,args.chapter_id,b.id);
  const old=reserved(await idea(db,args.project_id,b.id,ch.id),STYLE_ORDER,ch.id);
  version(old,args.expected_direction_updated_at);
  return reply({direction:await saveIdea(db,args.project_id,b.id,ch.id,old,STYLE_ORDER,ch.id,args.direction)});
 }
});
export const saveThread=defineAppTool({
 name:"save_manuscript_story_thread",title:"Create or edit a character arc, plot thread or foreshadowing record",description:"Owner administrator only. Save a single structured story tracker record. Validate its character and setup/payoff chapter links within this manuscript and preserve all other story records. These are plans, not canon.",
 enabled,annotations:EDIT,inputSchema:{...bookScope,thread_id:recordId,expected_updated_at:expectedVersion.nullable(),thread:storyThreadSchema},
 handler:async(args,ctx)=>{
  const db=await openOwnedWorld(ctx,args.project_id),b=await book(db,args.project_id,args.manuscript_id);
  if(args.thread_id===b.id)fail("The book profile ID is reserved.");
  const old=reserved(await idea(db,args.project_id,b.id,args.thread_id),STORY_TRACKER_ORDER,null);
  version(old,args.expected_updated_at);
  if(old&&!readStoryThread(old.text))fail("Stored story record is invalid. Review it in Writing Studio.");
  if(!old&&(await threads(db,args.project_id,b.id)).length>=100)fail("Story tracker is full.");
  for(const id of [...new Set([args.thread.setupChapter,args.thread.payoffChapter].filter((v):v is string=>!!v))])await chapter(db,args.project_id,id,b.id);
  if(args.thread.characterId){
   const selected=await lore(db,args.project_id,[args.thread.characterId]),e=selected[0];
   if(!e||!["character","ruler"].includes(e.type)||e.is_secret||!isCanonical(e.properties))fail("Choose a visible canonical character in this world.");
  }
  return reply({thread:await saveIdea(db,args.project_id,b.id,args.thread_id,old,STORY_TRACKER_ORDER,null,JSON.stringify(args.thread))});
 }
});
export const removeThread=defineAppTool({
 name:"delete_manuscript_story_thread",title:"Remove one approved story tracker record",description:"Owner administrator only. Delete one explicitly approved structured plot record by exact ID, title and version. Does not delete chapters, book profiles, prose or mind-dump notes.",
 enabled,annotations:EDIT,inputSchema:{...bookScope,thread_id:recordId,expected_updated_at:expectedVersion,expected_title:z.string().trim().min(1).max(160),approval:z.literal("delete_one_story_thread")},
 handler:async(args,ctx)=>{
  const db=await openOwnedWorld(ctx,args.project_id),b=await book(db,args.project_id,args.manuscript_id);
  if(args.approval!=="delete_one_story_thread")fail("Explicit story record deletion approval required.");
  const old=reserved(await idea(db,args.project_id,b.id,args.thread_id),STORY_TRACKER_ORDER,null);
  version(old,args.expected_updated_at);
  if(!old||readStoryThread(old.text)?.title!==args.expected_title)fail("Story record title changed or is invalid.");
  const r=await db.from("story_ideas").delete().eq("project_id",args.project_id).eq("manuscript_id",b.id).eq("id",args.thread_id).eq("sort_order",STORY_TRACKER_ORDER).eq("updated_at",args.expected_updated_at).eq("text",old.text).select("id").maybeSingle();
  if(r.error||!r.data)fail("Story record changed or could not be removed.");
  return reply({deleted_thread_id:r.data.id});
 }
});
export const saveRecap=defineAppTool({
 name:"save_owned_chapter_recap",title:"Save a reviewed chapter recap",description:"Owner administrator only. Save an author-approved recap for one chapter at its current version. Recaps inform later writing context; prose, hidden passages and linked lore remain unchanged.",
 enabled,annotations:EDIT,inputSchema:{...bookScope,chapter_id:recordId,expected_updated_at:expectedVersion,recap:z.string().max(8000),approval:z.literal("save_reviewed_chapter_recap")},
 handler:async(args,ctx)=>{
  const db=await openOwnedWorld(ctx,args.project_id),ch=await chapter(db,args.project_id,args.chapter_id,args.manuscript_id);
  checkVersion(ch.updated_at,args.expected_updated_at);
  if(args.approval!=="save_reviewed_chapter_recap")fail("Explicit recap approval required.");
  const r=await db.from("chapters").update({recap:args.recap||null}).eq("project_id",args.project_id).eq("manuscript_id",args.manuscript_id).eq("id",ch.id).eq("updated_at",args.expected_updated_at).select("id,title,updated_at").maybeSingle();
  if(r.error||!r.data)fail("Chapter changed or recap could not be saved.");
  return reply({chapter:r.data});
 }
});
export const exportBible=defineAppTool({
 name:"build_owned_story_bible",title:"Build an author-only Story Bible",description:"Owner administrator only. Build the existing configurable Markdown Story Bible from selected sections, exact non-secret canonical lore, chapter outlines, story threads and optional unused ideas. Return bounded text pages with a content digest. Private author prose and plans may contain spoilers; no sharing or publication.",
 enabled,annotations:READ,inputSchema:{...bookScope,sections:z.array(z.enum(BIBLE_SECTIONS)).min(1).max(4).refine(v=>new Set(v).size===v.length),lore_ids:z.array(recordId).max(30).refine(v=>new Set(v).size===v.length).default([]),...page},
 handler:async(args,ctx)=>{
  const db=await openOwnedWorld(ctx,args.project_id),b=await book(db,args.project_id,args.manuscript_id),cs=await chapters(db,args.project_id,b.id);
  const selected=await lore(db,args.project_id,args.lore_ids);
  if(selected.some(e=>e.is_secret||!isCanonical(e.properties)))fail("Story Bible lore selection must be non-secret and canonical.");
  const rows=args.sections.includes("threads")?await threads(db,args.project_id,b.id):[];
  const tracker=rows.map(r=>readStoryThread(r.text));
  if(tracker.some(v=>!v))fail("A stored story thread is invalid; review it before building the Bible.");
  let notes:{text:string;chapter_id:string|null;used:boolean}[]=[];
  if(args.sections.includes("ideas")){
   const r=await db.from("story_ideas").select("text,chapter_id,used").eq("project_id",args.project_id).eq("manuscript_id",b.id).eq("used",false).neq("sort_order",STYLE_ORDER).neq("sort_order",STORY_TRACKER_ORDER).order("sort_order").order("id").limit(1001);
   if(r.error||!r.data)fail("Could not load manuscript ideas.");
   if(r.data.length>1000)fail("Story Bible idea selection exceeds 1,000 records.");notes=r.data;
  }
  const text=buildStoryBible({title:b.title,projectId:args.project_id,entries:selected as LoreEntry[],selected:args.lore_ids,chapters:cs,threads:tracker.filter((v):v is NonNullable<typeof v>=>v!==null),ideas:notes,sections:args.sections});
  if(text.length>2000000)fail("Story Bible is too large. Choose fewer export sections.");
  if(args.char_offset>text.length)fail("Offset exceeds document length.");
  const end=Math.min(text.length,args.char_offset+args.max_chars);
  return reply({manuscript_id:b.id,content_digest:hash(text),text_chunk:text.slice(args.char_offset,end),section:{offset:args.char_offset,total_chars:text.length,next_offset:end<text.length?end:null},author_only:true});
 }
});
const requestSchema=storyInput.omit({expectedMode:true});
const writingScope={project_id:worldIdArg,expected_updated_at:expectedVersion,request:requestSchema};
const reviewSchema=z.object({digest:z.string().regex(/^[a-f0-9]{64}$/),mode:z.enum(["lite","thinking"]),maximum:z.number().int().nonnegative(),estimate:z.number().int().nonnegative(),chapter_updated_at:expectedVersion,project_id:recordId});
async function checkWriting(db:Db,args:z.infer<z.ZodObject<typeof writingScope>>){
 const ch=await chapter(db,args.project_id,args.request.chapterId);
 checkVersion(ch.updated_at,args.expected_updated_at);
 return ch;
}
export const previewWriting=defineAppTool({
 name:"preview_spark_writing_request",title:"Review Spark writing context and current price",description:"Owner administrator only. Preview the existing writing pipeline's selected lore, personal context, narrative threads, omissions and current coin price without generating anything. The returned digest binds the reviewed chapter, packed prompt, mode and cost. Author-only notes may be used as context.",
 enabled,annotations:READ,inputSchema:writingScope,
 handler:async(args,ctx)=>{
  const db=await openOwnedWorld(ctx,args.project_id);await checkWriting(db,args);
  const {handleStoryStream}=await import("@/lib/ek/ai/story-stream.server");
  const response=await handleStoryStream(generationRequest("story-stream",ctx.getToken()??"",{...args.request,preview:true,reviewWriting:true},ctx.signal));
  if(!response.ok){await response.body?.cancel().catch(()=>{});fail("Writing context or price could not be reviewed (HTTP "+response.status+").");}
  const payload=await response.json() as JObj,review=reviewSchema.parse(payload.review);
  if(review.project_id!==args.project_id)fail("Writing scope changed.");
  checkVersion(review.chapter_updated_at,args.expected_updated_at);
  return reply({...payload,paid_mcp_writing_enabled:paidEnabled(),note:"Review included context and approve this exact request and maximum coin price before generation."});
 }
});
export async function readWritingDraft(response:Response){
 if(!response.ok){await response.body?.cancel().catch(()=>{});fail("Writing request was not completed (HTTP "+response.status+"). Review the context and activity before retrying.");}
 const reader=response.body?.getReader();if(!reader)fail("No writing result returned.");
 const decoder=new TextDecoder();let buffer="",bytes=0,final:Record<string,unknown>|null=null,failed=false;
 const frame=(line:string)=>{
  if(!line.trim())return;
  const value:unknown=JSON.parse(line);
  if(!value||typeof value!=="object"||Array.isArray(value))throw Error("Invalid writing frame.");
  const v=value as Record<string,unknown>;
  if(v.type==="error")failed=true;
  if(v.type==="done"){if(final)throw Error("Duplicate completion frame.");final=v;}
 };
 try{
  while(true){const r=await reader.read();if(r.done)break;bytes+=r.value.byteLength;if(bytes>2*1024*1024)fail("Writing response exceeds the MCP preview limit. Check Spark before retrying.");buffer+=decoder.decode(r.value,{stream:true});const lines=buffer.split("\n");buffer=lines.pop()??"";lines.forEach(frame);}
  buffer+=decoder.decode();if(buffer.trim())frame(buffer);
 }catch(e){fail("Writing response was interrupted or invalid. Check Spark before retrying.");}
 finally{await reader.cancel().catch(()=>{});}
 const result=final as Record<string,unknown>|null;
 if(failed||!result||typeof result.text!=="string"||!result.text.trim()||result.text.length>48000)fail("No complete draft was received within MCP limits. Check Spark before retrying.");
 return {text:result.text,stopped:result.stopped===true,words:typeof result.words==="number"&&Number.isFinite(result.words)?result.words:null,actual:typeof result.actual==="number"&&Number.isFinite(result.actual)?result.actual:null,conservative:result.conservative===true};
}
export const generateWriting=defineAppTool({
 name:"generate_reviewed_spark_writing",title:"Generate one explicitly approved Spark writing draft",description:"Paid. Owner administrator only. Generate exactly one previously reviewed writing request using its context digest and mode; the existing writing pipeline rechecks the chapter, context and price and handles coin reservations and settlement. Returns a draft only; never saves prose, publishes, or automatically retries.",
 enabled:({appContext})=>appContext.canWriteLore&&paidEnabled(),annotations:{readOnlyHint:false,destructiveHint:false,idempotentHint:false,openWorldHint:true},
 inputSchema:{...writingScope,review_digest:z.string().regex(/^[a-f0-9]{64}$/),expected_mode:z.enum(["lite","thinking"]),approval:z.literal("generate_one_reviewed_writing_draft")},
 handler:async(args,ctx)=>{
  const db=await openOwnedWorld(ctx,args.project_id);
  if(!paidEnabled())fail("Paid MCP writing is disabled.");
  if(args.approval!=="generate_one_reviewed_writing_draft")fail("Explicit approval for one reviewed writing request is required.");
  await checkWriting(db,args);
  const {handleStoryStream}=await import("@/lib/ek/ai/story-stream.server");
  const response=await handleStoryStream(generationRequest("story-stream",ctx.getToken()??"",{...args.request,expectedMode:args.expected_mode,expectedReviewDigest:args.review_digest},ctx.signal));
  const draft=await readWritingDraft(response);
  return reply({chapter_id:args.request.chapterId,action:args.request.action,text:draft.text,words:draft.words,stopped:draft.stopped,...(isLongStory(args.request.action)?{settled_coins:draft.actual,conservative:draft.conservative}:{}),saved:false,note:"Review the draft before applying any changes. Do not automatically repeat a paid request."});
 }
});
export const advancedWritingTools=[getWritingPlan,saveBookProfile,saveChapterVoice,saveThread,removeThread,saveRecap,exportBible,previewWriting,generateWriting];
