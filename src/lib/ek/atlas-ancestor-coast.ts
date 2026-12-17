import type { MapRow } from "./api";
import type { Coast } from "./atlas-detail-ocean";
import { clipDetailGeometry } from "./atlas-detail-context";
import { validMapTransform } from "./atlas-integrity";
import { applyAffine, coverageFromAffine, invertAffine, type Affine, type Pt } from "./geometry";

// The existing parent reader returns coasts in the child's coordinates.
// A water file can exist without a plan. Its lakes are still in parent space.
type ReadParent = (child: MapRow, parent: MapRow, maps: MapRow[]) => Promise<{
  coast: Coast | null;
  tf: Affine;
  parentLakes?: Coast["lakes"];
}>;

function placement(map: MapRow) {
  return JSON.stringify([map.project_id, map.realm_id, map.parent_map_id, map.updated_at,
    map.image_path, map.calibration_status, map.transform, map.coverage, map.generated]);
}

/** Fallback only for generated maps without a complete local coast. No
 * feature outlines, artwork colours or inferred land enter the registration.
 * Missing registration is a no-op. Storage and clipping errors propagate
 * so the caller can stop before a paid render. */
export async function inheritedCoast(map: MapRow, maps: MapRow[], read: ReadParent): Promise<Coast | null> {
  const byId = new Map(maps.map(m => [m.id, m]));
  const latest = byId.get(map.id);
  if (!latest || placement(latest) !== placement(map)) return null;
  let child = latest;
  let realm = child.realm_id;
  const seen = new Set([child.id]);
  const steps: { inverse: Affine; lakes?: Coast["lakes"] }[] = [];
  while (child.generated && child.parent_map_id && steps.length < 20) {
    const parent = byId.get(child.parent_map_id);
    if (!parent || seen.has(parent.id) || parent.project_id !== map.project_id ||
        !child.image_path || !parent.image_path || (realm && parent.realm_id && parent.realm_id !== realm) ||
        !["calibrated", "approximate"].includes(child.calibration_status)) return null;
    realm ??= parent.realm_id;
    seen.add(parent.id);
    const tf = validMapTransform(child.transform);
    if (!tf || !coverageFromAffine(tf).every(p => p.every(n => n >= -1e-7 && n <= 1 + 1e-7))) return null;
    const result = await read(child, parent, maps);
    if (!tf.every((n, i) => n === result.tf[i])) return null;
    if (result.coast?.landmasses?.length) {
      // The first transform was already applied by read(). Keep the full
      // rings until rasterisation, including when they enclose the frame.
      let landmasses = result.coast.landmasses;
      let lakes = result.coast.lakes;
      for (const { inverse, lakes: local } of steps.reverse()) {
        const project = (points: Pt[]) => points.map(p => applyAffine(inverse, p));
        landmasses = landmasses.map(project);
        lakes = (local ?? lakes).map(lake => ({ ...lake, pts: project(lake.pts) }));
      }
      // Split concave lake intersections and discard lakes outside the
      // final frame. Clamping vertices would stretch them along crop edges.
      const frame: Affine = [1, 0, 0, 0, 1, 0];
      return { landmasses, lakes: lakes.flatMap(lake =>
        clipDetailGeometry(lake.pts, "area", frame).map(pts => ({ ...lake, pts }))) };
    }
    steps.push({ inverse: invertAffine(tf)!, lakes: result.parentLakes });
    child = parent;
  }
  return null;
}
