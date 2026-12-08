import type {SupabaseClient} from "@supabase/supabase-js";
import {guidedDraftSchema,type GuidedDraft,type GuidedRevision,type GuidedHistory} from "../atlas-guided-draft";
const TABLE="calibre_atlas_layer_draft_revisions";
type Scope={userId:string;projectId:string};
async function admin(){return (await import("@/integrations/supabase/client.server")).supabaseAdmin as unknown as SupabaseClient;}
function parse(row:{revision:number;created_at:string;payload:unknown},scope:Scope):GuidedRevision{
 const draft=guidedDraftSchema.parse(row.payload);
 if(draft.request.projectId!==scope.projectId)throw Error("Saved draft scope is invalid.");
 return {revision:row.revision,createdAt:row.created_at,draft};
}
export async function readGuidedRevision(scope:Scope,revision?:number):Promise<GuidedRevision|null>{
 const db=await admin();
 let q=db.from(TABLE).select("revision,created_at,payload").eq("project_id",scope.projectId).eq("user_id",scope.userId);
 if(revision!==undefined)q=q.eq("revision",revision);
 const {data,error}=await q.order("revision",{ascending:false}).limit(1).maybeSingle();
 if(error)throw Error("Could not read the saved Atlas draft. Retry before changing it.");
 return data?parse(data,scope):null;
}
export async function readGuidedHistory(scope:Scope):Promise<GuidedHistory[]>{
 const db=await admin();
 const {data,error}=await db.from(TABLE).select("revision,created_at,payload").eq("project_id",scope.projectId).eq("user_id",scope.userId).order("revision",{ascending:false}).limit(12);
 if(error)throw Error("Could not read Atlas revision history.");
 return (data??[]).map(row=>{const {revision,createdAt,draft}=parse(row,scope);return {revision,createdAt,coastlineLocked:draft.coastlineLocked,physical:!!draft.physical,approved:draft.approved.length,planning:!!draft.planning};});
}
/** Append-only storage. A unique primary key is the compare-and-swap:
 * concurrent writers for the same expected revision cannot both succeed.
 * Never update/delete an existing revision or infer missing data from a failed read. */
export async function appendGuidedRevision(scope:Scope,expected:number,next:GuidedDraft):Promise<GuidedRevision>{
 const payload=guidedDraftSchema.parse(next);
 if(payload.request.projectId!==scope.projectId)throw Error("Draft belongs to another project.");
 const current=await readGuidedRevision(scope);
 if((current?.revision??0)!==expected)throw Error("Draft changed in another tab or device. Refresh before saving.");
 const db=await admin();
 const {data,error}=await db.from(TABLE).insert({project_id:scope.projectId,user_id:scope.userId,revision:expected+1,payload}).select("revision,created_at,payload").single();
 if(error?.code==="23505")throw Error("Draft changed in another tab or device. Refresh before saving.");
 if(error||!data)throw Error("Atlas could not save this revision. Earlier revisions have been retained.");
 return parse(data,scope);
}
