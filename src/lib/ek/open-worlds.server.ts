import {directoryQuery,DIRECTORY_PAGE_SIZE} from "./open-worlds-curation";
import {randomBytes,randomUUID,createHash} from "node:crypto";
import type {SupabaseClient} from "@supabase/supabase-js";
import {z} from "zod";
import {publicationCode,publicationDraft,publicationTheme,publicationVisibility,snapshotSchema,buildSnapshot,readerProjection,restrictSnapshot,isPublicationVisible,imageSignatureMatches,MAX_PUBLIC_ART,type PublicationDraft,type SourceEntry,type SourceMap,type SourceAsset,type SourceMarker,type SourceLayer} from "./open-worlds";
const TABLE="calibre_open_worlds";
const columns="project_id,code,revision,visibility,title,introduction,theme,snapshot,updated_at";
const rowSchema=z.object({project_id:z.string().uuid(),code:publicationCode,revision:z.string().uuid(),visibility:publicationVisibility,title:z.string().min(1).max(160),introduction:z.string().max(3000),theme:publicationTheme,snapshot:snapshotSchema,updated_at:z.string()});
type Row=z.infer<typeof rowSchema>;
async function admin(){return (await import("@/integrations/supabase/client.server")).supabaseAdmin as unknown as SupabaseClient;}
const code=()=>randomBytes(24).toString("hex");
function row(raw:unknown){return rowSchema.parse(raw);}
async function loadSources(db:SupabaseClient,projectId:string,entryIds:string[],mapIds:string[],markerIds?:string[]){
 const get=async<T>(q:PromiseLike<{data:unknown;error:unknown}>):Promise<T[]>=>{const r=await q;if(r.error||!Array.isArray(r.data))throw Error("Publication source could not be checked.");return r.data as T[];};
 const maps=mapIds.length?await get<SourceMap>(db.from("maps").select("id,project_id,parent_map_id,lore_entry_id,name,scale,image_path,width,height").eq("project_id",projectId).order("id").limit(1000)):[];
 const guards=new Set(entryIds);for(const mapId of mapIds){let m=maps.find(x=>x.id===mapId);const seen=new Set<string>();while(m&&!seen.has(m.id)){seen.add(m.id);if(m.lore_entry_id)guards.add(m.lore_entry_id);m=maps.find(x=>x.id===m!.parent_map_id);}}
 const ids=[...guards];if(ids.length>300)throw Error("Publication has too many nested map guards.");
 const entries:SourceEntry[]=[];for(let i=0;i<ids.length;i+=80)entries.push(...await get<SourceEntry>(db.from("lore_entries").select("id,project_id,name,type,is_secret,properties").eq("project_id",projectId).in("id",ids.slice(i,i+80))));
 const assets=mapIds.length?await get<SourceAsset>(db.from("map_assets").select("map_id,project_id,storage_path,size_bytes,mime").eq("project_id",projectId).in("map_id",mapIds).order("version",{ascending:false}).limit(1000)):[];
 let markers:SourceMarker[]=[];
 if(mapIds.length&&entryIds.length){
  if(markerIds){for(let i=0;i<markerIds.length;i+=80)markers.push(...await get<SourceMarker>(db.from("map_features").select("id,project_id,map_id,kind,lore_entry_id,is_secret,layer_id,geometry").eq("project_id",projectId).in("id",markerIds.slice(i,i+80))));}
  else for(const mid of mapIds)markers.push(...await get<SourceMarker>(db.from("map_features").select("id,project_id,map_id,kind,lore_entry_id,is_secret,layer_id,geometry").eq("project_id",projectId).eq("map_id",mid).eq("kind","marker").eq("is_secret",false).in("lore_entry_id",entryIds).order("id").limit(151)));
 }
 const layers=markers.length?await get<SourceLayer>(db.from("overlay_layers").select("id,project_id,category,visible").eq("project_id",projectId).order("id").limit(1000)):[];
 return {entries,maps,assets,markers,layers};
}
export async function ownerPublication(db:SupabaseClient,userId:string,projectId:string){
 const p=await db.from("projects").select("owner_id").eq("id",projectId).maybeSingle();if(p.error||p.data?.owner_id!==userId)throw Error("Only the world owner can manage its publication.");
 const a=await admin(),r=await a.from(TABLE).select(columns).eq("project_id",projectId).maybeSingle();if(r.error)throw Error("Open Worlds storage unavailable.");
 return {db:a,current:r.data?row(r.data):null};
}
export function ownerView(r:Row|null){return r?{code:r.code,revision:r.revision,visibility:r.visibility,updatedAt:r.updated_at,draft:{title:r.title,introduction:r.introduction,theme:r.theme,entries:r.snapshot.entries.map(e=>({id:e.id,excerpt:e.excerpt,spoiler:e.spoiler})),maps:r.snapshot.maps.map(m=>({id:m.id,markers:m.includeMarkers}))},reader:readerProjection(r,r.snapshot)}:null;}
async function checkedMapBytes(db:SupabaseClient,map:Snapshot["maps"][number]){
 const r=await db.storage.from("project-files").download(map.path);if(r.error||!r.data||r.data.size!==map.size||r.data.size>MAX_PUBLIC_ART)throw Error("Selected artwork is unavailable or changed size.");
 const bytes=new Uint8Array(await r.data.arrayBuffer());if(!imageSignatureMatches(bytes,map.mime))throw Error("Selected artwork does not match its registered image format.");
 return {bytes,sha256:createHash("sha256").update(bytes).digest("hex")};
}
export async function preparePublication(db:SupabaseClient,projectId:string,draft:PublicationDraft){
 const d=publicationDraft.parse(draft),sources=await loadSources(db,projectId,d.entries.map(e=>e.id),d.maps.map(m=>m.id));
 const snapshot=buildSnapshot(projectId,d,sources);
 // Hash actual approved bytes; no same-path replacement can silently change published artwork.
 for(const map of snapshot.maps){map.sha256=(await checkedMapBytes(db,map)).sha256;}
 const profile={title:d.title,introduction:d.introduction,theme:d.theme};
 const digest=createHash("sha256").update(JSON.stringify([profile,snapshot])).digest("hex");
 return {profile,snapshot,digest,reader:readerProjection(profile,snapshot)};
}
export async function savePublication(db:SupabaseClient,projectId:string,current:Row|null,draft:PublicationDraft,visibility:Exclude<Row["visibility"],"private">,digest:string,expectedRevision:string|null){
 if((current?.revision??null)!==expectedRevision)throw Error("Publication changed elsewhere. Reload the publisher.");
 const prepared=await preparePublication(db,projectId,draft);if(prepared.digest!==digest)throw Error("Sources or selected excerpts changed. Review a new preview.");
 const a=await admin(),next={project_id:projectId,code:!current||current.visibility!==visibility?code():current.code,revision:randomUUID(),visibility,...prepared.profile,snapshot:prepared.snapshot,updated_at:new Date().toISOString()};
 const r=current?await a.from(TABLE).update(next).eq("project_id",projectId).eq("revision",expectedRevision).select(columns).maybeSingle():await a.from(TABLE).insert(next).select(columns).single();
 if(r.error||!r.data)throw Error("Could not publish. Existing publication remains unchanged or has changed elsewhere.");return ownerView(row(r.data));
}
export async function changePublication(a:SupabaseClient,current:Row|null,expectedRevision:string,operation:"private"|"rotate"){
 if(!current||current.revision!==expectedRevision)throw Error("Publication changed elsewhere.");
 const next={revision:randomUUID(),updated_at:new Date().toISOString(),...(operation==="private"?{visibility:"private",code:code()}:{code:code()})};
 const r=await a.from(TABLE).update(next).eq("project_id",current.project_id).eq("revision",expectedRevision).select(columns).maybeSingle();if(r.error||!r.data)throw Error("Publication could not be updated.");return ownerView(row(r.data));
}
export const publicHeaders={"Cache-Control":"private, no-store, max-age=0","Pragma":"no-cache","X-Robots-Tag":"noindex, nofollow","Referrer-Policy":"no-referrer","X-Content-Type-Options":"nosniff","Cross-Origin-Resource-Policy":"same-origin"};
export const missing=()=>new Response("Publication unavailable.",{status:404,headers:publicHeaders});
async function isMember(a:SupabaseClient,request:Request,projectId:string){
 const token=request.headers.get("authorization")?.match(/^Bearer (\S{1,8192})$/)?.[1];if(!token)return false;
 const u=await a.auth.getUser(token);if(u.error||!u.data.user)return false;
 const uid=u.data.user.id;const [p,m]=await Promise.all([a.from("projects").select("id").eq("id",projectId).eq("owner_id",uid).maybeSingle(),a.from("project_members").select("role").eq("project_id",projectId).eq("user_id",uid).maybeSingle()]);
 return !p.error&&!!p.data||!m.error&&["owner","editor","viewer"].includes(m.data?.role);
}
async function readPublication(request:Request){
 const key=new URL(request.url).searchParams.get("code");if(!publicationCode.safeParse(key).success)return null;
 const a=await admin(),r=await a.from(TABLE).select(columns).eq("code",key).maybeSingle();if(r.error||!r.data)return null;
 const v=row(r.data);if(!isPublicationVisible(v.visibility,v.visibility==="members"&&await isMember(a,request,v.project_id)))return null;
 const sources=await loadSources(a,v.project_id,v.snapshot.entries.map(e=>e.id),v.snapshot.maps.map(m=>m.id),v.snapshot.maps.flatMap(m=>m.markers.map(p=>p.id)));
 const snapshot=restrictSnapshot(v.project_id,v.snapshot,sources);
 const still=await a.from(TABLE).select("revision").eq("project_id",v.project_id).eq("code",v.code).eq("revision",v.revision).maybeSingle();if(still.error||!still.data||v.visibility==="members"&&!await isMember(a,request,v.project_id))return null;
 return {a,v,snapshot};
}
export async function handleReader(request:Request){
 try{const p=await readPublication(request);return p?Response.json(readerProjection(p.v,p.snapshot),{headers:publicHeaders}):missing();}catch{return missing();}
}
export async function handleReaderArt(request:Request){
 try{const mapId=new URL(request.url).searchParams.get("map");if(!z.string().uuid().safeParse(mapId).success)return missing();const p=await readPublication(request);if(!p)return missing();const map=p.snapshot.maps.find(m=>m.id===mapId);if(!map)return missing();
  const {bytes,sha256}=await checkedMapBytes(p.a,map);if(!map.sha256||sha256!==map.sha256)return missing();
  const still=await p.a.from(TABLE).select("revision").eq("project_id",p.v.project_id).eq("code",p.v.code).eq("revision",p.v.revision).maybeSingle();if(still.error||!still.data||p.v.visibility==="members"&&!await isMember(p.a,request,p.v.project_id))return missing();
  return new Response(bytes,{headers:{...publicHeaders,"Content-Type":map.mime,"Content-Disposition":"inline","Content-Length":String(bytes.length)}});
 }catch{return missing();}
}
export async function handleDirectory(request?:Request){
 try{const a=await admin(),{words,page,offset}=directoryQuery(request?new URL(request.url).searchParams:new URLSearchParams());let q=a.from(TABLE).select("code,title,introduction,theme,updated_at").eq("visibility","public");for(const word of words)q=q.or("title.ilike.%"+word+"%,introduction.ilike.%"+word+"%");const r=await q.order("updated_at",{ascending:false}).order("code").range(offset,offset+DIRECTORY_PAGE_SIZE);if(r.error)return Response.json({worlds:[]},{status:503,headers:publicHeaders});const rows=r.data??[];
 return Response.json({worlds:rows.slice(0,DIRECTORY_PAGE_SIZE).map(v=>({code:v.code,title:v.title,introduction:v.introduction,theme:v.theme,updatedAt:v.updated_at})),page,hasMore:page<100&&rows.length>DIRECTORY_PAGE_SIZE},{headers:publicHeaders});}catch{return Response.json({worlds:[]},{status:503,headers:publicHeaders});}
}
