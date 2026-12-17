import {useQuery} from "@tanstack/react-query";
import type {MapRow} from "./api";
import {supabase} from "@/integrations/supabase/client";
import {readMapJson} from "./map-files";
import {blueprintSchema,emptyBlueprint,type RenderBlueprint} from "./atlas-render-blueprint";
export const blueprintPath=(m:Pick<MapRow,"project_id"|"id">)=>`${m.project_id}/maps/${m.id}/render-blueprint.json`;
export const blueprintKey=(m:Pick<MapRow,"project_id"|"id">)=>["atlas-blueprint",m.project_id,m.id] as const;
export async function readBlueprint(m:Pick<MapRow,"project_id"|"id"|"image_path">):Promise<RenderBlueprint>{
 if(!m.image_path)throw Error("Map artwork unavailable.");
 const raw=await readMapJson(blueprintPath(m));
 if(raw===null)return emptyBlueprint(m.image_path);
 const parsed=blueprintSchema.safeParse(raw);
 if(!parsed.success||parsed.data.basis!==m.image_path)throw Error("Saved render instructions have an invalid or older map basis. Original data retained.");
 return parsed.data;
}
export function useBlueprint(m:MapRow,enabled=true){return useQuery({queryKey:blueprintKey(m),queryFn:()=>readBlueprint(m),enabled:enabled&&!!m.image_path,staleTime:0,retry:1});}
export async function saveBlueprint(m:MapRow,next:RenderBlueprint,expected:RenderBlueprint){
 const checked=blueprintSchema.parse(next);
 const [row,fresh]=await Promise.all([supabase.from("maps").select("image_path").eq("id",m.id).eq("project_id",m.project_id).single(),readBlueprint(m)]);
 if(row.error||row.data?.image_path!==checked.basis||JSON.stringify(fresh)!==JSON.stringify(expected))throw Error("Map or instructions changed. Reload before saving.");
 const {error}=await supabase.storage.from("project-files").upload(blueprintPath(m),new Blob([JSON.stringify(checked)],{type:"application/json"}),{upsert:true,contentType:"application/json"});
 if(error)throw Error(error.message);
 return checked;
}

/** Legacy image mutations do not yet consume instruction polygons. Refuse
 * protected maps rather than silently overwriting the user's locked artwork. */
export async function assertNoProtectedZones(m:MapRow){
 const doc=await readBlueprint(m);
 if(doc.zones.some(z=>z.locked||z.kind==="protected"))throw Error("This map has protected artwork zones. Use Render Manager or unlock the zones before using this legacy artwork operation.");
}
