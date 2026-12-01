import {useState} from "react";
import {Shirt} from "lucide-react";
import {useSignedUrl,loreIndexQuery,type Property} from "@/lib/ek/api";
import {useQuery} from "@tanstack/react-query";
import {Input} from "@/components/ui/input";
import {garmentReferenceCandidates,garmentReferenceLimit,type GarmentArtworkEntry} from "@/lib/ek/garment-references";
import type {ClothingModel} from "@/lib/ek/clothing";

function Tile({asset,rank,disabled,onClick}:{asset:GarmentArtworkEntry;rank:number;disabled:boolean;onClick:()=>void}){
 const {data:url}=useSignedUrl(asset.cover_path??null);
 return <button type="button" disabled={disabled} aria-pressed={rank>0} onClick={onClick} className={"flex w-full items-center gap-2 rounded border p-2 text-left "+(rank?"border-primary bg-primary/10":"")}>
  <div className="grid h-14 w-14 shrink-0 place-items-center overflow-hidden rounded bg-muted/30">{url?<img src={url} alt="" loading="lazy" className="h-full w-full object-contain"/>:<Shirt className="h-5 w-5"/>}</div>
  <span className="min-w-0 flex-1 break-words text-xs">{asset.name}</span>{rank>0&&<span className="text-xs font-medium">Ref {rank+1}</span>}
 </button>;
}
export function GarmentReferencePicker({projectId,properties,model,ids,onChange,disabled}:{projectId:string;properties:Property[];model:ClothingModel;ids:string[];onChange:(ids:string[])=>void;disabled:boolean}){
 const limit=garmentReferenceLimit(model);
 const [search,setSearch]=useState("");
 const query=useQuery({...loreIndexQuery(projectId),enabled:limit>0});
 const candidates=garmentReferenceCandidates(query.data??[],projectId,properties);
 const visible=candidates.filter(e=>ids.includes(e.id)||e.name.toLowerCase().includes(search.toLowerCase()));
 if(!limit)return <p className="text-xs text-muted-foreground">Riverflow currently uses the base figure only. Choose GPT Image or a concept model to attach garment artwork.</p>;
 return <details className="rounded border p-2 space-y-2"><summary className="cursor-pointer text-sm font-medium">Visual garment references · {ids.length}/{limit}</summary>
 <p className="text-xs text-muted-foreground">The base figure is always reference 1. Choose isolated garment or outfit cover images for clothing design only. Linked garments appear first. Total reference size is limited to 12 MB.</p>
 <Input value={search} disabled={disabled} onChange={e=>setSearch(e.target.value)} placeholder="Search garment artwork"/>
 {query.isError?<p className="text-xs text-destructive">Wardrobe artwork could not be loaded.</p>:query.isPending?<p className="text-xs">Loading garments…</p>:!candidates.length?<p className="text-xs text-muted-foreground">Create and save cover artwork on your garment or outfit lore entries first.</p>:<div className="max-h-64 space-y-1 overflow-y-auto">{visible.map(asset=><Tile key={asset.id} asset={asset} rank={ids.indexOf(asset.id)+1} disabled={disabled||(!ids.includes(asset.id)&&ids.length>=limit)} onClick={()=>onChange(ids.includes(asset.id)?ids.filter(id=>id!==asset.id):[...ids,asset.id])}/>)}</div>}
 {ids.some(id=>!candidates.some(e=>e.id===id))&&!query.isPending&&<p className="text-xs text-destructive">A selected reference is no longer available. Clear selection and choose again.</p>}
 {!!ids.length&&<button type="button" disabled={disabled} className="text-xs underline" onClick={()=>onChange([])}>Clear garment references</button>}
 </details>;
}
