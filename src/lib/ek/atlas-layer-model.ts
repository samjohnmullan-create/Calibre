import {z} from "zod";
import type {WorldPlan} from "./world-plan";
import type {ElevationModel} from "./elevation";
import {cleanModel} from "./elevation";
import {cleanLatitudes,type Latitudes} from "./climate";
import type {Hydrology} from "./hydrology";

/** Dependency order, not display/z-order. Natural and political regions are
 * independent, and artwork never depends on political or settlement overlays.
 * Preliminary rainfall for drainage is calculated from planet + elevation;
 * the final climate assessment takes accepted lakes into account. */
export const atlasLayerIds=["planet","coastlines","elevation","hydrology","climate","biomes","naturalRegions","resources","settlements","politicalRegions","infrastructure","artwork"] as const;
export type AtlasLayerId=typeof atlasLayerIds[number];
type Definition={label:string;dependsOn:readonly AtlasLayerId[];description:string};
export const atlasLayers:Record<AtlasLayerId,Definition>={
 planet:{label:"Planet & scale",dependsOn:[],description:"Projection, dimensions, scale and latitude settings."},
 coastlines:{label:"Land & oceans",dependsOn:["planet"],description:"Permanent land outlines and polar settings."},
 elevation:{label:"Elevation & geology",dependsOn:["coastlines"],description:"Heightfield inputs, mountain ranges and relief."},
 hydrology:{label:"Rivers & lakes",dependsOn:["coastlines","elevation"],description:"Accepted water features; drainage follows terrain."},
 climate:{label:"Climate",dependsOn:["planet","coastlines","elevation","hydrology"],description:"Derived temperature and rainfall; recalculated from current inputs."},
 biomes:{label:"Biomes & ecology",dependsOn:["coastlines","hydrology","climate"],description:"Authored biome zones and natural classifications."},
 naturalRegions:{label:"Natural regions",dependsOn:["elevation","hydrology","climate","biomes"],description:"Landforms, ecological regions and drainage basins."},
 resources:{label:"Resources",dependsOn:["elevation","hydrology","biomes"],description:"Minerals, fertile land, species and plant availability."},
 settlements:{label:"Civilisation",dependsOn:["naturalRegions","resources","hydrology"],description:"Cities, ports, populations and cultural geography."},
 politicalRegions:{label:"Political regions",dependsOn:["settlements","naturalRegions"],description:"States, borders and claims, with historical validity."},
 infrastructure:{label:"Trade & infrastructure",dependsOn:["settlements","resources","politicalRegions","elevation","hydrology"],description:"Routes, roads, ports and transport networks."},
 artwork:{label:"Base artwork",dependsOn:["coastlines","elevation","hydrology","climate","biomes"],description:"Physical map illustration; labels, borders and tokens remain overlays."},
};
export const atlasLayerIdSchema=z.enum(atlasLayerIds);
const revisionSchema=z.string().regex(/^r1:[0-9a-f]{16}:[0-9]+$/);
const revisionRecordSchema=z.object({layer:atlasLayerIdSchema,revision:revisionSchema,inputs:z.partialRecord(atlasLayerIdSchema,revisionSchema)});
/** The initial accepted physical basis, stored beside the existing plan.
 * Immutable in this release. It is NOT a history of every subsequent edit. */
export const atlasLayerBasisSchema=z.object({version:z.literal(1),records:z.array(revisionRecordSchema).max(atlasLayerIds.length)}).superRefine((basis,ctx)=>{
 const seen=new Map<AtlasLayerId,string>();
 for(const record of basis.records){
  const deps=atlasLayers[record.layer].dependsOn;
  if(seen.has(record.layer)||Object.keys(record.inputs).length!==deps.length||deps.some(dep=>seen.get(dep)!==record.inputs[dep]||!seen.has(dep))){
   ctx.addIssue({code:z.ZodIssueCode.custom,message:"Invalid layer dependency basis."});return;
  }
  seen.set(record.layer,record.revision);
 }
});
export type AtlasLayerBasis=z.infer<typeof atlasLayerBasisSchema>;
export type AtlasLayerRecord=z.infer<typeof revisionRecordSchema>;
type Values=Partial<Record<AtlasLayerId,unknown>>;
function canonical(value:unknown):unknown{
 if(Array.isArray(value))return value.map(canonical);
 if(value&&typeof value==="object")return Object.fromEntries(Object.entries(value).filter(([,v])=>v!==undefined).sort(([a],[b])=>a<b?-1:a>b?1:0).map(([k,v])=>[k,canonical(v)]));
 return value;
}
/** Stable, non-security content revision fingerprint. Not an authorization
 * mechanism or proof of equality for untrusted clients. */
export function layerRevision(value:unknown){
 const s=JSON.stringify(canonical(value))??"null";let a=2166136261,b=0x9e3779b9;
 for(let i=0;i<s.length;i++){const c=s.charCodeAt(i);a=Math.imul(a^c,16777619);b=Math.imul(b^c,2246822519);}
 return "r1:"+(a>>>0).toString(16).padStart(8,"0")+(b>>>0).toString(16).padStart(8,"0")+":"+s.length;
}
export function buildAtlasLayerBasis(values:Values):AtlasLayerBasis{
 const records:AtlasLayerRecord[]=[],known=new Map<AtlasLayerId,string>();
 for(const layer of atlasLayerIds){
  if(values[layer]===undefined||values[layer]===null||atlasLayers[layer].dependsOn.some(dep=>!known.has(dep)))continue;
  const revision=layerRevision(values[layer]),inputs=Object.fromEntries(atlasLayers[layer].dependsOn.map(dep=>[dep,known.get(dep)!]));
  records.push({layer,revision,inputs});known.set(layer,revision);
 }
 return atlasLayerBasisSchema.parse({version:1,records});
}
export const trackedPhysicalLayers=new Set<AtlasLayerId>(["planet","coastlines","elevation","hydrology","climate","biomes","artwork"]);
function terrainValue(model:ElevationModel){
 const {sourceImagePath:_path,notes:_notes,...data}=cleanModel(model);
 // Labels and notes do not change the underlying heightfield.
 return {...data,peaks:data.peaks.map(({name:_name,...peak})=>peak)};
}
function waterValue(water:Pick<Hydrology,"rivers"|"lakes">){
 return {rivers:water.rivers.map(r=>r.pts),lakes:water.lakes.map(l=>l.pts)};
}
export type PhysicalLayerInputs={plan:WorldPlan;spanKm:number|null;latitudes:Latitudes;aspect:number;imagePath:string|null;elevation:ElevationModel|null;water:Pick<Hydrology,"rivers"|"lakes">|null};
export function physicalLayerValues(input:PhysicalLayerInputs):Values{
 const {plan,spanKm,latitudes,aspect,imagePath,elevation,water}=input;
 const validPlanet=Number.isFinite(spanKm)&&!!spanKm&&spanKm>0&&Number.isFinite(aspect)&&aspect>0;
 return {
  planet:validPlanet?{spanKm,aspect:Math.round(aspect*1000000)/1000000,latitudes:cleanLatitudes(latitudes)}:undefined,
  coastlines:plan.landmasses?.length?{rings:plan.landmasses,poles:plan.polarSettings??null}:undefined,
  elevation:elevation?terrainValue(elevation):undefined,
  hydrology:water?waterValue(water):undefined,
  climate:{model:plan.climateFeedback??"earth-like-annual-v1",...(plan.seasonalClimate?{seasonal:plan.seasonalClimate}:{})},
  biomes:{model:"natural-classification-v1",zones:plan.biomes,custom:plan.customBiomes??[]},
  artwork:imagePath?{imagePath}:undefined,
 };
}
export function acceptedPhysicalBasis(plan:WorldPlan,aspect:number,imagePath:string|null,spanKm=plan.spanKm){
 return buildAtlasLayerBasis(physicalLayerValues({plan,aspect,imagePath,spanKm,latitudes:plan.latitudes,elevation:plan.elevation,water:plan}));
}
export type LayerReviewStatus="matches"|"edited"|"review"|"missing"|"untracked"|"unverified"|"derived";
export type LayerReview={id:AtlasLayerId;status:LayerReviewStatus;changedInputs:AtlasLayerId[]};
/** Compare current documents to the accepted basis. Missing prerequisites
 * and transitive changes are review signals, not destructive invalidation.
 * No generated feature or author's lore is removed or rewritten. */
export function reviewAtlasLayers(basis:AtlasLayerBasis,values:Values,tracked:ReadonlySet<AtlasLayerId>=trackedPhysicalLayers):LayerReview[]{
 const old=new Map(basis.records.map(record=>[record.layer,record])),current=new Map<AtlasLayerId,AtlasLayerRecord>(),rows:LayerReview[]=[];
 for(const id of atlasLayerIds){
  const defs=atlasLayers[id],record=old.get(id);
  if(!tracked.has(id)){rows.push({id,status:"untracked",changedInputs:[]});continue;}
  if(values[id]===undefined||values[id]===null){rows.push({id,status:"missing",changedInputs:[]});continue;}
  const changedInputs=defs.dependsOn.filter(dep=>!current.has(dep)||record?.inputs[dep]!==current.get(dep)?.revision||rows.some(r=>r.id===dep&&["review","edited","missing","unverified"].includes(r.status)));
  const revision=layerRevision(values[id]),complete=defs.dependsOn.every(dep=>current.has(dep));
  if(complete)current.set(id,{layer:id,revision,inputs:Object.fromEntries(defs.dependsOn.map(dep=>[dep,current.get(dep)!.revision]))});
  const status:LayerReviewStatus=!complete?"review":!record?"unverified":changedInputs.length?"review":revision!==record.revision?"edited":id==="climate"?"derived":"matches";
  rows.push({id,status,changedInputs});
 }
 return rows;
}
