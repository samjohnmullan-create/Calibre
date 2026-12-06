import {useState} from "react";
import {Link} from "@tanstack/react-router";
import {useMaps,type LoreEntry,type Realm} from "@/lib/ek/api";
import {atlasMapRealm,atlasDestinationYear,referenceClock} from "@/lib/ek/chronology-context";
import type {StoredAnchor} from "@/lib/ek/chronology";
import {Button} from "@/components/ui/button";
export function ExplorerDateLinks({projectId,realmId,year,lore,realms,anchors,from,focus}:{projectId:string;realmId:string|null;year:number;lore:Pick<LoreEntry,"id"|"realm_id">[];realms:Pick<Realm,"id"|"name">[];anchors:StoredAnchor[];from:"timeline"|"relationships";focus?:string}){
 const {data:maps=[],isLoading,isError}=useMaps(projectId);
 const [mapId,setMapId]=useState("");
 const ids=realms.map(r=>r.id),clock=referenceClock(ids,anchors,year,realmId);
 const valid=!!realmId&&ids.includes(realmId)&&Number.isSafeInteger(year)&&Math.abs(year)<=1000000000;
 const candidates=valid?maps.flatMap(m=>{const realm=atlasMapRealm(m,maps,lore,ids);if(!realm)return [];const date=atlasDestinationYear(clock,realm);return date===undefined?[]:[{m,date,realm}];}).sort((a,b)=>Number(b.realm===realmId)-Number(a.realm===realmId)||Number(!!a.m.parent_map_id)-Number(!!b.m.parent_map_id)||a.m.name.localeCompare(b.m.name)):[];
 const map=candidates.find(c=>c.m.id===mapId)??candidates[0];
 if(!valid)return <p className="text-xs text-muted-foreground">Cross-studio navigation requires a known whole local year.</p>;
 return <div className="flex flex-wrap items-center gap-2">
  {from==="timeline"?<Button asChild size="sm" variant="outline"><Link to="/p/$projectId/relationships" params={{projectId}} search={{realm:realmId!,year,focus}}>Relationships at date</Link></Button>:<Button asChild size="sm" variant="outline"><Link to="/p/$projectId/timeline" params={{projectId}} search={{realm:realmId!,year,focus,view:"compare"}}>Timeline at date</Link></Button>}
  {map?<><select aria-label="Choose map for selected date" className="min-h-9 max-w-full min-w-0 rounded border bg-background px-2 text-xs" value={map.m.id} onChange={e=>setMapId(e.target.value)}>{candidates.map(c=><option key={c.m.id} value={c.m.id}>{c.m.name} · {realms.find(r=>r.id===c.realm)?.name??"World"}</option>)}</select><Button asChild size="sm" variant="outline"><Link to="/p/$projectId/atlas/$mapId" params={{projectId,mapId:map.m.id}} search={{year:map.date}}>Atlas at date</Link></Button></>:<span className="text-xs text-muted-foreground">{isLoading?"Loading maps…":isError?"Maps unavailable":"No map with a confirmed calendar conversion."}</span>}
 </div>;
}
