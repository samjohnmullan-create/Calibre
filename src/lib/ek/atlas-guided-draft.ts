import {z} from "zod";
import {fullAtlasWorldInputSchema} from "./atlas-full-world";
import {approvedCoastlinesSchema} from "./approved-coastlines";
import {assertApprovedCoastlines} from "./coastline-study";
import {worldPlanInputSchema,type WorldPlan} from "./world-plan";
import {worldPlanningInputSchema} from "./world-planning-input";
import {atlasWorldArtworkModelSchema} from "./atlas-map-queue";
export const guidedPhysicalLayers=["elevation","hydrology","climate","biomes"] as const;
export type GuidedPhysicalLayer=typeof guidedPhysicalLayers[number];
export const guidedPresentationSchema=z.object({size:z.enum(["2048x1024","4096x2048"]),styleRef:z.string().min(1).max(128),artworkModel:atlasWorldArtworkModelSchema.nullable(),regionDensity:z.enum(["off","sparse","moderate","dense"])}).refine(p=>p.artworkModel!=="bytedance-seed/seedream-5-5"||p.size==="2048x1024","Seedream requires standard globe resolution.");
export type GuidedPresentation=z.infer<typeof guidedPresentationSchema>;
export const guidedRequestSchema=fullAtlasWorldInputSchema.omit({id:true}).extend({
 size:z.enum(["2048x1024","4096x2048"]),approvedCoastlines:approvedCoastlinesSchema,
 north:z.literal(90),south:z.literal(-90),spanKm:z.number().positive(),
 coastlineDetail:z.literal("exact"),
}).refine(p=>p.artworkModel!=="bytedance-seed/seedream-5-5"||p.size==="2048x1024","Seedream requires standard globe resolution.");
export type GuidedRequest=z.infer<typeof guidedRequestSchema>;
const layer=z.enum(guidedPhysicalLayers);
export const guidedDraftSchema=z.object({
 version:z.literal(1),request:guidedRequestSchema,coastlineLocked:z.boolean(),
 physical:worldPlanInputSchema.nullable(),approved:z.array(layer).max(4),
 planning:z.object({id:z.string().uuid(),startedAt:z.number().int().nonnegative()}).nullable(),
 error:z.string().max(1000).nullable(),
}).superRefine((draft,ctx)=>{
 if(draft.approved.some((value,i)=>value!==guidedPhysicalLayers[i])||
    (!draft.coastlineLocked&&(!!draft.physical||!!draft.planning||draft.approved.length>0))||
    (!draft.physical&&draft.approved.length>0)||
    (!!draft.planning&&(!!draft.physical||draft.approved.length>0))||
    (draft.physical&&!matchesGuidedCoast(draft.request,draft.physical))){
   ctx.addIssue({code:z.ZodIssueCode.custom,message:"Invalid guided layer approvals or physical geography."});
 }
});
export type GuidedDraft=z.infer<typeof guidedDraftSchema>;
export type GuidedRevision={revision:number;createdAt:string;draft:GuidedDraft};
export type GuidedHistory={revision:number;createdAt:string;coastlineLocked:boolean;physical:boolean;approved:number;planning:boolean};
export const guidedChangeSchema=z.discriminatedUnion("kind",[
 z.object({kind:z.literal("capture"),request:guidedRequestSchema}),
 z.object({kind:z.literal("lock")}),
 z.object({kind:z.literal("unlock")}),
 z.object({kind:z.literal("approve"),layer}),
 z.object({kind:z.literal("reopen"),layer}),
 z.object({kind:z.literal("discardPhysical")}),
 z.object({kind:z.literal("presentation"),settings:guidedPresentationSchema}),
 z.object({kind:z.literal("recover")}),
 z.object({kind:z.literal("restore"),revision:z.number().int().positive()}),
]);
export type GuidedChange=z.infer<typeof guidedChangeSchema>;
export const GUIDED_PLANNING_LEASE_MS=15*60*1000;
export function matchesGuidedCoast(request:GuidedRequest,plan:WorldPlan){
 const coast=request.approvedCoastlines;
 return !plan.sourceImagePath&&!plan.elevation.sourceImagePath&&!plan.layerBasis&&
  JSON.stringify(plan.landmasses)===JSON.stringify(coast.rings)&&
  JSON.stringify(plan.polarSettings)===JSON.stringify(coast.poles)&&
  plan.spanKm===request.spanKm&&plan.latitudes.north===90&&plan.latitudes.south===-90&&
  plan.coastlineSeed===coast.proceduralSeed&&plan.coastlineSource===(coast.proceduralSeed===undefined?"image-silhouette":"procedural");
}
export function guidedPlanningInput(request:GuidedRequest){
 return worldPlanningInputSchema.parse({...request,aspect:2,globeTexture:true,imageDataUrl:null});
}
export function changeGuidedDraft(current:GuidedDraft|null,action:GuidedChange,now=Date.now()):GuidedDraft{
 if(current?.planning){
  if(action.kind!=="recover"||now-current.planning.startedAt<GUIDED_PLANNING_LEASE_MS)
   throw Error("A terrain planning request is still recorded. Refresh before making another change.");
  return guidedDraftSchema.parse({...current,planning:null,error:"The previous planning request could not be confirmed. Review Spark Activity and coin history before choosing to retry."});
 }
 if(action.kind==="capture"){
  if(current?.coastlineLocked)throw Error("Unlock the saved coastline before replacing it. Previous revisions are retained.");
  assertApprovedCoastlines(action.request.approvedCoastlines,action.request.landBalance);
  return guidedDraftSchema.parse({version:1,request:action.request,coastlineLocked:false,physical:null,approved:[],planning:null,error:null});
 }
 if(!current)throw Error("Save a coastline first.");
 let next:GuidedDraft;
 switch(action.kind){
  case "lock":next={...current,coastlineLocked:true,error:null};break;
  case "unlock":next={...current,coastlineLocked:false,physical:null,approved:[],error:null};break;
  case "approve":{
   if(!current.physical||guidedPhysicalLayers[current.approved.length]!==action.layer)throw Error("Review and approve the preceding physical layers first.");
   next={...current,approved:[...current.approved,action.layer]};break;
  }
  case "reopen":{
   const index=current.approved.indexOf(action.layer);if(index<0)throw Error("That layer has not been approved.");
   next={...current,approved:current.approved.slice(0,index)};break;
  }
  case "presentation":{
   const settings=guidedPresentationSchema.parse(action.settings);
   next={...current,request:{...current.request,...settings,artworkModel:settings.artworkModel??undefined}};break;
  }
  case "discardPhysical":
   if(current.approved.length)throw Error("Reopen elevation before replacing the physical plan.");
   next={...current,physical:null,error:null};break;
  default:throw Error("Unsupported draft change.");
 }
 return guidedDraftSchema.parse(next);
}
export function startGuidedPlanning(current:GuidedDraft,id:string,now=Date.now()){
 if(!current.coastlineLocked||current.physical||current.planning)throw Error("Approve the coastline and finish the existing physical draft first.");
 assertApprovedCoastlines(current.request.approvedCoastlines,current.request.landBalance);
 return guidedDraftSchema.parse({...current,planning:{id,startedAt:now},error:null});
}
export function finishGuidedPlanning(current:GuidedDraft,id:string,physical:WorldPlan|null,error:string|null){
 if(current.planning?.id!==id)throw Error("The planning revision is no longer current.");
 return guidedDraftSchema.parse({...current,planning:null,physical,approved:[],error:error?.slice(0,1000)??null});
}
export function canRenderGuided(draft:GuidedDraft|null|undefined):draft is GuidedDraft&{physical:WorldPlan}{
 return !!draft?.coastlineLocked&&!!draft.physical&&!draft.planning&&draft.approved.length===guidedPhysicalLayers.length&&matchesGuidedCoast(draft.request,draft.physical);
}
