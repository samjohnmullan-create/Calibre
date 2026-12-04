import {typeDef} from "./lore-types";
import {wardrobeAssetKind} from "./wardrobe";
import {readPreparation} from "./natural-forge";
import {readCulturalMusic} from "./cultural-music";
type Entry={type:string;properties:unknown};
export const CATALOGUE_GROUPS=[
 {id:"people",label:"People",categories:["People"]},
 {id:"geography",label:"Geography",categories:["Places"]},
 {id:"society",label:"Society & culture",categories:["Civilisations","Organisations","Religion"]},
 {id:"nature",label:"Natural world",categories:["Ecology"]},
 {id:"magic",label:"Magic & knowledge",categories:["Magic"]},
 {id:"objects",label:"Objects & materials",categories:["Objects"]},
 {id:"history",label:"History",categories:["History"]},
 {id:"stories",label:"Stories & ideas",categories:["Stories"]},
 {id:"reference",label:"Reference & other",categories:["Other"]},
 {id:"assets",label:"Creative assets",categories:[]},
] as const;
const special=[{id:"preparation",label:"Preparations",group:"objects"},{id:"garment",label:"Garments",group:"assets"},{id:"outfit",label:"Outfit designs",group:"assets"},{id:"ensemble",label:"Musical ensembles",group:"society"},{id:"tradition",label:"Musical traditions",group:"society"}] as const;
const groupFor=(type:string)=>type==="idea"?"stories":CATALOGUE_GROUPS.find(g=>(g.categories as readonly string[]).includes(typeDef(type).category))?.id??"reference";
export function classifyLore(e:Entry){const wardrobe=e.type==="artefact"?wardrobeAssetKind(e.properties):null,music=e.type==="lore"?readCulturalMusic(e.properties):null;
 const subtype=wardrobe??(e.type==="artefact"&&readPreparation(e.properties)?"preparation":music?.kind??e.type);
 const extra=special.find(s=>s.id===subtype);
 return {group:extra?.group??groupFor(e.type),subtype,label:extra?.label??typeDef(e.type).label};
}
export type LoreCollection="world"|"all"|`group:${string}`|`type:${string}`;
export function validCollection(raw:unknown):LoreCollection|undefined{
 if(raw==="world"||raw==="all")return raw;
 if(typeof raw!=="string"||raw.length>100)return undefined;
 if(raw.startsWith("group:")&&CATALOGUE_GROUPS.some(g=>"group:"+g.id===raw))return raw as LoreCollection;
 if(raw.startsWith("type:")&&/^[\p{L}\p{N}_-]+$/u.test(raw.slice(5)))return raw as LoreCollection;
}
export function matchesCollection(entry:Entry,collection:LoreCollection){const c=classifyLore(entry);return collection==="all"||(collection==="world"?c.group!=="assets":collection==="group:"+c.group||collection==="type:"+c.subtype);}
export function catalogueTree(entries:readonly Entry[]){
 const counts=new Map<string,number>(),types=new Map<string,{id:string;label:string;group:string;count:number}>();
 for(const e of entries){const c=classifyLore(e);counts.set(c.group,(counts.get(c.group)??0)+1);const key=c.group+":"+c.subtype,old=types.get(key);types.set(key,{id:c.subtype,label:c.label,group:c.group,count:(old?.count??0)+1});}
 return CATALOGUE_GROUPS.map(g=>({id:g.id,label:g.label,count:counts.get(g.id)??0,children:[...types.values()].filter(t=>t.group===g.id).sort((a,b)=>a.label.localeCompare(b.label))})).filter(g=>g.count>0);
}
