import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { TypeSelect } from "./TypeSelect";
import { createEntry, createRelationship, useInvalidateLore } from "@/lib/ek/api";
import { VARIANT_KIND_KEY, VARIANT_KINDS, VARIANT_REL } from "@/lib/ek/species-tree";
import { toast } from "sonner";
import { SPECIES_BODY_PLAN } from "@/lib/ek/species-questionnaire";

export function NewEntryDialog({ projectId, open, onOpenChange, defaultType = "character", speciesOnly = false, parent = null }: { projectId: string; open: boolean; onOpenChange: (o: boolean) => void; defaultType?: string; speciesOnly?: boolean;
  /** Create the species as a variant (race, subspecies…) of this species, linked by one variant_of relationship. */
  parent?: { id: string; name: string } | null }) {
  const [name, setName] = useState(""); const [type, setType] = useState(defaultType); const [summary, setSummary] = useState("");
  const [busy, setBusy] = useState(false);
  const [bodyPlan, setBodyPlan] = useState("");
  const [kind, setKind] = useState<string>("variant");
  const invalidate = useInvalidateLore(projectId);
  const navigate = useNavigate();
  async function submit(e: React.FormEvent) {
    e.preventDefault(); if (!name.trim() || busy) return; setBusy(true);
    try {
      // No empty placeholder fields: each type's page already shows its own guided fields.
      const row = await createEntry({
        project_id: projectId, name: name.trim(), type: speciesOnly ? "species" : type,
        summary: summary.trim() || null,
        properties: [
          ...(speciesOnly && bodyPlan ? [{ key: SPECIES_BODY_PLAN.key, value: bodyPlan }] : []),
          ...(speciesOnly && parent ? [{ key: VARIANT_KIND_KEY, value: kind }] : []),
        ],
      });
      if (speciesOnly && parent) {
        try { await createRelationship({ project_id: projectId, source_id: row.id, target_id: parent.id, rel_type: VARIANT_REL }); }
        catch (err) { toast.error(`Created ${row.name}, but could not link it to ${parent.name}: ${(err as Error).message}. Set its parent in the species editor.`); }
      }
      invalidate(); onOpenChange(false); setName(""); setSummary(""); setBodyPlan(""); setKind("variant");
      if (row.type === "species") navigate({ to: "/p/$projectId/species", params: { projectId }, search: { entry: row.id } });
      else navigate({ to: "/p/$projectId/lore/$entryId", params: { projectId, entryId: row.id } });
    } catch (err) { toast.error((err as Error).message); } finally { setBusy(false); }
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader><DialogTitle className="font-display">{speciesOnly ? (parent ? `New variant of ${parent.name}` : "New species") : "New lore entry"}</DialogTitle></DialogHeader>
        <form onSubmit={submit} className="space-y-3">
          <Input autoFocus aria-label="Name" placeholder="Name" value={name} onChange={(e) => setName(e.target.value)} className="h-11" />
          {speciesOnly && parent && <>
            <label className="block text-sm font-medium">Kind of branch
              <select className="mt-1 min-h-11 w-full rounded-md border bg-background px-3" value={kind} onChange={(e) => setKind(e.target.value)}>
                {VARIANT_KINDS.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}
              </select>
            </label>
            <p className="text-xs text-muted-foreground">Starts with everything {parent.name} records. Fill in only what differs; your values override the parent's.</p>
          </>}
          {speciesOnly ? (
            <label className="block text-sm font-medium">Body plan{parent ? " (leave as inherited if unchanged)" : ""}
              <select className="mt-1 min-h-11 w-full rounded-md border bg-background px-3" value={bodyPlan} onChange={(e) => setBodyPlan(e.target.value)}>
                <option value="">{parent ? `Inherit from ${parent.name}` : "Choose later"}</option>
                {SPECIES_BODY_PLAN.options?.map((option) => <option key={option}>{option}</option>)}
              </select>
            </label>
          ) : <TypeSelect value={type} onChange={setType} className="h-11" />}
          <Textarea placeholder="A first thought (optional)" value={summary} onChange={(e) => setSummary(e.target.value)} />
          <Button type="submit" className="h-11 w-full" disabled={busy || !name.trim()}>Create</Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
