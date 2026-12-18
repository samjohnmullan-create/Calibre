// @vitest-environment node
import {expect,it,vi} from "vitest";
import {ATLAS_CONTEXT_FIELD,ATLAS_CONTEXT_LIMIT,ATLAS_REFERENCE_LIMIT,ATLAS_REQUEST_BUDGET,ATLAS_REFERENCE_FIELD,atlasReferencePath,atlasRequestBytes,prepareAtlasRequest} from "@/lib/ek/atlas-map-transport";
const project="00000000-0000-4000-8000-000000000001",user="00000000-0000-4000-8000-000000000002",id="00000000-0000-4000-8000-000000000003";
const path=atlasReferencePath(project,user,id)!;
const request=(size:number)=>{
 const form=new FormData();form.set("project_id",project);form.set("kind","region");form.set("size","2048x3072");form.set("crop",JSON.stringify({x0:.3,y0:.4,x1:.7,y1:.8}));form.set("zone_brief","Keep mountain and river positions.");
 const file=new File([new Uint8Array(size)],"guide.png",{type:"image/png"});form.append("image",file);return {form,file};
};
const transport=()=>({upload:vi.fn(async()=>{}),remove:vi.fn(async()=>{}),newId:()=>id,fitReference:vi.fn(async(f:File,_limit:number)=>f)});

it("uploads a large 4K-quality guide directly and retains the original bytes, frame, instructions and output size",async()=>{
 const {form,file}=request(7_500_000),tx=transport(),p=await prepareAtlasRequest(form,user,tx);
 expect(atlasRequestBytes(form)).toBeGreaterThan(4_500_000);
 expect(atlasRequestBytes(p.form)).toBeLessThan(ATLAS_REQUEST_BUDGET);
 const body=await new Request("https://example.invalid/generate",{method:"POST",body:p.form}).arrayBuffer();
 expect(body.byteLength).toBeLessThan(ATLAS_REQUEST_BUDGET);
 expect(p.form.get("image")).toBeNull();expect(p.form.get(ATLAS_REFERENCE_FIELD)).toBe(id);
 expect(p.form.get("size")).toBe("2048x3072");expect(p.form.get("crop")).toBe(form.get("crop"));expect(p.form.get("zone_brief")).toBe(form.get("zone_brief"));
 expect(tx.upload).toHaveBeenCalledExactlyOnceWith(path,file);
 expect(tx.fitReference).not.toHaveBeenCalled();
 expect(form.get("image")).toEqual(file);expect(form.has(ATLAS_REFERENCE_FIELD)).toBe(false);
 await p.cleanup();expect(tx.remove).toHaveBeenCalledExactlyOnceWith(path);
});
it("keeps a small reference inline, without temporary storage",async()=>{
 const {form,file}=request(100_000),tx=transport(),p=await prepareAtlasRequest(form,user,tx);
 expect(p.form.get("image")).toEqual(file);expect(tx.upload).not.toHaveBeenCalled();await p.cleanup();expect(tx.remove).not.toHaveBeenCalled();
});
it("accounts for UTF-8 metadata and fits only references exceeding the renderer limit",async()=>{
 const {form}=request(ATLAS_REFERENCE_LIMIT+1);
 const tx=transport(),file=new File([new Uint8Array(8_000_000)],"same-size.webp",{type:"image/webp"});
 tx.fitReference.mockResolvedValue(file);form.set("brief","🌳".repeat(10_000));
 const p=await prepareAtlasRequest(form,user,tx);
 expect(tx.fitReference).toHaveBeenCalledExactlyOnceWith(form.get("image"),ATLAS_REFERENCE_LIMIT);expect(tx.upload).toHaveBeenCalledExactlyOnceWith(path,file);
 expect(p.form.get("size")).toBe("2048x3072");
});
it("rejects invalid paths, mixed upload fields, enormous metadata and unusable provider references before submitting",async()=>{
 expect(atlasReferencePath(project,user,"../../secret")).toBeNull();
 expect(atlasReferencePath(project,"another/folder",id)).toBeNull();
 const tx=transport(),{form}=request(7_000_000);
 form.set(ATLAS_REFERENCE_FIELD,id);
 await expect(prepareAtlasRequest(form,user,tx)).rejects.toThrow("new reference");
 form.delete(ATLAS_REFERENCE_FIELD);form.set("brief","🌳".repeat(1_100_000));
 await expect(prepareAtlasRequest(form,user,tx)).rejects.toThrow("instructions exceed");
 await expect(prepareAtlasRequest(request(ATLAS_REFERENCE_LIMIT+1).form,user,tx)).rejects.toThrow("too large");
 expect(tx.upload).not.toHaveBeenCalled();
});
it("does not leave a possibly uploaded reference when the upload fails",async()=>{
 const tx=transport();tx.upload.mockRejectedValue(Error("network"));
 await expect(prepareAtlasRequest(request(7_500_000).form,user,tx)).rejects.toThrow("Could not upload");
 expect(tx.remove).toHaveBeenCalledExactlyOnceWith(path);
});

it("reserves provider space for server-generated paint and coast masks without reducing output dimensions",async()=>{
 const {form}=request(9_000_000),tx=transport();form.set("world_masks","1");
 const smaller=new File([new Uint8Array(6_500_000)],"guide.webp",{type:"image/webp"});
 tx.fitReference.mockResolvedValueOnce(smaller);
 const p=await prepareAtlasRequest(form,user,tx);
 expect(tx.fitReference).toHaveBeenCalledExactlyOnceWith(form.get("image"),7*1024*1024);
 expect(p.form.get("size")).toBe("2048x3072");expect(tx.upload).toHaveBeenCalledExactlyOnceWith(path,smaller);
});

it("keeps the overview separate while staging a large target image",async()=>{
 const {form,file}=request(7_500_000),tx=transport();
 const overview=new File([new Uint8Array(320_000)],"overview.jpg",{type:"image/jpeg"});
 form.set(ATLAS_CONTEXT_FIELD,overview);
 const p=await prepareAtlasRequest(form,user,tx);
 expect(atlasRequestBytes(p.form)).toBeLessThan(ATLAS_REQUEST_BUDGET);
 expect(p.form.get(ATLAS_CONTEXT_FIELD)).toEqual(overview);
 expect(p.form.get("image")).toBeNull();
 expect(tx.upload).toHaveBeenCalledExactlyOnceWith(path,file);
 expect(p.form.get("crop")).toBe(form.get("crop"));
 expect(form.get("image")).toEqual(file);
});
it("budgets the separate context and rejects oversized or duplicate references",async()=>{
 const {form}=request(8_000_000),tx=transport();
 form.set("world_masks","1");
 const overview=new File([new Uint8Array(250_000)],"overview.jpg",{type:"image/jpeg"});
 form.set(ATLAS_CONTEXT_FIELD,overview);
 tx.fitReference.mockResolvedValueOnce(new File([new Uint8Array(6_000_000)],"target.webp",{type:"image/webp"}));
 await prepareAtlasRequest(form,user,tx);
 expect(tx.fitReference).toHaveBeenCalledExactlyOnceWith(form.get("image"),7*1024*1024-overview.size);
 form.append(ATLAS_CONTEXT_FIELD,overview);
 await expect(prepareAtlasRequest(form,user,tx)).rejects.toThrow("surrounding map reference");
 form.set(ATLAS_CONTEXT_FIELD,new File([new Uint8Array(ATLAS_CONTEXT_LIMIT+1)],"too-big.jpg"));
 await expect(prepareAtlasRequest(form,user,tx)).rejects.toThrow("surrounding map reference");
});
