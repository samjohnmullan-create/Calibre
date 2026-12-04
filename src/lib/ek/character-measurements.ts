import type { Property } from "./api";

const MEASUREMENTS = {
  Height: "height",
  Weight: "weight",
  "Apparent age": "apparent-age",
} as const;

/** Older deep-dive measurement facts are retained until explicitly reconciled.
 * Species keep their own descriptive measurements; only individuals use aliases. */
export function characterMeasurementForDeepField(type:string,pack:string,field:string):string|undefined {
  if ((type!=="character"&&type!=="ruler")||pack!=="vitals") return undefined;
  return Object.entries(MEASUREMENTS).find(([,id])=>id===field)?.[0];
}
export function legacyMeasurementKey(key:string):string|undefined {
  const id=MEASUREMENTS[key as keyof typeof MEASUREMENTS];
  return typeof id==="string" ? "Deep dive · vitals · "+id : undefined;
}
export function legacyCharacterMeasurement(properties:readonly Property[],key:string):string {
  const legacy=legacyMeasurementKey(key);
  return legacy ? properties.find(p=>p.key===legacy)?.value??"" : "";
}
