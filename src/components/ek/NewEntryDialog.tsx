import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { CharacterDraftDialog } from "./CharacterDraftDialog";
import { TypeSelect } from "./TypeSelect";
import { createEntry, createRelationship, useInvalidateLore,useLoreIndex,useRelationships } from "@/lib/ek/api";
import { toast } from "sonner";
import {effectiveAtlasLore,isGeographicLore} from "@/lib/ek/geographic-realm";
import { SPECIES_BODY_PLAN } from "@/lib/ek/species-questionnaire";

export function NewEntryDialog({ projectId, open, onOpenChange, defaultType = "character", speciesOnly = false }: { projectId: string; open: boolean; onOpenChange: (o: boolean) => void; defaultType?: string; speciesOnly?: boolean }) {
  const [name, setName] = useState(""); const [type, setType] = useState(defaultType); const [summary, setSummary] = useState("");
  const [busy, setBusy] = useState(false);
  const [spark, setSpark] = useState(false);
  const [bodyPlan, setBodyPlan] = useState("");
  const [parentId,setParentId]=useState("");
  const geographic=!speciesOnly&&type!=="world"&&isGeographicLore(type);
  const lore=useLoreIndex(projectId,open&&geographic),rels=useRelationships(projectId);
  const parents=geographic&&lore.data&&rels.data&&!lore.isError&&!rels.isError?effectiveAtlasLore(lore.data,rels.data).filter(e=>!!e.realm_id&&(type==="continent"?e.type==="world":["world","continent","region","territory","kingdom"].includes(e.type))).sort((a,b)=>a.name.localeCompare(b.name)):[];
  const parent=parents.find(e=>e.id===parentId);
  const invalidate = useInvalidateLore(projectId);
  const navigate = useNavigate();
  async function submit(e: React.FormEvent) {
    e.preventDefault(); if (!name.trim() || busy) return; setBusy(true);
    try {
      if(geographic&&parentId&&!parent)throw Error("The selected parent has no resolved world. Choose another location.");
      // No empty placeholder fields: each type's page already shows its own guided fields.
      const row = await createEntry({
        project_id: projectId, name: name.trim(), type: speciesOnly ? "species" : type,
        summary: summary.trim() || null,
        ...(geographic&&parent?.realm_id?{realm_id:parent.realm_id}:{}),
        properties: speciesOnly && bodyPlan ? [{ key: SPECIES_BODY_PLAN.key, value: bodyPlan }] : [],
      });
      if(geographic&&parent){try{await createRelationship({project_id:projectId,source_id:row.id,target_id:parent.id,rel_type:"located_within"});}catch{toast.error("Entry created in the selected world, but the parent link could not be saved. Add the relationship from its lore page.");}}
      invalidate(); onOpenChange(false); setName(""); setSummary(""); setBodyPlan("");setParentId("");
      if (row.type === "species") navigate({ to: "/p/$projectId/species", params: { projectId }, search: { entry: row.id } });
      else navigate({ to: "/p/$projectId/lore/$entryId", params: { projectId, entryId: row.id } });
    } catch (err) { toast.error((err as Error).message); } finally { setBusy(false); }
  }
  if (open && spark) return <CharacterDraftDialog projectId={projectId} initialName={name} initialBrief={summary}
    onClose={() => setSpark(false)} onQueued={() => {
      setSpark(false);
      setName("");
      setSummary("");
      onOpenChange(false);
    }} />;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader><DialogTitle className="font-display">{speciesOnly ? "New species" : "New lore entry"}</DialogTitle></DialogHeader>
        <form onSubmit={submit} className="space-y-3">
          <Input autoFocus aria-label="Name" placeholder="Name" value={name} onChange={(e) => setName(e.target.value)} className="h-11" />
          {speciesOnly ? (
            <label className="block text-sm font-medium">Body plan
              <select className="mt-1 min-h-11 w-full rounded-md border bg-background px-3" value={bodyPlan} onChange={(e) => setBodyPlan(e.target.value)}>
                <option value="">Choose later</option>
                {SPECIES_BODY_PLAN.options?.map((option) => <option key={option}>{option}</option>)}
              </select>
            </label>
          ) : <TypeSelect value={type} onChange={v=>{setType(v);setParentId("");}} className="h-11" />}
          {geographic&&<label className="block text-sm font-medium">World / parent location<select className="mt-1 min-h-11 w-full rounded-md border bg-background px-3" value={parentId} onChange={e=>setParentId(e.target.value)} disabled={busy||lore.isLoading||rels.isLoading}><option value="">Unassigned · choose later</option>{parents.map(e=><option key={e.id} value={e.id}>{e.name} · {e.type}</option>)}</select><span className="block text-xs text-muted-foreground">Inherit the selected parent’s world and create a location relationship. Only unambiguous canonical parents are listed.</span></label>}
          <Textarea placeholder="A first thought (optional)" value={summary} onChange={(e) => setSummary(e.target.value)} />
          <Button type="submit" className="h-11 w-full" disabled={busy || !name.trim()}>Create</Button>
          {!speciesOnly && type === "character" && <Button type="button" variant="outline" className="h-11 w-full"
            disabled={busy} onClick={() => setSpark(true)}>Create character with Spark</Button>}
        </form>
      </DialogContent>
    </Dialog>
  );
}
