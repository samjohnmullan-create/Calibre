import {useState} from "react";
import {useSignedUrl} from "@/lib/ek/api";
import {typeDef} from "@/lib/ek/lore-types";
import {tokenPath} from "@/lib/ek/token";
import {cn} from "@/lib/utils";

/** Use an assigned token in place of the ordinary type icon. No storage
 * request is made for an entry without a custom token. */
export function LoreEntryIcon({type,properties,className}:{type:string;properties?:unknown;className?:string}){
 const path=tokenPath(properties);
 return path?<AssignedToken key={path} path={path} type={type} className={className}/>:<DefaultIcon type={type} className={className}/>;
}
function DefaultIcon({type,className}:{type:string;className?:string}){
 const Icon=typeDef(type).icon;
 return <Icon aria-hidden="true" className={cn("size-5 shrink-0 text-muted-foreground",className)}/>;
}
function AssignedToken({path,type,className}:{path:string;type:string;className?:string}){
 const {data:url}=useSignedUrl(path);
 const [failed,setFailed]=useState<string|null>(null);
 return url&&url!==failed?<img src={url} alt="" aria-hidden="true" loading="lazy" decoding="async" onError={()=>setFailed(url)} className={cn("size-5 shrink-0 object-contain",className)}/>:<DefaultIcon type={type} className={className}/>;
}
