import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { TypeSelect } from "./TypeSelect";
import { createEntry, useInvalidateLore } from "@/lib/ek/api";
import { toast } from "sonner";

export function NewEntryDialog({ projectId, open, onOpenChange, defaultType = "character" }: { projectId: string; open: boolean; onOpenChange: (o: boolean) => void; defaultType?: string }) {
  const [name, setName] = useState(""); const [type, setType] = useState(defaultType); const [summary, setSummary] = useState("");
  const [busy, setBusy] = useState(false);
  const invalidate = useInvalidateLore(projectId);
  const navigate = useNavigate();
  async function submit(e: React.FormEvent) {
    e.preventDefault(); if (!name.trim()) return; setBusy(true);
    try {
      // No empty placeholder fields: each type's page already shows its own guided fields.
      const row = await createEntry({ project_id: projectId, name: name.trim(), type, summary: summary.trim() || null, properties: [] });
      invalidate(); onOpenChange(false); setName(""); setSummary("");
      navigate({ to: "/p/$projectId/lore/$entryId", params: { projectId, entryId: row.id } });
    } catch (err) { toast.error((err as Error).message); } finally { setBusy(false); }
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader><DialogTitle className="font-display">New lore entry</DialogTitle></DialogHeader>
        <form onSubmit={submit} className="space-y-3">
          <Input autoFocus placeholder="Name" value={name} onChange={(e) => setName(e.target.value)} className="h-11" />
          <TypeSelect value={type} onChange={setType} className="h-11" />
          <Textarea placeholder="A first thought (optional)" value={summary} onChange={(e) => setSummary(e.target.value)} />
          <Button type="submit" className="h-11 w-full" disabled={busy || !name.trim()}>Create</Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
