import {rulesToPrompt,STYLE_COLOUR_DIRECTION,type StyleRules} from "./map-styles";
import type {WorldPlan} from "./world-plan";
import {plannedLandCoverage} from "./world-land-balance";
import {polarDirection} from "./polar-settings";
import {orbitalTerrainPrompt} from "./atlas-map-scale";
// These artwork passes receive terrain guides, never verified town placements.
export const ATLAS_TERRAIN_ONLY = "Natural terrain only. No settlement placements are supplied. Do not add towns, cities, villages, buildings, castles, urban textures, settlement symbols or connecting roads, even if suggested by the brief, lore, style or reference.";
/** The selected satellite style is authoritative even when the supplied
 * reference is a rough blockout or an earlier illustrated render. */
/** Scale-neutral surface treatment for both orbital and local close-ups.
 * Lore determines material and vegetation, not the medium. */
export const SATELLITE_PHOTO_DIRECTION = "SENSOR-CAPTURED TRUE COLOUR — a nadir remote-sensing photograph, not concept art or an illustrated map. Reconstruct real surfaces from the registered geographic data; do not inherit painted reference textures. Use fine-scale drainage, exposed rock, natural canopy variation, coherent daylight and irregular ecological transitions. Fantasy colours must look like actual vegetation or minerals under the same light, not luminous pigment or paint. No brush strokes, chalk, watercolor, impasto, posterization or excessive saturation.";
export const ORBITAL_PHOTO_DIRECTION = "PHOTOGRAPHIC SURFACE — recreate this exact fictional geography as true-colour high-orbit satellite imagery, not a painted or illustrated map. Use the reference only for coastline, elevation, watercourses and biome placement; do not copy its flat colours, brush marks, posterized shading or cartoon mountains. Rebuild all visible surfaces using fine naturalistic relief, subtle organic soil, forest and rock variation, and continuous low-contrast ocean colour. Continental shelves and depths are submerged, softly graded and textured, not abrupt outlines, dark painted blobs or separate bands. No visible individual trees, giant waves, labels or invented terrain. "+SATELLITE_PHOTO_DIRECTION;
export const GLOBE_LAYOUT = [
  "Create a single seamless 2:1 equirectangular color texture for the outside surface of a sphere. Draw one flat, uninterrupted rectangular map: longitude increases evenly from left to right, latitude evenly from top to bottom. North Pole at the top edge, South Pole at the bottom edge, equator exactly halfway down.",
  "Every pixel is part of the world. Extend surface colour continuously to the image edges. Wherever there is no land or ice, use the same continuous ocean, including along the edges and between continents. Coastlines trace land against water, never the outline of the map itself.",
  "Exclude double hemispheres, ovals, a figure-eight silhouette, interrupted or lobed projections, circular map edges, blank paper margins, frames, globe curvature, perspective, a horizon and space.",
].join("\n");

export function globeSurfaceStyle(rules: StyleRules, styleRef: string) {
  const texture = styleRef === "builtin:parchment"
    ? "Even, fine antique paper grain embedded in both land and ocean colors."
    : rules.texture;
  return [
    "SURFACE ART — apply the selected style only to the geography. Keep the rectangular projection and uniform edge-to-edge coverage.",
    STYLE_COLOUR_DIRECTION + " Any paper grain belongs inside the surface texture only.",
    `Linework: ${rules.linework} Terrain treatment: ${rules.terrain} Surface texture: ${texture}`,
    rules.notes && `Additional surface styling: ${rules.notes}`,
    rules.forbidden.length ? `Style exclusions: ${rules.forbidden.join("; ")}.` : "",
  ].filter(Boolean).join("\n");
}



/** A planned map is an image EDIT. Never ask the image model to redesign continents
 * from the initial brief, seed or Earth-like climate instructions. */
export function plannedWorldArtworkPrompt(input:{project:{name:string;description:string|null};rules:StyleRules;styleRef:string;plan:WorldPlan;brief:string;context:string;globeMap:boolean;pixels?:number}){
 const {project,rules,styleRef,plan,brief,context,globeMap,pixels}=input;
 const fraction=plannedLandCoverage(plan);
 const parts=[
  "IMAGE EDIT — edit the attached authoritative physical geography guide in place. It is a fictional planet, NOT Earth. Do not substitute a known real-world or previously generated map. Preserve the exact location, size and silhouette of every continent, island, lake and river, including their empty ocean gaps. Change only the surface rendering. No new land or water features, moving, scaling, rotation or recentering.",
  `The reference contains ${plan.landmasses?.length??0} planned landmass outlines${fraction===null?"":`, approximately ${Math.round(fraction*100)}% of the rectangular image is land`}, ${plan.rivers.length} planned river paths and ${plan.lakes.length} planned lakes. The reference's pixel positions override any creative direction. Keep the mountain belts and biome cores shown; naturally intermix vegetation and colours at internal biome edges, without straight polygon cutoffs. Blue areas are water; lighter ocean shelf colours remain water. Do not turn polar oceans into new continents.`,
  plan.polarSettings?polarDirection(plan.polarSettings)+" Preserve pale blue sea ice in the reference as ice floating over ocean, not a new landmass.":"",
  globeMap?GLOBE_LAYOUT:"Keep the same rectangular top-down projection and edges.",
  orbitalTerrainPrompt("world",plan.spanKm,pixels),
  globeMap?globeSurfaceStyle(rules,styleRef):rulesToPrompt(rules),
  styleRef==="builtin:satellite"?ORBITAL_PHOTO_DIRECTION:"",
  "Treat satellite or orbital realism as a surface texture and lighting treatment only, never a photograph of Earth. Render the supplied fictional geography at the same projection, with natural relief, snow, vegetation and water colours; do not add clouds or lighting artifacts.",
  `Fictional world: ${project.name.slice(0,120)}. Author direction, only where compatible with the fixed reference: ${brief.slice(0,600)}`,
  context&&`World lore for surface detail only: ${context.slice(0,450)}`,
  plan.customBiomes?.length?`Authored biome appearance: ${plan.customBiomes.map(b=>b.name+": "+b.look).join("; ").slice(0,450)}`:"",
  ATLAS_TERRAIN_ONLY,
  "FINAL CHECK — preserve the reference coastlines exactly. No labels, borders, grids, compass roses, frames or text. Do not reproduce Earth's continents or Antarctic silhouette.",
 ];
 return parts.filter(Boolean).join("\n\n");
}
