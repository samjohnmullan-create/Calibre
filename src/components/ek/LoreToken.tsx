import { useId, useState } from "react";
import { useSignedUrl } from "@/lib/ek/api";
import { tokenPath, TOKEN_DISPLAY_RADIUS } from "@/lib/ek/token";
import { typeDef } from "@/lib/ek/lore-types";
import { cn } from "@/lib/utils";
import {LoreEntryIcon} from "./LoreEntryIcon";
import type {TokenDiameter} from "./TokenCircle";

export function LoreTokenSvg({ properties, type, name, r = TOKEN_DISPLAY_RADIUS, active }: { properties?: unknown; type: string; name: string; r?: number; active?: boolean }) {
  return <TokenArtworkSvg path={tokenPath(properties)} type={type} name={name} r={r} active={active}/>;
}
/** Shared circular SVG token for the relationship graph and flat Atlas. */
export function TokenArtworkSvg({path,type,name,r=TOKEN_DISPLAY_RADIUS,active,fill}:{path?:string;type:string;name:string;r?:number;active?:boolean;fill?:string}){
 return path?<AssignedTokenSvg key={path} path={path} type={type} name={name} r={r} active={active} fill={fill}/>:<GenericTokenSvg type={type} r={r} active={active} fill={fill}/>;
}
function AssignedTokenSvg({path,type,name,r,active,fill}:{path:string;type:string;name:string;r:number;active?:boolean;fill?:string}){
 const clip="token-"+useId().replace(/[^a-zA-Z0-9_-]/g,"");
 const {data:url}=useSignedUrl(path);
 const [failed,setFailed]=useState<string|null>(null);
 if(!url||url===failed)return <GenericTokenSvg type={type} r={r} active={active} fill={fill}/>;
 const inset=Math.max(1.5,r/8);
 return <g pointerEvents="none">
  <defs><clipPath id={clip}><circle r={r-inset}/></clipPath></defs>
  <circle r={r} className={cn(active?"fill-primary":"fill-card","stroke-primary")} strokeWidth={1.5}/>
  <image href={url} x={-r+inset} y={-r+inset} width={(r-inset)*2} height={(r-inset)*2} preserveAspectRatio="xMidYMid meet" clipPath={`url(#${clip})`} aria-label={`${name} token`} onError={()=>setFailed(url)}/>
 </g>;
}
export function GenericTokenSvg({ type, r = TOKEN_DISPLAY_RADIUS, active, fill }: { type: string; r?: number; active?: boolean; fill?: string }) {
  const Icon = typeDef(type).icon; const s = r * 1.1;
  return <g pointerEvents="none">
    <circle r={r} fill={fill} className={cn(!fill && (active ? "fill-primary" : "fill-card"), "stroke-primary")} strokeWidth={1.5} />
    <Icon x={-s / 2} y={-s / 2} width={s} height={s} strokeWidth={2} className={fill || active ? "text-background" : "text-primary"} />
  </g>;
}
export function LoreTokenBadge({ properties, type, name, className,diameter }: { properties?: unknown; type: string; name: string; className?: string;diameter?:TokenDiameter }) {
  return <LoreEntryIcon properties={properties} type={type} name={name} className={className} diameter={diameter}/>;
}
