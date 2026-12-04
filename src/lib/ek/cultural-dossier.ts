import {isCanonical} from "./canon-status";
import {contextEdgeActive} from "./world-context";
type Entry={id:string;project_id:string;name:string;type:string;is_secret:boolean;properties:unknown;mentions?:readonly string[]|null;start_year?:number|null};
type Edge={project_id:string;source_id:string;target_id:string;rel_type:string;valid_from?:number|null;valid_to?:number|null};
const groups=[{label:"Peoples & societies",types:["civilisation","species","character","ruler","faction"]},{label:"Homelands & settlements",types:["world","continent","kingdom","region","settlement","territory","landmark","road"]},{label:"Language & faith",types:["language","religion","deity","magic"]},{label:"Crafts, music & artefacts",types:["artefact","instrument"]},{label:"Natural world",types:["flora","fauna","biome"]},{label:"History & stories",types:["event","story","lore"]}] as const;
export function culturalDossier<T extends Entry>(subject:T,entries:readonly T[],edges:readonly Edge[],projectId:string,year?:number){
 if(subject.project_id!==projectId)return [];
 const linked=entries.filter(e=>e.id!==subject.id&&e.project_id===projectId&&!e.is_secret&&isCanonical(e.properties)&&(year===undefined||e.start_year==null||e.start_year<=year)).flatMap(e=>{
 const relations=edges.filter(r=>contextEdgeActive(r,projectId,year)&&((r.source_id===subject.id&&r.target_id===e.id)||(r.target_id===subject.id&&r.source_id===e.id)));
 const mentioned=!!subject.mentions?.includes(e.id)||!!e.mentions?.includes(subject.id);
 return relations.length||mentioned?[{entry:e,relations,mentioned}]:[];
 });
 return [...groups.map(g=>({label:g.label,items:linked.filter(r=>(g.types as readonly string[]).includes(r.entry.type))})),{label:"Other connections",items:linked.filter(r=>!groups.some(g=>(g.types as readonly string[]).includes(r.entry.type)))}].filter(g=>g.items.length);
}
