import type { Property } from "./api";
export const CANON_KEY = "_canon_status";
export const CANON_STATES = ["canon", "draft", "disputed", "alternate"] as const;
export type CanonState = typeof CANON_STATES[number];
export const CANON_LABELS: Record<CanonState,string> = {canon:"Established canon",draft:"Draft / experimental",disputed:"Disputed account",alternate:"Alternate continuity"};
const isKey=(key:unknown)=>typeof key==="string"&&key.trim().toLowerCase()===CANON_KEY;
export function canonState(properties:unknown):CanonState {
  if(!Array.isArray(properties))return "canon";
  const values=properties.filter(p=>p&&isKey(p.key));
  if(!values.length)return "canon";
  if(values.length!==1)return "draft";
  const value=values[0]?.value;
  return CANON_STATES.includes(value as CanonState)?value as CanonState:"draft";
}
export function setCanonState(properties:Property[],state:CanonState):Property[] {
  if(!CANON_STATES.includes(state))throw new Error("Invalid canon state");
  return [...properties.filter(p=>!isKey(p.key)),{key:CANON_KEY,value:state}];
}
export function isCanonical(properties:unknown):boolean {return canonState(properties)==="canon";}
