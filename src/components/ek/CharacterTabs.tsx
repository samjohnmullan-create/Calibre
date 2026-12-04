import {UserRound,Dna,Users,Shirt,Palette,Images,History} from "lucide-react";
import {cn} from "@/lib/utils";
export const CHARACTER_TABS=[
 {id:"profile",label:"Profile",description:"Biography, species, details and attributes",icon:UserRound},
 {id:"biology",label:"Biology & DNA",description:"Anatomy, visual DNA and life stages",icon:Dna},
 {id:"family",label:"Family & relationships",description:"Lineage, offspring, bloodlines and connections",icon:Users},
 {id:"wardrobe",label:"Wardrobe Studio",description:"Clothing design, figures, outfits and fitting",icon:Shirt},
 {id:"art",label:"Art Studio",description:"Portraits, poses, identity sheets and map tokens",icon:Palette},
 {id:"gallery",label:"Media",description:"Saved artwork and audio references for this character",icon:Images},
 {id:"history",label:"History & lore",description:"Life timeline, past events, personal memories and revisions",icon:History}
] as const;
export type CharacterTab=typeof CHARACTER_TABS[number]["id"];
export const CHARACTER_SECTION_TABS:Record<string,CharacterTab>={"story":"profile","details":"profile","attributes":"profile","species-lineage":"profile","body-form":"biology","anatomical-markings":"biology","character-evolution":"biology","visual-dna":"biology","family-lineage":"family","connections":"family","wardrobe-design":"wardrobe","smart-wardrobe":"wardrobe","figure-wardrobe":"wardrobe","cover-artwork":"art","identity":"art","generation-intelligence":"art","map-token":"art","gallery":"gallery","music-forge":"gallery","sound-forge":"gallery","character-conversation":"history","character-voice":"profile","character-personality":"profile","character-life-timeline":"history","character-memories":"history","appears":"history","deep-dive":"history","active-period":"history","revisions":"history"};
export function CharacterTabs({value,onChange,wardrobeAvailable}:{value:CharacterTab;onChange:(tab:CharacterTab)=>void;wardrobeAvailable:boolean}){
 const tabs=CHARACTER_TABS.filter(t=>t.id!=="wardrobe"||wardrobeAvailable);
 const current=tabs.find(t=>t.id===value)??tabs[0];
 return <div className="mt-4 space-y-2"><label className="block text-xs font-medium text-muted-foreground lg:hidden">Character workspace<select aria-label="Character workspace" value={current.id} onChange={e=>{const tab=tabs.find(t=>t.id===e.target.value);if(tab)onChange(tab.id);}} className="mt-1 min-h-12 w-full rounded-lg border bg-card px-3 text-sm text-foreground">{tabs.map(t=><option key={t.id} value={t.id}>{t.label}</option>)}</select></label><nav aria-label="Character workspace" className="hidden gap-1.5 lg:grid lg:grid-cols-4 2xl:grid-cols-7">{tabs.map(t=><button key={t.id} type="button" aria-pressed={t.id===value} onClick={()=>onChange(t.id)} className={cn("flex min-h-12 min-w-0 items-center justify-center gap-2 rounded-lg border px-2 py-2 text-center text-xs font-medium transition sm:text-sm",t.id===value?"border-primary bg-primary/10 text-primary":"bg-card text-muted-foreground hover:border-primary/50 hover:text-foreground")}><t.icon className="h-4 w-4 shrink-0"/><span className="min-w-0 break-words">{t.label}</span></button>)}</nav><div className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1 rounded-lg border bg-card/60 px-3 py-2"><h2 className="font-display text-lg">{current.label}</h2><p className="text-xs text-muted-foreground">{current.description}</p></div></div>;
}
