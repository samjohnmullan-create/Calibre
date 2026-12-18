import { supabase } from "@/integrations/supabase/client";
import { type Feature, type MapRow, signedUrl } from "./api";
import {drawRegionCrop,loadImage} from "./ai/map-gen-client";
import { activeVisual, displayArtworkPath } from "./atlas-visual-revisions";
import { oceanPaint, oceanSurface, SHORE_SAMPLE_HALO, type OceanView } from "./atlas-ocean-surface";
import { inheritedCoast } from "./atlas-ancestor-coast";
import { previousDrawingRing, isDrawn } from "./atlas-drawing-store";
import {worldMaskCoast} from "./atlas-world-masks";
import { readAllPages } from "./pagination";
import { isBlankWorld } from "./atlas-blank";
import { loadDetailPhysical } from "./atlas-detail-files";
import { validMapTransform } from "./atlas-integrity";
import { spanOf } from "./distance";
import { type Rect, rectToAffine, applyAffine, coverageFromAffine, invertAffine, type Affine, type Pt } from "./geometry";
import { coastStrip, plannedLandMask } from "./world-geography";
export { coastStrip } from "./world-geography";
import type { WorldPlan } from "./world-plan";
import { orderWorldMasks, worldMaskSurface, type WorldMask, type WorldMaskType } from "./atlas-world-masks";

export type Coast = Pick<WorldPlan, "landmasses" | "lakes">;
export type DetailGeometryGuide = Pick<WorldPlan, "landmasses" | "lakes" | "rivers">;
const identity: Affine = [1, 0, 0, 0, 1, 0];

export function projectRegisteredCoast(coast:Coast,transform:Affine=identity):Coast {
  const inverse=invertAffine(transform);
  if(!inverse)throw Error("Check the position of this map before restoring water.");
  const project=(points:Pt[])=>points.map(p=>applyAffine(inverse,p));
  return {landmasses:coast.landmasses?.map(project)??[],lakes:coast.lakes.map(l=>({...l,pts:project(l.pts)}))};
}

/** An independently accepted continent can already have a registered coastal
 * snapshot even while its blank world has never been rendered. Use only the
 * child’s saved inherited land outlines, not current unrendered world art,
 * political boundaries, or an inferred coastline from artwork colours. */
export function independentIslandCoast(
  child:MapRow,parent:MapRow,parentFeatures:readonly Feature[],childFeatures:readonly Feature[],
):Coast|null {
  const tf=validMapTransform(child.transform);
  if(!isBlankWorld(parent)||!child.generated||child.scale!=="continent"||
    child.calibration_status!=="calibrated"||child.parent_map_id!==parent.id||
    child.project_id!==parent.project_id||child.realm_id!==parent.realm_id||
    !child.image_path||!tf||!coverageFromAffine(tf).every(p=>p.every(n=>n>=-1e-7&&n<=1+1e-7)))return null;
  const permanent=(f:Feature,m:MapRow)=>f.map_id===m.id&&f.project_id===m.project_id&&
    f.kind==="area"&&!f.is_secret&&f.valid_from==null&&f.valid_to==null&&!f.style?.region_proposal;
  const originals=new Map(parentFeatures.filter(f=>permanent(f,parent)&&isDrawn(f)&&!!f.layer_id).map(f=>[f.id,f]));
  const landmasses=childFeatures.filter(f=>{
    const source=f.style?.inherited_from&&originals.get(f.style.inherited_from);
    return permanent(f,child)&&!!source&&f.layer_id===source.layer_id&&!f.style.atlas_border&&
      f.geometry.length>=3&&f.geometry.every(p=>p.length===2&&p.every(n=>Number.isFinite(n)&&n>=0&&n<=1));
  }).map(f=>f.geometry);
  return landmasses.length?{landmasses,lakes:[]}:null;
}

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
  surface?: OceanView,
) {
  const inverse = invertAffine(transform);
  if (!inverse) throw Error("Check this map’s alignment.");
  if(surface?.shoreOnly&&!coast?.landmasses?.length)throw Error("Register the coastline before blending the shore.");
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
    const shade=surface&&coast?.landmasses?.length?oceanSurface(w,h,coast.landmasses,surface):null;
    let lastYield=performance.now();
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
        // Read the original adjacent terrain, including a short halo across
        // the strip boundary. Only land samples are used, and those never
        // change in this pass. The rest of the raster stays on the canvas.
        const top=Math.max(0,y-SHORE_SAMPLE_HALO),bottom=Math.min(h,y+rows+SHORE_SAMPLE_HALO);
        const shore=shade?{top,data:g.getImageData(0,top,w,bottom-top).data}:undefined;
        const generated=shade&&surface?.generatedWater&&!repair?pixels.data.slice():undefined;
        if(!(shade&&surface?.shoreOnly))count += restoreWaterPixels(pixels.data, s.getImageData(0, 0, w, rows).data, land);
        if(shade)count+=shade(pixels.data,y,generated,shore);
        g.putImageData(pixels, 0, y);
        if(shade&&performance.now()-lastYield>55){
          await new Promise(resolve=>setTimeout(resolve,0));
          lastYield=performance.now();
        }
      }
      y += rows;
    }
    if (!count) {
      if(surface?.shoreOnly)throw Error("No visible registered coastline in this area.");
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


/** Ocean treatments are rendered from registered masks, never from the
 * model's untrusted exterior. Keep the source water texture and shade it
 * gently, so a reef/shelf or magical sea cannot become a second continent. */
const OCEAN_TONES: Partial<Record<WorldMaskType,string>> = {
  shelf:"#3e9ba8", "deep-ocean":"#183f72", shallows:"#53bec6",
  reef:"#4fa8a0", "magical-sea":"#5269ad", "eternal-storm":"#435973",
};
export function worldOceanTreatments(masks:readonly WorldMask[]){
  return orderWorldMasks(masks).flatMap(mask=>{
    const tone=OCEAN_TONES[mask.meta.type];
    return tone&&worldMaskSurface(mask.meta.type)!=="land"?[{mask,tone}]:[];
  });
}

/** Create a trustworthy water reference from the immutable original, not
 * from a previous AI revision or child blend that may already contain
 * phantom land. Apply only bounded marine tones; inland lakes and all
 * continents are excluded from the marine treatment. */
export async function worldOceanReference(original:string,coast:Coast,masks:readonly WorldMask[],crop?:Rect){
  if(!coast.landmasses?.length)throw Error("Register the world coastline before rendering.");
  const treatments=worldOceanTreatments(masks);
  const image=await loadImage(original),iw=image.naturalWidth,ih=image.naturalHeight;
  if(iw<2||ih<2||Math.max(iw,ih)>8192||iw*ih>16777216)throw Error("The world exceeds the ocean preview limit.");
  // Ocean is a continuous texture; prepare at 2K to avoid allocating two
  // 4K colour buffers on phones. The final coastline is rasterised separately
  // at the native candidate size, so its geometry does not lose resolution.
  const dx=crop?crop.x1-crop.x0:1,dy=crop?crop.y1-crop.y0:1;
  const scale=Math.min(1,2048/Math.max(iw*dx,ih*dy)),w=Math.max(2,Math.round(iw*dx*scale)),h=Math.max(2,Math.round(ih*dy*scale));
  const canvas=document.createElement("canvas");
  canvas.width=w;canvas.height=h;
  const output=canvas.getContext("2d",{willReadFrequently:!!treatments.length});
  if(!output)throw Error("Could not prepare the ocean layer.");
  try{
    if(crop)drawRegionCrop(image,crop,output,w,h);else output.drawImage(image,0,0,w,h);
    const paint=oceanPaint(w,h,treatments.map(t=>t.mask),crop);
    if(!paint)return canvas.toDataURL("image/png");
    // Sample the same feathered field as the satellite renderer instead of
    // stroking opaque paths onto the guide. Exclude continental interiors,
    // including all lake basins, at the actual reference resolution.
    const projected=crop?projectRegisteredCoast(coast,rectToAffine(crop)):coast;
    const continent={landmasses:projected.landmasses,lakes:[]};
    const colour=(type:WorldMaskType)=>{
      const hex=OCEAN_TONES[type]!;
      return [1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));
    };
    const shelf=colour("shelf"),deep=colour("deep-ocean"),reef=colour("reef"),shoal=colour("shallows");
    const magic=colour("magical-sea"),storm=colour("eternal-storm");
    let lastYield=performance.now();
    for(let top=0;top<h;){
      const rows=h-top===129?127:Math.min(128,h-top);
      const land=coastStrip(continent,w,h,top,rows);
      const pixels=output.getImageData(0,top,w,rows),data=pixels.data;
      const tint=(i:number,tone:number[],value:number)=>{
        for(let c=0;c<3;c++)data[i+c]+=(tone[c]-data[i+c])*Math.abs(value)*.32;
      };
      for(let j=0;j<land.length;j++){
        if(land[j]||data[j*4+3]<250)continue;
        const t=paint(j%w,top+Math.floor(j/w));
        if(t.depth)tint(j*4,t.depth>0?shelf:deep,t.depth);
        if(t.reef)tint(j*4,t.reef>0?reef:shoal,t.reef);
        if(t.magic)tint(j*4,t.magic>0?magic:storm,t.magic);
      }
      output.putImageData(pixels,0,top);
      top+=rows;
      if(top<h&&performance.now()-lastYield>55){
        await new Promise(resolve=>setTimeout(resolve,0));
        lastYield=performance.now();
      }
    }
    return canvas.toDataURL("image/png");
  }finally{canvas.width=1;}
}

// Shared by the manual repair and the refresh preview. Build this reference
// before a paid request so an unavailable parent is never discovered after billing.
async function readPublicCoastalAreas(map:MapRow):Promise<Feature[]>{
  return readAllPages(async (offset,size)=>{
    const {data,error}=await supabase.from("map_features").select("*")
      .eq("project_id",map.project_id).eq("map_id",map.id).eq("kind","area")
      .eq("is_secret",false).order("id").range(offset,offset+size-1);
    if(error)throw Error("Could not read the registered coastline. Retry the map data.");
    return (data??[]) as unknown as Feature[];
  });
}

async function registeredParentOcean(child: MapRow, parent: MapRow, maps: MapRow[], allowIndependent=false) {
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
    const originals=await readPublicCoastalAreas(parent);
    if(allowIndependent&&child.scale==="continent"&&child.calibration_status==="calibrated"){
      const snapshot=independentIslandCoast(child,parent,originals,await readPublicCoastalAreas(child));
      if(snapshot){
        const physical=await loadDetailPhysical(parent,spanOf(parent.id,maps));
        const coast={...snapshot,lakes:projectRegisteredCoast({landmasses:[],lakes:physical.water?.lakes??physical.plan?.lakes??[]},tf).lakes};
        return {coast,tf,image,base,parentLakes:physical.water?.lakes};
      }
    }
    const rendered=activeVisual(parent)?.terrain;
    features = originals.map(f=>{
      const previous=previousDrawingRing(f,rendered?.[f.id]);
      return previous?{...f,geometry:previous}:f;
    });
  }
  const physical = await loadDetailPhysical(parent, spanOf(parent.id, maps));
  const plan = physical?.plan
    ? { ...physical.plan, lakes: physical.water?.lakes ?? physical.plan.lakes }
    : null;
  // Generated/imported worlds can now acquire independent drawn continents.
  // Only accepted drawing revisions enter inherited child repair geometry.
  if(parent.scale==="world"&&!isBlankWorld(parent)&&Object.keys(activeVisual(parent)?.terrain??{}).length){
    const rendered=activeVisual(parent)?.terrain??{};
    const publicAreas=await readPublicCoastalAreas(parent);
    const layers=await supabase.from("overlay_layers").select("id,category").eq("project_id",parent.project_id);
    if(layers.error)throw Error("Could not verify world landmass layers.");
    const accepted=publicAreas.filter(f=>!isDrawn(f)||!!rendered[f.id]).map(f=>{
      const previous=previousDrawingRing(f,rendered[f.id]);return previous?{...f,geometry:previous}:f;
    });
    const source=worldMaskCoast(parent,accepted,layers.data??[],plan,physical.water);
    if(source)return {coast:projectRegisteredCoast(source,tf),tf,image,base,parentLakes:physical.water?.lakes};
  }
  const coast = detailCoast(parent, features, plan, tf, physical.water);
  return { coast, tf, image, base, parentLakes:physical.water?.lakes };
}
// A generated close-up can have a perfectly good registration without an
// elevation or biome survey. Walk only its verified, same-project lineage.
export async function ancestorOcean(map:MapRow,maps:MapRow[]) {
  return inheritedCoast(map,maps,(child,parent,rows)=>registeredParentOcean(child,parent,rows,true));
}

export async function previewRestoredOcean(child: MapRow, parent: MapRow, maps: MapRow[], blendShore=false) {
  const { coast, tf, image, base } = await registeredParentOcean(child, parent, maps,blendShore);
  const [current, original] = await Promise.all([signedUrl(image), signedUrl(base)]);
  if(child.style_ref!=="builtin:satellite"){
    if(blendShore)throw Error("Shoreline blending is available for satellite artwork.");
    return preserveDetailOcean(current,original,coast,tf,true);
  }
  const spanKm=spanOf(child.id,maps)??child.span_km;
  const local=await loadDetailPhysical(child,spanKm);
  const known=local.plan?.landmasses?.length?local.plan:coast??await ancestorOcean(child,maps);
  if(!known){
    if(blendShore)throw Error("Register the coastline before blending the shore.");
    return preserveDetailOcean(current,original,null,tf,true);
  }
  return preserveDetailOcean(current,original,{...known,lakes:local.water?.lakes??known.lakes},tf,!blendShore,{
    scale:child.scale,spanKm,rivers:local.water?.rivers??local.plan?.rivers,
    ...(blendShore?{shoreOnly:true,generatedWater:true}:{}),
  });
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
  if(map.generated&&parent&&map.style_ref==="builtin:satellite"){
    if(plan?.landmasses?.length)return {art,coast:plan};
    const registered=await ancestorOcean(map,maps);
    if(registered){
      const physical=await loadDetailPhysical(map,spanOf(map.id,maps));
      const coast={...registered,lakes:physical.water?.lakes??registered.lakes};
      // The accepted island artwork is the reference when its world has
      // never been rendered. Do not copy flat canvas water into that image.
      if(isBlankWorld(parent)&&!Object.keys(activeVisual(parent)?.terrain??{}).length)return {art,coast};
      const base=displayArtworkPath(parent),tf=validMapTransform(map.transform);
      if(!base||!tf)throw Error("Check the parent map and its alignment.");
      return {art:await preserveDetailOcean(art,await signedUrl(base),coast,tf),coast};
    }
  }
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
