import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Link2 } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { TypeSelect } from "./TypeSelect";
import { createEntry, qk, type LoreEntry } from "@/lib/ek/api";
import { duplicateLoreNames, type LinkEntry } from "@/lib/ek/lore-linking";
import { typeDef } from "@/lib/ek/lore-types";
import { toast } from "sonner";

export function CreateLinkedLore({ projectId, initialName, entries, onLink, onCancel }: {
  projectId: string; initialName: string; entries: LinkEntry[]; onLink: (entry: LinkEntry) => void; onCancel: () => void;
}) {
  const [name, setName] = useState(initialName);
  const [type, setType] = useState("character");
  const [summary, setSummary] = useState("");
  const [busy, setBusy] = useState(false);
  const [allowDuplicate, setAllowDuplicate] = useState(false);
  const client = useQueryClient();
  const duplicates = duplicateLoreNames(entries, name);
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy || !name.trim() || (duplicates.length > 0 && !allowDuplicate)) return;
    setBusy(true);
    try {
      const row = await createEntry({ project_id: projectId, name: name.trim(), type, summary: summary.trim() || null,
        properties: (typeDef(type).props ?? []).map((key) => ({ key, value: "" })) });
      client.setQueryData<LoreEntry[]>(qk.lore(projectId), (old) => [row, ...(old ?? []).filter((entry) => entry.id !== row.id)]);
      void client.invalidateQueries({ queryKey: qk.lore(projectId) });
      onLink(row);
    } catch (error) { toast.error(error instanceof Error ? error.message : "Could not create lore. Please try again."); }
    finally { setBusy(false); }
  }
  return <Dialog open onOpenChange={(open) => { if (!open && !busy) onCancel(); }}>
    <DialogContent onCloseAutoFocus={(event) => event.preventDefault()}>
      <DialogHeader><DialogTitle className="font-display">Create and link lore</DialogTitle></DialogHeader>
      <form onSubmit={submit} className="space-y-4">
        <label className="block space-y-1 text-sm">Name<Input autoFocus value={name} disabled={busy} onChange={(event) => { setName(event.target.value); setAllowDuplicate(false); }} /></label>
        <div className="space-y-1 text-sm"><span>Lore type</span><TypeSelect value={type} onChange={setType} className="h-11 w-full" /></div>
        <label className="block space-y-1 text-sm">Summary (optional)<Textarea value={summary} disabled={busy} onChange={(event) => setSummary(event.target.value)} /></label>
        {duplicates.length > 0 && <div className="space-y-2 border-l-2 border-primary pl-3">
          <p role="status" className="text-sm">Lore with this name already exists.</p>
          {duplicates.map((entry) => <Button key={entry.id} type="button" variant="outline" disabled={busy} className="h-auto min-h-11 w-full justify-start whitespace-normal text-left" onClick={() => onLink(entry)}><Link2 className="shrink-0" /><span className="min-w-0 break-words">Link {entry.name} · {typeDef(entry.type).label}</span></Button>)}
          <label className="flex items-center gap-2 text-sm"><Checkbox checked={allowDuplicate} disabled={busy} onCheckedChange={(value) => setAllowDuplicate(value === true)} />This is a different entity with the same name</label>
        </div>}
        <div className="flex justify-end gap-2"><Button type="button" variant="ghost" disabled={busy} onClick={onCancel}>Cancel</Button><Button type="submit" disabled={busy || !name.trim() || (duplicates.length > 0 && !allowDuplicate)}>{busy ? "Creating…" : "Create and link"}</Button></div>
      </form>
    </DialogContent>
  </Dialog>;
}