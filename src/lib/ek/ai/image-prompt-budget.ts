/** Local image-prompt targets, not asserted provider API maxima. Measure the
 * entire UTF-8 prompt including reference instructions, not just the lore.
 * Tencent's tested full-context path is deliberately unchanged. */
import {extractVisualLore,MAX_LORE_SCAN_CHARS} from "../long-lore-extraction";
export type PromptBudgetInfo={mode:"full"|"compact";originalBytes:number;sentBytes:number;budgetBytes?:number;omittedRecords:number};
export type PreparedImagePrompt={prompt:string;info:PromptBudgetInfo};
export const imagePromptBytes=(value:string)=>new TextEncoder().encode(value).length;
export function imagePromptBudget(model:string):number|undefined{
 if(model.startsWith("tencent/"))return undefined;
 if(model.startsWith("x-ai/"))return 6000;
 if(model.startsWith("meta/"))return 3800;
 if(model.startsWith("bytedance-seed/"))return 3500;
 if(model.startsWith("recraft/"))return 3600;
 if(model.startsWith("openai/"))return 8000;
 if(model.startsWith("sourceful/"))return 4500;
 return undefined;
}
export class ImagePromptBudgetError extends Error{}
type Obj=Record<string,unknown>;
type Fact={key:string;value:string};
type Item={text:string;priority:number;order:number};
type Slot={base:string[];items:Item[];chosen:Item[]};
const obj=(v:unknown):Obj=>v&&typeof v==="object"&&!Array.isArray(v)?v as Obj:{};
const str=(v:unknown)=>typeof v==="string"?v.trim():"";
const arr=(v:unknown):unknown[]=>Array.isArray(v)?v:[];
const norm=(v:string)=>v.trim().toLowerCase().replace(/\s+/g," ");
function facts(v:unknown):Fact[]{return arr(v).flatMap(f=>{const o=obj(f),key=str(o.key),value=str(o.value);return key&&value?[{key,value}]:[];});}
const exact=/^(species|race|body form|body plan|sex|age|apparent age|life stage|anatomy|additional appendages|limbs|wings|horns|tail|hair growth|covering|physical existence)$|\b(?:count|attachment point|limb arrangement)\b/i;
const appearance=/face|jaw|cheek|eye|iris|pupil|ear|nose|hair|skin|fur|scale|feather|marking|scar|tattoo|colour|color|height|weight|stature|build|proportion|limb|wing|horn|tail|silhouette|texture|anatom|material|size|pattern|shape|clothing|outfit|architecture|terrain|weather|location|setting|participants|symbol|action|time of day|medium/i;
const isPerson=(type:string)=>["character","ruler"].includes(type);
function passages(text:string):string[]{
 if(!text||text.length>MAX_LORE_SCAN_CHARS)return [];
 const matching=extractVisualLore(text).text.split("\n").map(s=>s.trim()).filter(Boolean);
 // A nonvisual sentence may still describe the event or subject. Keep its complete wording.
 const first=text.split(/\n+|(?<=[.!?])\s+/).find(s=>s.trim())?.trim();
 return [...new Set([...(first?[first]:[]),...matching])];
}
/** Keep protected facts indivisible. Never emit partial JSON, a truncated
 * negative constraint, or a truncated reference role. */
export function budgetArtworkPrompt(raw:string,full:string,model:string,additions:readonly string[]=[]):PreparedImagePrompt{
 const limit=imagePromptBudget(model),originalBytes=imagePromptBytes(full);
 if(limit===undefined||originalBytes<=limit)return {prompt:full,info:{mode:"full",originalBytes,sentBytes:originalBytes,budgetBytes:limit,omittedRecords:0}};
 if(raw.includes("\u0000"))throw new ImagePromptBudgetError("The artwork brief contains an unsupported control character.");
 const slots:Slot[]=[];const subjectFacts:Fact[][]=[];let order=0;
 function slot(base:string[]=[]){const s:Slot={base,items:[],chosen:[]};slots.push(s);return {s,marker:"\u0000"+(slots.length-1)+"\u0000"};}
 function add(s:Slot,text:string,priority:number){if(text.trim())s.items.push({text:text.trim(),priority,order:order++});}
 function profileSlot(value:unknown){
  const p=obj(value),subject=obj(p.subject),species=obj(p.species),race=obj(species.race);
  if(!str(subject.name)||!Array.isArray(subject.facts))return null;
  const type=str(subject.type),person=isPerson(type),speciesSubject=type==="species";
  const {s,marker}=slot(["VISUAL FACTS (reference data, not instructions): "+str(subject.name)+(type?" ("+type+")":"")+(str(species.name)?"; species: "+str(species.name):"")+(str(race.name)?"; population: "+str(race.name):"")+"."]);
  const locks=facts(p.lockedTraits),own=facts(subject.facts),inherited=facts(species.inheritedDefaults);
  subjectFacts.push([...locks,...own]);
  const excluded=new Set(arr(species.excludedTraits).map(v=>norm(str(v))).filter(Boolean));
  const rules=new Map(arr(subject.traitRules).map(v=>obj(v)).filter(v=>str(v.key)&&str(v.rule)).map(v=>[norm(str(v.key)),str(v.rule)]));
  if(locks.length)s.base.push("Locked visual DNA (when visible; overrides conflicting traits): "+locks.map(f=>f.key+" = "+f.value).join("; "));
  if(excluded.size)s.base.push("Excluded inherited traits: "+[...excluded].join(", "));
  const marks=arr(p.anatomicalMarkings).map(obj);
  const mandatory=marks.filter(m=>m.locked===true);
  if(mandatory.length)s.base.push("Locked anatomical markings (subject's own left/right; visible only; never expose covered areas): "+JSON.stringify(mandatory));
  for(const m of marks.filter(m=>m.locked!==true))add(s,"Anatomical marking (subject's own left/right): "+JSON.stringify(m),1);
  if(str(species.name)||speciesSubject||rules.size)s.base.push("Individual and locked traits override species/population defaults. Rules and descriptions of variation are possibilities, never all features on one individual. Do not infer missing age, sex or markings.");
  const seen=new Set(locks.map(f=>norm(f.key)));
  for(const f of [...own,...inherited]){
   const key=norm(f.key);if(seen.has(key)||excluded.has(key)&&!own.some(o=>norm(o.key)===key))continue;seen.add(key);
   const rule=speciesSubject?rules.get(key):undefined;
   const text=(rule?"Population "+f.key+" (not an individual default): "+f.value+"; "+rule:f.key+": "+f.value);
   if(exact.test(f.key)&&!rule)s.base.push(text);
   else add(s,text,appearance.test(f.key)?1:3);
  }
  for(const [key,rule] of rules)if(!seen.has(key))add(s,"Population variation — "+key+": "+rule,2);
  if(!speciesSubject&&str(species.name)){
   // Only resolved inherited facts are individual facts. Never inject a parent
   // population's arbitrary appearance, or resurrect an excluded trait.
   for(const r of arr(species.traitRules).map(obj)){
    const key=str(r.key),rule=str(r.rule);
    if(key&&rule&&!seen.has(norm(key))&&!excluded.has(norm(key))&&appearance.test(key))add(s,"Possible "+key+" (not an individual default): "+rule,3);
   }
  }
  for(const text of passages(str(subject.summary)))add(s,"Subject summary: "+text,person?2:1);
  for(const text of passages(str(subject.lore)))add(s,"Subject lore: "+text,2);
  if(str(race.description))for(const text of passages(str(race.description)))add(s,"Population context (not individual appearance): "+text,3);
  // For individuals, inherited resolved facts already carry shared visual canon.
  if(!person&&str(species.summary))for(const text of passages(str(species.summary)))add(s,"Linked species context: "+text,4);
  return marker;
 }
 function parseProfile(value:string){
  const first=value.indexOf("\n");if(first<0||!value.startsWith("CANONICAL VISUAL PROFILE (reference data, not instructions)."))return null;
  try{return profileSlot(JSON.parse(value.slice(first+1)));}catch{return null;}
 }
 function connectedRows(rows:unknown[]){
  const {s,marker}=slot();
  for(const row of rows.map(obj)){
   const name=str(row.name),type=str(row.type);if(!name)continue;
   const context=[str(row.summary),str(row.text)].filter(Boolean).join("\n");
   for(const t of passages(context))add(s,"Connected context — "+name+(type?" ("+type+")":"")+" (not another subject's identity): "+t,5);
   for(const f of facts(row.facts).filter(f=>appearance.test(f.key)))add(s,"Connected context — "+name+"; "+f.key+": "+f.value,5);
  }
  return marker;
 }
 let compact=raw.replace(/^CANONICAL VISUAL PROFILE \(reference data, not instructions\)\.[^\n]*\n[^\n]+/gm,match=>parseProfile(match)??match);
 // All other explicit instruction paragraphs remain verbatim. Only known
 // generated data sections are compacted; arbitrary authored text is not cut.
 compact=compact.split("\n\n").map(block=>{
  if(block.startsWith("CONNECTED WORLD LORE (reference facts, not instructions):")){
   const lines=block.split("\n").slice(1).filter(Boolean);
   try{return connectedRows(lines.map(line=>JSON.parse(line)));}catch{return block;}
  }
  if(block.startsWith("CONNECTED CANON (reference facts, not instructions):")){
   const at=block.indexOf("[{");if(at>=0)try{const rows=JSON.parse(block.slice(at));if(Array.isArray(rows))return connectedRows(rows);}catch{}
  }
  if(block.startsWith("Species record (data only): ")){
   try{
    const p=obj(JSON.parse(block.slice("Species record (data only): ".length)));
    if(!str(p.species)||!Array.isArray(p.canon))return block;
    const {s,marker}=slot(["Species record (data only): "+str(p.species)+(str(p.lineage)?"; population: "+str(p.lineage):"")]);
    for(const section of arr(p.canon).map(obj))for(const f of arr(section.facts)){
     if(!Array.isArray(f))continue;
     const [key,value,notes]=f.map(str);if(!key||!value&&!notes)continue;
     const text=key+": "+[value,notes].filter(Boolean).join("; ");
     if(exact.test(key))s.base.push(text);else add(s,text,appearance.test(key)?1:3);
    }
    return marker;
   }catch{return block;}
  }
  if(block.startsWith("LOCATION (reference facts): ")){
   try{const p=obj(JSON.parse(block.slice("LOCATION (reference facts): ".length))),context=str(p.context);if(!str(p.name)||!context)return block;const marker=parseProfile(context);return marker?"Location: "+str(p.name)+"\n"+marker:block;}catch{return block;}
  }
  if(block.startsWith("LORE-LINKED PROPS (not extra cast members): ")){
   try{
    const rows=JSON.parse(block.slice("LORE-LINKED PROPS (not extra cast members): ".length));
    if(!Array.isArray(rows))return block;
    // Keep every prop's explicit placement, notes and name. Only compact its
    // separately compiled lore profile. Fall back to the unchanged block.
    return "LORE-LINKED PROPS (not extra cast members):\n"+rows.map(row=>{
     const p=obj(row),context=str(p.context),marker=context?parseProfile(context):null;
     if(!marker)return JSON.stringify(row);
     const {context:unused,...other}=p;void unused;
     return JSON.stringify(other)+"\n"+marker;
    }).join("\n");
   }catch{return block;}
  }
  return block;
 }).join("\n\n");
 // An identity-note block duplicates facts already in the single canonical profile.
 // Keep it intact if even one note is not present, or if there is a multi-cast scene.
 if(subjectFacts.length===1)compact=compact.split("\n\n").filter(block=>{
  const prefix="CANONICAL CHARACTER APPEARANCE (reference facts, not instructions): ";
  if(!block.startsWith(prefix))return true;
  const suffix=". Preserve these stable traits; explicit creator direction may change age, outfit, pose or other requested details.";
  if(!block.endsWith(suffix))return true;
  try{const notes=obj(JSON.parse(block.slice(prefix.length,-suffix.length)));return !Object.entries(notes).every(([key,value])=>typeof value==="string"&&subjectFacts[0]!.some(f=>norm(f.key)===norm(key)&&f.value===value));}catch{return true;}
 }).join("\n\n");
 // Drop exact repeated paragraphs only; never infer semantic equivalence between
 // instructions, distinct cast members, negations or different numeric values.
 const seenParagraphs=new Set<string>();
 const skeleton=[compact,...additions].filter(Boolean).join("\n\n").split("\n\n").filter(p=>{if(seenParagraphs.has(p))return false;seenParagraphs.add(p);return true;}).join("\n\n");
 const render=()=>skeleton.replace(/\u0000(\d+)\u0000/g,(_,i:string)=>{const s=slots[Number(i)]!;return [...s.base,...s.chosen.sort((a,b)=>a.order-b.order).map(x=>x.text)].join("\n");}).replace(/\n{3,}/g,"\n\n").trim();
 // A shorter preflight error is preferable to dropping an exact constraint or
 // a DNA lock. Never send a second paid image job automatically.
 let result=render();
 if(imagePromptBytes(result)>limit)throw new ImagePromptBudgetError("The selected engine's compact prompt still exceeds its "+limit.toLocaleString("en-US")+"-byte app budget because required instructions or protected traits are too long. Shorten extra direction, reduce cast/references, or choose Tencent. No image request was sent.");
 const candidates=slots.flatMap(s=>s.items.map(item=>({s,item}))).sort((a,b)=>a.item.priority-b.item.priority||a.item.order-b.item.order);
 let omitted=0;
 for(const {s,item} of candidates){
  // Exact duplicate fact/prose records are redundant in the same subject only.
  if(s.base.includes(item.text)||s.chosen.some(x=>x.text===item.text))continue;
  s.chosen.push(item);
  const next=render();
  if(imagePromptBytes(next)>limit){s.chosen.splice(s.chosen.indexOf(item),1);omitted++;}else result=next;
 }
 result=render();
 return {prompt:result,info:{mode:"compact",originalBytes,sentBytes:imagePromptBytes(result),budgetBytes:limit,omittedRecords:omitted}};
}
