import {useState} from "react";
import {useSignedUrl} from "@/lib/ek/api";
import {typeDef} from "@/lib/ek/lore-types";
import {tokenPath} from "@/lib/ek/token";
import {TokenCircle,type TokenDiameter} from "./TokenCircle";

/** Every lore icon uses the same circular frame; unsigned fallbacks need no storage call. */
export function LoreEntryIcon({type,properties,className,name,diameter="icon"}:{type:string;properties?:unknown;className?:string;name?:string;diameter?:TokenDiameter}){
 const path=tokenPath(properties);
 return <TokenCircle className={className} diameter={diameter}>{path?<AssignedToken key={path} path={path} type={type} name={name}/>:<DefaultIcon type={type}/>}</TokenCircle>;
}
function DefaultIcon({type}:{type:string}){
 const Icon=typeDef(type).icon;
 return <Icon aria-hidden="true" className="!h-[60%] !w-[60%] shrink-0 text-primary"/>;
}
function AssignedToken({path,type,name}:{path:string;type:string;name?:string}){
 const {data:url}=useSignedUrl(path);
 const [failed,setFailed]=useState<string|null>(null);
 return url&&url!==failed?<img src={url} alt={name?name+" token":""} aria-hidden={name?undefined:true} loading="lazy" decoding="async" onError={()=>setFailed(url)} className="h-full w-full object-contain"/>:<DefaultIcon type={type}/>;
}
