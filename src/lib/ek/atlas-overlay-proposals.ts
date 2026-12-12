import {lorePlacementSetSchema} from "./atlas-lore-binding-schema";
import {namedGeographyExportSchema} from "./atlas-named-geography-schema";
import {namedSitesExportSchema} from "./atlas-named-sites-schema";
import {namedRoutesExportSchema} from "./atlas-named-routes-schema";
import {namedWaterExportSchema} from "./atlas-named-water-schema";
import {MAX_APPROVED_COASTLINE_VERTICES} from "./approved-coastlines";
import {z} from "zod";
const point=z.tuple([z.number().min(0).max(1),z.number().min(0).max(1)]);
export const proposedNaturalRegionsSchema=z.array(z.object({label:z.string().max(120),geometry:z.array(point).min(3).max(MAX_APPROVED_COASTLINE_VERTICES),note:z.string().max(3000)})).max(60).refine(regions=>regions.reduce((n,r)=>n+r.geometry.length,0)<=10000,"Use a lower natural region density.");
export const developmentLayers=["resources","settlements","infrastructure"] as const;
export type DevelopmentLayer=typeof developmentLayers[number];
export const developmentLayerSchema=z.enum(developmentLayers);
export const proposedDevelopmentFeatureSchema=z.object({layer:developmentLayerSchema,kind:z.enum(["marker","line"]),label:z.string().min(1).max(120),note:z.string().max(1000),geometry:z.array(point).min(1).max(500)}).superRefine((f,c)=>{
 if(f.layer==="infrastructure"?(f.kind!=="line"||f.geometry.length<2):(f.kind!=="marker"||f.geometry.length!==1))c.addIssue({code:z.ZodIssueCode.custom,message:"Invalid development overlay geometry."});
});
export type ProposedDevelopmentFeature=z.infer<typeof proposedDevelopmentFeatureSchema>;
const proposals=z.array(proposedDevelopmentFeatureSchema).max(40).refine(items=>items.reduce((n,f)=>n+f.geometry.length,0)<=3200,"Too many route vertices.");
export const generationOverlaysSchema=z.object({regions:proposedNaturalRegionsSchema.optional(),development:proposals.optional(),lorePlacements:lorePlacementSetSchema.optional(),namedGeography:namedGeographyExportSchema.optional(),namedSites:namedSitesExportSchema.optional(),namedRoutes:namedRoutesExportSchema.optional(),namedWater:namedWaterExportSchema.optional()});
export type GenerationOverlays=z.infer<typeof generationOverlaysSchema>;
export const guidedDevelopmentSchema=z.object({
 resources:proposals.optional(),settlements:proposals.optional(),infrastructure:proposals.optional(),approved:z.array(developmentLayerSchema).max(3)
}).superRefine((d,c)=>{
 if(d.approved.some((v,i)=>v!==developmentLayers[i]||d[v]===undefined)||developmentLayers.some((id,i)=>d[id]!==undefined&&(d[id]!.some(f=>f.layer!==id)||developmentLayers.slice(0,i).some(dep=>!d.approved.includes(dep)))))c.addIssue({code:z.ZodIssueCode.custom,message:"Development proposals require the preceding approved layers."});
});
export type GuidedDevelopment=z.infer<typeof guidedDevelopmentSchema>;
export function approvedDevelopment(d:GuidedDevelopment|undefined):ProposedDevelopmentFeature[]{return d?d.approved.flatMap(id=>d[id]??[]):[];}
