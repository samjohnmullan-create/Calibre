import { pointInPolygon, type Pt } from "./geometry";
import { heightAt } from "./elevation";
import { plannedLandMask } from "./world-geography";
import {artworkLandMask,correctFloatingPolarIce} from "./map-artwork-mask";
import {smoothMask} from "./landmass";
import {polarIceAt} from "./polar-settings";
import { worldPlanWarnings, type WorldPlan } from "./world-plan";
import {earthSilhouetteOverlap,EARTH_REJECTION_OVERLAP} from "./atlas-earth-screen";

/** These checks compare a colour-derived land mask with a proposed plan.
 * They do NOT identify mountains or measure actual heights from pixels. */
export type PlanIssue = { kind: "peak" | "ridge" | "plateau" | "river" | "lake" | "biome"; index: number; message: string };
export type ArtworkPlanReview = {
  landFraction: number;
  centralLandFraction: number;
  cornerLandShare: number;
  seamMismatch: number;
  issues: PlanIssue[];
  warnings: string[];
  reliableMask: boolean;
  landOverlap: number | null;
  earthSubstitution?: boolean;
  plannedLandFraction: number | null;
  lakeWaterShare: number | null;
};

export function reviewWorldArtwork(plan: WorldPlan, mask: Uint8Array, width: number, height: number, globe = false): ArtworkPlanReview {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 2 || height < 2 || mask.length !== width * height)
    throw new Error("The map preview could not be analysed.");
  let land=0, central=0, centralCells=0, corners=0, mismatch=0;
  for(let y=0;y<height;y++){
    if(mask[y*width]!==mask[y*width+width-1])mismatch++;
    for(let x=0;x<width;x++){
      const nx=(x+.5)/width, ny=(y+.5)/height;
      const inside=nx>=.25&&nx<=.75&&ny>=.25&&ny<=.75;
      if(inside)centralCells++;
      if(!mask[y*width+x])continue;
      land++;
      if(inside)central++;
      if((nx<.25||nx>.75)&&(ny<.25||ny>.75))corners++;
    }
  }
  const landFraction=land/mask.length, centralLandFraction=central/Math.max(1,centralCells);
  const cornerLandShare=corners/Math.max(1,land),seamMismatch=mismatch/height;
  // Near-uniform masks are not enough evidence for spatial claims. Preserve the plan for human review.
  const reliableMask=landFraction>.01&&landFraction<.98;
  const issues:PlanIssue[]=[];
  const warnings=worldPlanWarnings(plan,width/height);
  let landOverlap:number|null=null,lakeWaterShare:number|null=null,plannedLandFraction:number|null=null;
  let earthSubstitution=false;
  if (plan.landmasses?.length) {
    const expected=plannedLandMask(plan,width,height);
    let intersection=0,union=0;
    for(let i=0;i<mask.length;i++){if(expected[i]&&mask[i])intersection++;if(expected[i]||mask[i])union++;}
    const plannedCount=expected.reduce((n,v)=>n+v,0);
    if(globe&&reliableMask&&width>=32&&height>=16&&earthSilhouetteOverlap(mask,width,height)>=EARTH_REJECTION_OVERLAP&&earthSilhouetteOverlap(expected,width,height)<EARTH_REJECTION_OVERLAP){
      earthSubstitution=true;warnings.push("The artwork resembles Earth rather than the approved fictional geography. Generate an edit of the saved world instead.");
    }
    plannedLandFraction=plannedCount/expected.length;
    if(reliableMask&&plannedCount>0&&plannedCount<expected.length&&union){landOverlap=intersection/union;if(landOverlap<.75)warnings.push("The artwork coastline differs substantially from the geographical guide. Compare the proposed geography before accepting.");}
    if(reliableMask&&plan.lakes.length){const mainland=plannedLandMask({landmasses:plan.landmasses,lakes:[]},width,height);let lake=0,water=0;for(let i=0;i<mask.length;i++)if(mainland[i]&&!expected[i]){lake++;if(!mask[i])water++;}if(lake)lakeWaterShare=water/lake;}
  }
  for(const river of plan.rivers){
    const message=(river.name||"A river")+" crosses rising terrain; review its course.";
    if(riverClimb(river.pts,plan,width/height)>50&&!warnings.includes(message))warnings.push(message);
  }
  if(!reliableMask)warnings.push("The colour-based land/water detector found almost entirely land or water. Compare the overlay manually; mask checks are inconclusive.");
  if(globe&&Math.abs(width/height-2)>.06)warnings.push("Artwork is not a 2:1 rectangle. It may require fitting to the globe.");
  if(reliableMask&&centralLandFraction<.12&&cornerLandShare>.45)warnings.push("Most detected land is outside the map centre and concentrated near the corners. Check whether this is the geography you intended.");
  if(globe&&reliableMask&&seamMismatch>.15)warnings.push("Land and water differ along the left and right edges. Inspect the globe seam.");
  const isLand=([x,y]:Pt)=>!!mask[Math.max(0,Math.min(height-1,Math.floor(y*height)))*width+Math.max(0,Math.min(width-1,Math.floor(x*width)))];
  function lineShare(points:Pt[]){
    let hits=0,count=0;
    for(let i=1;i<points.length;i++){
      const a=points[i-1],b=points[i];
      const n=Math.max(1,Math.ceil(Math.hypot((b[0]-a[0])*width,(b[1]-a[1])*height)));
      for(let j=0;j<=n;j++){
        if(isLand([a[0]+(b[0]-a[0])*j/n,a[1]+(b[1]-a[1])*j/n]))hits++;
        count++;
      }
    }
    return count?hits/count:0;
  }
  function polygonShare(points:Pt[]){
    if(points.length<3)return 0;
    let hits=0,count=0;
    const x0=Math.max(0,Math.floor(Math.min(...points.map(p=>p[0]))*width));
    const x1=Math.min(width-1,Math.ceil(Math.max(...points.map(p=>p[0]))*width));
    const y0=Math.max(0,Math.floor(Math.min(...points.map(p=>p[1]))*height));
    const y1=Math.min(height-1,Math.ceil(Math.max(...points.map(p=>p[1]))*height));
    for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){
      if(!pointInPolygon([(x+.5)/width,(y+.5)/height],points))continue;
      count++;if(mask[y*width+x])hits++;
    }
    // A very small polygon may have no sample centres; leave it to visual review.
    return count?hits/count:1;
  }
  if(reliableMask){
    plan.elevation.peaks.forEach((p,index)=>{if(!isLand([p.x,p.y]))issues.push({kind:"peak",index,message:(p.name||"Peak "+(index+1))+" appears over detected water."});});
    plan.elevation.ridges.forEach((p,index)=>{if(lineShare(p.pts)<.8)issues.push({kind:"ridge",index,message:"Mountain range "+(index+1)+" crosses detected water."});});
    plan.elevation.plateaus.forEach((p,index)=>{if(polygonShare(p.pts)<.7)issues.push({kind:"plateau",index,message:"Plateau "+(index+1)+" overlaps detected water."});});
    plan.biomes.forEach((p,index)=>{if(!p.fantasy&&polygonShare(p.pts)<.6)issues.push({kind:"biome",index,message:p.kind+" zone overlaps detected water."});});
    // Rivers may enter the sea at their mouths, and narrow rivers can themselves be classified as water.
    // Only flag substantial mismatch, never require a perfectly dry river trace.
    plan.rivers.forEach((p,index)=>{if(lineShare(p.pts)<.45)issues.push({kind:"river",index,message:(p.name||"River "+(index+1))+" mostly overlaps detected water; inspect its course."});});
  }
  return {landFraction,centralLandFraction,cornerLandShare,seamMismatch,issues,warnings,reliableMask,landOverlap,lakeWaterShare,plannedLandFraction,...(earthSubstitution?{earthSubstitution}:{} )};
}

/** Check a river's full course, not just endpoint elevations. A line between
 * two valley points can still cross a mountain ridge. */
export function riverClimb(points: Pt[],plan: WorldPlan,aspect=1):number{
  if(points.length<2)return 0;
  let low=heightAt(plan.elevation,points[0][0],points[0][1],aspect),maxRise=0;
  for(let i=1;i<points.length;i++){
    const a=points[i-1],b=points[i];
    const n=Math.max(1,Math.min(256,Math.ceil(Math.hypot((b[0]-a[0])*aspect,b[1]-a[1])*256)));
    for(let j=1;j<=n;j++){
      const h=heightAt(plan.elevation,a[0]+(b[0]-a[0])*j/n,a[1]+(b[1]-a[1])*j/n,aspect);
      maxRise=Math.max(maxRise,h-low);
      low=Math.min(low,h);
    }
  }
  return maxRise;
}

/** Conservative safety gate. Low-confidence colour estimates still need human review.
 * A severe spatial mismatch cannot be accepted with the original geographic data. */
export function blocksPlannedArtwork(report:ArtworkPlanReview|null|undefined,strictGeography=false){
 return report?.reliableMask===true&&((strictGeography&&report.earthSubstitution===true)||(report.landOverlap!==null&&report.landOverlap<(strictGeography ? .80 : .5)));
}

/** Shared colour and polar classification for the browser and charged server gate. */
export function reviewArtworkPixels(plan:WorldPlan,pixels:Uint8ClampedArray,w:number,h:number,globe:boolean){
 const raw=artworkLandMask(pixels,w,h);
 if(globe&&plan.polarSettings){
  const mainland=plannedLandMask({landmasses:plan.landmasses,lakes:[]},w,h),poles=plan.polarSettings;
  correctFloatingPolarIce(raw,pixels,w,h,mainland,poles,(x,y)=>polarIceAt(poles,x,y));
 }
 return reviewWorldArtwork(plan,smoothMask(raw,w,h),w,h,globe);
}
export const ATLAS_ARTWORK_REJECTED="Artwork rejected by geography check:";
/** Guided art needs positive alignment evidence; legacy sketch flows keep their manual review. */
export function guidedArtworkFailure(report:ArtworkPlanReview|null|undefined){
 if(!report?.reliableMask||report.landOverlap===null)return ATLAS_ARTWORK_REJECTED+" land and water alignment could not be verified.";
 if(report.earthSubstitution)return ATLAS_ARTWORK_REJECTED+" the image resembles Earth instead of the approved fictional world.";
 if(blocksPlannedArtwork(report,true))return ATLAS_ARTWORK_REJECTED+" only "+Math.round(report.landOverlap*100)+"% of detected land aligns with the approved world.";
 return null;
}
