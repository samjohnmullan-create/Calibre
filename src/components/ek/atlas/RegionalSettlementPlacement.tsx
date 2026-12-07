import {useState} from "react";
import {useServerFn} from "@tanstack/react-start";
import {useQueryClient} from "@tanstack/react-query";
import {Button} from "@/components/ui/button";
import {qk,useSignedUrl,type Feature,type MapRow} from "@/lib/ek/api";
import {bbox} from "@/lib/ek/geometry";
import {suggestRegionalSettlementSites,placeRegionalSettlement} from "@/lib/ek/ai/regional-spark.functions";
import type {RegionStamp} from "@/lib/ek/regional-spark";
import type {RegionalSite,SettlementKind} from "@/lib/ek/regional-settlements";
const KINDS:{value:SettlementKind;label:string}[]=[{value:"settlement",label:"Town or city"},{value:"port",label:"Coastal port"},{value:"farm",label:"Agricultural settlement"},{value:"fort",label:"Fortified settlement"}];
export function RegionalSettlementPlacement({map,feature,year,entryId,stamp}:{map:MapRow;feature:Feature;year:number|null;entryId:string;stamp:RegionStamp}){
 const suggest=useServerFn(suggestRegionalSettlementSites),place=useServerFn(placeRegionalSettlement),qc=useQueryClient();
 const {data:url}=useSignedUrl(map.image_path);
 const [kind,setKind]=useState<SettlementKind>("settlement"),[sites,setSites]=useState<RegionalSite[]>([]),[selected,setSelected]=useState<number|null>(null),[busy,setBusy]=useState(false),[note,setNote]=useState(""),[error,setError]=useState(""),[placed,setPlaced]=useState(false),[markerId,setMarkerId]=useState<string|null>(null);
 const scope={mapId:map.id,featureId:feature.id,year,entryId,stamp,kind};
 const site=sites.find(s=>s.index===selected);
 async function calculate(){
  if(busy)return;setBusy(true);setError("");setSites([]);setSelected(null);setNote("");setMarkerId(null);
  try{const r=await suggest({data:scope});if(!r.ok){setError(r.error);return;}setSites(r.sites);setNote(r.note);setPlaced(r.alreadyPlaced);}
  catch(e){setError(e instanceof Error?e.message:"Site calculation failed.");}
  finally{setBusy(false);}
 }
 async function accept(){
  if(!site||busy||placed)return;setBusy(true);setError("");const id=markerId??crypto.randomUUID();setMarkerId(id);
  try{const r=await place({data:{...scope,site,markerId:id}});if(!r.ok){setError(r.error);return;}setPlaced(true);setNote("Settlement placed on the map. Its lore is still a draft.");}
  catch(e){setError(e instanceof Error?e.message:"Placement failed; retry or recalculate.");}
  finally{setBusy(false);void qc.invalidateQueries({queryKey:qk.features(map.id)});void qc.invalidateQueries({queryKey:qk.entryFeatures(entryId)});}
 }
 const aspect=map.width&&map.height?map.width/map.height:1.5,w=1000,h=1000/aspect;
 const bounds=bbox(feature.geometry),pad=.025,x0=Math.max(0,bounds.x0-pad),y0=Math.max(0,bounds.y0-pad),x1=Math.min(1,bounds.x1+pad),y1=Math.min(1,bounds.y1+pad);
 const ring=feature.geometry.map(([x,y])=>x*w+","+y*h).join(" ");
 const hasPreview=feature.geometry.length>=3&&x1>x0&&y1>y0;
 return <section className="space-y-2 rounded border bg-muted/20 p-2">
  <p className="text-xs font-medium">Settlement location</p>
  {placed?<p role="status" className="text-xs">{note||"This settlement already has a map marker."}</p>:<>
   <label className="block text-xs">Site preference<select className="mt-1 min-h-10 w-full rounded border bg-background px-2" value={kind} disabled={busy} onChange={e=>{setKind(e.target.value as SettlementKind);setSites([]);setSelected(null);setError("");setNote("");setMarkerId(null);}}>{KINDS.map(k=><option key={k.value} value={k.value}>{k.label}</option>)}</select></label>
   <Button type="button" size="sm" variant="outline" className="min-h-10 w-full" disabled={busy} onClick={()=>void calculate()}>{busy&&!site?"Calculating…":"Find suitable locations"}</Button>
   {note&&<p className="text-xs text-muted-foreground">{note}</p>}
   {sites.length>0&&hasPreview&&<svg viewBox={`${x0*w} ${y0*h} ${(x1-x0)*w} ${(y1-y0)*h}`} className="max-h-52 w-full rounded border bg-slate-800" role="img" aria-label="Map preview of the proposed settlement sites">
    {url&&<image href={url} width={w} height={h} preserveAspectRatio="none"/>}
    <polygon points={ring} fill="#ffffff10" stroke="#fff0cb" strokeDasharray="5 4" strokeWidth={1.5} vectorEffect="non-scaling-stroke"/>
    {sites.map((s,i)=><g key={s.index}><circle cx={s.point[0]*w} cy={s.point[1]*h} r={Math.max(2,(x1-x0)*w/55)} fill={selected===s.index?"#f9c65d":"#f8fafc"} stroke="#172033" strokeWidth={1} vectorEffect="non-scaling-stroke"/><text x={s.point[0]*w} y={s.point[1]*h} fill="#172033" fontSize={Math.max(2,(x1-x0)*w/65)} fontWeight="bold" textAnchor="middle" dominantBaseline="central">{i+1}</text></g>)}
   </svg>}
   {sites.map((s,i)=><button key={s.index} type="button" disabled={busy||!!markerId} aria-pressed={selected===s.index} className={"w-full rounded border p-2 text-left text-xs "+(selected===s.index?"border-primary bg-primary/10":"hover:bg-accent")} onClick={()=>setSelected(s.index)}><strong>Site {i+1} · {s.score}/100 model score</strong><span className="mt-1 block">{Math.round(s.altitude)} m · {Math.round(s.rainfall)} mm/year</span><span className="block text-muted-foreground">{s.reasons.join(" · ")}</span></button>)}
   {site&&<Button type="button" size="sm" className="min-h-10 w-full" disabled={busy} onClick={()=>void accept()}>{markerId?"Retry placing site":"Place settlement at site "+(sites.indexOf(site)+1)}</Button>}
  </>}
  {error&&<p role="alert" className="text-xs text-destructive">{error}</p>}
 </section>;
}
