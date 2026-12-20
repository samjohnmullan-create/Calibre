// @vitest-environment node
import {it,expect,vi} from "vitest";
const mocks=vi.hoisted(()=>({queueAtlasMap:vi.fn(),loadQueuedMapImage:vi.fn(),getAtlasEdit:vi.fn()}));
vi.mock("@/lib/ek/ai/atlas-map-queue.functions",()=>mocks);
vi.mock("@/lib/ek/ai/map-gen-client",()=>mocks);
import {runAtlasEdit,fingerprintEdit} from "@/lib/ek/ai/atlas-edit-client";
it("reopens a matching edit without another paid call and blocks stale geography",async()=>{
 const form=new FormData();form.set("map_id","a");form.set("project_id","p");form.set("render_quality","draft");
 const fingerprint=await fingerprintEdit(form,"saved");
 mocks.getAtlasEdit.mockResolvedValue({edit:{mapId:"a",fingerprint},url:"temp",mime:"image/png",maxBytes:123});
 mocks.loadQueuedMapImage.mockResolvedValue("preview");
 const action={id:"job",label:"Laria",basis:"saved"};
 expect(await runAtlasEdit(form,action)).toBe("preview");
 await expect(runAtlasEdit(form,{...action,basis:"changed"})).rejects.toThrow("same map");
 form.set("render_quality","ultra");
 await expect(runAtlasEdit(form,action)).rejects.toThrow("same map");
 expect(mocks.loadQueuedMapImage).toHaveBeenCalledTimes(1);
 expect(mocks.queueAtlasMap).not.toHaveBeenCalled();
});
