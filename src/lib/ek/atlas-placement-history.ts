import type {Pt} from "./geometry";
import {periodsOverlap} from "./atlas-feature-history";
import {validMapTransform} from "./atlas-integrity";
import {applyAffine,coverageFromAffine} from "./geometry";
import type {Feature} from "./api";
const uniqueTypes=new Set(["character","ruler","settlement","landmark","artefact"]);
export const singleLocationType=(type:string)=>uniqueTypes.has(type);
type Placement=Pick<Feature,"id"|"project_id"|"map_id"|"lore_entry_id"|"kind"|"valid_from"|"valid_to">&{geometry:unknown;is_secret?:boolean};
type MapFrame={id:string;project_id:string;realm_id:string|null;parent_map_id:string|null;transform:unknown;calibration_status:string;width?:number|null;height?:number|null};
const point=(f:Placement):Pt|null=>{if(!Array.isArray(f.geometry)||f.geometry.length!==1)return null;const p=f.geometry[0];return Array.isArray(p)&&p.length===2&&p.every(v=>typeof v==="number"&&Number.isFinite(v)&&v>=0&&v<=1)?p as Pt:null;};
export const recordedPlacementPeriod=(year:number|null)=>({valid_from:year,valid_to:year});
export function placementOverlapIssue(type:string,candidate:Placement,existing:readonly Placement[]){
 if(!singleLocationType(type)||candidate.kind!=="marker"||!candidate.lore_entry_id)return null;
 return existing.some(f=>f.id!==candidate.id&&f.project_id===candidate.project_id&&f.map_id===candidate.map_id&&f.lore_entry_id===candidate.lore_entry_id&&f.kind==="marker"&&periodsOverlap(f,candidate))?"This lore already has a marker in an overlapping period on this map. Move its existing pin or give its historical versions non-overlapping dates.":null;
}
export function locationConflicts(features:readonly Placement[],maps:readonly MapFrame[],entryTypes:ReadonlyMap<string,string>){
 const byMap=new Map(maps.map(m=>[m.id,m])),groups=new Map<string,Placement[]>(),out:{a:Placement;b:Placement;reason:string}[]=[];
 for(const f of features){if(f.kind!=="marker"||!f.lore_entry_id||f.is_secret||!singleLocationType(entryTypes.get(f.lore_entry_id)??"")||!point(f))continue;const key=f.project_id+":"+f.lore_entry_id,list=groups.get(key)??[];list.push(f);groups.set(key,list);}
 function project(f:Placement){
  let m=byMap.get(f.map_id),p=point(f);const seen=new Set<string>();if(!m||!p)return null;
  while(m.parent_map_id){if(seen.has(m.id)||seen.size>20||m.calibration_status!=="calibrated")return null;seen.add(m.id);const tf=validMapTransform(m.transform),parent=byMap.get(m.parent_map_id);if(!tf||!parent||parent.project_id!==f.project_id||parent.realm_id!==m.realm_id||!coverageFromAffine(tf).every(p=>p.every(v=>v>=0&&v<=1)))return null;p=applyAffine(tf,p);m=parent;}
  return {root:m,p};
 }
 for(const group of groups.values())for(let i=0;i<group.length;i++)for(let j=i+1;j<group.length;j++){
  if(out.length>=300)return out;
  const a=group[i]!,b=group[j]!;if(!periodsOverlap(a,b))continue;
  const am=byMap.get(a.map_id),bm=byMap.get(b.map_id);if(!am||!bm||am.project_id!==a.project_id||bm.project_id!==b.project_id||am.realm_id!==bm.realm_id)continue;
  let pa=point(a)!,pb=point(b)!,root=am;
  if(am.id!==bm.id){const aa=project(a),bb=project(b);if(!aa||!bb||aa.root.id!==bb.root.id)continue;pa=aa.p;pb=bb.p;root=aa.root;}
  const tol=Math.min(.002,2/Math.max(root.width??1024,root.height??1024));
  if(Math.hypot(pa[0]-pb[0],pa[1]-pb[1])>tol)out.push({a,b,reason:"Different recorded positions overlap in the same map calendar. Review movement, historical dates or child calibration."});
 }
 return out;
}
