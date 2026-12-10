import {z} from "zod";
import type {SpatialRecord} from "./atlas-spatial-context";
import {automaticContextAllowed} from "./world-context";
const uuid=z.string().uuid();
export const journeyPlanSchema=z.object({id:uuid,characterId:uuid,fromId:uuid,toId:uuid,method:z.enum(["foot","horse","caravan","ship","galley"]),departureDay:z.number().int().min(1).max(1000000),arrivalDay:z.number().int().min(1).max(1000000),notes:z.string().max(600),orbitPhase:z.number().int().min(0).max(11).optional(),status:z.enum(["planned","travelling","arrived"])}).strict().refine(p=>p.fromId!==p.toId&&p.arrivalDay>=p.departureDay,"Choose distinct locations and ordered days.");
export type JourneyPlan=z.infer<typeof journeyPlanSchema>;
export function readJourneyPlans(value:unknown):JourneyPlan[]{const p=z.array(journeyPlanSchema).max(20).safeParse(value??[]);return p.success?p.data:[];}
export function journeyPlanContext(plans:JourneyPlan[],lore:readonly {id:string;project_id:string;name:string;type:string;is_secret:boolean;properties:unknown;start_year?:number|null;end_year?:number|null}[],projectId:string,year:number|null,records:SpatialRecord[]){
 const allowed=new Map(lore.filter(e=>automaticContextAllowed(e,projectId,year)&&(year==null||e.end_year==null||e.end_year>=year)).map(e=>[e.id,e]));
 return plans.flatMap(p=>{
  const c=allowed.get(p.characterId),a=allowed.get(p.fromId),b=allowed.get(p.toId);
  if(!c||!["character","ruler"].includes(c.type)||!a||!b)return [];
  const route=records.find((r):r is Extract<SpatialRecord,{kind:"journey"}>=>r.kind==="journey"&&((r.fromId===p.fromId&&r.toId===p.toId)||(r.fromId===p.toId&&r.toId===p.fromId)));
  const label={foot:"On foot",horse:"Horseback",caravan:"Caravan / wagon",ship:"Sailing ship",galley:"Rowed galley"}[p.method];
  const annual=route?.travelDays.find(t=>t.method===label)?.days??route?.terrain?.find(t=>t.method===p.method&&t.phase===undefined)?.days??null;
  const seasonal=p.orbitPhase===undefined?null:route?.terrain?.find(t=>t.method===p.method&&t.phase===p.orbitPhase)?.days??null;
  const estimate=p.orbitPhase===undefined?annual:seasonal;
  const plannedDays=p.arrivalDay-p.departureDay+1;
  return [{id:p.id,character:c.name,from:a.name,to:b.name,method:p.method,departureDay:p.departureDay,arrivalDay:p.arrivalDay,status:p.status,notes:p.notes,orbitPhase:p.orbitPhase,estimatedDays:estimate,annualEstimateDays:annual,possibleConflict:estimate!==null&&plannedDays+.5<estimate,basis:"Author-relative story days; planned or recorded by the author, not an automatic canon event. Travel estimate is current mapped evidence, not a guaranteed arrival date. A chosen orbital phase uses a separate terrain proposal, not a verified seasonal road itinerary."}];
 });
}
