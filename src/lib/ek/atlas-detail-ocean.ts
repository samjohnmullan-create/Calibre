import { supabase } from "@/integrations/supabase/client";
import { type Feature, type MapRow, signedUrl } from "./api";
import { loadImage } from "./ai/map-gen-client";
import { activeVisual, displayArtworkPath } from "./atlas-visual-revisions";
import { isBlankWorld } from "./atlas-blank";
import { loadDetailPhysical } from "./atlas-detail-files";
import { validMapTransform } from "./atlas-integrity";
import { spanOf } from "./distance";
import { applyAffine, coverageFromAffine, invertAffine, type Affine, type Pt } from "./geometry";
import { plannedLandMask } from "./world-geography";
import type { WorldPlan } from "./world-plan";

export type Coast = Pick<WorldPlan, "landmasses" | "lakes">;
export type DetailGeometryGuide = Pick<WorldPlan, "landmasses" | "lakes" | "rivers">;
const identity: Affine = [1, 0, 0, 0, 1, 0];

// Transform entire rings, including vertices outside this view. The scanline
// rasterizer clips at pixel centres, even for concave coasts or a rotated crop.
export function detailCoast(
  parent: MapRow,
  features: readonly Feature[],
  plan: Coast | null,
  transform: Affine = identity,
  savedWater?: Pick<WorldPlan, "lakes"> | null,
): Coast | null {
  const inverse = invertAffine(transform);
  if (!inverse) throw Error("Check the position of this map before restoring water.");
  const project = (ring: Pt[]) => ring.map((p) => applyAffine(inverse, p));
  if (isBlankWorld(parent)) {
    const rendered = activeVisual(parent)?.terrain;
    const landmasses = features
      .filter(
        (f) =>
          f.map_id === parent.id &&
          f.project_id === parent.project_id &&
          f.kind === "area" &&
          !f.is_secret &&
          rendered?.[f.id] &&
          f.geometry.length >= 3,
      )
      .map((f) => project(f.geometry));
    if (!landmasses.length)
      throw Error("Open the rendered world and check its drawn coastline first.");
    return { landmasses, lakes: (savedWater?.lakes ?? plan?.lakes ?? []).map(l => ({ ...l, pts: project(l.pts) })) };
  }
  if (!plan?.landmasses?.length) return null;
  return {
    landmasses: plan.landmasses.map(project),
    lakes: (savedWater?.lakes ?? plan.lakes).map((l) => ({ ...l, pts: project(l.pts) })),
  };
}

/** Coast and water guides do not depend on a complete elevation/biome
 * plan. Keep whole transformed rings so a crop's artificial frame is never
 * mistaken for a new shoreline. Canvas clips geometry at the frame. */
export function detailGeometryGuide(
  coast: Coast | null,
  water: Pick<WorldPlan, "rivers" | "lakes"> | null | undefined,
  transform: Affine,
): DetailGeometryGuide | null {
  if (!coast && !water) return null;
  const inverse = invertAffine(transform);
  if (!inverse) throw Error("Check the position of this area.");
  const project = (points: Pt[]) => points.map(p => applyAffine(inverse, p));
  return {
    landmasses: coast?.landmasses ?? [],
    lakes: coast?.lakes ?? (water?.lakes ?? []).map(l => ({ ...l, pts: project(l.pts) })),
    rivers: (water?.rivers ?? []).map(r => ({ ...r, pts: project(r.pts) })),
  };
}

/** Sample the registered physical crop, independent of the artwork's colour. */
export function detailLandPercent(coast:Coast|null):number|null {
  if(!coast?.landmasses?.length)return null;
  const mask=plannedLandMask(coast,96,96);
  return Math.round(100*mask.reduce((a,b)=>a+b,0)/mask.length);
}

export function coastStrip(coast: Coast, width: number, height: number, top: number, rows: number) {
  const local = (ring: Pt[]) => ring.map(([x, y]): Pt => [x, (y * height - top) / rows]);
  return plannedLandMask(
    {
      landmasses: coast.landmasses?.map(local),
      lakes: coast.lakes.map((l) => ({ ...l, pts: local(l.pts) })),
    },
    width,
    rows,
  );
}

// Without a registered coast, only repair obvious black/transparent holes
// over blue water. Never classify dark land, snow or ink as sea by itself.
export function restoreWaterPixels(
  result: Uint8ClampedArray,
  base: Uint8ClampedArray,
  land: Uint8Array | null,
) {
  let replaced = 0;
  for (let i = 0; i < result.length; i += 4) {
    if (land?.[i / 4] || base[i + 3] < 250) continue;
    if (
      !land &&
      !(
        base[i + 2] > base[i] + 25 &&
        base[i + 1] > base[i] + 10 &&
        (result[i + 3] < 24 || Math.max(result[i], result[i + 1], result[i + 2]) < 24)
      )
    )
      continue;
    if (
      result[i] === base[i] &&
      result[i + 1] === base[i + 1] &&
      result[i + 2] === base[i + 2] &&
      result[i + 3] === 255
    )
      continue;
    result[i] = base[i];
    result[i + 1] = base[i + 1];
    result[i + 2] = base[i + 2];
    result[i + 3] = 255;
    replaced++;
  }
  return replaced;
}

export async function preserveDetailOcean(
  candidate: string,
  reference: string,
  coast: Coast | null,
  transform: Affine = identity,
  repair = false,
) {
  const inverse = invertAffine(transform);
  if (!inverse) throw Error("Check this map’s alignment.");
  const [img, original] = await Promise.all([loadImage(candidate), loadImage(reference)]);
  const w = img.naturalWidth,
    h = img.naturalHeight;
  if (Math.min(w, h) < 2 || Math.max(w, h) > 8192 || w * h > 16777216)
    throw Error("The image dimensions exceed the water preview limit.");
  const canvas = document.createElement("canvas"),
    strip = document.createElement("canvas");
  canvas.width = strip.width = w;
  canvas.height = h;
  strip.height = 128;
  const g = canvas.getContext("2d", { willReadFrequently: true }),
    s = strip.getContext("2d", { willReadFrequently: true });
  if (!g || !s) throw Error("Could not prepare the water preview.");
  let count = 0;
  try {
    g.drawImage(img, 0, 0);
    s.imageSmoothingQuality = "high";
    for (let y = 0; y < h;) {
      // Avoid a final one-pixel strip, which the physical rasterizer disallows.
      const rows = h - y === 129 ? 127 : Math.min(128, h - y);
      const land = coast ? coastStrip(coast, w, h, y, rows) : null;
      if (!land || land.includes(0)) {
        s.resetTransform();
        s.clearRect(0, 0, w, rows);
        s.setTransform(
          w * inverse[0],
          h * inverse[3],
          w * inverse[1],
          h * inverse[4],
          w * inverse[2],
          h * inverse[5] - y,
        );
        s.drawImage(original, 0, 0, 1, 1);
        const pixels = g.getImageData(0, y, w, rows);
        count += restoreWaterPixels(pixels.data, s.getImageData(0, 0, w, rows).data, land);
        g.putImageData(pixels, 0, y);
      }
      y += rows;
    }
    if (!count) {
      if (repair)
        throw Error("No water to restore in this area. Check the parent coastline and alignment.");
      return candidate;
    }
    const data = canvas.toDataURL("image/png");
    if (!data.startsWith("data:image/png;base64,"))
      throw Error("Could not export the water preview.");
    return data;
  } finally {
    canvas.width = strip.width = 1;
  }
}

// Shared by the manual repair and the refresh preview. Build this reference
// before a paid request so an unavailable parent is never discovered after billing.
async function registeredParentOcean(child: MapRow, parent: MapRow, maps: MapRow[]) {
  const tf = validMapTransform(child.transform),
    base = displayArtworkPath(parent),
    image = displayArtworkPath(child);
  if (
    !child.generated ||
    !tf ||
    !base ||
    !image ||
    parent.project_id !== child.project_id ||
    (parent.realm_id && child.realm_id && parent.realm_id !== child.realm_id) ||
    parent.id !== child.parent_map_id ||
    !coverageFromAffine(tf).every((p) => p.every((n) => n >= -1e-7 && n <= 1 + 1e-7))
  )
    throw Error("Check this map’s parent and crop first.");
  let features: Feature[] = [];
  if (isBlankWorld(parent)) {
    const { data, error } = await supabase
      .from("map_features")
      .select("id,project_id,map_id,kind,is_secret,geometry")
      .eq("project_id", parent.project_id)
      .eq("map_id", parent.id)
      .eq("kind", "area")
      .eq("is_secret", false);
    if (error) throw Error("Could not read the parent coastline.");
    features = data as unknown as Feature[];
  }
  const physical = await loadDetailPhysical(parent, spanOf(parent.id, maps));
  const plan = physical?.plan
    ? { ...physical.plan, lakes: physical.water?.lakes ?? physical.plan.lakes }
    : null;
  const coast = detailCoast(parent, features, plan, tf, physical.water);
  return { coast, tf, image, base };
}
export async function previewRestoredOcean(child: MapRow, parent: MapRow, maps: MapRow[]) {
  const { coast, tf, image, base } = await registeredParentOcean(child, parent, maps);
  const [current, original] = await Promise.all([signedUrl(image), signedUrl(base)]);
  return preserveDetailOcean(current, original, coast, tf, true);
}

// A generated continent can have no local plan because its coast lives on
// the original drawing. Restore that water in the guide and in the final preview.
export async function refreshOceanReference(
  map: MapRow,
  maps: MapRow[],
  art: string,
  plan: Coast | null,
) {
  const parent = maps.find((m) => m.id === map.parent_map_id);
  if (
    !map.generated ||
    !parent ||
    !isBlankWorld(parent) ||
    !["calibrated", "approximate"].includes(map.calibration_status)
  )
    return { art, coast: plan };
  const { coast, tf, base } = await registeredParentOcean(map, parent, maps);
  return { art: await preserveDetailOcean(art, await signedUrl(base), coast, tf), coast };
}
