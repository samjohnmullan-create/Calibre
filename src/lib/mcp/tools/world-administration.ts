import {createHash} from "node:crypto";
import {z} from "zod";
import {defineAppTool,openOwnedWorld} from "../access";
import {fail,reply,READ,worldIdArg,type Db} from "../common";
import {recordId,expectedVersion,checkVersion,title,year,EDIT,WRITE} from "../world-write";
import {validateFacts} from "../lore-write";
import {BUILTIN_TYPES,LORE_CATEGORIES,REALM_KINDS} from "@/lib/ek/lore-types";
import {validateEra} from "@/lib/ek/calendar";
import {joinUrl} from "@/lib/ek/collaborators";
import type {Database} from "@/integrations/supabase/types";

const enabled=({appContext}:{appContext:{canWriteLore:boolean}})=>appContext.canWriteLore;
const world={project_id:worldIdArg};
const memberRole=z.enum(["editor","viewer"]);
const inviteRefSchema=z.string().regex(/^[a-f0-9]{64}$/);
type Tables=Database["public"]["Tables"];
type Invite=Pick<Tables["project_invites"]["Row"],"code"|"role"|"created_at"|"expires_at"|"revoked"|"accepted_by"|"accepted_at">;
const inviteColumns="code,role,created_at,expires_at,revoked,accepted_by,accepted_at" as const;
/** Derive a reference from nonsecret metadata, never from the bearer code.
 * Ambiguous metadata is rejected rather than selecting an arbitrary invite. */
export function inviteReference(projectId:string,invite:Pick<Invite,"role"|"created_at"|"expires_at">){
 return createHash("sha256").update(JSON.stringify(["world-invite-v1",projectId,invite.role,invite.created_at,invite.expires_at])).digest("hex");
}
function activeInvite(i:Invite){return !i.revoked&&!i.accepted_by&&!i.accepted_at&&Date.parse(i.expires_at)>Date.now();}
function inviteInfo(p:string,i:Invite){return {invite_ref:inviteReference(p,i),role:i.role,created_at:i.created_at,expires_at:i.expires_at};}
async function activeInvites(db:Db,p:string){
 const r=await db.from("project_invites").select(inviteColumns).eq("project_id",p).eq("revoked",false).is("accepted_by",null).is("accepted_at",null).gt("expires_at",new Date().toISOString()).order("created_at",{ascending:false}).order("code").limit(501);
 if(r.error||!r.data)fail("Could not read world invitations.");
 if(r.data.length>500)fail("Invitation list exceeds the review limit. Use World Settings.");
 return r.data.filter(activeInvite);
}
async function members(db:Db,p:string){
 const r=await db.rpc("list_project_members",{_project:p});
 if(r.error||!r.data)fail("Could not read world collaborators.");
 return r.data;
}
export const inspectCollaborators=defineAppTool({
 name:"inspect_owned_world_collaborators",title:"Inspect world members and outstanding invitations",description:"Owner administrator only. List the current world's members, editor/viewer roles and active invite metadata. Does not return emails, bearer invite links, account-wide roles, or other worlds' members.",
 enabled,annotations:READ,inputSchema:world,
 handler:async({project_id},ctx)=>{
  const db=await openOwnedWorld(ctx,project_id);
  const [rows,invites]=await Promise.all([members(db,project_id),activeInvites(db,project_id)]);
  return reply({members:rows.map(m=>({user_id:m.user_id,display_name:m.display_name,role:m.role,joined_at:m.joined_at})),active_invites:invites.map(i=>inviteInfo(project_id,i)),note:"World access only. Invitations are single-use bearer links; retrieve an exact link only when explicitly requested."});
 }
});
export const createWorldInvite=defineAppTool({
 name:"create_owned_world_invite",title:"Create one approved world invitation",description:"Access-granting action. Owner administrator only. Create one single-use viewer or editor invitation via the same owner/plan-checked RPC as World Settings. Explicit user approval of the world and role is required. No account administrator privileges, messages or automatic sharing. Only include its bearer link if the user explicitly requests the link. Never automatically retry creation.",
 enabled,annotations:{...EDIT,openWorldHint:true},inputSchema:{...world,role:memberRole,approval:z.literal("create_one_world_invite"),include_invite_link:z.boolean().default(false)},
 handler:async(args,ctx)=>{
  const db=await openOwnedWorld(ctx,args.project_id);
  if(args.approval!=="create_one_world_invite")fail("Explicit approval of this world and invitation role is required.");
  const created=await db.rpc("create_project_invite",{_project:args.project_id,_role:args.role});
  if(created.error||!created.data)fail("Could not confirm invitation creation. Check World Settings and plan capacity before retrying.");
  const r=await db.from("project_invites").select(inviteColumns).eq("project_id",args.project_id).eq("code",created.data).maybeSingle();
  if(r.error||!r.data||!activeInvite(r.data)||r.data.role!==args.role)fail("Invitation creation could not be confirmed. Inspect current invitations before retrying.");
  const i=r.data;
  return reply({created:true,invite:inviteInfo(args.project_id,i),invite_path:args.include_invite_link?joinUrl("",encodeURIComponent(i.code)):null,note:"The invitation has not been sent. Anyone holding the link may accept it once before expiry; keep it private until you choose the recipient."});
 }
});
export const manageWorldInvite=defineAppTool({
 name:"manage_owned_world_invite",title:"Retrieve or revoke an exact outstanding world invitation",description:"Owner administrator only. Resolve a nonsecret invite reference returned by the collaborator list. Retrieve its bearer link only with an explicit request, or revoke exactly one unused invitation with explicit approval. Revocation does not remove existing members.",
 enabled,annotations:{...EDIT,openWorldHint:true},inputSchema:{...world,invite_ref:inviteRefSchema,operation:z.enum(["reveal_link","revoke"]),approval:z.enum(["reveal_one_invite_link","revoke_one_world_invite"])},
 handler:async(args,ctx)=>{
  const db=await openOwnedWorld(ctx,args.project_id);
  if(args.approval!==(args.operation==="reveal_link"?"reveal_one_invite_link":"revoke_one_world_invite"))fail("Explicit approval of the selected invitation action is required.");
  const matches=(await activeInvites(db,args.project_id)).filter(i=>inviteReference(args.project_id,i)===args.invite_ref);
  if(matches.length!==1)fail("Invitation expired, was used or revoked, or its reference is ambiguous. Inspect current invitations.");
  const i=matches[0]!;
  if(args.operation==="reveal_link")return reply({invite:inviteInfo(args.project_id,i),invite_path:joinUrl("",encodeURIComponent(i.code)),note:"This is a private single-use bearer link, not a public reader edition."});
  const revoked=await db.rpc("revoke_project_invite",{_code:i.code});
  if(revoked.error)fail("Could not revoke this invitation. Inspect World Settings.");
  const check=await db.from("project_invites").select("revoked,accepted_by,accepted_at").eq("project_id",args.project_id).eq("code",i.code).maybeSingle();
  if(check.error||!check.data?.revoked)fail("Invitation revocation could not be confirmed. Inspect World Settings.");
  return reply({invite_ref:args.invite_ref,revoked:true,accepted_before_revocation:!!check.data.accepted_by||!!check.data.accepted_at});
 }
});
const memberChange=z.discriminatedUnion("operation",[
 z.object({operation:z.literal("set_role"),role:memberRole,approval:z.literal("change_one_world_member_role")}).strict(),
 z.object({operation:z.literal("remove"),approval:z.literal("remove_one_world_member")}).strict()
]);
export const changeWorldMember=defineAppTool({
 name:"change_owned_world_member",title:"Change or remove one world collaborator",description:"Owner administrator only. Explicitly approve the exact collaborator, current role and intended viewer/editor role or removal. Reuses World Settings RPCs with the caller's authenticated permissions. Never changes account roles, removes the owner, or accepts an invitation on another person's behalf. Membership may change concurrently; rechecks the actual result.",
 enabled,annotations:{...EDIT,openWorldHint:true},inputSchema:{...world,member_id:recordId,expected_role:memberRole,expected_joined_at:expectedVersion,change:memberChange},
 handler:async(args,ctx)=>{
  const db=await openOwnedWorld(ctx,args.project_id),owner=ctx.getUserId();
  if(!owner||args.member_id===owner)fail("The world owner cannot be changed or removed.");
  const row=(await members(db,args.project_id)).find(m=>m.user_id===args.member_id);
  if(!row||row.role!==args.expected_role||row.role==="owner"||row.joined_at!==args.expected_joined_at)fail("Member or role changed. Inspect collaborators again.");
  const c=args.change;
  if(c.operation==="set_role"){
   if(c.approval!=="change_one_world_member_role")fail("Explicit role-change approval required.");
   if(row.role===c.role)return reply({member_id:row.user_id,role:row.role,unchanged:true});
   const r=await db.rpc("set_project_member_role",{_project:args.project_id,_user:row.user_id,_role:c.role});
   if(r.error)fail("Could not update this member's role.");
  }else{
   if(c.approval!=="remove_one_world_member")fail("Explicit removal approval required.");
   const r=await db.rpc("remove_project_member",{_project:args.project_id,_user:row.user_id});
   if(r.error)fail("Could not remove this world member.");
  }
  const after=(await members(db,args.project_id)).find(m=>m.user_id===row.user_id);
  if(c.operation==="remove"){
   if(after)fail("Removal could not be confirmed. Inspect collaborators again.");
   return reply({member_id:row.user_id,removed:true});
  }
  if(!after||after.role!==c.role)fail("Role change could not be confirmed. Inspect collaborators again.");
  return reply({member_id:row.user_id,role:after.role,previous_role:row.role});
 }
});
async function realm(db:Db,p:string,id:string){
 const r=await db.from("realms").select("*").eq("project_id",p).eq("id",id).maybeSingle();
 if(r.error)fail("Could not inspect realm.");return r.data;
}
export async function checkRealmParent(db:Db,p:string,realmId:string,parentId:string|null){
 const seen=new Set([realmId]);let id=parentId;
 while(id){
  if(seen.has(id))fail("A realm cannot be nested under itself or one of its descendants.");
  if(seen.size>64)fail("Realm hierarchy exceeds the review limit.");
  seen.add(id);const row=await realm(db,p,id);
  if(!row)fail("Parent realm must belong to this world.");
  id=row.parent_realm_id;
 }
}
export const saveRealm=defineAppTool({
 name:"save_owned_realm",title:"Create or edit a fictional realm, plane or world",description:"Owner administrator only. Create a realm using a new UUID and null version, or update its name, kind, description and optional parent with its current version. Uses the existing realm kinds and checks parent chains for same-world membership and cycles. Preserves map/lore references and coordinate settings. No world deletion.",
 enabled,annotations:EDIT,inputSchema:{...world,realm_id:recordId,expected_updated_at:expectedVersion.nullable(),name:title,kind:z.enum(REALM_KINDS),description:z.string().max(4000).nullable(),parent_realm_id:recordId.nullable()},
 handler:async(args,ctx)=>{
  const db=await openOwnedWorld(ctx,args.project_id),old=await realm(db,args.project_id,args.realm_id);
  if(args.expected_updated_at===null){if(old)fail("Realm already exists. Read its current version.");}
  else{if(!old)fail("Realm is unavailable.");checkVersion(old.updated_at,args.expected_updated_at);}
  await checkRealmParent(db,args.project_id,args.realm_id,args.parent_realm_id);
  const patch={name:args.name,kind:args.kind,description:args.description,parent_realm_id:args.parent_realm_id};
  const r=old?await db.from("realms").update(patch).eq("project_id",args.project_id).eq("id",args.realm_id).eq("updated_at",args.expected_updated_at!).select("*").maybeSingle():await db.from("realms").insert({project_id:args.project_id,id:args.realm_id,...patch}).select("*").single();
  if(r.error||!r.data)fail("Realm changed or could not be saved.");
  return reply({realm:r.data});
 }
});
const typeKey=z.string().trim().min(1).max(80).regex(/^[a-z][a-z0-9_]*$/);
const fieldList=z.array(z.string().trim().min(1).max(100).regex(/^[^\r\n\x00-\x1f]+$/)).max(60).refine(v=>new Set(v.map(s=>s.normalize("NFKC").toLowerCase())).size===v.length,"Use distinct field names.");
const customDefinition=z.object({key:typeKey,label:title,category:z.enum(LORE_CATEGORIES),fields:fieldList}).strict();
const customSnapshot=z.object({key:z.string(),label:z.string(),category:z.string(),fields:z.array(z.string())}).strict();
export function pgTextArray(values:readonly string[]){return "{"+values.map(v=>'"'+v.replace(/\\/g,"\\\\").replace(/"/g,'\\"')+'"').join(",")+"}";}
function matchesSnapshot(actual:Record<string,unknown>,expected:Record<string,unknown>){return Object.entries(expected).every(([key,value])=>JSON.stringify(actual[key])===JSON.stringify(value));}
export const saveCustomType=defineAppTool({
 name:"save_owned_custom_lore_type",title:"Create or edit a custom lore category",description:"Owner administrator only. Create a stable custom type, or update its label, category and suggested fields using the complete previously read definition. Existing type keys and all lore entry values are retained. Built-in types cannot be shadowed; protected specialist properties cannot be declared as generic fields.",
 enabled,annotations:EDIT,inputSchema:{...world,type_id:recordId,expected:customSnapshot.nullable(),definition:customDefinition},
 handler:async(args,ctx)=>{
  const db=await openOwnedWorld(ctx,args.project_id),next=args.definition;
  if(BUILTIN_TYPES.some(t=>t.key===next.key))fail("A custom type cannot shadow a built-in lore type.");
  const r=await db.from("lore_types").select("id,key,label,category,fields").eq("project_id",args.project_id).eq("id",args.type_id).maybeSingle();
  if(r.error)fail("Could not inspect custom type.");
  const old=r.data;
  if(args.expected===null){if(old)fail("Custom type already exists. Read its current definition.");}
  else if(!old||!matchesSnapshot(old,args.expected))fail("Custom type changed. Read the current definition.");
  if(old&&old.key!==next.key)fail("Existing custom lore type keys cannot be changed.");
  validateFacts(next.fields.filter(field=>!old?.fields.includes(field)).map(key=>({key,value:""})));
  const duplicate=await db.from("lore_types").select("id").eq("project_id",args.project_id).eq("key",next.key).neq("id",args.type_id).limit(1);
  if(duplicate.error||!duplicate.data)fail("Could not verify custom type key.");
  if(duplicate.data.length)fail("This custom lore type key is already in use.");
  const saved=old?await db.from("lore_types").update({label:next.label,category:next.category,fields:next.fields}).eq("project_id",args.project_id).eq("id",args.type_id).eq("key",old.key).eq("label",old.label).eq("category",old.category).filter("fields","eq",pgTextArray(old.fields)).select("id,key,label,category,fields").maybeSingle():await db.from("lore_types").insert({id:args.type_id,project_id:args.project_id,...next}).select("id,key,label,category,fields").single();
  if(saved.error||!saved.data)fail("Custom lore type changed or could not be saved.");
  return reply({lore_type:saved.data});
 }
});
const eraFields=z.object({name:title,start_year:year,end_year:year.nullable(),calendar_id:recordId.nullable(),color:z.string().regex(/^#[0-9a-f]{6}$/i),description:z.string().max(4000).nullable()}).strict();
const eraSnapshot=z.object({name:z.string(),start_year:year,end_year:year.nullable(),calendar_id:recordId.nullable(),color:z.string(),description:z.string().nullable()}).strict();
const eraColumns="id,name,start_year,end_year,calendar_id,color,description" as const;
async function era(db:Db,p:string,id:string){
 const r=await db.from("eras").select(eraColumns).eq("project_id",p).eq("id",id).maybeSingle();
 if(r.error)fail("Could not inspect era.");return r.data;
}
export const saveEra=defineAppTool({
 name:"save_owned_timeline_era",title:"Create or edit a fictional historical era",description:"Owner administrator only. Save one named historical era, its fictional year range, colour, description and optional same-world calendar. Null expected snapshot creates a new stable ID. Updates compare every saved field because eras have no updated_at column.",
 enabled,annotations:EDIT,inputSchema:{...world,era_id:recordId,expected:eraSnapshot.nullable(),era:eraFields},
 handler:async(args,ctx)=>{
  const db=await openOwnedWorld(ctx,args.project_id),next=args.era,old=await era(db,args.project_id,args.era_id);
  if(args.expected===null){if(old)fail("Era already exists. Read its current definition.");}
  else if(!old||!matchesSnapshot(old,args.expected))fail("Era changed. Read its current definition.");
  const issue=validateEra(next.name,next.start_year,next.end_year);if(issue)fail(issue);
  if(next.calendar_id){
   const r=await db.from("calendars").select("id").eq("project_id",args.project_id).eq("id",next.calendar_id).maybeSingle();
   if(r.error||!r.data)fail("Calendar must belong to this world.");
  }
  if(!old){
   const r=await db.from("eras").insert({project_id:args.project_id,id:args.era_id,...next}).select(eraColumns).single();
   if(r.error||!r.data)fail("Era could not be created.");
   return reply({era:r.data});
  }
  let q=db.from("eras").update(next).eq("project_id",args.project_id).eq("id",args.era_id);
  for(const key of ["name","start_year","end_year","calendar_id","color","description"] as const){const value=old[key];q=value===null?q.is(key,null):q.eq(key,value);}
  const r=await q.select(eraColumns).maybeSingle();
  if(r.error||!r.data)fail("Era changed or could not be saved.");
  return reply({era:r.data});
 }
});
export const removeEra=defineAppTool({
 name:"delete_owned_timeline_era",title:"Delete one explicitly approved fictional era",description:"Destructive. Owner administrator only. Remove a single exact era using its full current snapshot. Does not delete dated lore, calendar or chapter records. No bulk deletion.",
 enabled,annotations:EDIT,inputSchema:{...world,era_id:recordId,expected:eraSnapshot,approval:z.literal("delete_one_timeline_era")},
 handler:async(args,ctx)=>{
  const db=await openOwnedWorld(ctx,args.project_id),old=await era(db,args.project_id,args.era_id);
  if(args.approval!=="delete_one_timeline_era"||!old||!matchesSnapshot(old,args.expected))fail("Explicit approval and the current era definition are required.");
  let q=db.from("eras").delete().eq("project_id",args.project_id).eq("id",args.era_id);
  for(const key of ["name","start_year","end_year","calendar_id","color","description"] as const){const value=old[key];q=value===null?q.is(key,null):q.eq(key,value);}
  const r=await q.select("id").maybeSingle();
  if(r.error||!r.data)fail("Era changed or was not removed.");
  return reply({era_id:r.data.id,deleted:true});
 }
});
const relationshipSnapshot=z.object({source_id:recordId,target_id:recordId,rel_type:z.string(),notes:z.string().nullable(),valid_from:year.nullable(),valid_to:year.nullable()}).strict();
export const removeRelationship=defineAppTool({
 name:"delete_owned_lore_relationship",title:"Remove one explicitly approved lore relationship",description:"Destructive. Owner administrator only. Remove exactly one relationship with matching endpoints, type, notes and validity years. Linked entries are not deleted. May affect family trees, geography or derived context; review the consequence before approval.",
 enabled,annotations:EDIT,inputSchema:{...world,relationship_id:recordId,expected:relationshipSnapshot,approval:z.literal("delete_one_lore_relationship")},
 handler:async(args,ctx)=>{
  const db=await openOwnedWorld(ctx,args.project_id),r=await db.from("entity_relationships").select("id,source_id,target_id,rel_type,notes,valid_from,valid_to").eq("project_id",args.project_id).eq("id",args.relationship_id).maybeSingle();
  if(r.error||!r.data)fail("Relationship unavailable in this world.");
  if(args.approval!=="delete_one_lore_relationship"||!matchesSnapshot(r.data,args.expected))fail("Explicit approval and current relationship snapshot are required.");
  let q=db.from("entity_relationships").delete().eq("project_id",args.project_id).eq("id",args.relationship_id);
  for(const key of ["source_id","target_id","rel_type","notes","valid_from","valid_to"] as const){const value=r.data[key];q=value===null?q.is(key,null):q.eq(key,value);}
  const saved=await q.select("id").maybeSingle();
  if(saved.error||!saved.data)fail("Relationship changed or was not removed.");
  return reply({relationship_id:saved.data.id,deleted:true});
 }
});
export const worldAdministrationTools=[inspectCollaborators,createWorldInvite,manageWorldInvite,changeWorldMember,saveRealm,saveCustomType,saveEra,removeEra,removeRelationship];
