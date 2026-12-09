import {z} from "zod";
import {loreBoundary} from "./lore-drafts";
import {MAX_APPROVED_COASTLINE_VERTICES} from "./approved-coastlines";
import type {Pt} from "./geometry";
export const loreOverlayKinds=["continent","region","political","culture","settlement","resource","route"] as const;
export type LoreOverlayKind=typeof loreOverlayKinds[number];
export const loreOverlayKindSchema=z.enum(loreOverlayKinds);
export const loreOverlayDefinitions:Record<LoreOverlayKind,{label:string;category:string;name:string;color:string;types:readonly string[];shape:"area"|"marker"|"line"}>={
 continent:{label:"Continent",category:"landmass",name:"Lore continents",color:"#a08c5b",types:["continent"],shape:"area"},
 region:{label:"Natural region",category:"natural",name:"Lore natural regions",color:"#73956b",types:["region","biome"],shape:"area"},
 political:{label:"Political territory",category:"political",name:"Lore political territories",color:"#c0504d",types:["kingdom","territory"],shape:"area"},
 culture:{label:"Culture / influence",category:"influence",name:"Lore cultural territories",color:"#a0566f",types:["civilisation","language","religion","faction"],shape:"area"},
 settlement:{label:"Settlement / landmark",category:"settlements",name:"Lore settlement sites",color:"#d4a24c",types:["settlement","landmark"],shape:"marker"},
 resource:{label:"Resource / habitat",category:"economy",name:"Lore resource sites",color:"#c9a227",types:["flora","fauna","landmark","artefact","material","resource","commodity"],shape:"marker"},
 route:{label:"Road / route",category:"infrastructure",name:"Lore trade routes",color:"#b07a3c",types:["road"],shape:"line"},
};
const year=z.number().int().min(-1000000000).max(1000000000).nullable();
const index=z.number().int().min(0).max(99);
export const loreBindingSchema=z.object({
 id:z.string().uuid(),kind:loreOverlayKindSchema,anchor:index,entryId:z.string().uuid(),from:year,to:year
}).refine(b=>b.from===null||b.to===null||b.from<=b.to,"Start year must not follow end year.");
export type LoreBinding=z.infer<typeof loreBindingSchema>;
export const loreBindingsSchema=z.object({realmId:z.string().uuid(),items:z.array(loreBindingSchema).max(40),approved:z.boolean()})
 .refine(b=>new Set(b.items.map(i=>i.id)).size===b.items.length,"Duplicate binding IDs.");
export type LoreBindings=z.infer<typeof loreBindingsSchema>;
const point=z.tuple([z.number().min(0).max(1),z.number().min(0).max(1)]);
export const lorePlacementSchema=z.object({id:z.string().uuid(),kind:loreOverlayKindSchema,anchor:index,entryId:z.string().uuid(),from:year,to:year,geometry:z.array(point).min(1).max(MAX_APPROVED_COASTLINE_VERTICES)})
 .superRefine((p,c)=>{const shape=loreOverlayDefinitions[p.kind].shape;if((shape==="area"&&(!loreBoundary("region",p.geometry,MAX_APPROVED_COASTLINE_VERTICES)))||(shape==="marker"&&p.geometry.length!==1)||(shape==="line"&&(p.geometry.length<2||p.geometry.length>500))||(p.from!==null&&p.to!==null&&p.from>p.to))c.addIssue({code:"custom",message:"Invalid linked map geometry or dates."});});
export type LorePlacement=z.infer<typeof lorePlacementSchema>;
export const lorePlacementSetSchema=z.object({realmId:z.string().uuid(),items:z.array(lorePlacementSchema).max(40)})
 .refine(b=>b.items.reduce((n,p)=>n+p.geometry.length,0)<=7500&&new Set(b.items.map(p=>p.id)).size===b.items.length,"Too many linked map points or duplicate IDs.");
export type LorePlacementSet=z.infer<typeof lorePlacementSetSchema>;
export type BindableLore={id:string;realm_id:string|null;type:string;name:string;is_secret:boolean;properties:unknown;start_year:number|null;end_year:number|null};
export type LoreAnchor={index:number;label:string;geometry:Pt[]};
