import {useEffect,useMemo,useRef,useState} from "react";
import {Button} from "@/components/ui/button";
import {plannedLandMask} from "@/lib/ek/world-geography";
import {modelCirculation} from "@/lib/ek/atlas-circulation";
import {namedBasinDiagnostics,type NamedBasin} from "@/lib/ek/atlas-living-environment";
import {DEFAULT_AXIAL_TILT,SEASON_PHASES,seasonalPhaseLabel} from "@/lib/ek/atlas-seasonal-climate";
import {elevColor,type ElevationRamp} from "@/lib/ek/elevation";
import type {Latitudes} from "@/lib/ek/climate";
import type {WorldPlan} from "@/lib/ek/world-plan";

type Geography=Pick<WorldPlan,"landmasses"|"lakes">;
const W=160,H=80,SW=1000,SH=500;
const pressureRamp:ElevationRamp=[[-1,[43,101,174]],[0,[231,226,201]],[1,[184,71,54]]];
const heatRamp:ElevationRamp=[[-3,[42,121,190]],[0,[28,53,74]],[3,[243,137,60]]];
const points=(ring:number[][])=>ring.map(([x,y])=>x*SW+","+y*SH).join(" ");
export function AtlasCirculationPanel({geography,latitudes,axialTilt,basins=[]}:{geography:Geography;latitudes:Latitudes;axialTilt?:number;basins?:NamedBasin[]}){
 const [mode,setMode]=useState<"pressure"|"currents">("pressure"),[seasonal,setSeasonal]=useState(false),[phase,setPhase]=useState(0),[arrows,setArrows]=useState(true);
 const canvas=useRef<HTMLCanvasElement>(null),[basinId,setBasinId]=useState("");
 const tilt=axialTilt??DEFAULT_AXIAL_TILT;
 // Do not treat freshwater lakes as sea lanes.
 const land=useMemo(()=>plannedLandMask({...geography,lakes:[]},W,H),[geography.landmasses]);
 const field=useMemo(()=>modelCirculation({width:W,height:H,land,latitudes,world:true},seasonal?phase:null,tilt),[land,latitudes,seasonal,phase,tilt]);
 const east=mode==="pressure"?field.windEast:field.currentEast,south=mode==="pressure"?field.windSouth:field.currentSouth;
 const basinReports=useMemo(()=>mode==="currents"?namedBasinDiagnostics({width:W,height:H,land,latitudes,world:true},field,basins):[],[mode,land,latitudes,field,basins]);
 const activeBasin=basinReports.find(b=>b.entryId===basinId)??basinReports[0];
 useEffect(()=>{
  const c=canvas.current;if(!c)return;c.width=W;c.height=H;
  const ctx=c.getContext("2d");if(!ctx)return;
  const image=ctx.createImageData(W,H);
  for(let i=0;i<land.length;i++){
   const rgb=mode==="pressure"?elevColor(field.pressure[i],pressureRamp):land[i]?[115,119,94]:elevColor(field.oceanHeatAnomaly[i],heatRamp);
   image.data.set([...rgb,255],i*4);
  }
  ctx.putImageData(image,0,0);
 },[land,field,mode]);
 const vectors=useMemo(()=>{
  if(!arrows)return [];
  let max=0;for(let i=0;i<east.length;i++)max=Math.max(max,Math.hypot(east[i],south[i]));
  if(max<1e-8)return [];
  const out:{id:number;x:number;y:number;angle:number;length:number}[]=[];
  for(let y=3;y<H-2;y+=6)for(let x=3;x<W-2;x+=7){
   const i=y*W+x,speed=Math.hypot(east[i],south[i])/max;
   if(speed<.08||mode==="currents"&&land[i])continue;
   const length=5+9*speed;
   // Stay short on the diagnostic chart. Skip arrows touching a coastline.
   if(mode==="currents"&&(land[i-1]||land[i+1]||land[i-W]||land[i+W]))continue;
   out.push({id:i,x:(x+.5)*SW/W,y:(y+.5)*SH/H,angle:Math.atan2(south[i],east[i])*180/Math.PI,length});
  }
  return out;
 },[arrows,east,south,mode,land]);
 return <section className="space-y-2 text-xs" aria-label="Planetary circulation diagnostics">
  <h4 className="text-sm font-medium">Planetary circulation</h4>
  <div role="group" aria-label="Circulation layer" className="flex flex-wrap gap-1">
   <Button type="button" size="sm" variant={mode==="pressure"?"secondary":"outline"} aria-pressed={mode==="pressure"} onClick={()=>setMode("pressure")}>Pressure &amp; winds</Button>
   <Button type="button" size="sm" variant={mode==="currents"?"secondary":"outline"} aria-pressed={mode==="currents"} onClick={()=>setMode("currents")}>Ocean currents</Button>
  </div>
  <div className="flex flex-wrap gap-x-3">
   <label className="flex min-h-9 items-center gap-2"><input type="checkbox" checked={arrows} onChange={e=>setArrows(e.target.checked)}/> Direction arrows</label>
   <label className="flex min-h-9 items-center gap-2"><input type="checkbox" checked={seasonal} onChange={e=>setSeasonal(e.target.checked)}/> Seasonal belts</label>
  </div>
  {seasonal&&<label className="block">{seasonalPhaseLabel(phase)} ({phase+1}/{SEASON_PHASES}) · {axialTilt===undefined?"assumed":"saved"} tilt {tilt.toFixed(2)}°<input type="range" className="block min-h-10 w-full" min={0} max={SEASON_PHASES-1} step={1} value={phase} onChange={e=>setPhase(Number(e.target.value))}/></label>}
  <div className="relative overflow-hidden rounded border" style={{aspectRatio:"2 / 1"}}>
   <canvas ref={canvas} className="absolute inset-0 h-full w-full" aria-label={mode==="pressure"?"Relative atmospheric pressure and wind belts":"Ocean current heat transport tendency"}/>
   <svg viewBox="0 0 1000 500" className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden="true">
    {geography.landmasses?.map((r,i)=><polygon key={i} points={points(r)} fill="none" stroke="#172331" strokeWidth="1.2" vectorEffect="non-scaling-stroke"/>)}
    {geography.lakes.map((l,i)=><polygon key={"lake"+i} points={points(l.pts)} fill={mode==="currents"?"#6e99a8":"none"} stroke="#172331" strokeWidth=".7" vectorEffect="non-scaling-stroke"/>)}
    {mode==="currents"&&basins.filter(b=>b.entryId===activeBasin?.entryId).map(b=><polygon key={b.entryId} points={points(b.geometry)} fill="none" stroke="#ffe9a3" strokeDasharray="5 3" strokeWidth="2" vectorEffect="non-scaling-stroke"/>)}
    {vectors.map(v=><g key={v.id} transform={"translate("+v.x+","+v.y+") rotate("+v.angle+")"}><path d={"M "+(-v.length/2)+" 0 H "+(v.length/2)+" M "+(v.length/2-3.5)+" -3 L "+(v.length/2)+" 0 L "+(v.length/2-3.5)+" 3"} fill="none" stroke={mode==="currents"?"#f5f5f5":"#152334"} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke"/></g>)}
   </svg>
  </div>
  <div className="space-y-1"><div className="h-2 rounded" style={{background:"linear-gradient(90deg,"+(mode==="pressure"?pressureRamp:heatRamp).map(x=>"rgb("+x[1].join(",")+")").join(",")+")"}}/><div className="flex justify-between"><span>{mode==="pressure"?"Relative low":"Cooling tendency"}</span><span>{mode==="pressure"?"Relative high":"Warming tendency"}</span></div></div>
  <p className="text-muted-foreground">{mode==="pressure"?"Approximate migrating pressure belts, trade winds and westerlies. Pressure is a relative index, not measured hPa.":"Illustrative Earth-like surface gyres constrained by permanent coastlines. Blue/orange show heat transport relative to a latitude baseline, not actual sea temperatures. Freshwater lakes do not carry ocean currents."} Arrow length shows relative strength on this layer, not speed. No changes to accepted climate, artwork or lore.</p>
  {mode==="currents"&&basinReports.length>0&&<div className="space-y-2 rounded border p-2"><label className="block font-medium">Named ocean basin<select className="block min-h-10 w-full rounded border bg-background p-2" value={activeBasin?.entryId??""} onChange={e=>setBasinId(e.target.value)}>{basinReports.map(b=><option key={b.entryId} value={b.entryId}>{b.name}</option>)}</select></label>{activeBasin?.cells?<><p>{activeBasin.cells} open-water model cells · mean relative heat tendency {activeBasin.heatAnomaly===null?"unavailable":(activeBasin.heatAnomaly>=0?"+":"")+activeBasin.heatAnomaly.toFixed(2)}</p>{activeBasin.hasCurrent?<div className="grid grid-cols-2 gap-1">{activeBasin.directions.map(d=><span key={d.direction}>{d.direction} component: {Math.round(d.share*100)}%</span>)}</div>:<p>No resolved directional tendency in these cells.</p>}<p className="text-muted-foreground">Components are shares of the modelled vector magnitudes, not percentages of water or measured speeds. The outlined basin is an authored open-water core.</p></>:<p>No marine model cells resolve inside this outline.</p>}</div>}
  {latitudes.wind&&latitudes.wind!=="auto"&&<p className="text-muted-foreground">The saved wind override is shown in wind arrows; ocean gyres still assume standard Earth-like circulation.</p>}
 </section>;
}
