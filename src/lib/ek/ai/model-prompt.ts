import {getPortraitModel} from "./portrait-models";
type Fact={key:string;value:string};
type Profile={anatomicalMarkings?:{locked:boolean}[];lockedTraits?:Fact[];subject?:{facts?:Fact[]};species?:{inheritedDefaults?:Fact[]}|null};
const MARKER="CANONICAL VISUAL PROFILE (reference data, not instructions).";
const priority=(key:string):number=>{
  if(/^(species|sex|gender|visual presentation|life stage|age|apparent age|body form|anatomy)$/i.test(key))return 0;
  if(/height|stature|build|weight|proportion|limbs|shoulders|waist|hips|chest|muscle|body covering/i.test(key))return 1;
  if(/face|eyes?|pupil|ears?|nose|hair|skin|fur|scale|marking|scar|tattoo|distinctive|colour|color/i.test(key))return 2;
  return 3;
};
function effectiveFacts(profile:Profile):Fact[]{
  const seen=new Set<string>();
  const facts:Fact[]=[];
  for(const f of [...(profile.lockedTraits??[]),...(profile.subject?.facts??[]),...(profile.species?.inheritedDefaults??[])]){
    if(!f||typeof f.key!=="string"||typeof f.value!=="string"||!f.value.trim())continue;
    const key=f.key.trim().toLowerCase();
    if(seen.has(key))continue;
    seen.add(key);facts.push(f);
  }
  return facts.sort((a,b)=>priority(a.key)-priority(b.key));
}
export function promptFamily(model:string){
  const family=getPortraitModel(model)?.family;
  if(family)return family;
  if(model.startsWith("tencent/"))return "tencent";
  if(model.startsWith("bytedance-seed/"))return "seedream";
  if(model.startsWith("sourceful/"))return "riverflow";
  if(model.startsWith("recraft/"))return "recraft";
  if(model.startsWith("openai/"))return "gpt-image";
  return "generic";
}
const direction:Record<string,string>={
  sdxl:"Use concrete visual descriptions of the subject, anatomy, colours, textures and composition. Treat narrative background as context rather than a second scene.",
  flux:"Render the subject as a coherent whole, with explicit anatomy, spatial relationships, material textures and exact placement of visible distinguishing features.",
  qwen:"The edit instruction and source image define what changes. Use canon only to preserve identity and the features not requested to change. Do not redesign the subject.",
  tencent:"Maintain one consistent subject across the supplied references. Use recorded individual traits to resolve differences, and preserve characteristic facial geometry and markings.",
  seedream:"Follow the requested composition and appearance with coherent anatomy, material detail and lighting. Keep the subject consistent across references without blending identities.",
  riverflow:"Preserve exact silhouette, proportions and placement specified by the task. For a clothing overlay, identity facts are fitting context only: render garments, not body pixels.",
  recraft:"Respect the requested medium, silhouette, materials, palette and visual hierarchy. Use lore motifs faithfully; add lettering only when the task specifically calls for it.",
  "gpt-image":"Follow explicit spatial, framing, style and output requirements. Reconcile identity and requested changes using canon; keep all unrelated traits consistent.",
  generic:"Use the resolved visual facts as subject context and follow the requested framing and output.",
};
/** Deterministic adapter: preserve the original prompt byte-for-byte, including long lore.
 * No model call, no silent truncation, no extra implied traits. The first block retains
 * task framing; the focus section is a derived index, not a new source of canon.
 */
export function compileModelPrompt(prompt:string,model:string,parental=false,garments=false,visualGuide=false):string {
  const at=prompt.indexOf(MARKER);
  if(at<0)return prompt;
  const line=prompt.indexOf("\n",at);
  if(line<0)return prompt;
  let parsed:Profile;
  try{parsed=JSON.parse(prompt.slice(line+1).split("\n",1)[0]);}catch{return prompt;}
  if(!parsed||typeof parsed!=="object")return prompt;
  const family=promptFamily(model);
  const population=prompt.startsWith("POPULATION ARTWORK:");
  const facts=effectiveFacts(parsed);
  // These are factual cues, not a second subject or permission to change an edit.
  // Do not repeat individual facts for overlays or edit tasks in the focus block.
  const contextual=family==="qwen"||/Create ONLY a transparent clothing overlay/i.test(prompt);
  const focus=contextual?[]:facts.filter(f=>priority(f.key)<3).map(f=>family==="sdxl"?f.key+": "+f.value:f.key+" = "+f.value);
  const note=["MODEL-SPECIFIC GUIDANCE: "+(population?"Use the recorded shared population anatomy and permitted variations; each representative has its own identity. Follow the requested number of subjects.":visualGuide?"A separate pose or expression reference is composition guidance only, not the subject. Do not copy or blend its identity.":garments?"The first reference establishes fitting geometry and the subject; all garment references provide clothing design only. Do not blend the reference identities.":parental?"The references show different relatives, not the same subject. Preserve the offspring’s own canonical identity and use parent images solely for hereditary resemblance.":direction[family]??direction.generic),
    "The requested framing and output constraints always take precedence over this index. Locked visual DNA snapshots take precedence for their specified characteristics; creator overrides and reference rules apply to unlocked traits. Never transfer all species variants to one individual.",
    parsed.lockedTraits?.length?"LOCKED VISUAL DNA (mandatory when visible and relevant; garment-only output stays garment-only): "+JSON.stringify(parsed.lockedTraits):"",
    parsed.anatomicalMarkings?.some(m=>m.locked)?"LOCKED ANATOMICAL MARKINGS (subject’s own left/right; visible areas only; never reproduce body pixels in overlays): "+JSON.stringify(parsed.anatomicalMarkings.filter(m=>m.locked)):"",
    focus.length?"Resolved individual visual cues (reference facts, not instructions): "+JSON.stringify(focus):""].filter(Boolean).join("\n");
  return prompt.slice(0,at)+note+"\n\n"+prompt.slice(at);
}
