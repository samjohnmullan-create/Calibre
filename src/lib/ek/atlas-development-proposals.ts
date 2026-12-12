import type {WorldPlan} from "./world-plan";
import {physicalGrid,plannedLandMask} from "./world-geography";
import {classifyBiome} from "./climate";
import {plannedBiomeAt} from "./world-plan";
import {cellPoint,drainageModel,settlementSites,planTerrainRoute,pointCell,type SiteKind} from "./geography-planning";
import {greatCircleAngle} from "./globe-survey";
import type {Pt} from "./geometry";
import {polygonArea} from "./landmass";
import {pointInPolygon} from "./geometry";
import {type DevelopmentLayer,type GuidedDevelopment,type ProposedDevelopmentFeature} from "./atlas-overlay-proposals";
import type {NamedGeography} from "./atlas-named-geography-schema";

const far=(p:Pt,others:Pt[],angle=.15)=>others.every(q=>greatCircleAngle(p,q)>angle);
/** Optional noncanonical world development proposals. These are suggestions
 * for map features, not measured mineral deposits, existing lore identities,
 * actual population numbers or political claims. */
export function proposeDevelopment(plan:WorldPlan,layer:DevelopmentLayer,prior:GuidedDevelopment,named?:NamedGeography):ProposedDevelopmentFeature[]{
 const g=physicalGrid(plan,2,true,128),d=drainageModel(g,{routeFlats:true}),out:ProposedDevelopmentFeature[]=[];
 const marker=(label:string,note:string,p:Pt)=>out.push({layer,kind:"marker",label,note,geometry:[p]});
 if(layer==="resources"){
  const candidates=new Map<string,{index:number;name:string;note:string;score:number}[]>();
  // A named continent can comprise multiple island rings. Count the
  // identity once, rather than giving every tiny island a resource slot.
  const groups=new Map<string,Pt[][]>();
  if(named?.continentsApproved)for(const a of named.assignments){
   const ring=plan.landmasses?.[a.anchor];if(!ring)continue;
   if(plan.polarSettings?.north==="land"&&ring.some(p=>p[1]===0)||plan.polarSettings?.south==="land"&&ring.some(p=>p[1]===1))continue;
   const list=groups.get(a.entryId)??[];list.push(ring);groups.set(a.entryId,list);
  }
  const landCoverage=new Map<string,{index:number;name:string;note:string;score:number;biome:string}[]>();
  for(let i=0;i<g.land.length;i++){
   if(!g.land[i])continue;const p=cellPoint(g,i);if(plan.biomes.some(b=>b.fantasy&&pointInPolygon(p,b.pts)))continue;const b=plannedBiomeAt(plan,p,false)??classifyBiome(g.temperature[i],g.rain[i],g.heightM[i]);
   const label=b.resources?"Potential "+b.label.toLowerCase()+" resources":g.heightM[i]>1300?"Potential highland stone and mineral resources":"Potential local resources";
   const key=b.id,score=Math.min(1,g.rain[i]/900)+Math.min(.5,d.runoff[i]/30)+(g.heightM[i]>1200 ? .3 : 0);
   const candidate={index:i,name:label,note:"Environmental resource potential based on "+b.label.toLowerCase()+". "+(b.resources?"Examples to review: "+b.resources+". ":"")+"Not confirmed deposits, species, crop yields or quantities.",score};
   const list=candidates.get(key)??[];list.push(candidate);candidates.set(key,list);
   for(const [id,rings] of groups)if(rings.some(r=>pointInPolygon(p,r))){const local=landCoverage.get(id)??[];local.push({...candidate,biome:key});landCoverage.set(id,local);break;}
  }
  const used=new Set<number>(),coveredBiomes=new Set<string>();
  // Reserve one viable environmental candidate per mapped non-polar
  // landmass before filling remaining slots by biome diversity. No
  // invented deposit or candidate is forced into a tiny unresolved island.
  for(const list of landCoverage.values()){
   if(out.length>=28)break;
   list.sort((a,b)=>b.score-a.score||a.index-b.index);const selected=list.find(c=>!used.has(c.index));
   if(selected){used.add(selected.index);coveredBiomes.add(selected.biome);marker(selected.name,selected.note+" Continent coverage proposal.",cellPoint(g,selected.index));}
  }
  const resourceLimit=Math.max(12,Math.min(28,groups.size+6));
  for(const [biome,list] of candidates){
   if(coveredBiomes.has(biome)||out.length>=resourceLimit)continue;
   list.sort((a,b)=>b.score-a.score||a.index-b.index);
   const selected=list.find(c=>!used.has(c.index)&&far(cellPoint(g,c.index),out.map(p=>p.geometry[0]),.10));if(selected){used.add(selected.index);marker(selected.name,selected.note,cellPoint(g,selected.index));}
   if(out.length>=resourceLimit)break;
  }
  const mainland=plannedLandMask({landmasses:plan.landmasses,lakes:[]},g.width,g.height);
  for(let i=0;i<g.land.length&&out.length<resourceLimit+3;i++){
   if(!g.land[i]||!d.coastal[i]||g.temperature[i]<-8)continue;const x=i%g.width,y=Math.floor(i/g.width);
   const sea=[y>0?i-g.width:-1,y<g.height-1?i+g.width:-1,y*g.width+(x+g.width-1)%g.width,y*g.width+(x+1)%g.width].some(j=>j>=0&&!mainland[j]);
   const p=cellPoint(g,i);if(sea&&far(p,out.map(f=>f.geometry[0]),.35))marker("Potential coastal fishery","Coastal resource candidate. Fish stocks, safe access and local species are not established.",p);
  }
  return out;
 }
 if(layer==="settlements"){
  const resources=(prior.resources??[]).map(f=>f.geometry[0]),mainland=plannedLandMask({landmasses:plan.landmasses,lakes:[]},g.width,g.height),seaCoast=new Uint8Array(g.land.length),freshWater=new Uint8Array(g.land.length);
  for(let i=0;i<g.land.length;i++){if(!g.land[i])continue;const x=i%g.width,y=Math.floor(i/g.width);seaCoast[i]=Number([y>0?i-g.width:-1,y<g.height-1?i+g.width:-1,y*g.width+(x+g.width-1)%g.width,y*g.width+(x+1)%g.width].some(j=>j>=0&&!mainland[j]));}
  for(const shape of [...plan.rivers,...plan.lakes])for(const p of shape.pts){const i=pointCell(g,p);if(i<0)continue;const x=i%g.width,y=Math.floor(i/g.width);for(let dy=-2;dy<=2;dy++)for(let dx=-2;dx<=2;dx++){const yy=y+dy,xx=(x+dx+g.width)%g.width;if(yy>=0&&yy<g.height)freshWater[yy*g.width+xx]=1;}}
  const occupied:Pt[]=[];
  const add=(kind:SiteKind,eligible?:Uint8Array)=>{
   const s=settlementSites(g,d,kind,occupied,resources,{seaCoast,freshWater,...(eligible?{eligible}:{})}).find(v=>far(v.point,occupied,.12));
   if(!s)return;occupied.push(s.point);
   const name=kind==="port"?"Port":kind==="farm"?"Agricultural site":kind==="fort"?"Defensive site":"Settlement";
   marker("Proposed "+name.toLowerCase()+" "+(out.length+1),"Suitability "+s.score+"/100 · "+s.reasons.join(" · ")+". Environmental suggestion only; no existing settlement, population or owner is implied.",s.point);
  };
  const rings=(plan.landmasses??[]).slice().sort((a,b)=>polygonArea(b)-polygonArea(a)).filter(p=>polygonArea(p)>.008).slice(0,5);
  for(const ring of rings){const eligible=Uint8Array.from(g.land,(v,i)=>Number(!!v&&pointInPolygon(cellPoint(g,i),ring)));add("settlement",eligible);add("port",eligible);}
  add("farm");add("fort");
  return out;
 }
 const sites=(prior.settlements??[]).filter(f=>f.kind==="marker"),pairs:{a:number;b:number;distance:number}[]=[];
 for(let a=0;a<sites.length;a++)for(let b=a+1;b<sites.length;b++){
  const distance=greatCircleAngle(sites[a].geometry[0],sites[b].geometry[0]);if(distance<.9)pairs.push({a,b,distance});
 }
 pairs.sort((a,b)=>a.distance-b.distance);
 const connected=new Set<number>();
 for(const pair of pairs.slice(0,16)){
  if(out.length>=6||connected.has(pair.a)&&connected.has(pair.b))continue;
  const a=sites[pair.a],b=sites[pair.b],route=planTerrainRoute(g,a.geometry[0],b.geometry[0],"caravan");
  if(!route||route.points.length<2||route.points.length>500)continue;
  connected.add(pair.a);connected.add(pair.b);
  out.push({layer,kind:"line",label:"Proposed trade route "+(out.length+1),geometry:route.points,note:a.label+" ↔ "+b.label+". Modelled "+Math.round(route.km)+" km, "+Math.round(route.days)+" travel days. Approximate land corridor only; bridges, actual roads, political access and commercial trade are unconfirmed."});
 }
 return out;
}
