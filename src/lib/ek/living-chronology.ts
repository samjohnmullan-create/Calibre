import {z} from "zod";
import type {Property} from "./api";
import {loreFact,setLoreFact} from "./visual-lore";
import {chronologyAxis,yearOnAxis,localYearOnAxis,type StoredAnchor} from "./chronology";

export const LIVING_CHRONOLOGY_KEY="_character_chronology";
const realmId=z.string().uuid();
const year=z.number().int().min(-2147483648).max(2147483647);
const age=z.number().finite().min(0).max(1000000000);
const rate=z.number().finite().min(0).max(1000000);
const rates=z.object({experienceRate:rate,ageRate:rate}).strict();
const checkpointSchema=z.object({realmId,year,age,experienceRate:rate,ageRate:rate}).strict();
const journeySchema=z.object({id:z.string().uuid(),title:z.string().trim().min(1).max(100),fromRealmId:realmId,departureYear:year,toRealmId:realmId,arrivalYear:year,experiencedYears:age,biologicalYears:age,destinationRates:rates,eventId:z.string().uuid().optional(),notes:z.string().trim().max(600)}).strict();
export const livingChronologySchema=z.object({checkpoint:checkpointSchema,journeys:z.array(journeySchema).max(60)}).strict().superRefine((v,ctx)=>{
 if(new Set(v.journeys.map(j=>j.id)).size!==v.journeys.length)ctx.addIssue({code:"custom",message:"Journey IDs must be distinct.",path:["journeys"]});
});
export type LivingChronology=z.infer<typeof livingChronologySchema>;
export type Journey=LivingChronology["journeys"][number];
export type ChronologyCheckpoint=LivingChronology["checkpoint"];
export function readLivingChronology(properties:unknown):LivingChronology|null{
 try{const parsed=livingChronologySchema.safeParse(JSON.parse(loreFact(properties,LIVING_CHRONOLOGY_KEY)||"null"));return parsed.success?parsed.data:null;}catch{return null;}
}
export function writeLivingChronology(properties:Property[],value:LivingChronology|null):Property[]{
 return setLoreFact(properties,LIVING_CHRONOLOGY_KEY,value?JSON.stringify(livingChronologySchema.parse(value)):"");
}
export type JourneyInterval={journey:Journey;departure:number;arrival:number;ageAtDeparture:number;experienceAtDeparture:number;ageAtArrival:number;experienceAtArrival:number};
type Schedule={axis:ReturnType<typeof chronologyAxis>;intervals:JourneyInterval[];errors:string[]};
const tolerance=1e-8;
/** The checkpoint is an explicitly recorded age, not an inferred birth. Rates are
 * personal years per local calendar year; travel durations are recorded separately.
 * The authored journey order is authoritative; ambiguous alignment never yields an age. */
export function journeySchedule(value:LivingChronology,realmIds:readonly string[],anchors:readonly StoredAnchor[]):Schedule{
 const cp=value.checkpoint,axis=chronologyAxis(realmIds,anchors,cp.realmId),intervals:JourneyInterval[]=[],errors:string[]=[];
 if(!axis.transforms.has(cp.realmId))return {axis,intervals,errors:["The age checkpoint has no available world."]};
 let realm=cp.realmId,local=cp.year,at=cp.year,bio=cp.age,experienced=0,ageRate=cp.ageRate,experienceRate=cp.experienceRate;
 for(const j of value.journeys){
  if(j.fromRealmId!==realm){errors.push(j.title+": departure world does not match the previous location.");break;}
  const departure=yearOnAxis(axis,j.fromRealmId,j.departureYear),arrival=yearOnAxis(axis,j.toRealmId,j.arrivalYear);
  if(departure===null||arrival===null){errors.push(j.title+": no consistent calendar alignment for the journey.");break;}
  if(departure<at-tolerance||j.departureYear<local-tolerance){errors.push(j.title+": departure precedes the previous recorded arrival or checkpoint.");break;}
  if(arrival<departure-tolerance){errors.push(j.title+": arrival precedes departure on the shared chronology.");break;}
  const residence=Math.max(0,j.departureYear-local);
  const ageAtDeparture=bio+residence*ageRate,experienceAtDeparture=experienced+residence*experienceRate;
  bio=ageAtDeparture+j.biologicalYears;experienced=experienceAtDeparture+j.experiencedYears;
  if(!Number.isFinite(bio)||!Number.isFinite(experienced)){errors.push(j.title+": elapsed time is out of range.");break;}
  intervals.push({journey:j,departure,arrival:Math.max(departure,arrival),ageAtDeparture,experienceAtDeparture,ageAtArrival:bio,experienceAtArrival:experienced});
  realm=j.toRealmId;local=j.arrivalYear;at=Math.max(departure,arrival);ageRate=j.destinationRates.ageRate;experienceRate=j.destinationRates.experienceRate;
 }
 return {axis,intervals,errors};
}
export type LivingPerspective={status:"resident";realmId:string;localYear:number;biologicalAge:number;experiencedSinceCheckpoint:number}|{status:"in-transit";journeyId:string;title:string}|{status:"unknown";reason:string};
export function livingPerspective(value:LivingChronology,viewRealmId:string,viewYear:number,realmIds:readonly string[],anchors:readonly StoredAnchor[]):LivingPerspective{
 const schedule=journeySchedule(value,realmIds,anchors),cp=value.checkpoint;
 if(schedule.errors.length)return {status:"unknown",reason:schedule.errors[0]!};
 const when=yearOnAxis(schedule.axis,viewRealmId,viewYear);
 if(when===null)return {status:"unknown",reason:"The selected calendar cannot be aligned with the checkpoint."};
 if(when<cp.year-tolerance)return {status:"unknown",reason:"The requested date precedes the recorded age checkpoint."};
 let realmId=cp.realmId,local=cp.year,age=cp.age,experienced=0,ageRate=cp.ageRate,experienceRate=cp.experienceRate;
 for(const i of schedule.intervals){
  if(when<i.departure-tolerance)break;
  if(when<i.arrival-tolerance)return {status:"in-transit",journeyId:i.journey.id,title:i.journey.title};
  // At a simultaneous departure/arrival use the destination, including any
  // explicitly recorded personal time spent in transit.
  realmId=i.journey.toRealmId;local=i.journey.arrivalYear;age=i.ageAtArrival;experienced=i.experienceAtArrival;
  ageRate=i.journey.destinationRates.ageRate;experienceRate=i.journey.destinationRates.experienceRate;
 }
 const localYear=localYearOnAxis(schedule.axis,realmId,when);
 if(localYear===null)return {status:"unknown",reason:"The current location's date cannot be converted."};
 const elapsed=Math.max(0,localYear-local),biologicalAge=age+elapsed*ageRate,experiencedSinceCheckpoint=experienced+elapsed*experienceRate;
 if(!Number.isFinite(biologicalAge)||!Number.isFinite(experiencedSinceCheckpoint))return {status:"unknown",reason:"Elapsed time exceeds the supported range."};
 return {status:"resident",realmId,localYear,biologicalAge,experiencedSinceCheckpoint};
}
/** Do not inject unverified current ages or notes into generated content. */
export function livingChronologyContext(properties:unknown,viewRealmId:string,viewYear:number,realmIds:readonly string[],anchors:readonly StoredAnchor[]){
 const value=readLivingChronology(properties);
 if(!value)return undefined;
 const p=livingPerspective(value,viewRealmId,viewYear,realmIds,anchors);
 if(p.status==="unknown")return undefined;
 return p.status==="resident"?{status:p.status,realmId:p.realmId,localYear:p.localYear,estimatedBiologicalAge:p.biologicalAge,experiencedYearsSinceCheckpoint:p.experiencedSinceCheckpoint}: {status:p.status,journey:p.title};
}
