import type {Property} from "./api";
import type {Edge} from "./graph";
import {relLabel} from "./lore-types";
import {isSymmetricRelationship,relationshipTargetTypes} from "./relationship-editor";

export type LinkRule={type:string;incoming:boolean;targetTypes?:readonly string[];actionLabel?:string};
export type LinkedField={key:string;label:string;description:string;rules:readonly LinkRule[];note?:boolean};
const rule=(type:string,incoming=false,targetTypes?:readonly string[],actionLabel?:string):LinkRule=>({type,incoming,...(targetTypes?{targetTypes}:{}),...(actionLabel?{actionLabel}:{})});
const geographic=["world","continent","kingdom","region","territory","settlement","landmark","biome","road"] as const;
const except=(...types:string[])=>geographic.filter(type=>!types.includes(type));
const containingPlace:LinkedField={key:"Containing places",label:"Containing places",description:"Direct geographic containment, not political ownership or map nesting.",rules:[rule("located_within",false,except("road"),"Link containing place")]};
const containedPlaces=(key="Contained places",label="Contained places",types:readonly string[]=geographic,note=false):LinkedField=>({key,label,description:"Direct recorded geographic links. Additional narrative distinctions can remain in notes; a link does not imply political rule.",rules:[rule("located_within",true,types,"Link contained place")],note});
const capital:LinkedField={key:"Capital",label:"Capital settlements",description:"Explicitly designated capitals of this kingdom. Use relationship dates for changes of capital.",rules:[rule("capital_of",true,["settlement"],"Link capital settlement")],note:true};
const capitalOf:LinkedField={key:"Capital of",label:"Capital of",description:"Kingdoms for which this settlement has an explicitly recorded capital role.",rules:[rule("capital_of",false,["kingdom"],"Link kingdom")]};
const persons=["character","ruler"] as const;
const societies=["civilisation","faction","kingdom"] as const;
const speakers=[...persons,...societies,"species"] as const;
const field=(key:string,label:string,description:string,rules:readonly LinkRule[],note=false):LinkedField=>({key,label,description,rules,note});
const languages=field("Language","Spoken languages","Recorded language usage, not a guess based on ancestry.",[rule("speaks",false,["language"],"Link language")],true);
const faith=field("Faith","Religious affiliation","Faith affiliation is distinct from worship of a deity.",[rule("follows_faith",false,["religion"],"Link faith"),rule("worships",false,["deity"],"Link deity")],true);
const magic=field("Practised magic","Magic systems","Known practices, not a guarantee of personal abilities.",[rule("practises_magic",false,["magic"],"Link magic system")]);
const seat=field("Seat","Seat of authority","Explicit seat of authority, separate from residence or a capital.",[rule("seat_of",true,["settlement","landmark"],"Link seat")],true);
const members=field("Members","Recorded membership","Membership is distinct from ancestry and citizenship.",[rule("member_of",true,persons,"Link member")]);
const leaders=field("Leader","Leadership","Recorded leaders, with dates for changes.",[rule("leads",true,persons,"Link leader")],true);
const makers=field("Maker & forging","Makers & craft notes","Link the creator; keep manufacture details as supplementary notes.",[rule("created",true,[...persons,"faction","civilisation"],"Link maker")],true);
const craftPlace=field("Crafted in","Place of manufacture","Where the object was made, not necessarily its cultural origin.",[rule("crafted_in",false,["settlement","landmark","region"],"Link workshop or place")]);
const origin=field("Cultural origin","Cultural origin","The culture or place of invention; distinct from the particular object's maker.",[rule("cultural_origin_of",true,[...geographic,"civilisation"],"Link cultural origin")],true);
const rivals=field("Rivals","Recorded rivals","Mutual rivalry is one relationship.",[rule("rival_of",false,["deity"],"Link rival")],true);
const people:readonly LinkedField[]=[
 {key:"Home",label:"Residence",description:"Where this person lives. Birthplace is a separate connection.",rules:[rule("resides_in")],note:true},
 {key:"Birthplace",label:"Birthplace",description:"Where this person was born.",rules:[rule("born_in")],note:true},
 {key:"Allegiance",label:"Affiliations & allegiance",description:"Membership, service and sworn loyalty are distinct relationships.",rules:[rule("member_of"),rule("serves"),rule("sworn_to")],note:true},
 {key:"Possessions",label:"Owned objects & places",description:"Recorded ownership, not necessarily items carried or used in a scene.",rules:[rule("owns")]},
 languages,faith,magic,
 field("Leadership","Organisations led","Explicit leadership, not membership or allegiance.",[rule("leads",false,["faction","civilisation"],"Link organisation")]),
 field("Historical events","Historical participation","Author-recorded involvement in an event.",[rule("participated_in",false,["event"],"Link event")]),
 field("Stories","Story appearances","Narrative appearances do not assert that events happened in canon.",[rule("featured_in",false,["story"],"Link story")]),
];
const definitions:Record<string,readonly LinkedField[]>={
 character:people,
 ruler:[...people,seat,{key:"Realm",label:"Realms ruled",description:"Places or organisations this ruler governs.",rules:[rule("rules")],note:true}],
 world:[containingPlace,containedPlaces()],
 continent:[containingPlace,containedPlaces("Realms","Contained realms",["kingdom"],true),containedPlaces("Contained places","Other contained places",except("kingdom"))],
 kingdom:[containingPlace,capital,{key:"Rulers",label:"Rulers",description:"People recorded as ruling this kingdom; dates distinguish reigns.",rules:[rule("rules",true)]},containedPlaces("Provinces","Contained regions & territories",["region","territory"],true),containedPlaces("Contained places","Other contained places",except("region","territory"))],
 region:[containingPlace,containedPlaces("Natural landmarks","Linked landmarks",["landmark"],true),containedPlaces("Contained places","Other contained places",except("landmark"))],
 landmark:[containingPlace,containedPlaces()],
 biome:[containingPlace,containedPlaces()],
 territory:[containingPlace,containedPlaces(),
  {key:"Controlled by",label:"Controllers",description:"Parties with recorded control of this territory.",rules:[rule("controls",true)],note:true},
  {key:"Claimants",label:"Claimants",description:"Parties claiming this territory, whether or not they control it.",rules:[rule("claims",true)],note:true},
 ],
 artefact:[makers,craftPlace,origin,{key:"Owner",label:"Owners",description:"Recorded ownership, separate from physical whereabouts and attunement.",rules:[rule("owns",true)],note:true}],
 instrument:[makers,craftPlace,origin,{key:"Owner",label:"Owners",description:"Recorded ownership of this instrument.",rules:[rule("owns",true)],note:true}],
 event:[{key:"Location",label:"Event locations",description:"Places at which this event occurred.",rules:[rule("occurred_at")],note:true},
 field("Participants","Participants","Recorded involvement; motivations and opposing sides remain narrative context.",[rule("participated_in",true,undefined,"Link participant")]),
 field("Accounts","Linked accounts","Accounts may be disputed and do not establish objective truth.",[rule("account_of",true,["lore"],"Link account")])],
 civilisation:[leaders,members,languages,faith,magic,seat,field("Homeland","Homelands","Explicit cultural homelands, not geographic ownership.",[rule("homeland_of",true,geographic,"Link homeland")],true)],
 faction:[leaders,members,seat,languages,faith,magic],
 language:[field("Speakers","Speakers & communities","Recorded speakers and communities; proficiency is not inferred.",[rule("speaks",true,speakers,"Link speaker")],true)],
 religion:[field("Followers","Followers","Recorded adherents, not an assumption about all members of a culture.",[rule("follows_faith",true,[...persons,...societies],"Link follower")]),
 field("Deities","Worshipped deities","Explicit divine affiliations.",[rule("worships",false,["deity"],"Link deity")]),
 field("Sacred sites","Sacred sites","Places of religious importance.",[rule("has_sacred_site",false,["landmark","settlement","region"],"Link sacred site")]),
 field("Sacred texts","Sacred texts","Linked religious works.",[rule("has_sacred_text",false,["lore","story","artefact"],"Link sacred text")]),
 field("Myths","Myths & accounts","Traditions and stories, not automatically verified history.",[rule("has_myth",false,["lore","story","event"],"Link myth")]),
 field("Parent faith","Parent faith","Explicit branching from another religion.",[rule("branched_from",false,["religion"],"Link parent faith")])],
 deity:[rivals,field("Worshippers","Worshippers","People, groups and faiths recorded as worshipping this deity.",[rule("worships",true,undefined,"Link worshipper")]),field("Patronage","Patronage","Communities under the deity's patronage.",[rule("patron_of",false,undefined,"Link community")])],
 magic:[field("Practitioners","Practitioners & traditions","Explicit users of this system; rules and limitations remain in Details.",[rule("practises_magic",true,[...persons,...societies],"Link practitioner")])],
 story:[field("Characters involved","Characters involved","Narrative cast; separate from historical event participation.",[rule("featured_in",true,persons,"Link character")],true),field("Where it happens","Settings","Locations used in this story.",[rule("set_in",false,geographic,"Link setting")],true)],
 lore:[field("Accounts of","Accounts of","The subject of a recorded account, not a declaration of its truth.",[rule("account_of",false,["event","story"],"Link subject")])],
 idea:[field("Could connect to","Related lore","An explicit development idea, not an established canonical fact.",[rule("idea_for",false,undefined,"Link related lore")],true)],
 road:[containingPlace,{key:"Endpoints",label:"Connected places",description:"Existing lore places reached by this route.",rules:[rule("connects")]}],
 settlement:[containingPlace,capitalOf,containedPlaces("Notable locations","Contained places",geographic,true),{key:"Connected routes",label:"Connected routes",description:"Roads and other routes connected to this settlement.",rules:[rule("connects",true)],note:true}],
};
export function linkedFieldDefinitions(type:string){return definitions[type]??[];}
export type LinkedEntry={id:string;project_id:string;name:string;is_secret:boolean;type?:string};
export type LinkedEdge=Edge&{id:string;project_id:string};
export type LinkedFact={field:LinkedField;note:string;links:{edge:LinkedEdge;entry:LinkedEntry;label:string}[]};
export function resolveLinkedFacts(type:string,entryId:string,projectId:string,properties:readonly Property[],entries:readonly LinkedEntry[],edges:readonly LinkedEdge[],allowSecret=false):LinkedFact[]{
 const byId=new Map(entries.filter(e=>e.project_id===projectId&&(allowSecret||!e.is_secret)).map(e=>[e.id,e]));
 return linkedFieldDefinitions(type).map(field=>{
  const links=edges.flatMap(edge=>{
   if(edge.project_id!==projectId||edge.source_id===edge.target_id)return [];
   const incoming=edge.target_id===entryId;
   if(!incoming&&edge.source_id!==entryId)return [];
   const entry=byId.get(incoming?edge.source_id:edge.target_id);
   if(!entry||!field.rules.some(r=>{
    if(r.type!==edge.rel_type||r.incoming!==incoming&&!isSymmetricRelationship(r.type))return false;
    const allowed=relationshipTargetTypes({key:linkedChoiceKey(r),type:r.type,incoming:r.incoming,label:""},type,r.targetTypes);
    return !allowed||!!entry.type&&allowed.includes(entry.type);
   }))return [];
   return [{edge,entry,label:relLabel(edge.rel_type,incoming)}];
  }).sort((a,b)=>(a.edge.valid_from??-Infinity)-(b.edge.valid_from??-Infinity)||a.entry.name.localeCompare(b.entry.name));
  return {field,note:properties.find(p=>p.key===field.key)?.value??"",links};
 });
}
export function linkedFactYears(edge:Edge){
 return edge.valid_from==null&&edge.valid_to==null?"":(edge.valid_from??"…")+"–"+(edge.valid_to??"…");
}
/** View-only projection for the at-a-glance strip. Never save projected names
 * to lore or supply them to generation in place of actual relationships. */
export function linkedDossierProperties(properties:readonly Property[],facts:readonly LinkedFact[]):Property[]{
 const resolved=facts.filter(f=>f.links.length);
 const keys=new Set(resolved.map(f=>f.field.key));
 return [...properties.filter(p=>!keys.has(p.key)),...resolved.map(f=>({
  key:f.field.key,value:[...new Set(f.links.map(l=>l.entry.name+(linkedFactYears(l.edge)?" ("+linkedFactYears(l.edge)+")":"")))].join(", ")
 }))];
}
export function linkedChoiceKey(rule:LinkRule){return rule.type+":"+(rule.incoming?"in":"out");}

/** Existing typed links satisfy their matching structured review fields. */
export function satisfiedLinkedFieldKeys(facts:readonly LinkedFact[]):string[]{return facts.filter(f=>f.links.length>0).map(f=>f.field.key);}
