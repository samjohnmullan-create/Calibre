import {z} from "zod";
import {isCanonical} from "./canon-status";
import {loreFact,loreProperties} from "./visual-lore";
import {parsePopulation,tierFor} from "./settlement";
import {resourcesOf} from "./economy";
import {readMemories,memoryAvailability} from "./character-memories";
import {readKnowledge,knowledgeAtYear} from "./character-knowledge";
const id=z.string().uuid(),year=z.number().int().min(-100000000).max(100000000),finite=z.number().finite();
export const SIM_TYPES=["kingdom","settlement","civilisation","region","faction","character","ruler","event"] as const;
export const SUBJECT_TYPES=["kingdom","settlement","civilisation","region","faction","character","ruler"] as const;
const subjectSchema=z.object({id,name:z.string().max(160),type:z.enum(SUBJECT_TYPES),start:year.nullable(),end:year.nullable(),population:finite.int().min(0).max(1e12).nullable(),populationBasis:z.string().max(180),age:finite.min(0).max(1000000).nullable(),ageBasis:z.string().max(120),exports:z.array(z.string().max(80)).max(24),imports:z.array(z.string().max(80)).max(24),summary:z.string().max(600),motivation:z.string().max(300),memories:z.array(z.object({title:z.string().max(100),year:year.nullable(),effect:z.string().max(300)})).max(8),knowledge:z.array(z.object({statement:z.string().max(300),state:z.string().max(40),year:year})).max(8)}).strict();
const edgeSchema=z.object({source:id,target:id,type:z.string().max(80),from:year.nullable(),to:year.nullable()}).strict();
const eventSchema=z.object({id,name:z.string().max(160),start:year,end:year.nullable(),summary:z.string().max(500)}).strict();
export const baselineSchema=z.object({version:z.literal(1),year,subjects:z.array(subjectSchema).max(40),edges:z.array(edgeSchema).max(150),events:z.array(eventSchema).max(40)}).strict();
export type UniverseBaseline=z.infer<typeof baselineSchema>;
export type UniverseSubject=z.infer<typeof subjectSchema>;
export const shockSchema=z.object({id,year,subjectId:id,kind:z.enum(["prosperity","shortage","migration","conflict","disaster","discovery","reform","personal"]),title:z.string().trim().min(1).max(120),populationPercent:finite.min(-95).max(200),supplyPercent:finite.min(-95).max(200),description:z.string().max(1000)}).strict();
export type Shock=z.infer<typeof shockSchema>;
export const assumptionsSchema=z.object({growth:finite.min(-10).max(10),supplyGrowth:finite.min(-20).max(20),tradeSensitivity:finite.min(0).max(1),pressureSensitivity:finite.min(0).max(1)}).strict();
export const DEFAULT_ASSUMPTIONS={growth:.6,supplyGrowth:.8,tradeSensitivity:.35,pressureSensitivity:.3};
export const proposalSchema=z.object({id,title:z.string().trim().min(1).max(140),year,category:z.enum(["political","economic","cultural","discovery","disaster","personal","other"]),summary:z.string().trim().min(1).max(1800),subjects:z.array(id).max(6),consequences:z.array(z.string().max(500)).max(6)}).strict();
export type UniverseProposal=z.infer<typeof proposalSchema>;
export const scenarioSchema=z.object({version:z.literal(1),baseline:baselineSchema,assumptions:assumptionsSchema,targetYear:year,shocks:z.array(shockSchema).max(40),proposals:z.array(proposalSchema).max(30),adopted:z.array(z.object({proposalId:id,entryId:id}).strict()).max(30)}).strict().superRefine((s,ctx)=>{const ids=new Set(s.baseline.subjects.map(e=>e.id)),unique=(a:string[])=>new Set(a).size===a.length;if(s.targetYear<s.baseline.year||s.targetYear-s.baseline.year>500)ctx.addIssue({code:"custom",message:"Advance 0–500 years from the baseline."});if(!unique(s.baseline.subjects.map(x=>x.id))||!unique(s.shocks.map(x=>x.id))||!unique(s.proposals.map(x=>x.id))||!unique(s.adopted.map(x=>x.proposalId)))ctx.addIssue({code:"custom",message:"Duplicate simulation records."});if(s.shocks.some(x=>!ids.has(x.subjectId)||x.year<=s.baseline.year||x.year>s.targetYear)||s.proposals.some(x=>x.year<=s.baseline.year||x.year>s.targetYear||x.subjects.some(i=>!ids.has(i)))||s.adopted.some(x=>!s.proposals.some(p=>p.id===x.proposalId)))ctx.addIssue({code:"custom",message:"Simulation event is outside its scenario or date range."});});
export type UniverseScenario=z.infer<typeof scenarioSchema>;
export type SourceLore={id:string;project_id:string;type:string;name:string;summary:string|null;properties:unknown;start_year:number|null;end_year:number|null;is_secret:boolean};
export type SourceEdge={project_id:string;source_id:string;target_id:string;rel_type:string;valid_from:number|null;valid_to:number|null};
export function eligibleSubject(e:SourceLore,projectId:string,y:number){return e.project_id===projectId&&!e.is_secret&&isCanonical(e.properties)&&(SUBJECT_TYPES as readonly string[]).includes(e.type)&&(e.start_year===null||e.start_year<=y)&&(e.end_year===null||e.end_year>=y);}
function parseAge(s:string){const m=s.trim().match(/^(\d+(?:\.\d+)?)\s*(?:years?(?: old)?)?$/i);return m&&+m[1]<=1000000?+m[1]:null;}
function splitGoods(s:string){return [...new Set(s.split(/[,;\/]/).map(x=>x.trim().toLowerCase().slice(0,80)).filter(Boolean))].slice(0,24);}
export function captureBaseline(projectId:string,y:number,ids:string[],entries:SourceLore[],edges:SourceEdge[]):UniverseBaseline{
 year.parse(y);if(!ids.length||ids.length>40||new Set(ids).size!==ids.length)throw Error("Choose 1–40 distinct subjects.");
 const all=entries.filter(e=>e.project_id===projectId&&!e.is_secret&&isCanonical(e.properties));
 const past=all.filter(e=>e.type==="event"&&e.start_year!==null&&e.start_year<=y&&(e.end_year===null||e.end_year<=y));
 const selected=ids.map(i=>{const e=all.find(e=>e.id===i);if(!e||!eligibleSubject(e,projectId,y))throw Error("A subject is unavailable, restricted or outside the baseline year.");return e;});
 const subjects=selected.map(e=>{const person=e.type==="character"||e.type==="ruler",rawPop=loreFact(e.properties,"Population"),rawAge=loreFact(e.properties,"Age"),birth=loreFact(e.properties,"Birth year").trim(),birthYear=/^-?\d+$/.test(birth)?Number(birth):null;
 // Explicit birth year is preferred; start_year may mean reign or first appearance, never assume birth.
 const age=person?(birthYear!==null&&birthYear<=y&&y-birthYear<=1000000?y-birthYear:parseAge(rawAge)):null;
 const pop=person?null:parsePopulation(rawPop);
 return {id:e.id,name:e.name.slice(0,160),type:e.type,start:e.start_year,end:e.end_year,population:pop!==null&&pop>=0&&pop<=1e12?pop:null,populationBasis:rawPop.slice(0,180),age,ageBasis:age===null?"Unknown":birthYear!==null&&birthYear<=y&&age===y-birthYear?"Explicit birth year":"Age field assumed at baseline",exports:[...new Set([...splitGoods(loreFact(e.properties,"Exports")),...resourcesOf(loreProperties(e.properties))])].slice(0,24),imports:splitGoods(loreFact(e.properties,"Imports")),summary:(e.summary??"").slice(0,600),motivation:loreFact(e.properties,"Motivation").slice(0,300),memories:person?readMemories(e.properties).filter(m=>memoryAvailability(m,{year:y},past,projectId).ok).slice(-8).map(m=>({title:m.title,year:m.year??null,effect:m.effect.slice(0,300)})):[],knowledge:person?knowledgeAtYear(readKnowledge(e.properties),y).slice(-8).map(k=>({statement:k.statement.slice(0,300),state:k.state,year:k.learnedYear!})):[]};});
 const safeEdges=edges.filter(e=>e.project_id===projectId&&ids.includes(e.source_id)&&ids.includes(e.target_id)&&(e.valid_from===null||e.valid_from<=y)&&(e.valid_to===null||e.valid_to>=y)).sort((a,b)=>(a.source_id+a.target_id+a.rel_type).localeCompare(b.source_id+b.target_id+b.rel_type)).slice(0,150).map(e=>({source:e.source_id,target:e.target_id,type:e.rel_type.slice(0,80),from:e.valid_from,to:e.valid_to}));
 return baselineSchema.parse({version:1,year:y,subjects,edges:safeEdges,events:past.sort((a,b)=>b.start_year!-a.start_year!).slice(0,40).map(e=>({id:e.id,name:e.name.slice(0,160),start:e.start_year!,end:e.end_year,summary:(e.summary??"").slice(0,500)}))});
}
const clamp=(x:number,a:number,b:number)=>Math.max(a,Math.min(b,x));
export type ProjectedSubject={id:string;population:number|null;supply:number|null;pressure:number|null;age:number|null;state:"active"|"ended";tier:string|null};
export type ProjectionFrame={year:number;subjects:ProjectedSubject[];shocks:string[]};
export function projectUniverse(raw:UniverseScenario):ProjectionFrame[]{
 const s=scenarioSchema.parse(raw),{baseline:b,assumptions:a}=s;
 let state:ProjectedSubject[]=b.subjects.map(e=>({id:e.id,population:e.population,supply:e.population===null?null:100,pressure:e.population===null?null:1,age:e.age,state:"active",tier:e.type==="settlement"&&e.population!==null?tierFor(e.population):null}));
 const frames:ProjectionFrame[]=[{year:b.year,subjects:state,shocks:[]}];
 for(let y=b.year+1;y<=s.targetYear;y++){
  const current=s.shocks.filter(x=>x.year===y),previous=new Map(state.map(x=>[x.id,x]));
  const direct=state.map(v=>{const e=b.subjects.find(x=>x.id===v.id)!;if(v.state==="ended"||e.end!==null&&y>e.end)return {...v,state:"ended" as const};const shocks=current.filter(x=>x.subjectId===v.id),population=v.population===null?null:clamp(v.population*(1+a.growth/100)*shocks.reduce((p,h)=>p*(1+h.populationPercent/100),1),0,1e12),supply=v.supply===null?null:clamp(v.supply*(1+a.supplyGrowth/100)*shocks.reduce((p,h)=>p*(1+h.supplyPercent/100),1),.001,1e9);return {...v,population,supply,age:v.age===null?null:v.age+1};});
  const directById=new Map(direct.map(v=>[v.id,v]));
  state=direct.map(v=>{const e=b.subjects.find(x=>x.id===v.id)!;if(v.state==="ended"||v.population===null||v.supply===null)return v;
   const partners=[...new Set(b.edges.filter(r=>r.type==="trades_with"&&(r.to===null||r.to>=y)&&(r.source===v.id||r.target===v.id)).map(r=>r.source===v.id?r.target:r.source))];
   // Propagate one year's supplier disruption, not a perpetual compounding loss from the same shock.
   const shortages=partners.flatMap(i=>{const prev=previous.get(i),next=directById.get(i),p=b.subjects.find(e=>e.id===i);if(!prev?.supply||!next||next.state==="ended"||!next.supply||!p||!e.imports.some(x=>p.exports.includes(x)))return [];return [clamp(1-next.supply/prev.supply,0,1)];});
   const tradeLoss=shortages.length?shortages.reduce((n,x)=>n+x,0)/shortages.length*a.tradeSensitivity:0;
   const supply=clamp(v.supply*(1-tradeLoss),.001,1e9),demand=e.population&&e.population>0?100*v.population/e.population:100,pressure=clamp(demand/supply,0,100);
   const population=clamp(v.population*(1-clamp((pressure-1)*a.pressureSensitivity/100,0,.15)),0,1e12);
   return {...v,population,supply,pressure,tier:e.type==="settlement"?tierFor(population):null};
  });
  frames.push({year:y,subjects:state,shocks:current.map(x=>x.id)});
 }return frames;
}
export function simulationWarnings(s:UniverseScenario,frames:ProjectionFrame[]){
 const end=frames.at(-1)!;return end.subjects.flatMap(v=>{const e=s.baseline.subjects.find(x=>x.id===v.id)!;const warnings:string[]=[];
 if(v.population!==null&&v.pressure!==null&&v.pressure>1.5)warnings.push(e.name+": supply pressure exceeds 1.5× baseline.");
 if(v.population!==null&&e.population!==null&&e.population>0&&v.population<e.population*.5)warnings.push(e.name+": population falls below half its starting estimate.");
 if(v.state==="ended")warnings.push(e.name+": known end year reached; no further active projection.");
 if((e.type==="character"||e.type==="ruler")&&v.age===null)warnings.push(e.name+": age unavailable; no birth or death inferred.");
 if(v.population===null&&!["character","ruler"].includes(e.type))warnings.push(e.name+": no usable population figure; economic projection omitted.");
 if(e.populationBasis)warnings.push(e.name+": baseline population taken from the current lore field, not a verified historical census.");
 return warnings;});
}
