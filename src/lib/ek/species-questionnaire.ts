import type {Property} from "./api";
export type SpeciesQuestion={key:string;hint:string;options?:string[];multi?:boolean;rule?:boolean;count?:boolean;units?:readonly string[]};
export type SpeciesSection={id:string;title:string;questions:SpeciesQuestion[]};
const q=(key:string,hint:string,options?:string[],multi=false,rule=true):SpeciesQuestion=>({key,hint,options,multi,rule});
const count=(key:string):SpeciesQuestion=>({...q(key,"Count"),count:true});
const measurement=(key:string,hint:string,units:readonly string[]):SpeciesQuestion=>({...q(key,hint),units});
export const SPECIES_BODY_PLAN=q("Body plan","Typical arrangement of the body",["Humanoid","Quadruped","Serpentine","Avian","Aquatic","Arthropod","Amorphous","Custom"],false,false);
export const SPECIES_QUESTIONNAIRE:SpeciesSection[]=[
 {id:"classification",title:"Classification & origins",questions:[
 q("Alternative names","Scientific name, common names"),q("Classification","Nature of this lifeform",["Biological","Supernatural","Artificial","Hybrid","Other"]),q("Origin","How the species came into existence",["Evolution","Divine creation","Magic","Engineered","Unknown"]),q("Intelligence","Typical cognitive capacity",["Instinctive","Animal","Sapient","Collective","Transcendent"]),q("Physical existence","Nature of its physical form",["Corporeal","Spectral","Elemental","Shapeshifting"]),q("Related species","Names or ancestry"),q("Subspecies","Known variations")]},
 {id:"reproduction",title:"Sex & reproduction",questions:[
 q("Sex system","Biological sexes and their organisation",["Male and female","Sexless","Multiple sexes","Variable","Hermaphroditic"]),q("Available sexes","Available individual sex categories",["Male","Female","Intersex","Sexless","Hermaphroditic"],true),q("Sex changes","Whether biological sex can change",["Never","Naturally","Environmentally","Magically"]),q("Sexual dimorphism","Visible differences between sexes",["Size","Build","Chest contours","Pelvic shape","Colouring","Plumage","Horns or antlers","None"],true),
 q("Sex trait development","When sex-linked traits develop",["At birth or hatching","At maturity","Seasonally","After metamorphosis","Variable"]),q("Reproduction","Reproductive or creation method",["Live birth","Eggs","Spawning","Spores","Budding","Cloning","Magical creation","None"],true),q("Typical offspring","Number or pattern"),q("Reproductive cycle","Frequency"),q("Parental behaviour","Individual, communal or independent")]},
 {id:"reproductive-anatomy",title:"Reproductive anatomy",questions:[
 q("Reproductive anatomy","Arrangement of reproductive structures",["Internal","External","Mixed","Absent","Variable"]),
 q("Reproductive organs","Structures used for reproduction",["Ovaries","Testes","Combined gonads","Uterus","Brood chamber","Ovipositor","Cloaca","Spore organs","None"],true),
 q("Reproductive organ placement","Position of structures",["Abdominal","Pelvic","Tail base","Thoracic","Distributed","Variable"],true),
 q("Brood structure","Where offspring develop",["Uterus","Brood pouch","Brood chamber","Egg capsule","External nest","None"]),
 q("Reproductive anatomy notes","Clinical descriptions or fictional equivalents",undefined,false,false)]},
 {id:"anatomy",title:"Anatomy & proportions",questions:[
 SPECIES_BODY_PLAN,q("Anatomy","Overall body plan"),q("Body symmetry","Organisation of body",["Bilateral","Radial","Asymmetrical"]),q("Skeletal structure","Support structure",["Internal","External","Cartilage","None"]),count("Head count"),count("Arm count"),count("Leg count"),count("Fingers per hand"),count("Toes per foot"),
 q("Spine","Structure of the spine",["Flexible","Rigid","Segmented","Multiple","Absent"]),
 q("Pelvis","Pelvic structure",["Broad","Narrow","Fused","Segmented","Absent"]),
 q("Joint structure","Types of joints",["Hinge","Ball and socket","Flexible segments","Rigid","Absent"],true),q("Neck structure","Length, flexibility or absence"),q("Tail","Tail shape or function",["None","Tapered","Tufted","Fin-like","Prehensile","Spiked","Forked"],true),
 q("Wings","Wing type",["None","Feathered","Membranous","Chitinous","Ethereal"],true),count("Wing count"),q("Wing placement","Where wings attach",["Back","Forelimbs","Hips","Head"],true),
 q("Horns","Horn shape",["None","Straight","Curved","Spiral","Forked","Antlers"],true),count("Horn count"),q("Horn placement","Where horns emerge",["Brow","Temples","Crown","Back of head","Snout"],true),
 q("Hands","Hand structure",["Grasping","Clawed","Webbed","Pincer","Absent"],true),q("Feet","Foot structure",["Plantigrade","Digitigrade","Paws","Hooves","Talons","Webbed","Absent"],true),q("Additional appendages","Tentacles, fins, antennae and arrangement"),q("Natural posture","Upright, hunched, floating"),q("Movement","Locomotion",["Walks","Flies","Swims","Climbs","Burrows","Glides","Floats"],true),measurement("Typical adult height","Typical height or a range",["cm","m","in","ft"]),measurement("Typical adult weight","Typical weight or a range",["kg","g","lb"]),measurement("Wingspan","Typical span",["cm","m","in","ft"]),measurement("Body length","Typical length",["cm","m","in","ft"]),measurement("Tail length","Typical length",["cm","m","in","ft"]),q("Build","Typical build",["Slender","Athletic","Muscular","Average","Stocky","Heavyset","Gaunt"]),q("Limb proportions","Relative limb lengths"),q("Shoulders","Width and shape"),q("Waist","Profile"),q("Hips","Profile"),q("Muscle definition","Typical muscular development")]},
 {id:"covering",title:"Skin & external covering",questions:[
 q("Covering","Primary body covering",["Bare skin","Scales","Fur","Feathers","Chitin","Bark","Stone","Metal","Ethereal","None"],true),q("Secondary covering","Material and exact location"),q("Skin tone","Natural colours",["Pale","Fair","Olive","Tan","Brown","Deep brown","Blue","Green","Grey","Silver","Bronze"],true),q("Skin texture","Surface texture",["Smooth","Rough","Leathery","Scaled","Furred","Feathered","Crystalline","Translucent"],true),q("Skin undertone","Colour undertone"),q("Surface finish","Matte, glossy, metallic, translucent"),q("Body covering pattern","Natural patterns",["Solid","Striped","Spotted","Mottled","Marbled","Gradient"],true),q("Covering thickness","Thin, thick, armoured"),q("Bioluminescence","Colour, placement, triggers"),q("Colour changing","Camouflage, emotion, season"),q("Natural markings","Location, colour, shape and pattern"),q("Vulnerable regions","Exposed or soft areas")]},
 {id:"face",title:"Face, eyes & hair",questions:[
 q("Face shape","Head and facial structure"),q("Jaw","Shape and size"),q("Cheekbones","Shape and position"),q("Nose","Nose, snout, slits or absent"),q("Mouth","Lips, beak or mandibles"),q("Teeth","Fangs, tusks, serration"),q("Ears","Shape and placement"),q("Facial markings","Natural plates, ridges or patterns"),count("Eye count"),q("Eye placement","Location"),q("Eyes","Natural iris colours",["Brown","Blue","Green","Amber","Grey","Violet","Silver","Red","Black","Gold"],true),q("Sclera colour","White, black or other"),q("Pupil shape","Pupil form",["Round","Vertical slit","Horizontal slit","Rectangular","None"]),q("Eye shape","Shape and size"),q("Eye features","Eyelids, reflective or glowing features"),q("Vision","Night vision, infrared, magic"),q("Hair growth","Whether and where hair grows",["Scalp","Face","Body","None"],true),q("Hair","Natural hair colours",["Black","Brown","Blonde","Red","Silver","White","Blue","Green"],true),q("Hair texture","Straight, curly, fine, coarse"),q("Hair length","Natural length"),q("Facial hair","Natural growth"),q("Alternative growth","Tendrils, foliage, spines"),q("Shedding","Seasonal, continuous, never")]},
 {id:"lifecycle",title:"Lifecycle & ageing",questions:[
 q("Gestation or incubation","Duration"),q("Age of maturity","Age or life stage"),q("Lifespan","Typical lifespan with units"),q("Maximum lifespan","Maximum with units"),q("Life cycle","Named stages and age ranges"),q("Metamorphosis","Stages and transformations"),q("Ageing characteristics","Physical changes with age"),q("Regeneration","Regrowth and healing"),q("Immortality","Conditions and limitations")]},
 {id:"physiology",title:"Physiology & survival",questions:[
 q("Diet","Energy or food source",["Herbivore","Carnivore","Omnivore","Mineral","Magical energy","Photosynthesis"],true),q("Respiration","How the species breathes",["Lungs","Gills","Skin","Spiracles","Magical exchange","None"],true),q("Organ arrangement","Arrangement of major organs",["Centralised","Paired","Distributed","Segmented","Variable","Absent"]),q("Body temperature","Warm-blooded, cold-blooded, variable"),q("Blood colour","Colour or alternative"),q("Circulatory system","Heart count or alternative"),q("Sleep requirements","Daily, trance, hibernation, none"),q("Healing","Rate and limitations"),q("Environmental tolerance","Heat, cold, pressure, radiation"),q("Natural vulnerabilities","Substances or environments"),q("Disease resistance","Typical resilience"),q("Energy requirements","Food, sunlight, magic, minerals")]},
 {id:"abilities",title:"Natural abilities",questions:[
 q("Strength","Typical capabilities and limits"),q("Speed","Travel and movement capabilities"),q("Endurance","Stamina and limits"),q("Senses","Hearing, smell, vibration, magic",undefined,true),q("Natural defences","Armour, camouflage, regeneration"),q("Natural weapons","Claws, teeth, horns, venom"),q("Communication","Speech, telepathy, signals"),q("Innate magic","Affinities, powers, limits"),q("Transformations","Alternate forms and triggers"),q("Weaknesses","Physical and magical limitations")]},
 {id:"ecology",title:"Habitat & ecology",questions:[
 q("Habitat","Native environments",["Forest","Desert","Mountains","Ocean","Underground","Plains","Wetlands","Sky"],true),q("Climate","Preferred climate"),q("Native world or plane","Origin location"),q("Population distribution","Widespread, isolated, migratory"),q("Rarity","Population status"),q("Natural predators","Species names"),q("Natural prey","Species names"),q("Ecological role","Role in ecosystem"),q("Environmental adaptations","Local adaptations"),q("Domestication","Wild, domesticated, symbiotic")]},
 {id:"psychology",title:"Psychology & behaviour",questions:[
 q("Social behaviour","Typical tendency"),q("Temperament","Typical tendencies, not individual personality"),q("Memory","Capabilities"),q("Emotional characteristics","Common tendencies"),q("Collective consciousness","None, partial, complete"),q("Instinctive behaviour","Migration, nesting, territoriality"),q("Learning","Individual, inherited, shared")]},
 {id:"culture",title:"Culture & variations",questions:[
 q("Associated cultures","Names of distinct cultures or civilisations"),q("Natural variations","Regional or inherited variations"),q("Languages","Common languages"),q("Technology","Typical technology, if shared"),q("Cultural traditions","Optional species-wide traditions; individual culture may differ")]}
];
export const SPECIES_QUESTION_KEYS=SPECIES_QUESTIONNAIRE.flatMap(s=>s.questions.map(q=>q.key));
const reproductiveAnatomyKeys=new Set(
 SPECIES_QUESTIONNAIRE.find(section=>section.id==="reproductive-anatomy")?.questions.map(question=>question.key.toLowerCase()),
);
export function isClinicalSpeciesFact(key:string):boolean {
 const normalized=key.trim().toLowerCase();
 return reproductiveAnatomyKeys.has(normalized)||reproductiveAnatomyKeys.has(normalized.replace(/ notes$/,""));
}
const KEY="_species_trait_rules";
export type TraitRule={mode:"choice";options:string[];defaultValue?:string}|{mode:"range";min:number;max:number;typical?:number;unit:string}|{mode:"conditional";conditions:{field:"Sex"|"Life stage";equals:string;value:string}[]};
export type SpeciesRules=Record<string,TraitRule>;
const norm=(s:string)=>s.trim().toLowerCase();
export function readSpeciesRules(properties:unknown):SpeciesRules{
 try{
  const raw=Array.isArray(properties)?properties.find(p=>p?.key===KEY)?.value:undefined;
  const parsed=JSON.parse(raw||"{}");if(!parsed||typeof parsed!=="object"||Array.isArray(parsed))return {};
  const result:SpeciesRules=Object.create(null);
  for(const [key,r] of Object.entries(parsed) as [string,any][]){
   if(!SPECIES_QUESTION_KEYS.includes(key)||!r||typeof r!=="object")continue;
   if(r.mode==="choice"&&Array.isArray(r.options)){const options=[...new Set(r.options.filter((v:unknown):v is string=>typeof v==="string"&&!!v.trim()).map((v:string)=>v.trim()))] as string[];result[key]={mode:"choice",options,...(options.includes(r.defaultValue)?{defaultValue:r.defaultValue}:{})};}
   else if(r.mode==="range"&&Number.isFinite(r.min)&&Number.isFinite(r.max)&&r.min<=r.max&&typeof r.unit==="string"){result[key]={mode:"range",min:r.min,max:r.max,unit:r.unit,...(Number.isFinite(r.typical)&&r.typical>=r.min&&r.typical<=r.max?{typical:r.typical}:{})};}
   else if(r.mode==="conditional"&&Array.isArray(r.conditions)){result[key]={mode:"conditional",conditions:r.conditions.filter((c:any)=>c&&["Sex","Life stage"].includes(c.field)&&typeof c.equals==="string"&&!!c.equals.trim()&&typeof c.value==="string"&&!!c.value.trim())};}
  }return result;
 }catch{return {};}
}
export function setSpeciesRule(properties:Property[],key:string,rule:TraitRule|null):Property[]{
 const rules=readSpeciesRules(properties);if(rule)rules[key]=rule;else delete rules[key];
 return [...properties.filter(p=>p.key!==KEY),...(Object.keys(rules).length?[{key:KEY,value:JSON.stringify(rules)}]:[])];
}
export function speciesRuleSummary(rule:TraitRule):string {
 if(rule.mode==="choice")return rule.options.length?"Allowed choices: "+rule.options.join(", ")+(rule.defaultValue?"; default: "+rule.defaultValue:"; no default"):"Open variation · no fixed individual value";
 if(rule.mode==="range")return `${rule.min}–${rule.max} ${rule.unit}`+(rule.typical!==undefined?`; typical: ${rule.typical} ${rule.unit}`:"; no typical value");
 return rule.conditions.map(c=>c.field+" = "+c.equals+": "+c.value).join("; ")||"No conditions configured";
}
export function resolveSpeciesRule(rule:TraitRule,individual:Property[]):string{
 if(rule.mode==="choice")return rule.defaultValue??"";
 if(rule.mode==="range")return rule.typical===undefined?"":(rule.typical+" "+rule.unit).trim();
 const matches=rule.conditions.filter(c=>norm(individual.find(p=>norm(p.key)===norm(c.field))?.value??"")===norm(c.equals));
 // Most recently defined matching condition wins. Unmatched conditions provide no default.
 return matches.at(-1)?.value??"";
}


/** Adult measurement rules describe adults, never an explicitly juvenile individual. */
export function speciesRuleTarget(key:string):string {
 return key==="Typical adult height"?"Height":key==="Typical adult weight"?"Weight":key;
}
export function speciesRuleAppliesToIndividual(key:string,individual:unknown):boolean {
 if(!["Typical adult height","Typical adult weight"].includes(key))return true;
 const stage=Array.isArray(individual)?norm(String(individual.find(p=>p&&typeof p.key==="string"&&norm(p.key)==="life stage")?.value??"")):"";
 return !stage||["adult","middle-aged","elderly","elder","ancient","ageless"].includes(stage);
}

/** Traits describing population variation rather than one universal individual. */
export const POPULATION_KEYS=["Build","Typical adult height","Typical adult weight","Body length","Wingspan","Tail length","Limb proportions","Shoulders","Waist","Hips","Muscle definition","Skin tone","Skin texture","Skin undertone","Surface finish","Body covering pattern","Covering thickness","Natural markings","Face shape","Jaw","Cheekbones","Nose","Mouth","Ears","Facial markings","Eyes","Sclera colour","Pupil shape","Eye shape","Eye features","Hair","Hair texture","Hair length","Facial hair"] as const;
const population=new Set<string>(POPULATION_KEYS.map(s=>s.normalize("NFKC").trim().toLowerCase()));
export const isPopulationTrait=(key:string)=>population.has(key.normalize("NFKC").trim().toLowerCase());
