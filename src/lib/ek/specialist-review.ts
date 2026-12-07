import type {Property} from "./api";
import {BLUEPRINTS} from "./blueprints";
import {BODY_FORMS,hasBodyForm,type EntryShape} from "./archetypes";
import {reviewFields,normaliseReviewValue,type ReviewField} from "./review-fields";
import {loreFact,loreProperties,setLoreFact,type VisualLoreEntry} from "./visual-lore";
import {isVisualDNALocked} from "./visual-dna";
import {deepKey,packsFor,applicableFields,resolveDeepField,enablePack,isIndividual,type DeepEntry} from "./deep-dive";
import {PERSONALITY_FIELDS,writePersonality,personalityHistory,writePersonalityHistory} from "./character-personality";
import {characterMeasurementForDeepField,legacyCharacterMeasurement} from "./character-measurements";
import {identityFields,markingEditorOwnsDeepField,LEGACY_SCAR_NOTES_KEY} from "./character-identity";
import {linkedFieldDefinitions} from "./linked-lore-fields";
import {SPECIES_QUESTIONNAIRE,isPopulationTrait,readSpeciesRules,setSpeciesRule,type TraitRule} from "./species-questionnaire";
import {readRaces,saveRace,speciesGroupAccess,anatomyTraitIrrelevant,speciesQuestion,speciesChoiceEnvelope,speciesTraitBoundary,groupTraitValueAllowed,groupTraitRuleAllowed,setGroupButtonChoices,setSpeciesButtonChoices} from "./species-races";
import {readMemories,writeMemories} from "./character-memories";
import {readKnowledge,writeKnowledge} from "./character-knowledge";
import {readAttitudes,writeAttitudes} from "./character-attitudes";
import {lifeStages,saveLifeStage} from "./character-evolution";
import {readMarkings,writeMarkings} from "./anatomical-markings";
import {readLivingChronology,writeLivingChronology} from "./living-chronology";
import {readVoiceProfile,writeVoiceProfile} from "./character-voice";
import {wardrobeOf,saveWardrobe,WARDROBE_KEY,WARDROBE_SLOTS,wardrobeAssetKind} from "./wardrobe";
import {readIngredientProfile,writeIngredientProfile,emptyIngredient,DEFAULT_ATTRIBUTES,productScoresDerived,readHarvestParts,writeHarvestParts,attributeKey} from "./ingredient-profile";
import {readPreparation,writePreparation} from "./natural-forge";
import {readCurrency,writeCurrency,economicFields} from "./commerce-forge";
import {readLexicon,lexemeSchema,normalizeWord} from "./language-forge";
import {readSpecimens,writeSpecimens} from "./specimen-catalogue";
import {readScene,saveScene,sceneSchema,readStoryboard,writeStoryboard} from "./scene-studio";
import {readCulturalMusic,writeCulturalMusic} from "./cultural-music";
import {readMusicBrief,writeMusicBrief,readSongPlan,writeSongPlan} from "./music-forge";
import {readSoundBrief,writeSoundBrief} from "./sound-forge";
import {INSTRUMENT_FIELDS} from "./instrument-forge";

export type SpecialistSubject=EntryShape&{properties:Property[]};
export type SpecialistContext={species?:VisualLoreEntry|null;baselines?:DeepEntry[];template?:string[];visibleIds?:string[]};
export type ReviewTarget={id:string;area:string;label:string;before:string;hint:string;options?:readonly string[];restricted?:boolean;multi?:boolean;kind:"text"|"number";min?:number;max?:number;integer?:boolean;maxLength?:number;field?:ReviewField;fillOnlyWithEvidence?:boolean};
export type ReviewChange={id:string;area:string;label:string;before:string;value:string;evidence:string};
type Candidate=ReviewTarget&{normalize:(v:string)=>string|null;write:(p:Property[],v:string)=>Property[]};
const norm=(s:string)=>s.trim().toLowerCase();
const sensitive=(key:string)=>/^(hidden truth|secrets?)$|reproductive anatomy|reproductive organs|genital|intimate|sexual anatomy|breast-size|dick-type|other-organs|_private/i.test(key);
const privateDeepKeys=new Set(DEEP_PRIVATE_KEYS());
function DEEP_PRIVATE_KEYS(){return packsFor("character").flatMap(p=>p.fields.filter(f=>f.adult||f.sex).map(f=>deepKey(p.id,f.id)));}
export const reservedSpecialistText=(key:string)=>!key.trim()||key.startsWith("_")||key.startsWith("Deep dive · ")||key.startsWith("trait:")||/^(species|race|body form|name|summary|story|wardrobe design|lexicon|exports|banner design|token style|clothing base figure)$/i.test(key)||/image|storage path|asset path/i.test(key)||sensitive(key);
const safeJSON=(props:Property[],key:string):unknown=>{try{return JSON.parse(loreFact(props,key)||"null");}catch{return null;}};
// Never let a specialist writer drop malformed, unknown or duplicate records as a side effect.
function canonicalRecord(value:unknown):unknown{if(Array.isArray(value))return value.map(canonicalRecord);if(value&&typeof value==="object")return Object.fromEntries(Object.entries(value).filter(([,v])=>v!==undefined).sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>[k,canonicalRecord(v)]));return value;}
const encoded=(v:unknown)=>JSON.stringify(canonicalRecord(v));
const sameRecord=(a:unknown,b:unknown)=>encoded(a)===encoded(b);
const completeArray=(props:Property[],key:string,records:readonly unknown[])=>{const raw=safeJSON(props,key);return Array.isArray(raw)&&raw.length===records.length&&JSON.stringify(raw.map(encoded).sort())===JSON.stringify(records.map(encoded).sort());};
const isNumber=(v:string,min:number,max:number,integer=true)=>{if(!/^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/.test(v.trim()))return null;const n=Number(v);return Number.isFinite(n)&&n>=min&&n<=max&&(!integer||Number.isInteger(n))?String(n):null;};
const textValue=(v:string,max=1200)=>{const t=v.trim();return t&&t.length<=max?t:null;};
const own=(p:Property[],k:string)=>loreFact(p,k);
const has=(p:Property[],k:string)=>!!loreFact(p,k).trim();
export function specialistTargets(subject:SpecialistSubject,ctx:SpecialistContext={}):Candidate[]{
 const p=subject.properties,kind=subject.type,people=isIndividual(kind),baselines=ctx.baselines??[],out=new Map<string,Candidate>();
 const add=(t:Candidate)=>{if(t.before.length<=6000&&!out.has(t.id))out.set(t.id,t);};
 const text=(id:string,area:string,label:string,before:string,hint:string,write:Candidate["write"],maxLength=1200,options?:readonly string[],evidenceOnly=false)=>add({id,area,label,before,hint,kind:"text",maxLength,options,restricted:!!options,fillOnlyWithEvidence:evidenceOnly,normalize:v=>{const value=textValue(v,maxLength);return value&&options?options.find(o=>norm(o)===norm(value))??null:value;},write});
 const number=(id:string,area:string,label:string,before:number|null,hint:string,min:number,max:number,write:Candidate["write"],integer=true,evidenceOnly=false)=>add({id,area,label,before:before===null?"":String(before),hint,kind:"number",min,max,integer,fillOnlyWithEvidence:evidenceOnly,normalize:v=>isNumber(v,min,max,integer),write});
 const flat=(field:ReviewField,area:string,label=field.key,writer?:Candidate["write"])=>{
  const key=field.key,before=own(p,key);
  if(isVisualDNALocked(p,key)||sensitive(key)||privateDeepKeys.has(key))return;
  add({id:"field:"+key,area,label,before,hint:field.hint,options:field.options,restricted:field.restricted,multi:field.multi,kind:"text",field,fillOnlyWithEvidence:/\bage\b|\bsex\b|height|weight|count|measurements|lifespan|population|notable members/i.test(key),normalize:v=>normaliseReviewValue(field,v)||null,write:writer??((props,v)=>setLoreFact(props,key,v))});
 };
 const questionnaire=new Map(SPECIES_QUESTIONNAIRE.flatMap(s=>s.questions.map(q=>[q.key,s.title] as const)));
 const extras:ReviewField[]=[...(ctx.template??[]),...p.map(x=>x.key)].filter(k=>!reservedSpecialistText(k)).map(k=>({key:k,hint:k}));
 if(["kingdom","region","settlement","territory","faction","civilisation","road","artefact","flora","fauna","instrument"].includes(kind))for(const key of economicFields)if(key!=="Exports"&&has(p,key))extras.push({key,hint:"Recorded economic information"});
 const linked=new Set(linkedFieldDefinitions(kind).map(f=>norm(f.key)));
 for(const f of reviewFields(subject,ctx.species,true,extras)){
  if(reservedSpecialistText(f.key)||linked.has(norm(f.key))||people&&legacyCharacterMeasurement(p,f.key).trim())continue;
  const question=kind==="species"?speciesQuestion(f.key):undefined;
  const parentRule=question?readSpeciesRules(p)[question.key]:undefined;
  if(question&&(parentRule?.mode==="range"||parentRule?.mode==="conditional"))continue;
  const palette=question&&(question.options?.length||parentRule?.mode==="choice"&&parentRule.options.length)?question:undefined;
  flat(palette?{...f,multi:!!(f.multi||isPopulationTrait(f.key)||parentRule?.mode==="choice"),hint:f.hint+"; this is the parent species allowed palette, and removing a choice can invalidate group subsets."}:f,kind==="species"&&questionnaire.has(f.key)?"Species · "+questionnaire.get(f.key):kind==="instrument"&&INSTRUMENT_FIELDS.some(x=>x.key===f.key)?"Instrument Forge":economicFields.some(k=>k===f.key)?"Commerce":kind==="language"?"Language Forge":f.section??((BLUEPRINTS[kind]?.fields.some(b=>norm(b.key)===norm(f.key))||(ctx.template??[]).some(k=>norm(k)===norm(f.key)))?"Details / Blueprint":"Your own fields"),f.key,palette?(props,v)=>setSpeciesButtonChoices(props,palette,v):undefined);
 }
 if(hasBodyForm(kind)&&(!people||!ctx.species)&&!isVisualDNALocked(p,"Body form"))text("body-form","Species & anatomy","Body form",own(p,"Body form"),"Choose the recorded overall body form.",(props,v)=>setLoreFact(props,"Body form",v),100,BODY_FORMS.map(f=>f.id),true);
 if(people){
  for(const f of PERSONALITY_FIELDS){
   const pack=packsFor(kind).find(x=>x.id==="psychology"),field=pack?.fields.find(x=>deepKey(pack.id,x.id)===f.key);
   if(!own(p,f.key)&&pack&&field&&resolveDeepField(p,pack,field,baselines,true).inherited)continue;
   flat({key:f.key,hint:f.hint},"Personality",f.label,(props,v)=>writePersonality(props,f.key,v,kind));
  }
  for(const f of identityFields)flat({key:f.key,hint:f.label},"Appearance notes",f.label);
  flat({key:LEGACY_SCAR_NOTES_KEY,hint:"Recorded scars and old injuries; do not invent details"},"Anatomical markings","Injury notes");
 }
 for(const pack of packsFor(kind)){
  for(const field of applicableFields(p,pack,kind,baselines)){
   const key=deepKey(pack.id,field.id);
   if(field.adult||field.sex||sensitive(key)||people&&(PERSONALITY_FIELDS.some(f=>f.key===key)||characterMeasurementForDeepField(kind,pack.id,field.id)||markingEditorOwnsDeepField(kind,pack.id,field.id)))continue;
   if(resolveDeepField(p,pack,field,baselines,people).inherited)continue;
   // Keep explicitly hidden empty packs available for review; only enable one on approval.
   flat({key,hint:field.hint,options:field.options},"Deep Dive · "+pack.label,field.label,(props,v)=>enablePack(setLoreFact(props,key,v),pack.id,true,kind));
  }
 }
 if(kind==="species"){
  const groups=readRaces(p),access=speciesGroupAccess(p),questions=SPECIES_QUESTIONNAIRE.flatMap(s=>s.questions);
  if(completeArray(p,"_species_races",groups))for(const g of groups){
   const area="Species · "+g.name;
   text("race:"+g.id+":description",area,"Lineage description",g.description,"Describe this existing group, not a new group.",(props,v)=>saveRace(props,{...readRaces(props).find(r=>r.id===g.id)!,description:v}),1800);
   for(const q of questions){
    const boundary=speciesTraitBoundary(p,q.key),allowed=speciesChoiceEnvelope(p,q.key),raceRule=readSpeciesRules(g.properties)[q.key];
    if(sensitive(q.key)||isVisualDNALocked(p,q.key)||!access.canAddDifference(q.key,g.kind)||anatomyTraitIrrelevant(q.key,k=>own(g.properties,k)||own(p,k))||boundary?.mode==="conditional"||boundary?.mode==="range"||raceRule&&allowed===undefined)continue;
    const before=own(g.properties,q.key);
    if(isVisualDNALocked(g.properties,q.key))continue;
    const field:ReviewField={key:q.key,hint:q.hint,options:allowed??q.options,multi:!!(q.multi||isPopulationTrait(q.key)||boundary?.mode==="choice"),count:q.count,units:q.units,restricted:allowed!==undefined};
    add({id:"race:"+g.id+":trait:"+q.key,area,label:q.key,before,hint:q.hint+"; base species: "+own(p,q.key)+"; only select a subset of the recorded species options, never introduce an unapproved option.",options:field.options,multi:field.multi,restricted:field.restricted,kind:"text",field,fillOnlyWithEvidence:true,normalize:v=>{const x=normaliseReviewValue(field,v);return x&&groupTraitValueAllowed(p,q.key,x)?x:null;},write:(props,v)=>{const race=readRaces(props).find(r=>r.id===g.id);if(!race||!speciesGroupAccess(props).canAddDifference(q.key,race.kind)||!groupTraitValueAllowed(props,q.key,v))throw Error("Lineage permissions or allowed choices changed.");return saveRace(props,{...race,properties:speciesChoiceEnvelope(props,q.key)!==undefined?setGroupButtonChoices(props,race.properties,q,v):setLoreFact(race.properties,q.key,v)});}});
   }
  }
  const addRules=(props:Property[],prefix:string,area:string,write:(p:Property[],key:string,r:TraitRule)=>Property[])=>{
   const rules=readSpeciesRules(props),raw=safeJSON(props,"_species_trait_rules");
   if(!raw||!sameRecord(raw,rules))return;
   for(const [key,r] of Object.entries(rules)){
    if(sensitive(key)||isVisualDNALocked(p,key)||isVisualDNALocked(props,key)||prefix!=="rule:"&&!groupTraitRuleAllowed(p,key,r))continue;
    if(r.mode==="choice"&&r.options.length)text(prefix+key+":default",area,key+" · default",r.defaultValue??"","Choose only an existing permitted option.",(current,v)=>{const rr=prefix==="rule:"?readSpeciesRules(current)[key]:readSpeciesRules(readRaces(current).find(x=>prefix==="race-rule:"+x.id+":")?.properties)[key];if(rr?.mode!=="choice"||!rr.options.includes(v))throw Error("Allowed choices changed.");return write(current,key,{...rr,defaultValue:v});},160,r.options,true);
    if(r.mode==="range")number(prefix+key+":typical",area,key+" · typical "+r.unit,r.typical??null,"Typical value within the saved range.",r.min,r.max,(current,v)=>{const rr=prefix==="rule:"?readSpeciesRules(current)[key]:readSpeciesRules(readRaces(current).find(x=>prefix==="race-rule:"+x.id+":")?.properties)[key];if(rr?.mode!=="range"||Number(v)<rr.min||Number(v)>rr.max)throw Error("Allowed range changed.");return write(current,key,{...rr,typical:Number(v)});},false,true);
   }
  };
  addRules(p,"rule:","Species · trait inheritance",(props,k,r)=>setSpeciesRule(props,k,r));
  if(completeArray(p,"_species_races",groups))for(const g of groups)addRules(g.properties,"race-rule:"+g.id+":","Species · "+g.name+" rules",(props,k,r)=>{const current=readRaces(props).find(x=>x.id===g.id)!;if(!groupTraitRuleAllowed(props,k,r))throw Error("Group rule exceeds the species definition.");return saveRace(props,{...current,properties:setSpeciesRule(current.properties,k,r)});});
 }
 // Existing structured records are edited through their owning native validators.
 function records<T extends {id:string}>(key:string,area:string,read:(p:Property[])=>T[],write:(p:Property[],records:T[])=>Property[],describe:(r:T)=>string,fields:readonly (keyof T & string)[],eligible:(r:T)=>boolean=()=>true,max=1200){
  const rows=read(p);if(!completeArray(p,key,rows))return;
  for(const r of rows.filter(eligible))for(const field of fields){
   const before=r[field];if(typeof before!=="string")continue;
   text(key+":"+r.id+":"+field,area,describe(r)+" · "+field,before,"Revise this existing record only; keep identity, links and date unchanged.",(props,v)=>write(props,read(props).map(x=>x.id===r.id?{...x,[field]:v}:x)),max);
  }
 }
 if(people){
  records("_character_memories","Memories",readMemories,writeMemories,r=>r.title,["account","emotion","effect"],r=>!r.private&&r.kind!=="Secret knowledge"&&(!r.eventId||!!ctx.visibleIds?.includes(r.eventId)),1600);
  records("_character_knowledge","Knowledge & beliefs",readKnowledge,writeKnowledge,r=>r.state,["statement","source"],()=>true,1000);
  records("_character_attitudes","Personal attitudes",readAttitudes,writeAttitudes,r=>r.targetId,["reason"],r=>!r.excludeFromSpark&&!!ctx.visibleIds?.includes(r.targetId),500);
  records("_character_personality_history","Personality history",personalityHistory,writePersonalityHistory,r=>r.field+" · "+r.year,["value"]);
  const stages=lifeStages(p);if(completeArray(p,"_character_evolution",stages))for(const r of stages)text("stage:"+r.id+":notes","Life stages",r.name+" · notes",r.notes,"Keep age and recorded dates unchanged.",(props,v)=>saveLifeStage(props,{...lifeStages(props).find(x=>x.id===r.id)!,notes:v}));
  records("_anatomical_markings","Anatomical markings",readMarkings,writeMarkings,r=>r.type+" · "+r.region,["location","shape","orientation","colour","texture","notes"],r=>!r.locked,300);
  const voice=readVoiceProfile(p);
  if(voice&&sameRecord(safeJSON(p,"_character_voice"),voice))for(const k of ["description","accent","pronunciation","pronunciationRules"] as const)text("voice:"+k,"Voice profile",k,voice[k]??"","Voice description, not model or voice ID.",(props,v)=>writeVoiceProfile(props,{...readVoiceProfile(props)!,[k]:v}),k==="accent"?160:1000);
  const chrono=readLivingChronology(p);
  if(chrono&&sameRecord(safeJSON(p,"_character_chronology"),chrono))for(const j of chrono.journeys)text("journey:"+j.id+":notes","Living chronology",j.title+" · notes",j.notes,"Keep departure/arrival, age and rates unchanged.",(props,v)=>{const c=readLivingChronology(props)!;return writeLivingChronology(props,{...c,journeys:c.journeys.map(x=>x.id===j.id?{...x,notes:v}:x)});},600);
 }
 if((people||wardrobeAssetKind(p))&&has(p,WARDROBE_KEY)){
  const wardrobe=wardrobeOf(p);
  if(sameRecord(safeJSON(p,WARDROBE_KEY),wardrobe)){
   for(const {id,label} of WARDROBE_SLOTS)text("wardrobe:"+id,"Wardrobe",label,wardrobe.slots[id]??"","Clothing for this subject; do not change anatomy or identity.",(props,v)=>{const w=wardrobeOf(props);return saveWardrobe(props,{...w,slots:{...w.slots,[id]:v}});},500);
   for(const k of ["occasion","material","brief"] as const)text("wardrobe:"+k,"Wardrobe",k,wardrobe[k],"Design detail.",(props,v)=>saveWardrobe(props,{...wardrobeOf(props),[k]:v}),k==="brief"?2000:500);
  }
 }
 if(["flora","fauna","artefact"].includes(kind)&&!wardrobeAssetKind(p)){
  const ingredient=readIngredientProfile(p),derived=productScoresDerived(p);
  if(!derived&&(!has(p,"_fictional_ingredient_profile")||ingredient&&sameRecord(safeJSON(p,"_fictional_ingredient_profile"),ingredient))){
   const profile=ingredient??emptyIngredient(),labels=[...new Map([...profile.attributes.map(a=>a.label),...DEFAULT_ATTRIBUTES].map(label=>[attributeKey(label),label])).values()];
   for(const label of labels){const before=profile.attributes.find(a=>attributeKey(a.label)===attributeKey(label))?.value??null;number("ingredient:"+attributeKey(label),"Herbalist / material profile",label+" · fictional score",before,"Fictional simulation score only, not real medicinal efficacy or preparation advice.",0,100,(props,v)=>{if(productScoresDerived(props))throw Error("This score is calculated from a preparation.");const current=readIngredientProfile(props)??emptyIngredient(),attributes=[...current.attributes.filter(a=>attributeKey(a.label)!==attributeKey(label)),{label,value:Number(v)}];return writeIngredientProfile(props,{...current,attributes});},true,true);}
  }
  const parts=readHarvestParts(p);if(completeArray(p,"_fictional_harvest_parts",parts))for(const part of parts){
   for(const field of ["description","season"] as const)text("part:"+part.id+":"+field,"Harvestable materials",part.name+" · "+field,part[field],"Existing fictional component.",(props,v)=>writeHarvestParts(props,readHarvestParts(props).map(x=>x.id===part.id?{...x,[field]:v}:x)),field==="season"?100:1200);
   for(const stat of part.profile.attributes)number("part:"+part.id+":score:"+attributeKey(stat.label),"Harvestable materials",part.name+" · "+stat.label,stat.value,"Fictional simulation score.",0,100,(props,v)=>writeHarvestParts(props,readHarvestParts(props).map(x=>x.id===part.id?{...x,profile:{...x.profile,attributes:x.profile.attributes.map(a=>attributeKey(a.label)===attributeKey(stat.label)?{...a,value:Number(v)}:a)}}:x)),true,true);
  }
  const prep=readPreparation(p);
  if(prep&&sameRecord(safeJSON(p,"_fictional_preparation"),prep)&&prep.ingredientIds.every(id=>ctx.visibleIds?.includes(id)))for(const k of ["effect","limitations","consequences","tradition"] as const)text("preparation:"+k,"Alchemist",k,prep[k],"Fictional lore description only. Preserve ingredients and calculated effects.",(props,v)=>{const c=readPreparation(props)!;return writePreparation(props,{...c,[k]:v},ctx.visibleIds??[]);},1200);
 }
 const currency=readCurrency(p);
 if(currency&&sameRecord(safeJSON(p,"_currency_denominations"),currency))for(const d of currency.denominations)if(norm(d.name)!==norm(currency.baseUnit))number("currency:"+d.name,"Commerce",d.name+" · base-unit multiplier",d.multiplier,"Must be positive; retain currency identity.",0.000001,1e9,(props,v)=>{const c=readCurrency(props)!;return writeCurrency(props,{...c,denominations:c.denominations.map(x=>x.name===d.name?{...x,multiplier:Number(v)}:x)});},false,true);
 if(kind==="language"){
  const words=readLexicon(p);for(const w of words.filter(w=>words.filter(x=>normalizeWord(x.word)===normalizeWord(w.word)).length===1))text("lexicon:"+w.index,"Language Forge",w.word+" · meaning",w.meaning,"Do not change the word or overwrite other dictionary entries.",(props,v)=>{const current=readLexicon(props).find(x=>x.index===w.index&&x.word===w.word);if(!current)throw Error("Dictionary changed.");const entry=lexemeSchema.parse({word:w.word,meaning:v}),lines=own(props,"Lexicon").split(/\r?\n/);lines[w.index]=entry.word+" = "+entry.meaning;return setLoreFact(props,"Lexicon",lines.join("\n"));},400,undefined,true);
 }
 if(["species","fauna"].includes(kind))records("_specimen_catalogue","Scientific specimen catalogue",readSpecimens,(props,rows)=>writeSpecimens(props,rows,ctx.visibleIds??[]),r=>r.label,["observations","uncertainties"],r=>!r.locationId||!!ctx.visibleIds?.includes(r.locationId),1000);
 if(["event","story"].includes(kind)){
  const scene=sceneSchema.safeParse(safeJSON(p,"_scene_studio"));
  if(scene.success&&sameRecord(safeJSON(p,"_scene_studio"),scene.data))text("scene:direction","Scene Studio","Scene direction",scene.data.direction,"Preserve the selected cast, calendar, location, references and camera.",(props,v)=>saveScene(props,{...readScene(props),direction:v}),1800);
  records("_scene_storyboard","Storyboard",readStoryboard,writeStoryboard,r=>r.name,["name"],()=>true,80);
 }
 const music=readCulturalMusic(p);if(music&&sameRecord(safeJSON(p,"_musical_design"),music))for(const k of ["form","tonal","rhythm","customs","teaching","occasion","purpose","repertoire","balance"] as const)text("cultural-music:"+k,"Musical culture",k,music[k],"Recorded musical tradition.",(props,v)=>writeCulturalMusic(props,{...readCulturalMusic(props)!,[k]:v}),800);
 if(has(p,"_music_forge_brief")){const b=readMusicBrief(p);if(sameRecord(safeJSON(p,"_music_forge_brief"),b))for(const k of ["genre","mood","prompt"] as const)text("music:"+k,"Music Studio",k,b[k],"Original fictional music direction, not an instruction to generate audio.",(props,v)=>writeMusicBrief(props,{...readMusicBrief(props),[k]:v}),k==="prompt"?1600:100);}
 if(has(p,"_music_forge_song")){const b=readSongPlan(p);if(sameRecord(safeJSON(p,"_music_forge_song"),b))for(const k of ["language","voiceDirection","structure","lyrics"] as const)text("song:"+k,"Song design",k,b[k],"Original fictional song design.",(props,v)=>writeSongPlan(props,{...readSongPlan(props),[k]:v}),k==="lyrics"?1800:k==="language"?60:k==="voiceDirection"?120:180);}
 if(has(p,"_sound_forge_brief")){const b=readSoundBrief(p,kind);if(sameRecord(safeJSON(p,"_sound_forge_brief"),b))text("sound:prompt","Soundscape Studio","Sound description",b.prompt,"Describe the fictional sound, not a paid generation request.",(props,v)=>writeSoundBrief(props,{...readSoundBrief(props,kind),prompt:v}),450);}
 return [...out.values()];
}
export function describeReviewTargets(subject:SpecialistSubject,ctx:SpecialistContext={},revise=true):ReviewTarget[]{
 return specialistTargets(subject,ctx).filter(t=>revise||!t.before.trim()).map(({normalize,write,...t})=>t);
}
export function cleanSpecialistChanges(proposals:readonly {id:string;value:string;evidence:string}[],targets:readonly ReviewTarget[],suggestMissing:boolean):ReviewChange[]{
 const available=new Map(targets.map(t=>[t.id,t])),seen=new Set<string>(),out:ReviewChange[]=[];
 for(const proposal of proposals){const t=available.get(proposal.id),evidence=proposal.evidence.trim();
  const value=t?.field?normaliseReviewValue(t.field,proposal.value):proposal.value.trim();
  if(!t||seen.has(t.id)||!value||value===t.before.trim()||!evidence||value.length>(t.maxLength??2000)||/^suggested\s*[—:-]/i.test(evidence)&&(!suggestMissing||t.fillOnlyWithEvidence||!!t.before.trim()))continue;
  if(t.kind==="number"&&isNumber(value,t.min??-1e9,t.max??1e9,t.integer??true)===null)continue;
  if(t.restricted&&t.options?.length&&!(t.multi?value.split(","): [value]).every(v=>t.options!.some(o=>norm(o)===norm(v))))continue;
  seen.add(t.id);out.push({id:t.id,area:t.area,label:t.label,before:t.before,value,evidence:evidence.slice(0,500)});
 }
 return out;
}
/** Rebuild the allowed destinations against fresh canonical data, reject stale or
 * incompatible selections, and never write raw internal JSON supplied by a model. */
export function applySpecialistChanges(subject:SpecialistSubject,ctx:SpecialistContext,changes:readonly ReviewChange[]):Property[]{
 let props=subject.properties;
 const original=new Map(specialistTargets(subject,ctx).map(t=>[t.id,t])),seen=new Set<string>();
 for(const c of changes){const t=original.get(c.id);if(!t||t.before!==c.before||seen.has(c.id))throw Error("This review field changed or is no longer editable: "+c.label);seen.add(c.id);}
 // Base fields first, then specialist records: re-evaluate applicability after every change.
 for(const c of [...changes].sort((a,b)=>Number(!a.id.startsWith("field:"))-Number(!b.id.startsWith("field:")))){
  const current=specialistTargets({...subject,properties:props},ctx).find(t=>t.id===c.id);
  if(!current||current.before!==c.before)throw Error("Review selections conflict: "+c.label);
  const value=current.normalize(c.value);if(value===null)throw Error("Invalid value for "+current.label);
  props=current.write(props,value);
 }
 return props;
}
/** Explicitly curated, readable specialist data, not an arbitrary internal-property dump.
 * Data that owns links, derived state or media is evidence only, not a writable target. */
const STRUCTURED_KEYS:Record<string,string>={
 "_species_trait_rules":"Species inheritance rules","_species_races":"Species lineages","_species_hidden_traits":"Hidden species traits","_species_group_trait_scopes":"Lineage permissions","_species_trait_exclusions":"Individual trait exclusions","_fictional_bloodline_genotypes":"Bloodline genetics","_fictional_species_inheritance":"Species genetic templates","_character_evolution":"Life stages","_character_personality_history":"Personality history","_character_chronology":"Living chronology","_character_knowledge":"Knowledge and beliefs","_character_memories":"Personal memories","_character_attitudes":"Personal attitudes","_anatomical_markings":"Anatomical markings","_character_voice":"Voice profile","_visual_dna_locks":"Locked appearance","_scene_studio":"Scene Studio","_scene_storyboard":"Storyboard","_specimen_catalogue":"Specimens","_fictional_preparation":"Alchemist","_fictional_ingredient_profile":"Herbalist/material profile","_fictional_harvest_parts":"Harvestable materials","_fictional_product_snapshot":"Calculated product snapshot","_currency_denominations":"Currency denominations","_musical_design":"Musical traditions","_music_forge_brief":"Music brief","_music_forge_song":"Song design","_sound_forge_brief":"Sound design","Wardrobe design":"Wardrobe"
};
function redact(value:unknown,visible?:Set<string>,includePrivate=false):unknown{
 if(Array.isArray(value))return value.flatMap(v=>{const clean=redact(v,visible,includePrivate);return clean===undefined?[]:[clean];});
 if(value&&typeof value==="object"){
  const r=value as Record<string,unknown>;
  if(r.excludeFromSpark===true||!includePrivate&&(r.private===true||r.kind==="Secret knowledge"))return undefined;
  if(typeof r.key==="string"&&(sensitive(r.key)||privateDeepKeys.has(r.key)||r.key.startsWith("_")&&!STRUCTURED_KEYS[r.key]))return undefined;
  if(visible&&["entryId","eventId","targetId","locationId","cultureId","outfitId"].some(k=>typeof r[k]==="string"&&!visible.has(r[k] as string)))return undefined;
  if(visible&&Array.isArray(r.ingredientIds)&&r.ingredientIds.some(id=>typeof id==="string"&&!visible.has(id)))return undefined;
  return Object.fromEntries(Object.entries(r).flatMap(([k,v])=>/path|imageId|storage|base64|audioUrl|^placement$/i.test(k)||k.startsWith("_")&&!STRUCTURED_KEYS[k]||sensitive(k)?[]:(()=>{const x=redact(v,visible,includePrivate);return x===undefined?[]:[[k,x]];})()));
 }
 return value;
}
export function specialistReviewContext(properties:unknown,visibleIds?:readonly string[],includePrivate=false){
 const props=loreProperties(properties),visible=visibleIds?new Set(visibleIds):undefined;
 const structured=props.flatMap(p=>{const area=STRUCTURED_KEYS[p.key];if(!area||!p.value.trim())return [];const value=redact(safeJSON(props,p.key),visible,includePrivate);return value===null||value===undefined?[]:[{area,key:p.key,value}];});
 const appearance=identityFields.flatMap(f=>own(props,f.key)?[{label:f.label,value:own(props,f.key)}]:[]);
 const deep=props.filter(p=>p.key.startsWith("Deep dive · ")&&!sensitive(p.key)&&!privateDeepKeys.has(p.key)&&p.value.trim());
 return {structured,appearance,deep,enabledDeepDivePacks:own(props,"_deep_dive_packs"),coverage:"Saved specialist data, not media inspection. Private/excluded personal records and asset paths are withheld unless explicitly included; protected fields and linked/derived records may be read-only."};
}

/** Plain authored facts for broad context. Excludes media references and private-only fields. */
export function safeReviewFacts(value:unknown){return loreProperties(value).filter(p=>p.value.trim()&&!p.key.startsWith("_")&&!sensitive(p.key)&&!privateDeepKeys.has(p.key)&&!/image|storage path|asset path/i.test(p.key)&&p.key!==WARDROBE_KEY);}
