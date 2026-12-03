import { useState, type ChangeEvent } from "react";
import { jsx as h } from "react/jsx-runtime";
import type { Pt } from "@/lib/ek/geometry";
interface SurveyGrid { width:number; height:number; mask?: Uint8Array | null; climate?: {rain:Float32Array;temp:Float32Array} | null; heights?:Float32Array | null }
interface Sample { rain:number; height:number; temp:number }
const cellAt = (fraction:number, count:number) => Math.max(0, Math.min(count - 1, Math.floor(fraction * count)));
const format = (value:number) => Math.round(value).toLocaleString("en-AU");

export function sampleSection(points:Pt[], grid:SurveyGrid): (Sample|null)[] {
  if (points.length !== 2 || !grid.mask || !grid.climate || !grid.heights) return [];
  const {mask,heights,climate} = grid;
  const [a,b] = points;
  const steps = Math.max(1, Math.ceil(Math.hypot((b[0]-a[0])*grid.width,(b[1]-a[1])*grid.height)));
  return Array.from({length:Math.min(256,steps)+1}, (_,i) => {
    const fraction = i/Math.min(256,steps);
    const x = cellAt(a[0]+(b[0]-a[0])*fraction,grid.width);
    const y = cellAt(a[1]+(b[1]-a[1])*fraction,grid.height);
    const index = y*grid.width+x;
    return mask[index] ? {rain:climate.rain[index],height:heights[index],temp:climate.temp[index]} : null;
  });
}

export function useSurvey(key:string, grid:SurveyGrid, latitude:(y:number)=>number, windAt:(angle:number)=>{dx:number;dy:number}, active:boolean) {
  const [selection, setSelection] = useState<{key:string;points:Pt[];collecting:boolean}|null>(null);
  const [showWind,setShowWind] = useState(false);
  const [opacity,setOpacity] = useState(75);
  const points = selection?.key===key ? selection.points : [];
  const selecting = selection?.key===key && selection.collecting && active;
  const ready = !!grid.mask && !!grid.climate;
  const samples = sampleSection(points,grid);
  const controls = {type:"button",className:"rounded border bg-background px-2 py-1.5"};
  const pointText = (sample:Sample|null) => sample ? format(sample.height)+" m · "+format(sample.temp)+"°C" : "Water";
  function tap(point:Pt) {
    if (!selecting || !ready) return false;
    if (!point.every(v=>Number.isFinite(v)&&v>=0&&v<=1)) return true;
    const next = [...points,point];
    setSelection({key,points:next,collecting:next.length<2});
    return true;
  }
  function graph(field:"rain"|"height"|"temp",label:string,unit:string,color:string) {
    const values=samples.filter((s):s is Sample=>s!==null).map(s=>s[field]);
    if (!values.length) return null;
    const max=Math.max(1,...values),min=Math.min(0,...values);
    let drawing=false, d="";
    samples.forEach((s,i)=>{
      if (!s) { drawing=false;return; }
      const x=2+196*i/(samples.length-1), y=38-36*(s[field]-min)/Math.max(1,max-min);
      d+=(drawing?" L":" M")+x+" "+y;
      drawing=true;
    });
    return h("div",{children:[label+" · "+format(min)+"–"+format(max)+" "+unit,h("svg",{viewBox:"0 0 200 40",role:"img","aria-label":label+" along section A to B",style:{width:"100%",height:42,background:"rgba(128,128,128,.08)"},preserveAspectRatio:"none",children:h("path",{d,fill:"none",stroke:color,strokeWidth:2,vectorEffect:"non-scaling-stroke"})})]});
  }
  const panel=h("section",{"aria-label":"Climate survey",className:"space-y-2 rounded border p-2",children:[
    h("label",{className:"flex items-center gap-2",children:[h("input",{type:"checkbox",checked:showWind,onChange:(e:ChangeEvent<HTMLInputElement>)=>setShowWind(e.target.checked)}),"Show wind arrows"]}),
    h("label",{className:"block",children:["Climate overlay · "+opacity+"%",h("input",{type:"range",min:0,max:100,value:opacity,"aria-label":"Climate overlay opacity",className:"block w-full",onChange:(e:ChangeEvent<HTMLInputElement>)=>setOpacity(Number(e.target.value))})]}),
    h("button",{...controls,disabled:!ready,onClick:()=>setSelection({key,points:[],collecting:true}),children:points.length===2?"Draw another section":"Measure terrain profile"}),
    selection?.key===key && h("button",{...controls,onClick:()=>setSelection(null),children:selecting?"Cancel":"Clear section"}),
    selecting && h("p",{role:"status",children:points.length?"Tap the other side of the ridge for B.":"Tap the first point on the map for A."}),
    samples.length>0 && h("div",{className:"space-y-1",children:[
      h("p",{children:"A · "+pointText(samples[0])}),h("p",{children:"B · "+pointText(samples.at(-1) ?? null)}),
      graph("height","Elevation","m","#ca9945"),graph("temp","Temperature","°C","#d0784a"),graph("rain","Annual rainfall","mm","#5799c5"),
      samples.some(s=>!s)&&h("p",{children:"Gaps mark water."})]})
  ]});
  const marks=[];
  if(showWind) for(const y of [.16,.39,.62,.85]){
    const wind=windAt(latitude(y));
    for(const x of [.14,.38,.62,.86]){
      marks.push(h("span",{"aria-hidden":true,style:{position:"absolute",left:x*100+"%",top:y*100+"%",transform:"translate(-50%,-50%) rotate("+Math.atan2(wind.dy,wind.dx)+"rad)",color:"white",fontSize:18,textShadow:"0 1px 3px black, 0 0 3px black"},children:"➜"},x+":"+y));
    }
  }
  if(points.length===2) marks.push(h("svg",{viewBox:"0 0 100 100",preserveAspectRatio:"none",className:"absolute inset-0 h-full w-full",children:h("line",{x1:points[0][0]*100,y1:points[0][1]*100,x2:points[1][0]*100,y2:points[1][1]*100,stroke:"white",strokeWidth:2,strokeDasharray:"5 3",vectorEffect:"non-scaling-stroke"})},"section"));
  points.forEach(([x,y],i)=>marks.push(h("span",{style:{position:"absolute",left:x*100+"%",top:y*100+"%",transform:"translate(-50%,-50%)",borderRadius:12,background:"#202b36",border:"1px solid white",color:"white",padding:"1px 5px",fontSize:11},children:i?"B":"A"},i)));
  return {tap,panel,opacity,overlay:h("div",{className:"pointer-events-none absolute inset-0",style:{zIndex:2},children:marks})};
}
