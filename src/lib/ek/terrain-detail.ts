import {z} from "zod";
import {bbox,type Pt} from "./geometry";
import type {WorldPlan} from "./world-plan";

export const reliefDetailModeSchema=z.enum(["smooth","natural","rugged"]);
export type ReliefDetailMode=z.infer<typeof reliefDetailModeSchema>;
const coord=z.number().min(0).max(1);
const areaSchema=z.object({x0:coord,y0:coord,x1:coord,y1:coord}).refine(r=>r.x0<=r.x1&&r.y0<=r.y1,"Invalid water protection area");
export const terrainDetailSchema=z.object({
 version:z.literal(1),seed:z.number().int().min(0).max(4294967295),
 mode:z.enum(["natural","rugged"]),aspect:z.number().min(.25).max(4),wrapLongitude:z.boolean(),
 waterBuffers:z.array(areaSchema).max(70),
});
export type TerrainDetail=z.infer<typeof terrainDetailSchema>;
const clamp=(x:number)=>Math.min(1,Math.max(0,x));
const smooth=(x:number)=>{const t=clamp(x);return t*t*(3-2*t);};
function randomAt(x:number,y:number,seed:number){
 let h=(seed^Math.imul(x,374761393)^Math.imul(y,668265263))|0;
 h=Math.imul(h^(h>>>13),1274126177);
 return ((h^(h>>>16))>>>0)/4294967295;
}
function noise(x:number,y:number,frequency:number,d:TerrainDetail,salt:number){
 const columns=Math.max(2,Math.round(frequency*d.aspect)),u=x*columns,v=y*frequency,ix=Math.floor(u),iy=Math.floor(v);
 const tx=smooth(u-ix),ty=smooth(v-iy);
 const at=(a:number,b:number)=>randomAt(d.wrapLongitude?((a%columns)+columns)%columns:a,b,(d.seed+salt)>>>0);
 const a=at(ix,iy)*(1-tx)+at(ix+1,iy)*tx,b=at(ix,iy+1)*(1-tx)+at(ix+1,iy+1)*tx;
 return a*(1-ty)+b*ty;
}
/** Coherent, seeded valley/shoulder relief. It only reshapes established
 * highlands, never creates higher summits or invents terrain in a flat lowland. */
export function detailedElevation(base:number,lowland:number,x:number,y:number,anchorWeight:number,d:TerrainDetail){
 if(base<=lowland||anchorWeight<=0)return base;
 let weight=smooth(anchorWeight);
 if(d.wrapLongitude)weight*=smooth(Math.min(y,1-y)/.045);
 // Conservative envelopes preserve every point of existing planned river and
 // lake geometry, with a smooth transition outside the protected envelope.
 for(const r of d.waterBuffers){
  const dx=Math.max(0,r.x0-x,x-r.x1),dy=Math.max(0,r.y0-y,y-r.y1);
  let longitude=dx;
  if(d.wrapLongitude)longitude=Math.min(dx,Math.max(0,r.x0-(x+1),(x+1)-r.x1),Math.max(0,r.x0-(x-1),(x-1)-r.x1));
  weight=Math.min(weight,smooth(Math.hypot(longitude*d.aspect,dy)/.018));
  if(weight===0)return base;
 }
 const broad=noise(x,y,11,d,71),middle=noise(x,y,29,d,709),fine=noise(x,y,61,d,7109);
 const valley=(1-Math.abs(2*broad-1))*.52+(1-Math.abs(2*middle-1))*.32+fine*.16;
 const rugged=d.mode==="rugged",drop=Math.min(rugged?1050:540,(base-lowland)*(rugged ? .34 : .21));
 return Math.max(lowland,base-drop*weight*valley);
}
/** Attach the sampled terrain recipe before fallback drainage is calculated.
 * Saved worlds and authored sketch workflows are not retroactively refined. */
export function prepareWorldTerrain(plan:WorldPlan,mode:ReliefDetailMode,seed:number,aspect:number,world:boolean):WorldPlan{
 if(mode==="smooth"||!plan.landmasses?.length||plan.sourceImagePath||plan.elevation.sourceImagePath||plan.elevation.detail)return plan;
 const waterBuffers=[...plan.rivers,...plan.lakes].flatMap(s=>s.pts.length?[bbox(s.pts as Pt[])]:[]);
 const detail=terrainDetailSchema.parse({version:1,seed:seed>>>0,mode,aspect,wrapLongitude:world,waterBuffers});
 return {...plan,elevation:{...plan.elevation,detail}};
}
export function terrainPlanningDirection(mode:ReliefDetailMode){
 return "Shape major mountain ranges as connected belts with varied orientations, widths and elevations. Include lower foothill ridges, valleys and broad uplands where consistent with the geography; avoid a uniform scattering of identical peaks. Keep ridge crests inland and preserve established elevations and terrain from lore. "+(mode==="rugged"?"Prefer rugged, deeply dissected mountain flanks where appropriate.":mode==="natural"?"Prefer varied relief, gentle-to-steep slope transitions and natural valleys.":"Use the planned anchor relief without procedural flank detail.");
}
