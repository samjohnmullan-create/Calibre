import {z} from "zod";
import {MAX_APPROVED_COASTLINE_RINGS,MAX_APPROVED_COASTLINE_TOTAL,MAX_APPROVED_COASTLINE_VERTICES} from "./approved-coastlines";
const id=z.string().uuid(),point=z.tuple([z.number().min(0).max(1),z.number().min(0).max(1)]);
export const namedContinentAssignmentSchema=z.object({entryId:id,anchor:z.number().int().min(0).max(MAX_APPROVED_COASTLINE_RINGS-1)});
export const namedContinentAssignmentsSchema=z.array(namedContinentAssignmentSchema).max(MAX_APPROVED_COASTLINE_RINGS).refine(a=>new Set(a.map(x=>x.anchor)).size===a.length,"Each landmass can have only one continent identity.");
// Count and vertex limits are separate from the serialized draft budget.
// Large worlds retain many independent named areas without increasing the
// existing database payload limit or allowing unbounded geometry.
export const MAX_NAMED_AREAS=160,MAX_NAMED_AREA_VERTICES=8000,MAX_NAMED_AREA_BYTES=220000,MAX_NAMED_STAGE_BYTES=370000;
export const namedRegionKindSchema=z.enum(["land","marine","subsurface"]);
export type NamedRegionKind=z.infer<typeof namedRegionKindSchema>;
export const namedAreaLayerSchema=z.enum(["unclassified","region","landform","coast","hydrology","corridor","frontier","ocean","marine","subsurface","state","political","administrative","disputed","historical"]);
export type NamedAreaLayer=z.infer<typeof namedAreaLayerSchema>;
export const namedRegionSchema=z.object({
 entryId:id,parentEntryId:id.nullable(),kind:namedRegionKindSchema,layer:namedAreaLayerSchema.optional(),name:z.string().min(1).max(120),
 geometry:z.array(point).min(3).max(400),note:z.string().max(320)
});
export type NamedRegion=z.infer<typeof namedRegionSchema>;
const regions=z.array(namedRegionSchema).max(MAX_NAMED_AREAS).refine(r=>new Set(r.map(a=>a.entryId)).size===r.length&&r.reduce((n,a)=>n+a.geometry.length,0)<=MAX_NAMED_AREA_VERTICES,"Named regions exceed the saved geometry budget.");
export const namedGeographySchema=z.object({
 worldEntryId:id,realmId:id,assignments:namedContinentAssignmentsSchema,continentsApproved:z.boolean(),
 areas:regions,issues:z.array(z.object({entryId:id,reason:z.string().max(240)})).max(MAX_NAMED_AREAS),approved:z.boolean()
}).refine(g=>(!g.approved||g.continentsApproved)&&(!g.areas.length||g.continentsApproved),"Review continent identities before placing named regions.");
export type NamedGeography=z.infer<typeof namedGeographySchema>;
export const namedGeographyExportSchema=z.object({
 worldEntryId:id,realmId:id,
 continents:z.array(namedContinentAssignmentSchema.extend({name:z.string().min(1).max(120),geometry:z.array(point).min(3).max(MAX_APPROVED_COASTLINE_VERTICES)})).max(MAX_APPROVED_COASTLINE_RINGS),
 areas:regions
}).refine(g=>new Set(g.continents.map(c=>c.anchor)).size===g.continents.length&&g.continents.reduce((n,c)=>n+c.geometry.length,0)<=MAX_APPROVED_COASTLINE_TOTAL,"Invalid named continent geometry.");
export type NamedGeographyExport=z.infer<typeof namedGeographyExportSchema>;
export const namedRegionProposalSchema=z.object({areas:z.array(z.object({entryId:id,geometry:z.array(z.object({x:z.number().min(0).max(1),y:z.number().min(0).max(1)})).min(3).max(40),reason:z.string().max(300)})).max(30)});
export const namedContinentSuggestionSchema=z.object({assignments:namedContinentAssignmentsSchema});
// Compact request-local lore indices avoid repeating long UUIDs in vision output.
export const compactNamedRegionProposalSchema=z.object({areas:z.array(z.object({region:z.number().int().min(0).max(29),geometry:z.array(z.object({x:z.number().min(0).max(1),y:z.number().min(0).max(1)})).min(3).max(30),reason:z.string().max(240)})).max(30)});
export const compactContinentSuggestionSchema=z.object({matches:z.array(z.object({lore:z.number().int().min(0).max(199),anchor:z.number().int().min(0).max(MAX_APPROVED_COASTLINE_RINGS-1)})).max(MAX_APPROVED_COASTLINE_RINGS)});
