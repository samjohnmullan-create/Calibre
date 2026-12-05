import {createHash} from "node:crypto";
import {z} from "zod";
import {defineAppTool,openOwnedWorld} from "../access";
import {fail,reply,READ,worldIdArg,type Db} from "../common";
import {recordId,expectedVersion,checkVersion,EDIT} from "../world-write";
import {validateFacts} from "../lore-write";
import {documentChunk,indexLoreDocument} from "./owner-workspace";
import {wordCount} from "@/lib/ek/writing";
import type {Json,Database} from "@/integrations/supabase/types";

const enabled=({appContext}:{appContext:{canWriteLore:boolean}})=>appContext.canWriteLore;
const target={project_id:worldIdArg,record_id:recordId,expected_updated_at:expectedVersion};
const page={char_offset:z.number().int().min(0).default(0),max_chars:z.number().int().min(500).max(24000).default(12000)};
const digest=z.string().regex(/^[a-f0-9]{64}$/);
const hash=(v:unknown)=>createHash("sha256").update(JSON.stringify(v)).digest("hex");
const jsonText=z.string().min(1).max(500000);
type Obj={ [key:string]:Json|undefined };
const object=(v:unknown):v is Obj=>!!v&&typeof v==="object"&&!Array.isArray(v);
const ownKeys=(o:Obj,keys:string[])=>Object.keys(o).every(k=>keys.includes(k));
const emptyParagraph:Json={type:"paragraph"};
const blocks=new Set(["paragraph","heading","blockquote","bulletList","orderedList","codeBlock","horizontalRule","secret"]);
const inline=new Set(["text","mention","hardBreak"]);
const markTypes=new Set(["bold","italic","strike","code","underline"]);

/** Strict subset of the installed LoreEditor StarterKit + SecretBlock + Mention.
 * Refuse unsupported replacement content rather than allowing the editor to
 * normalize it away later. Unchanged existing blocks are preserved byte-for-byte. */
export function validateRichNode(node:unknown,expected:"doc"|"block"|"inline"|"listItem"="doc"){
 let count=0;
 function visit(n:unknown,context:typeof expected,depth:number):void{
  if(++count>20000||depth>24||!object(n)||typeof n.type!=="string"||!ownKeys(n,["type","attrs","content","text","marks"]))fail("Unsupported or oversized rich document node.");
  const t=n.type;
  if(context==="doc"?t!=="doc":context==="block"?!blocks.has(t):context==="inline"?!inline.has(t):t!=="listItem")fail("Unsupported node in this document position.");
  const children=n.content===undefined?[]:n.content;
  if(!Array.isArray(children))fail("Document content must be an array.");
  const attrs=n.attrs===undefined?{}:n.attrs;
  if(!object(attrs))fail("Invalid rich document attributes.");
  if(t==="heading"){
   if(!ownKeys(attrs,["level"])||attrs.level!==undefined&&(!Number.isInteger(attrs.level)||Number(attrs.level)<1||Number(attrs.level)>6))fail("Invalid heading level.");
  }else if(t==="orderedList"){
   if(!ownKeys(attrs,["start","type"])||attrs.start!==undefined&&(!Number.isInteger(attrs.start)||Number(attrs.start)<1)||attrs.type!==undefined&&attrs.type!==null&&typeof attrs.type!=="string")fail("Invalid ordered list attributes.");
  }else if(t==="codeBlock"){
   if(!ownKeys(attrs,["language"])||attrs.language!==undefined&&attrs.language!==null&&(typeof attrs.language!=="string"||attrs.language.length>80))fail("Invalid code block attributes.");
  }else if(t==="mention"){
   if(!ownKeys(attrs,["id","label","mentionSuggestionChar"])||!recordId.safeParse(attrs.id).success||typeof attrs.label!=="string"||!attrs.label.trim()||attrs.label.length>200||attrs.mentionSuggestionChar!==undefined&&attrs.mentionSuggestionChar!=="@")fail("Invalid lore mention.");
  }else if(Object.keys(attrs).length)fail("Unsupported node attributes.");
  if(n.marks!==undefined){
   if(!inline.has(t)||!Array.isArray(n.marks)||n.marks.length>5||n.marks.some(m=>!object(m)||typeof m.type!=="string"||!markTypes.has(m.type)||!ownKeys(m,["type"])))fail("Unsupported rich document marks.");
  }
  if(t==="text"){
   if(typeof n.text!=="string"||!n.text.length||children.length)fail("Invalid text node.");
  }else if(n.text!==undefined)fail("Only text nodes may contain text.");
  if(t==="text"||t==="mention"||t==="hardBreak"||t==="horizontalRule"){
   if(children.length)fail("Leaf nodes cannot contain blocks.");return;
  }
  if(t==="doc"||t==="secret"||t==="blockquote"||t==="listItem"){
   if(!children.length)fail("A block container must contain a paragraph or another supported block.");
   if(t==="listItem"&&(!object(children[0])||children[0].type!=="paragraph"))fail("List items must begin with a paragraph.");
   children.forEach(c=>visit(c,"block",depth+1));return;
  }
  if(t==="bulletList"||t==="orderedList"){
   if(!children.length)fail("A list needs at least one item.");children.forEach(c=>visit(c,"listItem",depth+1));return;
  }
  if(t==="codeBlock"&&children.some(c=>!object(c)||c.type!=="text"||c.marks!==undefined))fail("Code blocks contain unmarked text only.");
  children.forEach(c=>visit(c,"inline",depth+1));
 }
 visit(node,expected,0);
}
function parseRich(raw:string,kind:"doc"|"block"):Json{
 let value:unknown;try{value=JSON.parse(raw);}catch{fail("Supply valid editor JSON.");}
 validateRichNode(value,kind);return value as Json;
}
function readBlocks(doc:Json|null,legacyText:string|null){
 if(doc===null){
  if(legacyText?.trim())fail("This record has legacy text without a rich document. Open and save it in the website first.");
  return [] as Json[];
 }
 if(!object(doc)||doc.type!=="doc"||!Array.isArray(doc.content))fail("Saved rich document has an unsupported format.");
 if(JSON.stringify(doc).length>1000000||doc.content.length>5000)fail("Document exceeds the MCP review limit.");
 return doc.content;
}
const index=z.number().int().min(0).max(5000);
const change=z.discriminatedUnion("operation",[
 z.object({operation:z.literal("insert"),index,block_json:jsonText}).strict(),
 z.object({operation:z.literal("replace"),index,block_json:jsonText}).strict(),
 z.object({operation:z.literal("remove"),index}).strict(),
 z.object({operation:z.literal("move"),index,to_index:index}).strict(),
 z.object({operation:z.literal("replace_document"),document_json:jsonText}).strict()
]);
type Change=z.infer<typeof change>;
export function editRichDocument(old:Json|null,legacyText:string|null,c:Change):Json{
 const items=[...readBlocks(old,legacyText)];
 if(c.operation==="replace_document")return parseRich(c.document_json,"doc");
 if(c.operation==="insert"){if(c.index>items.length)fail("Insertion index is outside the document.");items.splice(c.index,0,parseRich(c.block_json,"block"));}
 else{
  if(c.index>=items.length)fail("Block no longer exists.");
  if(c.operation==="replace")items[c.index]=parseRich(c.block_json,"block");
  else if(c.operation==="remove")items.splice(c.index,1);
  else{if(c.to_index>=items.length)fail("Destination index is outside the document.");const [block]=items.splice(c.index,1);items.splice(c.to_index,0,block!);}
 }
 return {...(object(old)?old:{type:"doc"}),content:items.length?items:[emptyParagraph]};
}
function info(doc:Json|null){
 const mentions=new Set<string>(),visible=new Set<string>(),hidden=new Set<string>(),secrets:string[]=[];
 let count=0;
 function walk(n:Json|undefined,inside=false,depth=0){
  if(++count>20000||depth>24)fail("Document exceeds the review limit.");
  if(!object(n))return;
  if(n.type==="secret"){inside=true;secrets.push(hash(n));}
  if(n.type==="mention"&&object(n.attrs)&&typeof n.attrs.id==="string"){
   mentions.add(n.attrs.id);(inside?hidden:visible).add(n.attrs.id);
  }
  if(Array.isArray(n.content))n.content.forEach(c=>walk(c,inside,depth+1));
 }
 walk(doc??undefined);return {mentions:[...mentions],visible:[...visible],hidden:[...hidden],secrets:secrets.sort()};
}
async function reviewReferences(db:Db,p:string,before:Json|null,after:Json|null){
 const a=info(before),b=info(after),newIds=[...new Set([...b.mentions.filter(id=>!a.mentions.includes(id)),...b.visible.filter(id=>!a.visible.includes(id))])];
 if(newIds.length>100||newIds.some(id=>!recordId.safeParse(id).success))fail("Too many or invalid new lore references.");
 let newlyVisibleSecret=false;
 if(newIds.length){
  const r=await db.from("lore_entries").select("id,is_secret").eq("project_id",p).in("id",newIds);
  if(r.error||!r.data||newIds.some(id=>!r.data.some(e=>e.id===id)))fail("New lore mentions must refer to entries in this world.");
  newlyVisibleSecret=r.data.some(e=>e.is_secret&&b.visible.includes(e.id)&&!a.visible.includes(e.id));
 }
 return {mentions:b.mentions,hidden_changed:hash(a.secrets)!==hash(b.secrets),newly_visible_secret:newlyVisibleSecret,removed_mentions:a.mentions.filter(id=>!b.mentions.includes(id)),added_mentions:b.mentions.filter(id=>!a.mentions.includes(id))};
}
const subject=z.enum(["lore","chapter"]);
type Subject=z.infer<typeof subject>;
type Target=z.infer<z.ZodObject<typeof target>>;
async function loreRecord(db:Db,p:string,id:string){
 const r=await db.from("lore_entries").select("id,name,type,summary,body,body_text,properties,tags,updated_at").eq("project_id",p).eq("id",id).maybeSingle();
 if(r.error||!r.data)fail("Lore record unavailable in this world.");return r.data;
}
type Lore=Awaited<ReturnType<typeof loreRecord>>;
async function chapterRecord(db:Db,p:string,id:string){
 const r=await db.from("chapters").select("id,title,content,content_text,updated_at").eq("project_id",p).eq("id",id).maybeSingle();
 if(r.error||!r.data)fail("Chapter unavailable in this world.");return r.data;
}
async function backupLore(db:Db,p:string,old:Lore){
 const r=await db.from("revisions").insert({project_id:p,lore_entry_id:old.id,snapshot:{name:old.name,type:old.type,summary:old.summary,body:old.body,properties:old.properties,tags:old.tags}}).select("id").single();
 if(r.error||!r.data)fail("Could not preserve the previous lore version. No edit was attempted.");
 return r.data.id;
}
type DocumentArgs=Target&{subject:Subject;change:Change};
async function reviewDocument(db:Db,args:DocumentArgs){
 const l=args.subject==="lore"?await loreRecord(db,args.project_id,args.record_id):null;
 const ch=l?null:await chapterRecord(db,args.project_id,args.record_id);
 const current=l??ch!;
 checkVersion(current.updated_at,args.expected_updated_at);
 const before=l?l.body:ch!.content,legacy=l?l.body_text:ch!.content_text;
 const next=editRichDocument(before,legacy,args.change);
 if(JSON.stringify(next).length>1000000)fail("Edited document exceeds the MCP review limit.");
 const refs=await reviewReferences(db,args.project_id,before,next);
 return {l,ch,current,before,next,refs,binding:hash([args.project_id,args.record_id,args.subject,current.updated_at,before,args.change,next,refs])};
}
const documentArgs={...target,subject,change};
const secretApproval=z.literal("approve_reviewed_hidden_content_change").optional();
export const previewDocumentEdit=defineAppTool({
 name:"preview_owned_document_edit",title:"Review rich-text block edits",description:"Owner administrator only. Preview insertion, replacement, removal, rearrangement or full replacement of a lore or chapter rich document. Indices are zero-based top-level block positions; move destination is the final index. Supply new blocks as valid LoreEditor JSON (paragraph, heading, list, quote, secret, code, mention or separator). Return complete paged before/after JSON and a digest; preserves unchanged blocks and flags hidden content or reference changes. No save.",
 enabled,annotations:READ,inputSchema:{...documentArgs,...page},
 handler:async(args,ctx)=>{
  const db=await openOwnedWorld(ctx,args.project_id),r=await reviewDocument(db,args);
  return reply({review_digest:r.binding,updated_at:r.current.updated_at,hidden_changed:r.refs.hidden_changed,newly_visible_secret:r.refs.newly_visible_secret,added_mentions:r.refs.added_mentions,removed_mentions:r.refs.removed_mentions,...documentChunk({before:r.before,after:r.next},args.char_offset,args.max_chars),note:"Review every page. Full chapter replacements have no automatic revision history; preserve a copy of the old document first."});
 }
});
export const applyDocumentEdit=defineAppTool({
 name:"apply_reviewed_document_edit",title:"Save an explicitly reviewed rich-text edit",description:"Owner administrator only. Save the exact reviewed rich document change with current version and digest. Separate explicit approval is required if hidden content changes or a new visible mention targets secret lore. Back up lore into the existing revision history before editing. Chapters have no revision backup table; retain a copy before destructive replacement. Rebuild indexes and mention references. No automatic publication.",
 enabled,annotations:EDIT,inputSchema:{...documentArgs,review_digest:digest,approval:z.literal("apply_reviewed_document_edit"),hidden_approval:secretApproval},
 handler:async(args,ctx)=>{
  const db=await openOwnedWorld(ctx,args.project_id),r=await reviewDocument(db,args);
  if(args.approval!=="apply_reviewed_document_edit"||r.binding!==args.review_digest)fail("Document or reviewed changes differ. Prepare a fresh preview and approve it.");
  if((r.refs.hidden_changed||r.refs.newly_visible_secret)&&args.hidden_approval!=="approve_reviewed_hidden_content_change")fail("Explicit approval for changes to hidden content or visible secret references is required.");
  if(r.l){
   const backup=await backupLore(db,args.project_id,r.l);
   const saved=await db.from("lore_entries").update({body:r.next,body_text:indexLoreDocument(r.next),mentions:r.refs.mentions}).eq("project_id",args.project_id).eq("id",args.record_id).eq("updated_at",args.expected_updated_at).select("id,name,updated_at").maybeSingle();
   if(saved.error||!saved.data)fail("Lore changed or could not be saved; a previous-version backup may have been created.");
   return reply({entry:saved.data,backup_revision_id:backup});
  }
  const text=indexLoreDocument(r.next,Number.MAX_SAFE_INTEGER);
  const saved=await db.from("chapters").update({content:r.next,content_text:text,word_count:wordCount(text),mentions:r.refs.mentions}).eq("project_id",args.project_id).eq("id",args.record_id).eq("updated_at",args.expected_updated_at).select("id,title,word_count,updated_at").maybeSingle();
  if(saved.error||!saved.data)fail("Chapter changed or could not be saved.");
  return reply({chapter:saved.data});
 }
});
const fields=z.array(z.enum(["name","summary","body","tags"])).min(1).max(4).refine(a=>new Set(a).size===a.length);
const revisionArgs={...target,revision_id:recordId,fields};
type RevisionArgs=z.infer<z.ZodObject<typeof revisionArgs>>;
async function reviewRevision(db:Db,args:RevisionArgs){
 const old=await loreRecord(db,args.project_id,args.record_id);checkVersion(old.updated_at,args.expected_updated_at);
 const r=await db.from("revisions").select("id,snapshot,created_at").eq("project_id",args.project_id).eq("lore_entry_id",old.id).eq("id",args.revision_id).maybeSingle();
 if(r.error||!r.data||!object(r.data.snapshot))fail("Revision unavailable for this lore entry.");
 const s=r.data.snapshot;
 const patch:Database["public"]["Tables"]["lore_entries"]["Update"]={};
 const prior:Obj={},proposed:Obj={};
 let refs:{mentions:string[];hidden_changed:boolean;newly_visible_secret:boolean}|null=null;
 for(const field of args.fields){
  prior[field]=old[field];
  const v=s[field];if(v===undefined)fail("Selected field is missing from this revision.");
  if(field==="name")patch.name=z.string().trim().min(1).max(200).parse(v);
  else if(field==="summary")patch.summary=z.string().max(40000).nullable().parse(v);
  else if(field==="tags")patch.tags=z.array(z.string().max(200)).max(200).parse(v);
  else{
   if(v!==null)validateRichNode(v);
   if(JSON.stringify(v).length>1000000)fail("Revision document exceeds the review limit.");
   patch.body=v;patch.body_text=v===null?"":indexLoreDocument(v);
   refs=await reviewReferences(db,args.project_id,old.body,v);patch.mentions=refs.mentions;
  }
  proposed[field]=patch[field] as Json;
 }
 return {old,patch,prior,proposed,hidden:!!refs&&(refs.hidden_changed||refs.newly_visible_secret),binding:hash([args.project_id,old.id,old.updated_at,r.data.id,args.fields,prior,proposed,refs])};
}
export const previewRevision=defineAppTool({
 name:"preview_owned_lore_revision_restore",title:"Review selected historical lore fields",description:"Owner administrator only. Compare current name, summary, rich body and/or tags against one exact saved revision. Specialist properties, type, artwork, dates, canon and other metadata are intentionally not restored by this tool. Return complete paged comparison and digest without changes.",
 enabled,annotations:READ,inputSchema:{...revisionArgs,...page},
 handler:async(args,ctx)=>{
  const db=await openOwnedWorld(ctx,args.project_id),r=await reviewRevision(db,args);
  return reply({review_digest:r.binding,hidden_approval_required:r.hidden,...documentChunk({before:r.prior,after:r.proposed},args.char_offset,args.max_chars)});
 }
});
export const restoreRevision=defineAppTool({
 name:"restore_reviewed_lore_revision_fields",title:"Restore explicitly reviewed historical lore fields",description:"Owner administrator only. Restore selected name, summary, body or tags from the reviewed revision, retaining all current specialist properties and other metadata. Save a new current-version backup before applying. Verify mention scope and require separate approval of hidden content changes. No full-record or bulk rollback.",
 enabled,annotations:EDIT,inputSchema:{...revisionArgs,review_digest:digest,approval:z.literal("restore_reviewed_revision_fields"),hidden_approval:secretApproval},
 handler:async(args,ctx)=>{
  const db=await openOwnedWorld(ctx,args.project_id),r=await reviewRevision(db,args);
  if(args.approval!=="restore_reviewed_revision_fields"||r.binding!==args.review_digest)fail("Revision or current record changed. Review it again.");
  if(r.hidden&&args.hidden_approval!=="approve_reviewed_hidden_content_change")fail("Explicit approval for hidden content changes is required.");
  const backup=await backupLore(db,args.project_id,r.old);
  const saved=await db.from("lore_entries").update(r.patch).eq("project_id",args.project_id).eq("id",args.record_id).eq("updated_at",args.expected_updated_at).select("id,name,updated_at").maybeSingle();
  if(saved.error||!saved.data)fail("Lore changed or could not be restored; a previous-version backup may have been created.");
  return reply({entry:saved.data,restored_fields:args.fields,backup_revision_id:backup});
 }
});
export const removeFact=defineAppTool({
 name:"remove_owned_lore_fact",title:"Remove one obsolete ordinary lore field",description:"Owner administrator only. Remove one exact, unambiguous ordinary key/value fact using its current entry version. Retain all other facts and specialist properties. Save the previous lore revision first. Use dedicated specialist editors for structured profiles.",
 enabled,annotations:EDIT,inputSchema:{...target,key:z.string().min(1).max(100),expected_value:z.string().max(4000),approval:z.literal("remove_one_ordinary_lore_fact")},
 handler:async(args,ctx)=>{
  const db=await openOwnedWorld(ctx,args.project_id),old=await loreRecord(db,args.project_id,args.record_id);checkVersion(old.updated_at,args.expected_updated_at);
  if(args.approval!=="remove_one_ordinary_lore_fact")fail("Explicit field removal approval required.");
  validateFacts([{key:args.key,value:args.expected_value}]);
  if(/^(lexicon|currency(?: denominations)?|wardrobe design)$/i.test(args.key.trim()))fail("Use the specialist editor for this field.");
  const p=old.properties;
  if(!Array.isArray(p)||p.some(v=>!object(v)||typeof v.key!=="string"||typeof v.value!=="string"))fail("Unsupported lore property format.");
  const matches=p.filter(v=>object(v)&&String(v.key).trim().toLowerCase()===args.key.trim().toLowerCase());
  if(matches.length!==1||!object(matches[0])||matches[0].key!==args.key||matches[0].value!==args.expected_value)fail("Fact changed or is ambiguous. Read the current properties.");
  const next=p.filter(v=>v!==matches[0]),backup=await backupLore(db,args.project_id,old);
  const saved=await db.from("lore_entries").update({properties:next}).eq("project_id",args.project_id).eq("id",args.record_id).eq("updated_at",args.expected_updated_at).select("id,name,updated_at").maybeSingle();
  if(saved.error||!saved.data)fail("Lore changed or could not be saved; a previous-version backup may have been created.");
  return reply({entry:saved.data,removed_key:args.key,backup_revision_id:backup});
 }
});
export const documentRecoveryTools=[previewDocumentEdit,applyDocumentEdit,previewRevision,restoreRevision,removeFact];
