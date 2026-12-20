import type { MapRow } from "../api";
import { canDrawContinents } from "../atlas-blank";
import { landDigest, strokesOnLand, validateLand, type Brush, type DrawLand } from "../atlas-drawing";
import { ATLAS_FINAL_GPT_SIZE } from "../atlas-final-artwork";
import { isGptAtlasRenderer, renderModels, validDrawRenderSize, type RenderQuality } from "../atlas-render-model";
import { visualHistory, MAX_VISUAL_REVISIONS } from "../atlas-visual-revisions";
import type { Pt, Rect } from "../geometry";
import { paintSandyCoast } from "../atlas-shoreline";
import { registeredPaint } from "../atlas-world-paint";
import type { WorldMask, WorldMaskCoast } from "../atlas-world-masks";
import { DEFAULT_STYLE_REF } from "../map-styles";
import { plannedLandMask } from "../world-geography";
import { preserveTerrainBrush, terrainCorrectionOpacity, type TerrainInterpretation } from "../atlas-render-style";
import { drawFrame } from "./atlas-draw-palette";
import { loadDrawGeography, paintPhysicalGuide, paintRegisteredWater } from "./atlas-draw-relief";
import { loadTerrainTextures, paintAuthoredMaterials, terrainInk, type TerrainTextures } from "../atlas-textures";
import type { Hydrology } from "../hydrology";
import { generateMap, loadImage } from "./map-gen-client";

function context(width: number, height: number, read = false) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { willReadFrequently: read });
  if (!ctx) throw Error("This device could not prepare the terrain image.");
  return ctx;
}

/** Each strip uses Atlas's standard pixel-centre coastline test. In particular,
 * a neighbouring coast cannot be tinted by the browser's antialiased clip edge. */
export function landStrip(
  land: DrawLand,
  others: DrawLand[],
  width: number,
  height: number,
  top: number,
  rows: number,
) {
  const local = (ring: Pt[]) => ring.map(([x, y]): Pt => [x, (y * height - top) / rows]);
  return plannedLandMask(
    {
      landmasses: [local(land.ring)],
      lakes: others
        .filter((other) => other.id !== land.id)
        .map((other) => ({ name: "", pts: local(other.ring) })),
    },
    width,
    rows,
  );
}

/** Replace only old land no longer covered by any current outline. */
export function retiredLandStrip(
  previous: Pt[][], current: DrawLand[], width: number, height: number, top: number, rows: number,
) {
  const local = (ring: Pt[]) => ring.map(([x, y]): Pt => [x, (y * height - top) / rows]);
  return plannedLandMask({
    landmasses: previous.map(local),
    lakes: current.map(land => ({name:"", pts:local(land.ring)})),
  }, width, rows);
}

function restoreRetiredLand(
  base: CanvasRenderingContext2D,
  water: HTMLImageElement,
  previous: Pt[][],
  current: DrawLand[],
) {
  const {width,height} = base.canvas;
  const strip = context(width, 192, true);
  try {
    for (let top = 0; top < height; top += 192) {
      const mask = retiredLandStrip(previous, current, width, height, top, 192);
      if (!mask.includes(1)) continue;
      strip.clearRect(0, 0, width, 192);
      strip.drawImage(water, 0, -top, width, height);
      const pixels = strip.getImageData(0, 0, width, 192);
      for (let i = 0; i < mask.length; i++) if (!mask[i]) pixels.data[i * 4 + 3] = 0;
      strip.putImageData(pixels, 0, 0);
      base.drawImage(strip.canvas, 0, top);
    }
  } finally {
    strip.canvas.width = 1;
  }
}

function compose(
  base: CanvasRenderingContext2D,
  candidate: HTMLImageElement,
  land: DrawLand,
  others: DrawLand[],
  material: CanvasRenderingContext2D | undefined,
  water: Hydrology | null,
  textures: TerrainTextures,
  interpretation: TerrainInterpretation,
) {
  const { width, height } = base.canvas;
  const { x, y, span } = drawFrame(land);
  // Work in strips instead of allocating a second full-size pixel buffer on mobile.
  const strip = context(width, 192, true);
  try {
    // Fit a native 4K result directly to the selected frame on the exact
    // 3840 × 1920 grid. Resample once, before applying the pixel-centre mask.
    strip.imageSmoothingEnabled = true;
    strip.imageSmoothingQuality = "high";
    for (let top = 0; top < height; top += 192) {
      const mask = landStrip(land, others, width, height, top, 192);
      if (!mask.includes(1)) continue;
      strip.clearRect(0, 0, width, 192);
      strip.drawImage(candidate, x * width, y * height - top, span * width, span * height);
      // Natural mode only corrects sand and legacy painted water. Let the
      // image model supply all mountain, vegetation, ground and biome detail.
      // Precise mode deliberately restores the stronger painted look.
      if (material) {
        strip.globalAlpha = terrainCorrectionOpacity(interpretation);
        strip.drawImage(material.canvas, x * width, y * height - top, span * width, span * height);
        strip.globalAlpha = 1;
      }
      if (water) {
        strip.save();
        strip.translate(0, -top);
        paintRegisteredWater(
          strip, water, width, height,
          terrainInk(strip, "river", textures, height),
          terrainInk(strip, "lake", textures, height),
          1.5, 0,
        );
        strip.restore();
      }
      const pixels = strip.getImageData(0, 0, width, 192);
      for (let i = 0; i < mask.length; i++) if (!mask[i]) pixels.data[i * 4 + 3] = 0;
      strip.putImageData(pixels, 0, 0);
      base.drawImage(strip.canvas, 0, top);
    }
  } finally {
    strip.canvas.width = 1;
  }
}

export async function renderDrawLand(
  map: MapRow,
  land: DrawLand,
  baseUrl: string,
  others: DrawLand[],
  interpretation: TerrainInterpretation = "natural",
  edit?: {
    background?: import("./atlas-edit-client").EditAction;
    previous: Pt[][];
    renderModel?: string;
    renderQuality?: RenderQuality;
    originalUrl?: string | null;
    shoreline?: { masks: WorldMask[]; coast: WorldMaskCoast; frame: Rect };
  },
): Promise<string> {
  const models = renderModels("draw-land", ATLAS_FINAL_GPT_SIZE);
  const model = edit?.renderModel || models[0].id;
  const quality=isGptAtlasRenderer(model)?(edit?.renderQuality??"ultra"):"ultra";
  if (!models.some(m => m.id === model)) throw Error("Select an available render model.");
  const issue = validateLand(land, others);
  if (issue) throw Error(issue);
  if (!canDrawContinents(map)||!map.image_path)
    throw Error("Open a 2:1 world map to render this drawing.");
  const history = visualHistory(map);
  if (map.visual_artwork != null && !history)
    throw Error("The artwork history needs review before rendering.");
  if ((history?.revisions.length ?? 0) >= MAX_VISUAL_REVISIONS)
    throw Error("The artwork history is full.");
  // Read once, before generation. Signed URLs may expire while Spark is working.
  if (edit?.previous.length && !edit.originalUrl) throw Error("Wait for the original ocean to load before redrawing.");
  const [active, physical, water] = await Promise.all([
    loadImage(baseUrl), loadDrawGeography(map), edit?.originalUrl ? loadImage(edit.originalUrl) : null,
  ]);
  const width=active.naturalWidth,height=active.naturalHeight;
  if(!canDrawContinents({...map,width,height}))throw Error("The active artwork no longer fits this world.");
  // Surveys describe water that was already present in the old illustration.
  // Guide the AI with all accepted water, but only enforce author-painted water.
  const authoredWater = physical.water && {
    ...physical.water,
    rivers: physical.water.rivers.filter((river) => river.width !== undefined),
    lakes: physical.water.lakes.filter((lake) => lake.painted),
  };
  const renderLand = {...land, strokes:strokesOnLand(land)};
  const preserve = (brush: Brush) => preserveTerrainBrush(brush, interpretation);
  const hasCorrection = land.strokes.some((stroke) => preserve(stroke.brush));
  // Later brushes must still mask any earlier sand/water correction. If no
  // material correction is needed, do not decode those textures at all.
  const brushes: Brush[] = hasCorrection ? land.strokes.map((stroke) => stroke.brush) : [];
  if (authoredWater?.rivers.length) brushes.push("river");
  if (authoredWater?.lakes.length) brushes.push("lake");
  const textures = await loadTerrainTextures(brushes);
  const guide = context(2048, 1024);
  const form = new FormData();
  try {
    // paintPhysicalGuide clips the painted surface, relief and water to
    // land.ring. Never provide surrounding islands as style or terrain cues.
    guide.fillStyle = "#235e7c";
    guide.fillRect(0, 0, 2048, 1024);
    const parchmentWash = interpretation === "natural" && (map.style_ref || DEFAULT_STYLE_REF) === "builtin:parchment";
    paintPhysicalGuide(guide, renderLand, physical, map.span_km, parchmentWash);
    if (physical.elevation) form.set("relief_guide", "1");
    if (physical.water) form.set("water_guide", "1");
    const blob = await new Promise<Blob | null>((resolve) =>
      guide.canvas.toBlob(resolve, "image/jpeg", 0.96),
    );
    if (!blob || blob.size > 4 * 1024 * 1024)
      throw Error("The terrain reference could not be prepared for upload.");
    form.set("image", blob, "drawing.jpg");
  } finally {
    guide.canvas.width = 1;
  }
  form.set("kind", "draw-land");
  if (model !== models[0].id) form.set("render_model", model);
  if(isGptAtlasRenderer(model)&&edit?.renderQuality)form.set("render_quality",quality);
  form.set("world_masks","1");
  const shoreline = edit?.shoreline;
  let coast: WorldMaskCoast | undefined;
  if (shoreline?.masks.some(m => m.meta.type === "coastal-sand")) {
    coast = {
      ...shoreline.coast,
      lakes: physical.water?.lakes ?? shoreline.coast.lakes,
      rivers: physical.water?.rivers.filter(r => r.width && r.width > 0),
    };
    const paint = registeredPaint(shoreline.masks, shoreline.frame, map.width??width, map.height??height, coast, {selection:land.ring});
    form.set("paint_signature",paint.signature);
  }
  form.set("interpretation", interpretation);
  form.set("size", ATLAS_FINAL_GPT_SIZE);
  form.set("project_id", map.project_id);
  form.set("map_id", map.id);
  form.set("basis_image_path", map.image_path);
  form.set("basis_updated_at", map.updated_at);
  form.set("land_id", land.id);
  form.set("land_digest", landDigest(land));
  form.set("style_ref", map.style_ref || DEFAULT_STYLE_REF);
  const base = context(width, height);
  let material: CanvasRenderingContext2D | undefined;
  try {
    // Allocate and prepare corrections before the paid request.
    if (hasCorrection) {
      material = context(2048, 1024);
      paintAuthoredMaterials(material, renderLand, textures, preserve);
    }
    base.drawImage(active, 0, 0);
    if (edit && water) restoreRetiredLand(base, water, edit.previous, [land, ...others]);
    let src: string | undefined;
    if(edit?.background){
      src=await (await import("./atlas-edit-client")).runAtlasEdit(form,{...edit.background,basis:JSON.stringify([edit.background.basis,physical])});
      if(!src)return "";
    }else await generateMap(form, (frame, final) => {
      if (final) src = frame;
    });
    if (!src) throw Error("Spark did not return finished terrain.");
    const candidate = await loadImage(src);
    if (!validDrawRenderSize(model, candidate.naturalWidth, candidate.naturalHeight,quality))
      throw Error("Unexpected terrain image size. The original map is unchanged.");
    compose(base, candidate, land, others, material, authoredWater, textures, interpretation);
    // Use the native full-map canvas after the inset has been composited.
    // The exact selected ring keeps adjacent islands out of this correction.
    if (shoreline && coast)
      paintSandyCoast(base, shoreline.masks, coast, {
        selection: land.ring, spanKm: map.span_km,
        satellite: map.style_ref === "builtin:satellite" && interpretation === "natural",
      });
    const url = base.canvas.toDataURL("image/png");
    if (!url.startsWith("data:image/png;base64,"))
      throw Error("This device could not export the edited map.");
    return url;
  } finally {
    base.canvas.width = 1;
    if (material) material.canvas.width = 1;
  }
}
