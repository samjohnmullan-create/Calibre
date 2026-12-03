import { describe, expect, it } from "vitest";
import {
  audioActivityItem, activityPollingInterval, filterActivity, imageActivityItem, imageActivityStatus,
  isActiveImageJob, observeActivity, parseSparkActivity, reviewActivityItem,
  type ImageActivity,
} from "@/lib/ek/spark-activity";

const id = "00000000-0000-4000-8000-000000000003";
const image = (patch: Partial<ImageActivity> = {}): ImageActivity => ({
  id, entryId: "entry", name: "Silverwood", model: "realvisxl",
  createdAt: 100, status: "queued", error: null, ...patch,
});

describe("Spark Activity reliability", () => {
  it("preserves the requested artwork ID and rejects invalid or unrelated IDs", () => {
    expect(parseSparkActivity({spark:"artwork",sparkJob:id})).toEqual({spark:"artwork",sparkJob:id});
    expect(parseSparkActivity({spark:"artwork",sparkJob:"not a job"}).sparkJob).toBeUndefined();
    expect(parseSparkActivity({spark:"token",sparkJob:id})).toEqual({spark:"token"});
    expect(parseSparkActivity({spark:"reference-sheet",sparkJob:id}).sparkJob).toBe(id);
    expect(parseSparkActivity({spark:"unknown",sparkJob:id})).toEqual({});
  });
  it("distinguishes active uncertain submissions, expired history and completed results", () => {
    expect(imageActivityItem(image({status:"unknown"}))).toMatchObject({group:"Active",uncertain:true,status:"Awaiting confirmation"});
    expect(imageActivityItem(image({status:"completed",error:"old error"}))).toMatchObject({group:"Ready",error:null});
    expect(imageActivityItem(image({status:"expired"}))).toMatchObject({group:"Failed",status:"Expired"});
    expect(isActiveImageJob("expired")).toBe(false);
    expect(isActiveImageJob("unknown")).toBe(true);
    expect(imageActivityStatus("unrecognised")).toBe("Status unavailable");
  });
  it("continues polling active jobs while the Activity dialog is closed", () => {
    expect(activityPollingInterval(true,false)).toBe(8000);
    expect(activityPollingInterval(true,true)).toBe(8000);
    expect(activityPollingInterval(false,false)).toBe(60000);
    expect(activityPollingInterval(false,true)).toBe(30000);
  });
  it("notifies only an observed active attempt transitioning to a result", () => {
    const pending=imageActivityItem(image());
    const done=imageActivityItem(image({status:"completed"}));
    const initial=observeActivity(undefined,[pending]);
    expect(initial.completed).toEqual([]);
    const next=observeActivity(initial.next,[done]);
    expect(next.completed).toEqual([done]);
    expect(observeActivity(next.next,[done]).completed).toEqual([]);
    expect(observeActivity(undefined,[done]).completed).toEqual([]);
  });
  it("does not misinterpret disappearance or a replacement attempt as completion", () => {
    const active=imageActivityItem(image());
    const first=observeActivity(undefined,[active]);
    expect(observeActivity(first.next,[]).failed).toEqual([]);
    expect(observeActivity(first.next,[imageActivityItem(image({createdAt:200,status:"failed"}))]).failed).toEqual([]);
    const failed=imageActivityItem(image({status:"failed"}));
    expect(observeActivity(first.next,[failed]).failed).toEqual([failed]);
  });
  it("keeps review and image jobs with the same ID distinct and supports search", () => {
    const ready=reviewActivityItem("review",{id,entryId:"entry",name:"Silverwood",startedAt:200,status:"ready"});
    const active=imageActivityItem(image());
    const items=[ready,active];
    expect(observeActivity(undefined,items).next.size).toBe(2);
    expect(filterActivity(items,"All","")).toEqual([active,ready]);
    expect(filterActivity(items,"Active","silver realvis")).toEqual([active]);
    expect(filterActivity(items,"Ready","silver review")).toEqual([ready]);
    expect(items).toEqual([ready,active]);
  });
});

it("groups audio jobs separately and observes their exact completion",()=>{
 const job={id,chapterId:"chapter",label:"Narration segment",createdAt:"2026-12-04T00:00:00Z",error:null};
 const active=audioActivityItem({...job,status:"queued"}),ready=audioActivityItem({...job,status:"ready"});
 expect(active).toMatchObject({kind:"audio",group:"Active",chapterId:"chapter",entryId:null});
 expect(ready).toMatchObject({group:"Ready",status:"Audio ready"});
 expect(observeActivity(observeActivity(undefined,[active]).next,[ready]).completed).toEqual([ready]);
 expect(filterActivity([ready],"Ready","narration")).toEqual([ready]);
});
