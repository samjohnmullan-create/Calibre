import {createHash} from "node:crypto";
import {z} from "zod";
import type {SupabaseClient} from "@supabase/supabase-js";
import type {AuthContext} from "@lovable.dev/mcp-js";
import {defineAppTool,openOwnedWorld,canWriteLore} from "../access";
import {supabaseForUser} from "../supabase";
import {fail,reply,READ,worldIdArg} from "../common";
import {recordId,EDIT} from "../world-write";
import {documentChunk} from "./owner-workspace";
import {publicationDraft} from "@/lib/ek/open-worlds";

const enabled=({appContext}:{appContext:{canWriteLore:boolean}})=>appContext.canWriteLore;
const visibility=z.enum(["public","link","members"]);
type Visibility=z.infer<typeof visibility>;
const digest=z.string().regex(/^[0-9a-f]{64}$/);
const pagination={char_offset:z.number().int().min(0).default(0),max_chars:z.number().int().min(500).max(24000).default(12000)};
const revision={expected_revision:recordId.nullable()};

/** Bind the existing snapshot digest to the exact audience and publication revision.
 * This is a consistency check, not an authentication secret or authorization grant. */
export function editionReviewDigest(projectId:string,sourceDigest:string,audience:Visibility,currentRevision:string|null){
  return createHash("sha256").update(JSON.stringify(["mcp-open-worlds-v1",projectId,sourceDigest,audience,currentRevision])).digest("hex");
}
async function openPublication(ctx:AuthContext,projectId:string){
  const caller=await openOwnedWorld(ctx,projectId) as unknown as SupabaseClient;
  const userId=ctx.getUserId();if(!userId)fail("Sign in first.");
  const api=await import("@/lib/ek/open-worlds.server");
  // Existing ownerPublication independently checks ownership before accessing
  // the server-only snapshot table. No generic service-role tool is exposed.
  const {db,current}=await api.ownerPublication(caller,userId,projectId);
  return {api,caller,db,current};
}
function summary(view:ReturnType<typeof import("@/lib/ek/open-worlds.server").ownerView>){
  if(!view)return null;
  return {revision:view.revision,visibility:view.visibility,updated_at:view.updatedAt,title:view.draft.title,entry_count:view.draft.entries.length,map_count:view.draft.maps.length};
}
export const accessReport=defineAppTool({
  name:"get_mcp_access_report",title:"Check your authenticated MCP permissions",description:"Report the verified OAuth caller's current administrator role and, optionally, the requested world's actual read, edit and ownership permissions. This is a read-only diagnostic, not a privilege grant. Use the client's tools/list for exact available actions.",
  annotations:READ,inputSchema:{project_id:worldIdArg.optional()},
  handler:async({project_id},ctx)=>{
    const userId=ctx.getUserId();
    if(!userId||!ctx.getToken())fail("Sign in through the OAuth connection first.");
    const admin=await canWriteLore(ctx),db=await supabaseForUser(ctx);
    let world:null|{readable:boolean;owned:boolean;editable:boolean;owner_mcp_tools_available:boolean}=null;
    if(project_id){
      const {data,error}=await db.from("projects").select("id,owner_id").eq("id",project_id).maybeSingle();
      if(error)fail("Could not verify world access.");
      const owned=data?.owner_id===userId;
      let editable=false;
      if(data){
        const result=await db.rpc("can_edit_project",{_project:project_id});
        if(result.error)fail("Could not verify editing permissions.");
        editable=result.data===true;
      }
      world={readable:!!data,owned,editable,owner_mcp_tools_available:admin&&owned};
    }
    return reply({authenticated:true,administrator:admin,world,paid_image_tools:admin&&process.env.CALIBRE_MCP_PAID_GENERATION==="true",paid_audio_tools:admin&&process.env.CALIBRE_MCP_PAID_AUDIO==="true",paid_writing_tools:admin&&process.env.CALIBRE_MCP_PAID_WRITING==="true",note:"This checks the live caller identity and access. Specialist actions also require valid data, feature rollout settings and any required approvals."});
  }
});
export const getPublication=defineAppTool({
  name:"get_owned_publication",title:"Inspect an existing reader edition",description:"Owner administrator only. Read the last saved reader edition and draft, or its status, using bounded JSON chunks. The saved edition is a frozen snapshot; the current public reader may withhold sources that have become unavailable. Only request the reader path when the owner explicitly asks for the sharing link. Link-only paths are bearer secrets.",
  enabled,annotations:READ,inputSchema:{project_id:worldIdArg,section:z.enum(["status","draft","reader"]).default("status"),include_reader_path:z.boolean().default(false),...pagination},
  handler:async(args,ctx)=>{
    const {api,current}=await openPublication(ctx,args.project_id),view=api.ownerView(current);
    if(!view)return reply({publication:null,section:args.section});
    const path=args.include_reader_path&&view.visibility!=="private"?"/world/"+view.code:null;
    const details=args.section==="status"?{}:documentChunk(view[args.section],args.char_offset,args.max_chars);
    return reply({publication:summary(view),reader_path:path,section_name:args.section,...details});
  }
});
export const previewPublication=defineAppTool({
  name:"preview_reader_edition",title:"Review an exact proposed reader edition",description:"Owner administrator only. Prepare a proposed Open Worlds reader edition without publishing it. Explicitly select each canonical non-secret entry, exact reader excerpt and map. Review all reader JSON pages and inspect each selected map's original image for printed spoilers using existing map image tools. Spoiler labels are presentation only. Return a digest bound to the current revision and chosen audience.",
  enabled,annotations:READ,inputSchema:{project_id:worldIdArg,draft:publicationDraft,visibility,...pagination},
  handler:async(args,ctx)=>{
    const {api,caller,current}=await openPublication(ctx,args.project_id);
    const p=await api.preparePublication(caller,args.project_id,args.draft),rev=current?.revision??null;
    return reply({expected_revision:rev,visibility:args.visibility,source_digest:p.digest,review_digest:editionReviewDigest(args.project_id,p.digest,args.visibility,rev),map_review_ids:args.draft.maps.map(m=>m.id),...documentChunk(p.reader,args.char_offset,args.max_chars),warnings:["Review every excerpt before approval. Private lore is never copied automatically, but manually supplied text can contain spoilers.","Inspect selected map image bytes; printed spoilers are not removed by the publication filter.","Public editions appear in the directory; link editions are accessible to anyone holding the bearer link; members editions require existing membership."]});
  }
});
export const publishEdition=defineAppTool({
  name:"publish_reviewed_reader_edition",title:"Publish a specifically approved reader edition",description:"External publication. Owner administrator only. Publish the exact previously reviewed draft and audience, using its source digest, audience-bound review digest and expected current revision. Obtain explicit user approval for this exact release and visibility, including all selected map artwork and spoiler excerpts. Do not infer consent from general MCP access or ordinary editing. No automatic publish or link distribution.",
  enabled,annotations:{...EDIT,openWorldHint:true},inputSchema:{project_id:worldIdArg,draft:publicationDraft,visibility,...revision,source_digest:digest,review_digest:digest,approval:z.literal("publish_reviewed_edition"),reviewed_map_artwork:z.boolean()},
  handler:async(args,ctx)=>{
    const {api,caller,current}=await openPublication(ctx,args.project_id);
    if(args.approval!=="publish_reviewed_edition")fail("Explicit publication approval is required.");
    if((current?.revision??null)!==args.expected_revision)fail("Publication changed. Prepare and review a new edition.");
    if(args.draft.maps.length&&!args.reviewed_map_artwork)fail("Review every selected map image before publishing.");
    if(args.review_digest!==editionReviewDigest(args.project_id,args.source_digest,args.visibility,args.expected_revision))fail("The audience or reviewed publication revision changed. Prepare a new preview.");
    // savePublication independently recomputes the selected content and map byte
    // hashes and checks the database revision before changing public visibility.
    const view=await api.savePublication(caller,args.project_id,current,args.draft,args.visibility,args.source_digest,args.expected_revision);
    if(!view)fail("Could not confirm publication.");
    return reply({published:true,publication:summary(view),note:"The edition is published. Retrieve its reader path only if the owner asks for it."});
  }
});
export const unpublishEdition=defineAppTool({
  name:"unpublish_reader_edition",title:"Make an existing reader edition private",description:"Owner administrator only. With explicit user approval and current revision, unpublish the edition and revoke its old reader link. Previously delivered copies cannot be recalled. Does not delete the working world or alter collaborator memberships.",
  enabled,annotations:{...EDIT,openWorldHint:true},inputSchema:{project_id:worldIdArg,expected_revision:recordId,approval:z.literal("unpublish_reader_edition")},
  handler:async(args,ctx)=>{
    const {api,db,current}=await openPublication(ctx,args.project_id);
    if(args.approval!=="unpublish_reader_edition")fail("Explicit unpublication approval required.");
    if(!current||current.revision!==args.expected_revision)fail("Publication changed. Read its current revision.");
    const view=await api.changePublication(db,current,args.expected_revision,"private");
    return reply({publication:summary(view),unpublished:true,old_link_revoked:true});
  }
});
export const rotateEditionLink=defineAppTool({
  name:"rotate_reader_edition_link",title:"Revoke the previous reader link",description:"Owner administrator only. With explicit approval, rotate the reader code for the exact current published edition. Existing public/link access to the old URL is revoked; visibility and content are otherwise unchanged. No link is distributed automatically.",
  enabled,annotations:{...EDIT,openWorldHint:true},inputSchema:{project_id:worldIdArg,expected_revision:recordId,approval:z.literal("rotate_reader_edition_link")},
  handler:async(args,ctx)=>{
    const {api,db,current}=await openPublication(ctx,args.project_id);
    if(args.approval!=="rotate_reader_edition_link")fail("Explicit link rotation approval required.");
    if(!current||current.revision!==args.expected_revision||current.visibility==="private")fail("Published edition unavailable or changed. Read its current revision.");
    const view=await api.changePublication(db,current,args.expected_revision,"rotate");
    return reply({publication:summary(view),old_link_revoked:true});
  }
});
export const publicationTools=[getPublication,previewPublication,publishEdition,unpublishEdition,rotateEditionLink];
export const accessPublicationTools=[accessReport,...publicationTools];
