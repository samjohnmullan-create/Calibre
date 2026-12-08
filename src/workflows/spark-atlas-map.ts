import type {AtlasMapRef} from "@/lib/ek/ai/durable-atlas-map.server";
export async function sparkAtlasMapWorkflow(ref:AtlasMapRef){
 "use workflow";
 await renderMap(ref);
}
async function renderMap(ref:AtlasMapRef){
 "use step";
 const {executeDurableAtlasMap}=await import("@/lib/ek/ai/durable-atlas-map.server");
 await executeDurableAtlasMap(ref);
}
renderMap.maxRetries=0;
