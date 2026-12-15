import {generationOverlaysSchema,type GenerationOverlays} from "./atlas-overlay-proposals";
import {atlasLayerBasisSchema} from "./atlas-layer-model";
import {seasonalClimateSettingsSchema,type SeasonalClimateSettings} from "./atlas-seasonal-climate";
import type {ClimateFeedbackModel} from "./atlas-climate-feedback";
import { z } from "zod";
import { cleanLatitudes, latAt, temperatureC, NATURAL_BIOMES, FANTASY_BIOMES, LORE_BIOME_ID, isHexColor, type BiomeDef, type Latitudes, type LoreBiome } from "./climate";
import { cleanModel, heightAt, type ElevationModel } from "./elevation";
import { pointInPolygon, type Pt } from "./geometry";
import { polygonArea } from "./landmass";
import {clipBiomeProposalToDryLand,MAX_BIOME_ZONE_VERTICES,MAX_BIOME_ZONE_TOTAL} from "./map-biome-clipping";
import {polarSettingsSchema,type PolarSettings} from "./polar-settings";
import { sculptGridSchema } from "./sculpt-grid";
import {terrainDetailSchema} from "./terrain-detail";
import {MAX_APPROVED_COASTLINE_RINGS,MAX_APPROVED_COASTLINE_VERTICES,MAX_APPROVED_COASTLINE_TOTAL,PROCEDURAL_COASTLINE_VERTICES} from "./approved-coastlines";

const point = z.object({ x: z.number(), y: z.number() });
const geographyVariationSchema = z.object({ landShares: z.array(z.number().positive()).min(1).max(99), layoutSeed: z.number().int().nonnegative() });
export type GeographyVariation = z.infer<typeof geographyVariationSchema>;
/** Unequal shuffled land-area targets break the model's equal-continent default. */
export function makeGeographyVariation(count: number, random: () => number = Math.random): GeographyVariation {
  const n = Math.max(1, Math.min(99, Math.round(Number.isFinite(count) ? count : 3)));
  const weights = Array.from({ length: n }, (_, i) => (1 + random() * 0.25) / ((i + 1) ** 1.6));
  for (let i = n - 1; i > 0; i--) {
    const j = Math.min(i, Math.floor(random() * (i + 1)));
    [weights[i], weights[j]] = [weights[j], weights[i]];
  }
  const total = weights.reduce((a, b) => a + b, 0);
  return { landShares: weights.map((w) => w / total), layoutSeed: Math.floor(random() * 2_147_483_647) };
}
export function geographyVariationPrompt(variation: GeographyVariation) {
  return `ORGANIC WORLD COMPOSITION — variation seed ${variation.layoutSeed} (creative variation, not a printed label). ${variation.landShares.length} major continents with approximate shares of major continental land area: ${variation.landShares.map((w) => `${Math.round(w * 100)}%`).join(", ")}. These are AREA shares, not widths or equal columns. Honour authored geography first. Avoid equal-size continents, evenly spaced rows/columns, mirror symmetry, repeated oval silhouettes and every continent spanning pole to pole. Use unequal ocean basins, offset latitudes, irregular orientations, deep bays, peninsulas, inland seas, small islands and broken archipelagos. Concentrate land unevenly between hemispheres; leave broad open oceans. Continent shapes and terrain should feel tectonic rather than a tidy display. Vary the layout each new generation. Do not use coordinate lists in notes as a substitute for geographic rationale.`;
}
/** Catalog ids, or `lore:<entry id>` for a biome the author wrote themselves. */
export const requestedBiomesSchema = z.array(z.string().refine((id) => LORE_BIOME_ID.test(id) || [...NATURAL_BIOMES, ...FANTASY_BIOMES].some((b) => b.id === id), "Unknown biome")).max(20).default([]);
export function biomeRequestRules(ids: string[], custom: Pick<LoreBiome, "id" | "name" | "fantasy">[] = []) {
  const selected = new Set(requestedBiomesSchema.parse(ids));
  return {
    required: [
      ...[...NATURAL_BIOMES, ...FANTASY_BIOMES].filter((b) => selected.has(b.id)).map((b) => ({ id: b.id, label: b.label, fantasy: FANTASY_BIOMES.some((f) => f.id === b.id) })),
      ...custom.filter((b) => selected.has(b.id)).map((b) => ({ id: b.id, label: b.name, fantasy: b.fantasy })),
    ],
    allowOtherNatural: true,
    automatic: selected.size === 0,
  };
}
/** How the planner is told about biomes that exist only in the author's lore. */
export function loreBiomePrompt(custom: LoreBiome[]): string {
  if (!custom.length) return "";
  return ` LORE BIOMES — the author wrote these biomes; they are canon and not in the catalog list. Give each one that plausibly belongs on this map its own zone, using its id exactly as the zone kind and placing it where its description, climate and closest natural biome fit the latitude and terrain. Never rename, merge or replace them with a catalog kind: ${custom.map((b) => `${b.id} = ${b.name} (${b.kind}; ${b.fantasy ? "fantasy anomaly" : "natural"}${b.analogue ? `; closest natural: ${b.analogue}` : ""})${b.look ? ` — ${b.look}` : ""}`).join(" | ")}.`;
}
export function biomeRequestPrompt(ids: string[]) {
  const rules = biomeRequestRules(ids);
  return `BIOME PREFERENCES: ${JSON.stringify(rules)}. Include every required kind as a visible zone in both the plan and artwork. Unticked natural kinds are optional, NOT forbidden. Place natural kinds using latitude, elevation and rainfall; do not move the equator or contradict authored lore. Explain unusual combinations or constraints in the zone reason and notes, rather than silently dropping requests. Required fantasy kinds are explicitly requested anomalies; keep them distinct from natural climate. With no required kinds, choose natural biomes automatically; fantasy only when requested in the brief or existing lore.`;
}
export const worldPlanSchema = z.object({
  lowlandM: z.number(),
  peaks: z.array(z.object({ x: z.number(), y: z.number(), m: z.number(), r: z.number(), name: z.string() })),
  ridges: z.array(z.object({ pts: z.array(point), m: z.number(), w: z.number() })),
  plateaus: z.array(z.object({ pts: z.array(point), m: z.number() })),
  rivers: z.array(z.object({ name: z.string(), pts: z.array(point) })),
  lakes: z.array(z.object({ name: z.string(), pts: z.array(point) })),
  biomes: z.array(z.object({ kind: z.string(), fantasy: z.boolean(), pts: z.array(point), reason: z.string() })),
  notes: z.string(),
});
export type WorldPlanDraft = z.infer<typeof worldPlanSchema>;
// New original maps have explicit coastlines; old plans and sketch plans remain compatible.
export const worldGeographyDraftSchema = worldPlanSchema.extend({
  landmasses: z.array(z.array(point).min(3).max(24)).min(1).max(100),
});
/** Bound the provider's original-world output, rather than trusting prose limits.
 * Leave the existing persisted plan and sketch schemas unchanged. For unusually
 * large continent counts, use fewer initial coastline vertices per ring. */
export function atlasWorldDraftSchema(continentCount:number,compact=false){
 const count=Math.max(1,Math.min(99,Math.round(Number.isFinite(continentCount)?continentCount:3)));
 const rings=Math.min(100,count+(compact?6:12));
 const vertices=Math.max(6,Math.min(compact?16:24,Math.floor((compact?360:600)/rings)));
 const xy=z.object({x:z.number().min(0).max(1),y:z.number().min(0).max(1)});
 const points=(min:number,max:number)=>z.array(xy).min(min).max(max);
 return worldGeographyDraftSchema.extend({
  lowlandM:z.number().min(0).max(9000),
  landmasses:points(3,vertices).array().min(1).max(rings),
  peaks:z.array(z.object({x:xy.shape.x,y:xy.shape.y,m:z.number().min(0).max(9000),r:z.number().positive(),name:z.string().max(60)})).max(12),
  ridges:z.array(z.object({pts:points(2,compact?12:20),m:z.number().min(0).max(9000),w:z.number().positive()})).max(6),
  plateaus:z.array(z.object({pts:points(3,compact?12:20),m:z.number().min(0).max(9000)})).max(4),
  rivers:z.array(z.object({name:z.string().max(60),pts:points(2,compact?12:24)})).max(6),
  lakes:z.array(z.object({name:z.string().max(60),pts:points(3,compact?12:20)})).max(4),
  biomes:z.array(z.object({kind:z.string().max(80),fantasy:z.boolean(),pts:points(3,compact?12:20),reason:z.string().max(180)})).max(12),
  notes:z.string().max(400),
 });
}
type GeographyDraft = WorldPlanDraft & { landmasses?: {x:number;y:number}[][] };
// Persisted outlines may contain deterministic refinement vertices, while
// the model's initial outline remains limited to 24 points per landmass.
const landRing = z.array(z.tuple([z.number().min(0).max(1),z.number().min(0).max(1)])).min(3).max(MAX_APPROVED_COASTLINE_VERTICES);
export const coastlineDetailSchema=z.enum(["exact","natural"]);
export const islandDensitySchema=z.enum(["lore","sparse","archipelago"]);
export const geologySchema=z.object({
  version:z.literal(1),coastlineDetail:coastlineDetailSchema,islandDensity:islandDensitySchema,
  seed:z.number().int().nonnegative(),refinedLandmasses:z.number().int().min(0).max(100),
  oceanDepthModel:z.literal("shelf-distance-v1").nullable(),
});
export type WorldGeology=z.infer<typeof geologySchema>;
function plannedLandmasses(raw: GeographyDraft["landmasses"]): Pt[][] | undefined {
  if (!raw) return undefined;
  const rings = raw.map(r => landRing.parse(r.map(p => [Math.round(p.x*100000)/100000,Math.round(p.y*100000)/100000])));
  if (!rings.length || rings.length > 100 || rings.some(r => Math.abs(polygonArea(r)) < 0.000001 || new Set(r.map(p=>p.join(","))).size < 3)) throw Error("Invalid planned coastline.");
  return rings;
}
export const worldLayoutAdjustmentSchema=z.object({version:z.literal(1),reason:z.enum(["overlap","coverage","both"]),method:z.enum(["local","packed"]).optional(),landmasses:z.number().int().min(1).max(100),beforeCoverage:z.number().min(0).max(1),afterCoverage:z.number().min(0).max(1),uncertainFeatures:z.number().int().min(0).max(260)});
export type WorldLayoutAdjustment=z.infer<typeof worldLayoutAdjustmentSchema>;
export const biomeZoneReviewSchema=z.object({accepted:z.number().int().min(0).max(40),adjusted:z.array(z.string().max(80)).max(40),omitted:z.array(z.object({kind:z.string().max(80),reason:z.enum(["unknown","unsupported-fantasy","invalid-outline","outside-dry-land","outside-parent-continent","geometry-budget"])})).max(40)});
export type BiomeZoneReview=z.infer<typeof biomeZoneReviewSchema>;
export type WorldPlan = {
  /** Initial accepted layer provenance; older plans without it remain readable. */
  layerBasis?:import("./atlas-layer-model").AtlasLayerBasis;
  /** Authored orbital settings; absent on legacy plans. */
  seasonalClimate?:SeasonalClimateSettings;
  /** Explicitly accepted optional annual circulation correction. */
  climateFeedback?:ClimateFeedbackModel;
  /** Temporary reviewed import proposals, separate from canonical geography. */
  generationOverlays?:GenerationOverlays;
  sourceImagePath?: string;
  landmasses?: Pt[][];
  version: 1; latitudes: Latitudes; spanKm: number | null; elevation: ElevationModel;
  rivers: { name: string; pts: Pt[] }[]; lakes: { name: string; pts: Pt[] }[];
  biomes: { kind: string; fantasy: boolean; pts: Pt[]; reason: string }[];
  /** Biomes from the author's lore that this plan zones, with the colour and look maps should give them. */
  customBiomes?: LoreBiome[];
  biomeZoneReview?:BiomeZoneReview;
  requestedBiomes?: string[];
  geographyVariation?: GeographyVariation;
  geology?: WorldGeology;
  layoutAdjustment?: WorldLayoutAdjustment;
  coastlineSource?:"image-silhouette"|"procedural";
  coastlineSeed?:number;
  polarSettings?:PolarSettings;
};
const tuplePoint = z.tuple([z.number().min(0).max(1), z.number().min(0).max(1)]);
export const worldPlanInputSchema = z.object({
  layerBasis:atlasLayerBasisSchema.optional(),generationOverlays:generationOverlaysSchema.optional(),seasonalClimate:seasonalClimateSettingsSchema.optional(),climateFeedback:z.literal("circulation-v1").optional(),
  sourceImagePath: z.string().optional(),
  landmasses: z.array(landRing).min(1).max(MAX_APPROVED_COASTLINE_RINGS).refine(rings=>rings.every(r=>r.length<=PROCEDURAL_COASTLINE_VERTICES)||rings.reduce((n,r)=>n+r.length,0)<=MAX_APPROVED_COASTLINE_TOTAL,"Detailed coastline vertex budget exceeded.").optional(),
  requestedBiomes: requestedBiomesSchema.optional(),
  biomeZoneReview:biomeZoneReviewSchema.optional(),
  customBiomes: z.array(z.object({ id: z.string().regex(LORE_BIOME_ID), entryId: z.string().uuid(), name: z.string().max(80), kind: z.string().max(80), fantasy: z.boolean(), color: z.string().refine(isHexColor), analogue: z.string().max(40).optional(), look: z.string().max(300) })).max(20).optional(),
  geographyVariation: geographyVariationSchema.optional(),
  geology: geologySchema.optional(),
  layoutAdjustment:worldLayoutAdjustmentSchema.optional(),
  coastlineSource:z.enum(["image-silhouette","procedural"]).optional(),coastlineSeed:z.number().int().min(0).max(4294967295).optional(),polarSettings:polarSettingsSchema.optional(),
  version: z.literal(1), latitudes: z.object({ version: z.literal(1), north: z.number().min(-90).max(90), south: z.number().min(-90).max(90), wind:z.enum(["auto","west","east"]).optional() }), spanKm: z.number().positive().nullable(),
  elevation: z.object({ detail:terrainDetailSchema.optional(), sculpt:sculptGridSchema.optional(), sourceImagePath: z.string().optional(), version: z.literal(1), lowlandM: z.number(), peaks: z.array(z.object({ x: z.number(), y: z.number(), m: z.number(), r: z.number(), name: z.string() })).max(80), ridges: z.array(z.object({ pts: z.array(tuplePoint).max(40), m: z.number(), w: z.number() })).max(40), plateaus: z.array(z.object({ pts: z.array(tuplePoint).max(40), m: z.number() })).max(30), notes: z.string().max(500) }),
  rivers: z.array(z.object({ name: z.string().max(60), pts: z.array(tuplePoint).min(2).max(40) })).max(40),
  lakes: z.array(z.object({ name: z.string().max(60), pts: z.array(tuplePoint).min(3).max(40) })).max(30),
  biomes: z.array(z.object({ kind: z.string(), fantasy: z.boolean(), pts: z.array(tuplePoint).min(3).max(MAX_BIOME_ZONE_VERTICES), reason: z.string().max(300) })).max(40).refine(zones=>zones.reduce((n,z)=>n+z.pts.length,0)<=MAX_BIOME_ZONE_TOTAL,"Biome boundary budget exceeded."),
});
export const worldPlanPath = (projectId: string, mapId: string) => `${projectId}/world-plan/${mapId}.json`;
const pts = (ps: { x: number; y: number }[]): Pt[] => ps.slice(0, 40).map((p) => [Math.max(0, Math.min(1, p.x)), Math.max(0, Math.min(1, p.y))]);

export function makeWorldPlan(draft: GeographyDraft, latitudes: Partial<Latitudes>, spanKm: number | null, requestedBiomes: string[] = [], custom: LoreBiome[] = []): WorldPlan {
  const lore = new Map(custom.slice(0, 20).map((b) => [b.id.toLowerCase(), b]));
  const zoned = [...lore.values()].filter((b) => draft.biomes.some((z) => z.kind.toLowerCase() === b.id.toLowerCase() && z.pts.length >= 3));
  const landmasses = plannedLandmasses(draft.landmasses);
  return {
    ...(landmasses ? { landmasses } : {}),
    ...(zoned.length ? { customBiomes: zoned } : {}),
    requestedBiomes: [...new Set(requestedBiomesSchema.parse(requestedBiomes))],
    version: 1, latitudes: cleanLatitudes(latitudes), spanKm: spanKm && Number.isFinite(spanKm) && spanKm > 0 ? spanKm : null,
    elevation: cleanModel({ ...draft, ridges: draft.ridges.map((r) => ({ ...r, pts: pts(r.pts) })), plateaus: draft.plateaus.map((p) => ({ ...p, pts: pts(p.pts) })) }),
    rivers: draft.rivers.slice(0, 40).filter((r) => r.pts.length >= 2).map((r) => ({ name: r.name.slice(0, 60), pts: pts(r.pts) })),
    lakes: draft.lakes.slice(0, 30).filter((l) => l.pts.length >= 3).map((l) => ({ name: l.name.slice(0, 60), pts: pts(l.pts) })),
    // A zone is kept when its kind is a catalog biome of the stated nature or one of the author's own; lore decides whether its own biome is an anomaly.
    biomes: draft.biomes.slice(0, 40).flatMap((b) => {
      const own = lore.get(b.kind.toLowerCase());
      if (b.pts.length < 3 || (!own && !(b.fantasy ? FANTASY_BIOMES : NATURAL_BIOMES).some((k) => k.id === b.kind))) return [];
      return [{ ...b, ...(own ? { kind: own.id, fantasy: own.fantasy } : {}), pts: pts(b.pts), reason: b.reason.slice(0, 300) }];
    }),
  };
}

/** An honest coarse check, not a hydrological solver. */
export function worldPlanWarnings(plan: WorldPlan, aspect = 1): string[] {
  const missing = biomeRequestRules(plan.requestedBiomes ?? [], plan.customBiomes ?? []).required.filter((b) => !plan.biomes.some((zone) => zone.kind === b.id));
  return [
    ...(plan.layoutAdjustment?[`Atlas separated or resized newly proposed landmasses before rendering. Review their new positions, relative sizes, climate and named features.${plan.layoutAdjustment.uncertainFeatures?` ${plan.layoutAdjustment.uncertainFeatures} feature placements had uncertain original landmass membership.`:""}`]:[]),
    ...plan.rivers.filter((r) => r.pts.some((p, i) => i > 0 && heightAt(plan.elevation, p[0], p[1], aspect) > heightAt(plan.elevation, r.pts[i - 1][0], r.pts[i - 1][1], aspect) + 50))
      .map((r) => `${r.name || "A river"} crosses rising terrain; review its course.`),
    ...missing.map((b) => `${b.label} was requested but is missing from the plan; review before accepting.`),
    ...biomeClimateConflicts(plan, aspect).map((id) => `${NATURAL_BIOMES.find((b) => b.id === id)?.label ?? plan.customBiomes?.find((b) => b.id === id)?.name ?? id} is unusual for its planned latitude and elevation; review its rationale.`),
  ];
}

/** Coarse temperature consistency, not a substitute for rainfall modelling. */
export function biomeClimateConflicts(plan: WorldPlan, aspect = 1): string[] {
  return [...new Set(plan.biomes.filter((b) => {
    if (b.fantasy || !b.pts.length) return false;
    const x = b.pts.reduce((n, p) => n + p[0], 0) / b.pts.length;
    const y = b.pts.reduce((n, p) => n + p[1], 0) / b.pts.length;
    const temperature = temperatureC(latAt(plan.latitudes, y), heightAt(plan.elevation, x, y, aspect));
    // A lore biome is judged by the natural biome its author says it most resembles, when they said so.
    const kind = plan.customBiomes?.find((c) => c.id === b.kind)?.analogue ?? b.kind;
    return (kind === "ice" && temperature > -10) || (kind === "tundra" && temperature > 5) || (kind === "tropical-forest" && temperature < 18) || (kind === "desert" && temperature < 5);
  }).map((b) => b.kind))];
}

/** Cultivated/green land keeps the existing climate safeguard; fantasy stays separate. */
export function plannedBiomeAt(plan: WorldPlan | null | undefined, p: Pt, fertile: boolean) {
  if (fertile) return undefined;
  const zone = plan?.biomes.find((b) => !b.fantasy && pointInPolygon(p, b.pts));
  if (!zone) return undefined;
  const own = plan?.customBiomes?.find((b) => b.id === zone.kind);
  return own ? planBiomeDef(own) : NATURAL_BIOMES.find((b) => b.id === zone.kind);
}
/** A lore biome in the shape the climate views draw. */
export const planBiomeDef = (b: LoreBiome): BiomeDef => ({ id: b.id, label: b.name, color: b.color, climate: b.look, resources: "" });

/** Zones the plan drew for the author's own biomes, as outlines to review on the finished map. */
export function planBiomeZones(plan: WorldPlan | null | undefined): { entryId: string; name: string; geometry: Pt[] }[] {
  const seen = new Set<string>();
  return (plan?.biomes ?? []).flatMap((zone) => {
    const own = plan?.customBiomes?.find((b) => b.id === zone.kind);
    if (!own || seen.has(own.entryId) || zone.pts.length < 3) return [];
    const geometry=plan?.landmasses?.length?clipBiomeProposalToDryLand(zone.pts,plan.landmasses,plan.lakes.map(l=>l.pts)):zone.pts;
    if(!geometry)return [];
    seen.add(own.entryId);
    return [{ entryId: own.entryId, name: own.name, geometry }];
  });
}