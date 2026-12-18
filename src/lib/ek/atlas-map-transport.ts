/** Keep binary references out of Vercel's 4.5 MB function body limit.
 * Leave headroom for the multipart boundary, encoded field names and stream flag. */
export const ATLAS_REQUEST_BUDGET=4_000_000;
export const ATLAS_REFERENCE_LIMIT=12*1024*1024;
export const ATLAS_CONTEXT_FIELD="context_image";
export const ATLAS_CONTEXT_LIMIT=512*1024;
export const ATLAS_REFERENCE_FIELD="image_upload_id";
export const ATLAS_REFERENCE_BUCKET="project-files";
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function atlasReferencePath(projectId:string,userId:string,uploadId:string):string|null{
 if(![projectId,userId,uploadId].every(v=>uuid.test(v)))return null;
 return projectId+"/atlas-render-inputs/"+userId+"/"+uploadId;
}

/** Conservative byte count, including UTF-8 text and multipart headers.
 * Do not serialise an entire large binary just to measure its size. */
export function atlasRequestBytes(form:FormData){
 const encoder=new TextEncoder();let total=1024;
 form.forEach((v,k)=>{total+=1024+encoder.encode(k).length+
  (typeof v==="string"?encoder.encode(v).length:v.size+encoder.encode(v.name).length+encoder.encode(v.type).length);});
 return total;
}
type Transport={
 upload:(path:string,file:File)=>Promise<void>;
 remove:(path:string)=>Promise<void>;
 fitReference:(file:File,limit:number)=>Promise<File>;
 newId:()=>string;
};
export type PreparedAtlasRequest={form:FormData;cleanup:()=>Promise<void>};

/** Keep the original FormData intact for review/retry/comparison. The large
 * file is unchanged unless it is over the established provider reference cap. */
export async function prepareAtlasRequest(original:FormData,userId:string,transport:Transport):Promise<PreparedAtlasRequest>{
 const form=new FormData();original.forEach((v,k)=>form.append(k,v));
 if(form.has(ATLAS_REFERENCE_FIELD))throw Error("Reopen the Atlas render to prepare a new reference.");
 const images=form.getAll("image");
 if(images.length>1||images.some(v=>typeof v==="string"))throw Error("Choose one valid map reference.");
 let image=images[0] as File|undefined;
 const contexts=form.getAll(ATLAS_CONTEXT_FIELD);
 if(contexts.length>1||contexts.some(v=>typeof v==="string"||!v.size||v.size>ATLAS_CONTEXT_LIMIT)||contexts.length&&!image)throw Error("Choose one valid surrounding map reference.");
 const context=contexts[0] as File|undefined;
 // The server may add a full-size paint stencil (and a separate coast
 // stencil for drawing). Reserve room within the provider's combined cap.
 const limit=(form.get("world_masks")==="1"||form.get("kind")==="draw-land"?7*1024*1024:ATLAS_REFERENCE_LIMIT)-(context?.size??0);
 if(image&&image.size>limit){
  image=await transport.fitReference(image,limit);
  if(!image.size||image.size>limit)throw Error("The map reference is too large. Use a less detailed reference without changing the output size.");
  form.set("image",image);
 }
 const noCleanup=async()=>{};
 if(atlasRequestBytes(form)<=ATLAS_REQUEST_BUDGET)return {form,cleanup:noCleanup};
 const projectId=form.get("project_id"),uploadId=transport.newId();
 const path=typeof projectId==="string"?atlasReferencePath(projectId,userId,uploadId):null;
 if(!image?.size||!path)throw Error("The map request exceeds the upload limit. Shorten the render instructions or reopen the map.");
 // Only the reference ID, never a storage path or a signed URL, enters the request.
 form.delete("image");form.set(ATLAS_REFERENCE_FIELD,uploadId);
 if(atlasRequestBytes(form)>ATLAS_REQUEST_BUDGET)throw Error("The map instructions exceed the request limit. Shorten them before rendering.");
 const cleanup=async()=>{try{await transport.remove(path);}catch{/* The server also removes successfully read inputs. */}};
 try{await transport.upload(path,image);}catch{await cleanup();throw Error("Could not upload the high-resolution map reference. Check your connection and try again.");}
 return {form,cleanup};
}
