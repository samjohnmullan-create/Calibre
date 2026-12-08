import {z} from "zod";
export const poleModeSchema=z.enum(["lore","land","ice","ocean"]);
export const polarSettingsSchema=z.object({north:poleModeSchema,south:poleModeSchema});
export type PolarSettings=z.infer<typeof polarSettingsSchema>;
export function polarDirection(poles:PolarSettings){
 return (["north","south"] as const).map(pole=>{
  const mode=poles[pole],edge=pole==="north"?"top":"bottom";
  return mode==="land"?pole+" pole: continuous permanent land across all longitudes along the "+edge+" edge, with an irregular equator-facing coast.":mode==="ice"?pole+" pole: ocean at the "+edge+" edge, not permanent land; sea ice is rendered later.":mode==="ocean"?pole+" pole: continuous ice-free ocean at the "+edge+" edge.":pole+" pole: follow world lore, with consistent land or ocean around all longitudes.";
 }).join(" ");
}
/** A visual annual ice cap, not a seasonal sea-ice simulation. */
export function polarIceAt(poles:PolarSettings|undefined,x:number,y:number){
 if(!poles)return false;
 const distance=polarIceDepth(x);
 return (poles.north==="ice"&&y<distance)||(poles.south==="ice"&&1-y<distance);
}
export const POLAR_ICE_RGB=[177,215,240] as const;

export function polarIceDepth(x:number){return .075+.015*Math.sin(x*Math.PI*2)+.010*Math.sin(x*Math.PI*6+.8);}
