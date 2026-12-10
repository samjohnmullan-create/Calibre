import type {ReactNode} from "react";
import {Compass,MapPin,PenTool,Mountain,X} from "lucide-react";
import {SparkIcon} from "@/components/ek/SparkIcon";
import {Button} from "@/components/ui/button";
import {cn} from "@/lib/utils";
import type {CommandGroup} from "./CommandDock";
export const WORKSPACES=[
 {key:"select",label:"Explore",icon:Compass},
 {key:"place",label:"Place",icon:MapPin},
 {key:"territory",label:"Edit",icon:PenTool},
 {key:"terrain",label:"World",icon:Mountain},
 {key:"spark",label:"Spark",icon:SparkIcon},
] as const;
export function workspaceFor(group:CommandGroup){return group==="route"?"territory":group;}
/** Layout only. The existing editor owns every command and save. On phones
 * the same tools form a bottom sheet; desktop uses a rail and side drawer. */
export function AtlasWorkspaceDock({group,expanded,hidden,locked,canEdit,onCategory,onCollapse,onAction,children}:{
 group:CommandGroup;expanded:boolean;hidden?:boolean;locked?:boolean;canEdit:boolean;
 onCategory:(g:CommandGroup)=>void;onCollapse:()=>void;onAction:()=>void;children:ReactNode;
}){
 const current=workspaceFor(group),category=WORKSPACES.find(w=>w.key===current)!;
 return <>
 <nav aria-label="Atlas workspaces" className="atlas-workspace-nav">
 {WORKSPACES.filter(w=>canEdit||w.key==="select"||w.key==="terrain").map(w=><button type="button" key={w.key} aria-label={w.label} aria-pressed={current===w.key} aria-expanded={expanded&&!hidden&&current===w.key} disabled={locked&&current!==w.key} onClick={()=>onCategory(w.key)} className={cn("atlas-workspace-tab",current===w.key&&"atlas-workspace-tab-active")}><w.icon className="size-5 shrink-0"/><span>{w.label}</span></button>)}
 </nav>
 {expanded&&!hidden&&<section role="region" aria-label={category.label+" tools"} className="atlas-tool-drawer command-tools">
 <header className="flex items-center justify-between gap-2 border-b px-3 py-1"><div className="flex min-w-0 items-center gap-2 text-sm font-semibold"><category.icon className="size-4 text-primary"/>{category.label}</div><Button type="button" size="icon" variant="ghost" className="size-11" onClick={onCollapse} aria-label="Close tool drawer"><X className="size-4"/></Button></header>
 <div className="min-h-0 overflow-y-auto overscroll-contain p-3 space-y-3" onClick={e=>{if(e.target instanceof Element&&e.target.closest("[data-map-action]"))onAction();}}>{children}</div>
 </section>}
 </>;
}
