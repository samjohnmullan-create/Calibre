import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

import { projectInput, reviewInput } from "./lore-review-input";
import type {JSONContent} from "@tiptap/react";
import {reviewSnapshot} from "@/lib/ek/review-queue";
import {loreProperties} from "@/lib/ek/visual-lore";
import {characterStoryText} from "@/lib/ek/character-draft";

async function checkEditor(supabase: SupabaseClient<Database>, projectId: string) {
  const { data, error } = await supabase.rpc("can_edit_project", { _project: projectId });
  return !error && data === true;
}

export const reviewLore = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(reviewInput)
  .handler(async ({ data, context }) => {
    if (!await checkEditor(context.supabase, data.projectId)) {
      return { ok: false as const, error: "Only world editors can review lore." };
    }
    const { data: source, error } = await context.supabase.from("lore_entries")
      .select("id,name,type,summary,body,body_text,properties,updated_at,tags").eq("project_id", data.projectId).eq("id", data.entryId).maybeSingle();
    if (!source || error) return { ok: false as const, error: "This lore entry could not be read." };
    if (source.type !== data.type) return { ok: false as const, error: "Save the entry type before reviewing." };

    if(data.reviewAll){
      const saved={name:source.name,type:source.type,summary:source.summary,body:source.body as JSONContent|null,properties:loreProperties(source.properties),tags:source.tags??[]};
      if(await reviewSnapshot(saved)!==data.snapshot)return {ok:false as const,error:"Save and reload this entry before reviewing; the saved version differs from the editor."};
      data={...data,name:saved.name,summary:saved.summary??"",text:saved.body?characterStoryText(saved.body):source.body_text??"",properties:[],scope:data.scope==="full"&&JSON.stringify(saved.body).includes('"type":"secret"')?"facts":data.scope};
    }
    const { startLoreReviewJob } = await import("./lore-review-runner.server");
    const { prepareLoreReview, executePreparedLoreReview } = await import("./lore-review-prepared.server");
    const { projectId, entryId, name, snapshot } = data;
    if (process.env.CALIBRE_DURABLE_LORE_REVIEWS === "1") {
      const prepared = await prepareLoreReview(data, context, source.properties);
      if (!prepared.ok) return prepared;
      const { startDurableLoreReview } = await import("./durable-lore-review.server");
      return startDurableLoreReview(context.userId, { projectId, entryId, name, snapshot }, prepared.payload);
    }
    return startLoreReviewJob(context.userId, { projectId, entryId, name, snapshot }, async (mode) => {
      const prepared = await prepareLoreReview(data, context, source.properties);
      return prepared.ok ? executePreparedLoreReview(prepared.payload, mode) : prepared;
    });
  });

export const listLoreReviews = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(projectInput)
  .handler(async ({ data, context }) => {
    if (!await checkEditor(context.supabase, data.projectId)) return [];
    const { listLoreReviewJobs } = await import("./lore-review-runner.server");
    const jobs = await listLoreReviewJobs(context.userId, data.projectId);
    if (!jobs.length) return jobs;
    const entries = await context.supabase.from("lore_entries").select("id,name")
      .eq("project_id", data.projectId).in("id", jobs.map((job) => job.entryId));
    if (entries.error) throw new Error("Spark reviews could not be loaded.");
    const names = new Map(entries.data.map((entry) => [entry.id, entry.name]));
    return jobs.flatMap((job) => {
      const name = names.get(job.entryId);
      return name === undefined ? [] : [{ ...job, name }];
    });
  });

export const discardLoreReview = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(projectInput.extend({ id: z.string().uuid() }))
  .handler(async ({ data, context }) => {
    if (!await checkEditor(context.supabase, data.projectId)) return false;
    const { loreReviewJobs } = await import("./lore-review-jobs.server");
    return loreReviewJobs().clear(context.userId, data.projectId, data.id);
  });


/** No model call or charge during approval. Read the original ready job, recheck its
 * complete entry snapshot and connected context, and compile only checked targets.
 * The editor uses the returned row version for its optimistic write. */
export const validateReviewedChanges=createServerFn({method:"POST"}).middleware([requireSupabaseAuth])
 .inputValidator(projectInput.extend({entryId:z.string().uuid(),jobId:z.string().uuid(),selected:z.array(z.string().max(620)).max(600)}))
 .handler(async({data,context})=>{
  if(!await checkEditor(context.supabase,data.projectId))return {ok:false as const,error:"Only world editors can apply Spark changes."};
  try{
   const {loreReviewJobs}=await import("./lore-review-jobs.server");
   const job=(await loreReviewJobs().list(context.userId,data.projectId)).find(j=>j.id===data.jobId&&j.entryId===data.entryId&&j.status==="ready");
   if(!job?.review?.contextSnapshot)return {ok:false as const,error:"The original specialist review is no longer available."};
   const {data:row,error}=await context.supabase.from("lore_entries").select("name,type,summary,properties,body,updated_at,tags").eq("project_id",data.projectId).eq("id",data.entryId).single();
   if(error||!row)throw Error("The reviewed entry is unavailable.");
   const subject={name:row.name,type:row.type,summary:row.summary,properties:loreProperties(row.properties),body:row.body as JSONContent|null,tags:row.tags??[]};
   if(await reviewSnapshot(subject)!==job.snapshot)throw Error("The saved entry changed. Run a fresh review.");
   const {loadSpecialistReviewContext}=await import("./lore-review-prepared.server");
   const contextData=await loadSpecialistReviewContext(context.supabase,data.projectId,data.entryId,subject);
   if(contextData.snapshot!==job.review.contextSnapshot)throw Error("Relevant world data changed after the review. Run a fresh review.");
   const choices=new Set(data.selected),available=job.review.changes??[];
   if(data.selected.some(id=>!available.some(c=>c.id===id)))throw Error("A selected change is not in the original review.");
   const {applySpecialistChanges}=await import("@/lib/ek/specialist-review");
   const {isExtraReviewChange,applyReviewExtras}=await import("@/lib/ek/review-extras");
   const chosen=available.filter(c=>choices.has(c.id));
   const properties=applySpecialistChanges(subject,contextData.ctx,chosen.filter(c=>!isExtraReviewChange(c)));
   const next=applyReviewExtras(subject,contextData.ctx,properties,subject.tags,chosen.filter(isExtraReviewChange));
   return {ok:true as const,...next,updatedAt:row.updated_at};
  }catch(e){return {ok:false as const,error:e instanceof Error?e.message:"Spark could not validate the selected changes."};}
 });
