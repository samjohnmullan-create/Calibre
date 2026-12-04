import {attributeKey,DEFAULT_ATTRIBUTES,readIngredientProfile,readHarvestParts,type IngredientProfile} from "./ingredient-profile";
import {ingredientCandidates,preparationsUsing,readPreparation,preparationSelections} from "./natural-forge";
type Entry={id:string;project_id:string;name:string;type:string;is_secret:boolean;properties:unknown};
export function materialProfiles(properties:unknown){return [readIngredientProfile(properties),...readHarvestParts(properties).map(p=>p.profile)].filter((p):p is IngredientProfile=>!!p);}
export function ingredientCatalogue(entries:readonly Entry[],projectId:string){
 const rows=new Map<string,{label:string;default:boolean;sources:Set<string>;scored:number;modified:number;reaction:number}>();
 const get=(label:string)=>{const k=attributeKey(label),row=rows.get(k)??{label,default:false,sources:new Set<string>(),scored:0,modified:0,reaction:0};rows.set(k,row);return row;};
 for(const label of DEFAULT_ATTRIBUTES)get(label).default=true;
 for(const e of ingredientCandidates(entries,projectId,""))for(const p of materialProfiles(e.properties)){
  for(const a of p.attributes){const r=get(a.label);r.sources.add(e.id);r.scored++;}
  for(const m of p.modifiers){const r=get(m.label);r.sources.add(e.id);r.modified++;}
  for(const a of p.reactions??[]){for(const label of new Set([a.attribute,...(a.kind==="convert"&&a.target?[a.target]:[])])){const r=get(label);r.sources.add(e.id);r.reaction++;}}
 }
 return [...rows.values()].map(({sources,...r})=>({...r,entries:sources.size})).sort((a,b)=>a.label.localeCompare(b.label));
}
export function hasScoredAttribute(properties:unknown,label:string){const key=attributeKey(label);return materialProfiles(properties).some(p=>p.attributes.some(a=>attributeKey(a.label)===key));}
export function matchesMaterialRarity(properties:unknown,rarity:string){return materialProfiles(properties).some(p=>(p.material?.rarity??"unspecified")===rarity);}
export function materialSummary(p:IngredientProfile|null|undefined){const m=p?.material;if(!m)return [];return [...(m.rarity!=="unspecified"?[m.rarity]:[]),...(m.quality!=="unspecified"?[m.quality+" quality"]:[]),...(m.value!==null?[m.value+" "+m.currency]:[])];}

/** Suggestions only. Creating a component always requires an author decision. */
export function harvestPartPresets(type:string):readonly string[]{
 if(type==="fauna")return ["Feathers","Scales","Fur","Shell","Bone","Horn","Shed skin","Silk"];
 if(type==="artefact")return ["Core","Crystal","Metal","Inlay","Binding","Residue"];
 return ["Root","Leaves","Flower","Seeds","Bark","Sap","Fruit","Spores"];
}
/** Use canonical component IDs, including renamed and unavailable components. */
export function ingredientPreparationUses<T extends Entry>(entries:readonly T[],projectId:string,entryId:string,properties:unknown){
 const parts=readHarvestParts(properties);
 return preparationsUsing(entries,projectId,entryId).flatMap(entry=>{
  const prep=readPreparation(entry.properties);
  if(!prep)return [];
  const components=preparationSelections(prep).filter(s=>s.entryId===entryId).map(s=>({
   partId:s.partId,name:s.partId===null?"Whole ingredient":parts.find(p=>p.id===s.partId)?.name??"Unavailable component",
   available:s.partId===null||parts.some(p=>p.id===s.partId)
  }));
  return components.length?[{entry,components}]:[];
 });
}
