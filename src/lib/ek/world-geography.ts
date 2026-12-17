import type { WorldPlan } from "./world-plan";
import { bbox, type Pt } from "./geometry";
import { heightfield } from "./elevation";
import type { Latitudes } from "./climate";
import {simulateWithClimateFeedback,FEEDBACK_WIDTH,FEEDBACK_HEIGHT,type ClimateFeedbackModel} from "./atlas-climate-feedback";
import type {SeasonalClimateSettings} from "./atlas-seasonal-climate";
import { drainageModel, type PlanningGrid } from "./geography-planning";

/** Planned land, independent of image colours. Lakes are holes in this physical land mask. */
export function plannedLandMask(plan: Pick<WorldPlan,"landmasses"|"lakes">, width:number,height:number): Uint8Array {
  if(!Number.isInteger(width)||!Number.isInteger(height)||width<2||height<2||width*height>1048576)throw Error("Invalid geography raster.");
  const mask=new Uint8Array(width*height);
  const paint=(rings:Pt[][],value:number)=>{
    for(const ring of rings){
      if(ring.length<3)continue;
      const b=bbox(ring);
      const y0=Math.max(0,Math.floor(b.y0*height)),y1=Math.min(height-1,Math.ceil(b.y1*height));
      // Same half-open edge and pixel-centre rule as pointInPolygon.
      const firstAtOrAfter=(x:number)=>{
        let i=Math.min(width,Math.max(0,Math.ceil(x*width-.5)));
        while(i>0&&(i-.5)/width>=x)i--;
        while(i<width&&(i+.5)/width<x)i++;
        return i;
      };
      for(let y=y0;y<=y1;y++){
        const py=(y+.5)/height,cuts:number[]=[];
        for(let i=0,j=ring.length-1;i<ring.length;j=i++){
          const [xi,yi]=ring[i],[xj,yj]=ring[j];
          if((yi>py)!==(yj>py))cuts.push(((xj-xi)*(py-yi))/(yj-yi)+xi);
        }
        cuts.sort((a,b)=>a-b);
        for(let i=0;i+1<cuts.length;i+=2){
          const left=firstAtOrAfter(cuts[i]),right=firstAtOrAfter(cuts[i+1]);
          if(right>left)mask.fill(value,y*width+left,y*width+right);
        }
      }
    }
  };
  paint(plan.landmasses??[],1);
  paint(plan.lakes.map(l=>l.pts),0);
  return mask;
}
/** Rasterize a native-size strip. The water and land passes must agree at every pixel centre. */
export function coastStrip(coast: Pick<WorldPlan,"landmasses"|"lakes">, width: number, height: number, top: number, rows: number) {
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

/** Shared annual simulation for accepted plans, flat maps and globes. */
export type AtlasClimateConfig={geography?:Pick<WorldPlan,"landmasses"|"lakes">|null;climateFeedback?:ClimateFeedbackModel;seasonalClimate?:SeasonalClimateSettings};
export function climateFeedbackAvailable(config:AtlasClimateConfig,latitudes:Latitudes,world:boolean){
 return config.climateFeedback==="circulation-v1"&&world&&latitudes.north===90&&latitudes.south===-90&&!!config.geography?.landmasses?.length;
}
export function simulateAtlasClimate(hf:Float32Array,land:Uint8Array,width:number,height:number,latitudes:Latitudes,cellKm:number,green:Float32Array|null|undefined,world:boolean,config:AtlasClimateConfig={}){
 const permanent=climateFeedbackAvailable(config,latitudes,world)?plannedLandMask({...config.geography!,lakes:[]},FEEDBACK_WIDTH,FEEDBACK_HEIGHT):null;
 return simulateWithClimateFeedback(hf,land,width,height,latitudes,cellKm,green,world,permanent,config.seasonalClimate);
}
export function physicalGrid(plan:WorldPlan,aspect:number,world:boolean,longest=128):PlanningGrid {
  if(!Number.isFinite(aspect)||aspect<.25||aspect>4)throw Error("Invalid map proportions.");
  const resolution=Math.min(256,Math.max(16,Math.round(Number.isFinite(longest)?longest:128)));
  const width=Math.max(2,Math.round(resolution*Math.min(1,aspect))),height=Math.max(2,Math.round(resolution*Math.min(1,1/aspect)));
  const land=plannedLandMask(plan,width,height);
  const heightM=heightfield(plan.elevation,land,width,height,aspect);
  // This default is for visualization only; generated rivers require an explicit scale.
  const spanKm=plan.spanKm??40000;
  const {temp:temperature,rain}=simulateAtlasClimate(heightM,land,width,height,plan.latitudes,spanKm/width,null,world,{geography:plan,climateFeedback:plan.climateFeedback,seasonalClimate:plan.seasonalClimate});
  return {width,height,land,heightM,temperature,rain,latitudes:plan.latitudes,spanKm,world};
}
/** Preserve authored/planned water. Derive a first drainage network only when none was supplied. */
export function completePhysicalPlan(plan:WorldPlan,aspect:number,world:boolean):WorldPlan {
  if(!plan.landmasses?.length||plan.rivers.length||!plan.spanKm)return plan;
  const grid=physicalGrid(plan,aspect,world);
  const streams=drainageModel(grid,{routeFlats:true}).streams;
  return streams.length?{...plan,rivers:streams.map((s,i)=>({name:"River "+(i+1),pts:s.pts}))}:plan;
}

/** Use accepted geography rather than the painter's water colours.
 * Explicitly saved, current lake edits supersede the initial plan.
 * Drawn worlds supply visible public coastlines when there is no accepted plan.
 * Artwork-only imports retain their colour-derived fallback. */
export function currentPhysicalGeography(plan:WorldPlan|null|undefined,water:Pick<WorldPlan,"lakes">|null|undefined,drawn?:Pt[][]):Pick<WorldPlan,"landmasses"|"lakes">|null{
 const landmasses=plan?.landmasses?.length?plan.landmasses:drawn;
 return landmasses?.length?{landmasses,lakes:water?.lakes??plan?.lakes??[]}:null;
}
export function geographyLandMask(geography:Pick<WorldPlan,"landmasses"|"lakes">|null|undefined,width:number,height:number,artworkMask?:Uint8Array|null){
 if(geography?.landmasses?.length)return plannedLandMask(geography,width,height);
 return artworkMask??null;
}
