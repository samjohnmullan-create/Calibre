import {z} from "zod";
import type {WorldPlan} from "./world-plan";
import {plannedLandMask} from "./world-geography";

export const landBalanceSchema=z.enum(["lore","mostly ocean with islands","balanced","mostly land with inland seas"]);
export type LandBalance=z.infer<typeof landBalanceSchema>;
const targets={
 "mostly ocean with islands":{label:"Mostly sea",min:.05,max:.24,aim:.17},
 balanced:{label:"Balanced",min:.25,max:.55,aim:.35},
 "mostly land with inland seas":{label:"Mostly land",min:.55,max:.85,aim:.68},
} as const;
export function worldLandBalanceTarget(balance:LandBalance){return balance==="lore"?null:targets[balance];}
export function plannedLandCoverage(plan:Pick<WorldPlan,"landmasses"|"lakes">){
 if(!plan.landmasses?.length)return null;
 const mask=plannedLandMask(plan,128,128);
 return mask.reduce((n,v)=>n+v,0)/mask.length;
}
export function landBalanceDirection(balance:LandBalance,shares?:readonly number[]){
 if(balance==="lore")return "Follow the author's stated land and water coverage; preserve any explicit authored outlines.";
 const t=targets[balance];
 const absolute=shares?.length?` Approximate major-continent areas as fractions of the entire rectangle (not widths): ${shares.map(s=>(s*t.aim).toFixed(4)).join(", ")}. These are guides, not exact sizes; honour authored geography.`:"";
 return `LAND COVERAGE REQUIREMENT — ${t.label}: aim for ${Math.round(t.aim*100)}% land; acceptable range ${Math.round(t.min*100)}–${Math.round(t.max*100)}% of the entire normalized rectangular map, excluding lakes. Calculate approximate polygon areas before returning. Major continents must occupy substantial map area rather than being a row of small similarly sized islands. Fit the coastlines, mountain ranges, rivers, lakes and biomes together inside that coverage. If authored geography specifies a different coverage, the author can select Follow lore instead.`+absolute;
}
export function assertWorldLandBalance(plan:WorldPlan,balance:LandBalance){
 if(balance==="lore")return;
 const t=targets[balance],fraction=plannedLandCoverage(plan);
 if(fraction===null||fraction<t.min||fraction>t.max)throw Error(`Spark proposed ${Math.round((fraction??0)*100)}% land, outside the ${t.label.toLowerCase()} range (${Math.round(t.min*100)}–${Math.round(t.max*100)}%). No artwork was requested. Change land/sea to Follow lore if that geography is intentional, or generate a new plan.`);
}
