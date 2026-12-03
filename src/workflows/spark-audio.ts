import type {DurableAudioRef} from "@/lib/ek/ai/durable-audio-worker.server";
export async function sparkAudioWorkflow(ref:DurableAudioRef){
 "use workflow";
 await performAudio(ref);
}
async function performAudio(ref:DurableAudioRef){
 "use step";
 const {runAudioJob}=await import("@/lib/ek/ai/durable-audio.server");
 await runAudioJob(ref);
}
// Never replay a potentially accepted paid provider request.
performAudio.maxRetries=0;

export async function sparkAudioSceneWorkflow(refs:DurableAudioRef[]){
 "use workflow";
 for(const ref of refs)await performAudio(ref);
}
