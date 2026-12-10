import { useQuery, useQueryClient } from "@tanstack/react-query";
import { BookmarkPlus } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import type { Property } from "@/lib/ek/api";
import { setSpeciesTraitOverride } from "@/lib/ek/visual-lore";
import { BLUEPRINTS, propValue, setProp, templateFields } from "@/lib/ek/blueprints";
import { genericEditorFields } from "@/lib/ek/lore-editor-fields";
import { typeDef } from "@/lib/ek/lore-types";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";

export function useTemplate(projectId: string, type: string) {
  return useQuery({ queryKey: ["lore-template", projectId, type], queryFn: async () => {
    const r = await supabase.from("lore_types").select("id,fields").eq("project_id", projectId).eq("key", type).maybeSingle();
    if (r.error) throw r.error; return r.data?.fields ?? [];
  } });
}

/** Guided fields for an entry's type: built-in blueprint plus this world's saved template. */
export function TypeBlueprint({ projectId, type, properties, onChange, extraKeys, excludedKeys = [], inherited = [], visible = () => true, allowedOptions = () => undefined }: {
  projectId: string; type: string; properties: Property[]; onChange: (p: Property[]) => void; extraKeys: string[]; excludedKeys?: readonly string[]; inherited?: Property[]; visible?: (key:string)=>boolean; allowedOptions?: (key:string)=>string[]|undefined;
}) {
  const qc = useQueryClient();
  const { data: saved = [] } = useTemplate(projectId, type);
  const fields = genericEditorFields(templateFields(type, saved), excludedKeys).filter(visible);
  const hints = Object.fromEntries((BLUEPRINTS[type]?.fields ?? []).map((f) => [f.key, f]));
  const T = typeDef(type);
  async function removeField(k: string) {
    const { error } = await supabase.from("lore_types").update({ fields: saved.filter((f) => f !== k) }).eq("project_id", projectId).eq("key", type);
    if (error) return toast.error(error.message);
    qc.invalidateQueries({ queryKey: ["lore-template", projectId, type] });
  }
  if (!fields.length) return null;
  return (
    <section aria-label={`${T.label} blueprint`} className="rounded-xl border bg-card p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div><p className="eyebrow">Blueprint</p><h2 className="font-display text-2xl">{BLUEPRINTS[type]?.title ?? T.label}</h2></div>

      </div>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        {fields.map((k) => { const h = hints[k]; const own=propValue(properties,k); const inheritedValue=propValue(inherited,k); const v=own||inheritedValue; const allowed=allowedOptions(k); const set = (val: string) => onChange(inheritedValue?setSpeciesTraitOverride(properties,k,val):setProp(properties,k,val));
          return <label key={k} className={h?.long ? "sm:col-span-2" : undefined}>
            <span className="flex items-center justify-between text-sm font-medium">{k}{inheritedValue&&!own?" · Inherited":""}
              {!h && saved.includes(k) && <button type="button" onClick={() => removeField(k)} className="text-xs font-normal text-muted-foreground hover:text-foreground">remove from template</button>}</span>
            {allowed?<select className="mt-1 w-full rounded-md border bg-background p-2 text-sm" value={v} onChange={e=>set(e.target.value)}><option value="">Unspecified</option>{[...new Set([...allowed,...(v?[v]:[])])].map(o=><option key={o} value={o}>{o}{!allowed.includes(o)?" (exception)":""}</option>)}</select>:h?.long ? <Textarea value={v} onChange={(e) => set(e.target.value)} placeholder={h.hint} rows={3} className="mt-1" />
              : <Input value={v} onChange={(e) => set(e.target.value)} placeholder={h?.hint ?? ""} className="mt-1" />}
          </label>; })}
      </div>
    </section>
  );
}

/** Promoting keys moves their editing home into Details; it creates no
 * duplicate property value and keeps existing template fields. */
export function SaveCustomFieldsTemplate({projectId,type,keys,disabled=false}:{projectId:string;type:string;keys:readonly string[];disabled?:boolean}){
 const qc=useQueryClient(),query=useTemplate(projectId,type),saved=query.data??[],existing=new Set(templateFields(type,saved)),newKeys=[...new Set(keys.filter(k=>k.trim()&&!existing.has(k)))];
 if(!newKeys.length||query.isPending||query.isError)return null;
 return <Button type="button" size="sm" variant="outline" disabled={disabled} onClick={async()=>{
  const latest=await supabase.from("lore_types").select("fields").eq("project_id",projectId).eq("key",type).maybeSingle();
  if(latest.error){toast.error(latest.error.message);return;}
  const next=[...new Set([...(latest.data?.fields??[]),...newKeys])],T=typeDef(type);
  const r=await supabase.from("lore_types").upsert({project_id:projectId,key:type,label:T.label,category:"template",fields:next},{onConflict:"project_id,key"});
  if(r.error){toast.error(r.error.message);return;}await qc.invalidateQueries({queryKey:["lore-template",projectId,type]});toast.success("Custom fields are now offered in the guided template.");
 }}><BookmarkPlus className="size-4"/>Save custom fields as template</Button>;
}
