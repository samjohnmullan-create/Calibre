import type {ProceduralCoastlineSettings} from "./procedural-coastlines";
import type {generateNaturalCoastlines} from "./natural-coastlines";
export function generateNaturalCoastlinesAsync(settings:ProceduralCoastlineSettings):Promise<ReturnType<typeof generateNaturalCoastlines>>{
 return new Promise((resolve,reject)=>{
  let worker:Worker;
  try{worker=new Worker(new URL("./natural-coastline.worker.ts",import.meta.url),{type:"module"});}
  catch{reject(Error("This browser could not start the natural geography worker. Try the structured continent option."));return;}
  const cleanup=()=>{clearTimeout(timeout);worker.terminate();};
  const timeout=setTimeout(()=>{cleanup();reject(Error("Natural geography did not finish within the preview limit. Try another seed or less extreme settings."));},45000);
  worker.onmessage=event=>{cleanup();const r=event.data;if(r?.ok)resolve(r.result);else reject(Error(r?.error??"Natural geography failed."));};
  worker.onerror=()=>{cleanup();reject(Error("Natural geography worker failed. Try another seed."));};
  worker.postMessage(settings);
 });
}
