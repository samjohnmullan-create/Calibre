import {coverageFromAffine,invertAffine,type Affine,type Pt} from "./geometry";
export function atlasYear(raw:unknown):number|undefined{if(typeof raw!=="number"&&typeof raw!=="string"||typeof raw==="string"&&!raw.trim())return undefined;const n=Number(raw);return Number.isSafeInteger(n)&&Math.abs(n)<=1000000000?n:undefined;}
type MapRecord={id:string;name:string;parent_map_id:string|null;realm_id:string|null;image_path:string|null;coverage:unknown;transform:unknown;calibration_status?:string|null;span_km?:number|null;width?:number|null;height?:number|null};
export type IntegrityIssue={mapId:string;code:string;message:string};
const point=(v:unknown):v is Pt=>Array.isArray(v)&&v.length===2&&v.every(n=>typeof n==="number"&&Number.isFinite(n));
export function validMapTransform(v:unknown):Affine|null{if(!Array.isArray(v)||v.length!==6||!v.every(n=>typeof n==="number"&&Number.isFinite(n)))return null;const m=v as Affine;return invertAffine(m)?m:null;}
export function mapIntegrity(maps:readonly MapRecord[]){
 const byId=new Map(maps.map(m=>[m.id,m])),issues:IntegrityIssue[]=[];
 for(const m of maps){const add=(code:string,message:string)=>issues.push({mapId:m.id,code,message});
 if(!m.image_path)add("artwork","Map has no artwork.");
 if(m.image_path&&(!(m.width&&m.width>0)||!(m.height&&m.height>0)))add("dimensions","Artwork dimensions are unavailable.");
 if(!m.parent_map_id){if(!(m.span_km&&m.span_km>0))add("scale","Root map has no recorded width; distance estimates are unavailable.");continue;}
 const parent=byId.get(m.parent_map_id);if(!parent){add("parent","Parent map is unavailable.");continue;}
 const seen=new Set([m.id]);let next:MapRecord|undefined=parent;while(next&&!seen.has(next.id)){seen.add(next.id);next=next.parent_map_id?byId.get(next.parent_map_id):undefined;}if(next)add("cycle","Circular parent hierarchy.");
 if(m.realm_id&&parent.realm_id&&m.realm_id!==parent.realm_id)add("realm","Child and parent reference different realms; review the relationship.");
 const tf=validMapTransform(m.transform);
 if(!tf){add("transform","No valid invertible child-to-parent calibration.");continue;}
 const corners=coverageFromAffine(tf);if(corners.some(p=>p.some(v=>v<-.01||v>1.01)))add("bounds","Calibrated child footprint extends outside parent artwork.");
 const cov=Array.isArray(m.coverage)&&m.coverage.length>=3&&m.coverage.every(point)?m.coverage as Pt[]:null;
 if(!cov)add("coverage","Saved parent coverage is unavailable.");
 else{const bounds=(pts:Pt[])=>[Math.min(...pts.map(p=>p[0])),Math.min(...pts.map(p=>p[1])),Math.max(...pts.map(p=>p[0])),Math.max(...pts.map(p=>p[1]))];const a=bounds(cov),b=bounds(corners);if(a.some((v,i)=>Math.abs(v-b[i]!)>.025))add("coverage-mismatch","Saved coverage and calibrated footprint differ; review the map placement.");}
 if(m.calibration_status!=="calibrated")add("approximate","Parent placement is approximate, not fully calibrated.");
 }
 return issues;
}
export function featureYearAllowed(feature:{valid_from?:number|null;valid_to?:number|null;is_secret?:boolean;lore_entry_id:string|null},entries:readonly {id:string;start_year?:number|null;end_year?:number|null;is_secret?:boolean}[],year:number|null,allowSecret:boolean){
 if(feature.is_secret&&!allowSecret)return false;
 const e=feature.lore_entry_id?entries.find(e=>e.id===feature.lore_entry_id):undefined;
 if(feature.lore_entry_id&&!e||e?.is_secret&&!allowSecret)return false;
 return year==null||((feature.valid_from==null||feature.valid_from<=year)&&(feature.valid_to==null||feature.valid_to>=year)&&(e?.start_year==null||e.start_year<=year)&&(e?.end_year==null||e.end_year>=year));
}
