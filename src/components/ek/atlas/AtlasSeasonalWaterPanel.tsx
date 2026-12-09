import {useEffect,useMemo,useRef,useState} from "react";
import {Button} from "@/components/ui/button";
import {heightfield,elevColor,type ElevationRamp} from "@/lib/ek/elevation";
import {plannedLandMask,simulateAtlasClimate} from "@/lib/ek/world-geography";
import {buildSeasonalWaterCycle,SNOW_STORAGE_LIMIT} from "@/lib/ek/atlas-seasonal-water";
import {DEFAULT_AXIAL_TILT,SEASON_PHASES,seasonalPhaseLabel} from "@/lib/ek/atlas-seasonal-climate";
import type {GlobeTerrain} from "@/lib/ek/globe-weather";
import {latAt} from "@/lib/ek/climate";
const W=128,H=64;
type Mode="snow"|"ice"|"runoff"|"flow";
const modes:{id:Mode;label:string;legend:[string,string];ramp:ElevationRamp}[]=[
 {id:"snow",label:"Snowpack",legend:["0 mm","1,500 mm water equivalent"],ramp:[[0,[90,113,88]],[100,[135,166,180]],[500,[206,226,238]],[1500,[255,255,255]]]},
 {id:"ice",label:"Sea ice",legend:["Open water","High ice potential"],ramp:[[0,[28,67,104]],[.3,[87,148,188]],[.7,[185,217,235]],[1,[245,251,255]]]},
 {id:"runoff",label:"Rain & melt",legend:["0 mm","500+ mm per step"],ramp:[[0,[154,129,81]],[50,[169,195,126]],[150,[80,152,164]],[500,[39,79,156]]]},
 {id:"flow",label:"Catchment flow",legend:["Dry / low input","2× typical or more"],ramp:[[0,[155,122,82]],[.5,[206,186,130]],[1,[102,172,151]],[2,[55,113,184]]]},
];
const ring=(pts:number[][])=>pts.map(([x,y])=>x*1000+","+y*500).join(" ");
const fmt=(n:number)=>Math.round(n).toLocaleString();
export function AtlasSeasonalWaterPanel({terrain}:{terrain:GlobeTerrain}){
 const [phase,setPhase]=useState(0),[mode,setMode]=useState<Mode>("snow"),[probe,setProbe]=useState<number|null>(null);
 const canvas=useRef<HTMLCanvasElement>(null);
 const tilt=terrain.seasonalClimate?.axialTilt??DEFAULT_AXIAL_TILT;
 const result=useMemo(()=>{
  if(!terrain.geography?.landmasses?.length||!terrain.elevation||terrain.latitudes.north!==90||terrain.latitudes.south!==-90||!(terrain.spanKm>0))return null;
  const land=plannedLandMask(terrain.geography,W,H),permanent=plannedLandMask({...terrain.geography,lakes:[]},W,H);
  const heights=heightfield(terrain.elevation,land,W,H,2);
  const climate=simulateAtlasClimate(heights,land,W,H,terrain.latitudes,terrain.spanKm/W,null,true,terrain);
  const grid={width:W,height:H,land,heightM:heights,temperature:climate.temp,rain:climate.rain,latitudes:terrain.latitudes,spanKm:terrain.spanKm,world:true};
  return {grid,cycle:buildSeasonalWaterCycle(grid,permanent,tilt)};
 },[terrain.geography,terrain.elevation,terrain.latitudes,terrain.spanKm,terrain.climateFeedback,terrain.seasonalClimate,tilt]);
 const step=result?.cycle.steps[phase],selected=modes.find(m=>m.id===mode)!;
 useEffect(()=>{
  const c=canvas.current;if(!c||!result||!step)return;
  c.width=W;c.height=H;const ctx=c.getContext("2d");if(!ctx)return;
  const image=ctx.createImageData(W,H);
  for(let i=0;i<W*H;i++){
   const land=!!result.grid.land[i],lake=!land&&!!result.cycle.permanentLand[i];
   const rgb=lake?[62,117,151]:mode==="ice"?(land?[111,122,93]:elevColor(step.seaIce[i],selected.ramp)):
    !land?[30,64,92]:elevColor(mode==="snow"?step.snowpack[i]:mode==="runoff"?step.liquidInput[i]:step.flowRatio[i],selected.ramp);
   image.data.set([...rgb,255],i*4);
  }
  ctx.putImageData(image,0,0);
 },[result,step,mode,selected]);
 if(!result||!step)return <p className="text-xs text-muted-foreground">Seasonal water needs a full world with accepted coastlines, saved elevation and a known scale.</p>;
 const value=probe===null?null:{land:!!result.grid.land[probe],lake:!result.grid.land[probe]&&!!result.cycle.permanentLand[probe],lat:latAt(result.grid.latitudes,(Math.floor(probe/W)+.5)/H),snow:step.snowpack[probe],melt:step.snowmelt[probe],liquid:step.liquidInput[probe],flow:step.flowRatio[probe],ice:step.seaIce[probe],exported:step.snowExport[probe]};
 return <section className="space-y-2 text-xs" aria-label="Seasonal water and ice diagnostics">
  <h4 className="font-medium text-sm">Seasonal water &amp; ice</h4>
  <p className="text-muted-foreground">Uses {terrain.climateFeedback?"circulation-feedback":"standard"} annual climate and {terrain.seasonalClimate?"saved":"assumed"} tilt {tilt.toFixed(2)}°. No permanent geography changes.</p>
  <div className="flex flex-wrap gap-1" role="group" aria-label="Water and ice layer">{modes.map(m=><Button key={m.id} type="button" size="sm" variant={m.id===mode?"secondary":"outline"} aria-pressed={m.id===mode} onClick={()=>setMode(m.id)}>{m.label}</Button>)}</div>
  <label className="block">{seasonalPhaseLabel(phase)} ({phase+1}/{SEASON_PHASES})<input type="range" className="block min-h-10 w-full" min={0} max={SEASON_PHASES-1} step={1} value={phase} onChange={e=>setPhase(Number(e.target.value))}/></label>
  <div className="relative rounded border overflow-hidden" style={{aspectRatio:"2 / 1"}}>
   <canvas ref={canvas} className="absolute inset-0 h-full w-full cursor-crosshair" tabIndex={0} aria-label={selected.label+" map. Tap a cell or use arrow keys to inspect."} onClick={e=>{const r=e.currentTarget.getBoundingClientRect();if(r.width&&r.height)setProbe(Math.max(0,Math.min(H-1,Math.floor((e.clientY-r.top)/r.height*H)))*W+Math.max(0,Math.min(W-1,Math.floor((e.clientX-r.left)/r.width*W))));}} onKeyDown={e=>{const delta=({ArrowLeft:-1,ArrowRight:1,ArrowUp:-W,ArrowDown:W} as Record<string,number>)[e.key];if(delta!==undefined){e.preventDefault();setProbe(i=>Math.max(0,Math.min(W*H-1,(i??Math.floor(W*H/2))+delta)));}}}/>
   <svg viewBox="0 0 1000 500" className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden="true">
    {terrain.geography?.landmasses?.map((p,i)=><polygon key={i} points={ring(p)} stroke="#273846" strokeWidth=".8" fill="none" vectorEffect="non-scaling-stroke"/>)}
    {probe!==null&&<circle cx={(probe%W+.5)*1000/W} cy={(Math.floor(probe/W)+.5)*500/H} r="7" stroke="white" strokeWidth="2" fill="none" vectorEffect="non-scaling-stroke"/>}
   </svg>
  </div>
  <div className="space-y-1"><div className="h-2 rounded" style={{background:"linear-gradient(90deg,"+selected.ramp.map(v=>"rgb("+v[1].join(",")+")").join(",")+")"}}/><div className="flex justify-between gap-2"><span>{selected.legend[0]}</span><span>{selected.legend[1]}</span></div></div>
  {value?<div className="rounded border p-2 space-y-1" aria-live="polite"><p className="font-medium">{Math.abs(value.lat).toFixed(1)}° {value.lat<0?"S":"N"} · {value.land?"Land":value.lake?"Freshwater lake":"Ocean"}</p>{value.land?<dl className="grid grid-cols-2 gap-1"><dt>Stored snow</dt><dd>{fmt(value.snow)} mm</dd><dt>Snowmelt</dt><dd>{fmt(value.melt)} mm</dd><dt>Rain + melt</dt><dd>{fmt(value.liquid)} mm</dd><dt>Catchment input</dt><dd>{value.flow.toFixed(2)}× mean</dd>{value.exported>0&&<><dt>Persistent snow excess</dt><dd>{fmt(value.exported)} mm</dd></>}</dl>:value.lake?<p>Freshwater ice is not modelled.</p>:<p>Potential ice fraction: {Math.round(value.ice*100)}%</p>}</div>:<p className="text-muted-foreground">Tap the chart to inspect a location.</p>}
  <p className="text-muted-foreground">{mode==="snow"?"Stored snow after accumulation and temperature-driven melt, capped at "+SNOW_STORAGE_LIMIT+" mm water equivalent. Persistent excess is tracked separately.":mode==="ice"?"Potential seasonal ocean ice from a lagged latitude and heat-transport temperature proxy. Does not replace authored polar ice or predict ice thickness.":mode==="runoff"?"Liquid precipitation plus snowmelt before losses such as evaporation and infiltration.":"Relative potential water input accumulated over the existing terrain drainage network. Not actual river discharge or a flood extent map."} Twelve equal orbital steps, not calendar months. Estimates follow a five-orbit warm-up.</p>
 </section>;
}
