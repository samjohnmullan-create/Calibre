import type {PlanningGrid} from "./geography-planning";
import {seasonalClimate,type SeasonalClimateSettings,type SeasonalField} from "./atlas-seasonal-climate";
import {newLandOutlines} from "./lore-drafts";
import type {Pt} from "./geometry";
/** Shared orbital model, with no invented Earth months or default tilt. */
export function planningSeason(grid:PlanningGrid|null,settings:SeasonalClimateSettings|undefined,phase:number|null,hasScale:boolean):SeasonalField|null{
 if(!grid||!settings||phase===null||!hasScale)return null;
 return seasonalClimate(grid,phase,settings.axialTilt);
}
export function seasonalRoutingGrid(grid:PlanningGrid,season:SeasonalField|null):PlanningGrid{
 return season?{...grid,temperature:season.temperature,rain:Float32Array.from(season.precipitation,p=>p*12)}:grid;
}
/** Restore accepted coastlines verbatim. A missing/stale plan never
 * authorizes guessing a replacement from artwork. */
export function missingAcceptedOutlines(rings:Pt[][],existing:Pt[][]){
 return newLandOutlines(rings,existing).map(r=>r.map(p=>[...p] as Pt));
}
