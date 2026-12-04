import {useState,type ReactNode} from "react";
import {Button} from "@/components/ui/button";
import {directMapDistance,JOURNEY_METHODS} from "@/lib/ek/journey-workspace";
import {fmtDist} from "@/lib/ek/distance";
import type {Pt} from "@/lib/ek/geometry";
type Method=typeof JOURNEY_METHODS[number]["id"];
export function JourneyWorkspace({places,world,spanKm,aspect,roads,onTerrain,onGlobe,network}:{places:{id:string;name:string;point:Pt}[];world:boolean;spanKm:number|null;aspect:number;roads:ReactNode;onTerrain?:()=>void;onGlobe?:()=>void;network?:ReactNode}){
 const [method,setMethod]=useState<Method>("roads"),[from,setFrom]=useState(""),[to,setTo]=useState("");
 const distance=directMapDistance(places.find(p=>p.id===from)?.point,places.find(p=>p.id===to)?.point,spanKm,aspect,world);
 return <section className="space-y-3" aria-label="Journey planning methods"><div className="grid grid-cols-2 gap-2">{JOURNEY_METHODS.filter(m=>m.id!=="terrain"||onTerrain).filter(m=>m.id!=="network"||network).map(m=><button key={m.id} type="button" aria-pressed={method===m.id} className={"rounded-lg border p-2 text-left min-w-0 "+(method===m.id?"border-primary bg-primary/10":"hover:bg-accent")} onClick={()=>setMethod(m.id)}><span className="block text-sm font-medium">{m.label}</span><span className="block text-xs text-muted-foreground">{m.description}</span></button>)}</div>
 {method==="roads"&&roads}{method==="network"&&network}
 {method==="terrain"&&<div className="rounded border p-3 space-y-2"><p className="text-sm">Terrain routing uses the existing geography planner. Set map scale and accept elevation before calculating; proposed paths remain drafts until saved.</p><Button onClick={onTerrain}>Open terrain route planner</Button></div>}
 {method==="direct"&&(world?<div className="space-y-2"><p className="text-sm">On a world map, direct distance is measured on the globe rather than the flat artwork.</p>{onGlobe&&<Button onClick={onGlobe}>Measure on globe</Button>}</div>:<div className="space-y-2">{[{label:"From",v:from,set:setFrom},{label:"To",v:to,set:setTo}].map(field=><label key={field.label} className="block text-xs">{field.label}<select className="min-h-11 w-full rounded border bg-background p-2" value={field.v} onChange={e=>field.set(e.target.value)}><option value="">Choose mapped marker</option>{places.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>)}{!spanKm?<p className="text-xs text-muted-foreground">Set the map width first.</p>:distance!==null?<p className="font-medium">{fmtDist(distance)} straight-line distance</p>:<p className="text-xs text-muted-foreground">Select two visible markers.</p>}<p className="text-xs text-muted-foreground">Flat-map estimate only; not a navigable route or travel-time prediction.</p></div>)}
 </section>;
}
