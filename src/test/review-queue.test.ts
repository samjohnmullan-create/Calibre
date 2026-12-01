import {describe,it,expect,vi} from "vitest";
import {createReviewQueue,reviewSnapshot} from "@/lib/ek/review-queue";
import type {LoreReview} from "@/lib/ek/lore-review";
const result={summary:"reviewed",sections:[],facts:[],mentions:[],entries:[],relationships:[],warnings:[]} satisfies LoreReview;
const input={projectId:"p",entryId:"e",name:"World",snapshot:"original"};
describe("review queue",()=>{
 it("keeps running jobs and completed results across subscriber changes, without double submission",async()=>{
 const q=createReviewQueue();let complete!:(r:{ok:true;review:LoreReview})=>void;
 const run=vi.fn(()=>new Promise<{ok:true;review:LoreReview}>(resolve=>{complete=resolve;}));
 const unsubscribe=q.subscribe(()=>{});
 expect(q.start(input,run)).toBeNull();expect(q.start(input,run)).toContain("already running");
 unsubscribe();await Promise.resolve();complete({ok:true,review:result});
 await vi.waitFor(()=>expect(q.getSnapshot()[0]?.status).toBe("ready"));
 expect(run).toHaveBeenCalledTimes(1);expect(q.getSnapshot()[0].review).toEqual(result);
 expect(q.start(input,run)).toContain("completed");
 });
 it("does not restore results after signing out",async()=>{
 const q=createReviewQueue();let complete!:(r:{ok:true;review:LoreReview})=>void;
 q.start(input,()=>new Promise(resolve=>{complete=resolve;}));await Promise.resolve();q.reset();complete({ok:true,review:result});await Promise.resolve();await Promise.resolve();
 expect(q.getSnapshot()).toHaveLength(0);
 });
 it("detects changed lore but ignores object key order",()=>{
 const a={name:"W",type:"world",summary:"S",properties:[],body:{type:"doc",content:[]}};
 expect(reviewSnapshot(a)).toEqual(reviewSnapshot({...a,body:{content:[],type:"doc"}}));
 expect(reviewSnapshot(a)).not.toEqual(reviewSnapshot({...a,summary:"changed"}));
 });
});
