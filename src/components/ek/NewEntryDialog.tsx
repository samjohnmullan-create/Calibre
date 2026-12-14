import { useId, useRef, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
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
  const creating = useRef(false);
  const fieldId = useId();
  const [error, setError] = useState<string | null>(null);
  const [spark, setSpark] = useState(false);
  const [bodyPlan, setBodyPlan] = useState("");
  const [parentId,setParentId]=useState("");
  const entryType = speciesOnly ? "species" : type;
  const geographic=!speciesOnly&&type!=="world"&&isGeographicLore(type);
  const lore=useLoreIndex(projectId,open&&geographic),rels=useRelationships(projectId);
  const parents=geographic&&lore.data&&rels.data&&!lore.isError&&!rels.isError?effectiveAtlasLore(lore.data,rels.data).filter(e=>!!e.realm_id&&(type==="continent"?e.type==="world":["world","continent","region","territory","kingdom"].includes(e.type))).sort((a,b)=>a.name.localeCompare(b.name)):[];
  const parent=parents.find(e=>e.id===parentId);
  const invalidate = useInvalidateLore(projectId);
  const navigate = useNavigate();
  async function submit(e: React.FormEvent) {
    e.preventDefault(); if (!name.trim() || creating.current) return;
    creating.current = true; setBusy(true); setError(null);
    try {
      if(geographic&&parentId&&!parent)throw Error("The selected parent has no resolved world. Choose another location.");
      // No empty placeholder fields: each type's page already shows its own guided fields.
      const row = await createEntry({
        project_id: projectId, name: name.trim(), type: entryType,
        summary: summary.trim() || null,
        ...(geographic&&parent?.realm_id?{realm_id:parent.realm_id}:{}),
        properties: entryType === "species" && bodyPlan ? [{ key: SPECIES_BODY_PLAN.key, value: bodyPlan }] : [],
      });
      if(geographic&&parent){try{await createRelationship({project_id:projectId,source_id:row.id,target_id:parent.id,rel_type:"located_within"});}catch{toast.error("Entry created in the selected world, but the parent link could not be saved. Add the relationship from its lore page.");}}
      invalidate(); onOpenChange(false); setName(""); setSummary(""); setBodyPlan("");setParentId("");
      if (row.type === "species") navigate({ to: "/p/$projectId/species", params: { projectId }, search: { entry: row.id } });
      else navigate({ to: "/p/$projectId/lore/$entryId", params: { projectId, entryId: row.id } });
    } catch (err) { const message = (err as Error).message; setError(message); toast.error(message); }
    finally { creating.current = false; setBusy(false); }
  }
  if (open && spark) return <CharacterDraftDialog projectId={projectId} initialName={name} initialBrief={summary}
    onClose={() => setSpark(false)} onQueued={() => {
      setSpark(false);
      setName("");
      setSummary("");
      onOpenChange(false);
    }} />;

  return (
    <Dialog open={open} onOpenChange={next => { if (!creating.current) onOpenChange(next); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="font-display">{speciesOnly ? "New species" : "New lore entry"}</DialogTitle>
          <DialogDescription>Start with {speciesOnly ? "a name" : "a type and a name"}. You can build the details, relationships and artwork in the entry.</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} aria-busy={busy} className="space-y-4">
          <fieldset disabled={busy} className="min-w-0 space-y-4">
            {!speciesOnly && <label className="block space-y-1.5 text-sm font-medium">Entry type
              <TypeSelect value={type} onChange={v=>{setType(v);setParentId("");setBodyPlan("");setError(null);}} className="min-h-11 w-full" />
            </label>}
            <div className="space-y-1.5">
              <label htmlFor={`${fieldId}-name`} className="text-sm font-medium">Name</label>
              <Input id={`${fieldId}-name`} autoFocus={speciesOnly} placeholder="Give this entry a name" value={name} onChange={(e) => setName(e.target.value)} className="h-11" />
            </div>
            <div className="space-y-1.5">
              <label htmlFor={`${fieldId}-summary`} className="text-sm font-medium">First thought <span className="font-normal text-muted-foreground">· optional</span></label>
              <Textarea id={`${fieldId}-summary`} placeholder="A sentence or two to start with" value={summary} onChange={(e) => setSummary(e.target.value)} rows={3} />
            </div>
            {(geographic || entryType === "species") && <details className="rounded-lg border bg-muted/20 px-3 py-2.5">
              <summary className="cursor-pointer text-sm font-medium">{geographic ? "World & parent location" : "Body plan"} · optional{parent ? ` · ${parent.name}` : bodyPlan ? ` · ${bodyPlan}` : ""}</summary>
              <div className="mt-3 space-y-2">
                {entryType === "species" && <label className="block text-sm font-medium">Body plan
                  <select className="mt-1 min-h-11 w-full rounded-md border bg-background px-3" value={bodyPlan} onChange={(e) => setBodyPlan(e.target.value)}>
                    <option value="">Choose later</option>
                    {SPECIES_BODY_PLAN.options?.map((option) => <option key={option}>{option}</option>)}
                  </select>
                  <span className="mt-1 block text-xs font-normal text-muted-foreground">You can define anatomy and races in the species workspace.</span>
                </label>}
                {geographic && <>
                  <label className="block text-sm font-medium">World / parent location
                    <select className="mt-1 min-h-11 w-full rounded-md border bg-background px-3" value={parentId} onChange={e=>setParentId(e.target.value)} disabled={lore.isLoading || rels.isLoading || lore.isError || rels.isError}>
                      <option value="">Unassigned · choose later</option>
                      {parents.map(e=><option key={e.id} value={e.id}>{e.name} · {e.type}</option>)}
                    </select>
                  </label>
                  <p className="text-xs text-muted-foreground">The entry will belong to its parent’s world. Only locations with a clear world assignment are listed.</p>
                  {(lore.isLoading || rels.isLoading) && <p role="status" className="text-xs text-muted-foreground">Loading available locations…</p>}
                  {(lore.isError || rels.isError) && <div className="space-y-2 text-xs">
                    <p role="status">Locations could not be loaded. Retry, or create the entry and link it later.</p>
                    <Button type="button" variant="outline" size="sm" onClick={()=>{void lore.refetch();void rels.refetch();}}>Retry locations</Button>
                  </div>}
                </>}
              </div>
            </details>}
            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
            <div className="flex flex-col-reverse gap-2 border-t pt-4 sm:flex-row sm:justify-end">
              <Button type="button" variant="outline" className="min-h-11" onClick={()=>onOpenChange(false)}>Cancel</Button>
              <Button type="submit" className="min-h-11 sm:min-w-40" disabled={busy || !name.trim()}>{busy ? "Creating…" : "Create & open"}</Button>
            </div>
          </fieldset>
        </form>
        {!speciesOnly && type === "character" && <details className="rounded-lg border px-3 py-2.5">
          <summary className="cursor-pointer text-sm font-medium">Start with Spark · optional</summary>
          <p className="mt-2 text-xs text-muted-foreground">Use your name and first thought as a starting point for a character draft. Review the suggestions before saving.</p>
          <Button type="button" variant="outline" className="mt-3 min-h-11 w-full" disabled={busy} onClick={() => setSpark(true)}>Draft a character with Spark</Button>
        </details>}
      </DialogContent>
    </Dialog>
  );
}
