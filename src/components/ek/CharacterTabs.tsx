import {UserRound,Dna,Users,Shirt,Palette,Images,History} from "lucide-react";
import {cn} from "@/lib/utils";
export const CHARACTER_TABS=[
 {id:"profile",label:"Profile",description:"Biography, species, details and attributes",icon:UserRound},
 {id:"biology",label:"Biology & DNA",description:"Anatomy, visual DNA and life stages",icon:Dna},
 {id:"family",label:"Family & relationships",description:"Lineage, offspring, bloodlines and connections",icon:Users},
 {id:"wardrobe",label:"Wardrobe Studio",description:"Clothing design, figures, outfits and fitting",icon:Shirt},
 {id:"art",label:"Art Studio",description:"Portraits, poses, identity sheets and map tokens",icon:Palette},
 {id:"gallery",label:"Gallery",description:"All saved artwork for this character",icon:Images},
 {id:"history",label:"History & lore",description:"Past events, personal memories, active period and revisions",icon:History}
] as const;
export type CharacterTab=typeof CHARACTER_TABS[number]["id"];
export const CHARACTER_SECTION_TABS:Record<string,CharacterTab>={"story":"profile","details":"profile","attributes":"profile","species-lineage":"profile","body-form":"biology","anatomical-markings":"biology","character-evolution":"biology","visual-dna":"biology","family-lineage":"family","connections":"family","wardrobe-design":"wardrobe","smart-wardrobe":"wardrobe","figure-wardrobe":"wardrobe","cover-artwork":"art","identity":"art","generation-intelligence":"art","map-token":"art","gallery":"gallery","character-memories":"history","appears":"history","deep-dive":"history","active-period":"history","revisions":"history"};
export function CharacterTabs({value,onChange,wardrobeAvailable}:{value:CharacterTab;onChange:(tab:CharacterTab)=>void;wardrobeAvailable:boolean}){
 const tabs=CHARACTER_TABS.filter(t=>t.id!=="wardrobe"||wardrobeAvailable);
 const current=tabs.find(t=>t.id===value)??tabs[0];
 return <div className="mt-5 space-y-3"><nav aria-label="Character workspace" className="grid grid-cols-2 gap-1.5 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-7">{tabs.map(t=><button key={t.id} type="button" aria-pressed={t.id===value} onClick={()=>onChange(t.id)} className={cn("flex min-h-12 min-w-0 items-center justify-center gap-2 rounded-lg border px-2 py-2 text-center text-xs font-medium transition sm:text-sm",t.id===value?"border-primary bg-primary/10 text-primary":"bg-card text-muted-foreground hover:border-primary/50 hover:text-foreground")}><t.icon className="h-4 w-4 shrink-0"/><span className="min-w-0 break-words">{t.label}</span></button>)}</nav><div className="rounded-lg border bg-card/60 px-3 py-2"><h2 className="font-display text-xl">{current.label}</h2><p className="text-xs text-muted-foreground">{current.description}</p></div></div>;
}
