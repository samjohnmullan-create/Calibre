import { useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { PencilLine } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { qk, type LoreEntry } from "@/lib/ek/api";
import { isCanonical } from "@/lib/ek/canon-status";
import { scaleWidthKm, settlementFootprint } from "@/lib/ek/atlas-map-scale";
import { editedPinProperties, pinFields } from "@/lib/ek/atlas-pin-fields";
import { supabase } from "@/integrations/supabase/client";

type Props = {
  entry: LoreEntry;
  editable: boolean;
  scale: string;
  spanKm: number | null;
  pixels: number | null;
};
type Draft = { source: LoreEntry; values: Record<string, string> };
export function PinMapDetails({ entry, editable, scale, spanKm, pixels }: Props) {
  const qc = useQueryClient();
  const [draft, setDraft] = useState<Draft | null>(null);
  const lock = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const fields = pinFields(entry.type, entry.properties);
  const town = entry.type === "settlement";
  const width = scaleWidthKm(scale, spanKm);
  const size = town ? settlementFootprint(entry.properties, width, pixels) : null;
  const active = !!editable && !entry.is_secret && isCanonical(entry.properties);
  if (entry.is_secret || !isCanonical(entry.properties))
    return (
      <p className="rounded-md bg-muted px-3 py-2 text-xs">
        This pin is excluded from map generation. Only public, established lore is used.
      </p>
    );
  if (!fields.length)
    return (
      <p className="rounded-md bg-muted px-3 py-2 text-xs">
        This lore stays on the interactive pin layer. It won’t add a building or town to the image.
      </p>
    );
  const formFields = draft ? pinFields(draft.source.type, draft.source.properties) : [];
  const stale =
    draft && (draft.source.updated_at !== entry.updated_at || draft.source.id !== entry.id);
  const dirty = !!draft && formFields.some((f) => draft.values[f.key] !== f.value);
  function edit() {
    setError("");
    setDraft({ source: entry, values: Object.fromEntries(fields.map((f) => [f.key, f.value])) });
  }
  function close() {
    if (!lock.current && (!dirty || window.confirm("Discard unsaved changes to this lore entry?")))
      setDraft(null);
  }
  async function save() {
    if (!active || lock.current || !draft || stale || !dirty) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      const source = draft.source;
      const properties = editedPinProperties(source.properties, source.type, draft.values);
      const result = await supabase
        .from("lore_entries")
        .update({ properties, updated_at: new Date().toISOString() })
        .eq("id", source.id)
        .eq("project_id", source.project_id)
        .eq("updated_at", source.updated_at)
        .select("*")
        .maybeSingle();
      if (result.error) throw Error(result.error.message);
      if (!result.data) {
        await qc.invalidateQueries({ queryKey: qk.lore(source.project_id) });
        throw Error(
          "This lore changed elsewhere or is no longer editable. Your changes were not saved.",
        );
      }
      const saved = result.data;
      qc.setQueryData(qk.entry(source.id), saved);
      qc.setQueryData<LoreEntry[]>(qk.lore(source.project_id), (rows) =>
        rows?.map((row) =>
          row.id === source.id
            ? { ...row, properties: saved.properties, updated_at: saved.updated_at }
            : row,
        ),
      );
      await Promise.all([
        qc.invalidateQueries({ queryKey: qk.lore(source.project_id) }),
        qc.invalidateQueries({ queryKey: qk.revisions(source.id) }),
      ]);
      setDraft(null);
      toast.success("Lore saved. Use Commit lore when you’re ready to redraw.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save lore.");
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  const summary = town
    ? fields.slice(0, 3)
    : [...fields.filter((f) => f.value), ...fields.filter((f) => !f.value)].slice(0, 3);
  const extra = fields.filter((f) => !summary.includes(f) && f.value);
  let estimate = size;
  if (draft && town) {
    try {
      estimate = settlementFootprint(
        editedPinProperties(draft.source.properties, "settlement", draft.values),
        width,
        pixels,
      );
    } catch {
      estimate = null;
    }
  }
  return (
    <section
      aria-label="Map details"
      className="space-y-1.5 rounded-md border bg-muted/35 px-2.5 pb-2 pt-1 text-xs"
    >
      <div className="flex items-center justify-between gap-1">
        <h3 className="font-semibold">Map details</h3>
        {active && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-label="Edit map details"
            className="min-h-10 gap-1 px-2 text-xs"
            onClick={edit}
          >
            <PencilLine className="size-3.5" />
            Edit lore
          </Button>
        )}
      </div>
      <dl className="space-y-1">
        {summary.map((f) => (
          <div key={f.key} className="grid grid-cols-[42%_1fr] items-start gap-1">
            <dt className="text-muted-foreground">{f.key}</dt>
            <dd className="line-clamp-2 break-words">
              {f.blocked ? "Review in lore" : f.value || "Not set"}
            </dd>
          </div>
        ))}
      </dl>
      {extra.length > 0 && (
        <details>
          <summary className="cursor-pointer py-2 font-medium">
            More image details ({extra.length})
          </summary>
          <dl className="space-y-1.5">
            {extra.map((f) => (
              <div key={f.key}>
                <dt className="text-muted-foreground">{f.key}</dt>
                <dd className="break-words">{f.value}</dd>
              </div>
            ))}
          </dl>
        </details>
      )}
      {town && (
        <p className="border-t pt-1.5 leading-relaxed">
          {size ? (
            <>
              {size.source === "recorded width" ? "" : "≈ "}
              {size.diameterKm} km across
              {size.pixels != null
                ? size.pixels < 1
                  ? " · Pin only at this scale"
                  : " · " + Number(size.pixels.toFixed(1)) + " px on this map"
                : ""}
            </>
          ) : (
            "Pin only · Add a width, population or settlement tier."
          )}
        </p>
      )}
      <Dialog
        open={!!draft && active}
        onOpenChange={(open) => {
          if (!open) close();
        }}
      >
        <DialogContent className="max-h-[86dvh] max-w-lg gap-3 overflow-y-auto">
          <DialogTitle className="break-words pr-6">{entry.name} · Map details</DialogTitle>
          <DialogDescription>
            These fields belong to the shared lore entry. Saving updates every linked pin. Artwork
            changes when you approve a redraw.
          </DialogDescription>
          {draft && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void save();
              }}
              className="space-y-3"
            >
              {formFields.map((f) => (
                <label key={f.key} className="block space-y-1 text-sm">
                  <span>{f.key}</span>
                  {f.blocked ? (
                    <span className="block text-xs text-muted-foreground">
                      Check conflicting or protected values in the full lore editor.
                    </span>
                  ) : (
                    <Input
                      aria-label={f.key}
                      className="min-h-11"
                      disabled={busy || !!stale}
                      placeholder={f.hint}
                      value={draft.values[f.key]}
                      inputMode={f.key === "Settlement width (km)" ? "decimal" : "text"}
                      onChange={(e) =>
                        setDraft({ ...draft, values: { ...draft.values, [f.key]: e.target.value } })
                      }
                    />
                  )}
                </label>
              ))}
              <div className="sticky -bottom-1 space-y-2 border-t bg-background py-2">
                {town && (
                  <p className="text-xs text-muted-foreground">
                    {estimate
                      ? estimate.diameterKm +
                        " km across from " +
                        estimate.source +
                        (estimate.pixels != null && estimate.pixels < 1
                          ? ". Pin only at this scale."
                          : "")
                      : "No usable size yet. Enter a width, population or tier."}
                  </p>
                )}
                {error && (
                  <p role="alert" className="text-sm text-destructive">
                    {error}
                  </p>
                )}
                {stale ? (
                  <>
                    <p role="alert" className="text-sm">
                      The linked lore has changed since you opened this box.
                    </p>
                    <Button type="button" variant="outline" onClick={edit}>
                      Load latest lore
                    </Button>
                  </>
                ) : (
                  <div className="flex justify-end gap-2">
                    <Button type="button" variant="outline" disabled={busy} onClick={close}>
                      Cancel
                    </Button>
                    <Button type="submit" disabled={busy || !dirty}>
                      {busy ? "Saving…" : "Save to lore"}
                    </Button>
                  </div>
                )}
              </div>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </section>
  );
}
