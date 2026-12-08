import type {Feature} from "./api";
import {withRegionBoundaries} from "./territories";
import {atlasYear} from "./atlas-integrity";
export type FeaturePeriod={valid_from:number|null;valid_to:number|null};
export function periodsOverlap(a:FeaturePeriod,b:FeaturePeriod){
 return (a.valid_from??-Infinity)<=(b.valid_to??Infinity)&&(b.valid_from??-Infinity)<=(a.valid_to??Infinity);
}
export function featureHistoryGroup(f:Feature){return f.style.history_group||f.id;}
export function featureHistoryVersions(f:Feature,all:readonly Feature[]){
 const group=featureHistoryGroup(f);
 return all.filter(x=>x.map_id===f.map_id&&x.project_id===f.project_id&&x.layer_id===f.layer_id&&featureHistoryGroup(x)===group);
}
export function assertFeatureHistoryPeriod(f:Feature,all:readonly Feature[],period:FeaturePeriod){
 if((period.valid_from!==null&&atlasYear(period.valid_from)===undefined)||(period.valid_to!==null&&atlasYear(period.valid_to)===undefined)||(period.valid_from!==null&&period.valid_to!==null&&period.valid_to<period.valid_from))throw Error("Enter valid local years.");
 if(featureHistoryVersions(f,all).some(v=>v.id!==f.id&&periodsOverlap(v,period)))throw Error("These dates overlap another historical version.");
}
export function freezeHistoricalBoundary(f:Feature,all:readonly Feature[]):Pick<Feature,"geometry"|"style">{
 const geometry=withRegionBoundaries(all.filter(x=>x.project_id===f.project_id&&x.map_id===f.map_id)).find(x=>x.id===f.id)?.geometry??f.geometry;
 const {region_feature_id:_live,...style}=f.style;
 return {geometry:geometry.map(([x,y])=>[x,y]),style};
}
/** Clone, never shorten the old version automatically. A live shared
 * boundary must be explicitly frozen first, so earlier versions cannot
 * change when a linked region is reshaped later. */
export function newHistoricalFeature(f:Feature,all:readonly Feature[],period:FeaturePeriod,id:string,now:string):Feature{
 if(!["area","marker","line","label"].includes(f.kind))throw Error("This feature cannot be versioned.");
 if(period.valid_from===null||atlasYear(period.valid_from)===undefined||period.valid_to!==null&&(atlasYear(period.valid_to)===undefined||period.valid_to<period.valid_from))throw Error("Enter a starting local year and an optional later end.");
 if(!all.some(x=>x.id===f.id&&x.map_id===f.map_id&&x.project_id===f.project_id))throw Error("Refresh the map features before creating a historical version.");
 if(f.style.region_feature_id)throw Error("Freeze the existing shared boundary before creating historical versions.");
 const versions=featureHistoryVersions(f,all);
 if(versions.some(v=>periodsOverlap(v,period)))throw Error("This period overlaps an existing version. Save non-overlapping dates on the existing version first.");
 const {geometry,style}=freezeHistoricalBoundary(f,all);
 return {...f,id,geometry,style:{...style,history_group:featureHistoryGroup(f)},...period,sort:Math.max(-1,...all.map(x=>x.sort))+1,created_at:now,updated_at:now};
}
