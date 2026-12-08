import type {AtlasMapRef} from "@/lib/ek/ai/durable-atlas-map.server";
export async function sparkAtlasFullWorldWorkflow(ref:AtlasMapRef){
 "use workflow";
 if(await planWorld(ref))await drawWorld(ref);
}
async function planWorld(ref:AtlasMapRef){
 "use step";
 const {executeDurableAtlasPlanning}=await import("@/lib/ek/ai/durable-atlas-map.server");
 return executeDurableAtlasPlanning(ref);
}
async function drawWorld(ref:AtlasMapRef){
 "use step";
 const {executeDurableAtlasMap}=await import("@/lib/ek/ai/durable-atlas-map.server");
 await executeDurableAtlasMap(ref);
}
// No automatic replay of paid provider requests.
planWorld.maxRetries=0;
drawWorld.maxRetries=0;
