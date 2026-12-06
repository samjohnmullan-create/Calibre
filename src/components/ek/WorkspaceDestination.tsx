import {Link} from "@tanstack/react-router";
import {cn} from "@/lib/utils";
import {WORKSPACE_ICONS} from "./WorkspaceIcons";
import {WORKSPACE_DESCRIPTIONS,type WorkspaceItem} from "@/lib/ek/workspace-navigation";
import type {ReactNode} from "react";
export function WorkspaceDestination({item,projectId,className,onClick,selected,children}:{item:WorkspaceItem;projectId:string;className?:string;onClick?:()=>void;selected?:boolean;children:ReactNode}){
 const common={params:{projectId},onClick,className,"aria-current":selected?"page" as const:undefined};
 if(item.id==="audio"||item.id==="scenes"||item.id==="herbalist"||item.id==="alchemist"||item.id==="media"||item.id==="audit")return <Link {...common} to="/p/$projectId/lore" search={{studio:item.id}}>{children}</Link>;
 if(item.id==="lore")return <Link {...common} to="/p/$projectId/lore" search={{}}>{children}</Link>;
 return <Link {...common} to={item.to}>{children}</Link>;
}
export function WorkspaceTile({item,projectId,onClick,selected=false}:{item:WorkspaceItem;projectId:string;onClick?:()=>void;selected?:boolean}){
 const Icon=WORKSPACE_ICONS[item.id];
 return <WorkspaceDestination item={item} projectId={projectId} onClick={onClick} selected={selected} className={cn("group flex min-h-[94px] min-w-0 gap-3 rounded-xl border bg-card p-3 transition-colors hover:border-primary/60 focus-visible:ring-2 focus-visible:ring-ring",selected&&"border-primary/70 bg-accent/30")}><span className="grid size-9 shrink-0 place-items-center rounded-lg border bg-primary/10 text-primary"><Icon className="size-5"/></span><span className="min-w-0 flex-1"><span className="block text-sm font-medium break-words">{item.label}</span><span className="mt-1 block text-xs leading-relaxed text-muted-foreground">{WORKSPACE_DESCRIPTIONS[item.id].description}</span></span></WorkspaceDestination>;
}
