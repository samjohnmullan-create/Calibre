import {rulesToPrompt,type StyleRules} from "./map-styles";
import {cleanLatitudes,planetPrompt} from "./climate";
import {biomeRequestPrompt,geographyVariationPrompt,type WorldPlan} from "./world-plan";
export const GLOBE_LAYOUT = [
  "Create a single seamless 2:1 equirectangular color texture for the outside surface of a sphere. Draw one flat, uninterrupted rectangular map: longitude increases evenly from left to right, latitude evenly from top to bottom. North Pole at the top edge, South Pole at the bottom edge, equator exactly halfway down.",
  "Every pixel is part of the world. Extend surface colour continuously to the image edges. Wherever there is no land or ice, use the same continuous ocean, including along the edges and between continents. Coastlines trace land against water, never the outline of the map itself.",
  "Exclude double hemispheres, ovals, a figure-eight silhouette, interrupted or lobed projections, circular map edges, blank paper margins, frames, globe curvature, perspective, a horizon and space.",
].join("\n");

export function globeSurfaceStyle(rules: StyleRules, styleRef: string) {
  const { land, water, ink, accent, paper } = rules.palette;
  const texture = styleRef === "builtin:parchment"
    ? "Even, fine antique paper grain embedded in both land and ocean colors."
    : rules.texture;
  return [
    "SURFACE ART — apply the selected style only to the geography. Keep the rectangular projection and uniform edge-to-edge coverage.",
    `Use land ${land}, ocean ${water}, linework ${ink}, and accents ${accent}. If used, the paper tone ${paper} belongs inside the surface texture only.`,
    `Linework: ${rules.linework} Terrain treatment: ${rules.terrain} Surface texture: ${texture}`,
    rules.notes && `Additional surface styling: ${rules.notes}`,
    rules.forbidden.length ? `Style exclusions: ${rules.forbidden.join("; ")}.` : "",
  ].filter(Boolean).join("\n");
}


export function plannedWorldArtworkPrompt(input:{project:{name:string;description:string|null};rules:StyleRules;styleRef:string;plan:WorldPlan;brief:string;context:string;globeMap:boolean}){
 const {project,rules,styleRef,plan,brief,context,globeMap}=input;
 const parts=[
    `You are a fantasy cartographer for the world-building project "${project.name}"${project.description ? ` (${project.description})` : ""}.`,
    ...(globeMap ? [GLOBE_LAYOUT, globeSurfaceStyle(rules, styleRef)] : [rulesToPrompt(rules)]),
 ];
  parts.push("For original geography place a substantial mainland through the middle latitudes and interior longitudes. Spread secondary landforms across the remaining midlatitudes. Avoid corner clusters around an empty centre. Respect explicit plans and authored geography.");

 const latitudes=globeMap?cleanLatitudes({north:90,south:-90}):plan.latitudes;
 parts.push(planetPrompt(latitudes,plan.spanKm,styleRef==="builtin:satellite"||/satellite|orbital/i.test(rules.terrain+rules.view),globeMap));
      parts.push(biomeRequestPrompt(plan.requestedBiomes ?? []));
      if(plan.geology?.oceanDepthModel)parts.push("The physical guide includes an approximate shallow continental shelf and deeper offshore ocean colors. Preserve coastline and inland lake positions; do not depict the depth colors as new islands or political borders.");
      if (plan.geographyVariation) parts.push(geographyVariationPrompt(plan.geographyVariation));
      parts.push("WORLD DATA BRIEF — draw coastlines around these proposed land anchors. Follow the exact normalised coordinates (0..1, origin top-left), heights, river courses and biome zones below. Do not print coordinates, names, grid lines or data on the image. Natural zones follow climate; fantasy zones are distinct authored anomalies. A zone whose kind begins with 'lore:' is one of the author's own biomes: paint it as its customBiomes entry describes (look), tinted toward its colour, so it reads as its own distinct land. Preserve the sketch when supplied. Rivers flow source to mouth downhill; snow follows altitude and latitude. Data is an intended plan, not a label overlay.", JSON.stringify(plan));

      parts.push("The input is the authoritative physical geography guide. Render its coastlines, relief, lakes, river network and biome distribution directly into the base artwork; do not relocate or remove them or invent major physical features. The reference is not a decorative overlay. Preserve exact positions, scale and projection; only change visual treatment.");

    parts.push(`Create a top-level world map. ${brief}`, context && `Known world lore: ${context}`,
      "Fill the whole canvas edge to edge with geography, not a decorative frame. Do not shrink continents into equal framed slots. On a whole-world map, retain both polar regions at the top and bottom; polar coastlines and ice may meet the frame naturally. Ocean gaps must be uneven, not identical gutters.");

  if (globeMap) parts.push(
    "SEAM — the left and right edges meet at the same longitude. Coastlines, islands, water color and terrain must continue from one side to the other at the same height. Prefer to put the seam in open ocean for a new design. For a supplied sketch, keep the authored land and match its continuation at the edges. Make the outermost polar rows consistent around each pole to avoid pinching artifacts.",
    "FINAL CHECK — one continuous rectangular planet texture. Keep clear land and water boundaries and even lighting without baked clouds, weather, glints, cast shadows, vignette or edge fading. Exclude labels, lettering, frames, grids, legends, compass roses and symbols. The rectangular format takes precedence over conflicting style or brief instructions.",
  );

 return parts.filter(Boolean).join("\n\n");
}
