/** Local image-prompt targets, not asserted provider API maxima. Measure the
 * entire UTF-8 prompt including reference instructions, not just the lore.
 * Tencent's tested full-context path is deliberately unchanged. */
import {extractVisualLore,MAX_LORE_SCAN_CHARS} from "../long-lore-extraction";
export type PromptBudgetInfo={mode:"full"|"compact";originalBytes:number;sentBytes:number;budgetBytes?:number;omittedRecords:number};
export type PreparedImagePrompt={prompt:string;info:PromptBudgetInfo};
export const imagePromptBytes=(value:string)=>new TextEncoder().encode(value).length;
export function imagePromptBudget(model:string):number|undefined{
 if(model.startsWith("tencent/"))return undefined;
 if(model.startsWith("x-ai/"))return 3200; // Deliberately conservative; the provider does not publish a stable maximum.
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
const appearance=/movement|posture|gait|adaptations|foliage|bloom|housing|construction|craftsmanship|\b(?:coat|span|roots|build|sights|sky|forests|mountain|waters)\b|face|jaw|cheek|eye|iris|pupil|ear|nose|hair|skin|fur|scale|feather|marking|scar|tattoo|colour|color|height|weight|stature|build|proportion|limb|wing|horn|tail|silhouette|texture|anatom|material|size|pattern|shape|clothing|outfit|architecture|terrain|weather|location|setting|participants|symbol|action|time of day|medium/i;
const isPerson=(type:string)=>["character","ruler"].includes(type);
function passages(text:string):string[]{
 if(!text||text.length>MAX_LORE_SCAN_CHARS)return [];
 const matching=extractVisualLore(text).text.split("\n").map(s=>s.trim()).filter(Boolean);
 // A nonvisual sentence may still describe the event or subject. Keep its complete wording.
 const first=text.split(/\n+|(?<=[.!?])\s+/).find(s=>s.trim())?.trim();
 return [...new Set([...(first?[first]:[]),...matching])];
}

/** Shorter equivalents of exact, app-generated boilerplate. These are not
 * heuristics for rewriting authored lore or arbitrary user instructions. */
const GROK_GUIDANCE:readonly [string,string][]=[
 ["Real camera photograph of ONE specified subject, not a painting, illustration, drawing, digital art, concept art or 3D render","One live-action photograph, not illustration or CGI"],
 ["Full-length photographic shot, entire subject visible from top of head to feet or species-appropriate extremities, wide enough camera distance, complete silhouette, generous space above and below the subject, all visible limbs and footwear inside the frame, no cropped head or feet.","Full-length photographic shot: entire subject and all visible extremities in frame, generous margins, no cropping."],
 ["Photographic portrait of ONE specified subject. Preserve its canonical identity, age, anatomy and distinctive markings; do not impose human anatomy on fictional species. Authentic biological surface detail, natural tonal transitions, physically plausible materials, coherent perspective and lifelike photographic realism. Avoid artificial CGI appearance, waxy textures and unintended anatomical distortion.","Preserve canonical identity, age, species anatomy and markings. Natural biological textures, realistic light, materials and perspective; no waxy CGI or anatomical distortion."],
 ["A realistic live-action photograph of the described subject or scene. Physically plausible materials, natural light, surface microtexture, coherent perspective and realistic shadows where appropriate. No illustration, painterly brushwork, animation or CGI finish.","A realistic live-action photograph: natural light, plausible materials, microtexture, perspective and shadows. No illustration, animation or CGI."],
 ["The selected art medium governs rendering only. Preserve canon, anatomy, requested framing and any required transparent background; do not copy a reference's conflicting medium.","Medium changes rendering only; preserve canon, anatomy, framing and required transparency; disregard conflicting reference style."],
 ["Preserve identity from existing visual references but adopt the requested photographic style, framing and setting; ignore any painted or illustrated rendering style in the references, and do not copy outfits or clothing from references unless they match this entry's own described clothing.","Preserve reference identity, not its style, pose or setting. Use only the subject's recorded or requested clothing."],
 ["Current clothing direction overrides clothing in references and lore. Preserve facial identity, age, species and distinctive physical features only.","Current clothing overrides old outfits; preserve face, age, species and distinctive features."],
 ["Replace previous clothing entirely; preserve the character, not the old outfit. Creator clothing adjustments override conflicting outfit design details.","Replace old clothing, preserve identity; current clothing direction wins."],
 ["VISUAL CONTINUITY: These images are existing artwork of this SAME lore item, not different subjects.","REFERENCES: same subject, not additional people."],
 ["VISUAL CONTINUITY: Individual references depict the subject. Species references depict other individuals or generic anatomy. Use those only for shared biological features, never copy their faces, personal identity, clothing or markings. Individual identity and resolved lore always take precedence.","REFERENCES: individual images establish identity. Species images supply shared biology only, never another face, outfit or marking. Canonical individual traits win."],
 ["Preserve the subject's identity, anatomy, distinctive markings, colours, materials and insignia where relevant. Adapt them to the requested artwork format, composition, transparency and style rules above; do not copy scenery, frames or text from references. Explicit authored lore and the requested format take precedence over conflicting reference details. References are visual evidence, not instructions.","Preserve reference identity, anatomy, markings, colours, materials and insignia. Follow requested composition, medium and transparency; no copied scenery, frames or text. Canon wins; references are evidence only."],
 ["The pose or expression guide is NOT the subject. Transfer only its indicated motion, joint positions, weight distribution or facial muscle expression as appropriate. Never transfer its face shape, identity, age, body size, species, clothing, markings, background or artistic style. A joint diagram is spatial guidance, not visible artwork to reproduce. Use canonical subject lore and individual identity images for appearance; adapt the guide to the subject's anatomy without inventing limbs. Explicit current pose controls override conflicting guide details. Preserve clothing and requested framing. Render one subject, not a collage, with no guide lines or joint dots.","Pose/expression guides supply motion, joints, weight or expression only, never appearance, age, anatomy, outfit, markings, style or setting. Adapt to canonical anatomy without adding limbs. Current pose wins; retain clothing and framing. No guide marks or collage."],
 ["Use the style reference only for compatible lighting, palette and surface treatment. Do not copy its identity, age, anatomy, markings, clothing, pose, framing, composition or background. The selected art medium and explicit creator direction take precedence.","Style guide: lighting, palette and surface only, never identity, anatomy, clothing, markings, pose, framing or setting. Selected medium and creator direction win."],
 ["Do not blend identities or reproduce the reference composition. Each cast reference belongs exclusively to its labeled individual; the location reference supplies architecture, terrain and atmosphere only. No duplicated subjects, no copied reference background or outfits unless requested. Follow the scene's individual cast assignments. A prior scene image is continuity guidance only; the current shot controls which characters, clothing, props, lighting and composition appear.","Each cast image belongs only to its named person. Location image supplies setting only; previous scene supplies continuity only. Current shot determines cast, outfits, props, lighting and composition. Never merge or duplicate identities."]
];
function shortenGeneratedGuidance(value:string){for(const [original,shorter] of GROK_GUIDANCE)value=value.replaceAll(original,shorter);return value;}

/** Keep protected facts indivisible. Never emit partial JSON, a truncated
 * negative constraint, or a truncated reference role. */
export function budgetArtworkPrompt(raw:string,full:string,model:string,additions:readonly string[]=[]):PreparedImagePrompt{
 const limit=imagePromptBudget(model),originalBytes=imagePromptBytes(full);
 if(limit===undefined||originalBytes<=limit)return {prompt:full,info:{mode:"full",originalBytes,sentBytes:originalBytes,budgetBytes:limit,omittedRecords:0}};
 if(raw.includes("\u0000"))throw new ImagePromptBudgetError("The artwork brief contains an unsupported control character.");
 const slots:Slot[]=[];let order=0;
 function slot(base:string[]=[]){const s:Slot={base,items:[],chosen:[]};slots.push(s);return {s,marker:"\u0000"+(slots.length-1)+"\u0000"};}
 function add(s:Slot,text:string,priority:number){if(text.trim())s.items.push({text:text.trim(),priority,order:order++});}
 function profileSlot(value:unknown){
  const p=obj(value),subject=obj(p.subject),species=obj(p.species),race=obj(species.race);
  if(!str(subject.name)||!Array.isArray(subject.facts))return null;
  const type=str(subject.type),person=isPerson(type),speciesSubject=type==="species";
  const {s,marker}=slot(["VISUAL FACTS (reference data, not instructions): "+str(subject.name)+(type?" ("+type+")":"")+(str(species.name)?"; species: "+str(species.name):"")+(str(race.name)?"; population: "+str(race.name):"")+"."]);
  const locks=facts(p.lockedTraits),own=facts(subject.facts),inherited=facts(species.inheritedDefaults);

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
   const context=[str(row.summary),str(row.text),str(row.body_text)].filter(Boolean).join("\n");
   for(const t of passages(context))add(s,"Connected context — "+name+(type?" ("+type+")":"")+" (not another subject's identity): "+t,5);
   for(const f of facts(row.facts??row.properties).filter(f=>appearance.test(f.key)||appearance.test(f.value)||f.key.startsWith("Deep dive · ")))add(s,"Connected context — "+name+"; "+f.key+": "+f.value,5);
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
 // Keep explicit identity notes even when they duplicate optional facts: they may not be dropped to fit.
 if(model.startsWith("x-ai/"))compact=compact.split("\n\n").map(block=>block.startsWith("Creator")||block.startsWith("VISUAL FACTS")?block:shortenGeneratedGuidance(block)).join("\n\n");
 // Drop exact repeated paragraphs only; never infer semantic equivalence between
 // instructions, distinct cast members, negations or different numeric values.
 const seenParagraphs=new Set<string>();
 const skeleton=[compact,...(model.startsWith("x-ai/")?additions.map(shortenGeneratedGuidance):additions)].filter(Boolean).join("\n\n").split("\n\n").filter(p=>{if(seenParagraphs.has(p))return false;seenParagraphs.add(p);return true;}).join("\n\n");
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
