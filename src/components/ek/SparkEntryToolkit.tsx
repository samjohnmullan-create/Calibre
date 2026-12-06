import {SparkIcon} from "./SparkIcon";
import {Button} from "@/components/ui/button";
import {type ReactNode,useState} from "react";
export type SparkEntryTool={id:string;label:string;description:string;section:string;launch?:"artwork"|"figure"|"outfit"|"banner"|"token";speciesSection?:"references"|"science";nested?:string};
export type SparkEntryCapabilities={type:string;artworkLabel:string;portrait:boolean;individual:boolean;wardrobe:boolean;culture:boolean;heraldry:boolean;hasFigure:boolean;secret:boolean;hasToken?:boolean};
export function sparkEntryTools(c:SparkEntryCapabilities):SparkEntryTool[]{
 const tools:SparkEntryTool[]=[
 {id:"artwork",label:c.artworkLabel,description:c.portrait?"Portraits, poses, expressions, life stages and reference images.":"Generate artwork from the entry’s lore.",section:"cover-artwork",launch:"artwork"},
 {id:"tags",label:"Suggest tags",description:"Review suggested tags for this entry.",section:"entry-tags"},
 {id:"context",label:"Generation intelligence",description:"Preview lore and inherited traits Spark reads.",section:"generation-intelligence",nested:"generation-profile"},
 {id:"token",label:c.hasToken?"Edit token":"Create token",description:"Generate, upload or assign a reusable icon for this lore item.",section:"map-token",launch:"token"}
 ];
 if(c.culture)tools.push({id:"culture",label:"Fill culture & appearance",description:"Fill empty guided culture and appearance traits.",section:"attributes"});
 if(c.heraldry)tools.push({id:"banner",label:"Banner & heraldry",description:"Create a lore-based banner.",section:"heraldry",launch:"banner"});
 if(c.individual&&c.portrait)tools.push({id:"identity",label:"Identity & reference sheets",description:"Create sheets and manage permanent identity images.",section:"identity"});
 if(c.individual&&!c.secret)tools.push({id:"offspring",label:"Offspring draft",description:"Choose a co-parent and draft a child from their lore.",section:"family-lineage",nested:"create-offspring"});
 if(c.wardrobe){tools.push({id:"figure",label:"Create figure",description:"Generate a full-body wardrobe base.",section:"figure-wardrobe",launch:"figure"},{id:"wardrobe",label:"Wardrobe & outfit design",description:"Fill empty clothing slots and reuse wardrobe assets.",section:c.individual?"wardrobe-design":"attributes"});if(c.hasFigure)tools.push({id:"outfit",label:"Generate outfit",description:"Fit clothing to the existing figure.",section:"figure-wardrobe",launch:"outfit"});}
 if(c.type==="species")tools.push({id:"species-reference",label:"Species reference sheets",description:"Create and approve biological references.",section:"species-editor",speciesSection:"references"},{id:"species-science",label:"Scientific anatomy",description:"Create anatomical diagrams and scientific plates.",section:"species-editor",speciesSection:"science"});
 if(c.type==="biome")tools.push({id:"biome",label:"Biome generation",description:"Suggest missing climate and biome facts.",section:"attributes"});
 if(["story","event"].includes(c.type))tools.push({id:"scene",label:"Scene & storyboard",description:"Compose scenes with cast, memories, poses and locations.",section:"scene-studio"});
 return tools;
}
const TOOL_GROUPS = [
 {label:"Lore & intelligence",ids:["tags","context","culture","offspring","biome"]},
 {label:"Visual creation",ids:["identity","figure","wardrobe","outfit","species-reference","species-science"]},
 {label:"Heraldry",ids:["banner"]},
] as const;
export function SparkEntryToolkit({capabilities,review,character,onOpen}:{capabilities:SparkEntryCapabilities;review:ReactNode;character?:ReactNode;onOpen:(tool:SparkEntryTool)=>void}){
 const [expanded,setExpanded]=useState(false);const tools=sparkEntryTools(capabilities);
 const scene=tools.find(t=>t.id==="scene");
 const token=tools.find(t=>t.id==="token");
 const extra=tools.filter(t=>t.id!=="artwork"&&t.id!=="scene"&&t.id!=="token");
 return <section aria-label="Spark tools for this lore entry" className="mt-3 space-y-2 rounded-lg border border-primary/25 bg-card p-3">
 <div className="flex flex-wrap items-center justify-between gap-2">
 <h2 className="flex items-center gap-2 text-sm font-medium"><SparkIcon className="h-4 w-4 text-primary"/>Spark toolkit</h2>
 <Button type="button" size="sm" variant="ghost" className="min-h-11" aria-expanded={expanded} aria-controls="entry-spark-tools" onClick={()=>setExpanded(v=>!v)}>{expanded?"Hide tools":"More tools ("+extra.length+")"}</Button>
 </div>
 <div className="flex flex-wrap items-center gap-2">{character}{review}<Button type="button" variant="outline" size="sm" className="min-h-11 whitespace-normal" onClick={()=>onOpen(tools[0])}>{capabilities.artworkLabel}</Button>{token&&<Button type="button" variant="outline" size="sm" className="min-h-11" onClick={()=>onOpen(token)}>{token.label}</Button>}{scene&&<Button type="button" variant="outline" size="sm" className="min-h-11" onClick={()=>onOpen(scene)}>Scene Studio</Button>}</div>
 {expanded&&<div id="entry-spark-tools" className="space-y-3 border-t pt-3">
 {TOOL_GROUPS.map(group=>{const items=extra.filter(t=>(group.ids as readonly string[]).includes(t.id));return items.length?<div key={group.label}><h3 className="mb-1.5 text-xs font-medium text-muted-foreground">{group.label}</h3><div className="grid gap-1.5 sm:grid-cols-2">{items.map(t=><button key={t.id} type="button" className="min-h-12 rounded-md border bg-background/60 p-2.5 text-left hover:border-primary/60 focus-visible:ring-2 focus-visible:ring-ring" onClick={()=>onOpen(t)}><span className="block text-sm font-medium">{t.label}</span><span className="mt-0.5 block text-xs text-muted-foreground">{t.description}</span></button>)}</div></div>:null;})}
 <p className="text-xs text-muted-foreground">Opening a tool is free. Existing generation prices and review steps apply.</p></div>}
 </section>;
}
