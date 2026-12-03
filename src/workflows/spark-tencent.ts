import type { DurableTencentRef } from "@/lib/ek/ai/durable-tencent-jobs.server";

export async function sparkTencentWorkflow(ref:DurableTencentRef) {
  "use workflow";
  await performTencent(ref);
}
async function performTencent(ref:DurableTencentRef) {
  "use step";
  console.info("Spark Tencent step",ref.id);
  const {executeDurableTencentJob}=await import("@/lib/ek/ai/durable-tencent-jobs.server");
  await executeDurableTencentJob(ref);
}
// The provider may have accepted a paid request. Do not automatically replay it.
performTencent.maxRetries=0;
