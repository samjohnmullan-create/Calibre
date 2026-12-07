import {useState} from "react";
import {SparkButton} from "@/components/ek/SparkButton";
import {Button} from "@/components/ui/button";
import {mapCoinActions} from "@/lib/ek/coins";
import {generateMap} from "@/lib/ek/ai/map-gen-client";
import {ATLAS_MAP_TEST_MODELS,supportsAtlasBenchmark,type AtlasMapTestModel} from "@/lib/ek/ai/atlas-map-benchmark";
import {inspectMapImage} from "@/lib/ek/ai/map-image-review";
import {renderPhysicalMap} from "@/lib/ek/ai/geography-reference";
import {isGlobeMapSize} from "@/lib/ek/globe-map-format";
import type {WorldPlan} from "@/lib/ek/world-plan";
type Candidate={src:string;elapsed:number;inspection?:Awaited<ReturnType<typeof inspectMapImage>>;error?:string};
const percent=(v:number|null)=>v===null?"Inconclusive":Math.round(v*100)+"%";
export function AtlasArtworkComparison({form,plan,size,original,active,busy,setBusy,onChoose}:{form:FormData;plan:WorldPlan;size:string;original:string;active:string;busy:boolean;setBusy:(v:boolean)=>void;onChoose:(src:string,physical:boolean)=>void}){
 const [open,setOpen]=useState(false),[running,setRunning]=useState<string|null>(null),[results,setResults]=useState<Partial<Record<AtlasMapTestModel,Candidate>>>({}),[physical,setPhysical]=useState(""),[error,setError]=useState("");
 const supported=supportsAtlasBenchmark(size),globe=isGlobeMapSize(size);
 async function test(id:AtlasMapTestModel){
  if(busy||!supported||results[id])return;
  setBusy(true);setRunning(id);setError("");
  try{
   const request=new FormData();form.forEach((value,key)=>request.append(key,value));request.set("benchmark_model",id);
   const start=performance.now();let src="";
   await generateMap(request,(value,final)=>{if(final)src=value;});
   if(!src)throw Error("The provider did not return a completed map.");
   const elapsed=Math.round((performance.now()-start)/1000);
   try{const inspection=await inspectMapImage(src,plan,globe);setResults(old=>({...old,[id]:{src,elapsed,inspection}}));}
   catch{setResults(old=>({...old,[id]:{src,elapsed,error:"Automatic image inspection was inconclusive."}}));}
  }catch(e){setError(e instanceof Error?e.message:"Map comparison failed.");}
  finally{setRunning(null);setBusy(false);}
 }
 function locked(){
  if(busy)return;setError("");
  try{
   if(physical){onChoose(physical,true);return;}
   const [w,h]=size.split("x").map(Number);
   const src=renderPhysicalMap(plan,w,h,globe).toDataURL("image/png");
   setPhysical(src);onChoose(src,true);
  }catch(e){setError(e instanceof Error?e.message:"Physical rendering failed.");}
 }
 return <section className="space-y-3 rounded-lg border p-3">
  <Button type="button" variant="outline" className="min-h-10 w-full" aria-expanded={open} onClick={()=>setOpen(v=>!v)}>Compare artwork &amp; preserve geography</Button>
  {open&&<>
   <p className="text-xs text-muted-foreground">The original world plan is fixed. The three test candidates use the same physical guide, style and common prompt. The original artwork used the ordinary generation prompt. Each test costs one map generation; no additional world planning.</p>
   <div className="flex flex-wrap gap-2"><Button type="button" size="sm" variant={active===original?"secondary":"outline"} disabled={busy} onClick={()=>onChoose(original,false)}>Original artwork</Button><Button type="button" size="sm" variant={physical&&active===physical?"secondary":"outline"} disabled={busy} onClick={locked}>Use physical terrain map</Button></div>
   <p className="text-xs text-muted-foreground">The physical terrain render uses exact planned outlines and water positions with modelled biome shading, not AI painting. Selecting it uses the topographic map style for the saved map.</p>
   {!supported&&<p className="text-xs">Model comparisons are available at standard map sizes. High-resolution original artwork and the physical render remain available.</p>}
   {supported&&ATLAS_MAP_TEST_MODELS.map(model=>{
    const result=results[model.id],info=result?.inspection,report=info?.report;
    const [w,h]=size.split("x").map(Number);
    const ratio=info?Math.abs(Math.log((info.width/info.height)/(w/h))):0;
    return <div key={model.id} className="space-y-2 rounded border p-2">
     <p className="text-sm font-medium">{model.label}</p>
     {!result?<SparkButton actions={mapCoinActions(size)} type="button" variant="outline" className="w-full min-h-10" disabled={busy} onClick={()=>void test(model.id)}>{running===model.id?"Generating test…":"Test same world"}</SparkButton>:<>
      <img src={result.src} className="w-full rounded" alt={model.label+" map candidate"}/>
      <p className="text-xs text-muted-foreground">{info?info.width+" × "+info.height+" · ":""}{result.elapsed} s{ratio>.04?" · Output ratio differs from request":""}</p>
      {report&&<div className="space-y-1 text-xs"><p>Estimated planned-land overlap: <strong>{percent(report.landOverlap)}</strong></p>{report.lakeWaterShare!==null&&<p>Lake water retention: {percent(report.lakeWaterShare)}</p>}{globe&&<p>Detected seam mismatch: {percent(report.seamMismatch)}</p>}</div>}
      {result.error&&<p className="text-xs">{result.error}</p>}
      <Button type="button" variant={active===result.src?"secondary":"outline"} size="sm" disabled={busy} className="min-h-10 w-full" onClick={()=>onChoose(result.src,false)}>{active===result.src?"Selected for review":"Review this artwork"}</Button>
     </>}
    </div>;
   })}
   <p className="text-xs text-muted-foreground">Colour-based scores are approximate, not a mountain or river recognition benchmark. Inspect the artwork against its plan before accepting. Native model resolutions may differ; no winner is selected automatically.</p>
   {error&&<p role="alert" className="text-xs text-destructive">{error}</p>}
  </>}
 </section>;
}
